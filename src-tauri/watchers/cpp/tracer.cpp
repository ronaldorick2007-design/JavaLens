// tracer.cpp
// Runs a program under LLDB one source line at a time. After every step it prints
// one JSON object:  {"l": current line, "s": call stack with variables, "h": live heap objects}
#include <lldb/API/LLDB.h>
#include <cxxabi.h>
#include <cctype>
#include <cstdio>
#include <cstdlib>
#include <fstream>
#include <iostream>
#include <regex>
#include <string>
#include <vector>
using namespace lldb;
using namespace std;

const uint32_t MAX_CHILDREN = 64;    // show at most this many members / elements of one value

// LLDB gives nullptr when a piece of text is missing. This turns it into "?" so we never crash.
string text(const char* s) { return s ? s : "?"; }

// The one pending point(address, color). Global, so the stack and heap builders both see it.
// It colors only the next snapshot and is then cleared (point() keeps no state).
struct PointInfo { bool active = false; uint64_t address = 0; uint64_t size = 0; string color; };
PointInfo pending;

// ---------------------------------------------------------------- JSONBuilder
// Turns LLDB values into JSON text.
struct JSONBuilder {
    bool firstStep = true;

    // abc  ->  "abc"   (adds quotes, escapes " \ and new lines)
    string quote(const string& s) {
        string out = "\"";
        for (char c : s) {
            if (c == '"' || c == '\\') out += '\\';
            if (c == '\n') out += "\\n";
            else out += c;
        }
        return out + "\"";
    }

    // "Student *const"  ->  "Student*const"
    string cleanType(string t) {
        size_t pos;
        while ((pos = t.find(" *")) != string::npos) t.erase(pos, 1);
        while ((pos = t.find(" &")) != string::npos) t.erase(pos, 1);
        return t;
    }

    // Can this text be written in JSON without quotes? (numbers, true, false)
    bool isNumber(const string& s) {
        if (s == "true" || s == "false") return true;
        if (s.empty() || !(isdigit(s[0]) || s[0] == '-')) return false;
        return s.find_first_not_of("0123456789+-.eE") == string::npos;
    }

    // Color from point(): "None" unless this value lives at the pending address (and has the pointed size).
    string colorOf(SBValue v) {
        if (!pending.active || v.GetLoadAddress() != pending.address) return "None";
        if (pending.size && pending.size != v.GetByteSize()) return "None";
        return pending.color;
    }

    // One variable (or member) as JSON. Structs, classes and arrays list their members under "a";
    // everything else (numbers, pointers, ...) has a single "value". Pointers are not followed.
    string variable(SBValue v, const string& name) {
        SBValue real = v.GetNonSyntheticValue();     // real members, not LLDB's prettified view
        if (real.IsValid()) v = real;

        string json = "{\"n\":" + quote(name) + ",\"t\":" + quote(cleanType(text(v.GetTypeName()))) + ",\"c\":" + quote(colorOf(v)) + ",";

        uint32_t kind = v.GetType().GetCanonicalType().GetTypeClass();
        if (kind & (eTypeClassStruct | eTypeClassClass | eTypeClassUnion | eTypeClassArray)) {
            uint32_t count = v.GetNumChildren();
            if (count > MAX_CHILDREN) count = MAX_CHILDREN;
            string members = "";
            for (uint32_t i = 0; i < count; i++) {
                if (i > 0) members += ",";
                members += variable(v.GetChildAtIndex(i));
            }
            return json + "\"a\":[" + members + "]}";
        }

        string value = text(v.GetValue());
        if (isNumber(value)) return json + "\"a\":" + value + "}";
        return json + "\"a\":" + quote(value) + "}";
    }

    // Same, using the value's own name
    string variable(SBValue v) { return variable(v, text(v.GetName())); }

    // All arguments and local variables of one frame:  [ {...}, {...} ]
    string variables(SBFrame frame) {
        SBValueList list = frame.GetVariables(true, true, false, true);   // arguments, locals, no statics, in scope only
        string json = "[";
        for (uint32_t i = 0; i < list.GetSize(); i++) {
            if (i > 0) json += ",";
            json += variable(list.GetValueAtIndex(i));
        }
        return json + "]";
    }

    void begin() { cout << "[\n"; }
    void end() { cout << "\n]\n"; }
    void step(uint32_t line, const string& stack, const string& heap) {
        if (!firstStep) cout << ",\n";
        cout << "{\"l\":" << line << ",\"s\":" << stack << ",\"h\":" << heap << "}";
        firstStep = false;
    }
};

// -------------------------------------------------------------- StackBuilder
// Knows which frames belong to the user's code and builds the "s" part.
struct StackBuilder {
    SBFileSpec userFile;      // the source file that contains main()
    uint32_t line = 0;        // line the program is on now (innermost frame)

    // True once we have seen main() and remembered its source file.
    bool foundMain(SBThread thread) {
        if (userFile.IsValid()) return true;
        for (uint32_t i = 0; i < thread.GetNumFrames(); i++) {
            SBFrame frame = thread.GetFrameAtIndex(i);
            if (text(frame.GetFunctionName()) == "main") userFile = frame.GetLineEntry().GetFileSpec();
        }
        return userFile.IsValid();
    }

    // A frame is "ours" when its line belongs to the user's file (not libc, not STL headers).
    bool isUserFrame(SBFrame frame) { return frame.GetLineEntry().GetFileSpec() == userFile; }

    // False once main() has returned: no user frame is left on the stack.
    bool hasUserFrame(SBThread thread) {
        for (uint32_t i = 0; i < thread.GetNumFrames(); i++)
            if (isUserFrame(thread.GetFrameAtIndex(i))) return true;
        return false;
    }

    // {"main":[...], "add#1":[...]}  innermost function first.
    // The number after # is how many calls away from main the function is.
    string build(SBThread thread, JSONBuilder& json) {
        vector<SBFrame> frames;
        for (uint32_t i = 0; i < thread.GetNumFrames(); i++) {
            SBFrame frame = thread.GetFrameAtIndex(i);
            if (isUserFrame(frame)) frames.push_back(frame);
        }
        line = frames.empty() ? 0 : frames[0].GetLineEntry().GetLine();

        string out = "{";
        for (size_t i = 0; i < frames.size(); i++) {
            size_t distance = frames.size() - 1 - i;           // main is 0
            string name = text(frames[i].GetFunctionName());
            if (distance > 0) name += "#" + to_string(distance);
            if (i > 0) out += ",";
            out += json.quote(name) + ":" + json.variables(frames[i]);
        }
        return out + "}";
    }
};

// --------------------------------------------------------------- HeapBuilder
struct HeapObject {
    uint64_t address;
    uint64_t size;
    string type;              // e.g. "Student" or "int"
};

// Keeps a list of live heap objects and builds the "h" part.
struct HeapBuilder {
    vector<HeapObject> objects;

    // Read one argument of the function we are stopped in (works because the hook has debug info).
    uint64_t readArg(SBFrame frame, const char* name) {
        SBValue v = frame.FindVariable(name);
        return v.IsValid() ? v.GetValueAsUnsigned(0) : 0;
    }

    // Read a C string argument (the color given to point()).
    string readString(SBFrame frame, const char* name) {
        char buffer[256] = {};
        SBError error;
        frame.GetThread().GetProcess().ReadCStringFromMemory(readArg(frame, name), buffer, sizeof buffer, error);
        return buffer;
    }

    void removeObject(uint64_t address) {
        for (size_t i = 0; i < objects.size(); i++) {
            if (objects[i].address == address) { objects.erase(objects.begin() + i); return; }
        }
    }

    // The injected hook gives the type as a C++ mangled string, e.g. "7Student". Make it readable.
    string readTypeName(SBFrame frame) {
        char buffer[2048] = {};
        SBError error;
        frame.GetThread().GetProcess().ReadCStringFromMemory(readArg(frame, "type"), buffer, sizeof buffer, error);
        int status = 0;
        char* readable = abi::__cxa_demangle(buffer, nullptr, nullptr, &status);
        string result = (status == 0 && readable) ? readable : buffer;
        free(readable);
        return result;
    }

    // If we are stopped inside trace_allocation, trace_free or trace_point, update the list and return true.
    bool handleHook(SBFrame frame) {
        string function = text(frame.GetFunctionName());      // may contain the signature, so search inside it
        bool isAllocation = function.find("trace_allocation") != string::npos;
        bool isFree = function.find("trace_free") != string::npos;
        bool isPoint = function.find("trace_point") != string::npos;
        if (!isAllocation && !isFree && !isPoint) return false;

        uint64_t address = readArg(frame, "address");

        if (isPoint) {                                        // point(address, color): color for the next snapshot only
            pending.active = true;
            pending.address = address;
            pending.size = readArg(frame, "size");
            pending.color = readString(frame, "color");
            return true;
        }

        removeObject(address);                                // a free, or an address being reused
        if (isAllocation) objects.push_back({address, readArg(frame, "size"), readTypeName(frame)});
        return true;
    }

    // The injected type name and the debug-info type name are spelled a little differently.
    SBType findType(SBTarget& target, string name) {
        int stars = 0;                                        // "Node*" -> find "Node", then take pointer-to
        while (!name.empty() && (name.back() == '*' || name.back() == ' ')) {
            if (name.back() == '*') stars++;
            name.pop_back();
        }
        name = regex_replace(name, regex(R"((\w+) const\b)"), "const $1");        // "int const" -> "const int"
        SBType type = target.FindFirstType(name.c_str());
        if (!type.IsValid())
            type = target.FindFirstType(regex_replace(name, regex("> >"), ">>").c_str());   // "> >" -> ">>"
        for (int i = 0; i < stars && type.IsValid(); i++) type = type.GetPointerType();
        return type;
    }

    // [ {"n":"Student@0x5555..","t":"Student","c":"None","a":[members]}, ... ]
    // Every live object is read again from memory, so the values are always current.
    string build(SBTarget& target, JSONBuilder& json) {
        string out = "[";
        for (size_t i = 0; i < objects.size(); i++) {
            HeapObject& obj = objects[i];

            char where[32];
            snprintf(where, sizeof where, "@0x%llx", (unsigned long long)obj.address);
            string name = obj.type + where;

            SBType type = findType(target, obj.type);
            uint64_t elementSize = type.IsValid() ? type.GetByteSize() : 0;
            uint64_t count = elementSize ? obj.size / elementSize : 0;   // new int[5] -> 5 elements

            if (i > 0) out += ",";
            if (count == 0) {                                 // type not found in the debug info
                out += "{\"n\":" + json.quote(name) + ",\"t\":" + json.quote(obj.type) + ",\"c\":\"None\",\"a\":[]}";
                continue;
            }
            if (count > 1) type = type.GetArrayType(count);
            SBValue value = target.CreateValueFromAddress("obj", SBAddress(obj.address, target), type);
            out += json.variable(value, name);
        }
        return out + "]";
    }
};

// ---------------------------------------------------------------------- main
// Rust prepares and compiles the instrumented program. This runner only traces it.
int main(int argc, char** argv) {
    if (argc != 3) {
        cerr << "usage : ./tracer compiled-program out.json\n";
        return 1;
    }
    string programPath = argv[1];

    // 1. Start LLDB and load the program.
    SBDebugger::Initialize();
    SBDebugger debugger = SBDebugger::Create();
    debugger.SetAsync(false);                                 // wait for each step to finish

    SBTarget target = debugger.CreateTarget(programPath.c_str());
    target.BreakpointCreateByName("main");                    // stop at main
    target.BreakpointCreateByName("trace_allocation");        // stop at every typed allocation
    target.BreakpointCreateByName("trace_free");              // stop at every free
    target.BreakpointCreateByName("trace_point");             // stop at every point(address, color)

    // 2. Launch it, and hide the program's own output.
    const char* args[] = {programPath.c_str(), nullptr};
    SBLaunchInfo launch(args);
    launch.AddOpenFileAction(1, "/dev/null", false, true);
    SBError error;
    SBProcess process = target.Launch(launch, error);
    if (error.Fail()) {
        cerr << "launch failed: " << text(error.GetCString()) << "\n";
        return 1;
    }

    // From here on, everything printed with cout goes into the JSON file.
    ofstream file(argv[2]);
    streambuf* screen = cout.rdbuf(file.rdbuf());

    StackBuilder stack;
    HeapBuilder heap;
    JSONBuilder json;
    json.begin();

    // 3. Step through the program until it ends.
    while (process.GetState() == eStateStopped) {
        SBThread thread = process.GetSelectedThread();
        SBFrame top = thread.GetFrameAtIndex(0);              // the function we are in right now

        bool wasHook = heap.handleHook(top);                  // allocation or free? update the heap list

        if (!stack.foundMain(thread)) {                       // still before main(): just run on
            process.Continue();
            continue;
        }
        if (wasHook || !stack.isUserFrame(top)) {             // hook or library code: leave it
            if (!stack.hasUserFrame(thread)) break;           // main() has returned: finished
            thread.StepOut();
            continue;
        }

        // 4. We are on a line of the user's code: record it, then step to the next line.
        string stackJson = stack.build(thread, json);
        string heapJson = heap.build(target, json);
        json.step(stack.line, stackJson, heapJson);
        pending.active = false;                               // point() lasts for one snapshot only
        thread.StepInto();
    }

    json.end();
    cout.rdbuf(screen);                                       // put cout back before the file closes
    SBDebugger::Terminate();
    return 0;
}

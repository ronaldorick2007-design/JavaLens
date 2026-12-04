import com.sun.jdi.*;
import com.sun.jdi.connect.*;
import com.sun.jdi.event.*;
import com.sun.jdi.request.*;
import java.util.*;

/**
 * Runs a Java program under the debugger, one source line at a time, and prints one JSON object
 * per step:  {"l": line, "s": {method: [variables]}, "h": [heap objects]}
 *
 * Usage:  java Tracer <main class>        e.g.  java Tracer demo.Main
 */
public class Tracer {
    static final int MAX_STEPS = 500;

    private final VirtualMachine vm;
    private final UserCode user;
    private final StackBuilder stack = new StackBuilder();
    private final HeapBuilder heap = new HeapBuilder();
    private final Printer printer = new Printer();
    private int steps;
    private boolean leaving;            // true while stepping back out of JDK code
    private int pointLine = -1;         // line of the point(...) call we are stepping out of (-1 = none)

    // ---- start the program in a new JVM, paused until its main class is loaded ----
    Tracer(String mainClass) throws Exception {
        user = new UserCode(mainClass);

        LaunchingConnector connector = Bootstrap.virtualMachineManager().defaultConnector();
        Map<String, Connector.Argument> launch = connector.defaultArguments();
        launch.get("main").setValue(mainClass);
        launch.get("options").setValue("-cp " + System.getProperty("java.class.path"));
        vm = connector.launch(launch);

        ClassPrepareRequest loaded = vm.eventRequestManager().createClassPrepareRequest();
        loaded.addClassFilter(mainClass);
        loaded.enable();
    }

    // ---- event loop: runs until the program ends or MAX_STEPS is reached ----
    void run() throws Exception {
        while (steps < MAX_STEPS) {
            EventSet events = vm.eventQueue().remove();
            for (Event event : events) {
                if (event instanceof ClassPrepareEvent e) onClassLoaded(e);
                else if (event instanceof BreakpointEvent e) onMainStarted(e);
                else if (event instanceof StepEvent e) onStep(e);
                else if (event instanceof VMDeathEvent || event instanceof VMDisconnectEvent) return;
            }
            events.resume();
        }
        vm.dispose();
    }

    // The main class is loaded: stop at the first line of main(). Stepping can only start from
    // there, because right now the thread is still inside JDK class-loading code.
    private void onClassLoaded(ClassPrepareEvent e) {
        user.learnLoader(e.referenceType());
        Method main = e.referenceType().methodsByName("main").get(0);
        vm.eventRequestManager().createBreakpointRequest(main.location()).enable();
    }

    private void onMainStarted(BreakpointEvent e) {
        e.request().disable();
        record(e.thread(), e.location());
    }

    private void onStep(StepEvent e) {
        vm.eventRequestManager().deleteEventRequest(e.request());   // only one step request per thread is allowed

        if (!user.contains(e.location().declaringType())) {          // we stepped into JDK code (e.g. Object.<init>)
            leaving = true;
            requestStep(e.thread(), StepRequest.STEP_OUT);
        } else if (Points.isHook(e.location().method())) {           // the program called point(...): read it, then step back out
            Points.read(e.thread());
            pointLine = callerLine(e.thread());
            requestStep(e.thread(), StepRequest.STEP_OUT);
        } else if (pointLine >= 0) {                                 // back from point(...)
            int callLine = pointLine;
            pointLine = -1;
            if (e.location().lineNumber() != callLine) record(e.thread(), e.location());   // returned straight onto the next line
            else requestStep(e.thread(), StepRequest.STEP_INTO);                           // still on the call's line
        } else if (leaving) {                                        // back in the middle of a line already shown
            leaving = false;
            requestStep(e.thread(), StepRequest.STEP_INTO);
        } else {
            record(e.thread(), e.location());
        }
    }

    // Print the stack and heap at this line, then ask for the next step.
    private void record(ThreadReference thread, Location where) {
        steps++;
        List<StackFrame> frames = user.only(safeFrames(thread));
        printer.print(where.lineNumber(), stack.build(frames), heap.build(frames));
        Points.clear();                                    // point() lasts for one snapshot only
        requestStep(thread, StepRequest.STEP_INTO);
    }

    private int callerLine(ThreadReference thread) {
        try { return thread.frame(1).location().lineNumber(); }
        catch (Exception ex) { return -2; }
    }

    private List<StackFrame> safeFrames(ThreadReference thread) {
        try { return thread.frames(); }
        catch (IncompatibleThreadStateException ex) { return List.of(); }
    }

    // Ask the JVM to stop once more: after the next line (STEP_INTO) or when the method returns (STEP_OUT).
    private void requestStep(ThreadReference thread, int depth) {
        StepRequest r = vm.eventRequestManager().createStepRequest(thread, StepRequest.STEP_LINE, depth);
        r.addCountFilter(1);
        r.enable();
    }

    public static void main(String[] args) throws Exception {
        if (args.length == 0) {
            System.out.println("Usage: Tracer <main class>");
            return;
        }
        new Tracer(args[0]).run();
    }
}

/** Decides which classes are the user's program (traced) and which are JDK/library code (skipped). */
class UserCode {
    private final String packageName;     // "demo" for demo.Main, null for the default package
    private long loaderId = -1;           // class loader of the main class

    UserCode(String mainClass) {
        int dot = mainClass.lastIndexOf('.');
        packageName = dot < 0 ? null : mainClass.substring(0, dot);
    }

    void learnLoader(ReferenceType mainType) {
        ObjectReference loader = mainType.classLoader();
        loaderId = loader == null ? -1 : loader.uniqueID();
    }

    boolean contains(ReferenceType type) {
        if (packageName != null) return type.name().startsWith(packageName + ".");
        ObjectReference loader = type.classLoader();
        return loader == null ? loaderId == -1 : loader.uniqueID() == loaderId;
    }

    /** Only the frames of user code, innermost first. */
    List<StackFrame> only(List<StackFrame> frames) {
        return frames.stream().filter(f -> contains(f.location().declaringType())).toList();
    }
}

/** Builds the "s" part: {"main": [variables], "helper": [variables], ...} innermost method first. */
class StackBuilder {
    Map<String, Object> build(List<StackFrame> frames) {
        Map<String, Object> stack = new LinkedHashMap<>();
        Map<String, Integer> calls = new HashMap<>();

        for (StackFrame frame : frames) {
            String method = frame.location().method().name();
            int count = calls.merge(method, 1, Integer::sum);
            if (count > 1) method += "#" + count;          // recursion: fact, fact#2, fact#3 ...

            List<Map<String, Object>> variables = new ArrayList<>();
            Locals.of(frame).forEach((v, value) -> variables.add(Values.entry(v.name(), v.typeName(), value)));
            stack.put(method, variables);
        }
        return stack;
    }
}

/**
 * Builds the "h" part: every object reachable from a local variable, following references
 * breadth-first, up to MAX_DEPTH levels and MAX_OBJECTS objects.
 */
class HeapBuilder {
    static final int MAX_OBJECTS = 250;
    static final int MAX_DEPTH = 8;
    static final int ARRAY_LIMIT = 40;          // elements shown per array

    private record Pending(ObjectReference object, int depth) {}

    private final Queue<Pending> queue = new ArrayDeque<>();
    private final Set<Long> seen = new HashSet<>();

    List<Map<String, Object>> build(List<StackFrame> frames) {
        List<Map<String, Object>> heap = new ArrayList<>();
        queue.clear();
        seen.clear();

        for (StackFrame frame : frames)                       // roots: the local variables
            for (Value value : Locals.of(frame).values()) enqueue(value, 0);

        while (!queue.isEmpty() && heap.size() < MAX_OBJECTS) {
            Pending next = queue.poll();
            if (seen.add(next.object().uniqueID())) heap.add(describe(next));
        }
        return heap;
    }

    /** One object as {"n": "Type@id", "t": "Type", "c": "None", "a": [its fields or elements]}. */
    private Map<String, Object> describe(Pending p) {
        ObjectReference obj = p.object();
        List<Map<String, Object>> members = new ArrayList<>();

        if (obj instanceof ArrayReference array) {
            String elementType = ((ArrayType) array.referenceType()).componentTypeName();
            for (int i = 0; i < Math.min(array.length(), ARRAY_LIMIT); i++) {
                addMember(members, "[" + i + "]", elementType, array.getValue(i), p.depth());
                String pointed = Points.element(array, i);
                if (pointed != null) members.get(members.size() - 1).put("c", pointed);
            }
        } else {
            for (Field field : obj.referenceType().allFields()) {
                if (field.isStatic()) continue;
                try {
                    addMember(members, field.name(), field.typeName(), obj.getValue(field), p.depth());
                } catch (Exception ignored) {}                 // field not readable: skip it
            }
        }

        Map<String, Object> item = new LinkedHashMap<>();
        item.put("n", Values.ref(obj));
        item.put("t", obj.referenceType().name());
        item.put("c", Points.of(obj));                  // point(obj, color)
        item.put("a", members);
        return item;
    }

    private void addMember(List<Map<String, Object>> members, String name, String type, Value value, int depth) {
        members.add(Values.entry(name, type, value));
        if (depth < MAX_DEPTH) enqueue(value, depth + 1);
    }

    // Objects worth showing on the heap (Strings and Class objects are shown inline instead).
    private void enqueue(Value value, int depth) {
        if (value instanceof ObjectReference o && !Values.isLeaf(o)) queue.add(new Pending(o, depth));
    }
}

/** The visible local variables (and parameters) of a frame, in declaration order. */
class Locals {
    static Map<LocalVariable, Value> of(StackFrame frame) {
        Map<LocalVariable, Value> locals = new LinkedHashMap<>();
        try {
            for (LocalVariable v : frame.visibleVariables()) locals.put(v, frame.getValue(v));
        } catch (Exception noDebugInfo) {}                     // class compiled without -g: no variables
        return locals;
    }
}

/**
 * Colors chosen by the program with  point(obj, "red")  /  point(array, i, "red")  /  point(matrix, r, c, "red").
 * The Tracer reads the call's arguments when execution steps into point(...) (see onStep).
 * Colors are kept by object id, so every place the object is printed (heap entry, stack variable,
 * field, array element) gets the same "c".
 */
class Points {
    // The one pending point(...): either a whole object, or one array element. Cleared after each snapshot.
    private static long objectId = -1;
    private static long arrayId = -1;
    private static int index = -1;
    private static String color = null;

    static void clear() { objectId = -1; arrayId = -1; index = -1; color = null; }

    /** Is this one of the program's own point(...) helpers: static, 2-4 parameters, last one a String? */
    static boolean isHook(Method m) {
        if (!m.name().equals("point") || !m.isStatic()) return false;
        List<String> types = m.argumentTypeNames();
        return types.size() >= 2 && types.size() <= 4 && types.get(types.size() - 1).equals("java.lang.String");
    }

    /** Called while stopped on the first line of point(...): read its arguments. */
    static void read(ThreadReference thread) {
        clear();
        try {
            List<Value> a = thread.frame(0).getArgumentValues();
            if (!(a.get(a.size() - 1) instanceof StringReference s) || !(a.get(0) instanceof ObjectReference ref)) return;
            if (a.size() == 2) {                                                   // point(obj, color)
                objectId = ref.uniqueID();
            } else if (a.size() == 3 && ref instanceof ArrayReference arr && a.get(1) instanceof PrimitiveValue i) {
                arrayId = arr.uniqueID();                                          // point(array, i, color)
                index = i.intValue();
            } else if (a.size() == 4 && ref instanceof ArrayReference arr
                       && a.get(1) instanceof PrimitiveValue i && a.get(2) instanceof PrimitiveValue j) {
                if (arr.getValue(i.intValue()) instanceof ArrayReference row) {    // point(matrix, row, col, color)
                    arrayId = row.uniqueID();
                    index = j.intValue();
                }
            }
            color = (objectId >= 0 || arrayId >= 0) ? s.value() : null;
        } catch (Exception ignored) { clear(); }                                   // bad index etc.: just no color
    }

    /** Color of a value: the pointed color if it references the pointed object, else "None". */
    static String of(Value v) {
        return color != null && v instanceof ObjectReference o && o.uniqueID() == objectId ? color : "None";
    }

    /** Color of one array element, or null. */
    static String element(ArrayReference array, int i) {
        return color != null && array.uniqueID() == arrayId && i == index ? color : null;
    }
}

/** Converts JDI values to the JSON-ready form used for both locals and heap members. */
class Values {
    /** {"n": name, "t": type, "c": "None", "a": value} */
    static Map<String, Object> entry(String name, String type, Value value) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("n", name);
        m.put("t", type);
        m.put("c", Points.of(value));
        m.put("a", plain(value));
        return m;
    }

    /** Object identity as shown in the output: "Type@id". */
    static String ref(ObjectReference o) {
        return o.referenceType().name() + "@" + o.uniqueID();
    }

    static boolean isLeaf(ObjectReference o) {
        return o instanceof StringReference || o instanceof ClassObjectReference;
    }

    /** null, String, boolean, char (as text), number, or "Type@id" for other objects. */
    static Object plain(Value v) {
        if (v == null) return null;
        if (v instanceof StringReference s) return s.value();
        if (v instanceof ObjectReference o) return ref(o);
        if (v instanceof BooleanValue b) return b.value();
        if (v instanceof CharValue c) return String.valueOf(c.value());
        if (v instanceof FloatValue f) return f.value();
        if (v instanceof DoubleValue d) return d.value();
        if (v instanceof PrimitiveValue p) return p.longValue();   // byte, short, int, long
        return v.toString();
    }
}

/** Writes one step as a line of JSON. */
class Printer {
    void print(int line, Map<String, Object> stack, List<Map<String, Object>> heap) {
        Map<String, Object> step = new LinkedHashMap<>();
        step.put("l", line);
        step.put("s", stack);
        step.put("h", heap);
        System.out.println(json(step));
    }

    private String json(Object o) {
        if (o == null) return "null";
        if (o instanceof Number || o instanceof Boolean) return o.toString();

        if (o instanceof Map<?, ?> map) {
            List<String> parts = new ArrayList<>();
            map.forEach((k, v) -> parts.add(json(k) + ":" + json(v)));
            return "{" + String.join(",", parts) + "}";
        }
        if (o instanceof Iterable<?> list) {
            List<String> parts = new ArrayList<>();
            list.forEach(v -> parts.add(json(v)));
            return "[" + String.join(",", parts) + "]";
        }
        return quote(o.toString());
    }

    private String quote(String s) {
        return "\"" + s.replace("\\", "\\\\").replace("\"", "\\\"")
                       .replace("\n", "\\n").replace("\r", "\\r").replace("\t", "\\t") + "\"";
    }
}

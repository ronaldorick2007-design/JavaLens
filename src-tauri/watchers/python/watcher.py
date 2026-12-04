"""Runs a Python program one line at a time and records a JSON snapshot after every line.

    python tracer.py main.py snapshots.json

Each snapshot:  {"l": line, "s": {scope: [variables]}, "h": [heap objects], "v": []}
Every variable or member is {"n": name, "t": type, "c": "None", "a": value}; "a" is the value
itself, a reference such as "Node@3", or (for lists and heap objects) a nested list of members.
"""
import json
import os
import sys
import types

# ------------------------------------------------------------------ what counts as what
PRIMITIVES = (int, float, bool, str)
CONTAINERS = (list, tuple, dict, set, frozenset)
INTERNAL = (types.FunctionType, types.BuiltinFunctionType, types.MethodType, types.BuiltinMethodType,
            types.CodeType, types.ModuleType, types.CellType, types.GetSetDescriptorType,
            types.MemberDescriptorType, types.WrapperDescriptorType, type)
SHOWN_DUNDERS = ("__init__", "__iter__", "__repr__", "__str__", "__len__", "__getitem__")
HEAP_LABELS = ((list, "list[]"), (tuple, "tuple[]"), (dict, "dict{}"), ((set, frozenset), "set{}"))


def is_primitive(v):
    return v is None or isinstance(v, PRIMITIVES)


def is_user_class(v):
    return isinstance(v, type) and getattr(v, "__module__", None) == "__main__"


def is_user_function(v):
    return isinstance(v, types.FunctionType) and getattr(v, "__module__", None) == "__main__"


def is_heap_object(v):
    """Values that live on the heap and get their own entry: containers, user objects, classes, functions."""
    if is_primitive(v):
        return False
    if is_user_class(v) or is_user_function(v):
        return True
    if isinstance(v, INTERNAL):
        return False
    if isinstance(v, CONTAINERS):
        return True
    return not callable(v) and hasattr(v, "__dict__")


def is_class_body(frame):
    """The frame that runs the body of a `class X:` statement."""
    local = frame.f_locals
    return "__module__" in local and local.get("__qualname__") == frame.f_code.co_name


def heap_label(obj):
    if is_user_function(obj):
        return "function"
    if is_user_class(obj):
        return "class"
    for kind, label in HEAP_LABELS:
        if isinstance(obj, kind):
            return label
    return type(obj).__name__


def members(obj):
    """The (name, value) pairs shown inside a heap object."""
    if is_user_function(obj):
        return [("name", obj.__name__), ("qualname", obj.__qualname__)]
    if is_user_class(obj):
        pairs = [("__name__", obj.__name__)]
        for name, v in vars(obj).items():
            if name.startswith("__") and name not in SHOWN_DUNDERS:
                continue
            if is_user_function(v) or not callable(v):
                pairs.append((name, v))
        return pairs
    if isinstance(obj, dict):
        return [(str(k), v) for k, v in obj.items()]
    if isinstance(obj, (list, tuple, set, frozenset)):
        return [(f"[{i}]", v) for i, v in enumerate(obj)]
    try:                                   # instance: its own attributes + the (shared) methods of its class
        pairs = [(n, v) for n, v in vars(obj).items() if not n.startswith("__")]
        if is_user_class(type(obj)):
            pairs += [(n, v) for n, v in vars(type(obj)).items() if is_user_function(v)]
        return pairs
    except (TypeError, AttributeError):
        return []


def dimensions(value):
    """Nesting depth of lists/tuples: [1, 2] -> 1, [[1], [2]] -> 2."""
    return 1 + max((dimensions(v) for v in value if isinstance(v, (list, tuple))), default=0)


# ------------------------------------------------------------------ Heap: object identity + the "h" part
class Heap:
    """Remembers every object seen so far and gives it a stable name like "Node@3"."""

    def __init__(self):
        self.known = {}      # id(obj) -> obj (kept alive so ids are never reused)
        self.numbers = {}    # id(obj) -> number used in its name
        self.pending = None  # the one point(...) of this step: (id(obj), None, color) or (id(list), index, color)

    def name(self, obj):
        self.known.setdefault(id(obj), obj)
        if is_user_class(obj):
            return f"{obj.__name__}@class"
        number = self.numbers.setdefault(id(obj), len(self.numbers) + 1)
        return f"{'function' if is_user_function(obj) else type(obj).__name__}@{number}"

    def discover(self, value):
        """Register `value` and everything reachable from it."""
        todo, seen = [value], set()
        while todo:
            v = todo.pop()
            if not is_heap_object(v) or id(v) in seen:
                continue
            seen.add(id(v))
            self.name(v)
            children = [x for kv in v.items() for x in kv] if isinstance(v, dict) else [x for _, x in members(v)]
            todo.extend(reversed(children))          # reversed: visit children in their natural order

    def show(self, value):
        """A value as written in JSON: primitives as they are, heap objects as a reference."""
        if is_primitive(value) and not isinstance(value, bytes):
            return value
        return self.name(value) if is_heap_object(value) else str(value)

    # ---- point(): one color for the next snapshot only ----
    def color_of(self, value):
        """The pointed color if value is the pointed object (also for every variable / member referencing it), else "None"."""
        p = self.pending
        return p[2] if p and p[1] is None and is_heap_object(value) and id(value) == p[0] else "None"

    def point(self, obj, where, color):
        """point(obj, c) | point(list, i, c) | point(matrix, r, c2, c). Replaces the previous point()."""
        self.pending = None
        try:
            if len(where) == 2:                       # matrix: go to row r, then pick the element
                obj, where = obj[where[0]], where[1:]
            if len(where) == 0 and is_heap_object(obj):
                self.pending = (id(obj), None, color)
            elif len(where) == 1 and isinstance(obj, (list, tuple)):
                i = where[0] if where[0] >= 0 else len(obj) + where[0]
                if 0 <= i < len(obj):
                    self.pending = (id(obj), i, color)
        except Exception:
            pass                                      # a bad point() call must never break the traced program

    def element_color(self, container, index):
        p = self.pending
        return p[2] if p and p[1] == index and p[1] is not None and p[0] == id(container) else None

    def cell(self, container, index, value, depth):
        """One inline list element, with its own point(list, i, color) color if it has one."""
        item = self.entry("", value, depth)
        color = self.element_color(container, index)
        if color:
            item["c"] = color
        return item

    def entry(self, name, value, depth=0):
        """One member as {"n","t","c","a"}. Lists/tuples nest up to 2 dimensions, deeper ones become references."""
        item = {"n": str(name), "t": type(value).__name__, "c": self.color_of(value)}
        if isinstance(value, (list, tuple)) and dimensions(value) > 2:
            item["a"] = [{"n": "More than 2 dimensions", "t": "warning", "c": "orange"}]
        elif isinstance(value, (list, tuple)) and depth < 2:
            item["a"] = [self.cell(value, i, v, depth + 1) for i, v in enumerate(value)]
        else:
            item["a"] = self.show(value)
        return item

    def member_entries(self, obj):
        """The members of a heap object; an element given a color by point(obj, i, color) carries it."""
        entries = []
        for i, (n, v) in enumerate(members(obj)):
            item = self.entry(n, v)
            color = self.element_color(obj, i)
            if color:
                item["c"] = color
            entries.append(item)
        return entries

    def build(self):
        return [{"n": self.name(obj), "t": heap_label(obj), "c": self.color_of(obj),
                 "a": self.member_entries(obj)}
                for obj in list(self.known.values())]


# ------------------------------------------------------------------ Stack: the "s" part
class Stack:
    def __init__(self, heap):
        self.heap = heap

    def scope_name(self, frame):
        name = frame.f_code.co_name
        if name == "<module>":
            return "main"
        owner = frame.f_locals.get("self")
        return f"{type(owner).__name__}.{name}" if is_heap_object(owner) else name

    def variables(self, frame):
        return [{"n": name, "t": type(value).__name__, "c": self.heap.color_of(value), "a": self.heap.show(value)}
                for name, value in frame.f_locals.items()
                if not name.startswith("__") and not (callable(value) and not is_user_class(value))]

    def build(self, frames):
        """{"main": [...], "f": [...], "f#1": [...]}: innermost first; a repeated name gets #1, #2 ..."""
        scopes, counts = {}, {}
        for frame in frames:
            base = self.scope_name(frame)
            counts[base] = counts.get(base, 0) + 1
            scopes[base if counts[base] == 1 else f"{base}#{counts[base] - 1}"] = self.variables(frame)
        return scopes


# ------------------------------------------------------------------ Tracer: follows the program line by line
def _noop(*args, **kwargs):
    """Stand-in for point() / visual(), so programs that call them still run."""


_noop.__module__ = "tracer"       # not "__main__", so it never shows up as a user function


class Tracer:
    def __init__(self, user_file):
        self.user_file = user_file
        self.heap = Heap()
        self.stack = Stack(self.heap)
        self.snapshots = []
        self.pending = {}         # id(frame) -> line that just ran, recorded when the next event arrives

    def is_user_code(self, frame):
        return frame.f_code.co_filename == self.user_file and not is_class_body(frame)

    def user_frames(self, frame):
        """The user's frames from `frame` outwards (innermost first)."""
        frames = []
        while frame is not None:
            if self.is_user_code(frame):
                frames.append(frame)
            frame = frame.f_back
        return frames

    def snapshot(self, frame, line):
        frames = self.user_frames(frame)
        for f in frames:
            for name, value in f.f_locals.items():
                if not name.startswith("__"):
                    self.heap.discover(value)
        self.snapshots.append({"l": line, "s": self.stack.build(frames), "h": self.heap.build(), "v": []})
        self.heap.pending = None                          # point() lasts for one snapshot only

    def trace(self, frame, event, arg):
        """sys.settrace callback. A line is recorded after it has run: when the next line starts or the function returns."""
        if not self.is_user_code(frame):
            self.pending.pop(id(frame), None)
            return None                                   # library code and class bodies are not traced
        if event == "line":
            if id(frame) in self.pending:
                self.snapshot(frame, self.pending[id(frame)])
            self.pending[id(frame)] = frame.f_lineno
        elif event == "return":
            line = self.pending.pop(id(frame), None)
            if line is not None:
                self.snapshot(frame.f_back or frame, line)   # seen from the caller: the finished function is gone
        return self.trace

    def run(self, output):
        with open(self.user_file, encoding="utf-8") as f:
            code = compile(f.read(), self.user_file, "exec")
        heap = self.heap

        def point(obj, *args):
            """point(obj, "red")  |  point(list, i, "red")  |  point(matrix, row, col, "red")"""
            if args and isinstance(args[-1], str):
                heap.point(obj, args[:-1], args[-1])

        point.__module__ = "tracer"   # not "__main__", so it never shows up as a user function
        program = {"__name__": "__main__", "__file__": self.user_file, "point": point, "visual": _noop}
        sys.settrace(self.trace)
        try:
            exec(code, program)
        finally:
            sys.settrace(None)
            with open(output, "w", encoding="utf-8") as f:
                lines = (json.dumps(s, ensure_ascii=False, separators=(",", ":")) for s in self.snapshots)
                f.write("[\n" + ",\n".join(lines) + "\n]\n")


if __name__ == "__main__":
    user_file = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else "main.py")
    Tracer(user_file).run(sys.argv[2] if len(sys.argv) > 2 else "snapshots.json")

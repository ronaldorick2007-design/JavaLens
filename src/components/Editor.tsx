import { useEffect, useMemo, useRef } from "react";
import CodeMirror from "@uiw/react-codemirror";
import { Decoration, EditorView, ViewPlugin, type DecorationSet, type ViewUpdate } from "@codemirror/view";
import { highlightCpp, highlightJava, highlightPython, type Token } from "../scripts/highlight";
import { useTheme } from "./ThemeProvider";

interface Props { content: string; onChange: (value: string) => void; path: string; line?: number | null; prevLine?: number | null; }
type Tokenizer = (text: string) => Token[];

function tokenizerFor(path: string): Tokenizer | null {
    const ext = path.split(".").pop()?.toLowerCase() ?? "";
    if (ext === "java") return highlightJava;
    if (["cpp", "cc", "cxx", "c", "h", "hpp"].includes(ext)) return highlightCpp;
    if (ext === "py") return highlightPython;
    return null;
}

// Colors the code with the tok-* classes (see index.css).
function syntax(tokenize: Tokenizer) {
    return ViewPlugin.fromClass(class {
        decorations: DecorationSet;
        constructor(view: EditorView) { this.decorations = this.build(view); }
        update(update: ViewUpdate) { if (update.docChanged) this.decorations = this.build(update.view); }
        build(view: EditorView) {
            const ranges = [];
            let pos = 0;
            for (const [cls, text] of tokenize(view.state.doc.toString())) {
                if (cls) ranges.push(Decoration.mark({ class: cls }).range(pos, pos + text.length));
                pos += text.length;
            }
            return Decoration.set(ranges);
        }
    }, { decorations: plugin => plugin.decorations });
}

// Visual: current snapshot line (red) and the previous snapshot line (green).
function lineMarks(current?: number | null, previous?: number | null) {
    return EditorView.decorations.of(view => {
        const doc = view.state.doc;
        const marks = [];
        for (const [n, cls] of [[previous, "cm-line-prev"], [current, "cm-line-current"]] as const)
            if (n && n >= 1 && n <= doc.lines) marks.push(Decoration.line({ class: cls }).range(doc.line(n).from));
        return Decoration.set(marks, true);
    });
}

export default function Editor({ content, onChange, path, line, prevLine }: Props) {
    const { theme } = useTheme() as { theme: string };
    const viewRef = useRef<EditorView | null>(null);
    const extensions = useMemo(() => {
        const tokenize = tokenizerFor(path);
        return [...(tokenize ? [syntax(tokenize)] : []), lineMarks(line, prevLine)];
    }, [path, line, prevLine]);

    useEffect(() => {   // keep the current line visible while stepping
        const view = viewRef.current;
        if (view && line && line >= 1 && line <= view.state.doc.lines)
            view.dispatch({ effects: EditorView.scrollIntoView(view.state.doc.line(line).from, { y: "nearest" }) });
    }, [line]);

    return <div className="editor relative min-h-0 flex-1 overflow-hidden">
        <CodeMirror value={content} height="100%" editable theme={theme === "dark" ? "dark" : "light"} extensions={extensions} onCreateEditor={view => { viewRef.current = view; }} onChange={onChange} />
    </div>;
}

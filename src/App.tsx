import { useCallback, useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { newFile, openFile, saveFile, saveFileAs, type OpenedFile } from "./scripts/fileManager";
import { openFolder, type FileEntry } from "./scripts/folderManager";
import { fileName, pathKey } from "./scripts/path";
import { useHotkeys } from "./hooks/useHotkeys";
import Menu from "./components/Menu";
import FolderPanel from "./components/FolderPanel";
import Editor from "./components/Editor";
import Terminal, { type TerminalHandle } from "./components/Terminal";
import JavaVisual from "./components/JavaVisual";
import Documentation from "./components/Documentation";


interface Tab extends OpenedFile { id: number; name: string; dirty: boolean; }
interface VisualState { open: boolean; loading: boolean; json: string; }

export default function App() {
    const [tabs, setTabs] = useState<Tab[]>([]);
    const [activeTab, setActiveTab] = useState<number | null>(null);
    const [folder, setFolder] = useState<{ path: string; entries: FileEntry[] } | null>(null);
    const [folderWidth, setFolderWidth] = useState(260);
    const [folderVisible, setFolderVisible] = useState(true);
    const [terminalOpen, setTerminalOpen] = useState(false);
    const [terminalInitialized, setTerminalInitialized] = useState(false);
    const [terminalHeight, setTerminalHeight] = useState(320);
    const [runCommand, setRunCommand] = useState<string | null>(null);
    const [helpOpen, setHelpOpen] = useState(false);
    const [visuals, setVisuals] = useState<Record<number, VisualState>>({});
    const [lines, setLines] = useState<Record<number, { cur: number; prev: number | null }>>({});
    const terminalRef = useRef<TerminalHandle>(null);
    const currentTab = tabs.find(tab => tab.id === activeTab);
    const currentId = currentTab?.id;
    const visual = currentTab ? visuals[currentTab.id] : undefined;
    const showLines = !!visual?.open && !visual.loading && !visual.json.startsWith("Visual failed:");
    // JavaVisual reports the snapshot's line (and the previous snapshot's line) here.
    const setLine = useCallback((cur: number, prev: number | null) => {
        if (currentId === undefined) return;
        setLines(old => old[currentId]?.cur === cur && old[currentId]?.prev === prev ? old : { ...old, [currentId]: { cur, prev } });
    }, [currentId]);

    // Refresh the opened folder periodically so external changes appear in the tree.
    useEffect(() => {
        if (!folder) return;
        const refresh = async () => {
            try {
                const entries = await invoke<FileEntry[]>("read_folder", { path: folder.path });
                setFolder(current => current?.path === folder.path ? { ...current, entries } : current);
            } catch { /* Folder may temporarily be unavailable. */ }
        };
        void refresh();
        const timer = window.setInterval(refresh, 1500);
        return () => window.clearInterval(timer);
    }, [folder?.path]);

    const addFile = useCallback((file: OpenedFile) => {
        const existing = tabs.find(tab => pathKey(tab.path) === pathKey(file.path));
        if (existing) { setActiveTab(existing.id); return; }
        const tab: Tab = { ...file, id: Date.now(), name: fileName(file.path), dirty: false };
        setTabs(old => [...old, tab]);
        setActiveTab(tab.id);
    }, [tabs]);

    async function handleNew() {
        try {
            const dir = folder?.path ?? await invoke<string>("desktop_dir");   // opened folder, else Desktop
            const path = await newFile(dir);
            if (path) addFile({ path, content: "" });
        } catch (error) { alert(`New file failed:\n${error}`); }
    }
    async function handleOpen() {
        try { const file = await openFile(); if (file) addFile(file); }
        catch (error) { alert(`Open failed:\n${error}`); }
    }
    async function handleOpenFolder() {
        try { const selected = await openFolder(); if (selected) setFolder(selected); }
        catch (error) { alert(`Folder open failed:\n${error}`); }
    }
    async function handleFileClick(path: string) {
        const existing = tabs.find(tab => pathKey(tab.path) === pathKey(path));
        if (existing) { setActiveTab(existing.id); return; }
        try { addFile({ path, content: await invoke<string>("read_file", { path }) }); }
        catch (error) { alert(`Open failed:\n${error}`); }
    }
    function handleClose(id: number) {
        const index = tabs.findIndex(tab => tab.id === id);
        const next = tabs.filter(tab => tab.id !== id);
        setTabs(next);
        setVisuals(old => { const copy = { ...old }; delete copy[id]; return copy; });
        if (activeTab === id) setActiveTab(next.length ? next[Math.min(index, next.length - 1)].id : null);
    }
    function handleContentChange(id: number, content: string) {
        setTabs(old => old.map(tab => tab.id === id ? { ...tab, content, dirty: true } : tab));
    }
    const handleSave = useCallback(async () => {
        if (!currentTab) return;
        try {
            await saveFile(currentTab.path, currentTab.content);
            setTabs(old => old.map(tab => tab.id === currentTab.id ? { ...tab, dirty: false } : tab));
        } catch (error) { alert(`Save failed:\n${error}`); }
    }, [currentTab]);
    async function handleSaveAs() {
        if (!currentTab) return;
        try {
            const path = await saveFileAs(currentTab.content, currentTab.name);
            if (!path) return;
            setTabs(old => old.map(tab => tab.id === currentTab.id ? { ...tab, path, name: fileName(path), dirty: false } : tab));
        } catch (error) { alert(`Save As failed:\n${error}`); }
    }

    async function handleVisual() {
        if (!currentTab) return;
        const id = currentTab.id;
        const previous = visuals[id];
        if (previous?.open && !previous.loading) {
            setVisuals(old => ({ ...old, [id]: { ...old[id], open: false } }));
            return;
        }
        const ext = currentTab.path.split(".").pop()?.toLowerCase();
        const language = ext === "py" ? "python" : ext === "java" ? "java" : ["cpp", "cc", "cxx"].includes(ext ?? "") ? "cpp" : "";
        if (!language) return;
        setVisuals(old => ({ ...old, [id]: { open: true, loading: true, json: "" } }));
        try {
            await saveFile(currentTab.path, currentTab.content);
            setTabs(old => old.map(tab => tab.id === id ? { ...tab, dirty: false } : tab));
            const result = await invoke<string>("visual_trace", { language, sourcePath: currentTab.path, sourceContent: currentTab.content });
            setVisuals(old => ({ ...old, [id]: { open: true, loading: false, json: result } }));
        } catch (error) {
            setVisuals(old => ({ ...old, [id]: { open: true, loading: false, json: `Visual failed:\n${String(error)}` } }));
        }
    }

    const toggleFolder = useCallback(() => setFolderVisible(v => !v), []);
    const toggleTerminal = useCallback(() => { setTerminalInitialized(true); setTerminalOpen(v => !v); }, []);
    const closeTerminal = useCallback(() => { setTerminalOpen(false); setTerminalInitialized(false); setRunCommand(null); }, []);
    const runCurrent = useCallback(async () => {
        if (!currentTab) return;
        const ext = currentTab.path.split(".").pop()?.toLowerCase();
        if (!["java", "cpp", "cc", "cxx", "py"].includes(ext ?? "")) return;
        try {
            await saveFile(currentTab.path, currentTab.content);
            setTabs(old => old.map(tab => tab.id === currentTab.id ? { ...tab, dirty: false } : tab));
        } catch (error) { alert(`Save before run failed:\n${error}`); return; }

        const quote = (value: string) => `'${value.replace(/'/g, "'\\''")}'`;
        const source = quote(currentTab.path);
        const name = currentTab.name.replace(/\.[^.]+$/, "");
        const cd = `cd ${quote(currentTab.path.replace(/[\\/][^\\/]*$/, ""))} && `;
        let command = "";

        if (ext === "java") {
            const packageName = currentTab.content.match(/^\s*package\s+([\w.]+)\s*;/m)?.[1];
            const className = currentTab.content.match(/public\s+(?:class|record|enum|interface)\s+(\w+)/)?.[1] ?? name;
            const target = packageName ? `${packageName}.${className}` : className;
            command = `${cd}javac -d . ${source} && java -cp . ${quote(target)}\r`;
        } else if (["cpp", "cc", "cxx"].includes(ext ?? "")) {
            const output = quote(name);
            command = `${cd}g++ ${source} -o ${output} && ./${output}\r`;
        } else if (ext === "py") {
            command = `${cd}python3 ${source}\r`;
        }

        setTerminalInitialized(true);
        setTerminalOpen(true);
        setRunCommand(command);
    }, [currentTab]);
    useHotkeys(handleSave, toggleFolder, toggleTerminal);
    useEffect(() => {
        if (runCommand) { terminalRef.current?.run(runCommand); setRunCommand(null); }
    }, [runCommand, terminalInitialized]);

    function resizeFolder(event: React.PointerEvent<HTMLDivElement>) {
        event.preventDefault(); const startX = event.clientX; const startWidth = folderWidth;
        function move(e: PointerEvent) { setFolderWidth(Math.max(180, Math.min(600, startWidth + e.clientX - startX))); }
        function up() { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); }
        window.addEventListener("pointermove", move); window.addEventListener("pointerup", up);
    }
    function resizeTerminal(event: React.PointerEvent<HTMLDivElement>) {
        event.preventDefault(); const startY = event.clientY; const startHeight = terminalHeight;
        function move(e: PointerEvent) { setTerminalHeight(Math.max(120, Math.min(600, startHeight + startY - e.clientY))); }
        function up() { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); }
        window.addEventListener("pointermove", move); window.addEventListener("pointerup", up);
    }

    return <div className="flex h-full flex-col overflow-hidden bg-white text-neutral-900">
        <Menu onNew={handleNew} onOpen={handleOpen} onOpenFolder={handleOpenFolder} onSave={handleSave} onSaveAs={handleSaveAs} onToggleFolder={toggleFolder} onToggleTerminal={toggleTerminal} onRun={runCurrent} onVisual={handleVisual} onHelp={() => setHelpOpen(v => !v)} hasFile={!!currentTab} isRunnable={!!currentTab && /\.(java|cpp|cc|cxx|py)$/i.test(currentTab.path)} visualOpen={!!currentTab && !!visuals[currentTab.id]?.open} visualLoading={!!currentTab && !!visuals[currentTab.id]?.loading} />
        <div className="relative flex min-h-0 flex-1 overflow-hidden">
            {helpOpen && <div className="absolute inset-0 z-10 bg-white text-neutral-900" style={{ "--border": "var(--line)", "--hover": "rgba(128,128,128,0.15)", "--muted": "#737373", "--text": "inherit" } as React.CSSProperties}><Documentation /></div>}
            <FolderPanel folder={folder} width={folderWidth} visible={folderVisible} onFileClick={handleFileClick} onResize={resizeFolder} />
            <main className="flex min-w-0 min-h-0 flex-1 flex-col overflow-hidden">
                <div className="flex shrink-0 overflow-x-auto border-b border-neutral-300 bg-neutral-50">
                    {tabs.map(tab => <div key={tab.id} className={`flex cursor-pointer items-center gap-2 whitespace-nowrap border-r border-neutral-300 px-3 py-2 text-sm ${activeTab === tab.id ? "bg-red-500 text-white" : "hover:bg-neutral-100"}`} onClick={() => setActiveTab(tab.id)}>
                        <span className="max-w-[200px] truncate">{tab.name}{tab.dirty && " •"}</span>
                        <button className="rounded px-1 text-neutral-500 hover:bg-neutral-200 hover:text-neutral-900" onClick={e => { e.stopPropagation(); handleClose(tab.id); }}>×</button>
                    </div>)}
                </div>
                {currentTab ? <div className="flex min-h-0 flex-1 overflow-hidden">
                    <div className={`flex h-full min-w-0 min-h-0 flex-col ${visuals[currentTab.id]?.open ? "w-1/2 border-r border-neutral-300" : "w-full"}`}>
                        <Editor content={currentTab.content} path={currentTab.path} line={showLines ? lines[currentTab.id]?.cur : null} prevLine={showLines ? lines[currentTab.id]?.prev : null} onChange={value => handleContentChange(currentTab.id, value)} />
                    </div>
                    {visuals[currentTab.id]?.open && <section className="flex min-w-0 min-h-0 w-1/2 flex-col overflow-hidden bg-neutral-50">
                        {visuals[currentTab.id]?.loading ? <div className="flex h-full items-center justify-center gap-3 text-sm"><span className="h-6 w-6 animate-spin rounded-full border-[3px] border-red-500 border-t-transparent" />Running visual…</div> : (visuals[currentTab.id]?.json.startsWith("Visual failed:") ? <pre className="p-3 text-xs whitespace-pre-wrap text-red-600">{visuals[currentTab.id]?.json}</pre> : <JavaVisual snapshots={visuals[currentTab.id]?.json ?? "[]"} setLine={setLine} />)}
                    </section>}
                </div> : <div className="flex min-h-0 flex-1 items-center justify-center text-sm text-neutral-400">Open a file to view its contents</div>}
                {terminalInitialized && <>
                    <div className={`h-1 shrink-0 cursor-row-resize hover:bg-neutral-300 ${terminalOpen ? "" : "hidden"}`} onPointerDown={resizeTerminal} />
                    <div className={`shrink-0 overflow-hidden border-t border-neutral-300 ${terminalOpen ? "" : "hidden"}`} style={{ height: terminalHeight }}>
                        <div className="flex h-7 items-center justify-between border-b border-neutral-200 bg-neutral-50 px-2 text-xs text-neutral-500">
                            <span>Terminal</span>
                            <button aria-label="Close terminal" title="Close terminal" className="rounded px-2 text-neutral-500 hover:bg-neutral-200 hover:text-neutral-900" onClick={closeTerminal}>×</button>
                        </div>
                        <div className="h-[calc(100%-28px)]"><Terminal ref={terminalRef} cwd={folder?.path ?? null} /></div>
                    </div>
                </>}
            </main>
        </div>
    </div>;
}

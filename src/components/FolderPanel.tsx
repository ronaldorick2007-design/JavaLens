import { useState } from "react";
import type { FileEntry } from "../scripts/folderManager";

function FileTree({ entries, onFileClick, level = 0 }: { entries: FileEntry[]; onFileClick: (path: string) => void; level?: number }) {
    const [expanded, setExpanded] = useState<Set<string>>(new Set());
    return <>
        {entries.map((entry) => <div key={entry.path}>
            <div className="flex cursor-pointer select-none items-center gap-1.5 truncate py-1 pr-2 text-sm hover:bg-neutral-100" style={{ paddingLeft: `${level * 16 + 8}px` }} onClick={() => {
                if (entry.is_dir) setExpanded(old => { const next = new Set(old); if (next.has(entry.path)) next.delete(entry.path); else next.add(entry.path); return next; });
                else onFileClick(entry.path);
            }}>
                <span className="shrink-0">{entry.is_dir ? (expanded.has(entry.path) ? "📂" : "📁") : "📄"}</span>
                <span className="truncate">{entry.name}</span>
            </div>
            {entry.is_dir && expanded.has(entry.path) && <FileTree entries={entry.children} onFileClick={onFileClick} level={level + 1} />}
        </div>)}
    </>;
}


interface Props {
    folder: { path: string; entries: FileEntry[] } | null;
    width: number;
    visible: boolean;
    onFileClick: (path: string) => void;
    onResize: (event: React.PointerEvent<HTMLDivElement>) => void;
}

export default function FolderPanel({ folder, width, visible, onFileClick, onResize }: Props) {
    if (!visible) return null;
    return <>
        <aside className="flex shrink-0 flex-col overflow-hidden border-r border-neutral-300" style={{ width }}>
            <div className="shrink-0 truncate border-b border-neutral-300 px-3 py-2 text-sm font-semibold">{folder?.path.split(/[\\/]/).pop() ?? "No folder selected"}</div>
            <div className="min-h-0 flex-1 overflow-auto py-1">
                {folder ? <FileTree entries={folder.entries} onFileClick={onFileClick} /> : <div className="px-3 py-2 text-sm text-neutral-400">Open a folder to browse files</div>}
            </div>
        </aside>
        <div className="w-1 shrink-0 cursor-col-resize bg-transparent hover:bg-neutral-300" onPointerDown={onResize} />
    </>;
}

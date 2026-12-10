import { open } from "@tauri-apps/plugin-dialog";
import { invoke } from "@tauri-apps/api/core";

export interface FileEntry {
    name: string;
    path: string;
    is_dir: boolean;
    children: FileEntry[];
}

export async function openFolder(): Promise<{
    path: string;
    entries: FileEntry[];
} | null> {
    const path = await open({
        directory: true,
        multiple: false,
    });

    if (!path) return null;

    const entries = await invoke<FileEntry[]>("read_folder", { path });

    return {
        path,
        entries,
    };
}

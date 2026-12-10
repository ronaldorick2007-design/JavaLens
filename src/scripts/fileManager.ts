import { open, save } from "@tauri-apps/plugin-dialog";
import { invoke } from "@tauri-apps/api/core";

export interface OpenedFile {
    path: string;
    content: string;
}

export async function openFile(): Promise<OpenedFile | null> {
    const path = await open({
        multiple: false,
        directory: false,
    });

    if (!path) return null;

    const content = await invoke<string>("read_file", { path });

    return {
        path,
        content,
    };
}

export async function saveFile(
    path: string,
    content: string
): Promise<void> {
    await invoke("write_file", { path, content });
}

export async function saveFileAs(
    content: string,
    defaultName: string
): Promise<string | null> {
    const path = await save({
        defaultPath: defaultName,
    });

    if (!path) return null;

    await invoke("write_file", { path, content });

    return path;
}

// New file: asks for a name inside `dir`, creates it empty and returns its path.
export async function newFile(dir: string): Promise<string | null> {
    const slash = dir.includes("\\") ? "\\" : "/";
    const path = await save({ defaultPath: `${dir}${slash}untitled` });

    if (!path) return null;

    await invoke("write_file", { path, content: "" });

    return path;
}

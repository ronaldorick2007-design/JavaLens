export function pathKey(path: string) {
    return path.replace(/\\/g, "/").toLowerCase();
}


export function fileName(path: string) {
    return path.split(/[\\/]/).pop() ?? path;
}

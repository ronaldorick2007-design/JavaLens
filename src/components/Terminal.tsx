import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import { Terminal as XTerminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import "@xterm/xterm/css/xterm.css";
import { useTheme } from "./ThemeProvider";

const xtermTheme = (dark: boolean) => dark ? { background: "#000000", foreground: "#ffffff" } : { background: "#ffffff", foreground: "#000000" };

export interface TerminalHandle { run: (command: string) => void; }

const Terminal = forwardRef<TerminalHandle, { cwd: string | null }>(function Terminal({ cwd }, ref) {
    const containerRef = useRef<HTMLDivElement>(null);
    const idRef = useRef<number | null>(null);
    const queued = useRef<string | null>(null);
    const xtermRef = useRef<XTerminal | null>(null);
    const { theme } = useTheme() as { theme: string };
    useEffect(() => { if (xtermRef.current) xtermRef.current.options.theme = xtermTheme(theme === "dark"); }, [theme]);

    const run = (command: string) => {
        if (idRef.current !== null) void invoke("terminal_write", { id: idRef.current, data: command });
        else queued.current = command;
    };
    useImperativeHandle(ref, () => ({ run }));

    useEffect(() => {
        if (!containerRef.current) return;
        const terminal = new XTerminal({ cursorBlink: true, fontFamily: "system-ui, -apple-system, BlinkMacSystemFont, \"Segoe UI\", sans-serif", fontSize: 13, theme: xtermTheme(theme === "dark") });
        xtermRef.current = terminal;
        const fit = new FitAddon();
        terminal.loadAddon(fit);
        terminal.open(containerRef.current);
        fit.fit();
        let unlisten: (() => void) | undefined;
        let disposed = false;

        async function start() {
            const id = await invoke<number>("terminal_start", { cwd });
            if (disposed) { await invoke("terminal_close", { id }); return; }
            idRef.current = id;
            unlisten = await listen<{ id: number; data: string }>("terminal-output", event => {
                if (event.payload.id === idRef.current) terminal.write(event.payload.data);
            });
            terminal.onData(data => { if (idRef.current !== null) void invoke("terminal_write", { id: idRef.current, data }); });
            terminal.onResize(({ cols, rows }) => { if (idRef.current !== null) void invoke("terminal_resize", { id: idRef.current, cols, rows }); });
            fit.fit();
            if (queued.current) { const command = queued.current; queued.current = null; run(command); }
        }
        void start();
        const observer = new ResizeObserver(() => fit.fit());
        observer.observe(containerRef.current);
        return () => {
            disposed = true;
            observer.disconnect();
            unlisten?.();
            if (idRef.current !== null) void invoke("terminal_close", { id: idRef.current });
            idRef.current = null;
            terminal.dispose();
        };
    }, [cwd]);
    return <div ref={containerRef} className="terminal h-full w-full overflow-hidden" />;
});
export default Terminal;

import { useEffect } from "react";

export function useHotkeys(onSave: () => void, onToggleFolder: () => void, onToggleTerminal: () => void) {
    useEffect(() => {
        function handleKey(event: KeyboardEvent) {
            if (!(event.ctrlKey || event.metaKey)) return;
            const key = event.key.toLowerCase();
            if (key === "s") { event.preventDefault(); onSave(); }
            if (key === "b") { event.preventDefault(); onToggleFolder(); }
            if (key === "j") { event.preventDefault(); onToggleTerminal(); }
        }
        window.addEventListener("keydown", handleKey);
        return () => window.removeEventListener("keydown", handleKey);
    }, [onSave, onToggleFolder, onToggleTerminal]);
}

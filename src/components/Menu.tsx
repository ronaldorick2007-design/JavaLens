import { useTheme } from "./ThemeProvider";

interface Props {
    onNew: () => void;
    onOpen: () => void;
    onOpenFolder: () => void;
    onSave: () => void;
    onSaveAs: () => void;
    onToggleFolder: () => void;
    onToggleTerminal: () => void;
    onRun: () => void;
    onVisual: () => void;
    onHelp: () => void;
    hasFile: boolean;
    isRunnable: boolean;
    visualOpen: boolean;
    visualLoading: boolean;
}

export default function Menu(props: Props) {
    const { theme, setTheme } = useTheme() as { theme: string; setTheme: (theme: string) => void };
    const button = "rounded px-3 py-1.5 text-sm hover:bg-neutral-200 disabled:opacity-40";
    return (
      <header className="flex shrink-0 items-center gap-1 border-b border-neutral-300 bg-neutral-50 p-1.5">
        {/* Logo */}
        <div className="flex shrink-0 items-center gap-2 mr-3">
          <span className="flex h-6 w-6 items-center justify-center bg-red-600 text-sm font-bold text-white">
            J
          </span>
          <span className="font-semibold">JavaLens</span>
        </div>

        {/* File Actions */}
        <button className={button} onClick={props.onNew}>New</button>
        <button className={button} onClick={props.onOpen}>Open</button>
        <button className={button} onClick={props.onOpenFolder}>Open Folder</button>
        <button className={button} disabled={!props.hasFile} onClick={props.onSave}>Save</button>
        <button className={button} disabled={!props.hasFile} onClick={props.onSaveAs}>Save As</button>

        {/* Execution */}
        <button className={button} disabled={!props.isRunnable} onClick={props.onRun}>
          Run
        </button>

        <button
          className={`${button} ${props.visualOpen ? "bg-red-500 text-white" : ""}`}
          disabled={!props.isRunnable}
          onClick={props.onVisual}
        >
          {props.visualLoading && (
            <span className="mr-1 inline-block h-3 w-3 animate-spin rounded-full border-2 border-red-500 border-t-transparent align-[-2px]" />
          )}
          Visual
        </button>

        {/* View Controls */}
        <button className={button} onClick={props.onToggleFolder}>
          Folder <span className="text-neutral-500">Ctrl+B</span>
        </button>

        <button className={button} onClick={props.onToggleTerminal}>
          Terminal <span className="text-neutral-500">Ctrl+J</span>
        </button>

        {/* Right Actions */}
        <button
          className={`${button} ml-auto`}
          onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
        >
          {theme === "dark" ? "Light" : "Dark"}
        </button>

        <button className={button} onClick={props.onHelp}>
          Help
        </button>
      </header>
    );
}

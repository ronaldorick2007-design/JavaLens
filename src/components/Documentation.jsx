
import { useState } from "react";

const sections = [
  {
    title: "1. What is JavaLens?",
    content: (
      <>
        <p>JavaLens is a code execution visualizer for <b>C++</b>, <b>Python</b>, and <b>Java</b>. It displays program execution, variable values, objects, and data structures.</p>
        <p>Language detection is automatic. No language selection is required.</p>
      </>
    ),
  },
  {
    title: "2. Getting Started",
    content: (
      <>
        <ol>
          <li>Click <b>New</b> to create a file, or <b>Open</b> to open an existing file.</li>
          <li>Alternatively, use <b>Open Folder</b> to open a project.</li>
          <li>Write your program and save it.</li>
          <li>Click <b>Run</b> to execute the program and generate snapshots.</li>
          <li>Click <b>Visual</b> to inspect the execution.</li>
        </ol>
        <p><b>Language requirements</b></p>
        <ul>
          <li><b>C++:</b> No additional header or function definition is required. JavaLens automatically injects the tracking code.</li>
          <li><b>Python:</b> No <code>point()</code> definition is required. JavaLens handles it automatically.</li>
          <li><b>Java:</b> If using <code>point()</code>, add the three static method signatures inside <code>Main</code>.</li>
        </ul>
        <Code>{`static void point(Object obj, String color) {}
static void point(Object array, int index, String color) {}
static void point(Object matrix, int row, int col, String color) {}`}</Code>
        <p>These empty methods are required for Java compilation whenever <code>point()</code> is called, even during normal Run without visualization.</p>
      </>
    ),
  },
  {
    title: "3. Understanding the Interface",
    content: (
      <>
        <table>
          <thead><tr><th>Menu</th><th>Function</th></tr></thead>
          <tbody>
            <tr><td><b>New</b></td><td>Creates a file in the selected folder, otherwise on Desktop.</td></tr>
            <tr><td><b>Open</b></td><td>Opens an existing file.</td></tr>
            <tr><td><b>Open Folder</b></td><td>Opens a folder as a workspace.</td></tr>
            <tr><td><b>Save</b></td><td>Saves the current file.</td></tr>
            <tr><td><b>Save As</b></td><td>Saves under a new name or location.</td></tr>
            <tr><td><b>Run</b></td><td>Executes the program and generates snapshots.</td></tr>
            <tr><td><b>Visual</b></td><td>Toggles the execution visualizer.</td></tr>
            <tr><td><b>Folder</b></td><td>Toggles the right-side panel.</td></tr>
            <tr><td><b>Terminal</b></td><td>Toggles the bottom terminal.</td></tr>
            <tr><td><b>Dark / Light</b></td><td>Changes the application theme.</td></tr>
            <tr><td><b>Help</b></td><td>Opens documentation.</td></tr>
          </tbody>
        </table>
        <p><b>Keyboard shortcuts:</b> Ctrl+B — Folder; Ctrl+J — Terminal.</p>
      </>
    ),
  },
  {
    title: "4. Understanding the Visualizer",
    content: (
      <>
        <p>The <b>Visual</b> button controls the visualizer:</p>
        <ul>
          <li>First click: Opens the visualizer.</li>
          <li>Second click: Closes the visualizer.</li>
          <li>Next click: Reruns visualization and opens it again.</li>
        </ul>
        <p><b>Visualizer components</b></p>
        <ul>
          <li><b>Execution position:</b> Shows the current source-code position.</li>
          <li><b>Scopes:</b> Displays variables and their values.</li>
          <li><b>Heap:</b> Displays objects and dynamically allocated data.</li>
          <li><b>Visual Graph:</b> Shows relationships between data structures.</li>
        </ul>
        <p>Navigate through snapshots to observe changes during execution. <b>Run</b> executes the program; <b>Visual</b> controls visualization.</p>
      </>
    ),
  },
  {
    title: "5. Supported Data Structures",
    content: (
      <>
        <ul>
          <li><b>Variables:</b> Integers, floating-point values, characters and booleans.</li>
          <li><b>Arrays:</b> One-dimensional arrays.</li>
          <li><b>Matrices:</b> Two-dimensional arrays.</li>
          <li><b>Objects:</b> Objects, fields and nested references.</li>
          <li><b>Linked lists:</b> Nodes and connections.</li>
          <li><b>Trees:</b> Parent-child relationships.</li>
          <li><b>Graphs:</b> Vertices and connections.</li>
        </ul>
        <p>Multidimensional array visualization is limited to two dimensions.</p>
      </>
    ),
  },
  {
    title: "6. Using point() (Optional)",
    content: (
      <>
        <p><code>point()</code> is an optional highlighting feature that identifies specific objects, variables, array elements or matrix elements using colors.</p>
        <p><b>Usage across languages</b></p>
        <table>
          <thead><tr><th>Usage</th><th>Java</th><th>Python</th><th>C++</th></tr></thead>
          <tbody>
            <tr><td>Object</td><td><code>point(node, "red");</code></td><td><code>point(node, "red")</code></td><td><code>point(&amp;node, "red");</code></td></tr>
            <tr><td>Array element</td><td><code>point(arr, 2, "blue");</code></td><td><code>point(arr, 2, "blue")</code></td><td><code>point(&amp;arr[2], "blue");</code></td></tr>
            <tr><td>Matrix element</td><td><code>point(matrix, 1, 2, "green");</code></td><td><code>point(matrix, 1, 2, "green")</code></td><td><code>point(&amp;matrix[1][2], "green");</code></td></tr>
          </tbody>
        </table>
        <p><b>Java method signatures</b></p>
        <p>Declare these three static methods inside <code>Main</code>:</p>
        <Code>{`static void point(Object obj, String color) {}
static void point(Object array, int index, String color) {}
static void point(Object matrix, int row, int col, String color) {}`}</Code>
        <p>These declarations are necessary whenever Java code uses <code>point()</code>, including normal Run mode. They are empty placeholders; JavaLens handles highlighting during visualization.</p>
        <p><b>Language-specific notes</b></p>
        <ul>
          <li><b>Java:</b> Requires all three static method signatures when using <code>point()</code>.</li>
          <li><b>Python:</b> No function definition required. JavaLens handles highlighting automatically.</li>
          <li><b>C++:</b> Use <code>&amp;</code> to pass the address of the variable or array element. No additional header or function definition is required.</li>
        </ul>
        <p><b>Supported colors:</b> <code>red</code>, <code>green</code>, <code>blue</code>, <code>purple</code>, <code>orange</code>.</p>
        <p>Array and matrix indices start from <code>0</code>. Highlighting is optional.</p>
      </>
    ),
  },
  {
    title: "7. Troubleshooting",
    content: (
      <>
        <ul>
          <li><b>Snapshots not generated:</b> Check program execution and click <b>Run</b> again.</li>
          <li><b>Java compilation error:</b> Add all three static <code>point()</code> signatures inside <code>Main</code> if using <code>point()</code>.</li>
          <li><b>Visualizer not opening:</b> Ensure execution completed and snapshots were generated, then click <b>Visual</b>.</li>
          <li><b>C++ memory information missing:</b> Check successful execution and tracking instrumentation.</li>
          <li><b>Data structure missing:</b> Check initialization and execution flow.</li>
          <li><b>Highlight missing:</b> Check references, indices and color spelling.</li>
        </ul>
      </>
    ),
  },
  {
    title: "8. Feedback & Suggestions",
    content: (
      <>
        <p>JavaLens is a work in progress. Feedback, bug reports and feature suggestions are welcome.</p>
        <ul>
          <li><b>Bug report:</b> Describe the issue and expected behaviour.</li>
          <li><b>Feature request:</b> Suggest useful improvements.</li>
          <li><b>General feedback:</b> Share questions and suggestions.</li>
        </ul>
        <p><a href="https://github.com/ronaldorick2007-design/JavaLens/issues/new" target="_blank" rel="noreferrer">Report a bug or suggest a feature</a></p>
        <p><a href="https://github.com/ronaldorick2007-design/JavaLens/discussions" target="_blank" rel="noreferrer">General feedback and discussions</a></p>
        <p>Thanks for using JavaLens!</p>
      </>
    ),
  },
];

function Code({ children }) {
  const [copied, setCopied] = useState(false);

  async function copyCode() {
    try {
      await navigator.clipboard.writeText(String(children));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1400);
    } catch {
      setCopied(false);
    }
  }

  return (
    <pre className="guide-code">
      <button type="button" className="guide-copy" onClick={copyCode}
        aria-label="Copy code" title="Copy code">
        {copied ? "Copied" : "Copy"}
      </button>
      <code>{children}</code>
    </pre>
  );
}

export default function Documentation() {
  const [openSection, setOpenSection] = useState(0);

  return (
    <main className="h-full max-h-full min-h-0 w-full min-w-0 overflow-x-hidden overflow-y-auto overscroll-y-contain px-4 py-8 text-[var(--text)]">
      <header className="mb-6">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[var(--muted)]">JavaLens Documentation</p>
        <h1 className="mt-2 text-3xl font-bold">User Guide</h1>
        <p className="mt-2 text-sm text-[var(--muted)]">Learn to run programs and visualize execution, variables, objects and data structures.</p>
      </header>
      <div className="space-y-3">
        {sections.map((section, index) => {
          const isOpen = openSection === index;
          return (
            <section key={section.title} className="overflow-hidden rounded-xl border border-[var(--border)]">
              <button type="button" aria-expanded={isOpen}
                aria-controls={`documentation-panel-${index}`}
                onClick={() => setOpenSection(current => current === index ? -1 : index)}
                className="flex w-full cursor-pointer items-center justify-between gap-4 px-4 py-4 text-left font-semibold transition hover:bg-[var(--hover)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px]">
                <span>{section.title}</span>
                <span className="text-[var(--muted)]" aria-hidden="true">{isOpen ? "−" : "+"}</span>
              </button>
              {isOpen && (
                <div id={`documentation-panel-${index}`} className="guide-content border-t border-[var(--border)] px-4 py-4">
                  {section.content}
                </div>
              )}
            </section>
          );
        })}
      </div>
      <style>{`
        .guide-content { font-size: 0.9rem; line-height: 1.6; overflow-wrap: anywhere; }
        .guide-content p { margin: 0.5rem 0; }
        .guide-content ul, .guide-content ol { padding-left: 1.25rem; }
        .guide-content ul { list-style: disc; }
        .guide-content ol { list-style: decimal; }
        .guide-content li { margin: 0.2rem 0; }
        .guide-code { position: relative; max-width: 100%; overflow-x: auto; margin: 0.5rem 0 0.75rem; padding: 2.2rem 0.8rem 0.7rem; border: 1px solid var(--border); border-radius: 0.65rem; background: var(--code-bg, var(--hover)); font: 0.8rem/1.5 ui-monospace, SFMono-Regular, Menlo, monospace; white-space: pre; }
        .guide-copy { position: absolute; top: 0.4rem; right: 0.5rem; padding: 0.2rem 0.55rem; border: 1px solid var(--border); border-radius: 0.4rem; background: var(--hover); color: var(--text); font: 0.7rem/1.4 ui-sans-serif, system-ui, sans-serif; cursor: pointer; }
        .guide-copy:hover { opacity: 0.8; }
        .guide-copy:focus-visible { outline: 2px solid currentColor; outline-offset: 2px; }
        .guide-content code:not(pre code) { border-radius: 0.25rem; padding: 0.1rem 0.25rem; background: var(--hover); font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
        .guide-content a { text-decoration: underline; text-underline-offset: 3px; }
      `}</style>
    </main>
  );
}

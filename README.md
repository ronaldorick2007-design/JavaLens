<div align="center">

# JavaLens

**A lightweight desktop code editor that lets you *see* your program run.**
Step through Java, Python and C++ code and watch variables, scopes and heap objects change line by line.

[![Build](https://github.com/ronaldorick2007-design/JavaLens/actions/workflows/build.yaml/badge.svg)](https://github.com/ronaldorick2007-design/JavaLens/actions/workflows/build.yaml)
[![Latest release](https://img.shields.io/github/v/release/ronaldorick2007-design/JavaLens?include_prereleases)](https://github.com/ronaldorick2007-design/JavaLens/releases)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

[Download](#-download--install) · [Features](#-features) · [Develop](#-install-for-development) · [Contribute](#-contributing)

</div>

---

## Why JavaLens?

Most beginners learn programming by guessing what the computer is doing. JavaLens shows it:
write code, press **Visual**, and step forward and backward through the execution while a
graph, a scope table and a heap view update on every line.

## ✨ Features

- **Code editor**: CodeMirror-based editor with syntax highlighting, multiple tabs, and
  New / Open / Save / Save As.
- **Folder panel**: open a whole project folder and browse its files.
- **Integrated terminal**: a real terminal (PTY) inside the app.
- **One-click Run** for `.java`, `.py`, `.cpp` / `.cc` / `.cxx` files.
- **Visual execution trace** (the main feature), with three tabs:
  - **Visual**: an object graph (Cytoscape) showing how objects reference each other,
    with focus, depth and direction controls.
  - **Scopes**: the variables of each stack frame at the current step.
  - **Heap**: every tracked object and its fields. Arrays and nested objects can be collapsed.
- **Playback controls**: play, pause, step forward and back, and jump to any step.
  The current line is highlighted in the editor.
- **Light and dark theme**, and a built-in documentation page.
- Runs **fully offline**. Your code never leaves your computer.

### Keyboard shortcuts

| Shortcut | Action |
|---|---|
| `Ctrl/Cmd + S` | Save |
| `Ctrl/Cmd + B` | Toggle folder panel |
| `Ctrl/Cmd + J` | Toggle terminal |

## 📦 Download & install

1. Open the **[Releases page](https://github.com/YOUR_USERNAME/JavaLens/releases)**.
2. Download the installer for your system from **Assets**:

   | System | File |
   |---|---|
   | Windows | `JavaLens_x.y.z_x64-setup.exe` or `.msi` |
   | macOS, Apple Silicon (M1/M2/M3/M4) | `JavaLens_x.y.z_aarch64.dmg` |
   | macOS, Intel | `JavaLens_x.y.z_x64.dmg` |
   | Linux (Debian/Ubuntu) | `JavaLens_x.y.z_amd64.deb` |
   | Linux (any distro) | `JavaLens_x.y.z_amd64.AppImage` |
   | Linux (Fedora/RHEL) | `JavaLens-x.y.z-1.x86_64.rpm` |

3. Install it:
   - **Windows**: run the installer. If SmartScreen says *"Windows protected your PC"*, click
     **More info → Run anyway**. The app is not code-signed yet.
   - **macOS**: open the `.dmg` and drag JavaLens to Applications. On first launch, right-click
     the app → **Open** → **Open**. The app is not notarized yet. If macOS says the app is
     "damaged", run `xattr -cr /Applications/JavaLens.app` once.
   - **Linux**:
     ```bash
     sudo apt install ./JavaLens_*_amd64.deb      # Debian / Ubuntu
     # or
     chmod +x JavaLens_*_amd64.AppImage && ./JavaLens_*_amd64.AppImage
     ```

### Tools you need on your computer

JavaLens runs your code with the compilers **already installed on your machine**. They are not
bundled in the installer.

| Language | Needed for Run | Needed for Visual |
|---|---|---|
| **Java** | JDK 17+ (`javac`, `java`) | JDK 17+ (uses the `jdk.jdi` module, so a full JDK, not just a JRE) |
| **Python** | Python 3 (`python3` on Linux/macOS) | Python 3 |
| **C++** | `g++` with C++20 | `g++` + LLDB development libraries (Linux/macOS only) |

Check your setup in a terminal:

```bash
javac -version && java -version
python3 --version        # on Windows: python --version
g++ --version
```

> **Windows note:** the Visual button uses `python`, but the terminal **Run** button for Python
> currently types `python3`. If that fails, run the file manually, or see
> [Known limitations](#-known-limitations).

## 🚀 Quick start

1. Launch JavaLens and open a file (**Open**) or a folder (**Open Folder**), or create a new one.
2. Write or open a `.java`, `.py` or `.cpp` program.
3. Click **Run** to execute it in the terminal.
4. Click **Visual** to trace it, then use the playback controls to step through.
5. Switch between the **Visual**, **Scopes** and **Heap** tabs.

## 🛠 Install for development

### Prerequisites

| Tool | Version | Notes |
|---|---|---|
| [Node.js](https://nodejs.org) | 22 or newer (`^20.19` also works) | includes `npm` |
| [Rust](https://rustup.rs) | stable, 1.90+ | install with `rustup` |
| Tauri system libraries | | see the OS-specific steps below |
| JDK 17+, Python 3, g++ | | only to test Run and Visual |

### 1. OS-specific setup

<details>
<summary><b>Windows</b></summary>

1. Install **Microsoft C++ Build Tools** ("Desktop development with C++").
2. WebView2 is already included in Windows 10 (recent) and 11.
3. Install Node.js and Rust (`rustup-init.exe`), then restart the terminal.
</details>

<details>
<summary><b>macOS</b></summary>

```bash
xcode-select --install
```
Then install Node.js and Rust.
</details>

<details>
<summary><b>Linux (Debian / Ubuntu)</b></summary>

```bash
sudo apt update
sudo apt install -y libwebkit2gtk-4.1-dev build-essential curl wget file \
  libxdo-dev libssl-dev librsvg2-dev patchelf libayatana-appindicator3-dev
```
Other distros: see the [Tauri prerequisites](https://tauri.app/start/prerequisites/).
</details>

### 2. Get the code and run

```bash
git clone https://github.com/YOUR_USERNAME/JavaLens.git
cd JavaLens
npm ci                 # install JS dependencies
npm run tauri dev      # starts Vite + the desktop app with hot reload
```

The first run compiles the Rust side and takes a few minutes. Later runs are fast.

### 3. Useful commands

| Command | What it does |
|---|---|
| `npm run tauri dev` | Run the full desktop app in development mode |
| `npm run dev` | Frontend only, in the browser (Tauri features such as files, terminal and Visual will not work) |
| `npm run build` | Type-check (`tsc`) and build the frontend |
| `npm run lint` | Run ESLint. **Must pass before a pull request.** |
| `npm run tauri build` | Build a real installer for your own OS |

Installers are written to `src-tauri/target/release/bundle/`.

### Project structure

```
JavaLens/
├── .github/workflows/build.yaml   # CI: lint, build installers, create the release
├── src/                           # React + TypeScript frontend
│   ├── App.tsx                    # app shell, tabs, run / visual logic
│   ├── components/
│   │   ├── Editor.tsx             # code editor (CodeMirror)
│   │   ├── FolderPanel.tsx        # project file tree
│   │   ├── Terminal.tsx           # xterm.js terminal
│   │   ├── JavaVisual.jsx         # Visual / Scopes / Heap viewer
│   │   ├── Documentation.jsx      # in-app help
│   │   ├── Menu.tsx               # top bar
│   │   └── ThemeProvider.tsx      # light / dark theme
│   ├── hooks/                     # keyboard shortcuts etc.
│   └── scripts/                   # file/folder helpers
└── src-tauri/                     # Rust backend (Tauri 2)
    ├── src/lib.rs                 # commands: files, terminal (PTY)
    ├── src/visual.rs              # launches the tracers, returns JSON snapshots
    ├── watchers/                  # the tracers, bundled into the installer
    │   ├── java/Tracer.java       #   Java  (JDI debugger interface)
    │   ├── python/watcher.py      #   Python
    │   └── cpp/                   #   C++   (source injection + LLDB)
    └── tauri.conf.json            # app name, window, bundle settings
```

### How Visual works

1. The frontend sends the language and source to the Rust command `visual_trace`.
2. Rust compiles and runs the matching **watcher** from `src-tauri/watchers/`
   (bundled as an app resource in installers).
3. The watcher steps through the program and prints JSON snapshots: current line, scopes
   and heap objects. Tracing stops after 500 steps.
4. `JavaVisual.jsx` shows the snapshots with the playback controls.

To support a new language, add a watcher that prints the same JSON format, then add a branch
in `visual.rs` and the file-extension check in `App.tsx`.

## 🚢 Releasing (maintainers)

Releases are built by GitHub Actions. Nobody builds installers by hand.

1. Bump the version in `package.json`, `src-tauri/tauri.conf.json` and `src-tauri/Cargo.toml`.
2. Commit and push to `main`.
3. Tag and push:
   ```bash
   git tag v0.2.0
   git push origin v0.2.0
   ```
4. The workflow checks lint and types, then builds Windows, macOS (Apple Silicon and Intel)
   and Linux installers, and attaches them to a **draft release**.
5. Open **Releases**, check the draft, and click **Publish release**.

You can also run **Actions → Build JavaLens → Run workflow** to test a build without a tag.
The installers then appear as downloadable artifacts of that run.

For the workflow to create releases, set **Settings → Actions → General → Workflow
permissions → Read and write permissions**.

## 🤝 Contributing

Contributions of every size are welcome, whether you fix a typo, report a bug or add a
language. **We are especially looking for help with:**

- 🪟 Windows support for the C++ visualizer and the `python3` / `python` run command
- 🌐 New languages for Visual (JavaScript, C#, Go, Rust, …)
- ⏱ A configurable step limit and faster tracing for long programs
- 🎨 UI polish, accessibility and keyboard navigation
- 📚 Docs, tutorials and example programs
- 🧪 Tests, for the frontend and for the Rust commands
- 🔐 Code signing and notarization for Windows and macOS

### How to contribute

1. **Look first.** Check [Issues](https://github.com/YOUR_USERNAME/JavaLens/issues).
   Issues labelled `good first issue` are a good start. For a big change, open an issue to
   discuss it before you write code.
2. **Fork** the repo and clone your fork. Then follow
   [Install for development](#-install-for-development).
3. **Create a branch**: `git checkout -b fix/short-description`
4. **Make your change.** Keep it focused, with one change per pull request, and follow the
   style of the surrounding code.
5. **Check it** before you push:
   ```bash
   npm run lint
   npm run build
   npm run tauri dev     # try your change in the real app
   ```
6. **Commit** with a clear message, for example `fix: scrollbar in heap panel`.
7. **Open a pull request** against `main`. Say what changed and why, and add a screenshot
   for UI changes. CI must pass.

### Reporting bugs

Please open an issue with:
- your OS and the JavaLens version,
- the language and a **small** code sample that triggers the problem,
- what you expected and what happened (screenshots help),
- the output of `javac -version`, `python3 --version` or `g++ --version` if it is a Run or Visual problem.

### Code style

- TypeScript and React function components. Tailwind CSS for styling.
- Do not leave `npm run lint` errors.
- Do not change the tracer output format without updating `JavaVisual.jsx` in the same pull request.

## ⚠️ Known limitations

- Visual stops after **500 steps**, and shows at most 250 objects to a depth of 8.
- The **C++ visualizer** needs `g++` and LLDB libraries, so it works on Linux and macOS, not on Windows yet.
- The terminal **Run** button uses `python3`, which may not exist on Windows.
- Installers are **not code-signed**, so Windows and macOS show a security warning on first launch.
- Programs that read input (`Scanner`, `input()`) should be run with **Run** in the terminal, not with Visual.

## 📄 License

[MIT](LICENSE) © 2026 Ronald Rick Y

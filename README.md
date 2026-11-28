<div align="center">
  <img src="docs/assets/banner_v3.jpg" alt="RepoRewind Banner" width="100%" />

  <h1>RepoRewind</h1>
  <p><b>Interactive 3D Git History Visualizer &amp; Era Summarizer</b></p>

  [![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](https://opensource.org/licenses/MIT)
  [![TypeScript](https://img.shields.io/badge/TypeScript-5.4-blue.svg)](#)
  [![React](https://img.shields.io/badge/React-18-61DAFB.svg)](#)

  <p>Inspect repository structure, file changes, and contributor hotspots across commit history in 3D.</p>
</div>

---

## Overview

**RepoRewind** reads `git log` history and renders your repository tree as an interactive 3D WebGL force graph. Scrub through commits to see directories form, files change or rename, and ownership evolve over time.

## Features

### 3D Architecture Graph
- **Stable Force Physics**: Preserves node coordinates across timeline jumps so branches grow and shrink smoothly without layout resets.
- **Collapsible Folders**: Click any directory node to collapse or expand it with an inline hidden-item counter.
- **Visual Lenses**: Switch between `Structure`, `Languages`, `Hotspots (Churn)`, and `Authors (Bus Factor)` color modes.
- **Commit Pulse**: Emits directional link particles and glow pulses toward modified files during timeline playback.

### Timeline & Architecture Compare
- **Scrubbing & Speeds**: Activity sparkline, clickable branch/tag markers, commit counter, playback speeds (`0.5x` to `5x`), and keyboard shortcuts.
- **Compare A / B**: Compare the file tree between any two commits or tags directly in 3D (`+Added`, `~Modified`, `-Removed`).
- **File Inspector & Time-Travel**: Diff and full-file toggle, syntax highlighting, line numbers, clipboard copy, image/SVG previews, and per-file rename-aware commit navigation.
- **Export**: Download standalone HTML commit snapshots or record WebM 3D timelapses from the canvas.

### AI Era Summary
- Supports in-browser WebGPU inference (`@mlc-ai/web-llm`) with automatic `navigator.gpu` capability probing.
- Supports local Ollama and OpenAI-compatible API endpoints through the local server.
- Windows commit context around the active era and caches summaries in `localStorage`.

---

## Quick Start

### CLI (`npx`, Node.js 18+)

```bash
npx reporewind
# or specify a repository path:
npx reporewind /path/to/repo
```

### Desktop App & Shortcut (Development Checkout)

1. **Clone and install dependencies**
```bash
git clone https://github.com/Cristofervaltz/RepoRewind.git
cd RepoRewind
npm install
npm --prefix ui install
```

2. **Launch as a Desktop App (Electron)**
```bash
npm run desktop
```

3. **Create a Desktop & Start Menu Shortcut**
```bash
npm run desktop:shortcut
```
On Windows, this generates `RepoRewind.lnk` on your Desktop and Start Menu with the RepoRewind vector icon. You can also drop a repository folder directly onto the Desktop window.

4. **Run CLI locally**
```bash
npm run build
npm start -- .
```

---

## Controls

- **Drag / Scroll**: Rotate and zoom the 3D graph.
- **Click Folders / Files**: Collapse directories or open diffs, full source files, and per-file history.
- **Shortcuts**: `Space` play/pause, `Left` / `Right` step commits, `/` or `Ctrl+K` focus search, `Enter` in search fly camera to match, `Esc` close or clear.
- **Checkout This Commit**: Safely switches a clean working tree (`git status --porcelain`) to a commit in detached HEAD, with a one-click return button to the original branch.

---

## Architecture

- **Git Analyzer & Server (`src/gitAnalyzer.ts`, `src/server.ts`)**: Streams `git log` via `spawn`, tracks renames and base files, loads refs, serves Express endpoints, and supports `--filter=blob:none` GitHub clones.
- **CLI Entry (`src/index.ts`)**: Commander CLI with default path argument, automatic port fallback on `EADDRINUSE`, and cross-platform native directory picker.
- **Desktop Shell (`src/electron/main.ts`, `src/electron/preload.ts`)**: Hardened Electron window (`contextIsolation: true`, `nodeIntegration: false`) with persisted bounds, native file dialog, and drag-and-drop support.
- **3D Frontend (`ui/src/`)**: React + `react-force-graph-3d` + Three.js with single-pass canvas sprites, shared material pools, and modular UI panels.

---

## License
This project is licensed under the MIT License; see the `LICENSE` file for details.

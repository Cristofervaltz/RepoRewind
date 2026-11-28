<div align="center">
  <img src="docs/assets/banner_v3.jpg" alt="RepoRewind Banner" width="100%" />
  
  <h1>🕰️ RepoRewind</h1>
  <p><b>Interactive 3D Git History Visualizer & AI Storyteller</b></p>

  [![Build Status](https://img.shields.io/badge/Build-Passing-brightgreen.svg)](#)
  [![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](https://opensource.org/licenses/MIT)
  [![TypeScript](https://img.shields.io/badge/TypeScript-5.4-blue.svg)](#)
  [![React](https://img.shields.io/badge/React-18-61DAFB.svg)](#)

  <p>Turn your codebase evolution into a stunning 3D movie with zero configuration.</p>
</div>

---

## 🌟 Overview

**RepoRewind** is a next-generation developer tool that transforms dry `git log` histories into breathtaking 3D WebGL visualizations. It instantly spins up a local server and opens a beautiful dark-mode interface where your repository is represented as a living, glowing 3D network graph.

Instead of reading old pull requests, just scrub the timeline and watch your architecture evolve over time.

## ✨ Features

### 🌳 Interactive 3D Architecture Graph
- **Dynamic Physics Engine**: Watch branches smoothly grow and shrink as you travel through time. 
- **Folder Collapsing**: Click any purple directory node to neatly collapse it, pulling all child files into a single glowing orange node.
- **3D Text Labels**: Files and folders clearly display their names floating in 3D space.
- **Visual Hierarchy**: 
  - 🟡 **Golden Root**: The core of your repository.
  - 🟣 **Purple Nodes**: Directories (Click to collapse).
  - 🟠 **Orange Nodes**: Collapsed directories.
  - 🔵 **Cyan Nodes**: Source files.
- **Particle Flows**: Animated directional particles flow through the graph, illustrating dependencies and structure.

### 🕰️ 4D Time Scrubbing & Architecture Compare
- Drag the timeline slider with commit activity sparkline, branch/tag markers, playback speeds (`0.5x`–`5x`), and Commit Pulse animations.
- **Compare A ↔ B**: Compare architecture between any two commits or tags directly in 3D (`+Added`, `~Modified`, `-Removed`).
- **Visual Lenses**: Switch color modes between `Structure`, `Languages`, `Hotspots (Churn)`, and `Authors (Bus Factor)`.
- **File Time-Travel & Inspector**: Syntax-highlighted code/diff viewer, line numbers, image/SVG previews, and per-file commit history navigation.
- **Export**: Download standalone HTML commit snapshots or record WebM 3D timelapses.

### 🤖 AI Storyteller (WebGPU / Ollama / OpenAI-Compatible)
- Uses WebGPU and local quantization models directly in your browser tab when supported, or connects to local Ollama / any OpenAI-compatible API.
- Windows commit context cleanly around the active era and caches summaries per commit hash.

### 🚀 Zero-Config Magic
- Run one command in any `.git` repository, and the 3D player opens instantly. No API keys, no databases, no complex setup.

---

## 🚀 Quick Start

The fastest way to experience RepoRewind is to run it directly via `npx` (requires Node.js v18+).

```bash
npx reporewind
# or specify a repository path:
npx reporewind /path/to/repo
```

*Note: On first run with in-browser WebGPU AI enabled, the browser will download a lightweight 4-bit quantization model into its cache for local inference. If WebGPU is unavailable, switch to Ollama or an OpenAI-compatible API in the AI Lore Generator panel.*

### Manual Installation (Development)

1. **Clone the repository**
```bash
git clone https://github.com/Cristofervaltz/RepoRewind.git
cd RepoRewind
```

2. **Install Dependencies**
```bash
npm install
npm --prefix ui install
```

3. **Build & Run**
```bash
npm run build
npm start -- .
```

---

## 🕹️ Controls

Once the local server starts, RepoRewind automatically opens `http://localhost:3000` (or the next free port) in your default browser.

- **🖱️ Drag / Scroll**: Rotate and zoom the 3D graph.
- **👆 Click Folders / Files**: Collapse folders (with hidden item badge) or inspect file diffs, full sources, and file history.
- **⌨️ Shortcuts**: `Space` play/pause • `←` / `→` step commits • `/` or `Ctrl+K` search • `Esc` close or clear.
- **⏱️ Time-Travel to this Era**: Safely `git checkout` a clean working tree to inspect files on disk, with a one-click return button back to your original branch.

---

## 🏗️ Architecture

RepoRewind uses a highly modular setup:
- **CLI Backend (TypeScript/Node.js)**: Parses `.git` logs recursively, calculates the folder/file trees, and serves a lightweight Express API.
- **3D Frontend (Vite + React)**: Uses `react-force-graph-3d` and `Three.js` for the node visualization, with custom Canvas texture generation for glowing sprites.
- **Local AI (WebLLM)**: Downloads and executes small, powerful LLMs using WebGPU directly in the browser tab.

---

## 🤝 Contributing
Contributions are welcome! Please open an issue or submit a pull request for new visualizers, better timeline caching, or UI improvements.

## 📄 License
This project is licensed under the MIT License - see the LICENSE file for details.

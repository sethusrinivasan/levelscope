# Local VS Code Setup & Line-by-Line Debugging

This repository ships shared VS Code configuration files in `.vscode/` (explicitly tracked in Git via `.gitignore`), so cloning and opening the repo in VS Code immediately loads debug configurations, tasks, editor settings, and extension recommendations.

- [`.vscode/launch.json`](../.vscode/launch.json) — Step-by-step debugger launch configs & full-stack compound.
- [`.vscode/tasks.json`](../.vscode/tasks.json) — Dev server, test, typecheck, and web build tasks.
- [`.vscode/settings.json`](../.vscode/settings.json) — Workspace TypeScript SDK, inline debug values, and search/watcher excludes.
- [`.vscode/extensions.json`](../.vscode/extensions.json) — Optional recommended extensions.

---

## Prerequisites

- **Node.js** `>= 20.x` (tested on `v22.23.5`)
- **pnpm** `10.x` (`pnpm install` from repo root)
- **Google Chrome** (for debugging the web UI)
- No extra VS Code extensions are required for debugging — Node and Chrome debugging are built into VS Code (`js-debug`).

> **macOS note:** On macOS versions below 13.5 (where Cloudflare's `workerd` runtime cannot execute), the local API debug config runs `scripts/src/local-server.ts` directly on Node via `tsx`. It serves all `/api/*` handlers (`functions/api/**`) and `lib/stock-core/**` with full TypeScript line-by-line breakpoints and CORS enabled.

---

## Available Debug Configurations (`⇧⌘D` / Run and Debug)

| Configuration | What It Does | Where to Set Breakpoints |
|---|---|---|
| **`Debug Full Stack (API + Web)`** *(recommended)* | Compound launch starting both the Node API debugger (`http://127.0.0.1:8788`) and Expo web dev server + Chrome debugger (`http://localhost:8081`). | Backend + frontend simultaneously |
| **`Debug Local API Server (Node + tsx)`** | Runs `scripts/src/local-server.ts` via `node --import ./scripts/node_modules/tsx/dist/loader.mjs` on port `8788`. | `scripts/src/local-server.ts`, `functions/api/**/*.ts`, `lib/stock-core/src/**/*.ts` |
| **`Debug Web App (Expo + Chrome)`** | Starts the background Expo web dev server task with `EXPO_PUBLIC_API_URL=http://127.0.0.1:8788`, then launches Chrome attached with live Metro source maps. | `artifacts/levelscope/app/**/*.tsx`, `components/**/*.tsx`, `context/**/*.tsx`, `lib/**/*.ts` |
| **`Debug Built Web App (localhost:8788)`** | Attaches Chrome to an already-running `./start-local.sh` build on `http://127.0.0.1:8788`. | Built static web app |
| **`Debug Current Test File`** | Launches the currently open `.cjs` test file in `artifacts/levelscope/scripts/`. | Any open `artifacts/levelscope/scripts/test-*.cjs` |
| **`Debug Order Book Tests`** | Runs `artifacts/levelscope/scripts/test-order-book.cjs` under the Node debugger. | `artifacts/levelscope/scripts/test-order-book.cjs` |

---

## Quick Start: Step Through Code Line by Line

1. Open the repository root in VS Code.
2. When prompted to use the workspace TypeScript version, click **Allow**.
3. Open **Run and Debug** (`⇧⌘D` on macOS, `Ctrl+Shift+D` on Windows/Linux).
4. Set a breakpoint in the editor gutter (e.g. `functions/api/stocks/[symbol]/analysis.ts` inside `onRequestGet`, or `artifacts/levelscope/app/(tabs)/index.tsx`).
5. Select **`Debug Full Stack (API + Web)`** (or **`Debug Local API Server (Node + tsx)`**) and press **`F5`**.
6. Trigger the request in Chrome (or visit `http://127.0.0.1:8788/api/stocks/AAPL/analysis`). Execution will pause at your breakpoint with inline variable values enabled.
7. Use standard stepping controls:
   - `F10` — Step Over
   - `F11` — Step Into
   - `⇧F11` — Step Out
   - `F5` — Continue

---

## Available Tasks (`Terminal → Run Task...`)

- **`Start Expo Web Dev Server (with local API)`** — Background Expo web server wired to `http://127.0.0.1:8788`.
- **`Run All Tests`** *(default test task)* — `./run-tests.sh --tests-only`.
- **`Run Full Checks (tests + typecheck + build)`** — `./run-tests.sh`.
- **`Typecheck Workspace & Functions`** — `pnpm run typecheck && pnpm exec tsc -p tsconfig.functions.json`.
- **`Build Web Bundle`** *(default build task)* — `pnpm run build:web`.
- **`Start Local Server (start-local.sh)`** — Builds and serves the production static web bundle + `/api/*` locally.

---

## Troubleshooting

- **Ports already in use (`8788` / `8081`)**: Stop the previous debug session and kill the dedicated background Expo terminal tab, or run `lsof -i :8788 -i :8081` to inspect occupying PIDs.
- **Breakpoints inside `.ts` files loaded by `test-*.cjs` stay gray/unbound**: The `artifacts/levelscope/scripts/test-*.cjs` harnesses currently transpile TypeScript inside `vm.runInNewContext` via `ts.transpileModule` without inline source maps. Breakpoints inside the `.cjs` test file itself work directly.
- **`pnpm` not found when launching from Finder/Dock**: Ensure your Node/pnpm bin directory (e.g. `~/.local/bin` or `/opt/homebrew/bin`) is exported in your login shell profile (`~/.zprofile` / `~/.zshrc`) and restart VS Code.

# vouch-desktop React + TypeScript + electron-vite Reshape — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Convert the buildless vanilla-JS Electron app into a fully typed React + TypeScript app built with electron-vite, preserving every view, behavior, and the dark look exactly.

**Architecture:** electron-vite builds three TS targets (main → CJS, preload → CJS, renderer → React/ESM) from one config; electron-builder still packages. A `src/shared/` module gives main, preload, and renderer one typed IPC contract and one generated method catalog. The renderer is rebuilt as React components + a small `useReducer` context, reusing `app.css` verbatim.

**Tech Stack:** Electron 33, electron-vite 2, Vite 5, React 18, TypeScript 5, Vitest 2 + @testing-library/react + jsdom, tsx (for the smoke script), electron-builder 25.

## Global Constraints

- **Faithful port.** Same 11 views, same behavior, same dark theme. `src/renderer/app.css` is reused **verbatim**; every ported component keeps the exact class names the stylesheet targets. No UI redesign, no new product features.
- **Renderer stays sandboxed.** `contextIsolation: true`, `sandbox: true`, `nodeIntegration: false`. The renderer touches Node only through the `window.vouch` preload bridge.
- **The review gate is sacred.** No auto-approve path. `kb.propose_*` → review queue → explicit approve/reject only.
- **Runtime dependencies stay lean.** The only NEW runtime deps are `react` and `react-dom`. Everything else (electron-vite, vite, typescript, vitest, @types/*, tsx, jsdom, @testing-library/*) is a **devDependency**. The main process uses Node built-ins only.
- **Main/preload compile to CommonJS** (`tsconfig.node.json`); the renderer compiles to ESM (`tsconfig.web.json`). `tsc -b` typechecks all.
- **Main/preload bundles output as `.cjs`.** Root `package.json` is `type:module`, so Electron treats `.js` as ESM. electron-vite emits `out/main/index.cjs` + `out/preload/index.cjs` (`entryFileNames: '[name].cjs'`); the `main` field and the preload path reference `.cjs`. (Established in Phase 0; downstream tasks must keep `.cjs`.)
- **CSP is injected per-mode by a Vite plugin, not hardcoded in `index.html`.** `index.html` carries NO CSP meta tag; an `transformIndexHtml` plugin injects a strict policy on build (`script-src 'self'; connect-src 'self'`) and a relaxed one on serve (adds `'unsafe-inline'` + `ws://localhost:*` for HMR). The shipped renderer is never weakened. (Established in Phase 0.)
- **vouch is an unmodified child process.** No change to how vouch is spawned/driven.
- **Method count is 54.** The generated catalog must contain exactly 54 `kb.*` methods; the catalog test enforces this.
- **Commit messages:** Conventional Commits, `<type>(<scope>): <summary>`, summary ≤ 72 chars, no AI-attribution trailer (repo convention). The pre-commit hook reads the literal message — pass it via `-F -` heredoc, never `-m "$VAR"`.
- **PORT convention:** Tasks tagged **[PORT]** translate an existing JS file 1:1 to TS/React. The named source file at the cited lines is the authoritative behavioral spec. Preserve the listed class names and the documented target interface; do not change behavior. The "test" for a pure-markup port is `tsc -b` + render-without-crash; logic ports get real unit tests.

---

## File Structure

**Created (tooling):** `electron.vite.config.ts`, `tsconfig.json`, `tsconfig.node.json`, `tsconfig.web.json`, `vitest.config.ts`, `.eslintrc`/none (skip lint).

**Created (shared):** `src/shared/ipc.ts` (channel + payload/return types, `VouchApi`), `src/shared/methods.types.ts` (`Method`/`Param`), `src/shared/methods.gen.ts` (GENERATED catalog + `MethodName`).

**Converted in place (main, `.js`→`.ts`):** `index.ts ipc.ts jsonl-client.ts http-client.ts supervisor.ts kb-store.ts vouch-locator.ts tray.ts`. **Preload:** `src/preload/index.ts`.

**Created (renderer, replaces `src/renderer/*.js`):**
`src/renderer/index.html`, `src/renderer/src/main.tsx`, `App.tsx`, `app.css` (moved verbatim), `global.d.ts`, `lib/client.ts`, `lib/VouchContext.tsx`, `lib/useVouchEvents.ts`, `lib/format.ts` (timeAgo/truncate/etc.), `components/MethodCard.tsx`, `components/MethodForm.tsx`, `components/controls/*.tsx`, `components/results/*.tsx`, `views/*.tsx`.

**Generator:** `scripts/gen-methods.ts` (replaces `.js`).

**Tests (Vitest):** `test/catalog.test.ts`, `test/gen-methods.test.ts`, `test/vouch-locator.test.ts`, `test/http-client.test.ts`, `test/method-form.test.tsx`, `test/smoke-jsonl.ts`.

**Deleted at the end:** `src/main/*.js`, `src/preload/index.js`, `src/renderer/app.js`, `src/renderer/lib/*.js`, `src/renderer/views/dualsolve.js`, `src/renderer/data/methods.js`, `src/renderer/package.json`, `scripts/gen-methods.js`, old `test/*.js`.

---

# Phase 0 — Tooling scaffold; app boots as a React stub

**Phase goal / verification:** `npm run dev` launches an Electron window showing a React "vouch — loading" stub; `npm run build` produces `out/`; `tsc -b` is green.

### Task 0.1: Add dependencies and scripts

**Files:** Modify `package.json`

- [ ] **Step 1: Edit package.json** to this shape (keep existing `name`/`version`/`license`/`author`):

```json
{
  "name": "vouch-desktop",
  "version": "0.1.0",
  "license": "MIT",
  "author": "vouch-desktop contributors",
  "description": "A cross-platform Electron desktop GUI over the entire vouch command surface.",
  "main": "out/main/index.js",
  "type": "module",
  "scripts": {
    "gen:methods": "tsx scripts/gen-methods.ts",
    "dev": "electron-vite dev",
    "build": "electron-vite build",
    "start": "electron-vite preview",
    "typecheck": "tsc -b --noEmit",
    "test": "vitest run",
    "smoke": "tsx test/smoke-jsonl.ts",
    "pack": "electron-vite build && electron-builder --dir",
    "dist": "electron-vite build && electron-builder"
  },
  "dependencies": {
    "react": "^18.3.1",
    "react-dom": "^18.3.1"
  },
  "devDependencies": {
    "electron": "^33.0.0",
    "electron-builder": "^25.0.0",
    "electron-vite": "^2.3.0",
    "vite": "^5.4.0",
    "@vitejs/plugin-react": "^4.3.0",
    "typescript": "^5.5.0",
    "tsx": "^4.19.0",
    "vitest": "^2.1.0",
    "jsdom": "^25.0.0",
    "@testing-library/react": "^16.0.0",
    "@testing-library/dom": "^10.4.0",
    "@types/react": "^18.3.0",
    "@types/react-dom": "^18.3.0",
    "@types/node": "^20.14.0"
  }
}
```

> Note: root `package.json` becomes `"type": "module"`. This is why electron-vite emits the main/preload bundles as CJS via the build config (next task) — Electron's main still loads CJS. The old `src/renderer/package.json` is removed in Phase 7.

- [ ] **Step 2: Install**

Run: `npm install`
Expected: completes; `node_modules/.bin/electron-vite` exists.

- [ ] **Step 3: Commit**

```bash
git add package.json package-lock.json
git commit -q -F - <<'MSG'
build: add react, electron-vite, typescript, vitest toolchain
MSG
```

### Task 0.2: TypeScript project config

**Files:** Create `tsconfig.json`, `tsconfig.node.json`, `tsconfig.web.json`

- [ ] **Step 1: Create `tsconfig.json`** (solution file):

```json
{
  "files": [],
  "references": [
    { "path": "./tsconfig.node.json" },
    { "path": "./tsconfig.web.json" }
  ]
}
```

- [ ] **Step 2: Create `tsconfig.node.json`** (main + preload + scripts + node tests):

```json
{
  "compilerOptions": {
    "composite": true,
    "target": "ES2022",
    "module": "CommonJS",
    "moduleResolution": "Node",
    "lib": ["ES2022", "DOM"],
    "strict": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "resolveJsonModule": true,
    "types": ["node"],
    "outDir": "out/tsc-node",
    "noEmit": false
  },
  "include": ["src/main", "src/preload", "src/shared", "scripts"]
}
```

> `lib` includes `DOM` because `http-client.ts` uses the global `fetch`/`WebSocket` types.

- [ ] **Step 3: Create `tsconfig.web.json`** (renderer):

```json
{
  "compilerOptions": {
    "composite": true,
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "lib": ["ES2022", "DOM", "DOM.Iterable"],
    "jsx": "react-jsx",
    "strict": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "resolveJsonModule": true,
    "types": ["node"],
    "outDir": "out/tsc-web",
    "noEmit": false
  },
  "include": ["src/renderer/src", "src/shared"]
}
```

- [ ] **Step 4: Commit**

```bash
git add tsconfig.json tsconfig.node.json tsconfig.web.json
git commit -q -F - <<'MSG'
build: add typescript project-reference configs
MSG
```

### Task 0.3: electron-vite config

**Files:** Create `electron.vite.config.ts`

- [ ] **Step 1: Create `electron.vite.config.ts`:**

```ts
import { defineConfig } from 'electron-vite'
import react from '@vitejs/plugin-react'
import { resolve } from 'node:path'

export default defineConfig({
  main: {
    build: {
      outDir: 'out/main',
      lib: { entry: resolve('src/main/index.ts'), formats: ['cjs'] },
      rollupOptions: { output: { entryFileNames: '[name].js' } },
    },
  },
  preload: {
    build: {
      outDir: 'out/preload',
      lib: { entry: resolve('src/preload/index.ts'), formats: ['cjs'] },
      rollupOptions: { output: { entryFileNames: '[name].js' } },
    },
  },
  renderer: {
    root: 'src/renderer',
    build: {
      outDir: 'out/renderer',
      rollupOptions: { input: resolve('src/renderer/index.html') },
    },
    plugins: [react()],
  },
})
```

- [ ] **Step 2: Commit**

```bash
git add electron.vite.config.ts
git commit -q -F - <<'MSG'
build: add electron-vite three-target config
MSG
```

### Task 0.4: Minimal TS main + preload entries (window only, no vouch yet)

**Files:** Create `src/main/index.ts`, `src/preload/index.ts`

> The old `src/main/*.js` and `src/preload/index.js` stay on disk untouched; they are no longer the entry (package.json `main` now points at `out/main/index.js`). Phase 1 replaces these stubs with the full port and deletes the `.js` files.

- [ ] **Step 1: Create `src/main/index.ts`** (minimal):

```ts
import { app, BrowserWindow } from 'electron'
import { join } from 'node:path'

function createWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 940,
    minHeight: 640,
    title: 'vouch',
    backgroundColor: '#15120d',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  })
  // electron-vite injects ELECTRON_RENDERER_URL in dev; loadFile the build in prod.
  if (process.env.ELECTRON_RENDERER_URL) win.loadURL(process.env.ELECTRON_RENDERER_URL)
  else win.loadFile(join(__dirname, '../renderer/index.html'))
  return win
}

app.whenReady().then(() => {
  createWindow()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
```

- [ ] **Step 2: Create `src/preload/index.ts`** (stub bridge so the renderer has `window.vouch`):

```ts
import { contextBridge } from 'electron'

contextBridge.exposeInMainWorld('vouch', {
  // filled in Phase 1
})
```

- [ ] **Step 3: Commit**

```bash
git add src/main/index.ts src/preload/index.ts
git commit -q -F - <<'MSG'
feat: minimal typescript main and preload entries
MSG
```

### Task 0.5: React renderer stub + move app.css

**Files:** Create `src/renderer/index.html`, `src/renderer/src/main.tsx`, `src/renderer/src/App.tsx`; move `src/renderer/app.css` → `src/renderer/src/app.css`

- [ ] **Step 1: Move the stylesheet verbatim**

```bash
git mv src/renderer/app.css src/renderer/src/app.css
```

- [ ] **Step 2: Create `src/renderer/index.html`** (Vite entry; CSP kept strict for prod, with a dev allowance for HMR):

```html
<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy"
      content="default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self' ws://localhost:* http://localhost:*">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>vouch</title>
</head>
<body>
<div id="app"></div>
<script type="module" src="/src/main.tsx"></script>
</body>
</html>
```

> CSP note: `'unsafe-inline'` in `script-src` and the `ws://localhost:*` connect-src are needed for Vite HMR in dev. Phase 7 Task 7.4 tightens prod CSP via an electron-vite html plugin if desired; for a faithful port the above is acceptable and matches the original `style-src 'unsafe-inline'`.

- [ ] **Step 3: Create `src/renderer/src/main.tsx`:**

```tsx
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import './app.css'

createRoot(document.getElementById('app')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
```

- [ ] **Step 4: Create `src/renderer/src/App.tsx`** (stub):

```tsx
export default function App() {
  return (
    <div className="empty">
      <div className="empty-card">
        <h1>vouch — loading</h1>
      </div>
    </div>
  )
}
```

- [ ] **Step 5: Verify dev launch**

Run: `DISPLAY=:0 npm run dev` (in a headless CI, wrap with the Playwright run-driver; locally a window opens). Strip `ELECTRON_RUN_AS_NODE` from the env if set.
Expected: an Electron window shows the "vouch — loading" card. Ctrl-C to quit.

- [ ] **Step 6: Verify production build**

Run: `npm run build`
Expected: `out/main/index.js`, `out/preload/index.js`, `out/renderer/index.html` all exist.

- [ ] **Step 7: Verify typecheck**

Run: `npm run typecheck`
Expected: exits 0.

- [ ] **Step 8: Commit**

```bash
git add src/renderer/index.html src/renderer/src/main.tsx src/renderer/src/App.tsx src/renderer/src/app.css
git commit -q -F - <<'MSG'
feat: react renderer stub boots under electron-vite
MSG
```

---

# Phase 1 — Shared IPC types + full main/preload TS port

**Phase goal / verification:** The full vouch backend works under TS. `tsc -b` green; `vitest run` green (ported main tests); `npm run dev` boots and (via devtools console) `await window.vouch.openKb('<a real kb>')` returns `{ok:true,...}`.

### Task 1.1: Shared method types

**Files:** Create `src/shared/methods.types.ts`

**Interfaces produced:** `Param`, `Method`, `ControlType`, `RefKind`, `FileMode`.

- [ ] **Step 1: Create `src/shared/methods.types.ts`:**

```ts
export type ControlType =
  | 'text' | 'textarea' | 'integer' | 'number' | 'slider'
  | 'toggle' | 'select' | 'combobox' | 'tags' | 'json' | 'file'

export type RefKind =
  | 'source' | 'entity' | 'claim' | 'page' | 'relation'
  | 'node' | 'proposal' | 'session'

export type FileMode = 'open' | 'save' | 'under-root'

export interface Param {
  name: string
  type: string
  required?: boolean
  default?: string
  description?: string
  control: ControlType
  enum?: string[]
  combobox?: boolean
  refKind?: RefKind
  refMulti?: boolean
  file?: FileMode
}

export interface Method {
  name: string
  group?: string
  summary?: string
  returns?: string
  params?: Param[]
  view: string
  longRunning?: boolean
  gated?: boolean
  mutates?: boolean
}
```

- [ ] **Step 2: Commit**

```bash
git add src/shared/methods.types.ts
git commit -q -F - <<'MSG'
feat: shared Method/Param types
MSG
```

### Task 1.2: Shared IPC contract + `VouchApi`

**Files:** Create `src/shared/ipc.ts`

**Interfaces produced:** `Envelope<T>`, `VouchError`, `PushEvent`, `PushPayloads`, `KbPayload`, `HealthPayload`, `ProcPayload`, `ProgressFrame`, `WsFrame`, `TrayFrame`, `Capabilities`, `Status`, `Prefs`, `DualSolvePre`, `VouchApi`.

- [ ] **Step 1: Create `src/shared/ipc.ts`** (the one contract main, preload, and renderer share):

```ts
import type { MethodName } from './methods.gen'

export interface VouchError { code: string; message: string; traceback?: string }
export type Envelope<T> = { ok: true; result: T } | { ok: false; error: VouchError }

export interface Capabilities {
  name?: string; version?: string; spec?: string; level?: number
  methods?: string[]; retrieval?: string[]; transports?: string[]
  review_gated?: boolean
}
export type Status = Record<string, unknown>
export interface Prefs {
  autoOpenLast: boolean; closeToTray: boolean
  notifyDualSolveReady: boolean; notifyNewPending: boolean; notifyProcessDown: boolean
}
export interface RecentRoot { root: string; lastOpened: number }

export interface KbPayload {
  root: string; capabilities: Capabilities; status: Status | null; gitRepo: boolean
}
export interface KbError { error: string; code?: string }
export interface HealthPayload {
  jsonl: boolean; pending?: number | null; status?: Status; error?: string; code?: string
}
export interface ProcPayload {
  which: 'jsonl' | 'http'; state: 'up' | 'down' | 'restarting' | 'failed'
  restarts?: number; delay?: number; error?: string
}
export interface ProgressFrame { job_id: string; event: string; message?: string }
export interface WsFrame { view?: string; action?: string; [k: string]: unknown }
export interface TrayFrame { action: 'pickKb' | 'view'; view?: string }

export interface DualSolvePre {
  gitRepo: boolean
  tools: { ok: boolean; missing: string[]; sandbox: boolean; image: string }
  vouchSupportsSandbox: boolean
  webHint: boolean
}

export type PushPayloads = {
  'vouch:health': HealthPayload
  'vouch:proc': ProcPayload
  'vouch:progress': ProgressFrame
  'vouch:ws': WsFrame
  'vouch:kb': KbPayload | KbError
  'vouch:tray': TrayFrame
}
export type PushEvent = keyof PushPayloads

export interface PickFileOpts {
  title?: string; defaultPath?: string; directory?: boolean
  filters?: { name: string; extensions: string[] }[]
}

/** The exact object the preload exposes as window.vouch. */
export interface VouchApi {
  call: <T = unknown>(method: MethodName | string, params?: Record<string, unknown>) => Promise<Envelope<T>>
  openKb: (root: string) => Promise<Envelope<KbPayload>>
  pickKb: () => Promise<Envelope<string | null>>
  initKb: (root: string) => Promise<Envelope<KbPayload>>
  recentRoots: () => Promise<Envelope<RecentRoot[]>>
  capabilities: () => Promise<Envelope<Capabilities | null>>
  status: () => Promise<Envelope<Status>>
  health: () => Promise<Envelope<HealthPayload | null>>
  getPrefs: () => Promise<Envelope<Prefs>>
  setPref: (key: keyof Prefs, value: boolean) => Promise<Envelope<Prefs>>
  pickFile: (opts?: PickFileOpts) => Promise<Envelope<string | null>>
  pickSave: (opts?: PickFileOpts) => Promise<Envelope<string | null>>
  ds: {
    preconditions: () => Promise<Envelope<DualSolvePre>>
    ensure: () => Promise<Envelope<{ up: boolean; port: number; allowDualSolve: boolean }>>
    run: (body: Record<string, unknown>) => Promise<Envelope<{ job_id: string }>>
    job: (jobId: string) => Promise<Envelope<Record<string, unknown>>>
    choose: (body: Record<string, unknown>) => Promise<Envelope<Record<string, unknown>>>
  }
  openLogs: () => Promise<Envelope<string | null>>
  procInfo: () => Promise<Envelope<Record<string, unknown>>>
  on: <E extends PushEvent>(event: E, cb: (payload: PushPayloads[E]) => void) => () => void
}
```

- [ ] **Step 2: Commit** (typecheck will fail until `methods.gen.ts` exists in Phase 2 — that's expected; this file is committed now and the reference resolves after Task 2.x. Do not run `typecheck` as a gate here.)

```bash
git add src/shared/ipc.ts
git commit -q -F - <<'MSG'
feat: shared typed IPC contract and VouchApi
MSG
```

> Sequencing note: `src/shared/methods.gen.ts` is generated in Phase 2. To keep `tsc -b` green between now and then, Task 2.1 runs `gen:methods` before any typecheck gate. If executing strictly in order, skip the `typecheck` gate until Task 2.2.

### Task 1.3 [PORT]: `kb-store.ts`

**Files:** Create `src/main/kb-store.ts`; Source: `src/main/kb-store.js` (full file)

**Interfaces produced:** `class KbStore` with `get(key)`, `set(key,value)`, `prefs: Prefs`, `setPref(key,value)`, `recordRoot(root)`, `lastRoot: string|null`.

- [ ] **Step 1: Translate `src/main/kb-store.js` to `src/main/kb-store.ts`** — same logic, typed. Type `data` as an interface `{ recentRoots: RecentRoot[]; vouchPath: string|null; prefs: Prefs; window: {width:number;height:number} }`. Import `Prefs`, `RecentRoot` from `../shared/ipc`. Export `class KbStore` and `DEFAULTS`.
- [ ] **Step 2: Typecheck the file** Run: `npx tsc -p tsconfig.node.json --noEmit` — Expected: no errors in `kb-store.ts` (errors only from not-yet-ported siblings are fine if isolated; prefer porting bottom-up).
- [ ] **Step 3: Commit**

```bash
git add src/main/kb-store.ts
git commit -q -F - <<'MSG'
refactor: port kb-store to typescript
MSG
```

### Task 1.4 [PORT]: `vouch-locator.ts`

**Files:** Create `src/main/vouch-locator.ts`; Source: `src/main/vouch-locator.js` (full file, **including the current `normalizeKbRoot`**); Test: `test/vouch-locator.test.ts`

**Interfaces produced:** `resolveVouch(opts)→Launcher|null` where `Launcher = {cmd:string; baseArgs:string[]; kind:string; version:string; supportsDualSolveSandbox:boolean}`; `supportsDualSolveSandbox(l)`, `normalizeKbRoot(root)`, `isGitRepo(dir)`, `dualSolveTools(opts)→{ok,missing,sandbox,image}`, `hasKb(root)`, `initKb(launcher,root)→Promise<{ok,code?,error?}>`, `defaultAgent()`, `DEFAULT_SANDBOX_IMAGE`.

- [ ] **Step 1: Write the failing test** — port `test/vouch-locator.test.js` to `test/vouch-locator.test.ts` using Vitest. Replace `node:test`/`node:assert` with Vitest:

```ts
import { describe, it, expect } from 'vitest'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import * as locator from '../src/main/vouch-locator'

function writeFakeVouch(dir: string, helpText: string): string {
  const script = path.join(dir, 'fake-vouch.js')
  fs.writeFileSync(script, `#!/usr/bin/env node
const help = ${JSON.stringify(helpText)};
const args = process.argv.slice(2);
if (args.length === 1 && args[0] === "--version") { console.log("vouch, version test"); process.exit(0); }
if (args[0] === "review-ui" && args[1] === "--help") { console.log(help); process.exit(0); }
process.exit(2);
`)
  fs.chmodSync(script, 0o755)
  return script
}

describe('vouch-locator', () => {
  it('records sandbox support from a configured path', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vd-loc-'))
    try {
      const script = writeFakeVouch(dir, '--allow-dual-solve\n--dual-solve-sandbox')
      const r = locator.resolveVouch({ configuredPath: script })
      expect(r?.supportsDualSolveSandbox).toBe(true)
    } finally { fs.rmSync(dir, { recursive: true, force: true }) }
  })

  it('prefers sibling dev vouch before PATH', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vd-loc-'))
    try {
      const script = writeFakeVouch(dir, '--dual-solve-sandbox')
      const r = locator.resolveVouch({ devVouchPath: script })
      expect(r?.kind).toBe('sibling-dev')
      expect(r?.cmd).toBe(script)
    } finally { fs.rmSync(dir, { recursive: true, force: true }) }
  })

  it('normalizeKbRoot maps a .vouch dir to its project root', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'vd-root-'))
    try {
      const kb = path.join(root, '.vouch'); fs.mkdirSync(kb)
      expect(locator.normalizeKbRoot(kb)).toBe(root)
      expect(locator.normalizeKbRoot(root)).toBe(root)
      expect(locator.hasKb(kb)).toBe(true)
    } finally { fs.rmSync(root, { recursive: true, force: true }) }
  })
})
```

- [ ] **Step 2: Run to verify it fails** Run: `npx vitest run test/vouch-locator.test.ts` — Expected: FAIL (`Cannot find module '../src/main/vouch-locator'`).
- [ ] **Step 3: Port the implementation** — translate `src/main/vouch-locator.js` to `src/main/vouch-locator.ts`. Use `import { spawn, spawnSync } from 'node:child_process'` etc. Type `resolveVouch` return as a `Launcher | null`. Keep every function and the resolution order identical. Use named `export` (not `module.exports`).
- [ ] **Step 4: Run to verify it passes** Run: `npx vitest run test/vouch-locator.test.ts` — Expected: PASS (3 tests).
- [ ] **Step 5: Commit**

```bash
git add src/main/vouch-locator.ts test/vouch-locator.test.ts
git commit -q -F - <<'MSG'
refactor: port vouch-locator to typescript with vitest
MSG
```

### Task 1.5 [PORT]: `jsonl-client.ts`

**Files:** Create `src/main/jsonl-client.ts`; Source: `src/main/jsonl-client.js` (full file)

**Interfaces produced:** `class JsonlClient extends EventEmitter` with `constructor(launcher: Launcher, opts: {root:string; env?:Record<string,string>; longMethods?:Set<string>})`, getters `alive:boolean`, `pid:number|null`, `stderrTail:string[]`, methods `start()`, `call<T>(method:string, params?):Promise<T>`, `stop(opts?):Promise<void>`; events `start|exit|error|stderr|noise`. Also `DEFAULT_TIMEOUT_MS`, `LONG_TIMEOUT_MS`.

- [ ] **Step 1: Port** `jsonl-client.js` → `.ts` verbatim in behavior. Type `_pending` as `Map<number, {resolve:(v:any)=>void; reject:(e:Error)=>void; timer:NodeJS.Timeout; method:string}>`. Errors carry `.code`/`.traceback` — model with a small `type VouchErr = Error & {code?:string; traceback?:string}` helper. Import `Launcher` type from `./vouch-locator`.
- [ ] **Step 2: Typecheck** Run: `npx tsc -p tsconfig.node.json --noEmit` — Expected: no new errors in `jsonl-client.ts`.
- [ ] **Step 3: Commit**

```bash
git add src/main/jsonl-client.ts
git commit -q -F - <<'MSG'
refactor: port jsonl-client to typescript
MSG
```

### Task 1.6 [PORT]: `http-client.ts`

**Files:** Create `src/main/http-client.ts`; Source: `src/main/http-client.js`; Test: `test/http-client.test.ts`

**Interfaces produced:** `class HttpClient extends EventEmitter` with `constructor(launcher, opts:{root:string; env?; sandboxDualSolve?:boolean; sandboxImage?:string|null})`, getter `up:boolean`, `port:number|null`, `ensure(opts?):Promise<{up,port,allowDualSolve}>`, `dualSolveRun(body)`, `dualSolveJob(id)`, `dualSolveChoose(body)`, `stop()`; events `up|exit|stdout|stderr|dual_solve|refresh`.

- [ ] **Step 1: Write the failing test** — port `test/http-client.test.js` to Vitest `test/http-client.test.ts` (same two tests: launches with `--dual-solve-sandbox`; forwards custom image). Use `describe/it/expect`; keep the inline fake-vouch http server script. Use `process.execPath` as `cmd`.
- [ ] **Step 2: Run to verify it fails** Run: `npx vitest run test/http-client.test.ts` — Expected: FAIL (module not found).
- [ ] **Step 3: Port the implementation** — translate `http-client.js`. `fetch`/`WebSocket` are global (lib DOM in tsconfig.node). Type `_json(method, path, body?)` return as `Promise<any>`. Keep `freePort`, the 15s readiness loop, ws reconnect, and the error shaping (`e.code = r.status`).
- [ ] **Step 4: Run to verify it passes** Run: `npx vitest run test/http-client.test.ts` — Expected: PASS (2 tests).
- [ ] **Step 5: Commit**

```bash
git add src/main/http-client.ts test/http-client.test.ts
git commit -q -F - <<'MSG'
refactor: port http-client to typescript with vitest
MSG
```

### Task 1.7 [PORT]: `supervisor.ts` and `tray.ts`

**Files:** Create `src/main/supervisor.ts`, `src/main/tray.ts`; Sources: `src/main/supervisor.js`, `src/main/tray.js`

**Interfaces produced:**
- `class Supervisor extends EventEmitter` — `constructor(client: JsonlClient)`, `start()`, `stop()`, `lastHealth`, `lastPending`; events `health|proc`.
- `installTray(ctx: AppCtx)→{ setRoot(root):void; setPending(n):void; destroy():void } | null` and `class Notifier { constructor(ctx); onDualSolve(f); onHealth(hp); onProc(p) }`. (The `AppCtx` type is defined in Task 1.9; until then type the param as the structural shape these functions use: `{ store, win, send, openKb, jsonl, logDir }`.)

- [ ] **Step 1: Port `supervisor.js`** → `.ts`. Type the `pendingCount(status): number|null` helper. Import `JsonlClient` type.
- [ ] **Step 2: Port `tray.js`** → `.ts`. Keep the data-URL fallback icon and the full menu. Type the `ctx` param against `AppCtx` (forward-import from `./index` is circular; instead define `AppCtx` in `src/main/types.ts` in Task 1.9 and import it here).
- [ ] **Step 3: Typecheck** Run: `npx tsc -p tsconfig.node.json --noEmit` — Expected: errors only about the not-yet-existing `AppCtx`/`index.ts` (resolved in Task 1.9).
- [ ] **Step 4: Commit**

```bash
git add src/main/supervisor.ts src/main/tray.ts
git commit -q -F - <<'MSG'
refactor: port supervisor and tray to typescript
MSG
```

### Task 1.8 [PORT]: `ipc.ts`

**Files:** Create `src/main/ipc.ts`; Source: `src/main/ipc.js`

**Interfaces produced:** `registerIpc(ctx: AppCtx): void`.

- [ ] **Step 1: Port `ipc.js`** → `.ts`. Keep `ok`/`fail` helpers (return `Envelope<T>` from `../shared/ipc`). Type the channel handlers; the `h(channel, fn)` helper stays. Import `AppCtx` from `./types`.
- [ ] **Step 2: Commit**

```bash
git add src/main/ipc.ts
git commit -q -F - <<'MSG'
refactor: port ipc registrations to typescript
MSG
```

### Task 1.9 [PORT]: `src/main/types.ts` + full `index.ts`

**Files:** Create `src/main/types.ts`; Replace `src/main/index.ts` (the Phase-0 stub) with the full port; Source: `src/main/index.js`

**Interfaces produced:** `interface AppCtx` (the `ctx` object shape: `store, win, tray, notifier, launcher, jsonl, http, supervisor, methodNames:Set<string>, state:{root:string|null; capabilities:Capabilities|null}, logDir:string|null, getWindow, send, resolveLauncher, openKb, initKb, dualSolvePreconditions, ensureHttp, requireHttp, teardownChildren`).

- [ ] **Step 1: Create `src/main/types.ts`** declaring `AppCtx` with the fields/method signatures above (import `Capabilities`, `KbPayload`, `DualSolvePre` from `../shared/ipc`; `JsonlClient`/`HttpClient`/`Supervisor`/`KbStore`/`Launcher` from their modules).
- [ ] **Step 2: Replace `src/main/index.ts`** with a full port of `index.js`: the `ctx` object typed as `AppCtx`, `LONG_METHODS`, `loadMethodNames()` (now reads the catalog — see note), window creation, single-instance lock, lifecycle hooks, the `VOUCH_DESKTOP_SMOKE` block, auto-open-last. Preserve behavior exactly.

  **`loadMethodNames` change:** the old code reads `../renderer/data/methods.json`. Now import the generated catalog directly: `import methods from '../shared/methods.gen'` then `new Set(methods.map(m => m.name))`. (No file read.)

  **preload path:** `join(__dirname, '../preload/index.cjs')` (electron-vite output layout; `.cjs` per the Phase-0 decision). **renderer load:** keep the Phase-0 dev/prod branch (`ELECTRON_RENDERER_URL` else `loadFile('../renderer/index.html')`).

- [ ] **Step 3: Typecheck whole node project** Run: `npx tsc -p tsconfig.node.json --noEmit` — Expected: 0 errors (after Phase 2's `methods.gen.ts` exists; if running in order, this gate moves to Task 2.2).
- [ ] **Step 4: Commit**

```bash
git add src/main/types.ts src/main/index.ts
git commit -q -F - <<'MSG'
refactor: port main orchestrator to typescript
MSG
```

### Task 1.10 [PORT]: full preload bridge

**Files:** Replace `src/preload/index.ts`; Create `src/renderer/src/global.d.ts`; Source: `src/preload/index.js`

**Interfaces produced:** `window.vouch: VouchApi` (declared globally for the renderer).

- [ ] **Step 1: Replace `src/preload/index.ts`** porting `preload/index.js` exactly — the `ALLOWED_EVENTS` set, `contextBridge.exposeInMainWorld('vouch', {...})` with all methods incl. `ds.*` and the `on(event, cb)` allow-list returning an unsubscribe. Cast the exposed object `as VouchApi` (import the type from `../shared/ipc`). Keep it framework-free (no React).
- [ ] **Step 2: Create `src/renderer/src/global.d.ts`:**

```ts
import type { VouchApi } from '../../shared/ipc'
declare global {
  interface Window { vouch: VouchApi }
}
export {}
```

- [ ] **Step 3: Commit**

```bash
git add src/preload/index.ts src/renderer/src/global.d.ts
git commit -q -F - <<'MSG'
refactor: port preload bridge to typescript, typed window.vouch
MSG
```

---

# Phase 2 — Generated typed catalog + Vitest catalog test

**Phase goal / verification:** `npm run gen:methods` writes `src/shared/methods.gen.ts`; `npm run typecheck` green; `vitest run` green incl. catalog + gen-methods tests.

### Task 2.1 [PORT]: `gen-methods.ts` emitting a typed catalog

**Files:** Create `scripts/gen-methods.ts`; Source: `scripts/gen-methods.js`; Test: `test/gen-methods.test.ts`

**Interfaces produced:** running it writes `src/shared/methods.gen.ts` exporting `const methods` (typed `Method[]`) `as const`-style data + `export type MethodName = …` union. Also still writes `src/renderer/data/methods.json`? **No** — drop the JSON/JS outputs; the single output is `src/shared/methods.gen.ts`.

- [ ] **Step 1: Write the failing test** `test/gen-methods.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { enrich } from '../scripts/gen-methods'
import raw from '../src/catalog/methods.json'

describe('gen-methods enrich', () => {
  const methods = enrich(raw as any)
  it('keeps 54 methods', () => expect(methods.length).toBe(54))
  it('maps kb.trace keys to from/to', () => {
    const t = methods.find(m => m.name === 'kb.trace')!
    const keys = (t.params || []).map(p => p.name)
    expect(keys).toContain('from'); expect(keys).toContain('to')
    expect(keys).not.toContain('from_id')
  })
  it('wires evidence as a multi source ref', () => {
    const pc = methods.find(m => m.name === 'kb.propose_claim')!
    const ev = pc.params!.find(p => p.name === 'evidence')!
    expect(ev.refKind).toBe('source'); expect(ev.refMulti).toBe(true)
  })
  it('gives every select/combobox param an enum', () => {
    for (const m of methods) for (const p of m.params || [])
      if (p.control === 'select' || p.control === 'combobox')
        expect(p.enum && p.enum.length).toBeTruthy()
  })
})
```

- [ ] **Step 2: Run to verify it fails** Run: `npx vitest run test/gen-methods.test.ts` — Expected: FAIL (no `../scripts/gen-methods`).
- [ ] **Step 3: Port + restructure** `scripts/gen-methods.ts`. Move all enrichment logic (ENUMS, COMBOBOX, REF, FILE, TEXTAREA, SLIDER, LONG_RUNNING, VIEW, VIEW_OVERRIDE, `controlFor`, the per-method loop, the kb.trace key rewrite, the missing-enum self-check) into an **exported pure function** `export function enrich(methods: any[]): Method[]`. Add a `main()` that reads `src/catalog/methods.json`, calls `enrich`, and writes `src/shared/methods.gen.ts`:

```ts
// inside main(), after `const methods = enrich(JSON.parse(...))`
const banner = '// GENERATED by scripts/gen-methods.ts — do not edit by hand.\n'
const body =
  `import type { Method } from './methods.types'\n\n` +
  `export const methods: Method[] = ${JSON.stringify(methods, null, 2)}\n\n` +
  `export type MethodName = ${methods.map(m => JSON.stringify(m.name)).join(' | ')}\n\n` +
  `export default methods\n`
fs.writeFileSync(path.resolve('src/shared/methods.gen.ts'), banner + body)
```

Guard `main()` so it only runs when invoked as a script, not when imported by the test:

```ts
import { fileURLToPath } from 'node:url'
if (process.argv[1] === fileURLToPath(import.meta.url)) main()
```

- [ ] **Step 4: Generate the catalog** Run: `npm run gen:methods` — Expected: prints the coverage report; `src/shared/methods.gen.ts` exists with 54 methods.
- [ ] **Step 5: Run to verify the test passes** Run: `npx vitest run test/gen-methods.test.ts` — Expected: PASS (4 tests).
- [ ] **Step 6: Commit** (commit the generated file too — it is required for typecheck and imported by shared/ipc.ts, main, renderer)

```bash
git add scripts/gen-methods.ts test/gen-methods.test.ts src/shared/methods.gen.ts
git commit -q -F - <<'MSG'
refactor: gen-methods emits typed shared catalog
MSG
```

### Task 2.2 [PORT]: catalog coverage test + full typecheck gate

**Files:** Create `test/catalog.test.ts`; Source: `test/catalog.test.js`

- [ ] **Step 1: Port `catalog.test.js`** to Vitest, importing the generated catalog instead of reading JSON:

```ts
import { describe, it, expect } from 'vitest'
import { methods } from '../src/shared/methods.gen'

const VIEWS = new Set(['dashboard','search','browse','propose','review',
  'sessions','graph','maintenance','export-import','audit'])

describe('catalog', () => {
  it('has 54 uniquely-named kb.* methods', () => {
    expect(methods.length).toBe(54)
    const names = methods.map(m => m.name)
    expect(new Set(names).size).toBe(54)
    expect(names.every(n => n.startsWith('kb.'))).toBe(true)
  })
  it('assigns every method a known view', () => {
    for (const m of methods) expect(VIEWS.has(m.view)).toBe(true)
  })
  it('every select/combobox param has a populated enum', () => {
    for (const m of methods) for (const p of m.params || [])
      if (p.control === 'select' || p.control === 'combobox')
        expect(Array.isArray(p.enum) && p.enum!.length > 0).toBe(true)
  })
  it('kb.trace uses from/to wire keys', () => {
    const t = methods.find(m => m.name === 'kb.trace')!
    const keys = t.params!.map(p => p.name)
    expect(keys.includes('from') && keys.includes('to')).toBe(true)
    expect(keys.includes('from_id') || keys.includes('to_id')).toBe(false)
  })
  it('ref/file params carry refKind/file', () => {
    const byName = (n: string) => methods.find(m => m.name === n)!
    expect(byName('kb.propose_claim').params!.find(p => p.name === 'evidence')!.refKind).toBe('source')
    expect(byName('kb.export').params!.find(p => p.name === 'out_path')!.file).toBe('save')
    expect(byName('kb.import_apply').params!.find(p => p.name === 'bundle_path')!.file).toBe('open')
  })
})
```

> Drop the old `gated ⇒ mutates` test only if the catalog has no `gated`/`mutates` fields (the current `methods.json` may not populate them). Keep it only if those fields exist; otherwise omit to avoid a vacuous/failing test.

- [ ] **Step 2: Create `vitest.config.ts`** (jsdom for the later RTL test; node for the rest works under jsdom too):

```ts
import { defineConfig } from 'vitest/config'
export default defineConfig({
  test: { environment: 'jsdom', include: ['test/**/*.test.{ts,tsx}'] },
})
```

- [ ] **Step 3: Run all tests** Run: `npx vitest run` — Expected: catalog + gen-methods + vouch-locator + http-client all PASS.
- [ ] **Step 4: Full typecheck** Run: `npm run typecheck` — Expected: 0 errors across node + web projects (renderer is still the Phase-0 stub; that's fine).
- [ ] **Step 5: Commit**

```bash
git add test/catalog.test.ts vitest.config.ts
git commit -q -F - <<'MSG'
test: port catalog coverage suite to vitest
MSG
```

---

# Phase 3 — Renderer foundation: client, context, App shell, routing

**Phase goal / verification:** App boots, shows the empty-state KB picker, opens a KB (recents/open/init), renders the left rail + topbar + statusbar + drawer, navigates between views (view bodies may say "coming soon" for now), and reacts to push events. Verified by the run-driver: screenshot shows the shell + empty state, then (after `openKb`) the rail with KB id.

### Task 3.1: `lib/client.ts` (typed value-or-throw wrapper) + `lib/format.ts`

**Files:** Create `src/renderer/src/lib/client.ts`, `src/renderer/src/lib/format.ts`; Sources: `src/renderer/lib/client.js`, the helpers in `src/renderer/lib/dom.js` (`timeAgo`, `truncate`, `escapeHtml`)

**Interfaces produced:**
- `client.ts`: `call<T>(method, params?):Promise<T>`, `openKb`, `pickKb`, `initKb`, `recentRoots`, `capabilities`, `status`, `getPrefs`, `setPref`, `pickFile`, `pickSave`, `procInfo`, `ds` (same shape as `VouchApi.ds` but unwrapped), `on(event, cb)`. Each unwraps `Envelope<T>` → value or throws `Error & {code?; traceback?}`.
- `format.ts`: `timeAgo(iso)`, `truncate(s, n?)`. (`escapeHtml` is unneeded in React — JSX escapes text by default. Do not port it.)

- [ ] **Step 1: Create `format.ts`** — copy `timeAgo` and `truncate` from `dom.js` verbatim (typed).
- [ ] **Step 2: Create `client.ts`** porting `client.js`: `const v = window.vouch`, an `unwrap<T>(r: Envelope<T>): T` that throws on `!ok`, and the exported async wrappers. Type from `../../shared/ipc`.
- [ ] **Step 3: Typecheck** Run: `npx tsc -p tsconfig.web.json --noEmit` — Expected: 0 errors.
- [ ] **Step 4: Commit**

```bash
git add src/renderer/src/lib/client.ts src/renderer/src/lib/format.ts
git commit -q -F - <<'MSG'
feat: typed renderer client wrapper and format helpers
MSG
```

### Task 3.2: `lib/VouchContext.tsx` (state + reducer)

**Files:** Create `src/renderer/src/lib/VouchContext.tsx`

**Interfaces produced:** `VouchProvider` component; `useVouch()` hook returning `{ state, dispatch, actions }` where `state: VouchState = { root: string|null; caps: Capabilities|null; capMethods: Set<string>|null; gitRepo: boolean; view: string; pending: number|null }` and `actions = { navigate(view), openKb(root), initKb(root), pickKb(), refreshPending() }`. `isAvailable(state, name): boolean` exported helper.

- [ ] **Step 1: Create the context** with a reducer covering these actions: `KB_SET` (from `vouch:kb` payload → set root/caps/capMethods/gitRepo), `KB_ERROR`, `HEALTH` (set pending + jsonl up/down), `NAVIGATE` (set view), `PENDING` (set pending). Initial state: `{ root:null, caps:null, capMethods:null, gitRepo:false, view:'dashboard', pending:null }`.

```tsx
import { createContext, useContext, useReducer, type ReactNode } from 'react'
import type { Capabilities, KbPayload } from '../../../shared/ipc'
import * as api from './client'

export interface VouchState {
  root: string | null
  caps: Capabilities | null
  capMethods: Set<string> | null
  gitRepo: boolean
  view: string
  pending: number | null
}
type Action =
  | { type: 'KB_SET'; payload: KbPayload }
  | { type: 'NAVIGATE'; view: string }
  | { type: 'PENDING'; pending: number | null }

const initial: VouchState = { root: null, caps: null, capMethods: null, gitRepo: false, view: 'dashboard', pending: null }

function reducer(s: VouchState, a: Action): VouchState {
  switch (a.type) {
    case 'KB_SET': {
      const caps = a.payload.capabilities
      return { ...s, root: a.payload.root, caps,
        capMethods: caps?.methods ? new Set(caps.methods) : null,
        gitRepo: !!a.payload.gitRepo }
    }
    case 'NAVIGATE': return { ...s, view: a.view }
    case 'PENDING': return { ...s, pending: a.pending }
    default: return s
  }
}

export function isAvailable(s: VouchState, name: string): boolean {
  return !s.capMethods || s.capMethods.has(name)
}

interface Ctx { state: VouchState; navigate: (v: string) => void
  openKb: (root: string) => Promise<void>; initKb: (root: string) => Promise<void>
  pickKb: () => Promise<void>; refreshPending: () => void }
const VouchCtx = createContext<Ctx | null>(null)

export function VouchProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(reducer, initial)
  const navigate = (v: string) => dispatch({ type: 'NAVIGATE', view: v })
  const openKb = async (root: string) => { await api.openKb(root) } // vouch:kb event paints
  const initKb = async (root: string) => { await api.initKb(root) }
  const pickKb = async () => { const d = await api.pickKb(); if (d) await openKb(d) }
  let t: ReturnType<typeof setTimeout> | null = null
  const refreshPending = () => {
    if (t) clearTimeout(t)
    t = setTimeout(async () => {
      try { const items = await api.call<unknown[]>('kb.list_pending', {}); dispatch({ type: 'PENDING', pending: items.length }) } catch { /* noop */ }
    }, 300)
  }
  // expose dispatch to the event hook via context internals
  ;(VouchProvider as any)._dispatch = dispatch
  return <VouchCtx.Provider value={{ state, navigate, openKb, initKb, pickKb, refreshPending }}>
    {children}
  </VouchCtx.Provider>
}
export function useVouch(): Ctx {
  const c = useContext(VouchCtx)
  if (!c) throw new Error('useVouch outside provider')
  return c
}
export { reducer as _reducer }
```

> The event hook (Task 3.3) needs `dispatch`. Rather than the `(VouchProvider as any)._dispatch` hack above, expose `dispatch` through context. **Implementer: add `dispatch` to the `Ctx` interface and the provider value, and have `useVouchEvents` consume it via `useVouch()`.** (Cleaner than a module global; the hack line is illustrative only — remove it.)

- [ ] **Step 2: Typecheck** Run: `npx tsc -p tsconfig.web.json --noEmit` — Expected: 0 errors.
- [ ] **Step 3: Commit**

```bash
git add src/renderer/src/lib/VouchContext.tsx
git commit -q -F - <<'MSG'
feat: vouch state context and reducer
MSG
```

### Task 3.3: `lib/useVouchEvents.ts` (push-event subscriptions)

**Files:** Create `src/renderer/src/lib/useVouchEvents.ts`

**Interfaces produced:** `useVouchEvents(dispatch, handlers?)` — subscribes to `vouch:kb`, `vouch:health`, `vouch:proc`, `vouch:tray` on mount; unsubscribes on unmount. Maps `vouch:kb` → `KB_SET` (or surfaces error), `vouch:health` → `PENDING` + status-bar state, `vouch:tray` → navigation/pickKb via `handlers`.

- [ ] **Step 1: Create the hook** using `useEffect` + `api.on(...)`, collecting the returned unsubscribe fns and calling them in cleanup. `dispatch` comes from `useVouch()`. Mirror `wireEvents()` in `app.js:403-420`.
- [ ] **Step 2: Commit**

```bash
git add src/renderer/src/lib/useVouchEvents.ts
git commit -q -F - <<'MSG'
feat: push-event subscription hook
MSG
```

### Task 3.4: App shell — rail, topbar, statusbar, drawer, empty state, routing

**Files:** Replace `src/renderer/src/App.tsx`; Create `src/renderer/src/components/Drawer.tsx`, `src/renderer/src/components/EmptyState.tsx`, `src/renderer/src/components/StatusBar.tsx`, `src/renderer/src/components/Rail.tsx`, `src/renderer/src/components/Topbar.tsx`; Source: `src/renderer/app.js` (shell/renderNav/renderTopbar/renderStatus/emptyState/paintRecents/openKbPicker/initKbFlow/doOpen/routing, lines 11-149, 316-389)

**Interfaces produced:** `App` renders `<VouchProvider>` → shell; the `VIEWS` array (same 11 ids/labels/icons as `app.js:11-23`). A `views/registry.tsx` mapping `view id → component` is introduced in Phase 6; for now route unknown views to a `<Placeholder/>`.

**Class names to preserve (faithful):** `rail brand brand-v brand-dot nav nav-item active dim nav-icon rail-foot`, `main topbar kb-id kb-dot live topbar-actions cap-pill gate`, `view view-head view-body`, `statusbar proc up down proc-dot pending-badge status-err spacer link`, `drawer-scrim drawer drawer-close open`, `empty empty-card empty-actions recents recent`, `btn ghost sm`.

- [ ] **Step 1: Create `Rail.tsx`** — the `<aside class="rail">` with brand, nav buttons from `VIEWS` (dim when no method in that view is available, per `renderNav` at `app.js:70-80`; dual-solve always enabled), and the "Switch KB…" foot button. `onClick` → `navigate(id)`.
- [ ] **Step 2: Create `Topbar.tsx`** — KB id + path or "no knowledge base open"; cap pills (`N methods`, `review-gated`). Mirror `renderTopbar` (`app.js:82-94`).
- [ ] **Step 3: Create `StatusBar.tsx`** — proc up/down dot, pending badge, error, diagnostics link (`api.procInfo()`→drawer). Mirror `renderStatus` (`app.js:96-105`).
- [ ] **Step 4: Create `EmptyState.tsx`** — "Open a knowledge base" card with Open existing… / Initialize new… buttons and a recents list (`api.recentRoots()`). Mirror `emptyState`/`paintRecents` (`app.js:326-345`).
- [ ] **Step 5: Create `Drawer.tsx`** — a controlled drawer (`open` state + scrim) rendering arbitrary children; close button. Mirror `openDrawer`/`closeDrawer` (`app.js:316-321`). Expose via a small `useDrawer()` context or lift state into `App`.
- [ ] **Step 6: Replace `App.tsx`** — compose `VouchProvider` + `useVouchEvents` + shell: `<aside Rail/> <main> <Topbar/> <section class="view"> {root ? <ViewRouter/> : <EmptyState/>} </section> <StatusBar/> </main> <Drawer/>`. The `ViewRouter` reads `state.view` and renders a `<Placeholder name={view}/>` for now (Phase 6 fills it).
- [ ] **Step 7: Verify** Run: `npm run typecheck` then launch via the run-driver (`DISPLAY=:0`, `ELECTRON_RUN_AS_NODE` stripped) and screenshot. Expected: the dark shell with the left rail and the empty-state card; clicking "Open existing…" opens the native dir dialog; opening the demo KB paints the rail KB id and the placeholder view.
- [ ] **Step 8: Commit**

```bash
git add src/renderer/src/App.tsx src/renderer/src/components/Rail.tsx src/renderer/src/components/Topbar.tsx src/renderer/src/components/StatusBar.tsx src/renderer/src/components/EmptyState.tsx src/renderer/src/components/Drawer.tsx
git commit -q -F - <<'MSG'
feat: react app shell, routing, and empty-state picker
MSG
```

---

# Phase 4 — Form generator: controls + MethodForm + MethodCard

**Phase goal / verification:** A `<MethodForm>` renders the right control per param and `collect()` reproduces the JS behavior exactly (RTL test green); `<MethodCard>` runs a method and shows a result/JSON. Generic views can now render method cards.

### Task 4.1: control components

**Files:** Create `src/renderer/src/components/controls/index.tsx` (+ one file per control or co-locate); Source: `src/renderer/lib/form-gen.js:60-214`

**Interfaces produced:** Each control is a controlled component
`(props: { param: Param; value: unknown; onChange: (v: unknown)=>void; ctx: FormCtx }) => JSX.Element`, where
`FormCtx = { search: (q:string, kind?:string)=>Promise<Hit[]>; pickFile: typeof api.pickFile; pickSave: typeof api.pickSave }` and `Hit = { id:string; kind?:string; snippet?:string }`.
A registry `CONTROLS: Record<ControlType | 'ref', Component>` and a `pickControl(param): Component` (mirrors `buildControl` at `form-gen.js:45-58`: `file→FileControl`, `select→Select`, `combobox→Combobox`, `toggle→Toggle`, `slider→Slider`, `integer/number→NumberInput`, `tags→Tags` (or `Ref` if `refKind`), `json→JsonEditor`, `textarea→Textarea`, else `refKind→Ref` else `Text`).

**Class names to preserve:** `input area mono range range-val switch track toggle chips chip chip-x tags filepick ref ref-row ref-kind ref-results ref-hit ref-hit-kind ref-hit-id ref-hit-snip field field-label req ptype field-help form muted small`.

- [ ] **Step 1: Implement the primitive controls** as controlled components, each emitting the same coerced value the JS `get()` produced (return `undefined` for empty so `collect` drops it): `Text`, `Textarea` (trim→`undefined`), `NumberInput` (int/float parse, throw "not a number" via a thrown Error captured in `collect`), `Slider` (0–1, default 0.7, shows value), `Toggle` (checkbox, default from `String(default)==='true'`), `Select` (adds "— any —" when optional), `Combobox` (datalist), `JsonEditor` (parse on collect; invalid → throw "invalid JSON"), `Tags` (chip input; Enter/comma/space split; emits `string[]`).
- [ ] **Step 2: Implement `Ref`** — debounced (220ms) `ctx.search(q, refKind)` typeahead with a results list; `multi` mode keeps chips and emits `string[]`, single emits a string. Mirror `refControl` (`form-gen.js:159-214`), incl. "commit current text on collect/Enter".
- [ ] **Step 3: Implement `FileControl`** — readonly input + button calling `ctx.pickFile`/`ctx.pickSave` per `param.file` mode. Mirror `fileControl` (`form-gen.js:145-156`).
- [ ] **Step 4: Typecheck** Run: `npx tsc -p tsconfig.web.json --noEmit` — Expected: 0 errors.
- [ ] **Step 5: Commit**

```bash
git add src/renderer/src/components/controls
git commit -q -F - <<'MSG'
feat: react form controls ported from form-gen
MSG
```

### Task 4.2: `MethodForm` + `collect()` with RTL test

**Files:** Create `src/renderer/src/components/MethodForm.tsx`; Test: `test/method-form.test.tsx`; Source: `form-gen.js:6-43` (the `buildForm`/`collect` logic)

**Interfaces produced:** `MethodForm` is `forwardRef<MethodFormHandle, {method: Method; ctx: FormCtx}>` exposing `collect(): Record<string, unknown>` via `useImperativeHandle`. `collect` rules (verbatim from `form-gen.js:26-40`): iterate params; read each control value; if `undefined`/`''`/empty array → if required push to `missing` else skip; else set `out[name]`; if `missing.length` throw `Error("required: a, b")`; control parse errors rethrow as `Error("<param>: <msg>")`.

- [ ] **Step 1: Write the failing test** `test/method-form.test.tsx`:

```tsx
import { describe, it, expect } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { createRef } from 'react'
import { MethodForm, type MethodFormHandle } from '../src/renderer/src/components/MethodForm'
import type { Method } from '../src/shared/methods.types'

const ctx = { search: async () => [], pickFile: async () => null, pickSave: async () => null }

const method: Method = {
  name: 'kb.demo', view: 'browse',
  params: [
    { name: 'text', type: 'string', required: true, control: 'textarea' },
    { name: 'limit', type: 'integer', control: 'integer' },
    { name: 'tags', type: 'array<string>', control: 'tags' },
  ],
}

describe('MethodForm.collect', () => {
  it('drops empty optionals and coerces types', () => {
    const ref = createRef<MethodFormHandle>()
    render(<MethodForm ref={ref} method={method} ctx={ctx} />)
    fireEvent.change(screen.getByLabelText(/text/i), { target: { value: 'hello' } })
    fireEvent.change(screen.getByLabelText(/limit/i), { target: { value: '5' } })
    expect(ref.current!.collect()).toEqual({ text: 'hello', limit: 5 })
  })
  it('throws listing missing required fields', () => {
    const ref = createRef<MethodFormHandle>()
    render(<MethodForm ref={ref} method={method} ctx={ctx} />)
    expect(() => ref.current!.collect()).toThrow(/required: text/)
  })
})
```

- [ ] **Step 2: Run to verify it fails** Run: `npx vitest run test/method-form.test.tsx` — Expected: FAIL (module not found).
- [ ] **Step 3: Implement `MethodForm`** — render a `field` per param (label with `req`/`ptype`, the control from `pickControl`, help text); hold values in a `useRef<Record<string, unknown>>` updated by each control's `onChange`; implement `collect()` exactly per the rules above and expose via `useImperativeHandle`. Each control needs a stable per-param "getter error" path: have the control's `onChange` store either a value or a sentinel, and `collect` re-validate (e.g., JSON/number controls store the raw string and parse in `collect`, throwing `<param>: <msg>`). The label must use `htmlFor`/`id` `f-<method>-<param>` so `getByLabelText` works.
- [ ] **Step 4: Run to verify it passes** Run: `npx vitest run test/method-form.test.tsx` — Expected: PASS (2 tests).
- [ ] **Step 5: Commit**

```bash
git add src/renderer/src/components/MethodForm.tsx test/method-form.test.tsx
git commit -q -F - <<'MSG'
feat: MethodForm with collect parity and rtl test
MSG
```

### Task 4.3: `MethodCard`

**Files:** Create `src/renderer/src/components/MethodCard.tsx`; Source: `app.js:152-187`

**Interfaces produced:** `MethodCard({ method, onOpen }: { method: Method; onOpen: OnOpen })`. `OnOpen = (kind: string, id: string)=>void` (defined fully in Phase 5; for now type it and pass a no-op until ResultView lands). Renders the `method-card` (name, gate/writes/slow tags, summary, the `MethodForm`, a Run button disabled when `!isAvailable`, a result area). On Run: `collect()` → spinner → `api.call(method.name, params)` → `renderResult` (Phase 5; until then show `<JsonTree>` placeholder) → on `method.mutates` call `refreshPending()`. Catch → error box.

**Class names to preserve:** `method-card unavail mc-head mc-name tag gate mut warn spacer mc-summary mc-actions returns spinner-row spinner errbox err-code err-tb`.

- [ ] **Step 1: Implement `MethodCard`** with a `useRef<MethodFormHandle>` to call `collect()`. Use the `useVouch()` `refreshPending`. Defer result rendering to a `<ResultView>` import (Phase 5).
- [ ] **Step 2: Typecheck** Run: `npx tsc -p tsconfig.web.json --noEmit` — Expected: 0 errors (stub `ResultView`/`renderResult` import if needed; the real one lands in Phase 5).
- [ ] **Step 3: Commit**

```bash
git add src/renderer/src/components/MethodCard.tsx
git commit -q -F - <<'MSG'
feat: MethodCard runs a method and shows its result
MSG
```

---

# Phase 5 — Result renderers

**Phase goal / verification:** `<ResultView result={...}>` dispatches by shape to the right card/table/timeline, with a `JsonTree` fallback; `tsc -b` green; an interactive run (Browse → kb.list_claims) shows claim cards.

### Task 5.1: `JsonTree` + helpers

**Files:** Create `src/renderer/src/components/results/JsonTree.tsx`, `src/renderer/src/components/results/atoms.tsx`; Source: `result-render.js:244-257` (jsonTree), `:56-60,223-241` (pill/idLink/confidenceBar/metaRow/linkChips/idOf)

**Interfaces produced:** `JsonTree({ value, k? })`; atoms `Pill`, `IdLink`, `ConfidenceBar`, `MetaRow`, `LinkChips`, `idOf(x)`. `OnOpen` type exported here: `type OnOpen = (kind: string, id: string) => void`.

- [ ] **Step 1: Implement `JsonTree`** as a recursive `<details>/<summary>` component (open at root) — class names `jt-leaf jt-key jt-val jt-<type> jt-node jt-body`.
- [ ] **Step 2: Implement the atoms** verbatim (classes `pill idlink confbar confbar-fill card-meta chips chips-label chip mono`).
- [ ] **Step 3: Commit**

```bash
git add src/renderer/src/components/results/JsonTree.tsx src/renderer/src/components/results/atoms.tsx
git commit -q -F - <<'MSG'
feat: json-tree fallback and result atoms
MSG
```

### Task 5.2 [PORT]: cards

**Files:** Create `src/renderer/src/components/results/Cards.tsx` (or one file each: ClaimCard, PageCard, EntityCard, RelationRow, SourceCard, ProposalCard, ProposeResult); Source: `result-render.js:62-154`

**Interfaces produced:** `ClaimCard({c, onOpen})`, `PageCard`, `EntityCard`, `RelationRow`, `SourceCard`, `ProposalCard({p, onOpen, actions?})` where `actions?: (p)=>JSX.Element`, `ProposeResult({r, onOpen})`. `card(kind, o, onOpen)` dispatcher mirroring `result-render.js:46-54`.

**Class names to preserve:** `card claim page entity relation source proposal good ctx card-head card-actions card-meta cid claim-text page-title page-body rel-line rel-arrow conf prop-body k-claim k-page k-entity k-source k-prop s-<status> t scope warn`.

- [ ] **Step 1: Port each card** 1:1 from the source functions, swapping `el(...)` for JSX and `onClick` handlers for the `onOpen(kind, id)` calls. Keep evidence/entities chips, confidence bar, `metaRow`, and the `idOf` resolution.
- [ ] **Step 2: Typecheck** Run: `npx tsc -p tsconfig.web.json --noEmit` — Expected: 0 errors.
- [ ] **Step 3: Commit**

```bash
git add src/renderer/src/components/results/Cards.tsx
git commit -q -F - <<'MSG'
feat: port claim/page/entity/relation/source/proposal cards
MSG
```

### Task 5.3 [PORT]: search/context/synthesis/audit/findings/graph renderers + `ResultView`

**Files:** Create `src/renderer/src/components/results/Renderers.tsx`, `src/renderer/src/components/results/ResultView.tsx`; Source: `result-render.js:6-43` (dispatch), `:156-220` (searchResults/contextPack/synthesis/auditTimeline/findings/graphCode)

**Interfaces produced:** `ResultView({ result, onOpen }): JSX.Element` reproducing `renderResult`'s shape detection (`result-render.js:6-25`): array → cards or JsonTree; `hits`+`backend` → SearchResults; `items`+`quality` → ContextPack; `gaps|synthesis_confidence|answer` → Synthesis; `events` → AuditTimeline; `findings`+`counts` → Findings; `format`+`graph` → GraphCode; `volunteers` → JsonTree; else `kindOf` → card; else proposal; else JsonTree. Export `renderResult` as an alias used by `MethodCard`.

**Class names to preserve:** `result-head hits hit hit-id hit-snip hit-score info cards ctx synthesis synth-prose gaps timeline tl-row tl-event tl-actor tl-objs tl-reason tl-at tbl sev-<sev> graph-code good warn`.

- [ ] **Step 1: Port** `kindOf`, `renderArray`, and each renderer to JSX components; assemble `ResultView` dispatch.
- [ ] **Step 2: Wire `MethodCard`** to use `<ResultView>` (replace the Phase-4 placeholder).
- [ ] **Step 3: Typecheck** Run: `npm run typecheck` — Expected: 0 errors.
- [ ] **Step 4: Commit**

```bash
git add src/renderer/src/components/results/Renderers.tsx src/renderer/src/components/results/ResultView.tsx src/renderer/src/components/MethodCard.tsx
git commit -q -F - <<'MSG'
feat: result-shape dispatch and ResultView
MSG
```

---

# Phase 6 — Views: generic + Dashboard, Review, DualSolve; detail drawer

**Phase goal / verification:** All 11 views render and function against the demo KB exactly as the old app. Run-driver screenshots of Dashboard / Browse / Review / Dual-Solve match the faithful baseline in `docs/screenshots/`.

### Task 6.1: view registry + generic views + detail drawer wiring

**Files:** Create `src/renderer/src/views/registry.tsx`, `src/renderer/src/views/GenericView.tsx`, `src/renderer/src/views/blurbs.ts`; wire `onOpen` in `App.tsx`; Source: `app.js:116-149` (renderView/viewBlurb), `:285-314` (onOpen/openNeighbors), `methodsForView`

**Interfaces produced:** `registry: Record<string, React.FC>`; `GenericView({ view })` renders `<MethodCard>` per `methods.filter(m => m.view === view)`. `useOnOpen()` returns the `OnOpen` callback that opens a claim/page/entity/relation in the drawer via the `READ` map (`app.js:285-306`), handles `__view`→navigate, `__neighbors`→graph.

- [ ] **Step 1: Create `blurbs.ts`** with the `viewBlurb` map (`app.js:135-149`).
- [ ] **Step 2: Create `GenericView`** — header (label + blurb) + a `MethodCard` per method in that view; "nothing here" when empty.
- [ ] **Step 3: Create `useOnOpen`** — implements the drawer-open logic (read by kind→card; node fallback to entity), using the `Drawer` from Phase 3.
- [ ] **Step 4: Build `registry`** mapping the 7 generic views (search, browse, propose, sessions, graph, maintenance, export-import, audit) to `GenericView`, and the 3 bespoke (dashboard, review, dual-solve) to their components (Tasks 6.2-6.4). Replace `App.tsx`'s `<Placeholder>` with the registry lookup.
- [ ] **Step 5: Commit**

```bash
git add src/renderer/src/views/registry.tsx src/renderer/src/views/GenericView.tsx src/renderer/src/views/blurbs.ts src/renderer/src/App.tsx
git commit -q -F - <<'MSG'
feat: view registry, generic views, and detail drawer
MSG
```

### Task 6.2 [PORT]: Dashboard

**Files:** Create `src/renderer/src/views/Dashboard.tsx`; Source: `app.js:189-231`

**Interfaces produced:** `Dashboard()` — async-loads capabilities (from `state.caps`), `kb.status`, and `kb.stats` (if available); renders `dash-grid` with `dash-card`s (capabilities, status counts, stats, quick actions). Class names: `dash-grid dash-card dash-loading kv k v actions`.

- [ ] **Step 1: Implement** with `useEffect` loading status/stats into local state; quick-action buttons call `navigate(...)`. Mirror `renderDashboard`/`dashCard`/`kv`/`flatKvs`.
- [ ] **Step 2: Commit**

```bash
git add src/renderer/src/views/Dashboard.tsx
git commit -q -F - <<'MSG'
feat: port dashboard view
MSG
```

### Task 6.3 [PORT]: Review & Lifecycle

**Files:** Create `src/renderer/src/views/Review.tsx`; Source: `app.js:233-280`

**Interfaces produced:** `Review()` — a pending queue (`kb.list_pending` → `ProposalCard` with `proposalActions`) + a "Lifecycle operations" section (`MethodCard` per review-view method except `kb.list_pending`). `proposalActions(p)`: Approve (`kb.approve {proposal_id}`) and Reject… (reason-required `kb.reject`); both call `refreshPending()` on success. Class names: `review-queue queue section-head lifecycle card-actions btn ok danger sm ghost act-msg good bad input`.

- [ ] **Step 1: Implement** the queue with a Refresh button and the approve/reject inline flow exactly as `renderReview`/`proposalActions`. Gate buttons on `isAvailable('kb.approve'|'kb.reject')`.
- [ ] **Step 2: Commit**

```bash
git add src/renderer/src/views/Review.tsx
git commit -q -F - <<'MSG'
feat: port review queue and lifecycle view
MSG
```

### Task 6.4 [PORT]: Dual-Solve

**Files:** Create `src/renderer/src/views/DualSolve.tsx`, `src/renderer/src/components/Diff.tsx`; Source: `src/renderer/views/dualsolve.js` (full file)

**Interfaces produced:** `DualSolve()` — preconditions notice (`api.ds.preconditions`), run form (issue url + claude/codex effort selects), live progress (`vouch:progress` subscription, keyed by job id), candidate diff panes, choose bar, done/result. `Diff({ diff })` renders the per-file unified diff (classes `diff diff-file diff-file-head dl hunk add del ctx`). Uses `api.ds.ensure/run/job/choose`, 2s polling fallback.

- [ ] **Step 1: Implement `Diff`** porting `renderDiff` (`dualsolve.js:162-179`).
- [ ] **Step 2: Implement `DualSolve`** porting the whole view: state via `useReducer`/`useState` for `{id,status,progress,candidates,reason}`; the `vouch:progress` subscription in `useEffect` (unsubscribe on unmount, replacing the module-level `unsub`/`pollTimer` with refs); `run`/`startPolling`/`loadJob`/`renderPanes`/`renderChoose`/`choose`/`renderDone` as handlers/sub-renders. Class names: `ds ds-notice ds-run ds-run-row efforts ds-progress ds-panes ds-pane ds-pane-head ds-files ds-choose ds-choose-row ds-result ds-issue warnbox pill good warn spinner-row spinner errbox`.
- [ ] **Step 3: Typecheck** Run: `npm run typecheck` — Expected: 0 errors.
- [ ] **Step 4: Full faithful verification** Build (`npm run build`) and run the Playwright run-driver against the demo KB (recreate it with the Phase-prior scripts if gone): screenshot Dashboard, Browse, Review, Dual-Solve. Compare against `docs/screenshots/`. Expected: visually equivalent (same layout, same data, same dark theme).
- [ ] **Step 5: Commit**

```bash
git add src/renderer/src/views/DualSolve.tsx src/renderer/src/components/Diff.tsx
git commit -q -F - <<'MSG'
feat: port dual-solve view and diff renderer
MSG
```

---

# Phase 7 — Cleanup, smoke, docs, final verification

**Phase goal / verification:** Old JS removed; `npm run typecheck`, `npm run test`, `npm run build`, and the run-driver screenshot all green; README/docs updated.

### Task 7.1: Remove the old buildless renderer and JS main/preload

**Files:** Delete `src/renderer/app.js`, `src/renderer/lib/*.js`, `src/renderer/views/dualsolve.js`, `src/renderer/data/methods.js`, `src/renderer/data/methods.json`, `src/renderer/package.json`, the old `src/renderer/index.html` (now at new path — confirm the Vite one is `src/renderer/index.html`), `src/main/*.js`, `src/preload/index.js`, `scripts/gen-methods.js`, old `test/catalog.test.js test/vouch-locator.test.js test/http-client.test.js`.

- [ ] **Step 1: Delete** the listed files with `git rm`. Keep `src/catalog/*.json` (the source catalog) and `test/smoke-jsonl.js` (ported next).
- [ ] **Step 2: Verify nothing imports them** Run: `npm run typecheck` and `npm run build` — Expected: both succeed (no dangling imports).
- [ ] **Step 3: Commit**

```bash
git add -A
git commit -q -F - <<'MSG'
chore: remove buildless js renderer and main sources
MSG
```

### Task 7.2 [PORT]: smoke script to tsx

**Files:** Create `test/smoke-jsonl.ts`; Delete `test/smoke-jsonl.js`; Source: `test/smoke-jsonl.js`

- [ ] **Step 1: Port** the JSONL smoke harness to TS, importing `JsonlClient` from `../src/main/jsonl-client` and `resolveVouch` from `../src/main/vouch-locator`. Run via `tsx`.
- [ ] **Step 2: Verify against a real KB** Run: `npm run smoke -- <demo-kb-root>` (requires the real `vouch` binary). Expected: round-trips capabilities/status/search/lists with the citation-gate checks passing. (Skip in CI without a binary.)
- [ ] **Step 3: Commit**

```bash
git add test/smoke-jsonl.ts && git rm test/smoke-jsonl.js
git commit -q -F - <<'MSG'
test: port jsonl smoke harness to tsx
MSG
```

### Task 7.3: README, CHANGELOG, architecture touch-ups

**Files:** Modify `README.md`, `CHANGELOG.md`, `docs/architecture.md`

- [ ] **Step 1: Update README** — replace the "Develop"/"Package" command blocks with the new scripts (`npm run dev`, `npm run build`, `npm test`, `npm run gen:methods`, `npm run dist`); note the React+TS+electron-vite stack; keep the screenshots section (`docs/screenshots/*`) unchanged.
- [ ] **Step 2: Update CHANGELOG** — add an entry: reshaped to React + TypeScript + electron-vite, typed IPC, generated typed catalog; behavior unchanged.
- [ ] **Step 3: Update `docs/architecture.md` §5.1/§6** — note that the recommended Vite setup is now realized (electron-vite + React + TS) and the file tree matches `src/` as built.
- [ ] **Step 4: Commit**

```bash
git add README.md CHANGELOG.md docs/architecture.md
git commit -q -F - <<'MSG'
docs: update for react typescript electron-vite stack
MSG
```

### Task 7.4: Final full verification gate

**Files:** none (verification only)

- [ ] **Step 1: Typecheck** Run: `npm run typecheck` — Expected: 0 errors.
- [ ] **Step 2: Tests** Run: `npm test` — Expected: catalog, gen-methods, vouch-locator, http-client, method-form all PASS.
- [ ] **Step 3: Build** Run: `npm run build` — Expected: `out/main`, `out/preload`, `out/renderer` produced.
- [ ] **Step 4: Launch + screenshot** Run the Playwright `_electron` run-driver (`DISPLAY=:0`, strip `ELECTRON_RUN_AS_NODE`) against a freshly-seeded demo KB; capture Dashboard/Browse/Review/Dual-Solve. Expected: faithful match to `docs/screenshots/` (same 11 views, dark theme, real data). **Look at the screenshots.**
- [ ] **Step 5: Final commit** (if the driver or seed scripts were added under the repo)

```bash
git add -A
git commit -q -F - <<'MSG'
chore: finalize react typescript reshape
MSG
```

---

## Self-Review (completed inline by the planner)

**Spec coverage** — every spec section maps to a task: tooling/build → Phase 0 + Task 0.1-0.3; whole-app TS → Phases 0-1 (main/preload) + 3-6 (renderer); typed IPC boundary → Task 1.2 + 1.10; renderer faithful port (App/MethodForm/controls/ResultView/Review/DualSolve, app.css reuse, capability-gating) → Phases 3-6; generated typed catalog under `shared/` → Task 2.1; Vitest + catalog + RTL + smoke + e2e run-driver → Tasks 1.4/1.6/2.1/2.2/4.2/7.2/7.4; per-phase verification gate → each phase header; risks (CJS main, CSS fidelity, collect() parity, gen-methods contract) → Task 0.3/0.5, Task 4.2, Task 2.2.

**Placeholder scan** — no "TBD/TODO"; the one illustrative hack (`VouchProvider as any._dispatch`) is explicitly flagged to be replaced with a context-exposed `dispatch`.

**Type consistency** — `Launcher`, `AppCtx`, `Envelope<T>`, `VouchApi`, `Method`/`Param`, `MethodName`, `OnOpen`, `FormCtx`, `MethodFormHandle`, `Hit` are each defined once and referenced consistently across tasks.

**Sequencing caveat (called out in-task):** `src/shared/ipc.ts` (Task 1.2) imports `MethodName` from the not-yet-generated `methods.gen.ts`; the full-typecheck gate is therefore first enforced at Task 2.2, after `gen:methods` runs. Bottom-up main ports (1.3→1.9) use per-file `tsc -p tsconfig.node.json` checks meanwhile.

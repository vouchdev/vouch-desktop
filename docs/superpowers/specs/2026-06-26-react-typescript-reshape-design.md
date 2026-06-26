# vouch-desktop — React + TypeScript + electron-vite reshape

| | |
|---|---|
| **Date** | 2026-06-26 |
| **Author** | plind-junior |
| **Status** | Approved design — pending implementation plan |
| **Scope** | Whole app → TypeScript; renderer → React; electron-vite build; electron-builder kept |
| **Fidelity** | Faithful port — same 11 views, same dark look (`app.css` reused), same behavior |

## 1. Goal & non-goals

**Goal.** Convert the current buildless, vanilla-JS Electron app (~4,200 LOC) into a
fully typed **React + TypeScript** app built with **electron-vite**, without changing
what the app does or how it looks. The reshape is purely architectural: typed IPC
boundary, React component tree, generated typed method catalog, Vite tooling.

**Non-goals.**
- No UI redesign. The 11 views, the dark theme, and all behavior are preserved.
- No new product features. Capability-gating, the review gate, dual-solve, tray,
  notifications, and process supervision behave exactly as today.
- No change to vouch itself — it remains an unmodified child process driven over
  JSONL + HTTP/WS.
- No packaging-target change — electron-builder still produces dmg/nsis/AppImage.

## 2. Approach — incremental, app stays runnable

Chosen strategy (over big-bang-on-a-branch and strangler-island): **incremental,
phase-by-phase, with the app launchable and verifiable at every milestone.**

Rationale: a 4,200-line rewrite done big-bang has a long window where nothing runs;
at this size that is the main risk. Converting `main`/`preload` first (mostly
mechanical — same logic, add types), then porting the renderer view-by-view behind a
React shell, keeps each phase independently testable and screenshot-verifiable.

## 3. Tooling & build

- **electron-vite** with a single `electron.vite.config.ts` building all three
  targets: `main`, `preload`, `renderer`.
- **electron-builder kept** for packaging (dmg / nsis / AppImage). `extraResources`
  layout for a future frozen-vouch bundle is preserved.
- **React 18** + `@vitejs/plugin-react`. Dev: electron-vite HMR dev server loaded
  into the `BrowserWindow`. Prod: `loadFile(<dist>/renderer/index.html)`.
- **TypeScript everywhere** with split configs:
  - `tsconfig.node.json` — `main` + `preload`, **CJS output** (Electron main stays
    CommonJS), Node libs.
  - `tsconfig.web.json` — `renderer`, DOM + React + JSX.
  - root `tsconfig.json` with project references; `tsc -b` typechecks all.
- **Runtime dependencies stay lean.** The only new *runtime* deps are
  `react` + `react-dom`. The main process keeps its zero-dependency,
  Node-built-ins-only character. Everything else (electron-vite, vite, typescript,
  vitest, @types/*) is devDependencies.
- **Scripts**: `dev` (electron-vite dev), `build` (electron-vite build),
  `start`/`preview`, `dist` (electron-builder), `gen:methods`, `test` (vitest),
  `typecheck` (`tsc -b`).

## 4. Directory structure

Aligned to `docs/architecture.md` §6, with `.js` → `.ts`/`.tsx`:

```
electron.vite.config.ts
tsconfig.json · tsconfig.node.json · tsconfig.web.json
src/
  main/        index.ts ipc.ts jsonl-client.ts http-client.ts
               supervisor.ts kb-store.ts vouch-locator.ts tray.ts
  preload/index.ts
  shared/      ipc.ts            ← channel payload/return types (main+preload+renderer)
               methods.types.ts  ← Method/Param types
               methods.gen.ts    ← GENERATED typed catalog + MethodName union (do not hand-edit)
  renderer/
    index.html
    src/
      main.tsx · App.tsx · app.css        ← app.css reused verbatim (faithful look)
      lib/       client.ts                 ← typed window.vouch wrapper (value-or-throw)
                 VouchContext.tsx · hooks  ← app state + push-event subscriptions
      components/
        MethodCard.tsx · MethodForm.tsx
        controls/  Text Number Slider Toggle Select Combobox Tags Json FilePicker RefTypeahead
        results/   ClaimCard ProposalCard PageCard EntityCard RelationRow SourceCard
                   ResultView · JsonTree · Findings · AuditTimeline …
      views/     Dashboard SearchAsk Browse Propose Review Sessions
                 Graph Maintenance ExportImport Audit DualSolve
      (imports the generated catalog from src/shared/methods.gen.ts)
scripts/gen-methods.ts
test/   (Vitest)
```

## 5. Typed IPC boundary (the primary TypeScript win)

`src/shared/ipc.ts` defines the channel contract **once**:

- A `VouchApi` interface mirroring today's `window.vouch` (`call`, `openKb`, `pickKb`,
  `initKb`, `recentRoots`, `capabilities`, `status`, `getPrefs`/`setPref`,
  `pickFile`/`pickSave`, `ds.*`, `openLogs`, `procInfo`, `on`).
- Channel-name → `{ req, res }` maps used by both `ipcMain.handle` (main) and
  `ipcRenderer.invoke` (preload).
- The `{ ok:true, result }` | `{ ok:false, error:{code,message,traceback?} }`
  envelope typed; `client.ts` unwraps to a value-or-throw API with a typed
  `Error.code`/`.traceback`.
- The push-event allow-list (`vouch:health` `:proc` `:progress` `:ws` `:kb` `:tray`)
  typed with per-event payload types.
- A `global.d.ts` declares `interface Window { vouch: VouchApi }`.

The 54 `kb.*` method names become a `MethodName` string-literal union (from the
generated catalog), so an unknown method is a compile error.

## 6. Renderer port (faithful — same UX, React structure)

- **`App.tsx`** reproduces today's `shell()` + router + push-event wiring: left rail
  nav, topbar (KB id + capability pills), statusbar (proc health, pending badge,
  diagnostics), the detail drawer, and the empty-state KB picker (open/init/recents).
- **State** lives in a small **`VouchContext`** holding
  `{ root, caps, capMethods:Set<string>, gitRepo, view, pending }` plus actions,
  implemented with `useReducer` — **no Redux/Zustand**; the app is simple enough that
  built-in React state is the right size. A `useVouchEvents` hook subscribes to the
  `vouch:*` push channels and dispatches into the reducer.
- **`MethodForm` + `controls/*`** port `form-gen.js`: each of the 11 controls
  (text, textarea, number, slider, toggle, select, combobox, tags, json,
  file-picker, ref-typeahead) becomes a controlled React component. The form holds a
  values record; a `collect()` function preserves the exact behavior — drop empty
  optionals, enforce `required`, coerce int/float, parse JSON, emit `string[]` for
  tags — and returns a params object typed against the method's parameter list.
  The ref-typeahead keeps its debounced `kb.search` backing and graceful degrade to
  plain text entry.
- **`MethodCard`** = a method's form + Run button + result area, mirroring today's
  `methodCard()` (running spinner, error box, pending-badge refresh on mutating
  calls).
- **`ResultView` + `results/*`** port `result-render.js`'s result-shape dispatch
  (claim/page/entity/relation/source/proposal cards, search hits, context pack,
  synthesis, graph, lint/doctor findings, audit timeline, stats/status) with the
  **JsonTree fallback** so no result is ever unrenderable.
- **Bespoke views** ported faithfully: `Review.tsx` (pending queue with
  approve/reject + lifecycle operations) and `DualSolve.tsx` (run → live progress
  log → side-by-side diffs → choose). Capability-gating (`isAvailable`) and the
  "nothing is auto-approved" gate semantics are preserved.
- **`app.css` is reused verbatim**; ported components keep the exact class names the
  stylesheet targets, so the look is identical.

## 7. Generated typed catalog

`scripts/gen-methods.ts` reads `src/catalog/methods.json` (+ `backend.json`) and emits
`src/shared/methods.gen.ts`: the catalog `as const` plus the `MethodName` union. It
lives under `shared/` (not `renderer/`) so `shared/ipc.ts` can consume the union
without depending on the renderer; the renderer imports the same module for its
catalog data. `Method`/`Param` types live in `shared/methods.types.ts`. Enum
extraction (the `"One of: …"` parsing) is preserved. The file is regenerated, never
hand-edited.

## 8. Testing

- **Vitest** replaces `node --test`.
  - Port `catalog.test` — asserts all 54 methods map to a view and every documented
    enum has a populated `enum[]` (regeneration tripwire).
  - Port `http-client.test` and `vouch-locator.test`.
  - Add one focused React Testing Library test for `MethodForm.collect()` — the
    trickiest ported logic (required/coerce/drop-empty/JSON).
- **`smoke-jsonl`** kept as a TS script run via `tsx` against a real vouch binary.
- **e2e/launch**: the existing Playwright-`_electron` run-driver remains the
  end-to-end launch check; it must launch the built app and screenshot the Dashboard.

## 9. Verification gate (per phase)

Every phase ends green on:
1. `tsc -b` — typecheck across all three targets.
2. `vitest` — unit/catalog/component tests.
3. The run-driver launches the app (dev and built) and screenshots the Dashboard;
   the result is compared against the faithful-port baseline captured earlier
   (`docs/screenshots/`).

## 10. Risks

- **electron-vite + Electron 33 main-process module format.** Mitigate by emitting
  CJS for main/preload (`tsconfig.node.json`), matching today's runtime.
- **Faithful CSS fidelity.** Mitigate by reusing `app.css` unchanged and keeping the
  class names; the per-phase screenshot diff catches drift.
- **`collect()` parity.** The form generator is the highest-logic port; the RTL test
  plus manual propose→approve round-trip guard against behavior drift.
- **gen-methods output contract.** The catalog test fails loudly if a method or enum
  falls out of coverage during the port.

## 11. Out of scope / deferred

- Surfacing CLI-only orchestration commands (`auto-pr`, `migrate`, `schema`,
  `sync-*`) — unchanged from current status.
- PyInstaller-frozen vouch bundling (packaging milestone) — layout reserved, not
  built here.
- Auto-update — still out of scope.

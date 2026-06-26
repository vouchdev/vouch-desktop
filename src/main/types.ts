/*
 * types.ts — the shared AppCtx interface that main/index.ts, ipc.ts, and
 * tray.ts all reference.  Defined here to avoid circular imports.
 */
import type { BrowserWindow } from 'electron'
import type { Capabilities, KbPayload, DualSolvePre } from '../shared/ipc'
import type { Launcher } from './vouch-locator'
import type { KbStore } from './kb-store'
import type { JsonlClient } from './jsonl-client'
import type { HttpClient } from './http-client'
import type { Supervisor } from './supervisor'
import type { TrayHandle, Notifier } from './tray'

export interface AppCtx {
  store: KbStore
  win: BrowserWindow | null
  tray: TrayHandle | null
  notifier: Notifier | null
  launcher: Launcher | null
  jsonl: JsonlClient | null
  http: HttpClient | null
  supervisor: Supervisor | null
  methodNames: Set<string>
  state: { root: string | null; capabilities: Capabilities | null }
  logDir: string | null
  getWindow: () => BrowserWindow | null
  send: (channel: string, payload: unknown) => void
  resolveLauncher: () => Launcher | null
  openKb: (root: string) => Promise<KbPayload>
  initKb: (root: string) => Promise<KbPayload>
  dualSolvePreconditions: () => DualSolvePre
  ensureHttp: () => Promise<{ up: boolean; port: number; allowDualSolve: boolean }>
  requireHttp: () => HttpClient
  teardownChildren: () => Promise<void>
}

/*
 * ipc.ts — the only place renderer calls cross into Node. Every handler is a
 * thin delegate over the app context (ctx) built in index.ts. Results are
 * normalized to {ok, result} / {ok:false, error} so the renderer never has to
 * wrap each call in try/catch.
 */
import { ipcMain, dialog, shell } from 'electron'
import type { Envelope, VouchError } from '../shared/ipc'
import type { AppCtx } from './types'

type VouchErr = Error & { code?: string; traceback?: string }

function ok<T>(result: T): Envelope<T> { return { ok: true, result } }
function fail(err: VouchErr): Envelope<never> {
  return { ok: false, error: { code: err.code || 'error', message: err.message || String(err),
    traceback: err.traceback } as VouchError }
}

export function registerIpc(ctx: AppCtx): void {
  const h = (channel: string, fn: (arg: any) => unknown) =>
    ipcMain.handle(channel, async (_e, arg) => {
      try { return ok(await fn(arg)) } catch (err) { return fail(err as VouchErr) }
    })

  // --- the universal JSONL bridge -------------------------------------------
  h('vouch:call', async ({ method, params }: { method: string; params?: Record<string, unknown> }) => {
    if (!ctx.methodNames.has(method)) throw new Error(`unknown method: ${method}`)
    if (!ctx.jsonl || !ctx.jsonl.alive) {
      const e = Object.assign(new Error('no knowledge base is open'), { code: 'no_kb' })
      throw e
    }
    return ctx.jsonl.call(method, params || {})
  })

  // --- KB lifecycle ----------------------------------------------------------
  h('vouch:openKb', ({ root }: { root: string }) => ctx.openKb(root))
  h('vouch:initKb', ({ root }: { root: string }) => ctx.initKb(root))
  h('vouch:recentRoots', () => ctx.store.get('recentRoots') || [])
  h('vouch:capabilities', () => ctx.state.capabilities)
  h('vouch:status', () => {
    if (!ctx.jsonl || !ctx.jsonl.alive) {
      const e = Object.assign(new Error('no knowledge base is open'), { code: 'no_kb' })
      throw e
    }
    return ctx.jsonl.call('kb.status', {})
  })
  h('vouch:health', () => ctx.supervisor ? ctx.supervisor.lastHealth : null)

  ipcMain.handle('vouch:pickKb', async () => {
    const r = await dialog.showOpenDialog(ctx.getWindow()!, {
      title: 'Choose a vouch knowledge base (a folder containing .vouch/)',
      properties: ['openDirectory', 'createDirectory'],
    })
    return r.canceled ? { ok: true, result: null } : { ok: true, result: r.filePaths[0] }
  })

  // --- prefs -----------------------------------------------------------------
  h('vouch:getPrefs', () => ctx.store.prefs)
  h('vouch:setPref', ({ key, value }: { key: string; value: boolean }) => {
    ctx.store.setPref(key as any, value)
    return ctx.store.prefs
  })

  // --- native pickers --------------------------------------------------------
  ipcMain.handle('vouch:pickFile', async (_e, opts: { title?: string; defaultPath?: string; directory?: boolean; filters?: { name: string; extensions: string[] }[] } = {}) => {
    const r = await dialog.showOpenDialog(ctx.getWindow()!, {
      title: opts.title || 'Choose a file',
      defaultPath: opts.defaultPath || ctx.state.root || undefined,
      properties: [opts.directory ? 'openDirectory' : 'openFile'],
      filters: opts.filters,
    })
    return { ok: true, result: r.canceled ? null : r.filePaths[0] }
  })
  ipcMain.handle('vouch:pickSave', async (_e, opts: { title?: string; defaultPath?: string; filters?: { name: string; extensions: string[] }[] } = {}) => {
    const r = await dialog.showSaveDialog(ctx.getWindow()!, {
      title: opts.title || 'Save as',
      defaultPath: opts.defaultPath || ctx.state.root || undefined,
      filters: opts.filters,
    })
    return { ok: true, result: r.canceled ? null : r.filePath }
  })

  // --- dual-solve (HTTP child) ----------------------------------------------
  h('vouch:ds:pre', () => ctx.dualSolvePreconditions())
  h('vouch:ds:ensure', () => ctx.ensureHttp())
  h('vouch:ds:run', (body: Record<string, unknown>) => ctx.requireHttp().dualSolveRun(body))
  h('vouch:ds:job', ({ jobId }: { jobId: string }) => ctx.requireHttp().dualSolveJob(jobId))
  h('vouch:ds:choose', (body: Record<string, unknown>) => ctx.requireHttp().dualSolveChoose(body))

  // --- diagnostics -----------------------------------------------------------
  h('vouch:procInfo', () => ({
    jsonl: ctx.jsonl ? { alive: ctx.jsonl.alive, pid: ctx.jsonl.pid,
      stderrTail: ctx.jsonl.stderrTail.slice(-40) } : null,
    http: ctx.http ? { up: ctx.http.up, port: ctx.http.port } : null,
    vouch: ctx.launcher ? { cmd: ctx.launcher.cmd, kind: ctx.launcher.kind, version: ctx.launcher.version } : null,
    root: ctx.state.root,
  }))
  ipcMain.handle('vouch:openLogs', async () => {
    if (ctx.logDir) await shell.openPath(ctx.logDir)
    return { ok: true, result: ctx.logDir }
  })
}

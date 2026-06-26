"use strict";
/*
 * ipc.js — the only place renderer calls cross into Node. Every handler is a
 * thin delegate over the app context (ctx) built in index.js. Results are
 * normalized to {ok, result} / {ok:false, error} so the renderer never has to
 * wrap each call in try/catch.
 */
const { ipcMain, dialog, shell } = require("electron");

function ok(result) { return { ok: true, result }; }
function fail(err) {
  return { ok: false, error: { code: err.code || "error", message: err.message || String(err),
    traceback: err.traceback } };
}

function registerIpc(ctx) {
  const h = (channel, fn) => ipcMain.handle(channel, async (_e, arg) => {
    try { return ok(await fn(arg)); } catch (err) { return fail(err); }
  });

  // --- the universal JSONL bridge -------------------------------------------
  h("vouch:call", async ({ method, params }) => {
    if (!ctx.methodNames.has(method)) throw new Error(`unknown method: ${method}`);
    if (!ctx.jsonl || !ctx.jsonl.alive) {
      const e = new Error("no knowledge base is open"); e.code = "no_kb"; throw e;
    }
    return ctx.jsonl.call(method, params || {});
  });

  // --- KB lifecycle ----------------------------------------------------------
  h("vouch:openKb", ({ root }) => ctx.openKb(root));
  h("vouch:initKb", ({ root }) => ctx.initKb(root));
  h("vouch:recentRoots", () => ctx.store.get("recentRoots") || []);
  h("vouch:capabilities", () => ctx.state.capabilities);
  h("vouch:status", () => {
    if (!ctx.jsonl || !ctx.jsonl.alive) { const e = new Error("no knowledge base is open"); e.code = "no_kb"; throw e; }
    return ctx.jsonl.call("kb.status", {});
  });
  h("vouch:health", () => ctx.supervisor ? ctx.supervisor.lastHealth : null);

  ipcMain.handle("vouch:pickKb", async () => {
    const r = await dialog.showOpenDialog(ctx.getWindow(), {
      title: "Choose a vouch knowledge base (a folder containing .vouch/)",
      properties: ["openDirectory", "createDirectory"],
    });
    return r.canceled ? { ok: true, result: null } : { ok: true, result: r.filePaths[0] };
  });

  // --- prefs -----------------------------------------------------------------
  h("vouch:getPrefs", () => ctx.store.prefs);
  h("vouch:setPref", ({ key, value }) => { ctx.store.setPref(key, value); return ctx.store.prefs; });

  // --- native pickers --------------------------------------------------------
  ipcMain.handle("vouch:pickFile", async (_e, opts = {}) => {
    const r = await dialog.showOpenDialog(ctx.getWindow(), {
      title: opts.title || "Choose a file",
      defaultPath: opts.defaultPath || ctx.state.root || undefined,
      properties: [opts.directory ? "openDirectory" : "openFile"],
      filters: opts.filters,
    });
    return { ok: true, result: r.canceled ? null : r.filePaths[0] };
  });
  ipcMain.handle("vouch:pickSave", async (_e, opts = {}) => {
    const r = await dialog.showSaveDialog(ctx.getWindow(), {
      title: opts.title || "Save as",
      defaultPath: opts.defaultPath || ctx.state.root || undefined,
      filters: opts.filters,
    });
    return { ok: true, result: r.canceled ? null : r.filePath };
  });

  // --- dual-solve (HTTP child) ----------------------------------------------
  h("vouch:ds:pre", () => ctx.dualSolvePreconditions());
  h("vouch:ds:ensure", () => ctx.ensureHttp());
  h("vouch:ds:run", (body) => ctx.requireHttp().dualSolveRun(body));
  h("vouch:ds:job", ({ jobId }) => ctx.requireHttp().dualSolveJob(jobId));
  h("vouch:ds:choose", (body) => ctx.requireHttp().dualSolveChoose(body));

  // --- diagnostics -----------------------------------------------------------
  h("vouch:procInfo", () => ({
    jsonl: ctx.jsonl ? { alive: ctx.jsonl.alive, pid: ctx.jsonl.pid,
      stderrTail: ctx.jsonl.stderrTail.slice(-40) } : null,
    http: ctx.http ? { up: ctx.http.up, port: ctx.http.port } : null,
    vouch: ctx.launcher ? { cmd: ctx.launcher.cmd, kind: ctx.launcher.kind, version: ctx.launcher.version } : null,
    root: ctx.state.root,
  }));
  ipcMain.handle("vouch:openLogs", async () => {
    if (ctx.logDir) await shell.openPath(ctx.logDir);
    return { ok: true, result: ctx.logDir };
  });
}

module.exports = { registerIpc };

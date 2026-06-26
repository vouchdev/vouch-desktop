"use strict";
/*
 * preload/index.js — the trust boundary. Runs with contextIsolation + sandbox;
 * exposes exactly one frozen `window.vouch` object. The renderer never touches
 * node, the filesystem, or processes — every capability is an explicit IPC call.
 */
const { contextBridge, ipcRenderer } = require("electron");

const ALLOWED_EVENTS = new Set([
  "vouch:health",   // {jsonl, pending, ...}
  "vouch:proc",     // {which, state, restarts, error?}
  "vouch:progress", // dual-solve frames {job_id, event, message}
  "vouch:ws",       // review refresh signal {view, ...}
  "vouch:kb",       // active KB changed {root, capabilities, status}
  "vouch:tray",     // tray-driven navigation {action, view?}
]);

contextBridge.exposeInMainWorld("vouch", {
  // the universal JSONL bridge — any of the 54 kb.* methods
  call: (method, params) => ipcRenderer.invoke("vouch:call", { method, params }),

  // KB lifecycle / discovery
  openKb: (root) => ipcRenderer.invoke("vouch:openKb", { root }),
  pickKb: () => ipcRenderer.invoke("vouch:pickKb"),
  initKb: (root) => ipcRenderer.invoke("vouch:initKb", { root }),
  recentRoots: () => ipcRenderer.invoke("vouch:recentRoots"),
  capabilities: () => ipcRenderer.invoke("vouch:capabilities"),
  status: () => ipcRenderer.invoke("vouch:status"),
  health: () => ipcRenderer.invoke("vouch:health"),

  // prefs
  getPrefs: () => ipcRenderer.invoke("vouch:getPrefs"),
  setPref: (key, value) => ipcRenderer.invoke("vouch:setPref", { key, value }),

  // native pickers (for path/out_path/bundle_path/queries_path params)
  pickFile: (opts) => ipcRenderer.invoke("vouch:pickFile", opts || {}),
  pickSave: (opts) => ipcRenderer.invoke("vouch:pickSave", opts || {}),

  // dual-solve (HTTP child, lazily spawned)
  ds: {
    preconditions: () => ipcRenderer.invoke("vouch:ds:pre"),
    ensure: () => ipcRenderer.invoke("vouch:ds:ensure"),
    run: (body) => ipcRenderer.invoke("vouch:ds:run", body),
    job: (jobId) => ipcRenderer.invoke("vouch:ds:job", { jobId }),
    choose: (body) => ipcRenderer.invoke("vouch:ds:choose", body),
  },

  // diagnostics
  openLogs: () => ipcRenderer.invoke("vouch:openLogs"),
  procInfo: () => ipcRenderer.invoke("vouch:procInfo"),

  // push channels (main -> renderer); returns an unsubscribe fn
  on: (event, cb) => {
    if (!ALLOWED_EVENTS.has(event)) throw new Error("unknown event: " + event);
    const handler = (_e, payload) => cb(payload);
    ipcRenderer.on(event, handler);
    return () => ipcRenderer.removeListener(event, handler);
  },
});

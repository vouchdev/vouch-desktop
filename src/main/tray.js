"use strict";
/*
 * tray.js — the always-available companion. A Tray icon with the pending-count
 * badge, a KB switcher, dual-solve/review shortcuts and process indicators, plus
 * a Notifier that raises OS notifications for the events that matter while the
 * window is hidden. Notifications are opt-in per category (kb-store prefs).
 */
const { Tray, Menu, Notification, nativeImage, app } = require("electron");
const path = require("node:path");
const fs = require("node:fs");

function trayIcon() {
  // ship a real icon at build/iconTemplate.png; fall back to a 1px transparent
  // image so the tray still installs in dev without art assets.
  const p = path.join(__dirname, "..", "..", "build", "iconTemplate.png");
  if (fs.existsSync(p)) {
    const img = nativeImage.createFromPath(p);
    if (process.platform === "darwin") img.setTemplateImage(true);
    return img;
  }
  return nativeImage.createFromDataURL(
    "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=");
}

function installTray(ctx) {
  let tray;
  try { tray = new Tray(trayIcon()); } catch { return null; }
  const state = { root: null, pending: null };

  function rebuild() {
    const recent = (ctx.store.get("recentRoots") || []).slice(0, 8);
    const menu = Menu.buildFromTemplate([
      { label: state.root ? `KB: ${path.basename(state.root)}` : "No KB open", enabled: false },
      state.pending != null ? { label: `${state.pending} pending review`, enabled: false } : { label: "—", visible: false },
      { type: "separator" },
      {
        label: "Open knowledge base…",
        click: () => { show(); ctx.send("vouch:tray", { action: "pickKb" }); },
      },
      recent.length ? {
        label: "Recent",
        submenu: recent.map((r) => ({
          label: path.basename(r.root),
          click: () => ctx.openKb(r.root).catch(() => {}),
        })),
      } : { label: "Recent", enabled: false },
      { type: "separator" },
      { label: "Show window", click: show },
      { label: "Review queue", click: () => { show(); ctx.send("vouch:tray", { action: "view", view: "review" }); } },
      { label: "Run dual-solve…", click: () => { show(); ctx.send("vouch:tray", { action: "view", view: "dual-solve" }); } },
      { type: "separator" },
      { label: ctx.jsonl && ctx.jsonl.alive ? "vouch: running" : "vouch: stopped", enabled: false },
      { label: "Open logs folder", click: () => { const { shell } = require("electron"); if (ctx.logDir) shell.openPath(ctx.logDir); } },
      { type: "separator" },
      { label: "Quit vouch", click: () => { app.isQuitting = true; app.quit(); } },
    ]);
    tray.setContextMenu(menu);
    tray.setToolTip(state.root ? `vouch — ${path.basename(state.root)}` +
      (state.pending != null ? ` (${state.pending} pending)` : "") : "vouch");
  }

  function show() {
    if (!ctx.win) return;
    if (ctx.win.isMinimized()) ctx.win.restore();
    ctx.win.show(); ctx.win.focus();
  }

  tray.on("click", show);
  rebuild();

  return {
    setRoot(root) { state.root = root; rebuild(); },
    setPending(n) {
      if (n === state.pending) return;
      state.pending = n;
      if (process.platform === "darwin" && app.dock) app.dock.setBadge(n ? String(n) : "");
      rebuild();
    },
    destroy() { try { tray.destroy(); } catch { /* noop */ } },
  };
}

class Notifier {
  constructor(ctx) {
    this.ctx = ctx;
    this._lastPending = null;
  }
  _enabled(key) {
    return Notification.isSupported() && this.ctx.store.prefs[key];
  }
  _notify(title, body, onClick) {
    const n = new Notification({ title, body, silent: false });
    if (onClick) n.on("click", onClick);
    n.show();
  }
  _focus(view) {
    if (this.ctx.win) { this.ctx.win.show(); this.ctx.win.focus(); }
    if (view) this.ctx.send("vouch:tray", { action: "view", view });
  }
  onDualSolve(f) {
    if (f.event === "ready" && this._enabled("notifyDualSolveReady")) {
      this._notify("Dual-solve ready", "Two candidates are ready — pick a winner.", () => this._focus("dual-solve"));
    } else if (f.event === "error" && this._enabled("notifyDualSolveReady")) {
      this._notify("Dual-solve failed", f.message || "the run errored.", () => this._focus("dual-solve"));
    }
  }
  onHealth(hp) {
    const n = hp && hp.pending;
    if (typeof n === "number") {
      const focused = this.ctx.win && this.ctx.win.isFocused();
      if (this._lastPending != null && n > this._lastPending && !focused && this._enabled("notifyNewPending")) {
        const delta = n - this._lastPending;
        this._notify(`${delta} new proposal${delta > 1 ? "s" : ""}`, "Awaiting review in the queue.", () => this._focus("review"));
      }
      this._lastPending = n;
    }
  }
  onProc(p) {
    if (p.state === "failed" && this._enabled("notifyProcessDown")) {
      this._notify("vouch stopped responding", p.error || "the vouch process needs attention.", () => this._focus());
    }
  }
}

module.exports = { installTray, Notifier };

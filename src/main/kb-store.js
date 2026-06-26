"use strict";
/*
 * kb-store.js — tiny JSON-file persistence in the Electron userData dir.
 * Holds the MRU list of KB roots, the resolved/overridden vouch binary path,
 * notification prefs, and window bounds. No secrets here beyond a review token
 * which, when present, is encrypted via Electron safeStorage if available.
 */
const fs = require("node:fs");
const path = require("node:path");

const DEFAULTS = {
  recentRoots: [],      // [{root, lastOpened}]
  vouchPath: null,      // user override for the vouch binary
  prefs: {
    autoOpenLast: true,
    closeToTray: true,
    notifyDualSolveReady: true,
    notifyNewPending: true,
    notifyProcessDown: true,
  },
  window: { width: 1280, height: 860 },
};

class KbStore {
  constructor(userDataDir) {
    this.file = path.join(userDataDir, "state.json");
    this.data = this._load();
  }
  _load() {
    try {
      return { ...DEFAULTS, ...JSON.parse(fs.readFileSync(this.file, "utf8")) };
    } catch {
      return JSON.parse(JSON.stringify(DEFAULTS));
    }
  }
  save() {
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      fs.writeFileSync(this.file, JSON.stringify(this.data, null, 2));
    } catch { /* best-effort */ }
  }
  get(key) {
    return this.data[key];
  }
  set(key, value) {
    this.data[key] = value;
    this.save();
  }
  get prefs() {
    return this.data.prefs;
  }
  setPref(key, value) {
    this.data.prefs[key] = value;
    this.save();
  }
  recordRoot(root) {
    const now = Date.now();
    const list = (this.data.recentRoots || []).filter((r) => r.root !== root);
    list.unshift({ root, lastOpened: now });
    this.data.recentRoots = list.slice(0, 12);
    this.save();
  }
  get lastRoot() {
    const list = this.data.recentRoots || [];
    return list.length ? list[0].root : null;
  }
}

module.exports = { KbStore };

"use strict";
/*
 * supervisor.js — keeps the JSONL child healthy. Polls kb.status on an interval
 * (cheap, read-only), restarts the child on unexpected exit with exponential
 * backoff, and emits health/proc events the tray + status bar consume.
 */
const { EventEmitter } = require("node:events");

const POLL_MS = 8000;
const BACKOFF = [250, 500, 1000, 2000, 4000];
const MAX_RESTARTS_WINDOW = 5;
const WINDOW_MS = 60_000;

class Supervisor extends EventEmitter {
  constructor(client) {
    super();
    this.client = client;
    this.restarts = [];
    this.timer = null;
    this.lastHealth = null;
    this.lastPending = null;
    this._wireClient();
  }

  _wireClient() {
    this.client.on("exit", ({ stopping }) => {
      this.emit("proc", { which: "jsonl", state: "down", restarts: this.restarts.length });
      if (stopping) return; // intentional shutdown
      this._maybeRestart();
    });
    this.client.on("start", () => {
      this.emit("proc", { which: "jsonl", state: "up", restarts: this.restarts.length });
    });
  }

  start() {
    this.stop();
    this.timer = setInterval(() => this._poll(), POLL_MS);
    this._poll();
  }
  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  async _poll() {
    if (!this.client.alive) return;
    try {
      const status = await this.client.call("kb.status", {});
      const pending = pendingCount(status);
      this.lastHealth = { up: true, status };
      this.lastPending = pending;
      this.emit("health", { jsonl: true, pending, status });
    } catch (err) {
      this.lastHealth = { up: false, error: err.message };
      this.emit("health", { jsonl: this.client.alive, error: err.message, code: err.code });
    }
  }

  _maybeRestart() {
    const now = Date.now();
    this.restarts = this.restarts.filter((t) => now - t < WINDOW_MS);
    if (this.restarts.length >= MAX_RESTARTS_WINDOW) {
      this.emit("proc", { which: "jsonl", state: "failed", restarts: this.restarts.length,
        error: "too many restarts; manual retry needed" });
      return;
    }
    const delay = BACKOFF[Math.min(this.restarts.length, BACKOFF.length - 1)];
    this.restarts.push(now);
    this.emit("proc", { which: "jsonl", state: "restarting", restarts: this.restarts.length, delay });
    setTimeout(() => {
      try {
        this.client.start();
      } catch (e) {
        this.emit("proc", { which: "jsonl", state: "failed", error: e.message });
      }
    }, delay);
  }
}

function pendingCount(status) {
  if (!status || typeof status !== "object") return null;
  // tolerate a few shapes vouch may return
  if (typeof status.pending === "number") return status.pending;
  const counts = status.counts || status.artifacts || {};
  if (typeof counts.proposals === "number") return counts.proposals;
  if (typeof counts.pending === "number") return counts.pending;
  return null;
}

module.exports = { Supervisor };

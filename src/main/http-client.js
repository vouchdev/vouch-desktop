"use strict";
/*
 * http-client.js — lazily spawns `vouch review-ui` and drives the ONE thing
 * JSONL can't do: the dual-solve runner (long-running, two engines, streamed
 * progress). The review queue itself runs entirely over JSONL, so this child is
 * only started when the user opens the Dual-Solve view.
 *
 * Launch (verified): vouch review-ui --bind 127.0.0.1:PORT --no-open-browser
 *                    --kb <root> --allow-dual-solve --dual-solve-sandbox
 *                    (tokenless on loopback)
 * Endpoints:  GET /healthz · POST /dual-solve/run · GET /dual-solve/job/{id}
 *             POST /dual-solve/choose · WS /ws (type:"dual_solve" frames)
 */
const { spawn } = require("node:child_process");
const net = require("node:net");
const { EventEmitter } = require("node:events");

function freePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const port = srv.address().port;
      srv.close(() => resolve(port));
    });
  });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

class HttpClient extends EventEmitter {
  constructor(launcher, opts) {
    super();
    this.launcher = launcher;
    this.root = opts.root;
    this.env = opts.env || {};
    this.sandboxDualSolve = opts.sandboxDualSolve !== false;
    this.sandboxImage = opts.sandboxImage || null;
    this.child = null;
    this.port = null;
    this.base = null;
    this.ws = null;
    this._stderr = [];
    this._wantWs = false;
  }

  get up() {
    return !!this.child && !!this.base;
  }

  /** Idempotent: spawn review-ui (if needed) and wait until /healthz answers. */
  async ensure({ allowDualSolve = true } = {}) {
    if (this.up) return { up: true, port: this.port, allowDualSolve: true };
    this.port = await freePort();
    this.base = `http://127.0.0.1:${this.port}`;
    const args = [
      ...this.launcher.baseArgs, "review-ui",
      "--bind", `127.0.0.1:${this.port}`,
      "--no-open-browser",
      "--kb", this.root,
    ];
    if (allowDualSolve) {
      args.push("--allow-dual-solve");
      if (this.sandboxDualSolve) {
        args.push("--dual-solve-sandbox");
        if (this.sandboxImage) args.push("--dual-solve-sandbox-image", this.sandboxImage);
      }
    }
    const child = spawn(this.launcher.cmd, args, {
      cwd: this.root,
      env: { ...process.env, VOUCH_KB_PATH: this.root.replace(/\/?$/, "") + "/.vouch",
        VOUCH_AGENT: this.env.VOUCH_AGENT || "vouch-desktop", ...this.env },
      stdio: ["ignore", "pipe", "pipe"],
    });
    this.child = child;
    child.stdout.on("data", (d) => this.emit("stdout", d.toString()));
    child.stderr.on("data", (d) => {
      const s = d.toString();
      this._stderr.push(s);
      if (this._stderr.length > 200) this._stderr = this._stderr.slice(-200);
      this.emit("stderr", s);
    });
    child.on("exit", (code, signal) => {
      this.child = null;
      this.base = null;
      this._closeWs();
      this.emit("exit", { code, signal });
    });

    // wait for liveness (review-ui needs the [web] extra; if missing, it exits)
    const deadline = Date.now() + 15_000;
    while (Date.now() < deadline) {
      if (!this.child) {
        throw new Error("review-ui exited before becoming ready (is the vouch [web] extra installed?): " +
          this._stderr.join("").slice(-400));
      }
      try {
        const r = await fetch(`${this.base}/healthz`);
        if (r.ok) {
          this._connectWs();
          this.emit("up", { port: this.port });
          return { up: true, port: this.port, allowDualSolve };
        }
      } catch { /* not listening yet */ }
      await sleep(300);
    }
    throw new Error("review-ui did not become healthy within 15s");
  }

  _connectWs() {
    this._wantWs = true;
    try {
      this.ws = new WebSocket(`ws://127.0.0.1:${this.port}/ws`);
      this.ws.addEventListener("message", (ev) => {
        let f;
        try { f = JSON.parse(ev.data); } catch { return; }
        if (f.type === "dual_solve") this.emit("dual_solve", f);
        else if (f.type === "refresh") this.emit("refresh", f);
      });
      this.ws.addEventListener("close", () => {
        if (this._wantWs && this.up) setTimeout(() => this._connectWs(), 1000);
      });
      this.ws.addEventListener("error", () => { /* close handler reconnects */ });
    } catch (e) {
      this.emit("stderr", "ws connect failed: " + e.message);
    }
  }
  _closeWs() {
    this._wantWs = false;
    if (this.ws) try { this.ws.close(); } catch { /* noop */ }
    this.ws = null;
  }

  async _json(method, path, body) {
    const r = await fetch(this.base + path, {
      method,
      headers: body ? { "Content-Type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
    const text = await r.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch { data = { raw: text }; }
    if (!r.ok) {
      const e = new Error((data && (data.detail || data.message)) || `HTTP ${r.status}`);
      e.code = r.status;
      e.data = data;
      throw e;
    }
    return data;
  }

  dualSolveRun(body) { return this._json("POST", "/dual-solve/run", body); }
  dualSolveJob(jobId) { return this._json("GET", `/dual-solve/job/${encodeURIComponent(jobId)}`); }
  dualSolveChoose(body) { return this._json("POST", "/dual-solve/choose", body); }

  async stop() {
    this._closeWs();
    if (!this.child) return;
    const child = this.child;
    return new Promise((resolve) => {
      child.once("exit", () => resolve());
      try { child.kill("SIGINT"); } catch { /* noop */ }
      setTimeout(() => { try { child.kill("SIGKILL"); } catch { /* noop */ } }, 4000);
    });
  }
}

module.exports = { HttpClient };

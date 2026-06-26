"use strict";
/*
 * vouch-locator.js — resolve a runnable `vouch`, validate it, and run the one
 * sanctioned CLI subprocess (`vouch init`). Resolution order (first hit wins):
 *   1. user-configured absolute path (settings / first-run wizard)
 *   2. bundled frozen vouch under resources/vouch/ (default shipped flavor)
 *   3. `vouch` on PATH
 *   4. `python3 -m vouch`
 * Every candidate is validated by spawning `<vouch> --version`.
 *
 * A launcher is {cmd, baseArgs}: the command plus the args that must precede the
 * subcommand (empty for a real binary, ["-m","vouch"] for the module form).
 */
const { spawn, spawnSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");

function probe(cmd, baseArgs) {
  try {
    const r = spawnSync(cmd, [...baseArgs, "--version"], {
      encoding: "utf8",
      timeout: 8000,
    });
    if (r.status === 0 && /vouch/i.test((r.stdout || "") + (r.stderr || ""))) {
      return ((r.stdout || r.stderr) + "").trim();
    }
  } catch { /* not runnable */ }
  return null;
}

/**
 * @param {{configuredPath?:string, bundledDir?:string}} opts
 * @returns {{cmd, baseArgs, kind, version}|null}
 */
function resolveVouch(opts = {}) {
  const candidates = [];
  if (opts.configuredPath) candidates.push({ cmd: opts.configuredPath, baseArgs: [], kind: "configured" });
  if (opts.bundledDir) {
    const exe = process.platform === "win32" ? "vouch.exe" : "vouch";
    const p = path.join(opts.bundledDir, exe);
    if (fs.existsSync(p)) candidates.push({ cmd: p, baseArgs: [], kind: "bundled" });
  }
  candidates.push({ cmd: process.platform === "win32" ? "vouch.exe" : "vouch", baseArgs: [], kind: "path" });
  for (const py of ["python3", "python"]) {
    candidates.push({ cmd: py, baseArgs: ["-m", "vouch"], kind: "module" });
  }
  for (const c of candidates) {
    const version = probe(c.cmd, c.baseArgs);
    if (version) return { ...c, version };
  }
  return null;
}

/** Is `dir` (or an ancestor) a git work tree? Gates the dual-solve view. */
function isGitRepo(dir) {
  try {
    const r = spawnSync("git", ["-C", dir, "rev-parse", "--is-inside-work-tree"], {
      encoding: "utf8",
      timeout: 5000,
    });
    return r.status === 0 && /true/.test(r.stdout || "");
  } catch {
    return false;
  }
}

/** Are git/gh/claude/codex all on PATH? (dual-solve precondition.) */
function dualSolveTools() {
  const need = ["git", "gh", "claude", "codex"];
  const missing = [];
  for (const t of need) {
    const r = spawnSync(process.platform === "win32" ? "where" : "which", [t], { encoding: "utf8" });
    if (r.status !== 0) missing.push(t);
  }
  return { ok: missing.length === 0, missing };
}

/** Does `<root>/.vouch` exist? */
function hasKb(root) {
  try {
    return fs.statSync(path.join(root, ".vouch")).isDirectory();
  } catch {
    return false;
  }
}

/** One-shot `vouch init <root>` — the only CLI subprocess we use. */
function initKb(launcher, root) {
  return new Promise((resolve) => {
    const child = spawn(launcher.cmd, [...launcher.baseArgs, "init", "--path", root], {
      cwd: root,
      env: process.env,
    });
    let err = "";
    child.stderr.on("data", (d) => (err += d));
    child.on("error", (e) => resolve({ ok: false, error: e.message }));
    child.on("exit", (code) => resolve({ ok: code === 0, code, error: code === 0 ? null : err.trim() }));
  });
}

function defaultAgent() {
  return `vouch-desktop:${os.userInfo().username || "user"}`;
}

module.exports = { resolveVouch, isGitRepo, dualSolveTools, hasKb, initKb, defaultAgent };

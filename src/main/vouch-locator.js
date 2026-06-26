"use strict";
/*
 * vouch-locator.js — resolve a runnable `vouch`, validate it, and run the one
 * sanctioned CLI subprocess (`vouch init`). Resolution order (first hit wins):
 *   1. user-configured absolute path (settings / first-run wizard)
 *   2. env override VOUCH_DESKTOP_VOUCH_PATH
 *   3. bundled frozen vouch under resources/vouch/ (default shipped flavor)
 *   4. sibling dev checkout ../vouch/.venv/bin/vouch
 *   5. `vouch` on PATH
 *   6. `python3 -m vouch`
 * Every candidate is validated by spawning `<vouch> --version`.
 *
 * A launcher is {cmd, baseArgs}: the command plus the args that must precede the
 * subcommand (empty for a real binary, ["-m","vouch"] for the module form).
 */
const { spawn, spawnSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");

const DEFAULT_SANDBOX_IMAGE = "vouch/coder:latest";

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

function supportsDualSolveSandbox(launcher) {
  if (!launcher) return false;
  try {
    const r = spawnSync(launcher.cmd, [...launcher.baseArgs, "review-ui", "--help"], {
      encoding: "utf8",
      timeout: 8000,
    });
    return r.status === 0 && /--dual-solve-sandbox/.test((r.stdout || "") + (r.stderr || ""));
  } catch {
    return false;
  }
}

/**
 * @param {{configuredPath?:string, bundledDir?:string, devVouchPath?:string}} opts
 * @returns {{cmd, baseArgs, kind, version}|null}
 */
function resolveVouch(opts = {}) {
  const candidates = [];
  if (opts.configuredPath) candidates.push({ cmd: opts.configuredPath, baseArgs: [], kind: "configured" });
  if (process.env.VOUCH_DESKTOP_VOUCH_PATH) {
    candidates.push({ cmd: process.env.VOUCH_DESKTOP_VOUCH_PATH, baseArgs: [], kind: "env" });
  }
  if (opts.bundledDir) {
    const exe = process.platform === "win32" ? "vouch.exe" : "vouch";
    const p = path.join(opts.bundledDir, exe);
    if (fs.existsSync(p)) candidates.push({ cmd: p, baseArgs: [], kind: "bundled" });
  }
  const devVouchPath = opts.devVouchPath || path.resolve(__dirname, "..", "..", "..", "vouch", ".venv", "bin", "vouch");
  if (process.platform !== "win32" && fs.existsSync(devVouchPath)) {
    candidates.push({ cmd: devVouchPath, baseArgs: [], kind: "sibling-dev" });
  }
  candidates.push({ cmd: process.platform === "win32" ? "vouch.exe" : "vouch", baseArgs: [], kind: "path" });
  for (const py of ["python3", "python"]) {
    candidates.push({ cmd: py, baseArgs: ["-m", "vouch"], kind: "module" });
  }
  for (const c of candidates) {
    const version = probe(c.cmd, c.baseArgs);
    if (version) return {
      ...c,
      version,
      supportsDualSolveSandbox: supportsDualSolveSandbox(c),
    };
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

function normalizeKbRoot(root) {
  if (!root) return root;
  const resolved = path.resolve(root);
  return path.basename(resolved) === ".vouch" ? path.dirname(resolved) : resolved;
}

/** Are required dual-solve tools available? Sandbox mode uses Docker for agents. */
function dualSolveTools(opts = {}) {
  const sandbox = opts.sandbox !== false;
  const image = opts.image || DEFAULT_SANDBOX_IMAGE;
  const need = sandbox ? ["git", "gh", "docker"] : ["git", "gh", "claude", "codex"];
  const missing = [];
  for (const t of need) {
    const r = spawnSync(process.platform === "win32" ? "where" : "which", [t], { encoding: "utf8" });
    if (r.status !== 0) missing.push(t);
  }
  if (sandbox && !missing.includes("docker")) {
    const r = spawnSync("docker", ["image", "inspect", image], {
      encoding: "utf8",
      timeout: 8000,
    });
    if (r.status !== 0) missing.push(`docker image ${image}`);
  }
  return { ok: missing.length === 0, missing, sandbox, image };
}

/** Does `<root>/.vouch` exist? */
function hasKb(root) {
  root = normalizeKbRoot(root);
  try {
    return fs.statSync(path.join(root, ".vouch")).isDirectory();
  } catch {
    return false;
  }
}

/** One-shot `vouch init <root>` — the only CLI subprocess we use. */
function initKb(launcher, root) {
  root = normalizeKbRoot(root);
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

module.exports = {
  DEFAULT_SANDBOX_IMAGE,
  resolveVouch,
  supportsDualSolveSandbox,
  normalizeKbRoot,
  isGitRepo,
  dualSolveTools,
  hasKb,
  initKb,
  defaultAgent,
};

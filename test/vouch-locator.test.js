"use strict";

const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const locator = require("../src/main/vouch-locator");

function writeFakeVouch(dir, helpText) {
  const script = path.join(dir, "fake-vouch.js");
  fs.writeFileSync(script, `#!/usr/bin/env node
const help = ${JSON.stringify(helpText)};
const args = process.argv.slice(2);
if (args.length === 1 && args[0] === "--version") {
  console.log("vouch, version test");
  process.exit(0);
}
if (args[0] === "review-ui" && args[1] === "--help") {
  console.log(help);
  process.exit(0);
}
process.exit(2);
`);
  fs.chmodSync(script, 0o755);
  return script;
}

test("resolveVouch records whether the binary supports sandboxed dual-solve", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vouch-desktop-locator-"));
  try {
    const script = writeFakeVouch(dir, "--allow-dual-solve\\n--dual-solve-sandbox");
    const resolved = locator.resolveVouch({ configuredPath: script });
    assert(resolved);
    assert.equal(resolved.supportsDualSolveSandbox, true);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("resolveVouch prefers a sibling dev vouch before PATH", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vouch-desktop-locator-"));
  try {
    const script = writeFakeVouch(dir, "--allow-dual-solve\\n--dual-solve-sandbox");
    const resolved = locator.resolveVouch({ devVouchPath: script });
    assert(resolved);
    assert.equal(resolved.kind, "sibling-dev");
    assert.equal(resolved.cmd, script);
    assert.equal(resolved.supportsDualSolveSandbox, true);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("supportsDualSolveSandbox detects the review-ui flag", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vouch-desktop-locator-"));
  try {
    const yes = writeFakeVouch(dir, "--allow-dual-solve\\n--dual-solve-sandbox");
    assert.equal(locator.supportsDualSolveSandbox({ cmd: process.execPath, baseArgs: [yes] }), true);

    const no = writeFakeVouch(dir, "--allow-dual-solve");
    assert.equal(locator.supportsDualSolveSandbox({ cmd: process.execPath, baseArgs: [no] }), false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("normalizeKbRoot maps a selected .vouch directory to its project root", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "vouch-desktop-root-"));
  try {
    const kb = path.join(root, ".vouch");
    fs.mkdirSync(kb);
    assert.equal(locator.normalizeKbRoot(kb), root);
    assert.equal(locator.normalizeKbRoot(root), root);
    assert.equal(locator.hasKb(kb), true);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

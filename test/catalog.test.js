"use strict";
// catalog.test.js — guards the generated method catalog so coverage can't
// silently regress. Run: npm test (node --test).
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

const methods = JSON.parse(fs.readFileSync(
  path.join(__dirname, "..", "src", "renderer", "data", "methods.json"), "utf8"));

const VIEWS = new Set(["dashboard", "search", "browse", "propose", "review",
  "sessions", "graph", "maintenance", "export-import", "audit"]);

test("catalog has all 54 kb.* methods, uniquely named", () => {
  assert.equal(methods.length, 54);
  const names = methods.map((m) => m.name);
  assert.equal(new Set(names).size, 54);
  assert(names.every((n) => n.startsWith("kb.")));
});

test("every method is assigned a known view", () => {
  for (const m of methods) assert(VIEWS.has(m.view), `${m.name} -> bad view ${m.view}`);
});

test("every select/combobox param has a populated enum list", () => {
  for (const m of methods) {
    for (const p of m.params || []) {
      if (p.control === "select" || p.control === "combobox") {
        assert(Array.isArray(p.enum) && p.enum.length > 0, `${m.name}.${p.name} missing enum`);
      }
    }
  }
});

test("kb.trace uses the JSONL wire keys from/to (not from_id/to_id)", () => {
  const trace = methods.find((m) => m.name === "kb.trace");
  assert(trace, "kb.trace present");
  const keys = trace.params.map((p) => p.name);
  assert(keys.includes("from") && keys.includes("to"), `keys=${keys}`);
  assert(!keys.includes("from_id") && !keys.includes("to_id"));
});

test("reference params carry a refKind; file params carry a file mode", () => {
  const byName = (n) => methods.find((m) => m.name === n);
  const ev = byName("kb.propose_claim").params.find((p) => p.name === "evidence");
  assert.equal(ev.refKind, "source");
  assert.equal(ev.refMulti, true);
  const out = byName("kb.export").params.find((p) => p.name === "out_path");
  assert.equal(out.file, "save");
  const bp = byName("kb.import_apply").params.find((p) => p.name === "bundle_path");
  assert.equal(bp.file, "open");
});

test("every gated method also writes (mutates)", () => {
  for (const m of methods) if (m.gated) assert(m.mutates, `${m.name} gated but not mutates`);
});

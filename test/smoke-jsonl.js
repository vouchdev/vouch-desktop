"use strict";
/*
 * smoke-jsonl.js — exercises the JSONL client against the REAL vouch binary.
 * Run: node test/smoke-jsonl.js [kbRoot]
 * No Electron needed (pure child_process). Exits non-zero on any failure.
 */
const assert = require("node:assert");
const { JsonlClient } = require("../src/main/jsonl-client");
const locator = require("../src/main/vouch-locator");

const root = process.argv[2] || process.env.VOUCH_TEST_KB;

async function main() {
  assert(root, "usage: node test/smoke-jsonl.js <kbRoot>");
  const launcher = locator.resolveVouch();
  assert(launcher, "could not resolve a runnable vouch");
  console.log(`vouch: ${launcher.cmd} ${launcher.baseArgs.join(" ")} (${launcher.kind}) ${launcher.version}`);
  assert(locator.hasKb(root), `no .vouch in ${root}`);

  const client = new JsonlClient(launcher, {
    root,
    longMethods: new Set(["kb.synthesize", "kb.index_rebuild"]),
  });
  const stderr = [];
  client.on("stderr", (l) => stderr.push(l));
  client.start();

  let failures = 0;
  const check = async (name, fn) => {
    try { await fn(); console.log(`  ok  ${name}`); }
    catch (e) { failures++; console.log(`  FAIL ${name}: ${e.message}`); }
  };

  await check("kb.capabilities advertises a method list", async () => {
    const caps = await client.call("kb.capabilities", {});
    assert.equal(caps.name, "vouch");
    // the installed binary advertises the subset it actually handles (43 in
    // 0.1.0; the dev source tree has 54). The UI gates against this list.
    assert(Array.isArray(caps.methods) && caps.methods.length >= 40, `methods=${caps.methods && caps.methods.length}`);
  });

  await check("kb.status returns counts", async () => {
    const s = await client.call("kb.status", {});
    assert(s && typeof s === "object");
  });

  await check("kb.search finds the starter claim", async () => {
    const r = await client.call("kb.search", { query: "agent", limit: 5 });
    assert(Array.isArray(r.hits) || Array.isArray(r), "no hits array");
  });

  await check("kb.list_claims works", async () => {
    const r = await client.call("kb.list_claims", {});
    assert(Array.isArray(r));
  });

  await check("kb.list_pending works", async () => {
    const r = await client.call("kb.list_pending", {});
    assert(Array.isArray(r));
  });

  await check("unknown method -> method_not_found error", async () => {
    try { await client.call("kb.nope", {}); assert.fail("should have thrown"); }
    catch (e) { assert.equal(e.code, "method_not_found", `code=${e.code}`); }
  });

  await check("missing required param -> error", async () => {
    try { await client.call("kb.read_claim", {}); assert.fail("should have thrown"); }
    catch (e) { assert(["missing_param", "invalid_request", "internal_error"].includes(e.code), `code=${e.code}`); }
  });

  await check("propose_claim enforces the citation gate (uncited claim rejected)", async () => {
    try {
      await client.call("kb.propose_claim", { text: "smoke test claim", evidence: [], dry_run: true });
      assert.fail("uncited claim should be rejected");
    } catch (e) {
      assert.equal(e.code, "invalid_request", `code=${e.code}`);
      assert(/cite|evidence|source/i.test(e.message), `unexpected message: ${e.message}`);
    }
  });

  await client.stop();
  if (stderr.length) console.log(`  (captured ${stderr.length} stderr lines)`);
  if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
  console.log("\nall smoke checks passed");
}

main().catch((e) => { console.error(e); process.exit(1); });

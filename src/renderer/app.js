// app.js — renderer controller. Builds the shell, gates methods against the
// connected vouch's capabilities, and routes between views. All vouch I/O goes
// through ./lib/client.js (the preload bridge); no node/fs here.
import METHODS from "./data/methods.js";
import * as api from "./lib/client.js";
import { el, mount, clear, $, timeAgo } from "./lib/dom.js";
import { buildForm } from "./lib/form-gen.js";
import { renderResult, card, proposalCard } from "./lib/result-render.js";
import { mountDualSolve } from "./views/dualsolve.js";

const VIEWS = [
  { id: "dashboard", label: "Dashboard", icon: "◈" },
  { id: "search", label: "Search & Ask", icon: "⌕" },
  { id: "browse", label: "Browse", icon: "▤" },
  { id: "propose", label: "Propose", icon: "✚" },
  { id: "review", label: "Review & Lifecycle", icon: "⚖" },
  { id: "sessions", label: "Sessions", icon: "◷" },
  { id: "graph", label: "Graph", icon: "⌗" },
  { id: "maintenance", label: "Maintenance", icon: "✦" },
  { id: "export-import", label: "Export / Import", icon: "⇄" },
  { id: "audit", label: "Audit", icon: "❰❱" },
  { id: "dual-solve", label: "Dual-Solve", icon: "⚔" },
];

const state = {
  root: null,
  caps: null,        // capabilities object
  capMethods: null,  // Set of advertised method names
  gitRepo: false,
  view: "dashboard",
};

const methodsForView = (id) => METHODS.filter((m) => m.view === id);
const isAvailable = (name) => !state.capMethods || state.capMethods.has(name);

// search helper for the ref typeahead
async function search(query, kind) {
  try {
    const r = await api.call("kb.search", { query, limit: 12 });
    const hits = (r && r.hits) || [];
    const readable = new Set(["claim", "page", "entity", "relation", "source"]);
    return kind && readable.has(kind) ? hits.filter((h) => h.kind === kind) : hits;
  } catch { return []; }
}
const formCtx = { search, pickFile: api.pickFile, pickSave: api.pickSave };

// ---------------------------------------------------------------------------
// shell
// ---------------------------------------------------------------------------
const root = document.getElementById("app");

function shell() {
  mount(root,
    el("aside", { class: "rail" },
      el("div", { class: "brand" }, el("span", { class: "brand-v" }, "V"), el("span", { class: "brand-dot" }, "·"), "ouch"),
      el("nav", { class: "nav", id: "nav" }),
      el("div", { class: "rail-foot" },
        el("button", { class: "btn ghost sm", onClick: openKbPicker }, "Switch KB…"))),
    el("main", { class: "main" },
      el("header", { class: "topbar", id: "topbar" }),
      el("section", { class: "view", id: "view" }),
      el("footer", { class: "statusbar", id: "statusbar" })),
    el("div", { class: "drawer-scrim", id: "scrim", onClick: closeDrawer }),
    el("aside", { class: "drawer", id: "drawer" }));
  renderNav();
  renderTopbar();
  renderStatus({});
}

function renderNav() {
  const nav = $("#nav");
  mount(nav, ...VIEWS.map((v) => {
    const ms = methodsForView(v.id);
    const avail = v.id === "dual-solve" ? true : ms.some((m) => isAvailable(m.name));
    return el("button", {
      class: `nav-item ${state.view === v.id ? "active" : ""} ${avail ? "" : "dim"}`,
      onClick: () => navigate(v.id),
    }, el("span", { class: "nav-icon" }, v.icon), el("span", {}, v.label));
  }));
}

function renderTopbar() {
  const tb = $("#topbar");
  mount(tb,
    el("div", { class: "kb-id" },
      state.root
        ? el("span", {}, el("span", { class: "kb-dot live" }), el("strong", {}, basename(state.root)),
          el("span", { class: "muted small path" }, state.root))
        : el("span", { class: "muted" }, "no knowledge base open")),
    el("div", { class: "topbar-actions" },
      state.caps ? el("span", { class: "cap-pill", title: (state.caps.methods || []).join(", ") },
        `${(state.caps.methods || []).length} methods`) : null,
      state.caps && state.caps.review_gated ? el("span", { class: "cap-pill gate" }, "review-gated") : null));
}

function renderStatus(h) {
  const sb = $("#statusbar");
  const jsonl = h.jsonl !== false;
  mount(sb,
    el("span", { class: `proc ${jsonl ? "up" : "down"}` }, el("span", { class: "proc-dot" }), `vouch ${jsonl ? "running" : "down"}`),
    typeof h.pending === "number" ? el("span", { class: "pending-badge" }, `${h.pending} pending`) : null,
    h.error ? el("span", { class: "status-err" }, h.error) : null,
    el("span", { class: "spacer" }),
    el("button", { class: "link sm", onClick: () => api.procInfo().then(showProcInfo) }, "diagnostics"));
}

// ---------------------------------------------------------------------------
// routing + views
// ---------------------------------------------------------------------------
function navigate(view) {
  state.view = view;
  renderNav();
  renderView();
}

function renderView() {
  const host = $("#view");
  if (!state.root) return mount(host, emptyState());
  const v = VIEWS.find((x) => x.id === state.view);
  mount(host, el("div", { class: "view-head" }, el("h1", {}, v.label),
    el("p", { class: "muted" }, viewBlurb(v.id))));
  const body = el("div", { class: "view-body" });
  host.appendChild(body);

  if (state.view === "dashboard") return renderDashboard(body);
  if (state.view === "review") return renderReview(body);
  if (state.view === "dual-solve") return mountDualSolve(body, { api, state, el, mount, clear });

  // generic: a MethodCard per method in this view
  const ms = methodsForView(state.view);
  if (!ms.length) return mount(body, el("p", { class: "muted" }, "nothing here"));
  mount(body, ...ms.map(methodCard));
}

function viewBlurb(id) {
  return ({
    dashboard: "health, counts, and review throughput for this knowledge base.",
    search: "retrieve context and synthesize cited answers from approved claims.",
    browse: "list and open claims, pages, entities, relations, and sources.",
    propose: "everything you create here enters the review queue — nothing is durable until approved.",
    review: "approve, reject, and run lifecycle operations. this is the gate.",
    sessions: "start a working session, volunteer context, and crystallize learnings.",
    graph: "neighbors, provenance (why / trace / impact), and graph export.",
    maintenance: "index, lint, doctor, embeddings, and integrity checks.",
    "export-import": "move a knowledge base between repos as a verifiable bundle.",
    audit: "the authoritative review-decision timeline.",
    "dual-solve": "run claude + codex on one issue, compare diffs, pick a winner — proposed to the kb.",
  })[id] || "";
}

// ---- generic method card ----
function methodCard(m) {
  const avail = isAvailable(m.name);
  const resultArea = el("div", { class: "result-area" });
  const form = buildForm(m, formCtx);
  const runBtn = el("button", { class: "btn", disabled: !avail }, "Run");

  async function run() {
    let params;
    try { params = form.collect(); }
    catch (e) { return mount(resultArea, errorBox(e)); }
    runBtn.disabled = true;
    const old = runBtn.textContent; runBtn.textContent = "running…";
    mount(resultArea, el("div", { class: "spinner-row" }, el("span", { class: "spinner" }), "calling ", el("code", {}, m.name)));
    try {
      const res = await api.call(m.name, params);
      mount(resultArea, renderResult(res, { onOpen }));
      if (m.mutates) refreshPendingBadge();
    } catch (e) { mount(resultArea, errorBox(e)); }
    finally { runBtn.disabled = false; runBtn.textContent = old; }
  }
  runBtn.addEventListener("click", run);

  return el("div", { class: `method-card ${avail ? "" : "unavail"}` },
    el("div", { class: "mc-head" },
      el("code", { class: "mc-name" }, m.name),
      m.gated ? el("span", { class: "tag gate" }, "review-gated") : null,
      m.mutates ? el("span", { class: "tag mut" }, "writes") : null,
      m.longRunning ? el("span", { class: "tag" }, "may be slow") : null,
      el("span", { class: "spacer" }),
      avail ? null : el("span", { class: "tag warn", title: "not advertised by the connected vouch version" }, "unavailable")),
    el("p", { class: "mc-summary" }, m.summary || ""),
    form.element,
    el("div", { class: "mc-actions" }, runBtn,
      m.returns ? el("span", { class: "muted small returns" }, "→ " + m.returns) : null),
    resultArea);
}

// ---- dashboard ----
async function renderDashboard(body) {
  mount(body, el("div", { class: "dash-loading muted" }, "loading…"));
  const grid = el("div", { class: "dash-grid" });
  mount(body, grid);
  // capabilities summary
  const caps = state.caps || {};
  grid.appendChild(dashCard("capabilities", [
    kv("version", caps.version), kv("spec", caps.spec), kv("methods", (caps.methods || []).length),
    kv("retrieval", (caps.retrieval || []).join(", ")), kv("review gated", String(!!caps.review_gated)),
  ]));
  // status
  try {
    const s = await api.call("kb.status", {});
    const counts = s.counts || s.artifacts || s;
    grid.appendChild(dashCard("status", Object.entries(counts)
      .filter(([, v]) => typeof v === "number").map(([k, v]) => kv(k, v))));
  } catch (e) { grid.appendChild(dashCard("status", [el("div", { class: "muted" }, e.message)])); }
  // stats (if available)
  if (isAvailable("kb.stats")) {
    try {
      const st = await api.call("kb.stats", { days: 30 });
      grid.appendChild(dashCard("stats (30d)", flatKvs(st)));
    } catch { /* older vouch: stats may be absent */ }
  }
  // quick actions
  grid.appendChild(el("div", { class: "dash-card actions" },
    el("h3", {}, "quick actions"),
    el("button", { class: "btn ghost sm", onClick: () => navigate("search") }, "Search & Ask"),
    el("button", { class: "btn ghost sm", onClick: () => navigate("review") }, "Review queue"),
    el("button", { class: "btn ghost sm", onClick: () => navigate("propose") }, "Propose"),
    el("button", { class: "btn ghost sm", onClick: () => navigate("dual-solve") }, "Dual-Solve")));
}
function dashCard(title, rows) { return el("div", { class: "dash-card" }, el("h3", {}, title), ...rows); }
function kv(k, v) { return el("div", { class: "kv" }, el("span", { class: "k" }, k), el("span", { class: "v" }, String(v ?? "—"))); }
function flatKvs(o, prefix = "") {
  const rows = [];
  for (const [k, v] of Object.entries(o || {})) {
    if (v && typeof v === "object" && !Array.isArray(v)) rows.push(...flatKvs(v, prefix + k + "."));
    else rows.push(kv(prefix + k, Array.isArray(v) ? v.length : v));
  }
  return rows.slice(0, 14);
}

// ---- review queue (bespoke) ----
async function renderReview(body) {
  const queue = el("div", { class: "queue" });
  const reload = el("button", { class: "btn ghost sm", onClick: () => loadQueue() }, "Refresh");
  mount(body,
    el("div", { class: "review-queue" },
      el("div", { class: "section-head" }, el("h2", {}, "Pending queue"), reload),
      queue),
    el("div", { class: "lifecycle" },
      el("div", { class: "section-head" }, el("h2", {}, "Lifecycle operations")),
      ...methodsForView("review").filter((m) => m.name !== "kb.list_pending").map(methodCard)));

  async function loadQueue() {
    mount(queue, el("div", { class: "muted" }, "loading…"));
    try {
      const items = await api.call("kb.list_pending", {});
      if (!items.length) return mount(queue, el("p", { class: "muted" }, "nothing pending — the queue is clear."));
      mount(queue, ...items.map((p) => proposalCard(p, { onOpen, actions: proposalActions })));
    } catch (e) { mount(queue, errorBox(e)); }
  }
  loadQueue();
}

function proposalActions(p) {
  const pid = p.proposal_id || p.id;
  const box = el("div", { class: "card-actions" });
  const approve = el("button", { class: "btn ok sm", disabled: !isAvailable("kb.approve") }, "Approve");
  const reject = el("button", { class: "btn danger sm ghost", disabled: !isAvailable("kb.reject") }, "Reject…");
  const msg = el("span", { class: "act-msg" });
  approve.addEventListener("click", async () => {
    approve.disabled = true;
    try { const r = await api.call("kb.approve", { proposal_id: pid }); mount(msg, el("span", { class: "good" }, `approved → ${r.kind} ${r.id || ""}`)); refreshPendingBadge(); }
    catch (e) { mount(msg, el("span", { class: "bad" }, e.message)); approve.disabled = false; }
  });
  reject.addEventListener("click", () => {
    const input = el("input", { class: "input sm", placeholder: "reason (required)" });
    const confirm = el("button", { class: "btn danger sm" }, "Confirm reject");
    confirm.addEventListener("click", async () => {
      if (!input.value.trim()) { input.focus(); return; }
      confirm.disabled = true;
      try { await api.call("kb.reject", { proposal_id: pid, reason: input.value.trim() }); mount(msg, el("span", { class: "good" }, "rejected")); refreshPendingBadge(); }
      catch (e) { mount(msg, el("span", { class: "bad" }, e.message)); confirm.disabled = false; }
    });
    mount(box, input, confirm, msg);
  });
  mount(box, approve, reject, msg);
  return box;
}

// ---------------------------------------------------------------------------
// detail drawer (open a claim/page/entity/relation by id)
// ---------------------------------------------------------------------------
const READ = { claim: ["kb.read_claim", "claim_id"], page: ["kb.read_page", "page_id"],
  entity: ["kb.read_entity", "entity_id"], relation: ["kb.read_relation", "relation_id"] };

async function onOpen(kind, id) {
  if (!id) return;
  if (kind === "__view") return navigate(id);
  if (kind === "__neighbors") return openNeighbors(id);
  let k = kind;
  if (k === "node") k = "claim"; // best guess for ambiguous node ids
  const spec = READ[k];
  if (!spec) { openDrawer(el("div", {}, el("h2", {}, `${kind}`), el("code", {}, id),
    el("p", { class: "muted" }, "no detail view for this kind"))); return; }
  openDrawer(el("div", { class: "muted" }, "loading…"));
  try {
    const obj = await api.call(spec[0], { [spec[1]]: id });
    openDrawer(el("div", {}, card(k, obj, onOpen)));
  } catch (e) {
    // fall back to trying entity if a node guess was wrong
    if (kind === "node" && k === "claim") { try { const obj = await api.call("kb.read_entity", { entity_id: id }); return openDrawer(card("entity", obj, onOpen)); } catch { /* noop */ } }
    openDrawer(errorBox(e));
  }
}

async function openNeighbors(id) {
  navigate("graph");
  // the graph view's neighbors card is generic; just open a drawer with results
  if (!isAvailable("kb.neighbors")) return;
  try { openDrawer(el("div", {}, el("h2", {}, "neighbors"), renderResult(await api.call("kb.neighbors", { node_id: id }), { onOpen }))); }
  catch (e) { openDrawer(errorBox(e)); }
}

function openDrawer(node) {
  const d = $("#drawer");
  mount(d, el("button", { class: "drawer-close", onClick: closeDrawer }, "×"), node);
  d.classList.add("open"); $("#scrim").classList.add("open");
}
function closeDrawer() { $("#drawer").classList.remove("open"); $("#scrim").classList.remove("open"); }

// ---------------------------------------------------------------------------
// KB picker / empty state
// ---------------------------------------------------------------------------
function emptyState() {
  return el("div", { class: "empty" },
    el("div", { class: "empty-card" },
      el("h1", {}, "Open a knowledge base"),
      el("p", { class: "muted" }, "choose a folder that contains a ", el("code", {}, ".vouch/"), " directory, or initialize a new one."),
      el("div", { class: "empty-actions" },
        el("button", { class: "btn", onClick: openKbPicker }, "Open existing…"),
        el("button", { class: "btn ghost", onClick: initKbFlow }, "Initialize new…")),
      el("div", { class: "recents", id: "recents" })));
}

async function paintRecents() {
  const host = $("#recents");
  if (!host) return;
  const rs = await api.recentRoots();
  if (!rs.length) return;
  mount(host, el("h3", { class: "muted small" }, "recent"),
    ...rs.map((r) => el("button", { class: "recent", onClick: () => doOpen(r.root) },
      el("strong", {}, basename(r.root)), el("span", { class: "muted small" }, r.root))));
}

async function openKbPicker() {
  try {
    const dir = await api.pickKb();
    if (dir) await doOpen(dir);
  } catch (e) { toast(e.message); }
}
async function initKbFlow() {
  try {
    const dir = await api.pickKb();
    if (!dir) return;
    toast("initializing…");
    await api.initKb(dir); // emits vouch:kb on success
  } catch (e) { toast("init failed: " + e.message); }
}
async function doOpen(root2) {
  try { toast("opening…"); await api.openKb(root2); }
  catch (e) {
    if (e.code === "no_kb_here") {
      if (confirmBox(`No .vouch/ in ${basename(root2)} — initialize one here?`)) { try { await api.initKb(root2); } catch (e2) { toast(e2.message); } }
    } else toast(e.message);
  }
}

// ---------------------------------------------------------------------------
// misc ui
// ---------------------------------------------------------------------------
function errorBox(e) {
  const det = e.traceback ? el("details", { class: "err-tb" }, el("summary", {}, "traceback"), el("pre", {}, e.traceback)) : null;
  return el("div", { class: "errbox" }, el("span", { class: "err-code" }, e.code || "error"), el("span", {}, e.message || String(e)), det);
}
function showProcInfo(info) {
  openDrawer(el("div", {}, el("h2", {}, "diagnostics"),
    el("pre", { class: "mono small" }, JSON.stringify(info, null, 2)),
    el("button", { class: "btn ghost sm", onClick: () => api.procInfo && window.vouch.openLogs() }, "open logs folder")));
}
let toastTimer = null;
function toast(msg) {
  let t = $("#toast");
  if (!t) { t = el("div", { class: "toast", id: "toast" }); document.body.appendChild(t); }
  t.textContent = msg; t.classList.add("show");
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove("show"), 2600);
}
function confirmBox(msg) { return window.confirm ? window.confirm(msg) : true; }
function basename(p) { return (p || "").replace(/\/+$/, "").split("/").pop() || p; }

let badgeTimer = null;
function refreshPendingBadge() {
  clearTimeout(badgeTimer);
  badgeTimer = setTimeout(async () => {
    try { const s = await api.call("kb.list_pending", {}); renderStatus({ pending: s.length, jsonl: true }); } catch { /* noop */ }
  }, 300);
}

// ---------------------------------------------------------------------------
// push events
// ---------------------------------------------------------------------------
function wireEvents() {
  api.on("vouch:kb", (p) => {
    if (p && p.error) { toast(p.error); return; }
    state.root = p.root; state.caps = p.capabilities;
    state.capMethods = p.capabilities && p.capabilities.methods ? new Set(p.capabilities.methods) : null;
    state.gitRepo = !!p.gitRepo;
    renderNav(); renderTopbar(); renderView();
    if (p.status) renderStatus({ jsonl: true });
  });
  api.on("vouch:health", (h) => renderStatus(h || {}));
  api.on("vouch:proc", (p) => { if (p && p.state === "down") renderStatus({ jsonl: false, error: "vouch process down" }); });
  api.on("vouch:tray", (t) => {
    if (!t) return;
    if (t.action === "pickKb") openKbPicker();
    else if (t.action === "view") navigate(t.view);
  });
  // dual-solve progress is consumed inside the dual-solve view via its own subscription
}

// ---------------------------------------------------------------------------
// boot
// ---------------------------------------------------------------------------
shell();
wireEvents();
paintRecents();
// if a KB is already open by the time we mount (auto-open), the vouch:kb event paints it.

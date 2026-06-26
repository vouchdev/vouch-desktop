// dualsolve.js — the bespoke Dual-Solve view. Drives the HTTP child's runner:
// run an issue through claude + codex, stream phase progress over the ws, show
// both diffs side by side, and choose a winner (which proposes its rationale to
// the kb through the review gate — nothing is auto-approved).
import * as api from "../lib/client.js";
import { el, mount, clear, timeAgo } from "../lib/dom.js";

let unsub = null;
let pollTimer = null;

export function mountDualSolve(host, { state } = {}) {
  if (unsub) { try { unsub(); } catch { /* noop */ } unsub = null; }
  stopPolling();

  const job = { id: null, status: "idle", progress: [], candidates: [], reason: "" };
  const issueUrl = el("input", { class: "input", placeholder: "github issue url, or owner/name#42" });
  const claude = effortSelect("high");
  const codex = effortSelect("high");
  const runBtn = el("button", { class: "btn" }, "Run dual-solve");
  const reason = el("input", { class: "input", placeholder: "one line: why the winner is better (recorded with the proposal)" });

  const notice = el("div", { class: "ds-notice" });
  const progress = el("pre", { class: "ds-progress" });
  const panes = el("div", { class: "ds-panes" });
  const chooseBar = el("div", { class: "ds-choose" });
  const resultBox = el("div", { class: "ds-result" });

  mount(host,
    el("div", { class: "ds" },
      notice,
      el("form", { class: "ds-run", onSubmit: (e) => { e.preventDefault(); run(); } },
        el("div", { class: "ds-run-row" }, issueUrl, runBtn),
        el("div", { class: "ds-run-row efforts" },
          el("label", {}, "claude effort", claude),
          el("label", {}, "codex effort", codex))),
      progress, panes, chooseBar, resultBox));

  // preconditions
  api.ds.preconditions().then((pre) => {
    const probs = [];
    if (!pre.gitRepo) probs.push("the KB must live inside a git repository");
    if (!pre.vouchSupportsSandbox) probs.push("the connected vouch does not support sandboxed dual-solve");
    if (pre.tools && !pre.tools.ok) probs.push("missing on PATH: " + pre.tools.missing.join(", "));
    if (probs.length) {
      runBtn.disabled = true;
      mount(notice, el("div", { class: "warnbox" },
        el("strong", {}, "dual-solve unavailable — "), probs.join("; "),
        el("div", { class: "muted small" }, "dual-solve runs the vouch review-ui (needs the [web] extra) and uses Docker sandbox image ", el("code", {}, (pre.tools && pre.tools.image) || "vouch/coder:latest"), ".")));
    }
  }).catch(() => {});

  // live progress
  unsub = api.on("vouch:progress", (f) => {
    if (!f || (job.id && f.job_id !== job.id)) return;
    if (f.event === "progress") { job.progress.push(f.message); paintProgress(); }
    else if (f.event === "ready" || f.event === "done") loadJob();
    else if (f.event === "error") { mount(resultBox, errbox(f.message || "run failed")); setRunning(false); }
  });

  function paintProgress() { progress.textContent = job.progress.join("\n"); progress.scrollTop = progress.scrollHeight; }
  function setRunning(on) {
    runBtn.disabled = on; issueUrl.disabled = on;
    runBtn.textContent = on ? "running…" : "Run dual-solve";
  }

  async function run() {
    clear(panes); clear(chooseBar); clear(resultBox);
    job.id = null; job.progress = []; job.candidates = []; paintProgress();
    if (!issueUrl.value.trim()) return;
    setRunning(true);
    mount(progress); job.progress.push("starting dual-solve server…"); paintProgress();
    try {
      await api.ds.ensure();
      const r = await api.ds.run({ issue_url: issueUrl.value.trim(), claude_effort: claude.value, codex_effort: codex.value });
      job.id = r.job_id; job.status = "running";
      job.progress.push(`job ${job.id} started — engines run sequentially, this can take minutes.`); paintProgress();
      startPolling();
    } catch (e) {
      mount(resultBox, errbox(e.message)); setRunning(false);
    }
  }

  function startPolling() {
    stopPolling();
    pollTimer = setInterval(loadJob, 2000);
    loadJob();
  }

  async function loadJob() {
    if (!job.id) return;
    try {
      const j = await api.ds.job(job.id);
      job.status = j.status;
      job.candidates = j.candidates || [];
      if (Array.isArray(j.progress) && j.progress.length > job.progress.length) { job.progress = j.progress; paintProgress(); }
      if (j.issue) notice.prepend(el("div", { class: "ds-issue" }, `#${j.issue.number} ${j.issue.title}`));
      renderPanes();
      if (j.status === "ready") { stopPolling(); renderChoose(); }
      if (j.status === "done") { stopPolling(); renderDone(j); setRunning(false); }
      if (j.status === "error") { stopPolling(); mount(resultBox, errbox(j.error || "run errored")); setRunning(false); }
    } catch (e) { mount(resultBox, errbox(e.message)); }
  }

  function renderPanes() {
    if (!job.candidates.length) return;
    mount(panes, ...job.candidates.map((c) => el("div", { class: "ds-pane" },
      el("div", { class: "ds-pane-head" }, el("strong", {}, c.engine), c.branch ? el("code", { class: "small" }, c.branch) : null,
        c.ok ? el("span", { class: "pill good" }, "ok") : el("span", { class: "pill warn" }, "failed")),
      c.changed_files && c.changed_files.length
        ? el("ul", { class: "mono ds-files" }, ...c.changed_files.map((f) => el("li", {}, f)))
        : null,
      c.ok ? renderDiff(c.diff) : el("p", { class: "errbox" }, c.error || "engine produced no diff"))));
  }

  function renderChoose() {
    setRunning(false);
    mount(chooseBar,
      el("div", { class: "ds-choose-row" }, reason),
      el("div", { class: "ds-choose-row" },
        ...job.candidates.filter((c) => c.ok).map((c) =>
          el("button", { class: "btn ok", onClick: () => choose(c.engine) }, `Choose ${c.engine}`)),
        el("button", { class: "btn ghost", onClick: () => choose(null) }, "Keep neither")));
  }

  async function choose(winner) {
    clear(chooseBar);
    mount(resultBox, el("div", { class: "spinner-row" }, el("span", { class: "spinner" }), "finalizing…"));
    try {
      const r = await api.ds.choose({ job_id: job.id, winner, reason: reason.value.trim() });
      renderDone(r);
    } catch (e) { mount(resultBox, errbox(e.message)); }
  }

  function renderDone(r) {
    mount(resultBox, el("div", { class: "card good" },
      r.kept_branch ? el("p", {}, "kept branch ", el("code", {}, r.kept_branch)) : el("p", {}, "kept neither branch"),
      r.changed_files && r.changed_files.length
        ? el("div", {}, el("p", {}, "changed files:"), el("ul", { class: "mono ds-files" }, ...r.changed_files.map((f) => el("li", {}, f))))
        : null,
      (r.proposed_ids && r.proposed_ids.length)
        ? el("div", {}, el("p", {}, `${r.proposed_ids.length} claim(s) proposed — `, el("strong", {}, "review them in the queue"), " (nothing was auto-approved):"),
          el("ul", { class: "mono" }, ...r.proposed_ids.map((id) => el("li", {}, id))))
        : el("p", { class: "muted" }, "no claims proposed.")));
  }
}

function stopPolling() {
  if (pollTimer) clearInterval(pollTimer);
  pollTimer = null;
}

function effortSelect(def) {
  const s = el("select", { class: "input" });
  for (const o of ["low", "medium", "high", "max"]) s.appendChild(el("option", { value: o, selected: o === def }, o));
  s.value = def;
  return s;
}

function errbox(msg) { return el("div", { class: "errbox" }, msg); }

// minimal unified-diff renderer (per-file, +/-/context coloring)
function renderDiff(diff) {
  const wrap = el("div", { class: "diff" });
  let cur = null;
  for (const line of (diff || "").split("\n")) {
    if (line.startsWith("diff --git")) {
      const m = line.match(/ b\/(.+)$/);
      cur = el("div", { class: "diff-file" }, el("div", { class: "diff-file-head" }, m ? m[1] : line));
      wrap.appendChild(cur);
    } else if (!cur) continue;
    else if (line.startsWith("+++") || line.startsWith("---") || line.startsWith("index ")) continue;
    else {
      const cls = line.startsWith("@@") ? "hunk" : line.startsWith("+") ? "add" : line.startsWith("-") ? "del" : "ctx";
      cur.appendChild(el("div", { class: `dl ${cls}` }, line || " "));
    }
  }
  if (!wrap.children.length) wrap.appendChild(el("p", { class: "muted" }, "(empty diff)"));
  return wrap;
}

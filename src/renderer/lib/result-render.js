// result-render.js — turn a vouch result into a DOM node by shape, with a
// JSON-tree fallback so nothing is ever unrenderable. KB content always goes
// through text nodes (el), never innerHTML, so it is XSS-safe by construction.
import { el, timeAgo, truncate } from "./dom.js";

export function renderResult(result, opts = {}) {
  const onOpen = opts.onOpen || (() => {});
  if (result == null) return el("p", { class: "muted" }, "ok (no content)");

  if (Array.isArray(result)) return renderArray(result, onOpen);

  if (typeof result === "object") {
    if (Array.isArray(result.hits) && "backend" in result) return searchResults(result, onOpen);
    if (Array.isArray(result.items) && result.quality) return contextPack(result);
    if (result.gaps !== undefined || result.synthesis_confidence !== undefined || result.answer !== undefined) return synthesis(result, onOpen);
    if (Array.isArray(result.events)) return auditTimeline(result, onOpen);
    if (Array.isArray(result.findings) && result.counts) return findings(result, onOpen);
    if (result.format && result.graph) return graphCode(result);
    if (result.volunteers) return jsonTree(result);
    const k = kindOf(result);
    if (k) return card(k, result, onOpen);
    if (result.proposal_id || (result.kind && result.status)) return proposeResult(result, onOpen);
  }
  return jsonTree(result);
}

// --- shape detection ---------------------------------------------------------
function kindOf(o) {
  if (o.source && o.target && o.relation) return "relation";
  if (o.id && (o.text !== undefined || o.claim_type !== undefined) && o.title === undefined) return "claim";
  if (o.id && o.title !== undefined && o.body !== undefined) return "page";
  if (o.id && o.type !== undefined && (o.aliases !== undefined || o.name !== undefined)) return "entity";
  if (o.id && (o.locator !== undefined || o.media_type !== undefined || o.source_type !== undefined)) return "source";
  if (o.proposal_id !== undefined && o.payload !== undefined) return "proposal";
  return null;
}

function renderArray(arr, onOpen) {
  if (arr.length === 0) return el("p", { class: "muted" }, "no results");
  const k = typeof arr[0] === "object" ? kindOf(arr[0]) : null;
  if (!k) return jsonTree(arr);
  return el("div", { class: "cards" }, ...arr.map((o) => card(k, o, onOpen)));
}

// --- cards -------------------------------------------------------------------
export function card(kind, o, onOpen) {
  if (kind === "claim") return claimCard(o, onOpen);
  if (kind === "page") return pageCard(o, onOpen);
  if (kind === "entity") return entityCard(o, onOpen);
  if (kind === "relation") return relationRow(o, onOpen);
  if (kind === "source") return sourceCard(o, onOpen);
  if (kind === "proposal") return proposalCard(o, { onOpen });
  return jsonTree(o);
}

function pill(text, cls = "") { return el("span", { class: `pill ${cls}` }, text); }
function idLink(kind, id, onOpen) {
  if (!id) return null;
  return el("a", { class: "idlink", title: `open ${kind} ${id}`, onClick: () => onOpen(kind, id) }, id);
}

export function claimCard(c, onOpen = () => {}) {
  const ev = c.evidence || c.citations || [];
  return el("div", { class: "card claim" },
    el("div", { class: "card-head" },
      pill("claim", "k-claim"),
      c.claim_type ? pill(c.claim_type, "t") : null,
      c.status ? pill(c.status, `s-${c.status}`) : null,
      c.scope ? pill(c.scope, "scope") : null,
      el("span", { class: "spacer" }),
      el("code", { class: "cid" }, c.id || "")),
    el("p", { class: "claim-text" }, c.text || ""),
    typeof c.confidence === "number" ? confidenceBar(c.confidence) : null,
    ev.length ? el("div", { class: "chips" }, el("span", { class: "chips-label" }, "evidence"),
      ...ev.map((e) => el("span", { class: "chip mono", onClick: () => onOpen("source", idOf(e)) }, truncate(idOf(e), 40)))) : null,
    (c.entities && c.entities.length) ? el("div", { class: "chips" }, el("span", { class: "chips-label" }, "entities"),
      ...c.entities.map((e) => el("span", { class: "chip", onClick: () => onOpen("entity", idOf(e)) }, idOf(e)))) : null,
    metaRow(c));
}

function pageCard(p, onOpen) {
  return el("div", { class: "card page" },
    el("div", { class: "card-head" }, pill("page", "k-page"), p.type ? pill(p.type, "t") : null,
      p.status ? pill(p.status, `s-${p.status}`) : null, el("span", { class: "spacer" }), el("code", { class: "cid" }, p.id || "")),
    el("h3", { class: "page-title" }, p.title || p.id || ""),
    p.body ? el("pre", { class: "page-body" }, truncate(p.body, 2000)) : null,
    linkChips("claims", p.claims, "claim", onOpen),
    linkChips("entities", p.entities, "entity", onOpen),
    linkChips("sources", p.sources, "source", onOpen),
    metaRow(p));
}

function entityCard(e, onOpen) {
  return el("div", { class: "card entity" },
    el("div", { class: "card-head" }, pill("entity", "k-entity"), e.type ? pill(e.type, "t") : null,
      el("span", { class: "spacer" }), el("code", { class: "cid" }, e.id || "")),
    el("h3", {}, e.name || e.id || ""),
    e.aliases && e.aliases.length ? el("div", { class: "muted small" }, "aka " + e.aliases.join(", ")) : null,
    e.description ? el("p", {}, e.description) : null,
    el("div", { class: "card-actions" },
      el("button", { class: "btn ghost sm", onClick: () => onOpen("__neighbors", e.id) }, "show neighbors")),
    metaRow(e));
}

function relationRow(r, onOpen) {
  return el("div", { class: "card relation" },
    el("div", { class: "rel-line" },
      idLink("node", r.source, onOpen), el("span", { class: "rel-arrow" }, `—[${r.relation}]→`), idLink("node", r.target, onOpen),
      typeof r.confidence === "number" ? pill(r.confidence.toFixed(2), "conf") : null),
    metaRow(r));
}

function sourceCard(s, onOpen) {
  return el("div", { class: "card source" },
    el("div", { class: "card-head" }, pill("source", "k-source"), s.source_type ? pill(s.source_type, "t") : null,
      el("span", { class: "spacer" }), el("code", { class: "cid" }, s.id || "")),
    el("h3", {}, s.title || s.locator || s.id || ""),
    s.locator ? el("div", { class: "muted small mono" }, s.locator) : null,
    el("div", { class: "muted small" },
      [s.media_type, s.size != null ? `${s.size} bytes` : null, s.hash ? `sha:${truncate(s.hash, 12)}` : null]
        .filter(Boolean).join(" · ")),
    metaRow(s));
}

export function proposalCard(p, opts = {}) {
  const onOpen = opts.onOpen || (() => {});
  const payload = p.payload || {};
  const head = el("div", { class: "card-head" },
    pill("proposal", "k-prop"), pill(p.kind || payload.kind || "?", "t"),
    p.status ? pill(p.status, `s-${p.status}`) : null, el("span", { class: "spacer" }),
    el("code", { class: "cid" }, p.proposal_id || p.id || ""));
  const body = el("div", { class: "prop-body" },
    payload.text ? el("p", {}, payload.text) : null,
    payload.title ? el("h3", {}, payload.title) : null,
    payload.name ? el("h3", {}, payload.name) : null,
    p.rationale ? el("div", { class: "muted small" }, "rationale: " + p.rationale) : null);
  const meta = el("div", { class: "card-meta" },
    p.proposed_by ? el("span", {}, "by " + p.proposed_by) : null,
    p.session_id ? el("span", {}, "session " + truncate(p.session_id, 18)) : null,
    p.proposed_at ? el("span", {}, timeAgo(p.proposed_at)) : null);
  const card = el("div", { class: "card proposal" }, head, body, meta);
  if (opts.actions) card.appendChild(opts.actions(p));
  return card;
}

function proposeResult(r, onOpen) {
  return el("div", { class: "card good" },
    el("div", { class: "card-head" }, pill("proposed", "k-prop"), pill(r.kind || "?", "t"),
      r.status ? pill(r.status, `s-${r.status}`) : null),
    el("p", {}, "proposal created — it is ", el("strong", {}, "pending review"), "."),
    r.proposal_id ? el("div", { class: "mono" }, r.proposal_id) : null,
    r.warnings && r.warnings.length ? el("ul", { class: "warn" }, ...r.warnings.map((w) => el("li", {}, w))) : null,
    el("div", { class: "card-actions" }, el("button", { class: "btn sm", onClick: () => onOpen("__view", "review") }, "go to review queue")));
}

// --- search / context / synthesis -------------------------------------------
function searchResults(res, onOpen) {
  const head = el("div", { class: "result-head" },
    el("span", {}, `${res.hits.length} hits`), pill(`backend: ${res.backend}`, "info"),
    res.viewer ? el("span", { class: "muted small" }, `scope: ${res.viewer.project || "—"} / ${res.viewer.agent || "—"}`) : null);
  const list = el("div", { class: "hits" },
    ...res.hits.map((hwit) => el("div", { class: "hit", onClick: () => onOpen(hwit.kind, hwit.id) },
      pill(hwit.kind, `k-${hwit.kind}`), el("code", { class: "hit-id" }, hwit.id),
      el("span", { class: "hit-snip" }, hwit.snippet || ""),
      typeof hwit.score === "number" ? el("span", { class: "hit-score" }, hwit.score.toFixed(3)) : null)));
  return el("div", {}, head, list);
}

function contextPack(pack) {
  const q = pack.quality || {};
  return el("div", {},
    el("div", { class: "result-head" }, el("span", {}, `${pack.items.length} context items`),
      pill(q.ok ? "quality ok" : "quality warn", q.ok ? "good" : "warn")),
    pack.warnings && pack.warnings.length ? el("ul", { class: "warn" }, ...pack.warnings.map((w) => el("li", {}, w))) : null,
    el("div", { class: "cards" }, ...pack.items.map((it) => el("div", { class: "card ctx" },
      el("div", { class: "card-head" }, pill(it.type || "item", "t"), el("span", { class: "spacer" }),
        it.backend ? pill(it.backend, "info") : null, typeof it.score === "number" ? pill(it.score.toFixed(3), "conf") : null),
      el("p", {}, it.summary || it.text || ""),
      el("code", { class: "cid" }, it.id || "")))));
}

function synthesis(s, onOpen) {
  const prose = s.answer || s.prose || s.text || "";
  return el("div", { class: "synthesis" },
    s.synthesis_confidence != null ? el("div", { class: "result-head" }, pill(`confidence: ${s.synthesis_confidence}`, "info")) : null,
    el("div", { class: "synth-prose" }, prose),
    s.gaps ? el("div", { class: "gaps" }, el("h4", {}, "gaps"),
      Array.isArray(s.gaps) ? el("ul", {}, ...s.gaps.map((g) => el("li", {}, typeof g === "string" ? g : JSON.stringify(g)))) : el("p", {}, String(s.gaps))) : null);
}

// --- audit / findings / graph ------------------------------------------------
function auditTimeline(res, onOpen) {
  const events = res.events || [];
  if (!events.length) return el("p", { class: "muted" }, "no audit events");
  return el("div", { class: "timeline" }, ...events.slice().reverse().map((e) => el("div", { class: "tl-row" },
    el("span", { class: "tl-event" }, e.event || ""),
    el("span", { class: "tl-actor" }, e.actor || ""),
    el("span", { class: "tl-objs" }, (e.object_ids || []).join(", ")),
    e.reason ? el("span", { class: "tl-reason muted" }, e.reason) : null,
    el("span", { class: "tl-at muted" }, timeAgo(e.at || e.ts)))));
}

function findings(res, onOpen) {
  const f = res.findings || [];
  return el("div", {},
    el("div", { class: "result-head" }, pill(res.ok ? "ok" : "issues found", res.ok ? "good" : "warn"),
      ...Object.entries(res.counts || {}).map(([k, v]) => el("span", { class: "muted small" }, `${k}: ${v}`))),
    f.length ? el("table", { class: "tbl" },
      el("thead", {}, el("tr", {}, el("th", {}, "severity"), el("th", {}, "code"), el("th", {}, "message"), el("th", {}, "objects"))),
      el("tbody", {}, ...f.map((x) => el("tr", { class: `sev-${x.severity}` },
        el("td", {}, x.severity), el("td", {}, x.code), el("td", {}, x.message),
        el("td", { class: "mono" }, (x.object_ids || []).join(", ")))))) : el("p", { class: "muted" }, "no findings"));
}

function graphCode(res) {
  return el("div", {},
    el("div", { class: "result-head" }, pill(res.format, "info"),
      el("button", { class: "btn ghost sm", onClick: () => navigator.clipboard && navigator.clipboard.writeText(res.graph) }, "copy")),
    el("pre", { class: "graph-code mono" }, res.graph));
}

// --- helpers -----------------------------------------------------------------
function confidenceBar(v) {
  return el("div", { class: "confbar", title: `confidence ${v}` },
    el("div", { class: "confbar-fill", style: { width: `${Math.round(v * 100)}%` } }));
}
function metaRow(o) {
  const parts = [];
  if (o.approved_by) parts.push("approved by " + o.approved_by);
  if (o.created_at) parts.push("created " + timeAgo(o.created_at));
  if (o.updated_at && o.updated_at !== o.created_at) parts.push("updated " + timeAgo(o.updated_at));
  if (o.last_confirmed_at) parts.push("confirmed " + timeAgo(o.last_confirmed_at));
  if (!parts.length) return null;
  return el("div", { class: "card-meta" }, ...parts.map((p) => el("span", {}, p)));
}
function linkChips(label, ids, kind, onOpen) {
  if (!ids || !ids.length) return null;
  return el("div", { class: "chips" }, el("span", { class: "chips-label" }, label),
    ...ids.map((id) => el("span", { class: "chip", onClick: () => onOpen(kind, idOf(id)) }, truncate(idOf(id), 36))));
}
function idOf(x) { return typeof x === "string" ? x : (x && (x.id || x.source_id || x.locator)) || JSON.stringify(x); }

// --- JSON tree fallback ------------------------------------------------------
export function jsonTree(value, key) {
  if (value === null || typeof value !== "object") {
    return el("div", { class: "jt-leaf" }, key != null ? el("span", { class: "jt-key" }, key + ": ") : null,
      el("span", { class: `jt-val jt-${typeof value}` }, typeof value === "string" ? value : JSON.stringify(value)));
  }
  const entries = Array.isArray(value) ? value.map((v, i) => [i, v]) : Object.entries(value);
  const details = el("details", { class: "jt-node", open: key == null });
  details.appendChild(el("summary", {}, key != null ? `${key} ` : "", el("span", { class: "muted" },
    Array.isArray(value) ? `[${entries.length}]` : `{${entries.length}}`)));
  const body = el("div", { class: "jt-body" });
  for (const [k, v] of entries) body.appendChild(jsonTree(v, k));
  details.appendChild(body);
  return details;
}

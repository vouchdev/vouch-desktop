// form-gen.js — generate a form from a method's parameter catalog. Returns
// {element, collect}. collect() returns the params object (typed, empties
// dropped) or throws a friendly Error for invalid/missing-required input.
import { el, clear, escapeHtml } from "./dom.js";

export function buildForm(method, ctx = {}) {
  const fields = [];
  const wrap = el("div", { class: "form" });

  if (!method.params || method.params.length === 0) {
    wrap.appendChild(el("p", { class: "muted small" }, "no parameters"));
  }

  for (const p of method.params || []) {
    const id = `f-${method.name}-${p.name}`;
    const label = el("label", { for: id, class: "field-label" },
      p.name,
      p.required ? el("span", { class: "req", title: "required" }, " *") : null,
      el("span", { class: "ptype" }, ` ${p.type}`));
    const help = p.description ? el("div", { class: "field-help" }, p.description) : null;
    const built = buildControl(p, id, ctx);
    fields.push({ p, get: built.get });
    wrap.appendChild(el("div", { class: "field" }, label, built.node, help));
  }

  function collect() {
    const out = {};
    const missing = [];
    for (const { p, get } of fields) {
      let val;
      try { val = get(); } catch (e) { throw new Error(`${p.name}: ${e.message}`); }
      if (val === undefined || val === "" || (Array.isArray(val) && val.length === 0)) {
        if (p.required) missing.push(p.name);
        continue;
      }
      out[p.name] = val;
    }
    if (missing.length) throw new Error(`required: ${missing.join(", ")}`);
    return out;
  }

  return { element: wrap, collect };
}

function buildControl(p, id, ctx) {
  const ctrl = p.control;
  if (ctrl === "file") return fileControl(p, id, ctx);
  if (ctrl === "select") return selectControl(p, id);
  if (ctrl === "combobox") return comboboxControl(p, id);
  if (ctrl === "toggle") return toggleControl(p, id);
  if (ctrl === "slider") return sliderControl(p, id);
  if (ctrl === "integer" || ctrl === "number") return numberControl(p, id, ctrl === "integer");
  if (ctrl === "tags") return tagsControl(p, id, ctx);
  if (ctrl === "json") return jsonControl(p, id);
  if (ctrl === "textarea") return textareaControl(p, id);
  if (p.refKind) return refControl(p, id, ctx, false);
  return textControl(p, id, ctx);
}

// --- primitive controls ------------------------------------------------------
function textControl(p, id, ctx) {
  if (p.refKind) return refControl(p, id, ctx, false);
  const i = el("input", { id, type: "text", class: "input", placeholder: p.default || "" });
  return { node: i, get: () => i.value.trim() || undefined };
}
function textareaControl(p, id) {
  const t = el("textarea", { id, class: "input area", rows: 4, placeholder: p.default || "" });
  return { node: t, get: () => t.value.trim() || undefined };
}
function numberControl(p, id, isInt) {
  const i = el("input", { id, type: "number", class: "input", step: isInt ? "1" : "any",
    placeholder: p.default || "" });
  return {
    node: i,
    get: () => {
      const s = i.value.trim();
      if (s === "") return undefined;
      const n = isInt ? parseInt(s, 10) : parseFloat(s);
      if (Number.isNaN(n)) throw new Error("not a number");
      return n;
    },
  };
}
function sliderControl(p, id) {
  const def = p.default !== "" && p.default != null ? Number(p.default) : 0.7;
  const range = el("input", { id, type: "range", min: "0", max: "1", step: "0.05",
    value: String(Number.isNaN(def) ? 0.7 : def), class: "range" });
  const out = el("span", { class: "range-val" }, range.value);
  range.addEventListener("input", () => (out.textContent = range.value));
  return { node: el("div", { class: "slider" }, range, out), get: () => Number(range.value) };
}
function toggleControl(p, id) {
  const def = String(p.default).toLowerCase() === "true";
  const c = el("input", { id, type: "checkbox", class: "toggle", checked: def });
  return { node: el("label", { class: "switch" }, c, el("span", { class: "track" })), get: () => c.checked };
}
function selectControl(p, id) {
  const s = el("select", { id, class: "input" });
  if (!p.required) s.appendChild(el("option", { value: "" }, "— any —"));
  for (const opt of p.enum) s.appendChild(el("option", { value: opt }, opt));
  if (p.default && p.enum.includes(p.default)) s.value = p.default;
  return { node: s, get: () => s.value || undefined };
}
function comboboxControl(p, id) {
  const listId = `${id}-list`;
  const dl = el("datalist", { id: listId }, ...p.enum.map((o) => el("option", { value: o })));
  const i = el("input", { id, class: "input", list: listId, placeholder: p.default || p.enum[0] });
  return { node: el("div", {}, i, dl), get: () => i.value.trim() || undefined };
}
function jsonControl(p, id) {
  const t = el("textarea", { id, class: "input area mono", rows: 4, placeholder: '{ "key": "value" }' });
  return {
    node: t,
    get: () => {
      const s = t.value.trim();
      if (s === "") return undefined;
      try { return JSON.parse(s); } catch { throw new Error("invalid JSON"); }
    },
  };
}

// --- tag / chip control ------------------------------------------------------
function tagsControl(p, id, ctx) {
  if (p.refKind) return refControl(p, id, ctx, true);
  const tags = [];
  const chips = el("div", { class: "chips" });
  const i = el("input", { id, type: "text", class: "input", placeholder: "type + Enter, or paste comma/space-separated" });
  function render() {
    clear(chips);
    tags.forEach((t, idx) => chips.appendChild(
      el("span", { class: "chip" }, t, el("button", { class: "chip-x", type: "button",
        onClick: () => { tags.splice(idx, 1); render(); } }, "×"))));
  }
  function addMany(raw) {
    raw.split(/[\s,]+/).map((s) => s.trim()).filter(Boolean).forEach((s) => { if (!tags.includes(s)) tags.push(s); });
  }
  i.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === ",") { e.preventDefault(); addMany(i.value); i.value = ""; render(); }
  });
  i.addEventListener("blur", () => { if (i.value.trim()) { addMany(i.value); i.value = ""; render(); } });
  return { node: el("div", { class: "tags" }, chips, i), get: () => (tags.length ? [...tags] : undefined) };
}

// --- native file/save picker -------------------------------------------------
function fileControl(p, id, ctx) {
  const i = el("input", { id, type: "text", class: "input", placeholder: p.default || "choose a path…", readonly: true });
  const mode = p.file; // open | save | under-root
  const btn = el("button", { class: "btn ghost", type: "button", onClick: async () => {
    try {
      const picker = mode === "save" ? ctx.pickSave : ctx.pickFile;
      const path = await picker({ title: `Choose ${p.name}`, directory: false });
      if (path) i.value = path;
    } catch { /* cancelled */ }
  } }, mode === "save" ? "Save as…" : "Choose…");
  return { node: el("div", { class: "filepick" }, i, btn), get: () => i.value.trim() || undefined };
}

// --- search-backed id typeahead (ref params) ---------------------------------
function refControl(p, id, ctx, multi) {
  const picked = [];
  const chips = el("div", { class: "chips" });
  const i = el("input", { id, type: "text", class: "input",
    placeholder: `search ${p.refKind || "id"}…  (or paste an id)` });
  const results = el("div", { class: "ref-results" });
  const kindHint = el("span", { class: "ref-kind" }, p.refKind || "id");

  function renderChips() {
    if (!multi) return;
    clear(chips);
    picked.forEach((t, idx) => chips.appendChild(
      el("span", { class: "chip" }, t, el("button", { class: "chip-x", type: "button",
        onClick: () => { picked.splice(idx, 1); renderChips(); } }, "×"))));
  }
  function choose(idVal) {
    if (multi) { if (!picked.includes(idVal)) picked.push(idVal); renderChips(); i.value = ""; }
    else { i.value = idVal; }
    clear(results);
  }

  let timer = null;
  i.addEventListener("input", () => {
    clearTimeout(timer);
    const q = i.value.trim();
    if (q.length < 2 || !ctx.search) { clear(results); return; }
    timer = setTimeout(async () => {
      try {
        const hits = await ctx.search(q, p.refKind);
        clear(results);
        for (const hit of hits.slice(0, 8)) {
          results.appendChild(el("div", { class: "ref-hit", onClick: () => choose(hit.id) },
            el("span", { class: "ref-hit-kind" }, hit.kind || ""),
            el("span", { class: "ref-hit-id" }, hit.id),
            el("span", { class: "ref-hit-snip" }, hit.snippet || "")));
        }
      } catch { /* search unavailable -> plain text entry still works */ }
    }, 220);
  });
  i.addEventListener("keydown", (e) => {
    if (multi && e.key === "Enter" && i.value.trim()) { e.preventDefault(); choose(i.value.trim()); }
  });

  const node = el("div", { class: "ref" }, multi ? chips : null,
    el("div", { class: "ref-row" }, i, kindHint), results);
  return {
    node,
    get: () => {
      if (multi) {
        if (i.value.trim() && !picked.includes(i.value.trim())) picked.push(i.value.trim());
        return picked.length ? [...picked] : undefined;
      }
      return i.value.trim() || undefined;
    },
  };
}

export { escapeHtml };

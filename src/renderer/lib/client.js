// client.js — thin wrapper over the preload's window.vouch bridge. Unwraps the
// {ok, result} / {ok:false, error} envelope into a value-or-throw API so views
// can `await call(...)` and catch a real Error (with .code).
const v = window.vouch;

function unwrap(r) {
  if (r && r.ok) return r.result;
  const err = new Error((r && r.error && r.error.message) || "request failed");
  err.code = r && r.error && r.error.code;
  err.traceback = r && r.error && r.error.traceback;
  throw err;
}

export const call = async (method, params) => unwrap(await v.call(method, params || {}));

export const openKb = async (root) => unwrap(await v.openKb(root));
export const pickKb = async () => unwrap(await v.pickKb());
export const initKb = async (root) => unwrap(await v.initKb(root));
export const recentRoots = async () => unwrap(await v.recentRoots());
export const capabilities = async () => unwrap(await v.capabilities());
export const status = async () => unwrap(await v.status());
export const getPrefs = async () => unwrap(await v.getPrefs());
export const setPref = async (k, val) => unwrap(await v.setPref(k, val));
export const pickFile = async (opts) => unwrap(await v.pickFile(opts));
export const pickSave = async (opts) => unwrap(await v.pickSave(opts));
export const procInfo = async () => unwrap(await v.procInfo());

export const ds = {
  preconditions: async () => unwrap(await v.ds.preconditions()),
  ensure: async () => unwrap(await v.ds.ensure()),
  run: async (body) => unwrap(await v.ds.run(body)),
  job: async (id) => unwrap(await v.ds.job(id)),
  choose: async (body) => unwrap(await v.ds.choose(body)),
};

export const on = (event, cb) => v.on(event, cb);

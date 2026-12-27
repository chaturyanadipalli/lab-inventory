/* The app's data. Opens instantly from the copy saved on the phone, refreshes in the background,
   and applies every change on screen at once while it saves in the background (offline too).

   What you see = the last server copy (base) + changes still waiting to save (queue), replayed on top.
   So a save never "jumps back" while it is on its way, and a refresh never loses a change. */
import { call, NetError, PinError } from './api.js';
import { nowText, opId } from './util.js';

/* ---------- tiny IndexedDB key/value store (falls back to localStorage) ---------- */
const kv = (() => {
  let dbp = null;
  const open = () => dbp || (dbp = new Promise((ok, bad) => {
    const r = indexedDB.open('lab-inventory', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onsuccess = () => ok(r.result); r.onerror = () => bad(r.error);
  }));
  const tx = (mode, fn) => open().then(db => new Promise((ok, bad) => {
    const t = db.transaction('kv', mode), s = t.objectStore('kv'), req = fn(s);
    t.oncomplete = () => ok(req && req.result); t.onerror = () => bad(t.error);
  }));
  return {
    get: k => tx('readonly', s => s.get(k)).catch(() => { try { return JSON.parse(localStorage.getItem('kv_' + k)); } catch (e) { return null; } }),
    set: (k, v) => tx('readwrite', s => s.put(v, k)).catch(() => { try { localStorage.setItem('kv_' + k, JSON.stringify(v)); } catch (e) { /* full */ } })
  };
})();

/* ---------- state ---------- */
let base = null;                 // last copy from the server
let queue = [];                  // changes waiting to save: {op, fn, args, at}
let inflight = null;             // the change being sent right now
export let D = blank();          // what the screens show
export const status = { ready: false, online: navigator.onLine, syncing: false, lastSync: 0, fromCache: false };
const dataSubs = new Set(), statusSubs = new Set(), errorSubs = new Set();

function blank() { return { locations: [], items: [], aiEnabled: false, qrBase: '', appUrl: '', audit: null, hash: '' }; }
export const onData = fn => dataSubs.add(fn);
export const onStatus = fn => statusSubs.add(fn);
export const onError = fn => errorSubs.add(fn);
const emitStatus = () => statusSubs.forEach(f => { try { f(status); } catch (e) { console.error(e); } });
const emitError = msg => errorSubs.forEach(f => f(msg));

/* ---------- lookups (rebuilt with every change; 100s of items, so this is instant) ---------- */
let byId = new Map(), byLoc = new Map(), locById = new Map(), locByCode = new Map();
export const loc = id => locById.get(id);
export const item = id => byId.get(id);
export const itemsIn = id => byLoc.get(id) || [];
export const inbox = () => itemsIn('');
export const byCode = c => locByCode.get(String(c || '').toUpperCase());
export const pendingCount = () => queue.length;
export const isPending = id => queue.some(q => q.args[0] && (q.args[0].itemId === id || q.args[0].id === id));

function reindex(s) {
  byId = new Map(); byLoc = new Map(); locById = new Map(); locByCode = new Map();
  s.items.forEach(i => { byId.set(i.id, i); const k = i.locId || ''; if (!byLoc.has(k)) byLoc.set(k, []); byLoc.get(k).push(i); });
  s.locations.forEach(l => { locById.set(l.id, l); if (l.code) locByCode.set(l.code, l); });
}

/* How each change looks on screen before the server confirms it. */
const LOCAL = {
  api_addItem(s, a) {
    if (s.items.some(i => i.id === a.id)) return;
    s.items.push({ id: a.id, locId: a.locId, item: a.item, description: a.description || '', qty: a.qty == null ? '' : a.qty, updated: nowText(), by: a.who,
      hint: '', tags: a.tags || '', d: Object.assign({}, a.d || {}, { status: 'NOT PHYSICALLY PRESENT' }), photoIds: [], localPhotos: (a.photos || []).map(p => 'data:' + (p.mime || 'image/jpeg') + ';base64,' + p.data), pending: true });
  },
  api_updateItem(s, a) {
    const i = s.items.find(x => x.id === a.itemId); if (!i) return;
    if (a.item != null && String(a.item).trim()) i.item = String(a.item).trim();
    if (a.description != null) i.description = a.description;
    if (a.delta != null) i.qty = Math.max(0, (Number(i.qty) || 0) + Number(a.delta));
    else if (a.qty != null) i.qty = a.qty;
    if (a.low != null) i.low = a.low;
    if (a.d) i.d = Object.assign({}, i.d || {}, a.d);
    i.updated = nowText(); i.by = a.who; i.pending = true;
  },
  api_removeItem(s, a) { s.items = s.items.filter(i => i.id !== a.itemId); },
  api_moveItem(s, a) { const i = s.items.find(x => x.id === a.itemId); if (i) { i.locId = a.toLoc; i.hint = ''; i.updated = nowText(); i.pending = true;
    i.d = Object.assign({}, i.d || {}, a.scanned ? { status: 'PHYSICALLY PRESENT', entered_at: nowText(), entered_by: a.who } : { status: 'NOT PHYSICALLY PRESENT' }); } },
  api_enterItem(s, a) { const i = s.items.find(x => x.id === a.itemId); if (i && i.locId === a.locId) { i.d = Object.assign({}, i.d || {}, { status: 'PHYSICALLY PRESENT', entered_at: nowText(), entered_by: a.who }); i.pending = true; } },
  api_markPrinted(s, a) { (a.ids || []).forEach(id => { const i = s.items.find(x => x.id === id); if (i) i.d = Object.assign({}, i.d || {}, { printed_at: nowText(), printed_by: a.who }); }); },
  api_setTags(s, a) { const i = s.items.find(x => x.id === a.itemId); if (i) i.tags = a.tags || ''; },
  api_auditCheck(s, a) {
    Object.keys(a.qty || {}).forEach(id => { const i = s.items.find(x => x.id === id); if (i) { i.qty = a.qty[id]; i.pending = true; } });
    s.items = s.items.filter(i => (a.missing || []).indexOf(i.id) < 0);
    markChecked(s, a);
  },
  api_applyCheck(s, a, q) {
    Object.keys(a.qty || {}).forEach(id => { const i = s.items.find(x => x.id === id); if (i) { i.qty = a.qty[id]; i.pending = true; } });
    (a.add || []).forEach((x, k) => s.items.push({ id: 'T' + q.op + k, locId: a.locId, item: x.name, description: 'Found by camera check', qty: x.count, updated: nowText(), by: a.who, photoIds: [], tags: '', pending: true }));
    markChecked(s, a);
  }
};
function markChecked(s, a) {
  if (!s.audit) return;
  const n = Object.keys(a.qty || {}).length + (a.missing || []).length;
  s.audit = Object.assign({}, s.audit, { last: Object.assign({}, s.audit.last, { [a.locId]: { date: nowText(), who: a.who, result: n ? '✏️ Fixed ' + n : '✅ All correct' } }) });
}

const clone = o => (typeof structuredClone === 'function' ? structuredClone(o) : JSON.parse(JSON.stringify(o)));
function recompute() {
  const s = base ? clone(base) : blank();
  queue.forEach(q => { const f = LOCAL[q.fn]; if (f) try { f(s, q.args[0] || {}, q); } catch (e) { console.warn(e); } });
  reindex(s); D = s;
  dataSubs.forEach(f => { try { f(D); } catch (e) { console.error(e); } });
}

/* ---------- server answers ---------- */
function upsert(list, rows) { rows.forEach(r => { const k = list.findIndex(x => x.id === r.id); if (k >= 0) list[k] = r; else list.push(r); }); }
function absorb(r) {
  if (!r || !base) return;
  if (r.data && r.data.items) r = Object.assign({}, r.data, { status: r.status });          // older server: {data, status}
  if (r.items && r.locations) { base = Object.assign(base, r, { hash: '' }); }               // older server: the whole inventory
  if (r.patch) {
    upsert(base.items, r.patch.items || []);
    const gone = new Set(r.patch.removed || []);
    if (gone.size) base.items = base.items.filter(i => !gone.has(i.id));
    upsert(base.locations, r.patch.locs || []);
    base.hash = '';                                                                             // the next refresh fetches everything once
  }
  if (r.status && r.status.weekStart) base.audit = r.status;
}
const save = () => kv.set('base', base);
const saveQueue = () => kv.set('queue', queue);

/* ---------- start ---------- */
export async function init() {
  const [b, q] = await Promise.all([kv.get('base'), kv.get('queue')]);
  queue = Array.isArray(q) ? q : [];
  if (b && b.locations) { base = b; status.fromCache = true; status.ready = true; recompute(); }
  window.addEventListener('online', () => { status.online = true; emitStatus(); flush(); });
  window.addEventListener('offline', () => { status.online = false; emitStatus(); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && Date.now() - status.lastSync > 30000) refresh().catch(() => {}); });
  setInterval(() => { if (document.visibilityState === 'visible' && Date.now() - status.lastSync > 110000) refresh().catch(() => {}); }, 30000);
  const first = refresh();
  if (queue.length) flush();
  if (!status.ready) await first;          // first time on this phone: nothing saved yet, so wait for the sheet
  else first.catch(() => {});
}

let refreshing = null;
/** Gets the latest copy from the sheet (only if something changed). */
export function refresh() {
  if (refreshing) return refreshing;
  if (flushing) return Promise.resolve();            // after the saves finish
  refreshing = (async () => {
    try {
      const r = await call('api_bootstrap', [{ have: base && base.hash }], { timeout: 40000 });
      if (!r.same) {
        const next = Object.assign(blank(), r);
        if (!next.audit) next.audit = await call('api_auditStatus').catch(() => (base && base.audit) || null);   // older server
        base = next; save();
      }
      status.online = true; status.lastSync = Date.now(); status.fromCache = false; status.ready = true;
      if (!r.same) recompute();
      emitStatus();
    } catch (e) {
      if (e instanceof NetError) status.online = false;
      emitStatus();
      throw e;
    } finally { refreshing = null; }
  })();
  return refreshing;
}

/* ---------- changes ---------- */
/** Shows a change right away and saves it in the background. Returns the queued change. */
export function change(fn, args) {
  const q = { op: opId(), fn, args: [args], at: Date.now() };
  queue.push(q); saveQueue(); recompute(); emitStatus(); flush();
  return q;
}

/** +/- taps on a count: quick taps are merged into one save, and sent as "add n" so two people tapping at once both count. */
export function bump(itemId, delta, who) {
  const last = queue[queue.length - 1];
  const cur = item(itemId), next = Math.max(0, (Number(cur && cur.qty) || 0) + delta);
  if (last && last !== inflight && last.fn === 'api_updateItem' && last.args[0].itemId === itemId && last.args[0].delta != null) {
    last.args[0].delta += delta; last.args[0].qty = next;           // qty is for servers that don't know delta yet
    saveQueue(); recompute(); scheduleFlush(800);
    return last;
  }
  const q = { op: opId(), fn: 'api_updateItem', args: [{ itemId, delta, qty: next, who }], at: Date.now() };
  queue.push(q); saveQueue(); recompute(); emitStatus(); scheduleFlush(800);
  return q;
}

let flushing = false, retryT = null, waitT = null, backoff = 0;
function scheduleFlush(ms) { clearTimeout(waitT); waitT = setTimeout(flush, ms); }

/** Sends waiting changes one by one. No signal: they wait and go when it's back. */
export async function flush() {
  clearTimeout(waitT);
  if (flushing || !queue.length) return;
  flushing = true; status.syncing = true; emitStatus();
  let refused = false;
  try {
    while (queue.length) {
      const q = queue[0]; inflight = q;
      const heavy = (q.args[0] && q.args[0].photos && q.args[0].photos.length);
      try {
        const r = await call(q.fn, q.args, { op: q.op, timeout: heavy ? 120000 : 40000 });
        if (queue[0] === q) queue.shift();
        absorb(r);
        backoff = 0; status.online = true;
      } catch (e) {
        if (e instanceof PinError) break;                           // waits for the PIN, then flush() again
        if (e instanceof NetError) {
          status.online = false;
          backoff = Math.min(60000, backoff ? backoff * 2 : 3000);
          clearTimeout(retryT); retryT = setTimeout(flush, backoff);
          break;
        }
        if (queue[0] === q) queue.shift();                         // the server refused it: drop it and say why
        refused = true;
        emitError(e.message);
      } finally { inflight = null; }
      save(); saveQueue(); recompute(); emitStatus();
    }
  } finally {
    flushing = false; status.syncing = false; emitStatus();
  }
  if (refused || !queue.length) refresh().catch(() => {});
}

/** For things that need the server's answer first (new drawer codes, photos, the lens). */
export async function now(fn, args, opts) {
  const r = await call(fn, args, Object.assign({ op: opId() }, opts || {}));
  if (r && (r.patch || r.items || r.data || r.status)) { absorb(r); save(); recompute(); }
  return r;
}

/* Small shared helpers: DOM, text, ids, item icons, needle gauges. */

export const $ = id => document.getElementById(id);
export const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

export function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

/** I + 10 hex characters, the same shape the server uses, so items made offline keep their id. */
export function newItemId() {
  const b = new Uint8Array(5); crypto.getRandomValues(b);
  return 'I' + Array.from(b, x => x.toString(16).padStart(2, '0')).join('').toUpperCase();
}
export function opId() {
  const b = new Uint8Array(8); crypto.getRandomValues(b);
  return Array.from(b, x => x.toString(36)).join('').slice(0, 16) + Date.now().toString(36);
}

export function nowText() {
  const d = new Date(), p = n => String(n).padStart(2, '0');
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
}
export function niceDate(s) {
  const d = new Date(String(s).slice(0, 10) + 'T12:00:00');
  return isNaN(d) ? String(s || '') : d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
}
export function greet() { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'; }
export function plural(n, one, many) { return n + ' ' + (n === 1 ? one : (many || one + 's')); }
export const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };

/* ---------- names of drawers and shelves ---------- */
export const shortN = l => String(l.name).split(' · ')[0];
export const labelOf = l => String(l.name).split(' · ')[1] || '';
export const num = l => shortN(l).replace(/^(Drawer|Shelf)\s*/, '');
export const areaShort = a => String(a || '').replace(/^Lab\s+/i, '');
/** Text under the printed QR, e.g. "Drawer A_Aisle1". */
export function labelName(l) { const a = areaShort(l.area).replace(/\s+/g, ''); return shortN(l) + (a && !/^shelves$/i.test(a) ? '_' + a : ''); }

/* ---------- photos (the server sends Drive file ids; links are built here) ---------- */
export const thumb = (id, w) => /^data:|^blob:|^https?:/.test(id) ? id : 'https://drive.google.com/thumbnail?id=' + encodeURIComponent(id) + '&sz=w' + (w || 400);
export const itemPhoto = (i, w) => (i.localPhotos && i.localPhotos[0]) || (i.photoIds && i.photoIds[0] ? thumb(i.photoIds[0], w) : '');
export const locPhoto = (l, w) => l.photoIds && l.photoIds[0] ? thumb(l.photoIds[0], w) : '';

/* ---------- needles: hub colour <-> gauge ---------- */
export const GAUGE_HEX = { '14G': '#9fd89f', '16G': '#ffffff', '18G': '#f9a8c9', '19G': '#f5e6c8', '20G': '#fde047', '21G': '#15803d', '22G': '#111827', '23G': '#1d4ed8', '24G': '#7c3aed', '25G': '#f97316', '26G': '#7c4a1e', '27G': '#9ca3af', '30G': '#fde047' };
export const COLOUR_GAUGE = { pink: '18g', yellow: '20g', green: '21g', black: '22g', blue: '23g', purple: '24g', orange: '25g', brown: '26g', grey: '27g', gray: '27g', white: '16g', cream: '19g', red: '29g' };
export function gaugeOf(t) { const m = String(t || '').match(/\b(\d{2})\s?G\b/i); return m ? m[1] + 'G' : ''; }
export function needleDot(text, size) {
  const g = gaugeOf(text);
  return g && GAUGE_HEX[g] ? '<span class="needle" style="background:' + GAUGE_HEX[g] + (size ? ';width:' + size + 'px;height:' + size + 'px' : '') + '"></span>' : '';
}

/* ---------- an emoji for any item, from its name ---------- */
const ICONS = [[/needle/, '📍'], [/syringe/, '💉'], [/tip/, '🔺'], [/pipet/, '🧪'], [/glove/, '🧤'], [/plate|well/, '🧇'], [/dish|petri/, '🥏'], [/flask/, '⚗️'], [/tube|eppendorf|conical|vial|falcon/, '🧫'],
  [/bottle|ethanol|water|chemical|acetonitrile|xylene|rnase|buffer/, '🧴'], [/box/, '📦'], [/tape|foil|label|paper|folder|book|stationery/, '📎'], [/tray/, '🍱'], [/forcep|punch|scalpel|scissor/, '✂️'],
  [/cord|power|regulator|cable/, '🔌'], [/filter|strainer|stericup/, '🧻'], [/bag/, '🛍️'], [/wipe|tissue|kimtech/, '🧻'], [/cage|mice|mouse/, '🐭'], [/scale|ph /, '⚖️'], [/first aid/, '🩹'],
  [/sanitizer|soap|dispenser/, '🧼'], [/ice/, '🧊'], [/rotor|centrifuge/, '🌀'], [/stand|rack/, '🗜️'], [/slide|cassette|casette|biopsy/, '🔬']];
export function icon(n) { const t = String(n || '').toLowerCase(); for (const [re, e] of ICONS) if (re.test(t)) return e; return '📦'; }

export function tagChips(t) {
  if (!t) return '';
  return String(t).split(/;\s*/).filter(x => x && !/^keywords:/i.test(x)).slice(0, 4)
    .map(x => '<span class="tag">' + esc(x.replace(/^(category|color|size|gauge|material|brand):\s*/i, '')) + '</span>').join('');
}

/** Loads a script from a CDN once. */
const loaded = {};
export function loadScript(src) {
  return loaded[src] || (loaded[src] = new Promise((ok, bad) => {
    const s = document.createElement('script'); s.src = src; s.onload = ok;
    s.onerror = () => { delete loaded[src]; bad(new Error('Could not load a part of the app. Check your internet.')); };
    document.head.appendChild(s);
  }));
}

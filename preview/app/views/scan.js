/* "Scan new items": unpacking a delivery.
   1. Two photos per item (front, then the back/side label). The lens reads every field it can see.
   2. The lab's own records are searched by catalog # / lot # / name (Items, Barcodes, SUPPLY_SHEET) to fill the gaps,
      e.g. sterility, DNase/RNase free, individually wrapped, CAS, MW. 🔎 beside Catalog/Lot searches again after an edit.
   3. You check every field, then Save. Room-temperature items wait in "To place" until you scan the drawer's QR label,
      so the inventory says where the item really is. Cold items go to SUPPLY_SHEET, and the Data Matrix gives them a box.
   If the lab already has it, it adds to that item instead of making a copy. */
import { $, $$, esc, icon, newItemId, shortN, areaShort, locPhoto, itemPhoto } from '../util.js';
import { D, loc, item, change, bump, refresh } from '../store.js';
import { route, frame, main, act, go, busy, toast, fail, needName, WHO, sheet, closeSheet } from '../ui.js';
import { call } from '../api.js';
import { takePhoto, prepPhoto, img64, scanLabel } from '../camera.js';
import { tip } from './tips.js';
import { pickLocation } from './picker.js';
import { notPresent, enterAt } from './physical.js';
import { thumbHtml } from './parts.js';
import { openItem } from './loc.js';

let S = null;          // this unpacking session: {spot, done: [], cur}
const COLD = ['4C', '-20C', '-80C'];
const tempLabel = s => (s === 'Room' ? '🏠 Room' : '❄️ ' + s.replace('C', '°C').replace('-', '−'));
const FIELDS = [['supplier', 'Supplier'], ['cat_no', 'Catalog No.'], ['model_no', 'Model No.'], ['lot_no', 'Lot No.'], ['batch_no', 'Batch No.'], ['cas_no', 'CAS No.'],
  ['mol_wt', 'Mol. Wt'], ['amount', 'Amount'], ['purity', 'Purity'], ['expiry', 'Expiry'], ['sample_type', 'Sample type']];
const FLAGS = [['sterile', 'Sterile'], ['dnase_free', 'DNase/RNase free'], ['wrapped', 'Individually wrapped'], ['tc_treated', 'TC treated']];
const yn = v => (/^(y|yes|true)$/i.test(String(v || '')) ? 'Yes' : /^(n|no|false)$/i.test(String(v || '')) ? 'No' : '');

/** Items added but NOT PHYSICALLY PRESENT yet (assigned to a spot, waiting to be scanned in). */
export const waiting = () => D.items.filter(notPresent);
const targetOf = i => i.locId;

function startView() {
  if (!S) S = { spot: '', done: [], cur: null };
  frame('add', 'Add a new item', 1);
  if (S.cur) return review();
  const l = loc(S.spot), w = waiting();
  main(tip('start', 'New here? Adding an item takes about a minute. The app does the reading and typing for you.') +
    '<div class="howto"><div class="hs"><span>1</span><div><b>Take 2 photos</b><small>The whole item, then its label</small></div></div>' +
    '<div class="hs"><span>2</span><div><b>Check 4 things</b><small>Name, how many, where it goes, sterile &amp; co.</small></div></div>' +
    '<div class="hs"><span>3</span><div><b>Put it away</b><small>Print its QR, stick it on, scan the drawer then the item</small></div></div></div>' +
    (l ? '<div class="opt on">' + thumbHtml(locPhoto(l), '🗄') + '<div style="text-align:left"><b>Going into ' + esc(shortN(l)) + '</b><div class="muted small">' + esc(areaShort(l.area)) + ' · <a href="#" data-act="scSpot" data-v="">let the app choose instead</a></div></div></div>' : '') +
    '<button class="bigbtn" data-act="scShot">📷 Start: take photo 1</button>' +
    '<div class="row" style="margin-top:8px"><button class="sec" data-act="typeHere" data-loc="' + esc(S.spot) + '">✎ No photos? Type it in</button>' +
    (l ? '' : '<button class="sec" data-act="scChoose">📍 All into one drawer</button>') + '</div>' +
    (w.length ? '<button class="todo1 warn" style="margin-top:14px" data-go="#/inbox"><span class="e">📥</span><span class="t"><b>' + w.length + ' item' + (w.length > 1 ? 's' : '') + ' waiting to be put away</b><span>Tap one to print its label and place it</span></span><span class="n">›</span></button>' : '') +
    doneList());
}
function placeBanner(w) {
  const by = {}; w.forEach(i => { (by[targetOf(i)] = by[targetOf(i)] || []).push(i); });
  return '<div class="placebox"><b>⛔ ' + w.length + ' item' + (w.length > 1 ? 's' : '') + ' NOT PHYSICALLY PRESENT yet</b>' +
    Object.keys(by).map(id => { const l = loc(id); return '<div class="placerow"><div><b>' + esc(l ? l.name.split(' · ')[0] + (l.area ? ' · ' + areaShort(l.area) : '') : id) + '</b><div class="muted small">' + by[id].map(i => esc(i.item)).join(', ') + '</div></div>' +
      '<button class="sm" data-act="placeScan" data-loc="' + esc(id) + '">⌗ Scan its label</button></div>'; }).join('') + '</div>';
}
function doneList() {
  if (!S.done.length) return '';
  return '<div class="sect"><span>Saved this time</span><span>' + S.done.length + '</span></div>' + S.done.slice().reverse().map(d =>
    '<div class="card flexrow"><span style="font-size:22px">' + icon(d.name) + '</span><div style="flex:1;min-width:0"><b>' + esc(d.name) + '</b><div class="muted small">' + esc(d.where) + '</div></div>' + (d.id && item(d.id) && notPresent(item(d.id)) ? '<button class="sm" data-go="#/place/' + esc(d.id) + '">Put away</button>' : '<span class="pill">' + esc(d.qty) + '</span>') + '</div>').join('');
}
act('scSpot', d => { S.spot = d.v; startView(); });
act('scChoose', () => pickLocation('Where are they all going?', null, id => { S.spot = id; startView(); }));
act('scShot', () => shoot());
act('scSkip', () => { S.cur = null; shoot(); });

/* ---------- two photos -> the lens -> the lab's own records ---------- */
/** "📷 Add here" in a drawer: photos, with that drawer already chosen. */
export function scanAt(locId) { S = { spot: locId || '', done: [], cur: null }; shoot(); }
/** "✎ Type it in": the same review screen with nothing filled. Typing a name, catalog, model or lot looks it up. */
export function typeNew(locId) {
  if (!S) S = { spot: '', done: [], cur: null };
  if (locId) S.spot = locId;
  S.cur = { r: {}, photos: [], name: '', qty: 1, storage: 'Room', spot: S.spot || locId || '', match: null, d: { supplier: '', cat_no: '', model_no: '', lot_no: '', batch_no: '', cas_no: '', mol_wt: '', amount: '', purity: '', expiry: '', sample_type: '', sterile: '', dnase_free: '', wrapped: '', tc_treated: '', cap: '', properties: '', comment: '' }, from: {}, lookup: null, typed: true, showMore: true };
  if (location.hash !== '#/add/scan') go('#/add/scan'); else review();
}
act('scanHere', d => scanAt(d.loc));
act('typeHere', d => typeNew(d.loc));
act('scPhotos', () => { const c = S.cur; keepAll(); S.spot = c.spot || S.spot; S.cur = null; shoot(); });
/* typing in a name, catalog, model or lot number looks it up (the lab's records, then the web) */
document.addEventListener('change', e => {
  if (!S || !S.cur || location.hash !== '#/add/scan') return;
  const id = e.target.id;
  if (id === 'scName' || id === 'd_cat_no' || id === 'd_model_no' || id === 'd_lot_no') { keepAll(); lookup(); }
});

/** From the one Scan camera: the photo just taken is photo 1 of a new item. */
export function addFromPhoto(file) {
  if (!S) S = { spot: '', done: [], cur: null };
  shoot(file);
}
function shoot(first) {
  if (!D.aiEnabled) return toast('Turn on AI first (setup step 5) to scan items');
  let p1;
  (first ? Promise.resolve(first) : takePhoto('PHOTO 1 of 2 · The whole item: fit all of it in the picture')).then(prepPhoto).then(p => {
    p1 = p;
    return new Promise(ok => {
      sheet('<h3>Photo 2 of 2: the label</h3><div class="ph2"><span>🏷</span><p>Turn the item so the <b>small print</b> faces you: catalog no., lot, expiry, "sterile"… Get close (a hand away) and hold still.</p></div>' +
        '<button class="full green" id="p2Take">📷 Take photo 2</button><div class="gap8"></div><button class="sec full" id="p2Skip">Skip: there is no other label</button>', { onClose: () => { if (!taking) ok(null); } });
      let taking = false;
      $('p2Take').onclick = () => { taking = true; closeSheet(); takePhoto('PHOTO 2 of 2 · The label: close up, flat, no glare').then(prepPhoto).then(ok, () => ok(null)); };
      $('p2Skip').onclick = () => closeSheet();
    });
  }).then(p2 => {
    busy(true, 'The AI is reading your photos… (about 10 seconds)');
    const imgs = [img64(p1.full)];
    if (p2) imgs.push(img64(p2.full)); else if (p1.crop) imgs.push(img64(p1.crop));
    if (p2 && p2.crop) imgs.push(img64(p2.crop));
    return call('api_lens', { images: imgs, barcode: p1.barcode || (p2 && p2.barcode) || '' }, { timeout: 90000, ai: true }).then(r => {
      busy(false);
      const cold = COLD.indexOf(r.storage) >= 0 ? r.storage : 'Room';
      let spot = S.spot, spotWhy = '';
      if (!spot && cold === 'Room' && r.suggest && r.suggest.dry) { const t = r.suggest.dry.find(x => loc(x.locId)); if (t) { spot = t.locId; spotWhy = 'suggested' + (t.why ? ': ' + t.why : ''); } }
      const d = { supplier: r.company || r.brand || '', cat_no: r.cat_no || '', lot_no: r.lot_no || '', batch_no: r.batch_no || '', cas_no: r.cas_no || '', mol_wt: r.mol_wt || '',
        amount: r.amount || '', purity: r.purity || '', expiry: r.expiry || '', sample_type: r.sample_type || r.type || '', sterile: yn(r.sterile), dnase_free: yn(r.dnase_free), wrapped: yn(r.wrapped), model_no: r.model_no || '', tc_treated: yn(r.tc_treated), cap: /vent/i.test(r.cap || '') ? 'Vented' : /plug/i.test(r.cap || '') ? 'Plug seal' : '',
        properties: [].concat(r.properties || []).join(', '), comment: '' };
      S.cur = { r, photos: [p1.full].concat(p2 ? [p2.full] : []), name: r.name || '', qty: Number(r.count) || 1, storage: cold, spot, spotWhy, match: null, d, from: {}, lookup: null };
      if (location.hash !== '#/add/scan') go('#/add/scan'); else review();
      lookup();
    });
  }).catch(fail);
}

/** Searches the lab's own records (by lot, catalog # or name) and fills only the fields that are still empty. */
function lookup(force) {
  const c = S.cur; if (!c) return;
  keepAll();
  c.lookup = 'busy'; paintLookup();
  const seq = c.seq = (c.seq || 0) + 1;   // only the newest answer counts (typing fast sends several)
  call('api_lookupProduct', { cat: c.d.cat_no || c.d.model_no, lot: c.d.lot_no, name: c.name }).then(res => {
    if (S.cur !== c || c.seq !== seq) return;
    if (location.hash === '#/add/scan') keepAll();   // keep what was typed while it searched
    c.lookup = res;
    Object.keys(res.fields || {}).forEach(k => {
      if (k === 'name') { if (!c.name) c.name = res.fields.name; return; }
      if (k in c.d && (!c.d[k] || force && !c.edited?.[k])) { c.d[k] = res.fields[k]; c.from[k] = 1; }
    });
    if (location.hash === '#/add/scan') review();
    return webLookup(c, force, seq);
  }).catch(() => { c.lookup = { found: false, sources: [], error: true }; paintLookup(); });
}
/** Still missing sterility, DNase/RNase, TC treated, cap…? Look the product up on the manufacturer's / supplier's pages. */
const WEBK = ['supplier', 'cat_no', 'model_no', 'sterile', 'dnase_free', 'tc_treated', 'cap', 'wrapped', 'amount', 'sample_type', 'properties'];
function webLookup(c, force, seq) {
  if (!D.aiEnabled || S.cur !== c || c.seq !== seq) return;
  if (!(c.d.cat_no || c.d.model_no || (c.name || '').length > 5)) return;
  if (!force && !WEBK.some(k => !c.d[k])) return;
  c.web = 'busy'; paintLookup();
  return call('api_lookupWeb', { name: c.name, brand: c.d.supplier, cat: c.d.cat_no, model: c.d.model_no, lot: c.d.lot_no }, { timeout: 60000, ai: true }).then(res => {
    if (S.cur !== c || c.seq !== seq) return;
    if (location.hash === '#/add/scan') keepAll();
    c.web = res;
    Object.keys(res.fields || {}).forEach(k => {
      if (k === 'name') { if (!c.name) c.name = res.fields.name; return; }
      if (WEBK.indexOf(k) >= 0 && !c.d[k] && !(c.edited || {})[k]) { c.d[k] = res.fields[k]; c.from[k] = 'web'; }
    });
    if (location.hash === '#/add/scan') review();
  }).catch(() => { if (c.seq === seq) { c.web = { found: false, error: true }; paintLookup(); } });
}
function paintLookup() {
  const el = $('lkMsg'), c = S.cur; if (!el || !c) return;
  const r = c.lookup;
  el.innerHTML = r === 'busy' ? '🔎 Searching the lab\'s records…' : !r ? '' : r.error ? 'Could not search the lab\'s records right now.' :
    r.found ? '✅ Filled from the lab\'s records: <b>' + r.sources.map(esc).join(', ') + '</b>. Highlighted fields came from there.' : 'Not in the lab\'s records yet. This scan will add it, so next time it fills in by itself.';
  const w = c.web;
  if (w) el.innerHTML += '<div style="margin-top:6px">' + (w === 'busy' ? '🌐 Looking it up on the manufacturer\'s and suppliers\' pages…' : w.error ? '🌐 Could not look it up online right now.' :
    w.found ? '🌐 Filled from the web' + (w.match === 'similar' ? ' (a <b>similar</b> product, please check)' : '') + ': ' + (w.sources || []).slice(0, 2).map(s => '<a href="' + esc(s.uri) + '" target="_blank" rel="noopener">' + esc(s.title || 'source') + '</a>').join(', ') + '. Fields marked 🌐 came from there.' : '🌐 Nothing more found online for this catalog / model number.') + '</div>';
}

const TEMPS = [['Room', '🏠', 'Room temperature', 'Drawers & shelves'], ['4C', '🧊', 'Fridge', '4 °C'], ['-20C', '❄️', 'Freezer', '−20 °C'], ['-80C', '🥶', 'Deep freezer', '−80 °C']];
function review() {
  const c = S.cur, r = c.r, l = loc(c.spot);
  const ms = (r.matches || []).map(m => item(m.id)).filter(Boolean).slice(0, 2);
  frame('add', c.typed ? 'Add new item' : 'Check and save', 1);
  const gs = (r.guesses || []).map(g => g.name).filter(n => n && n !== c.name).slice(0, 3);
  const gconf = n => { const g = (r.guesses || []).find(x => x.name === n); return g && g.confidence != null ? Math.round(Number(g.confidence)) : null; };
  const top = c.photos.length ? (gconf(c.name) != null ? gconf(c.name) : ({ high: 90, medium: 70, low: 40 })[r.confidence] || null) : null;
  const mconf = id => { const m = (r.matches || []).find(x => x.id === id); return m && m.confidence != null ? Math.round(m.confidence) : null; };
  const confPill = p => '<span class="conf ' + (p >= 80 ? 'hi' : p >= 50 ? 'mid' : 'lo') + '">' + p + '%</span>';
  const filled = FIELDS.filter(([k]) => c.d[k]).length + FLAGS.filter(([k]) => c.d[k]).length;
  const aiTemp = COLD.indexOf(r.storage) >= 0 ? r.storage : (c.photos.length ? 'Room' : '');
  const dup = ms.length && !c.match && !c.notDup;
  main((c.photos.length ? tip('review', 'The AI filled this in from your photos. Just check the 4 questions below (name, how many, where, properties) and tap Save. The details at the bottom are optional.') : '') +
    (c.photos.length ? '<div class="scanrev2">' + c.photos.map(p => '<img src="' + p + '" alt="">').join('') + '</div>' :
      (D.aiEnabled ? '<button class="bigbtn" data-act="scPhotos">📷 Take 2 photos: the AI fills this in</button><p class="muted small">Or type the name below. The app looks it up in the lab\'s records and online.</p>' : '')) +
    /* the lab may already have it */
    (ms.length ? '<div class="dupq' + (c.match ? ' yes' : c.notDup ? ' no' : '') + '"><b>' + (c.match ? '✓ Adding to the one the lab already has' : c.notDup ? '✓ Saving it as a new item' : 'Does the lab already have this?') + '</b>' +
      (c.notDup ? '' : ms.map(i => { const il = loc(i.locId), ph = itemPhoto(i, 200); if (c.match && c.match !== i.id) return ''; return '<div class="dup1">' + (ph ? '<img src="' + esc(ph) + '" alt="">' : '<span class="e">' + icon(i.item) + '</span>') +
        '<div style="min-width:0;flex:1"><b>' + esc(i.item) + '</b>' + (mconf(i.id) != null ? ' ' + confPill(mconf(i.id)) + '<span class="muted small"> match</span>' : '') + '<div class="muted small">' + esc(il ? shortN(il) + ' · ' + areaShort(il.area) : 'No spot yet') + ' · ' + esc(i.qty === '' ? 'not counted' : i.qty + ' there now') + '</div></div>' +
        (c.match ? '' : '<button class="green sm" data-act="scMatch" data-id="' + esc(i.id) + '">Same thing</button>') + '</div>'; }).join('')) +
      (c.match ? '<button class="sec sm" data-act="scMatch" data-id="">No, it\'s different</button>' : c.notDup ? '<button class="sec sm" data-act="scDupUndo">Show the lab\'s similar items again</button>' : '<button class="sec full" data-act="scNotDup">No, this is a different item</button>') + '</div>' : '') +
    /* 1 · what is it */
    (c.match ? '' :
      '<div class="q3"><div class="qn">1</div><div class="qb"><label for="scName">What is it?' + (top != null && c.name ? ' <span class="aisure">🤖 AI is ' + confPill(top) + ' sure' + (top < 60 ? ': please check' : '') + '</span>' : '') + '</label><input id="scName" value="' + esc(c.name) + '" placeholder="e.g. 2 ml serological pipettes">' +
      (gs.length ? '<div class="chips">' + gs.map(g => '<button type="button" data-act="scName" data-n="' + esc(g) + '">' + esc(g) + (gconf(g) != null ? ' ' + confPill(gconf(g)) : '') + '</button>').join('') + '</div>' : '') + '</div></div>') +
    /* 2 · how many */
    '<div class="q3"><div class="qn">' + (c.match ? '1' : '2') + '</div><div class="qb"><label for="scQ">How many' + (c.match ? ' are you adding' : '') + '?</label><div class="muted small">Count them the way people take them: boxes, packs or bottles.</div>' +
      '<div class="stepper"><button data-act="scQty" data-d="-1" aria-label="One less">−</button><input id="scQ" class="qtyin" type="number" inputmode="numeric" min="0" step="1" value="' + c.qty + '" aria-label="How many: type a number"><button data-act="scQty" data-d="1" aria-label="One more">＋</button></div></div></div>' +
    /* 3 · where */
    (c.match ? '' :
      '<div class="q3"><div class="qn">3</div><div class="qb"><label>Where does it go?</label>' +
      '<div class="temps">' + TEMPS.map(([v, e, t, sub]) => '<button type="button" data-act="scTemp" data-s="' + v + '" class="tmp' + (v === c.storage ? ' on' : '') + '"><span class="e">' + e + '</span><b>' + t + '</b><small>' + sub + (aiTemp === v ? ' · AI pick' : '') + '</small></button>').join('') + '</div>' +
      (c.storage === 'Room'
        ? (l ? '<div class="spotpick"><span class="e">' + (l.type === 'Shelf' ? '📚' : '🗄') + '</span><div style="flex:1;min-width:0"><b>' + esc(shortN(l)) + '</b><div class="muted small">' + esc(areaShort(l.area)) + (l.code ? ' · label ' + esc(l.code) : '') + (c.spotWhy ? ' · ' + esc(c.spotWhy.length > 70 ? c.spotWhy.slice(0, 68) + '…' : c.spotWhy) : '') + '</div></div><button class="sec sm" data-act="scWhere">Change</button></div>'
            : '<div class="hint">Choose a drawer or shelf.</div>') +
          '<div class="row" style="margin-top:8px"><button class="sec sm" data-act="scSpotScan">⌗ Scan the drawer in front of me</button><button class="sec sm" data-act="scWhere">📍 Pick from a list</button></div>' +
          sugHtml(c)
        : '<div class="hint">It goes to the lab\'s cold storage list (SUPPLY_SHEET), and the Data Matrix gives it a box position.</div>') +
      '</div></div>') +
    /* 4 · properties: always shown */
    (c.match ? '' :
      '<div class="q3"><div class="qn">4</div><div class="qb"><label>Properties</label><div class="muted small">' + (c.photos.length ? 'Filled by the AI, the lab\'s records and the web. Tap to correct. ? = not sure.' : 'Tap Yes or No. ? = not sure.') + '</div>' +
      FLAGS.map(([k, lab]) => '<div class="flag"><span>' + lab + (c.from[k] ? ' <small class="fromtag">' + (c.from[k] === 'web' ? '🌐 from the web' : 'from records') + '</small>' : '') + '</span><div class="seg3">' + ['Yes', 'No', ''].map(v => '<button type="button" data-act="scFlag" data-k="' + k + '" data-v="' + v + '" class="' + (c.d[k] === v ? 'on' : '') + '">' + (v || '?') + '</button>').join('') + '</div></div>').join('') +
      '<div class="flag"><span>Cap' + (c.from.cap ? ' <small class="fromtag">' + (c.from.cap === 'web' ? '🌐 from the web' : 'from records') + '</small>' : '') + '</span><div class="seg3">' + [['Plug seal', 'Plug'], ['Vented', 'Vented'], ['', '?']].map(([v, t]) => '<button type="button" data-act="scFlag" data-k="cap" data-v="' + v + '" class="' + ((c.d.cap || '') === v ? 'on' : '') + '">' + t + '</button>').join('') + '</div></div>' + '</div></div>') +
    /* optional details */
    (c.match ? '' :
      '<details class="more"' + (c.showMore ? ' open' : '') + '><summary data-act="scMore">➕ More details (optional) <span class="muted small">' + (filled ? 'the AI filled ' + filled : 'catalog, lot, expiry…') + '</span></summary>' +
      '<div class="lk" id="lkMsg"></div>' +
      '<div class="dgrid">' + FIELDS.map(([k, lab]) => '<div class="df' + (c.d[k] ? (c.from[k] ? ' from' : '') : ' miss') + '"><label for="d_' + k + '">' + lab + (c.from[k] === 'web' ? ' 🌐' : '') + '</label><div class="dfin"><input id="d_' + k + '" data-k="' + k + '" value="' + esc(c.d[k]) + '" placeholder="not visible"' + (k === 'expiry' ? ' inputmode="numeric"' : '') + '>' +
        (k === 'cat_no' || k === 'model_no' || k === 'lot_no' ? '<button type="button" class="lkbtn" data-act="scLookup" aria-label="Search the lab\'s records by ' + lab + '">🔎</button>' : '') + '</div></div>').join('') + '</div>' +
      '<label for="d_properties">Other properties</label><input id="d_properties" data-k="properties" value="' + esc(c.d.properties) + '" placeholder="e.g. Non-pyrogenic, Low retention, Filtered">' +
      '<label for="d_comment">Comment</label><input id="d_comment" data-k="comment" value="' + esc(c.d.comment) + '" placeholder="optional"></details>') +
    '<button class="bigbtn green" style="margin-top:14px" data-act="scSave">✓ Save' + (c.match ? ' (add ' + c.qty + ')' : '') + '</button>' +
    '<button class="linkbtn" data-act="scSkip">Skip this item</button>' + doneList());
  paintLookup();
}
act('scMore', (d, el) => { const det = el.closest('details'); det.open = !det.open; if (S && S.cur) S.cur.showMore = det.open; });
act('scNotDup', () => { keepAll(); S.cur.notDup = true; S.cur.match = null; review(); });
act('scDupUndo', () => { keepAll(); S.cur.notDup = false; review(); });
/* standing at the drawer: scan its label to choose it */
act('scSpotScan', () => { keepAll(); scanLabel(id => { if (!S || !S.cur) return; S.cur.spot = id; S.cur.spotWhy = 'scanned'; S.cur.storage = 'Room'; review(); toast('📍 ' + shortN(loc(id))); }); });
/** Spots whose description or contents match words in this item (never "recently used"). */
function sugHtml(c) {
  const s = ((c.r.suggest && c.r.suggest.dry) || []).filter(x => loc(x.locId) && x.locId !== c.spot).slice(0, 3);
  if (!s.length) return '';
  return '<div class="sugs"><div class="muted small">⭐ Other good spots (next to similar things):</div>' + s.map(x => { const l = loc(x.locId);
    return '<button class="sug1" data-act="scSug" data-id="' + esc(x.locId) + '"><b>' + esc(shortN(l)) + '</b> <span class="muted small">' + esc(areaShort(l.area)) + '</span>' +
      (x.why ? '<div class="muted small">' + esc(x.why) + '</div>' : '') + '</button>'; }).join('') + '</div>';
}
act('scSug', (d, el) => { keepAll(); S.cur.spot = d.id; const w = el.querySelector('.muted.small:last-child'); S.cur.spotWhy = 'suggested'; review(); });
function keepAll() {
  const c = S.cur; if (!c) return;
  if ($('scName')) c.name = $('scName').value.trim();
  if ($('scQ')) c.qty = Math.max(0, parseInt($('scQ').value, 10) || 0);
  $$('[data-k]', $('main')).forEach(inp => { if (inp.tagName !== 'INPUT') return; const k = inp.dataset.k, v = inp.value.trim(); if (v !== (c.d[k] || '')) { c.d[k] = v; c.edited = c.edited || {}; c.edited[k] = 1; delete c.from[k]; } });
}
act('scMatch', d => { keepAll(); S.cur.match = d.id || null; review(); });
act('scName', d => { keepAll(); S.cur.name = d.n; review(); });
act('scQty', d => { keepAll(); S.cur.qty = Math.max(0, S.cur.qty + Number(d.d)); $('scQ').value = S.cur.qty; });
act('scTemp', d => { keepAll(); S.cur.storage = d.s; review(); });
act('scFlag', d => { keepAll(); S.cur.d[d.k] = d.v; delete S.cur.from[d.k]; review(); });
act('scLookup', () => lookup(true));
act('scWhere', () => { keepAll(); pickLocation('Where does it go?', null, id => { S.cur.spot = id; S.cur.spotWhy = ''; review(); }, S.cur.name); });
act('scSave', () => save());

function save() {
  keepAll();
  const c = S.cur, r = c.r, d = c.d;
  needName(() => {
    if (c.match) {
      const i = item(c.match), il = loc(i.locId);
      bump(c.match, c.qty, WHO);
      S.done.push({ name: i.item, qty: '+' + c.qty, where: il ? shortN(il) : 'To place' });
      S.cur = null;
      // never scanned in (an old row, or no QR label yet): it is NOT PHYSICALLY PRESENT until labelled and scanned
      if (!(i.d && i.d.entered_at) && il) {
        change('api_updateItem', { itemId: i.id, who: WHO, d: { status: 'NOT PHYSICALLY PRESENT' } });
        toast('✅ Added ' + c.qty + ' to ' + i.item + '. Now: print, stick, place.');
        return openItem(i.id);
      }
      toast('✅ Added ' + c.qty + ' to ' + i.item);
      return startView();
    }
    if (!c.name) { toast('Give it a name'); return; }
    const photos = c.photos.map(img64);
    const flags = FLAGS.filter(([k]) => d[k] === 'Yes').map(([, lab]) => lab);
    const desc = [r.description, flags.join(', '), d.properties].filter(Boolean).join(' · ');
    if (c.storage === 'Room') {
      if (!c.spot) { toast('Choose where it goes'); return pickLocation('Where does it go?', null, id => { c.spot = id; review(); }, c.name); }
      const id = newItemId();
      change('api_addItem', { id, locId: c.spot, place: true, item: c.name, description: desc, qty: c.qty, photos, who: WHO, company: d.supplier, cat_no: d.cat_no, amount: d.amount, tags: r.tags || '', d, note: 'Scan new items' });
      S.done.push({ name: c.name, qty: c.qty, id, where: 'NOT PHYSICALLY PRESENT · goes in ' + shortN(loc(c.spot)) });
      S.cur = null;
      toast('✅ Saved in ' + shortN(loc(c.spot)) + '. Now: print, stick, place.');
      openItem(id);                 // straight to its drawer / shelf, its card open with the 3 steps
    } else {
      const entry = { name: c.name, qty: c.qty, where: tempLabel(c.storage) + ' · sending…' };
      S.done.push(entry);
      const cid = newItemId();
      call('api_addCold', { id: cid, d, storage: c.storage, name: c.name, company: d.supplier, cat_no: d.cat_no, lot_no: d.lot_no, amount: d.amount,
        comment: [desc, d.expiry && 'Exp ' + d.expiry, d.comment].filter(Boolean).join(' · '), kind: 'Reagent', type: d.sample_type, form: r.form || '', vials: String(c.qty),
        cas_no: d.cas_no, purity: d.purity, mol_wt: d.mol_wt, batch_no: d.batch_no, photos, who: WHO }, { timeout: 120000 })
        .then(() => refresh()).then(() => { entry.where = tempLabel(c.storage) + ' · NOT PHYSICALLY PRESENT · sent to SUPPLY_SHEET / Data Matrix'; entry.id = cid; if (location.hash === '#/add/scan' && !S.cur) startView(); }).catch(e => { entry.where = '⚠️ Not saved: ' + e.message; toast('⚠️ ' + c.name + ' was not saved: ' + e.message); });
      toast('✅ Saved ' + c.name);
      S.cur = null; startView();
    }
  });
}

/* ---------- put it away: print the label, stick it on, scan the spot, scan the item ---------- */
function placeNow(id) {
  return openItem(id);         // put-away now happens on the item's card, in its drawer / shelf
}
const PRINTED = new Set();
act('printLbl', (d, el) => { window.open(el.href, '_blank'); PRINTED.add(d.id); setTimeout(() => { if (location.hash === '#/place/' + d.id || location.hash === '#/add/scan') placeNow(d.id); }, 300); });
route('/place/([^/]+)', placeNow, { depth: 1 });
act('placeLater', () => shoot());
const afterPlace = () => (S && location.hash.indexOf('#/add/scan') === 0 ? startView() : S ? go('#/add/scan') : null);
/** From "Put it away": scan the spot's label; the right spot goes straight to scanning the item (no menu needed). */
act('placeScan', d => scanLabel(sid => {
  const want = d.loc, l = loc(want);
  if (want && sid !== want) {
    return sheet('<h3>This is ' + esc(shortN(loc(sid))) + '</h3><div class="hint">' + (d.i ? esc((item(d.i) || {}).item || 'This item') + ' is' : 'These items are') + ' assigned to <b>' + esc(shortN(l)) + '</b>. Go to ' + esc(shortN(l)) + ' and scan its label.</div>' +
      '<button class="full" data-act="placeScan" data-loc="' + esc(want) + '" data-i="' + esc(d.i || '') + '">⌗ Scan again</button>');
  }
  enterAt(sid, { expect: d.i || '', after: d.i ? afterPlace : null });
}));

act('scanNew', () => { S = { spot: '', done: [], cur: null }; go('#/add/scan'); });
route('/add/scan', startView, { depth: 1 });

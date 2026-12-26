/* "Scan new items": unpacking a delivery.
   1. Two photos per item (front, then the back/side label). The lens reads every field it can see.
   2. The lab's own records are searched by catalog # / lot # / name (Items, Barcodes, SUPPLY_SHEET) to fill the gaps,
      e.g. sterility, DNase/RNase free, individually wrapped, CAS, MW. 🔎 beside Catalog/Lot searches again after an edit.
   3. You check every field, then Save. Room-temperature items wait in "To place" until you scan the drawer's QR label,
      so the inventory says where the item really is. Cold items go to SUPPLY_SHEET, and the Data Matrix gives them a box.
   If the lab already has it, it adds to that item instead of making a copy. */
import { $, $$, esc, icon, newItemId, shortN, areaShort, locPhoto } from '../util.js';
import { D, loc, item, change, bump } from '../store.js';
import { route, frame, main, act, go, busy, toast, fail, needName, WHO, sheet, closeSheet } from '../ui.js';
import { call } from '../api.js';
import { takePhoto, prepPhoto, img64, scanLabel } from '../camera.js';
import { pickLocation } from './picker.js';
import { thumbHtml } from './parts.js';

let S = null;          // this unpacking session: {spot, done: [], cur}
const COLD = ['4C', '-20C', '-80C'];
const tempLabel = s => (s === 'Room' ? '🏠 Room' : '❄️ ' + s.replace('C', '°C').replace('-', '−'));
const FIELDS = [['supplier', 'Supplier'], ['cat_no', 'Catalog No.'], ['lot_no', 'Lot No.'], ['batch_no', 'Batch No.'], ['cas_no', 'CAS No.'],
  ['mol_wt', 'Mol. Wt'], ['amount', 'Amount'], ['purity', 'Purity'], ['expiry', 'Expiry'], ['sample_type', 'Sample type']];
const FLAGS = [['sterile', 'Sterile'], ['dnase_free', 'DNase/RNase free'], ['wrapped', 'Individually wrapped']];
const yn = v => (/^(y|yes|true)$/i.test(String(v || '')) ? 'Yes' : /^(n|no|false)$/i.test(String(v || '')) ? 'No' : '');

/** Items scanned in this browser that still wait for their drawer label to be scanned. */
export const waiting = () => D.items.filter(i => !i.locId && /^GO:/.test(i.hint || ''));
const targetOf = i => String(i.hint || '').slice(3);

function startView() {
  if (!S) S = { spot: '', done: [], cur: null };
  frame('add', 'Scan new items', 1);
  if (S.cur) return review();
  const l = loc(S.spot), w = waiting();
  main((w.length ? placeBanner(w) : '') +
    '<div class="card"><h3 style="margin:0 0 4px">Unpacking a delivery?</h3><p class="muted" style="margin:0">Two photos per item: the front, then the back or side label. The app reads every detail it can (catalog, lot, CAS, sterility…), fills gaps from the lab\'s own records, and you check it. Then you put it away and scan that drawer\'s label to confirm.</p></div>' +
    '<div class="sect"><span>Where are they going?</span></div>' +
    '<button class="opt' + (S.spot ? '' : ' on') + '" data-act="scSpot" data-v=""><div class="thumb">✨</div><div style="text-align:left"><b>Suggest a spot for each item</b><div class="muted small">Next to similar things already in the lab</div></div></button>' +
    (l ? '<div class="opt on">' + thumbHtml(locPhoto(l), '🗄') + '<div><b>✓ All into ' + esc(l.name) + '</b><div class="muted small">' + esc(l.area) + '</div></div></div>' : '') +
    '<button class="sec full" data-act="scChoose">📍 Put them all in one drawer / shelf</button>' +
    '<button class="bigbtn" style="margin-top:14px" data-act="scShot">📷 Scan the first item</button>' +
    doneList());
}
function placeBanner(w) {
  const by = {}; w.forEach(i => { (by[targetOf(i)] = by[targetOf(i)] || []).push(i); });
  return '<div class="placebox"><b>📍 ' + w.length + ' item' + (w.length > 1 ? 's' : '') + ' waiting to be put away</b>' +
    Object.keys(by).map(id => { const l = loc(id); return '<div class="placerow"><div><b>' + esc(l ? l.name.split(' · ')[0] + (l.area ? ' · ' + areaShort(l.area) : '') : id) + '</b><div class="muted small">' + by[id].map(i => esc(i.item)).join(', ') + '</div></div>' +
      '<button class="sm" data-act="placeScan">⌗ Scan its label</button></div>'; }).join('') + '</div>';
}
function doneList() {
  if (!S.done.length) return '';
  return '<div class="sect"><span>Saved this time</span><span>' + S.done.length + '</span></div>' + S.done.slice().reverse().map(d =>
    '<div class="card flexrow"><span style="font-size:22px">' + icon(d.name) + '</span><div style="flex:1;min-width:0"><b>' + esc(d.name) + '</b><div class="muted small">' + esc(d.where) + '</div></div><span class="pill">' + esc(d.qty) + '</span></div>').join('');
}
act('scSpot', d => { S.spot = d.v; startView(); });
act('scChoose', () => pickLocation('Where are they all going?', null, id => { S.spot = id; startView(); }));
act('scShot', () => shoot());
act('scSkip', () => { S.cur = null; shoot(); });

/* ---------- two photos -> the lens -> the lab's own records ---------- */
function shoot() {
  if (!D.aiEnabled) return toast('Turn on AI first (setup step 5) to scan items');
  let p1;
  takePhoto('Photo 1 of 2: the FRONT of the item, filling the frame').then(prepPhoto).then(p => {
    p1 = p;
    return new Promise(ok => {
      sheet('<h3>Now the back or side label</h3><p class="muted">Turn the item so the catalog no., lot, expiry and properties (sterile, DNase/RNase free…) face the camera. Get close and hold still.</p>' +
        '<button class="full green" id="p2Take">📷 Take photo 2</button><div class="gap8"></div><button class="sec full" id="p2Skip">Skip: everything is on the front</button>', { onClose: () => { if (!taking) ok(null); } });
      let taking = false;
      $('p2Take').onclick = () => { taking = true; closeSheet(); takePhoto('Photo 2 of 2: the back / side label, close and flat').then(prepPhoto).then(ok, () => ok(null)); };
      $('p2Skip').onclick = () => closeSheet();
    });
  }).then(p2 => {
    busy(true, 'Reading both sides…');
    const imgs = [img64(p1.full)];
    if (p2) imgs.push(img64(p2.full)); else if (p1.crop) imgs.push(img64(p1.crop));
    if (p2 && p2.crop) imgs.push(img64(p2.crop));
    return call('api_lens', { images: imgs, barcode: p1.barcode || (p2 && p2.barcode) || '' }, { timeout: 90000, ai: true }).then(r => {
      busy(false);
      const cold = COLD.indexOf(r.storage) >= 0 ? r.storage : 'Room';
      let spot = S.spot;
      if (!spot && cold === 'Room' && r.suggest && r.suggest.dry) { const t = r.suggest.dry.find(x => loc(x.locId)); if (t) spot = t.locId; }
      const d = { supplier: r.company || r.brand || '', cat_no: r.cat_no || '', lot_no: r.lot_no || '', batch_no: r.batch_no || '', cas_no: r.cas_no || '', mol_wt: r.mol_wt || '',
        amount: r.amount || '', purity: r.purity || '', expiry: r.expiry || '', sample_type: r.sample_type || r.type || '', sterile: yn(r.sterile), dnase_free: yn(r.dnase_free), wrapped: yn(r.wrapped),
        properties: [].concat(r.properties || []).join(', '), comment: '' };
      S.cur = { r, photos: [p1.full].concat(p2 ? [p2.full] : []), name: r.name || '', qty: Number(r.count) || 1, storage: cold, spot, match: null, d, from: {}, lookup: null };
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
  call('api_lookupProduct', { cat: c.d.cat_no, lot: c.d.lot_no, name: c.name }).then(res => {
    if (S.cur !== c) return;
    c.lookup = res;
    Object.keys(res.fields || {}).forEach(k => {
      if (k === 'name') { if (!c.name) c.name = res.fields.name; return; }
      if (k in c.d && (!c.d[k] || force && !c.edited?.[k])) { c.d[k] = res.fields[k]; c.from[k] = 1; }
    });
    if (location.hash === '#/add/scan') review();
  }).catch(() => { c.lookup = { found: false, sources: [], error: true }; paintLookup(); });
}
function paintLookup() {
  const el = $('lkMsg'), c = S.cur; if (!el || !c) return;
  const r = c.lookup;
  el.innerHTML = r === 'busy' ? '🔎 Searching the lab\'s records…' : !r ? '' : r.error ? 'Could not search the lab\'s records right now.' :
    r.found ? '✅ Filled from the lab\'s records: <b>' + r.sources.map(esc).join(', ') + '</b>. Highlighted fields came from there.' : 'Not in the lab\'s records yet. This scan will add it, so next time it fills in by itself.';
}

function review() {
  const c = S.cur, r = c.r, l = loc(c.spot);
  const ms = (r.matches || []).map(m => item(m.id)).filter(Boolean).slice(0, 2);
  const gs = (r.guesses || []).map(g => g.name).filter(n => n && n !== c.name).slice(0, 3);
  const miss = FIELDS.filter(([k]) => !c.d[k]).length;
  frame('add', 'Scan new items', 1);
  main('<div class="scanrev2">' + c.photos.map(p => '<img src="' + p + '" alt="">').join('') + '</div>' +
    (ms.length ? '<div class="sect"><span>Already in your lab: add to it?</span></div>' + ms.map(i => { const il = loc(i.locId); return '<button class="opt' + (c.match === i.id ? ' on' : '') + '" data-act="scMatch" data-id="' + esc(i.id) + '">' + thumbHtml('', icon(i.item)) + '<div style="text-align:left;min-width:0"><b>' + esc(i.item) + '</b><div class="muted small">' + esc(il ? shortN(il) + ' · ' + areaShort(il.area) : 'Needs a spot') + ' · ' + esc(i.qty === '' ? 'not counted' : i.qty + ' now') + '</div></div></button>'; }).join('') +
      (c.match ? '<button class="sec sm" data-act="scMatch" data-id="">No, it\'s a new item</button>' : '') : '') +
    (c.match ? '' :
      '<label for="scName">Name</label><input id="scName" value="' + esc(c.name) + '">' +
      (gs.length ? '<div class="chips">' + gs.map(g => '<button type="button" data-act="scName" data-n="' + esc(g) + '">' + esc(g) + '</button>').join('') + '</div>' : '')) +
    '<label>How many</label><div class="stepper"><button data-act="scQty" data-d="-1" aria-label="One less">−</button><b id="scQ">' + c.qty + '</b><button data-act="scQty" data-d="1" aria-label="One more">＋</button></div>' +
    (c.match ? '' :
      '<div class="sect"><span>Details</span><span>' + (miss ? miss + ' empty' : 'all filled') + '</span></div>' +
      '<div class="lk" id="lkMsg"></div>' +
      '<div class="dgrid">' + FIELDS.map(([k, lab]) => '<div class="df' + (c.d[k] ? (c.from[k] ? ' from' : '') : ' miss') + '"><label for="d_' + k + '">' + lab + '</label><div class="dfin"><input id="d_' + k + '" data-k="' + k + '" value="' + esc(c.d[k]) + '" placeholder="not visible"' + (k === 'expiry' ? ' inputmode="numeric"' : '') + '>' +
        (k === 'cat_no' || k === 'lot_no' ? '<button type="button" class="lkbtn" data-act="scLookup" aria-label="Search the lab\'s records by ' + lab + '">🔎</button>' : '') + '</div></div>').join('') + '</div>' +
      FLAGS.map(([k, lab]) => '<div class="flag"><span>' + lab + (c.from[k] ? ' <small class="fromtag">from records</small>' : '') + '</span><div class="seg3">' + ['Yes', 'No', ''].map(v => '<button type="button" data-act="scFlag" data-k="' + k + '" data-v="' + v + '" class="' + (c.d[k] === v ? 'on' : '') + '">' + (v || '?') + '</button>').join('') + '</div></div>').join('') +
      '<label for="d_properties">Other properties</label><input id="d_properties" data-k="properties" value="' + esc(c.d.properties) + '" placeholder="e.g. Non-pyrogenic, Low retention, Filtered">' +
      '<label for="d_comment">Comment</label><input id="d_comment" data-k="comment" value="' + esc(c.d.comment) + '" placeholder="optional">' +
      '<div class="sect"><span>Where it goes</span></div>' +
      '<div class="seg">' + ['Room'].concat(COLD).map(s => '<button data-act="scTemp" data-s="' + s + '" class="' + (s === c.storage ? 'on' : '') + '">' + tempLabel(s) + '</button>').join('') + '</div>' +
      (c.storage === 'Room' ? '<button class="opt' + (l ? ' on' : '') + '" data-act="scWhere" style="margin-top:10px">' + (l ? thumbHtml(locPhoto(l), '🗄') + '<div style="text-align:left"><b>📍 ' + esc(l.name) + '</b><div class="muted small">' + esc(l.area) + ' · tap to change</div></div>' : '<div class="thumb">📍</div><b>Choose a drawer / shelf</b>') + '</button>' +
        '<div class="hint" style="margin-top:6px">After saving, put it there and scan that drawer\'s QR label to confirm.</div>'
        : '<div class="hint">Goes to SUPPLY_SHEET and the Data Matrix, which gives it a box position.</div>')) +
    '<div class="row" style="margin-top:12px"><button class="sec" data-act="scSkip">Skip</button><button class="green" data-act="scSave">✓ Save</button></div>' + doneList());
  paintLookup();
}
function keepAll() {
  const c = S.cur; if (!c) return;
  if ($('scName')) c.name = $('scName').value.trim();
  $$('[data-k]', $('main')).forEach(inp => { if (inp.tagName !== 'INPUT') return; const k = inp.dataset.k, v = inp.value.trim(); if (v !== (c.d[k] || '')) { c.d[k] = v; c.edited = c.edited || {}; c.edited[k] = 1; delete c.from[k]; } });
}
act('scMatch', d => { keepAll(); S.cur.match = d.id || null; review(); });
act('scName', d => { keepAll(); S.cur.name = d.n; review(); });
act('scQty', d => { keepAll(); S.cur.qty = Math.max(0, S.cur.qty + Number(d.d)); $('scQ').textContent = S.cur.qty; });
act('scTemp', d => { keepAll(); S.cur.storage = d.s; review(); });
act('scFlag', d => { keepAll(); S.cur.d[d.k] = d.v; delete S.cur.from[d.k]; review(); });
act('scLookup', () => lookup(true));
act('scWhere', () => { keepAll(); pickLocation('Where does it go?', null, id => { S.cur.spot = id; review(); }, S.cur.name); });
act('scSave', () => save());

function save() {
  keepAll();
  const c = S.cur, r = c.r, d = c.d;
  needName(() => {
    if (c.match) {
      const i = item(c.match), il = loc(i.locId);
      bump(c.match, c.qty, WHO);
      S.done.push({ name: i.item, qty: '+' + c.qty, where: il ? shortN(il) : 'To place' });
      toast('✅ Added ' + c.qty + ' to ' + i.item);
      S.cur = null; return startView();
    }
    if (!c.name) { toast('Give it a name'); return; }
    const photos = c.photos.map(img64);
    const flags = FLAGS.filter(([k]) => d[k] === 'Yes').map(([, lab]) => lab);
    const desc = [r.description, flags.join(', '), d.properties].filter(Boolean).join(' · ');
    if (c.storage === 'Room') {
      if (!c.spot) { toast('Choose where it goes'); return pickLocation('Where does it go?', null, id => { c.spot = id; review(); }, c.name); }
      const id = newItemId();
      change('api_addItem', { id, locId: c.spot, place: true, item: c.name, description: desc, qty: c.qty, photos, who: WHO, company: d.supplier, cat_no: d.cat_no, amount: d.amount, tags: r.tags || '', d, note: 'Scan new items' });
      S.done.push({ name: c.name, qty: c.qty, where: 'Waiting: put in ' + shortN(loc(c.spot)) + ' and scan its label' });
      S.cur = null;
      placeNow(id);
    } else {
      const entry = { name: c.name, qty: c.qty, where: tempLabel(c.storage) + ' · sending…' };
      S.done.push(entry);
      call('api_addCold', { storage: c.storage, name: c.name, company: d.supplier, cat_no: d.cat_no, lot_no: d.lot_no, amount: d.amount,
        comment: [desc, d.expiry && 'Exp ' + d.expiry, d.comment].filter(Boolean).join(' · '), kind: 'Reagent', type: d.sample_type, form: r.form || '', vials: String(c.qty),
        cas_no: d.cas_no, purity: d.purity, mol_wt: d.mol_wt, batch_no: d.batch_no, photos, who: WHO }, { timeout: 120000 })
        .then(() => { entry.where = tempLabel(c.storage) + ' · sent to SUPPLY_SHEET / Data Matrix'; }).catch(e => { entry.where = '⚠️ Not saved: ' + e.message; toast('⚠️ ' + c.name + ' was not saved: ' + e.message); });
      toast('✅ Saved ' + c.name);
      S.cur = null; startView();
    }
  });
}

/* ---------- put it away: scan the drawer's label to confirm ---------- */
function placeNow(id) {
  const i = item(id), l = i && loc(targetOf(i));
  if (!i || !l) return S ? startView() : go('#/inbox');
  const dn = l.name.split(' · ')[0], printed = PRINTED.has(id);
  frame('add', 'Put it away', 1);
  main('<div class="card pad"><h2 style="margin:0 0 2px">' + esc(i.item) + '</h2><p class="muted small" style="margin:0 0 12px">Goes in <b>' + esc(dn) + '</b> · ' + esc(areaShort(l.area)) + (l.code ? ' · label ' + esc(l.code) : '') + '</p>' +
    '<div class="steps">' +
    '<div class="step' + (printed ? ' done' : '') + '"><span class="sn">' + (printed ? '✓' : '1') + '</span><div><b>Print its QR label</b><div class="muted small">On the Zebra. One label for this item.</div>' +
      '<a class="btn ' + (printed ? 'sec' : 'green') + ' sm" data-act="printLbl" data-id="' + esc(id) + '" href="item-labels.html?ids=' + encodeURIComponent(id) + '&print=1" target="_blank">🖨 ' + (printed ? 'Print again' : 'Print label') + '</a></div></div>' +
    '<div class="step' + (printed ? '' : ' dim') + '"><span class="sn">2</span><div><b>Stick it on the item</b><div class="muted small">Somewhere flat and easy to scan.</div></div></div>' +
    '<div class="step' + (printed ? '' : ' dim') + '"><span class="sn">3</span><div><b>Put it in ' + esc(dn) + ' and scan the drawer\'s QR</b><div class="muted small">It only counts as there once that label is scanned.</div></div></div>' +
    '</div><button class="bigbtn" data-act="placeScan">⌗ Scan ' + esc(dn) + '\'s label</button></div>' +
    (S ? '<button class="sec full" data-act="placeLater">Scan the next item first (put this away later)</button>' +
      '<p class="muted small center">Doing a whole delivery? Scan everything first, then More › Print item labels prints them all. Scan an item\'s label later to see where it goes.</p>' : ''));
}
const PRINTED = new Set();
act('printLbl', (d, el) => { window.open(el.href, '_blank'); PRINTED.add(d.id); setTimeout(() => placeNow(d.id), 300); });
route('/place/([^/]+)', placeNow, { depth: 1 });
act('placeLater', () => shoot());
act('placeScan', () => scanLabel(id => placeAt(id, () => (S && location.hash === '#/add/scan' ? startView() : null))));

/** A drawer label was scanned: confirm every waiting item meant for it; offer to use it for the others. */
export function placeAt(id, then) {
  const w = waiting(), mine = w.filter(i => targetOf(i) === id), l = loc(id);
  if (mine.length) {
    needName(() => {
      mine.forEach(i => change('api_moveItem', { itemId: i.id, toLoc: id, who: WHO, scanned: true }));
      toast('✅ Placed in ' + shortN(l) + ': ' + mine.map(i => i.item).join(', '));
      if (S) S.done.forEach(d => { if (mine.some(i => i.item === d.name)) d.where = '✓ In ' + shortN(l); });
      if (then) then(); else go('#/loc/' + id);
    });
    return true;
  }
  if (!w.length) return false;
  sheet('<h3>This is ' + esc(shortN(l)) + '</h3><p class="muted">The waiting items were meant for another spot:</p>' +
    w.map(i => '<div class="card flexrow"><div style="flex:1"><b>' + esc(i.item) + '</b><div class="muted small">Meant for ' + esc((loc(targetOf(i)) || {}).name || '?') + '</div></div>' +
      '<button class="sm" data-act="placeHere" data-id="' + esc(i.id) + '" data-to="' + esc(id) + '">Put here instead</button></div>').join('') +
    '<button class="sec full" data-act="placeScan">⌗ Scan a different label</button>');
  return true;
}
act('placeHere', (d, el) => needName(() => {
  change('api_moveItem', { itemId: d.id, toLoc: d.to, who: WHO, scanned: true });
  toast('✅ Placed in ' + shortN(loc(d.to)));
  el.closest('.card').remove();
  if (!document.querySelector('#sheet [data-act="placeHere"]')) { closeSheet(); if (S && location.hash === '#/add/scan') startView(); }
}));

act('scanNew', () => { S = { spot: '', done: [], cur: null }; go('#/add/scan'); });
route('/add/scan', startView, { depth: 1 });

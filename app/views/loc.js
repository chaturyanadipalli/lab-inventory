/* One drawer or shelf: drawn open with its items, item cards with instant +/−, move, remove (with Undo), photos and its label. */
import { $, $$, esc, icon, needleDot, tagChips, shortN, labelOf, num, areaShort, labelName, itemPhoto, thumb, loadScript, plural } from '../util.js';
import { D, loc, item, itemsIn, change, bump, now, isPending, onData } from '../store.js';
import { route, frame, main, act, go, sheet, closeSheet, viewer, busy, toast, fail, needName, WHO } from '../ui.js';
import { call } from '../api.js';
import { takePhoto, toJpeg, img64, b64, scanLabel } from '../camera.js';
import { pickLocation } from './picker.js';
import { notPresent, statusHtml, enterAt } from './physical.js';
import { areaHash } from './places.js';
import { tip } from './tips.js';

const qrSrc = l => (l.code && D.qrBase ? D.qrBase + l.code : location.origin + location.pathname + '?loc=' + encodeURIComponent(l.id));

function showLoc(id, litItem) {
  const l = loc(id);
  if (!l) { frame('places', 'Not found', 1); return main('<div class="hint">This label is not linked to a drawer or shelf. It may have been renamed or removed.</div><button class="full" data-go="#/places">See all drawers & shelves</button>'); }
  frame('places', shortN(l), 1);
  const its = itemsIn(id), isDrawer = l.type === 'Drawer';
  const tiles = its.map((i, k) => {
    const q = i.qty === '' || i.qty == null ? '' : i.qty, ph = itemPhoto(i, 200);
    return '<button class="it' + (i.id === litItem ? ' lit' : '') + (isPending(i.id) ? ' sync' : '') + (notPresent(i) ? ' npi' : '') + '" style="animation-delay:' + Math.min(k * 40, 600) + 'ms" data-act="pop" data-id="' + esc(i.id) + '">' +
      (ph ? '<img src="' + esc(ph) + '" loading="lazy" alt="">' : '<span class="e">' + icon(i.item) + '</span>') +
      '<span class="nm2">' + needleDot(i.item) + esc(i.item) + '</span><span class="q' + (q === '' ? ' none' : '') + '">' + (q === '' ? '#?' : esc(q)) + '</span></button>';
  }).join('') || '<p class="empty">Empty. Tap 📷 Add here.</p>';
  const npl = its.filter(notPresent);
  main((npl.length ? '<div class="nppbox"><b>⛔ ' + npl.length + ' NOT PHYSICALLY PRESENT</b><div class="muted small">' + npl.map(i => esc(i.item)).join(', ') + '</div><div class="row"><a class="btn sec sm" target="_blank" href="item-labels.html?ids=' + npl.map(i => encodeURIComponent(i.id)).join(',') + '">🖨 Print their labels</a><button class="green sm" data-act="locEnter" data-id="' + esc(id) + '">📥 Physically enter items</button></div></div>' : '') + '<div class="locbar">' + (l.code ? '<button class="code" data-act="label" data-id="' + esc(id) + '">' + esc(l.code) + ' <small>🏷 label</small></button>' : '') +
    '<span class="muted">' + esc(areaShort(l.area)) + (labelOf(l) ? ' · ' + esc(labelOf(l)) : '') + ' · ' + plural(its.length, 'item') + '</span></div>' +
    (isDrawer ? '<div class="open"><div class="tray"><div class="inner">' + tiles + '</div></div><div class="front"><span>' + esc(num(l)) + '</span></div></div>'
      : '<div class="sview"><div class="inner">' + tiles + '</div><div class="board"><span>' + esc(num(l)) + '</span></div></div>') +
    '<div class="row" style="margin-top:16px"><button data-act="scanHere" data-loc="' + esc(id) + '">📷 Add here</button><button class="sec" data-act="check" data-id="' + esc(id) + '">🔎 Check this ' + (isDrawer ? 'drawer' : 'shelf') + '</button></div>' +
    '<div class="row" style="margin-top:8px"><button class="sec sm" data-act="typeHere" data-loc="' + esc(id) + '">✎ Type an item in</button><button class="sec sm" data-go="' + esc(areaHash(l.area)) + '/' + esc(id) + '">🗺 Show on map</button></div>' +
    '<div class="sect"><span>Photos of the inside</span><span>' + l.photoIds.length + ' of 3</span></div>' +
    '<div class="gallery">' + l.photoIds.map(p => '<div class="ph"><img src="' + esc(thumb(p, 1200)) + '" data-act="view" data-src="' + esc(thumb(p, 2000)) + '" alt="Inside ' + esc(shortN(l)) + '"><button class="x" data-act="delLocPhoto" data-id="' + esc(id) + '" data-f="' + esc(p) + '" aria-label="Delete photo">✕</button></div>').join('') +
    (l.photoIds.length < 3 ? '<button class="addph" data-act="locPhoto" data-id="' + esc(id) + '"><span style="font-size:30px">📸</span>Add a photo</button>' : '') + '</div>' +
    '<p class="muted small">Tap an item for its card: count, take one, move, photos.</p>');
  const li = document.querySelector('#main .it.lit'); if (li) li.scrollIntoView({ block: 'center', behavior: 'smooth' });
  if (POP_NEXT && POP_NEXT === litItem && item(litItem)) { POP_NEXT = ''; itemPop(litItem); }
}
let POP_NEXT = '';
/** Shows an item where it belongs: its drawer or shelf drawn open, the item lit, its card open. */
export function openItem(id) {
  const i = item(id);
  if (!i) return go('#/inbox', true);
  if (!i.locId || !loc(i.locId)) return go('#/item/' + id, true);
  POP_NEXT = id;
  go('#/loc/' + i.locId + '/' + id, /^#\/(place|item|add)/.test(location.hash));
}

/* ---------- putting a new item away, right on its card: 1 print, 2 stick, 3 scan the spot then the item ---------- */
const STEPS_KEY = 'labPutAway';
const stepsOf = id => { try { return (JSON.parse(localStorage.getItem(STEPS_KEY) || '{}')[id]) || {}; } catch (e) { return {}; } };
const setStep = (id, k, v) => { try { const all = JSON.parse(localStorage.getItem(STEPS_KEY) || '{}'); all[id] = Object.assign(all[id] || {}, { [k]: v }); localStorage.setItem(STEPS_KEY, JSON.stringify(all)); } catch (e) { /* private mode */ } };
/** Anything brought in, new or more of something the lab already has, is NOT PHYSICALLY PRESENT until its own QR label
    is printed, stuck on and scanned at its spot. Starts the 3 steps fresh (a label printed for earlier stock does not count). */
export function broughtIn(id) {
  change('api_updateItem', { itemId: id, who: WHO, d: { status: 'NOT PHYSICALLY PRESENT' } });
  setStep(id, 'p', 0); setStep(id, 's', 0); setStep(id, 'fresh', 1);
  openItem(id);
}
function putAwayHtml(i) {
  if (!notPresent(i)) {
    const d = i.d || {};
    if (d.entered_at || !i.locId) return '';
    // an old item that was never labelled or scanned in: one tap starts the same 3 steps
    return '<div class="relabel"><div><b>🏷 Not scanned in yet</b><div class="muted small">This item has no record of its QR label being scanned at ' + esc(loc(i.locId) ? shortN(loc(i.locId)) : 'its spot') + '.</div></div><button class="sm" data-act="paStart" data-id="' + esc(i.id) + '">Label & scan it in</button></div>';
  }
  const id = i.id, l = loc(i.locId), dn = l ? shortN(l) : 'its spot', st = stepsOf(id), d = i.d || {};
  const printed = st.fresh ? !!st.p : !!(d.printed_at || st.p), stuck = printed && !!st.s;
  const tick = (on, act, dis, lab) => '<button class="tick' + (on ? ' on' : '') + '" data-act="' + act + '" data-id="' + esc(id) + '"' + (dis ? ' disabled' : '') + ' aria-pressed="' + (on ? 'true' : 'false') + '" aria-label="' + esc(lab) + '">' + (on ? '✓' : '') + '</button>';
  return '<div class="putaway"><div class="pah">Put it away: 3 steps</div>' + tip('putaway', 'Saved! It is not on the shelf yet. Do these 3 steps in order: tick each one as you finish it.') +
    '<div class="pstep' + (printed ? ' done' : '') + '">' + tick(printed, 'paPrinted', false, 'Label printed') + '<div><b>1. Print its QR label</b><div class="muted small">' + (st.fresh && !st.p ? 'A new label for what was just brought in. Tick when it is printed.' : d.printed_at && !st.fresh ? 'Printed ' + esc(d.printed_at) + (d.printed_by ? ' by ' + esc(d.printed_by) : '') : printed ? 'Sent to the printer.' : 'On the Zebra. Tick when it is printed.') + '</div>' +
      '<a class="btn ' + (printed ? 'sec' : 'green') + ' sm" data-act="paPrint" data-id="' + esc(id) + '" href="item-labels.html?ids=' + encodeURIComponent(id) + (st.fresh ? '&again=1&print=1' : d.printed_at ? '' : '&print=1') + '" target="_blank">🖨 ' + (printed ? 'Print again' : 'Print label') + '</a></div></div>' +
    '<div class="pstep' + (stuck ? ' done' : '') + (printed ? '' : ' dim') + '">' + tick(stuck, 'paStuck', !printed, 'Label stuck on') + '<div><b>2. Stick it on the item</b><div class="muted small">Somewhere flat. Tick when it is on.</div></div></div>' +
    '<div class="pstep' + (stuck ? '' : ' dim') + '"><span class="tick num">3</span><div><b>3. Place it in ' + esc(dn) + '</b><div class="muted small">Scan ' + esc(dn) + '\'s label, then the item\'s label. It turns PHYSICALLY PRESENT right here.</div>' +
      '<button class="green" data-act="paPlace" data-id="' + esc(id) + '"' + (stuck ? '' : ' disabled') + '>⌗ Scan ' + esc(dn) + '\'s label</button></div></div></div>';
}
const popStat = i => statusHtml(i) + putAwayHtml(i);
const redrawStat = id => { const box = $('popStat'), i = item(id); if (box && i && box.dataset.id === id) box.innerHTML = popStat(i); };
act('paStart', d => needName(() => { change('api_updateItem', { itemId: d.id, who: WHO, d: { status: 'NOT PHYSICALLY PRESENT' } }); setStep(d.id, 'p', 0); setStep(d.id, 's', 0); setStep(d.id, 'fresh', 1); redrawStat(d.id); }));
act('paPrint', (d, el) => { window.open(el.href, '_blank'); setStep(d.id, 'p', 1); redrawStat(d.id); });
act('paPrinted', d => { const i = item(d.id), st = stepsOf(d.id); if (i && i.d && i.d.printed_at) return; setStep(d.id, 'p', st.p ? 0 : 1); if (st.p) setStep(d.id, 's', 0); redrawStat(d.id); });
act('paStuck', d => { setStep(d.id, 's', stepsOf(d.id).s ? 0 : 1); redrawStat(d.id); });
/* step 3: the spot's label, then the item's label; afterwards back on this spot with the card showing PHYSICALLY PRESENT */
act('paPlace', d => needName(() => {
  const id = d.id, i = item(id); if (!i) return;
  const want = i.locId, back = sid => { POP_NEXT = id; go('#/loc/' + sid + '/' + id, true); };
  closeSheet();
  scanLabel(sid => {
    if (sid !== want) {
      return sheet('<h3>This is ' + esc(shortN(loc(sid))) + '</h3><div class="hint">' + esc(i.item) + ' is assigned to <b>' + esc(shortN(loc(want))) + '</b>.</div>' +
        '<button class="full" data-act="paPlace" data-id="' + esc(id) + '">⌗ Scan ' + esc(shortN(loc(want))) + '\'s label</button><div class="gap8"></div>' +
        '<button class="sec full" data-act="paHere" data-id="' + esc(id) + '" data-loc="' + esc(sid) + '">↪ Put it in ' + esc(shortN(loc(sid))) + ' instead</button>');
    }
    enterAt(sid, { expect: id, after: () => back(sid) });
  });
}));
act('paHere', d => needName(() => {
  closeSheet();
  change('api_moveItem', { itemId: d.id, toLoc: d.loc, who: WHO });
  enterAt(d.loc, { expect: d.id, after: () => { POP_NEXT = d.id; go('#/loc/' + d.loc + '/' + d.id, true); } });
}));
/* the open card follows the data: status and steps update the moment a change lands */
onData(() => { const box = $('popStat'); if (box && box.dataset.id) { const i = item(box.dataset.id); if (i && !notPresent(i) && stepsOf(i.id).fresh) { setStep(i.id, 'fresh', 0); setStep(i.id, 'p', 0); setStep(i.id, 's', 0); } redrawStat(box.dataset.id); } });

/* ---------- the item card ---------- */
function itemPop(id) {
  const i = item(id); if (!i) return;
  const l = loc(i.locId), q = i.qty === '' || i.qty == null ? null : Number(i.qty), ph = itemPhoto(i, 800);
  sheet('<div class="pophero">' + (ph ? '<img src="' + esc(ph) + '" data-act="view" data-src="' + esc(ph) + '" alt="">' : icon(i.item)) + '</div>' +
    '<h3 class="poph">' + needleDot(i.item, 14) + esc(i.item) + '</h3>' +
    (i.description ? '<div class="muted small">' + esc(i.description) + '</div>' : '') + '<div>' + tagChips(i.tags) + '</div>' +
    (l ? '<span class="where">📍 ' + esc(shortN(l)) + ' · ' + esc(areaShort(l.area)) + '</span>' : '') + '<div class="stline" id="popStat" data-id="' + esc(id) + '">' + popStat(i) + '</div>' + detailsHtml(i) +
    (i.d && i.d.printed_at ? '<p class="muted small">🏷 QR label printed ' + esc(i.d.printed_at) + (i.d.printed_by ? ' by ' + esc(i.d.printed_by) : '') + '</p>' : '') +
    '<div class="stepper"><button data-act="step" data-id="' + esc(id) + '" data-d="-1" aria-label="One less">−</button><div style="text-align:center"><input id="pQ" class="qtyin" type="number" inputmode="numeric" min="0" step="1" data-id="' + esc(id) + '" value="' + (q === null ? '' : q) + '" placeholder="?" aria-label="Count: type a number"><div class="muted small" id="pQs">' + (q === null ? 'not counted yet' : 'in stock') + '</div></div><button data-act="step" data-id="' + esc(id) + '" data-d="1" aria-label="One more">＋</button></div>' +
    '<div class="acts2"><button data-act="took" data-id="' + esc(id) + '">✋ Took one</button><button class="sec" data-act="move" data-id="' + esc(id) + '">↔ Move</button>' +
    '<button class="sec" data-act="recount" data-id="' + esc(id) + '">' + (D.aiEnabled ? '📷 Recount' : '# Count') + '</button><button class="sec" data-act="more" data-id="' + esc(id) + '">⋯ More</button></div>' +
    (i.updated ? '<p class="muted small" style="margin:10px 0 0">Updated ' + esc(i.updated) + (i.by ? ' by ' + esc(i.by) : '') + '</p>' : ''));
}
const DLAB = { supplier: 'Supplier', cat_no: 'Catalog No.', model_no: 'Model No.', tc_treated: 'TC treated', cap: 'Cap', lot_no: 'Lot No.', batch_no: 'Batch No.', cas_no: 'CAS No.', mol_wt: 'Mol. Wt', amount: 'Amount', purity: 'Purity', expiry: 'Expiry', sample_type: 'Type', sterile: 'Sterile', dnase_free: 'DNase/RNase free', wrapped: 'Individually wrapped', properties: 'Properties', comment: 'Comment', added: 'Added' };
function detailsHtml(i) { const d = i.d || {}, ks = Object.keys(DLAB).filter(k => d[k]); return ks.length ? '<dl class="dlist">' + ks.map(k => '<dt>' + DLAB[k] + '</dt><dd>' + esc(d[k]) + '</dd>').join('') + '</dl>' : ''; }
const refreshPop = id => { const i = item(id); if (i && $('pQ')) { $('pQ').value = i.qty === '' ? '' : i.qty; $('pQs').textContent = 'saving…'; } };
/* type the count straight in (Enter or leaving the box saves it) */
document.addEventListener('change', e => {
  if (e.target.id !== 'pQ') return;
  const id = e.target.dataset.id, v = e.target.value.trim();
  if (v === '' || !/^\d+$/.test(v)) return;
  needName(() => { change('api_updateItem', { itemId: id, qty: Number(v), who: WHO }); refreshPop(id); });
});
document.addEventListener('keydown', e => { if (e.target.id === 'pQ' && e.key === 'Enter') e.target.blur(); });

act('pop', d => itemPop(d.id));
act('locEnter', d => enterAt(d.id));
act('step', d => needName(() => { const i = item(d.id); if (!i) return; if (i.qty === '' && Number(d.d) < 0) return; bump(d.id, Number(d.d), WHO); refreshPop(d.id); }));
act('took', d => needName(() => {
  const i = item(d.id); closeSheet();
  if (i.qty === '' || i.qty == null) return askQty(d.id);
  bump(d.id, -1, WHO);
  toast('Took one · ' + Math.max(0, Number(i.qty) - 1) + ' left', () => bump(d.id, 1, WHO));
}));
act('move', d => moveItem(d.id));
act('more', d => itemMenu(d.id));
act('recount', d => recount(d.id));
act('view', d => viewer(d.src));
act('label', d => labelSheet(d.id));
act('locPhoto', d => needName(() => takePhoto('Take a photo of the inside').then(f => { busy(true, 'Uploading photo…'); return toJpeg(f, 1600); })
  .then(u => now('api_uploadLocPhoto', { locId: d.id, data: b64(u), mime: 'image/jpeg', who: WHO }, { timeout: 90000 }))
  .then(() => { busy(false); toast('Photo saved'); }).catch(fail)));
act('delLocPhoto', d => {
  sheet('<h3>Delete this photo?</h3><p class="muted">It is taken off this drawer or shelf. The file stays in the Lab Inventory Photos folder in Drive.</p><div class="row"><button class="sec" data-act="close">Cancel</button><button class="danger-btn" id="dOk">Delete</button></div>');
  $('dOk').onclick = () => { closeSheet(); busy(true, 'Removing…'); now('api_deleteLocPhoto', { locId: d.id, fileId: d.f, who: WHO }).then(() => busy(false)).catch(fail); };
});
act('close', () => closeSheet());

export function askQty(id, then) {
  sheet('<h3>How many are there?</h3><input id="qv" type="number" inputmode="numeric" min="0" placeholder="e.g. 5"><div class="gap"></div><button class="full" id="qOk">Save</button>');
  const ok = () => { const v = $('qv').value; if (v === '') return; closeSheet(); setQty(id, Number(v)); if (then) then(); };
  $('qOk').onclick = ok; $('qv').onkeydown = e => { if (e.key === 'Enter') ok(); };
  setTimeout(() => $('qv') && $('qv').focus(), 50);
}
export function setQty(id, n, msg) {
  needName(() => {
    const old = item(id).qty;
    change('api_updateItem', { itemId: id, qty: n, who: WHO });
    if (msg) toast(msg, () => change('api_updateItem', { itemId: id, qty: old === '' ? '' : Number(old), who: WHO }));
  });
}
export function moveItem(id) {
  const i = item(id), from = i.locId;
  pickLocation('Move “' + i.item + '” to…', from, to => needName(() => {
    change('api_moveItem', { itemId: id, toLoc: to, who: WHO });
    toast('Moved to ' + shortN(loc(to)), from ? () => change('api_moveItem', { itemId: id, toLoc: from, who: WHO }) : null);
  }), i.item + ' ' + i.description);
}
export function removeItem(id) {
  const i = item(id); if (!i) return;
  const copy = { id: i.id, locId: i.locId, item: i.item, description: i.description, qty: i.qty, tags: i.tags, photoIds: i.photoIds };
  needName(() => {
    change('api_removeItem', { itemId: id, who: WHO });
    toast('Removed ' + i.item, () => change('api_addItem', Object.assign({}, copy, { who: WHO, note: 'Undo remove' })));
  });
}

function itemMenu(id) {
  const i = item(id);
  sheet('<h3>' + esc(i.item) + '</h3><div class="menu">' +
    '<button class="card" id="mEdit"><span class="ic">✎</span><span class="t">Edit name or details</span></button>' +
    (D.aiEnabled ? '<button class="card" id="mTeach"><span class="ic">📷</span><span class="t">Let the AI look at it<div class="muted">colour, size, gauge and a count</div></span></button>' : '') +
    (i.photoIds.length < 3 ? '<button class="card" id="mPhoto"><span class="ic">📸</span><span class="t">Add a photo (' + i.photoIds.length + ' of 3)</span></button>' : '') +
    (i.photoIds.length ? '<button class="card" id="mDelPh"><span class="ic">🗑</span><span class="t">Remove the last photo</span></button>' : '') +
    '<a class="card" href="item-labels.html?ids=' + encodeURIComponent(id) + '" target="_blank"><span class="ic">🖨</span><span class="t">Print a QR label<div class="muted">for the Zebra, scan it later to open this item</div></span></a>' +
    '<button class="card danger" id="mRemove"><span class="ic">➖</span><span class="t">Remove: used up or thrown away</span></button></div>');
  $('mEdit').onclick = () => editItem(id);
  if ($('mTeach')) $('mTeach').onclick = () => { closeSheet(); teach(id); };
  if ($('mPhoto')) $('mPhoto').onclick = () => needName(() => { closeSheet(); takePhoto().then(f => { busy(true, 'Uploading photo…'); return toJpeg(f, 1600); })
    .then(u => now('api_addItemPhoto', { itemId: id, data: b64(u), mime: 'image/jpeg', who: WHO }, { timeout: 90000 })).then(() => { busy(false); toast('Photo added'); }).catch(fail); });
  if ($('mDelPh')) $('mDelPh').onclick = () => { closeSheet(); busy(true, 'Removing…'); now('api_deleteItemPhoto', { itemId: id, fileId: i.photoIds[i.photoIds.length - 1], who: WHO }).then(() => busy(false)).catch(fail); };
  $('mRemove').onclick = () => { closeSheet(); removeItem(id); };
}
function editItem(id) {
  const i = item(id);
  sheet('<h3>Edit item</h3><label for="en">Name</label><input id="en" value="' + esc(i.item) + '"><label for="ed">Details</label><input id="ed" value="' + esc(i.description) + '">' +
    '<label for="el">Warn me when there are this many or fewer</label><input id="el" type="number" inputmode="numeric" min="0" placeholder="2" value="' + esc(i.low == null ? '' : i.low) + '"><div class="gap"></div><button class="full" id="eOk">Save</button>');
  $('eOk').onclick = () => needName(() => {
    const name = $('en').value.trim(); if (!name) return;
    const low = $('el').value.trim(), args = { itemId: id, item: name, description: $('ed').value.trim(), who: WHO };
    if (low !== String(i.low == null ? '' : i.low)) args.low = low === '' ? '' : Number(low);
    closeSheet(); change('api_updateItem', args); toast('Saved');
  });
}
function teach(id) {
  const i = item(id);
  takePhoto().then(f => toJpeg(f, 1600, 0.88)).then(u => { busy(true, 'Looking at it…'); return call('api_lens', { images: [img64(u)] }, { timeout: 90000, ai: true }); }).then(r => {
    busy(false);
    change('api_setTags', { itemId: id, tags: r.tags });
    toast('✨ Saved: ' + (r.name || 'details'));
    if (r.count && String(r.count) !== String(i.qty)) countSheet(id, r);
  }).catch(fail);
}
function recount(id) {
  if (!D.aiEnabled) { closeSheet(); return askQty(id); }
  closeSheet();
  takePhoto('Show all of them in one photo').then(f => toJpeg(f, 1600, 0.88)).then(u => { busy(true, 'Counting…'); return call('api_lens', { images: [img64(u)] }, { timeout: 90000, ai: true }); })
    .then(r => { busy(false); countSheet(id, r); }).catch(fail);
}
function countSheet(id, r) {
  const i = item(id), was = i.qty === '' ? 'nothing yet' : i.qty;
  sheet('<h3>The camera counted ' + (r.count_how === 'counted' ? '' : 'about ') + esc(r.count || 0) + '</h3><p class="muted">The sheet says ' + esc(was) + '.</p>' +
    '<button class="full" id="cY">Set to ' + esc(r.count || 0) + '</button><div class="gap8"></div><button class="sec full" data-act="close">Keep ' + esc(i.qty === '' ? 'blank' : i.qty) + '</button>');
  $('cY').onclick = () => { closeSheet(); setQty(id, Number(r.count) || 0, 'Count set to ' + (Number(r.count) || 0)); };
}

/* ---------- the printed label ---------- */
export function labelSheet(id) {
  const l = loc(id), addr = qrSrc(l).replace(/^https?:\/\//, '');
  sheet('<h3 style="text-align:center">Printed label · 1.5 × 1.5 in</h3><div class="lab15"><div class="q" id="lq"></div><div class="n">' + esc(labelName(l)) + '</div><div class="a">' + esc(addr) + '</div></div>' +
    '<div class="answer" style="font-size:14px"><div class="lbl">Why it never needs reprinting</div>The QR holds only <b>' + esc(addr) + '</b>. Code <b>' + esc(l.code) + '</b> belongs to this ' + l.type.toLowerCase() + ' for good: rename it, empty it, or rebuild the app, and the label still opens it. If a label gets scratched, type <b>' + esc(l.code) + '</b> in the search box.</div>' +
    '<div class="row"><a class="btn sec" href="labels.html" target="_blank">🖨 Print labels</a><button data-act="close">Done</button></div>');
  loadScript('https://cdn.jsdelivr.net/npm/qrcodejs@1.0.0/qrcode.min.js').then(() => { if ($('lq')) new window.QRCode($('lq'), { text: qrSrc(l), width: 300, height: 300, correctLevel: window.QRCode.CorrectLevel.M }); }).catch(() => {});
}

route('/loc/([^/]+)', id => showLoc(id), { live: true, depth: 1 });
/* An item's own QR label (lab.m8.ink/?item=I…): its drawer, with its card open. */
route('/item/([^/]+)', id => {
  const i = item(id);
  if (!i) { frame('places', 'Item', 1); return main('<div class="hint">This item is not in the inventory any more. It may have been used up and removed.</div><button class="full" data-go="#/">Home</button>'); }
  if (i.locId && loc(i.locId)) showLoc(i.locId, id);
  else { frame('places', 'Item', 1); main('<div class="hint">📦 <b>' + esc(i.item) + '</b> is not in a drawer or shelf yet.</div><button class="full" data-go="#/inbox">See items waiting to be put away</button>'); }
  itemPop(id);
}, { depth: 1 });
route('/loc/([^/]+)/([^/]+)', showLoc, { live: true, depth: 1 });

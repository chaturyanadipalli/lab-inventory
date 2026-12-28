/* Adding things: the ＋ start screen (lens first), and the form: photos · details · where it goes (drawer/shelf or 4°C/−20°C/−80°C). */
import { $, $$, esc, tagChips, newItemId, debounce, shortN, locPhoto } from '../util.js';
import { D, loc, change, now } from '../store.js';
import { route, frame, main, act, go, busy, toast, fail, needName, WHO } from '../ui.js';
import { call } from '../api.js';
import { takePhoto, toJpeg, img64, scanBarcode } from '../camera.js';
import { thumbHtml } from './parts.js';
import { pickLocation } from './picker.js';

let ADD = null;
const FIELDS = ['fName', 'fCompany', 'fQty', 'fCat', 'fLot', 'fAmount', 'fExp', 'fDesc', 'cKind', 'cType', 'cCas', 'cPurity', 'cMw', 'cVials', 'cBox'];

/** Opens the form, optionally filled in (from the lens, a barcode, a drawer). */
export function startAdd(o) {
  o = o || {};
  ADD = { photos: (o.photos || []).slice(0, 3), storage: o.cold ? '-20C' : (o.storage || 'Room'), chosen: o.locId || '', ai: o.ai || null, barcode: null, tags: o.tags || '', fill: Object.assign({}, o.fill || {}), fromLens: !!o.fromLens };
  go('#/add/full' + (o.locId ? '/' + o.locId : ''));   // prefilled from the lens, a barcode or a cold item
}

function start() {
  frame('add', 'Add something', 0);
  if (!D.aiEnabled) return startAdd({});
  main('<div class="card center pad"><div style="font-size:52px">📷</div><h2 style="margin:6px 0">Point the camera at it</h2><p class="muted" style="margin:0 0 14px">The lens names it (even without a label), counts how many, and checks whether the lab already has it.</p><button class="bigbtn" data-act="lensAdd">Open the lens</button></div>' +
    '<button class="card scanbig" data-act="scanNew"><span class="ic">📦</span><span class="t"><b>Scan new items</b><div class="muted">Unpacking a delivery: one photo per item, each goes straight into the inventory</div></span><span class="muted">›</span></button>' +
    '<div class="row"><button class="sec" data-act="addBarcode">▮▮▮ Scan a barcode</button><button class="sec" data-act="addTyped">✎ Type it in</button></div>' +
    '<div class="row" style="margin-top:8px"><button class="sec" data-act="addCold">❄️ Cold item (4 / −20 / −80)</button></div>');
}
act('addTyped', () => startAdd({}));
act('addCold', () => startAdd({ cold: true }));
act('addBarcode', () => { startAdd({}); setTimeout(addScanBarcode, 50); });

function form(locId) {
  if (!ADD || (locId && ADD.chosen !== locId && !ADD.fromLens)) ADD = { photos: [], storage: 'Room', chosen: locId || '', ai: null, barcode: null, tags: '', fill: {} };
  frame('add', 'Add new item', 1);
  const l = loc(ADD.chosen), F = ADD.fill;
  const v = k => esc(F[k] || '');
  main((ADD.fromLens ? '<div class="ok" style="margin-top:0">✨ Filled in from the lens. Check the details and where it goes, then save.</div>' : '') +
    '<div class="card"><div class="step"><span class="n">1</span><h3>What is it?</h3></div>' +
    (D.aiEnabled ? '<button class="bigbtn" data-act="lensAdd" data-loc="' + esc(ADD.chosen) + '">📷 Point the camera at it</button><p class="muted small" style="margin:8px 0 0">The AI names it (even with no label), reads any label, counts how many, and fills in the details.</p>'
      : '<div class="hint" style="margin-top:0">AI is off, so type the details below. Setup step 5 explains how to turn it on for free.</div>') +
    '<div id="bcInfo"></div><div class="sect"><span>Photos (up to 3)</span></div><div class="slots" id="slots"></div>' +
    '<div class="row" style="margin-top:10px">' + (D.aiEnabled ? '<button class="sec sm" id="readBtn" data-act="readLabel">✨ Read the label</button>' : '') + '<button class="sec sm" data-act="addScanBarcode">▮▮▮ Barcode</button></div></div>' +
    '<div class="card"><div class="step"><span class="n">2</span><h3>Details</h3></div>' +
    '<label for="fName">Item name *</label><input id="fName" placeholder="e.g. 200 µl filter tips" value="' + v('fName') + '">' +
    '<div class="row"><div><label for="fCompany">Company / brand</label><input id="fCompany" value="' + v('fCompany') + '"></div><div><label for="fQty">Quantity</label><input id="fQty" inputmode="numeric" placeholder="e.g. 3" value="' + v('fQty') + '"></div></div>' +
    '<div class="row"><div><label for="fCat">Catalog #</label><input id="fCat" value="' + v('fCat') + '"></div><div><label for="fLot">Lot #</label><input id="fLot" value="' + v('fLot') + '"></div></div>' +
    '<div class="row"><div><label for="fAmount">Size / amount</label><input id="fAmount" placeholder="e.g. 500 ml, 100/pk" value="' + v('fAmount') + '"></div><div><label for="fExp">Expiry</label><input id="fExp" type="date" value="' + v('fExp') + '"></div></div>' +
    '<label for="fDesc">Notes</label><input id="fDesc" placeholder="e.g. Sterile, RNase free" value="' + v('fDesc') + '">' +
    (ADD.tags ? '<div style="margin-top:8px">' + tagChips(ADD.tags) + '</div>' : '') + '</div>' +
    '<div class="card"><div class="step"><span class="n">3</span><h3>Where does it go?</h3></div>' +
    '<div class="seg" id="seg">' + ['Room', '4C', '-20C', '-80C'].map(s => '<button data-act="storage" data-s="' + s + '" class="' + (s === ADD.storage ? 'on' : '') + '">' + (s === 'Room' ? '🏠 Room' : '❄️ ' + s.replace('C', '°C').replace('-', '−')) + '</button>').join('') + '</div>' +
    '<div id="dest"></div></div>' +
    '<button class="green full big" data-act="saveAdd">✓ Save item</button>');
  renderSlots(); renderDest();
}

/* typed values are kept, so leaving to scan a label or pick a spot never loses them */
document.addEventListener('input', e => { if (ADD && FIELDS.indexOf(e.target.id) >= 0) { ADD.fill[e.target.id] = e.target.value; if (e.target.id === 'fName' || e.target.id === 'fDesc') debSuggest(); } });
document.addEventListener('change', e => { if (ADD && FIELDS.indexOf(e.target.id) >= 0) ADD.fill[e.target.id] = e.target.value; });

const val = id => ($(id) ? $(id).value.trim() : '');
function fill(id, v, force) { if (!v) return; if ($(id) && (force || !$(id).value.trim())) $(id).value = v; if (force || !ADD.fill[id]) ADD.fill[id] = v; }

function renderSlots() {
  let h = '';
  for (let k = 0; k < 3; k++) {
    const p = ADD.photos[k];
    h += p ? '<div class="slot"><img src="' + p + '" alt=""><button class="x" data-act="rmPhoto" data-k="' + k + '" aria-label="Remove photo">✕</button></div>'
      : '<button class="slot" data-act="addPhoto"' + (k > ADD.photos.length ? ' style="opacity:.45"' : '') + '><span style="font-size:26px">📸</span>' + (k === 0 ? 'Front' : k === 1 ? 'Back' : 'Cat / Lot') + '</button>';
  }
  $('slots').innerHTML = h;
  if ($('readBtn')) $('readBtn').disabled = !ADD.photos.length;
}
act('rmPhoto', d => { ADD.photos.splice(Number(d.k), 1); renderSlots(); });
act('addPhoto', () => {
  if (ADD.photos.length >= 3) return toast('Up to 3 photos');
  takePhoto().then(f => toJpeg(f, 1800, 0.88)).then(u => {
    ADD.photos.push(u); renderSlots();
    if (D.aiEnabled && ADD.photos.length === 1 && !val('fName')) toast('Add more photos, or tap ✨ to fill in the details');
  }).catch(fail);
});
act('readLabel', () => {
  if (!ADD.photos.length) return;
  busy(true, 'Reading the label…');
  call('api_readLabel', { images: ADD.photos.map(img64) }, { timeout: 90000, ai: true }).then(r => {
    busy(false);
    fill('fName', r.name, true); fill('fCompany', r.company, true); fill('fCat', r.cat_no, true); fill('fLot', r.lot_no, true); fill('fAmount', r.amount, true); fill('fDesc', r.description, true);
    if (/^\d{4}-\d{2}-\d{2}$/.test(r.expiry || '')) fill('fExp', r.expiry, true);
    ADD.ai = r;
    setStorage({ '4C': '4C', '-20C': '-20C', '-80C': '-80C' }[r.storage] || 'Room');
    toast('✨ Filled in. Please check before saving.');
  }).catch(fail);
});

function addScanBarcode() { scanBarcode(onBarcode); }
/** The add form, filled in from a scanned product barcode (also used by the Scan button). */
export function addWithBarcode(b) { startAdd({}); setTimeout(() => onBarcode(b), 60); }
function onBarcode(b) {
  {
    ADD.barcode = b;
    fill('fCat', b.cat); fill('fLot', b.lot); fill('fExp', b.exp);
    const got = [b.cat && 'catalog #', b.lot && 'lot #', b.exp && 'expiry'].filter(Boolean);
    if ($('bcInfo')) $('bcInfo').innerHTML = '<div class="hint">Barcode read' + (got.length ? ': filled in ' + got.join(', ') : '') + '. Checking if we have seen it before…</div>';
    call('api_lookupBarcode', { key: b.key, cat: b.cat }).then(r => {
      const k = r.known; let h;
      if (k) {
        fill('fName', k.name); fill('fCompany', k.company); fill('fCat', k.cat); fill('fAmount', k.amount);
        if (k.storage && k.storage !== 'Room' && ADD.storage === 'Room') setStorage(k.storage);
        h = '<div class="ok" style="margin-top:0">✅ Known item: <b>' + esc(k.name) + '</b>. Details filled in.' + (r.where.length ? '<br>Already in: ' + r.where.map(w => '<b>' + esc(w.locName) + '</b>' + (w.qty !== '' ? ' (' + esc(w.qty) + ')' : '')).join(', ') : '') + '</div>';
        if (ADD.storage === 'Room' && !ADD.chosen && r.where.length) { ADD.chosen = r.where[0].locId; renderDest(); }
        debSuggest();
      } else h = '<div class="hint">🆕 New barcode' + (got.length ? ' (' + got.join(', ') + ' filled in)' : '') + '. Fill in the rest once and next time this barcode fills everything in by itself.</div>';
      if ($('bcInfo')) $('bcInfo').innerHTML = h;
    }).catch(() => { if ($('bcInfo')) $('bcInfo').innerHTML = '<div class="hint">Barcode read' + (got.length ? ': filled in ' + got.join(', ') : '') + '.</div>'; });
  }
}
act('addScanBarcode', addScanBarcode);

function setStorage(s) { ADD.storage = s; $$('#seg button').forEach(b => b.classList.toggle('on', b.dataset.s === s)); renderDest(); suggestNow(); }
act('storage', d => setStorage(d.s));

function renderDest() {
  const dest = $('dest'); if (!dest) return;
  if (ADD.storage === 'Room') {
    dest.innerHTML = '<div id="chosen" style="margin-top:12px"></div><div id="sugg"></div><button class="sec full" style="margin-top:6px" data-act="chooseSpot">📍 Choose a drawer / shelf</button>';
    showChosen(); suggestNow();
    return;
  }
  const r = ADD.ai || {}, F = ADD.fill, v = (k, d) => esc(F[k] || d || '');
  dest.innerHTML = '<div class="hint">❄️ <b>' + ADD.storage + '</b> items are logged in the inventory\'s Cold Items tab and sent to the Data Matrix automatically. The box position it gives fills in by itself.</div>' +
    '<div class="row"><div><label for="cKind">Kind</label><select id="cKind">' + ['Reagent', 'Aliquot'].map(t => '<option' + (t === F.cKind ? ' selected' : '') + '>' + t + '</option>').join('') + '</select></div>' +
    '<div><label for="cType">Type</label><select id="cType">' + ['Chemical (Powder)', 'Chemical Liquid', 'Antibody', 'Enzyme', 'Kit', 'Buffer', 'Media', 'Primer', 'Other'].map(t => '<option' + (t === (F.cType || r.type) ? ' selected' : '') + '>' + t + '</option>').join('') + '</select></div></div>' +
    '<div class="row"><div><label for="cCas">CAS #</label><input id="cCas" value="' + v('cCas', r.cas_no) + '"></div><div><label for="cPurity">Purity</label><input id="cPurity" value="' + v('cPurity', r.purity) + '"></div></div>' +
    '<div class="row"><div><label for="cMw">Mol. weight</label><input id="cMw" value="' + v('cMw', r.mol_wt) + '"></div><div><label for="cVials">Vials</label><input id="cVials" inputmode="numeric" value="' + v('cVials') + '"></div></div>' +
    '<label for="cBox">Box / slot (optional)</label><input id="cBox" list="boxList" placeholder="e.g. Case R16" value="' + v('cBox') + '"><datalist id="boxList"></datalist>' +
    '<div class="muted small" id="boxHint" style="margin-top:4px"></div><div id="sugg"></div>';
  call('api_coldBoxes', ADD.storage).then(bx => {
    if (!$('boxList')) return;
    $('boxList').innerHTML = bx.map(b => '<option value="' + esc(b.box) + '">' + esc(b.n + ' items' + (b.location ? ' · ' + b.location : '')) + '</option>').join('');
    if (bx.length) $('boxHint').textContent = 'Most used at ' + ADD.storage + ': ' + bx.slice(0, 4).map(b => b.box).join(', ') + '. Check free slots in VialTrack.';
  }).catch(() => {});
  suggestNow();
}
function showChosen() {
  const el = $('chosen'); if (!el) return;
  const l = loc(ADD.chosen);
  el.innerHTML = l ? '<div class="opt on">' + thumbHtml(locPhoto(l), '🗄') + '<div><b>✓ ' + esc(l.name) + '</b><div class="muted small">' + esc(l.area) + '</div></div></div>' : '';
}
act('chooseSpot', () => pickLocation('Where will you put it?', null, id => { ADD.chosen = id; showChosen(); suggestNow(); }, val('fName') + ' ' + val('fDesc')));

const debSuggest = debounce(() => suggestNow(), 500);
function suggestNow() {
  const name = val('fName');
  if (!name || !$('sugg')) return;
  call('api_suggest', name + ' ' + val('fDesc')).then(r => {
    const box = $('sugg'); if (!box) return;
    if (ADD.storage === 'Room') {
      const s = (r.dry || []).filter(x => x.locId !== ADD.chosen && loc(x.locId)).slice(0, 3);
      if (!ADD.chosen && s.length) { ADD.chosen = s[0].locId; showChosen(); }
      box.innerHTML = s.length ? '<div class="sect"><span>⭐ Similar items are here</span></div>' + s.map(x => { const l = loc(x.locId); return '<button class="opt" data-act="pickSug" data-id="' + esc(l.id) + '">' + thumbHtml(locPhoto(l), '🗄') + '<div style="min-width:0;text-align:left"><b>' + esc(l.name) + '</b><div class="muted small">Has: ' + esc(x.matches.join(', ')) + '</div></div></button>'; }).join('')
        : (ADD.chosen ? '' : '<div class="hint">Nothing similar is stored yet. Please choose where to put it.</div>');
    } else {
      box.innerHTML = (r.cold || []).length ? '<div class="sect"><span>Similar items already in cold storage</span></div>' + r.cold.map(c => {
        const b = String(c.box || '').split(/;\s*/)[0].split('_')[0];
        return '<button class="opt" data-act="pickBox" data-box="' + esc(b) + '"><div class="thumb">❄️</div><div style="text-align:left"><b>' + esc(c.name) + '</b> <span class="pill cold">' + esc(c.storage) + '</span><div class="muted small">' + esc(c.box || '') + (c.location ? ' · ' + esc(c.location) : '') + '</div></div></button>';
      }).join('') + '<div class="muted small">Tap one to use the same box.</div>' : '';
    }
  }).catch(() => {});
}
act('pickSug', d => { ADD.chosen = d.id; showChosen(); suggestNow(); });
act('pickBox', d => { if (d.box && $('cBox')) { $('cBox').value = d.box; ADD.fill.cBox = d.box; toast('Box set to ' + d.box); } });

const bcPayload = () => { const b = ADD.barcode; return b ? { key: b.key, cat: b.cat || '', lot: b.lot || '', format: b.format || '' } : null; };
act('saveAdd', () => {
  const name = val('fName');
  if (!name) { toast('Please add the item name'); $('fName').focus(); return; }
  needName(() => {
    const qtyTxt = val('fQty'), photos = ADD.photos.map(img64);
    if (ADD.storage === 'Room') {
      if (!ADD.chosen) { toast('Pick where it goes'); return pickLocation('Where will you put it?', null, id => { ADD.chosen = id; showChosen(); }, name); }
      const desc = [val('fDesc'), val('fCompany'), val('fAmount'), val('fCat') && 'Cat ' + val('fCat'), val('fLot') && 'Lot ' + val('fLot'), val('fExp') && 'Exp ' + val('fExp')].filter(Boolean).join(' · ');
      const id = newItemId(), to = ADD.chosen;
      change('api_addItem', { id, locId: to, item: name, description: desc, qty: /^\d+$/.test(qtyTxt) ? Number(qtyTxt) : '', photos, who: WHO,
        company: val('fCompany'), cat_no: val('fCat'), amount: val('fAmount'), barcode: bcPayload(), tags: ADD.tags || '' });
      ADD = null;
      toast('✅ Added to ' + shortN(loc(to)) + (photos.length ? '. Photos upload in the background.' : ''));
      go('#/loc/' + to + '/' + id, true);
    } else {
      busy(true, 'Sending to ' + ADD.storage + ' storage…');
      const st = ADD.storage;
      now('api_addCold', {
        storage: st, name, company: val('fCompany'), cat_no: val('fCat'), lot_no: val('fLot'), amount: val('fAmount'),
        comment: [val('fDesc'), val('fExp') && 'Exp ' + val('fExp')].filter(Boolean).join(' · '),
        kind: val('cKind'), type: val('cType'), form: (ADD.ai && ADD.ai.form) || '', vials: val('cVials') || qtyTxt,
        cas_no: val('cCas'), purity: val('cPurity'), mol_wt: val('cMw'), batch_no: (ADD.ai && ADD.ai.batch_no) || '',
        box: val('cBox'), photos, who: WHO, barcode: bcPayload()
      }, { timeout: 120000 }).then(() => {
        busy(false); ADD = null;
        frame('add', 'Saved', 0);
        main('<div class="card center pad"><div style="font-size:46px">❄️</div><h2>Sent to ' + esc(st) + ' storage</h2><p><b>' + esc(name) + '</b> was added to the Chemicals &amp; Reagents sheet.</p>' +
          '<p class="muted">It is logged in the Cold Items tab and sent to the Data Matrix. The box position fills in by itself after the Data Matrix syncs.</p>' +
          '<button class="full" data-act="addCold">＋ Add another cold item</button><div class="gap8"></div><button class="sec full" data-go="#/cold">❄️ See cold items and their positions</button></div>');
      }).catch(fail);
    }
  });
});

route('/add', start);
route('/add/full', () => form(''), { depth: 1 });
route('/add/full/([^/]+)', form, { depth: 1 });
route('/add/form', () => import('./scan.js').then(m => m.typeNew('')), { depth: 1 });
route('/add/form/([^/]+)', id => import('./scan.js').then(m => m.typeNew(id)), { depth: 1 });

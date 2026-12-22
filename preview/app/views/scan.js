/* "Scan new items": unpacking a delivery. Photo after photo; the lens names and counts each one, you check it, and it is saved
   straight into the inventory (drawer/shelf → Items tab, Drawers/Shelves tabs, Data Matrix DRAWERS_SHELVES;
   4°C/−20°C/−80°C → SUPPLY_SHEET → Data Matrix). If the lab already has it, it adds to that item instead of making a copy. */
import { $, $$, esc, icon, newItemId, shortN, areaShort, locPhoto } from '../util.js';
import { D, loc, item, change, bump } from '../store.js';
import { route, frame, main, act, go, busy, toast, fail, needName, WHO } from '../ui.js';
import { call } from '../api.js';
import { takePhoto, prepPhoto, img64 } from '../camera.js';
import { pickLocation } from './picker.js';
import { thumbHtml } from './parts.js';

let S = null;          // this unpacking session: {spot, done: [], cur}
const COLD = ['4C', '-20C', '-80C'];
const tempLabel = s => (s === 'Room' ? '🏠 Room' : '❄️ ' + s.replace('C', '°C').replace('-', '−'));

function startView() {
  if (!S) S = { spot: '', done: [], cur: null };
  frame('add', 'Scan new items', 1);
  if (S.cur) return review();
  const l = loc(S.spot);
  main('<div class="card"><h3 style="margin:0 0 4px">Unpacking a delivery?</h3><p class="muted" style="margin:0">Take one photo per item. The lens names it, reads the label and counts it. Check it, tap Save, and take the next one. Each item goes straight into the inventory and its sheets.</p></div>' +
    '<div class="sect"><span>Where are they going?</span></div>' +
    '<button class="opt' + (S.spot ? '' : ' on') + '" data-act="scSpot" data-v=""><div class="thumb">✨</div><div style="text-align:left"><b>Suggest a spot for each item</b><div class="muted small">Next to similar things already in the lab</div></div></button>' +
    (l ? '<div class="opt on">' + thumbHtml(locPhoto(l), '🗄') + '<div><b>✓ All into ' + esc(l.name) + '</b><div class="muted small">' + esc(l.area) + '</div></div></div>' : '') +
    '<button class="sec full" data-act="scChoose">📍 Put them all in one drawer / shelf</button>' +
    '<button class="bigbtn" style="margin-top:14px" data-act="scShot">📷 Scan the first item</button>' +
    doneList());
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
act('scDone', () => { S.cur = null; startView(); });

function shoot() {
  if (!D.aiEnabled) return toast('Turn on AI first (setup step 5) to scan items');
  takePhoto('One item: fill the frame, label facing you').then(prepPhoto).then(p => {
    busy(true, 'Reading it…');
    const imgs = [img64(p.full)]; if (p.crop) imgs.push(img64(p.crop));
    return call('api_lens', { images: imgs, barcode: p.barcode }, { timeout: 90000, ai: true }).then(r => {
      busy(false);
      const cold = COLD.indexOf(r.storage) >= 0 ? r.storage : 'Room';
      let spot = S.spot;
      if (!spot && cold === 'Room' && r.suggest && r.suggest.dry) { const t = r.suggest.dry.find(x => loc(x.locId)); if (t) spot = t.locId; }
      S.cur = { r, photo: p.full, name: r.name || '', qty: Number(r.count) || 1, storage: cold, spot, match: null };
      if (location.hash !== '#/add/scan') go('#/add/scan'); else review();
    });
  }).catch(fail);
}

function review() {
  const c = S.cur, r = c.r, l = loc(c.spot);
  const ms = (r.matches || []).map(m => item(m.id)).filter(Boolean).slice(0, 2);
  const gs = (r.guesses || []).map(g => g.name).filter(n => n && n !== c.name).slice(0, 3);
  frame('add', 'Scan new items', 1);
  main('<div class="scanrev"><img src="' + c.photo + '" alt=""><div><b>' + esc(r.company || r.brand || '') + '</b>' +
    '<div class="muted small">' + [r.cat_no && 'Cat ' + r.cat_no, r.lot_no && 'Lot ' + r.lot_no, r.expiry && 'Exp ' + r.expiry, r.amount].filter(Boolean).map(esc).join(' · ') + '</div></div></div>' +
    (ms.length ? '<div class="sect"><span>Already in your lab: add to it?</span></div>' + ms.map(i => { const il = loc(i.locId); return '<button class="opt' + (c.match === i.id ? ' on' : '') + '" data-act="scMatch" data-id="' + esc(i.id) + '">' + thumbHtml('', icon(i.item)) + '<div style="text-align:left;min-width:0"><b>' + esc(i.item) + '</b><div class="muted small">' + esc(il ? shortN(il) + ' · ' + areaShort(il.area) : 'Needs a spot') + ' · ' + esc(i.qty === '' ? 'not counted' : i.qty + ' now') + '</div></div></button>'; }).join('') +
      (c.match ? '<button class="sec sm" data-act="scMatch" data-id="">No, it\'s a new item</button>' : '') : '') +
    (c.match ? '' :
      '<label for="scName">Name</label><input id="scName" value="' + esc(c.name) + '">' +
      (gs.length ? '<div class="chips">' + gs.map(g => '<button type="button" data-act="scName" data-n="' + esc(g) + '">' + esc(g) + '</button>').join('') + '</div>' : '')) +
    '<label>How many</label><div class="stepper"><button data-act="scQty" data-d="-1" aria-label="One less">−</button><b id="scQ">' + c.qty + '</b><button data-act="scQty" data-d="1" aria-label="One more">＋</button></div>' +
    (c.match ? '' :
      '<div class="seg">' + ['Room'].concat(COLD).map(s => '<button data-act="scTemp" data-s="' + s + '" class="' + (s === c.storage ? 'on' : '') + '">' + tempLabel(s) + '</button>').join('') + '</div>' +
      (c.storage === 'Room' ? '<button class="opt' + (l ? ' on' : '') + '" data-act="scWhere" style="margin-top:10px">' + (l ? thumbHtml(locPhoto(l), '🗄') + '<div style="text-align:left"><b>📍 ' + esc(l.name) + '</b><div class="muted small">' + esc(l.area) + ' · tap to change</div></div>' : '<div class="thumb">📍</div><b>Choose a drawer / shelf</b>') + '</button>'
        : '<div class="hint">Goes to SUPPLY_SHEET and the Data Matrix, which gives it a box position.</div>')) +
    '<div class="row" style="margin-top:12px"><button class="sec" data-act="scSkip">Skip</button><button class="green" data-act="scSave">✓ Save & scan next</button></div>' +
    '<button class="sec full" style="margin-top:8px" data-act="scSaveStop">✓ Save, that was the last one</button>' + doneList());
}
const keepName = () => { if ($('scName')) S.cur.name = $('scName').value.trim(); };
act('scMatch', d => { keepName(); S.cur.match = d.id || null; review(); });
act('scName', d => { S.cur.name = d.n; review(); });
act('scQty', d => { keepName(); S.cur.qty = Math.max(0, S.cur.qty + Number(d.d)); $('scQ').textContent = S.cur.qty; });
act('scTemp', d => { keepName(); S.cur.storage = d.s; review(); });
act('scWhere', () => { keepName(); pickLocation('Where does it go?', null, id => { S.cur.spot = id; review(); }, S.cur.name); });
act('scSave', () => save(true));
act('scSaveStop', () => save(false));

function save(next) {
  keepName();
  const c = S.cur, r = c.r;
  needName(() => {
    if (c.match) {
      const i = item(c.match), il = loc(i.locId);
      bump(c.match, c.qty, WHO);
      S.done.push({ name: i.item, qty: '+' + c.qty, where: il ? shortN(il) : 'To place' });
    } else {
      if (!c.name) { toast('Give it a name'); return; }
      const photos = [img64(c.photo)];
      if (c.storage === 'Room') {
        if (!c.spot) { toast('Choose where it goes'); return pickLocation('Where does it go?', null, id => { c.spot = id; review(); }, c.name); }
        const desc = [r.description, r.company || r.brand, r.amount, r.cat_no && 'Cat ' + r.cat_no, r.lot_no && 'Lot ' + r.lot_no, r.expiry && 'Exp ' + r.expiry].filter(Boolean).join(' · ');
        change('api_addItem', { id: newItemId(), locId: c.spot, item: c.name, description: desc, qty: c.qty, photos, who: WHO, company: r.company || r.brand || '', cat_no: r.cat_no || '', amount: r.amount || '', tags: r.tags || '', note: 'Scan new items' });
        S.done.push({ name: c.name, qty: c.qty, where: shortN(loc(c.spot)) });
      } else {
        const entry = { name: c.name, qty: c.qty, where: tempLabel(c.storage) + ' · sending…' };
        S.done.push(entry);
        call('api_addCold', { storage: c.storage, name: c.name, company: r.company || r.brand || '', cat_no: r.cat_no || '', lot_no: r.lot_no || '', amount: r.amount || '',
          comment: [r.description, r.expiry && 'Exp ' + r.expiry].filter(Boolean).join(' · '), kind: 'Reagent', type: r.type || '', form: r.form || '', vials: String(c.qty),
          cas_no: r.cas_no || '', purity: r.purity || '', mol_wt: r.mol_wt || '', batch_no: r.batch_no || '', photos, who: WHO }, { timeout: 120000 })
          .then(() => { entry.where = tempLabel(c.storage) + ' · sent to Data Matrix'; }).catch(e => { entry.where = '⚠️ Not saved: ' + e.message; toast('⚠️ ' + c.name + ' was not saved: ' + e.message); });
      }
    }
    toast('✅ Saved ' + (c.match ? item(c.match).item : c.name));
    S.cur = null;
    if (next) shoot(); else startView();
  });
}

act('scanNew', () => { S = { spot: '', done: [], cur: null }; go('#/add/scan'); });
route('/add/scan', startView, { depth: 1 });

/* The lens: one photo -> what it is (top 3 guesses), a count with tappable dots, what the label says,
   and whether the lab already has it (restock / take out / set count) or it's new (fills in the add form). */
import { $, $$, esc, icon, needleDot, shortN, areaShort, itemPhoto } from '../util.js';
import { D, item, loc, change, bump } from '../store.js';
import { route, frame, main, act, go, sheet, closeSheet, busy, toast, fail, WHO, needName } from '../ui.js';
import { call } from '../api.js';
import { takePhoto, prepPhoto, toJpeg, img64 } from '../camera.js';
import { thumbHtml } from './parts.js';
import { startAdd } from './add.js';
import { broughtIn } from './loc.js';

let LENS = null;

export function lensFlow(o) {
  o = o || {};
  if (!D.aiEnabled) { if (o.mode === 'add') return startAdd({ locId: o.locId }); return toast('Turn on AI first (setup step 5) to use the lens'); }
  takePhoto('Fill the frame with it. For labels, get close and hold still.').then(prepPhoto).then(p => run(o, p)).catch(fail);
}
/** The lens on a photo that was already taken (the Scan button's shutter). */
export function lensOnFile(o, file) {
  if (!D.aiEnabled) return toast('Turn on AI first (setup step 5) to use the lens');
  prepPhoto(file).then(p => run(o, p)).catch(fail);
}
function run(o, p, extra) {
  busy(true, extra ? 'Reading the close-up…' : 'Identifying and counting… (usually 10–40 s)');
  const t0 = Date.now(), imgs = [img64(p.full)];
  if (extra) imgs.push(img64(extra)); else if (p.crop) imgs.push(img64(p.crop));
  return call('api_lens', { images: imgs, barcode: p.barcode }, { timeout: 90000, ai: true }).then(r => {
    busy(false); r.secs = Math.round((Date.now() - t0) / 1000);
    LENS = { r, photo: p.full, p, o, dots: (r.points || []).slice() };
    go('#/lens');
  });
}
const count = () => LENS.dots.length || Number(LENS.r.count) || 0;

function result() {
  if (!LENS) return go('#/', true);
  const { r, o } = LENS;
  frame(o.mode === 'add' ? 'add' : 'home', 'The lens sees', 1);
  const ms = (r.matches || []).map(m => ({ m, i: item(m.id) })).filter(x => x.i);
  const gs = (r.guesses && r.guesses.length ? r.guesses : [{ name: r.name, confidence: 100, why: r.description || '' }]).filter(x => x.name);
  const hardToRead = r.label_readable === 'partly' || (r.label_readable === 'no' && r.confidence !== 'high');
  main('<div class="shot" id="shot"><img src="' + LENS.photo + '" alt="Your photo"></div>' +
    '<div class="cnt"><span>Tap a dot to remove it, tap the photo to add one</span><span style="white-space:nowrap"><b id="cn">0</b> ' + esc(r.count_unit || 'units') + '</span></div>' +
    '<div class="mini"><span>' + needleDot(r.name + ' ' + (r.gauge || '')) + esc(r.name || 'Unknown') + '</span>' + (r.company || r.brand ? '<span>' + esc(r.company || r.brand) + '</span>' : '') +
    (r.cat_no ? '<span>Cat ' + esc(r.cat_no) + '</span>' : '') + (r.lot_no ? '<span>Lot ' + esc(r.lot_no) + '</span>' : '') + (r.expiry ? '<span>Exp ' + esc(r.expiry) + '</span>' : '') +
    (LENS.p && LENS.p.barcode ? '<span>▮▮▮ barcode read</span>' : '') + '<span>⏱ ' + r.secs + ' s</span></div>' +
    (r.text ? '<details class="card readtxt"><summary class="small"><b>🔤 Read on the label</b> <span class="muted">(tap to see)</span></summary><div class="small pre">' + esc(String(r.text).replace(/\s*\/\s*/g, '\n')) + '</div></details>' : '') +
    (hardToRead ? '<div class="hint flexrow"><span style="flex:1">' + (r.text ? 'Some of the label was hard to read.' : 'No label text could be read.') + ' A close-up of the label, flat and in focus, fixes most of it.</span><button class="sm" data-act="closeUp">📷 Close-up</button></div>' : '') +
    (ms.length ? '<div class="sect"><span>Already in your lab · is it one of these?</span></div>' + ms.map(x => {
      const l = loc(x.i.locId);
      return '<div class="card match">' + thumbHtml(itemPhoto(x.i), icon(x.i.item)) + '<div class="t"><b>' + esc(x.i.item) + '</b><span class="where' + (l ? '' : ' none') + '">📍 ' + esc(l ? shortN(l) + ' · ' + areaShort(l.area) : 'Needs a spot') + '</span> <span class="why">' +
        (x.i.qty === '' ? 'not counted' : esc(x.i.qty) + ' in stock') + (x.m.why ? ' · ' + esc(x.m.why) : '') + '</span></div><button class="pk" data-act="match" data-id="' + esc(x.i.id) + '">This one</button></div>';
    }).join('') : '') +
    '<div class="sect"><span>' + (ms.length ? 'Or is it something new?' : 'What it looks like') + ' · tap the right one</span></div>' + gs.map((x, k) =>
      '<button class="card guess" data-act="guess" data-k="' + k + '"><div style="flex:1;min-width:0;text-align:left"><b>' + esc(x.name) + '</b><div class="why">' + esc(x.why || '') + '</div><div class="bar"><i style="width:' + Math.max(3, Math.min(100, Number(x.confidence) || 0)) + '%"></i></div></div><span class="pc">' + (Number(x.confidence) || 0) + '%</span></button>').join('') +
    '<div class="card flexrow"><span style="flex:1;font-size:13px;color:#64748b">Not right? Tell the lens what it is; it learns for next time.</span><button class="sec sm" data-act="fixLens">✎ Correct it</button></div>');
  LENS.gs = gs;
  const shot = $('shot');
  const paint = () => {
    $$('#shot .dot').forEach(d => d.remove());
    LENS.dots.forEach((p, k) => {
      const d = document.createElement('span'); d.className = 'dot'; d.style.left = (p[0] / 10) + '%'; d.style.top = (p[1] / 10) + '%'; d.style.animationDelay = Math.min(k * 60, 900) + 'ms'; d.textContent = k + 1;
      d.onclick = e => { e.stopPropagation(); LENS.dots.splice(k, 1); paint(); };
      shot.appendChild(d);
    });
    $('cn').textContent = count();
  };
  shot.onclick = e => { const b = shot.getBoundingClientRect(); LENS.dots.push([(e.clientX - b.left) / b.width * 1000, (e.clientY - b.top) / b.height * 1000]); paint(); };
  paint();
}

act('lensFind', () => lensFlow({ mode: 'find' }));
act('lensAdd', d => lensFlow({ mode: 'add', locId: d.loc || '' }));
act('closeUp', () => { const keep = LENS; takePhoto('Close-up of the label: flat, in focus, filling the frame').then(f => toJpeg(f, 2048, 0.9)).then(u => run(keep.o, keep.p, u)).catch(fail); });
act('guess', d => newFromLens(LENS.gs[Number(d.k)].name));
act('match', d => confirmMatch(d.id));
act('fixLens', () => {
  const r = LENS.r;
  sheet('<h3>What is it really?</h3><input id="fx" value="' + esc(r.name || '') + '"><input id="fxn" placeholder="What gives it away? (optional, e.g. pink hub, blue lid)" style="margin-top:8px"><p class="muted small">Saved in the Lens hints tab, so next time a photo like this is named correctly.</p><button class="full" id="fs">Save and use this name</button>');
  $('fs').onclick = () => {
    const right = $('fx').value.trim(); if (!right) return;
    call('api_lensHint', { wrong: r.name, right, note: $('fxn').value, who: WHO }).catch(() => {});
    closeSheet(); toast('✓ Learned: ' + right.slice(0, 30)); newFromLens(right);
  };
});

function confirmMatch(id) {
  const i = item(id), n = count(), q = i.qty === '' ? 0 : Number(i.qty), l = loc(i.locId);
  sheet('<div class="match" style="margin-bottom:8px">' + thumbHtml(itemPhoto(i), icon(i.item)) + '<div class="t"><b>' + esc(i.item) + '</b>' + (l ? '<span class="where">📍 ' + esc(shortN(l)) + ' · ' + esc(areaShort(l.area)) + '</span>' : '') + '</div></div>' +
    '<p>The lens counted <b>' + n + '</b>. What are you doing?</p>' +
    '<button class="full" id="cA">＋ Restocking: add ' + n + ' (' + q + ' → ' + (q + n) + ')</button><div class="gap8"></div>' +
    '<button class="sec full" id="cT">− Taking ' + n + ' out (' + q + ' → ' + Math.max(0, q - n) + ')</button><div class="gap8"></div>' +
    '<button class="sec full" id="cS">= That\'s all there is: set to ' + n + '</button><div class="gap8"></div>' +
    '<button class="sec full" id="cO">Just show me where it is</button>');
  const show = () => go(i.locId ? '#/loc/' + i.locId + '/' + id : '#/inbox');
  const done = (fn, msg, undo) => needName(() => { closeSheet(); fn(); toast(msg, undo); show(); });
  $('cA').onclick = () => needName(() => { closeSheet(); bump(id, n, WHO); toast('Added ' + n + ' · now ' + (q + n) + '. Now: print, stick, place.'); if (i.locId && loc(i.locId)) broughtIn(id); else show(); });
  $('cT').onclick = () => done(() => bump(id, -n, WHO), 'Took ' + n + ' out', () => bump(id, n, WHO));
  $('cS').onclick = () => done(() => change('api_updateItem', { itemId: id, qty: n, who: WHO }), 'Count set to ' + n, () => change('api_updateItem', { itemId: id, qty: i.qty, who: WHO }));
  $('cO').onclick = () => { closeSheet(); show(); };
}

function newFromLens(name) {
  const r = LENS.r, o = LENS.o;
  let locId = o.locId || '';
  if (!locId && r.suggest && r.suggest.dry) { const top = r.suggest.dry.find(x => loc(x.locId)); if (top) locId = top.locId; }
  startAdd({
    locId, fromLens: true, ai: r, tags: r.tags || '', photos: [LENS.photo],
    storage: r.storage && r.storage !== 'Room temp' ? r.storage : 'Room',
    fill: { fName: name, fCompany: r.company || r.brand, fCat: r.cat_no, fLot: r.lot_no, fAmount: r.amount || r.size, fDesc: r.description,
      fExp: /^\d{4}-\d{2}-\d{2}$/.test(r.expiry || '') ? r.expiry : '', fQty: String(count() || '') }
  });
}

route('/lens', result, { depth: 1 });

/* Weekly audit (walk the drawers, confirm or fix counts) and the one-photo drawer check. */
import { $, $$, esc, icon, niceDate, shortN, plural, locPhoto } from '../util.js';
import { D, loc, itemsIn, change } from '../store.js';
import { route, frame, main, act, go, busy, toast, fail, needName, WHO, viewer } from '../ui.js';
import { call } from '../api.js';
import { takePhoto, toJpeg, img64, scanLabel } from '../camera.js';
import { thumbHtml, areaColor } from './parts.js';
import { checkedThisWeek } from './home.js';

let TAB = 'todo';
function nextUnchecked(after) {
  const L = D.locations, i0 = after ? L.findIndex(l => l.id === after) + 1 : 0;
  for (let k = 0; k < L.length; k++) { const l = L[(i0 + k) % L.length]; if (!checkedThisWeek(l.id)) return l; }
  return null;
}

function audit() {
  frame('more', 'Weekly audit', 0);
  if (!D.audit) return main('<div class="busy inline"><div class="spin"></div>Loading…</div>');
  const L = D.locations, done = L.filter(l => checkedThisWeek(l.id)), todo = L.filter(l => !checkedThisWeek(l.id));
  const pct = L.length ? Math.round(done.length * 100 / L.length) : 0;
  let h = '<div class="hello"><h2>🔎 Week of ' + esc(niceDate(D.audit.weekStart)) + '</h2><div class="sub">' + done.length + ' of ' + L.length + ' drawers and shelves checked</div><div class="prog"><i style="width:' + pct + '%"></i></div></div>' +
    '<div class="row" style="margin:12px 0">' + (todo.length ? '<button class="green" data-go="#/audit/' + esc(nextUnchecked().id) + '">▶ Start with the next one</button>' : '<div class="ok" style="margin:0;flex:1">🎉 Everything is checked this week!</div>') +
    '<button class="sec" data-act="auditScan">📷 Scan a label</button></div>' +
    '<div class="seg two"><button class="' + (TAB === 'todo' ? 'on' : '') + '" data-act="audTab" data-t="todo">To check (' + todo.length + ')</button><button class="' + (TAB === 'done' ? 'on' : '') + '" data-act="audTab" data-t="done">Done (' + done.length + ')</button></div>';
  let area = null;
  const list = TAB === 'todo' ? todo : done;
  list.forEach(l => {
    if (l.area !== area) { area = l.area; h += '<div class="sect"><span>' + esc(area || 'Other') + '</span></div>'; }
    const x = D.audit.last[l.id], c = areaColor(l.area), n = itemsIn(l.id).length;
    const sub = checkedThisWeek(l.id) ? x.result + ' · ' + niceDate(x.date) + (x.who ? ' · ' + x.who : '') : (x ? 'Last checked ' + niceDate(x.date) : 'Never checked');
    h += '<button class="card loc" style="--acc:' + c[0] + ';--acc2:' + c[1] + '" data-go="#/audit/' + esc(l.id) + '">' + thumbHtml(locPhoto(l), l.type === 'Shelf' ? '📚' : '🗄') +
      '<div class="t"><b>' + esc(shortN(l)) + '</b><div class="muted">' + esc(sub) + '</div></div><span class="pill">' + plural(n, 'item') + '</span></button>';
  });
  if (!list.length) h += '<p class="muted center">' + (TAB === 'todo' ? 'Nothing left to check.' : 'Nothing checked yet this week.') + '</p>';
  main(h);
}
act('audTab', d => { TAB = d.t; audit(); });
act('auditScan', () => scanLabel(id => go('#/audit/' + id)));

function auditLoc(id) {
  const l = loc(id); if (!l) return go('#/audit', true);
  frame('more', 'Check ' + shortN(l), 1);
  const its = itemsIn(id), x = D.audit && D.audit.last[id], ph = locPhoto(l, 1200);
  let h = (ph ? '<img class="hero-photo" src="' + esc(ph) + '" data-act="view" data-src="' + esc(ph) + '" alt="">' : '') +
    '<div class="hint" style="margin-top:0">Open it and look inside. Fix any count that is wrong, tap <b>Not here</b> for anything missing, then confirm.' +
    (D.aiEnabled ? ' Or let the camera compare it: <button class="sm sec" data-act="check" data-id="' + esc(id) + '">📷 Photo check</button>' : '') +
    (x ? '<br><span class="small">Last checked ' + esc(niceDate(x.date)) + (x.who ? ' by ' + esc(x.who) : '') + '</span>' : '') + '</div>';
  if (!its.length) h += '<p class="muted">Nothing is listed here.</p>';
  its.forEach((i, k) => {
    h += '<div class="card aud" id="ar' + k + '"><div class="row" style="align-items:center"><div style="flex:1"><b>' + esc(i.item) + '</b>' + (i.description ? '<div class="muted small">' + esc(i.description) + '</div>' : '') + '</div>' +
      '<span class="qty"><button data-act="audStep" data-k="' + k + '" data-d="-1" aria-label="Less">−</button><input id="aq' + k + '" inputmode="numeric" value="' + esc(i.qty) + '" placeholder="?" aria-label="Count of ' + esc(i.item) + '"><button data-act="audStep" data-k="' + k + '" data-d="1" aria-label="More">＋</button></span></div>' +
      '<label class="miss"><input type="checkbox" id="am' + k + '" data-k="' + k + '"> Not here</label></div>';
  });
  h += '<button class="sec full" style="margin:6px 0 12px" data-act="typeHere" data-loc="' + esc(id) + '">＋ Something here is not listed</button>' +
    '<label for="aNote">Notes (optional)</label><input id="aNote" placeholder="e.g. needs tidying, label torn">' +
    '<button class="green full big" style="margin-top:14px" data-act="audConfirm" data-id="' + esc(id) + '">✓ Confirm ' + esc(shortN(l)) + '</button>';
  main(h);
  $$('#main .miss input').forEach(c => { c.onchange = () => $('ar' + c.dataset.k).classList.toggle('gone', c.checked); });
}
act('audStep', d => { const el = $('aq' + d.k); let v = parseInt(el.value, 10); if (isNaN(v)) v = 0; el.value = Math.max(0, v + Number(d.d)); });
act('audConfirm', d => {
  const id = d.id, its = itemsIn(id), qty = {}, missing = [];
  its.forEach((i, k) => {
    if ($('am' + k).checked) { missing.push(i.id); return; }
    const v = $('aq' + k).value.trim();
    if (v !== '' && v !== String(i.qty)) qty[i.id] = /^\d+$/.test(v) ? Number(v) : v;
  });
  needName(() => {
    change('api_auditCheck', { locId: id, who: WHO, qty, missing, note: $('aNote').value.trim() });
    const n = Object.keys(qty).length + missing.length;
    toast(n ? '✏️ Saved ' + plural(n, 'fix', 'fixes') : '✅ Checked');
    const nx = nextUnchecked(id);
    if (!nx) return go('#/audit', true);
    frame('more', 'Weekly audit', 1);
    main('<div class="card center pad"><div style="font-size:44px">✅</div><h2>Saved</h2><p>Next up: <b>' + esc(shortN(nx)) + '</b><br><span class="muted">' + esc(nx.area) + '</span></p>' +
      '<button class="green full" data-go="#/audit/' + esc(nx.id) + '">▶ Check ' + esc(shortN(nx)) + '</button><div class="gap8"></div>' +
      '<button class="sec full" data-act="auditScan">📷 Scan a different label</button><div class="gap8"></div><button class="sec full" data-go="#/audit">See the list</button></div>');
  });
});

/* ---------- one photo of the whole drawer vs the sheet ---------- */
let CHECK = null;
act('check', d => {
  const id = d.id;
  if (!D.aiEnabled) return go('#/audit/' + id);
  takePhoto('Open it fully and fit everything in one photo').then(f => toJpeg(f, 1600, 0.85)).then(u => {
    busy(true, 'Comparing with the sheet…');
    return call('api_checkDrawer', { locId: id, images: [img64(u)] }, { timeout: 90000, ai: true }).then(r => { busy(false); CHECK = { id, r, photo: u }; go('#/check/' + id); });
  }).catch(fail);
});
function checkResult(id) {
  if (!CHECK || CHECK.id !== id) return go('#/loc/' + id, true);
  const { r, photo } = CHECK, l = loc(id);
  frame('places', 'Check ' + shortN(l), 1);
  const rows = itemsIn(id).map(i => ({ i, x: (r.rows || []).find(y => y.id === i.id) }));
  const diffs = rows.filter(o => o.x && String(o.x.seen) !== String(o.i.qty));
  const lbl = 'style="margin:0;display:flex;gap:6px;align-items:center;color:var(--ink)"';
  main('<img src="' + photo + '" class="checkphoto" alt="Your photo">' +
    '<div class="answer"><div class="lbl">✨ Drawer check</div>' + esc(r.summary || '') + ' ' + plural(diffs.length, 'count') + ' differ' + ((r.extras || []).length ? ', ' + r.extras.length + ' not on the sheet' : '') + '. Nothing changes until you save.</div>' +
    '<div class="card">' + rows.map(o => {
      const same = !o.x || String(o.x.seen) === String(o.i.qty);
      return '<div class="diff"><span class="e">' + icon(o.i.item) + '</span><div class="t">' + esc(o.i.item) + '<small>Sheet ' + esc(o.i.qty === '' ? '?' : o.i.qty) + ' · camera ' + (o.x ? esc(o.x.seen) + (o.x.sure ? '' : ' (unsure)') : 'can\'t tell') + '</small></div>' +
        (same ? '<span class="okc">✓</span>' : '<label ' + lbl + '><input type="checkbox" data-use="' + esc(o.i.id) + '" data-n="' + esc(o.x.seen) + '" checked class="cb">Use ' + esc(o.x.seen) + '</label>') + '</div>';
    }).join('') +
    (r.extras || []).map((e, k) => '<div class="diff"><span class="e">' + icon(e.name) + '</span><div class="t">' + esc(e.name) + '<small>Not on the sheet · ' + esc(e.count) + ' seen</small></div><label ' + lbl + '><input type="checkbox" data-add="' + k + '" checked class="cb">Add</label></div>').join('') +
    '</div><button class="full big" data-act="saveCheck" data-id="' + esc(id) + '">✓ Save and mark checked for this week</button>');
}
act('saveCheck', d => {
  const qty = {}, add = [];
  $$('#main [data-use]').forEach(c => { if (c.checked) qty[c.dataset.use] = Number(c.dataset.n); });
  $$('#main [data-add]').forEach(c => { if (c.checked) add.push(CHECK.r.extras[Number(c.dataset.add)]); });
  needName(() => {
    change('api_applyCheck', { locId: d.id, who: WHO, qty, add });
    toast('✓ ' + shortN(loc(d.id)) + ' checked'); CHECK = null;
    go('#/loc/' + d.id, true);
  });
});

route('/audit', audit, { live: true });
route('/audit/([^/]+)', auditLoc, { depth: 1 });
route('/check/([^/]+)', checkResult, { depth: 1 });

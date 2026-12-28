/* Choosing a drawer/shelf (scan, search, suggestions, browse) and making a new one. */
import { $, $$, esc } from '../util.js';
import { D, loc, itemsIn, now } from '../store.js';
import { sheet, closeSheet, busy, toast, fail, needName, WHO } from '../ui.js';
import { call } from '../api.js';
import { scanLabel } from '../camera.js';
import { thumbHtml } from './parts.js';
import { locPhoto } from '../util.js';

const card = l => '<button class="opt" data-pick="' + esc(l.id) + '">' + thumbHtml(locPhoto(l), l.type === 'Shelf' ? '📚' : '🗄') +
  '<div style="min-width:0;text-align:left"><b>' + esc(l.name) + '</b> <span class="muted small">' + esc(l.area) + (l.code ? ' · ' + esc(l.code) : '') + '</span>' +
  '<div class="muted small ell">' + esc(itemsIn(l.id).map(i => i.item).join(', ') || 'Empty') + '</div></div></button>';

/** done(locId). hintText is used to suggest spots that already hold similar items. */
export function pickLocation(title, exclude, done, hintText) {
  let tab = localStorage.getItem('labTab') || 'Drawer';
  sheet('<h3>' + esc(title) + '</h3><div class="row"><button id="pkScan">📷 Scan its label</button><button class="sec" id="pkNew">＋ New spot</button></div>' +
    '<div class="gap8"></div><input id="pkQ" placeholder="🔎 Type N2, 51, a label code, tips, gloves…" autocomplete="off">' +
    '<div id="pkSug"></div><div class="tabs" id="pkTabs" style="margin-top:10px"><button data-t="Drawer">🗄 Drawers</button><button data-t="Shelf">📚 Shelves</button></div><div id="pkList" style="margin-top:6px"></div>');
  const wire = () => $$('#sheet [data-pick]').forEach(el => { el.onclick = () => { closeSheet(); done(el.dataset.pick); }; });
  const list = () => {
    const q = $('pkQ').value.toLowerCase().trim();
    $('pkTabs').classList.toggle('hide', !!q);
    $$('#pkTabs button').forEach(b => b.classList.toggle('on', b.dataset.t === tab));
    const locs = D.locations.filter(l => l.id !== exclude);
    let h = '';
    if (q) {
      const qq = q.replace(/^(drawer|shelf)\s*/, '');
      h = locs.filter(l => {
        const short = (l.type === 'Drawer' ? l.id.split('-').slice(2).join('-') : l.id.slice(2)).toLowerCase();
        return short === qq || (l.code || '').toLowerCase() === qq || (l.name + ' ' + l.area + ' ' + itemsIn(l.id).map(i => i.item).join(' ')).toLowerCase().indexOf(q) >= 0;
      }).map(card).join('') || '<p class="muted">No match. Try another word, or tap ＋ New spot.</p>';
    } else {
      const groups = {}, order = [];
      locs.filter(l => (l.type === 'Drawer') === (tab === 'Drawer')).forEach(l => { const a = l.area || 'Other'; if (!groups[a]) { groups[a] = []; order.push(a); } groups[a].push(l); });
      order.forEach(a => { h += '<div class="sect"><span>' + esc(a) + '</span><span>' + groups[a].length + '</span></div>' + groups[a].map(card).join(''); });
    }
    $('pkList').innerHTML = h; wire();
  };
  $$('#pkTabs button').forEach(b => { b.onclick = () => { tab = b.dataset.t; localStorage.setItem('labTab', tab); list(); }; });
  $('pkQ').oninput = list; list();
  $('pkScan').onclick = () => scanLabel(id => { closeSheet(); done(id); });
  $('pkNew').onclick = () => { closeSheet(); newLocation(done); };
  if (hintText && hintText.trim()) {
    call('api_suggest', hintText).then(r => {
      const s = (r.dry || []).filter(x => x.locId !== exclude && loc(x.locId)).slice(0, 3);
      if (!$('pkSug') || !s.length) return;
      $('pkSug').innerHTML = '<div class="sect"><span>⭐ Suggested: similar items are here</span></div>' + s.map(x => card(loc(x.locId))).join('');
      wire();
    }).catch(() => {});
  }
}

/* ---------- Create a drawer, shelf, freezer or cold room on its own ----------
   Shows the last one of that kind, what is in it, the others in that area, and the next free designation,
   so nobody has to remember numbers. */
const KINDS = [['Drawer', '🗄 Drawer'], ['Shelf', '📚 Shelf'], ['Freezer', '❄️ Freezer'], ['Cold room', '🧊 Cold room']];
const shortOf = l => String(l.name).split(' · ')[0].trim();
const labelOf = l => String(l.name).split(' · ').slice(1).join(' · ');
/** Next free name: Shelf 57 after Shelf 56; Drawer V2 after Drawer U2 (same aisle); Freezer 2 after Freezer 1. */
export function nextName(type, area) {
  const same = D.locations.filter(l => l.type === type), names = same.map(shortOf);
  if (type === 'Drawer') {
    const inArea = same.filter(l => !area || l.area === area).map(shortOf).map(n => /^Drawer\s+([A-Z])(\d*)$/i.exec(n)).filter(Boolean);
    if (inArea.length) {
      const last = inArea.sort((x, y) => (x[2] || '').localeCompare(y[2] || '') || x[1].localeCompare(y[1])).pop();
      let c = last[1].toUpperCase().charCodeAt(0) + 1, cand;
      do { cand = 'Drawer ' + (c <= 90 ? String.fromCharCode(c) : 'A') + (c <= 90 ? last[2] : String(Number(last[2] || 1) + 1)); c++; } while (names.indexOf(cand) >= 0 && c < 200);
      return cand;
    }
    return 'Drawer A';
  }
  const word = type === 'Cold room' ? 'Cold room' : type;
  const nums = names.map(n => new RegExp('^' + word + '\\s+(\\d+)$', 'i').exec(n)).filter(Boolean).map(m => Number(m[1]));
  return word + ' ' + ((nums.length ? Math.max.apply(null, nums) : 0) + 1);
}
/** A typed area name -> the lab's existing area when it is the same place written differently ("aisle2" -> "Lab Aisle 2"). */
export function canonArea(v) {
  v = String(v || '').trim(); if (!v) return '';
  const norm = x => String(x).toLowerCase().replace(/\blab\b/g, '').replace(/[^a-z0-9]/g, '');
  const hit = Array.from(new Set(D.locations.map(l => l.area).filter(Boolean))).find(a => norm(a) === norm(v));
  return hit || v;
}
export function newLocation(then, preType) {
  let type = preType || 'Drawer';
  const areasOf = t => Array.from(new Set(D.locations.filter(l => l.type === t).map(l => l.area).filter(Boolean)));
  const allAreas = () => Array.from(new Set(D.locations.map(l => l.area).filter(Boolean)));
  let newArea = false;
  const render = () => {
    const same = D.locations.filter(l => l.type === type), last = same[same.length - 1], areas = areasOf(type);
    const area = ($('nlA') && $('nlA').value) || (last ? last.area : areas[0] || '');
    const inArea = same.filter(l => l.area === area);
    sheet('<h3>Create a new ' + type.toLowerCase() + '</h3><div class="tabs">' + KINDS.map(([t, lab]) => '<button data-t="' + t + '" class="' + (t === type ? 'on' : '') + '">' + lab + '</button>').join('') + '</div>' +
      (last ? '<div class="card" style="margin-top:10px"><div class="muted small">Last ' + type.toLowerCase() + ' created</div><b>' + esc(shortOf(last)) + '</b>' + (labelOf(last) ? ' · ' + esc(labelOf(last)) : '') + ' <span class="muted small">' + esc(last.area || '') + '</span>' +
        '<div class="muted small">' + (itemsIn(last.id).length ? 'Contains: ' + esc(itemsIn(last.id).map(i => i.item).join(', ')) : 'Empty') + '</div></div>' : '<p class="muted">No ' + type.toLowerCase() + ' exists yet.</p>') +
      '<label for="nlA">Where is it? (area)</label><select id="nlA">' + allAreas().map(a => '<option value="' + esc(a) + '"' + (a === area && !newArea ? ' selected' : '') + '>' + esc(a) + '</option>').join('') + '<option value="__new"' + (newArea ? ' selected' : '') + '>＋ A new area…</option></select>' +
      (newArea ? '<input id="nlAnew" placeholder="Name of the new area, e.g. Cold room rack" style="margin-top:6px">' : '') +
      '<label for="nlN">Designation</label><input id="nlN" value="' + esc(nextName(type, area)) + '"><div class="muted small">Next available, filled in for you. Change it if you need to.</div>' +
      '<label for="nlD">What goes in it (description)</label><input id="nlD" placeholder="e.g. Lancets, blood draw supplies">' +
      '<div class="gap"></div><button class="full" id="nlOk">Create ' + type.toLowerCase() + '</button>' +
      (inArea.length ? '<div class="sect"><span>Already in ' + esc(area || 'this area') + '</span><span>' + inArea.length + '</span></div>' +
        inArea.map(l => '<div class="card"><b>' + esc(shortOf(l)) + '</b>' + (labelOf(l) ? ' · ' + esc(labelOf(l)) : '') + '<div class="muted small">' + (itemsIn(l.id).length ? esc(itemsIn(l.id).map(i => i.item).join(', ')) : 'Empty') + '</div></div>').join('') : ''));
    $$('#sheet [data-t]').forEach(b => { b.onclick = () => { type = b.dataset.t; if ($('nlA')) $('nlA').value = ''; render(); }; });
    $('nlA').onchange = () => { newArea = $('nlA').value === '__new'; if (!newArea) $('nlN').value = nextName(type, $('nlA').value); render(); if (newArea && $('nlAnew')) $('nlAnew').focus(); };
    $('nlOk').onclick = () => {
      const n = $('nlN').value.trim(), desc = $('nlD').value.trim(); if (!n) return;
      const chosenArea = newArea ? canonArea($('nlAnew') ? $('nlAnew').value : '') : $('nlA').value;
      if (!chosenArea) { toast('Type the name of the new area'); return; }
      if (D.locations.some(l => shortOf(l).toLowerCase() === n.toLowerCase())) return toast(n + ' already exists. Pick another designation.');
      needName(() => {
        closeSheet(); busy(true, 'Creating ' + n + ' and giving it a label code…');
        now('api_addLocation', { type, name: n + (desc ? ' · ' + desc : ''), notes: desc, area: chosenArea, who: WHO }).then(r => {
          busy(false); toast('✅ Created ' + n + '. Print its QR label from 🖨 Print QR labels.');
          if (then) then(r.newLocId);
        }).catch(fail);
      });
    };
  };
  render();
}

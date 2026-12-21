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

/** New drawer, shelf or spot. It gets its permanent label code from the server, so this one needs a connection. */
export function newLocation(then) {
  const areas = Array.from(new Set(D.locations.map(l => l.area)));
  sheet('<h3>New drawer, shelf or spot</h3><div class="tabs"><button class="on" id="ntD">🗄 Drawer</button><button id="ntS">📚 Shelf / other spot</button></div>' +
    '<label for="nlN">Name</label><input id="nlN" placeholder="e.g. Drawer V2, Countertop, Cold room rack"><label for="nlA">Area</label><input id="nlA" placeholder="e.g. Lab Aisle 2" list="areas"><datalist id="areas">' +
    areas.map(a => '<option value="' + esc(a) + '">').join('') + '</datalist><div class="gap"></div><button class="full" id="nlOk">Create</button>');
  let type = 'Drawer';
  $('ntD').onclick = () => { type = 'Drawer'; $('ntD').classList.add('on'); $('ntS').classList.remove('on'); };
  $('ntS').onclick = () => { type = 'Shelf'; $('ntS').classList.add('on'); $('ntD').classList.remove('on'); };
  $('nlOk').onclick = () => {
    const n = $('nlN').value.trim(); if (!n) return;
    needName(() => {
      closeSheet(); busy(true, 'Creating and giving it a label code…');
      now('api_addLocation', { type, name: n, area: $('nlA').value.trim(), who: WHO }).then(r => {
        busy(false); toast('Created. Print its label from 🏷 QR labels.');
        if (then) then(r.newLocId);
      }).catch(fail);
    });
  };
}

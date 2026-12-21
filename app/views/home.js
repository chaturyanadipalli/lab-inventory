/* Home: search, scan, the "for you" tiles, the lab map, recently changed. Also the "running low" list. */
import { $, $$, esc, greet, plural, debounce, COLOUR_GAUGE, areaShort } from '../util.js';
import { D, loc, inbox, byCode, item } from '../store.js';
import { route, frame, main, act, go, WHO, busy, fail } from '../ui.js';
import { call } from '../api.js';
import { scanLabel, scanBarcode } from '../camera.js';
import { findCard, locCard, coldCard } from './parts.js';
import { mapSvg, bindMap } from './places.js';
import { installCard } from './more.js';

const EXAMPLES = ['pink needles', 'nitrile gloves M', '200 µl tips', 'petri dish', 'ethanol'];
export const lowItems = () => D.items.filter(i => i.locId && i.qty !== '' && i.qty != null && Number(i.qty) <= 2);
export const checkedThisWeek = id => { const a = D.audit, x = a && a.last && a.last[id]; return x && String(x.date).slice(0, 10) >= a.weekStart ? x : null; };
let lastQuery = '', coldWaiting = null;

function home() {
  frame('home', 'Lab Inventory', 0);
  const nIn = inbox().length, low = lowItems();
  const checked = D.audit ? D.locations.filter(l => checkedThisWeek(l.id)).length : null;
  main('<div class="ask"><div class="hi">' + greet() + (WHO ? ', ' + esc(WHO.split(' ')[0]) : '') + '</div><h2>What are you looking for?</h2>' +
    '<form class="sbox" id="askForm"><div class="in"><input id="q" type="search" placeholder="e.g. pink needles, gloves M, K7Q…" enterkeyhint="search" autocomplete="off" value="' + esc(lastQuery) + '"></div>' +
    '<button type="button" class="lens" data-act="lensFind" aria-label="Find with the camera">📷</button></form>' +
    '<div class="chips">' + EXAMPLES.map(e => '<button type="button" data-act="example" data-q="' + esc(e) + '">' + esc(e) + '</button>').join('') +
    '<button type="button" data-act="findBarcode">▮▮▮ Barcode</button></div></div>' +
    '<div id="results"></div><div id="homeQuick">' +
    '<button class="bigscan" data-act="scan"><span class="e">⌗</span><div><b>Scan a drawer or shelf label</b><span>Opens it straight away</span></div></button>' +
    installCard() +
    '<div class="sect"><span>For you</span></div><div class="tiles2">' +
    (low.length ? '<button class="tile2 warn" data-go="#/low"><span class="e">⚠️</span><b>Running low</b><span>' + plural(low.length, 'item') + ' at 2 or fewer</span></button>' : '') +
    '<button class="tile2" data-go="#/audit"><span class="e">✅</span><b>Weekly audit</b><span>' + (checked == null ? '…' : checked + ' of ' + D.locations.length + ' checked') + '</span></button>' +
    (nIn ? '<button class="tile2 warn" data-go="#/inbox"><span class="e">📍</span><b>To place</b><span>' + plural(nIn, 'new purchase') + '</span></button>' : '') +
    '<button class="tile2" data-act="scanNew"><span class="e">📦</span><b>Scan new items</b><span>Photo by photo into the inventory</span></button>' +
    '<button class="tile2" data-act="lensFind"><span class="e">📷</span><b>What is this?</b><span>Point the lens at anything</span></button>' +
    '<button class="tile2" data-go="#/cold"><span class="e">❄️</span><b>Cold items</b><span id="coldWaitN">' + (coldWaiting ? coldWaiting + ' waiting for a box' : '4°C · −20°C · −80°C') + '</span></button>' +
    (low.length && nIn ? '' : '<a class="tile2 btn" href="labels.html" target="_blank"><span class="e">🏷</span><b>QR labels</b><span>Print once, never again</span></a>') +
    '</div><div class="sect"><span>Your lab</span><span>tap an area</span></div><div class="map" id="hm">' + mapSvg() + '</div>' +
    '<div class="sect"><span>Recently changed</span></div><div id="recent">' + recent() + '</div></div>');
  bindMap($('hm'));
  const q = $('q');
  q.oninput = debounce(() => { lastQuery = q.value; quick(q.value); }, 200);
  $('askForm').onsubmit = e => { e.preventDefault(); submit(q.value); q.blur(); };
  if (lastQuery) quick(lastQuery);
  if (coldWaiting == null) call('api_coldLog').then(rows => { coldWaiting = rows.filter(r => !/✅/.test(r.status)).length; if ($('coldWaitN') && coldWaiting) $('coldWaitN').textContent = coldWaiting + ' waiting for a box'; }).catch(() => {});
}
function recent() {
  return D.items.filter(i => i.locId).sort((a, b) => String(b.updated).localeCompare(String(a.updated))).slice(0, 4).map(i => findCard(i)).join('') || '<p class="muted">Nothing yet.</p>';
}

/* ---------- search on the phone (instant) ---------- */
function qWords(q) {
  return String(q || '').toLowerCase().replace(/µ/g, 'u').split(/[^a-z0-9.%]+/).filter(x => x.length > 1).map(x => {
    const forms = [x.replace(/(es|s)$/, '')];
    if (COLOUR_GAUGE[x]) forms.push(COLOUR_GAUGE[x]);
    Object.keys(COLOUR_GAUGE).forEach(c => { if (COLOUR_GAUGE[c] === x) forms.push(c); });
    return forms;
  });
}
export function localMatch(q) {
  const groups = qWords(q); if (!groups.length) return [];
  return D.items.map(i => {
    const txt = (i.item + ' ' + i.description + ' ' + (i.tags || '') + ' ' + ((loc(i.locId) || {}).name || '')).toLowerCase().replace(/µ/g, 'u');
    let s = 0; groups.forEach(forms => { if (forms.some(f => txt.indexOf(f) >= 0)) s++; });
    return { i, s };
  }).filter(x => x.s > 0).sort((a, b) => b.s - a.s).slice(0, 30).map(x => x.i);
}
function quick(q) {
  q = String(q || '').trim();
  if (!$('results')) return;
  $('homeQuick').style.display = q ? 'none' : '';
  if (q.length < 2) { $('results').innerHTML = ''; return; }
  const code = byCode(q.replace(/^.*\//, ''));
  const hits = localMatch(q), lq = q.toLowerCase();
  const locs = D.locations.filter(l => l.name.toLowerCase().indexOf(lq) >= 0).slice(0, 5);
  $('results').innerHTML =
    (code ? '<button class="card icard" data-go="#/loc/' + esc(code.id) + '"><div class="thumb">🏷</div><div class="t"><b>' + esc(code.name) + '</b><span class="where">Label code ' + esc(code.code) + ' · ' + esc(areaShort(code.area)) + '</span></div><span class="pill">›</span></button>' : '') +
    (D.aiEnabled ? '<button class="ghost full" data-act="ask">✨ Ask the AI: “' + esc(q) + '”</button>' : '') +
    (locs.length ? '<div class="sect"><span>Drawers & shelves</span></div>' + locs.map(l => locCard(l)).join('') : '') +
    (hits.length ? '<div class="sect"><span>Items</span></div>' + hits.map(i => findCard(i)).join('') : (locs.length || code ? '' : '<p class="muted">No exact match. Press search' + (D.aiEnabled ? ' to ask the AI' : '') + '.</p>'));
}
function submit(q) {
  q = String(q || '').trim(); if (q.length < 2) return;
  const l = byCode(q.replace(/^.*\//, ''));
  if (l) return go('#/loc/' + l.id);
  askAI(q);
}
function askAI(q) {
  if (!$('results')) return;
  $('homeQuick').style.display = 'none';
  $('results').innerHTML = '<div class="answer"><div class="lbl">' + (D.aiEnabled ? '✨ Thinking…' : 'Searching…') + '</div>Looking for “' + esc(q) + '”</div>';
  call('api_ask', { q }, { timeout: 90000, ai: true }).then(r => { if ($('results')) answer(r); }).catch(fail);
}
function answer(r) {
  let h = '';
  if (r.answer) h += '<div class="answer"><div class="lbl">' + (r.mode === 'ai' ? '✨ Answer' : 'Result') + '</div>' + esc(r.answer) + '</div>';
  const items = (r.matches || []).map(m => ({ i: item(m.id), why: m.why })).filter(x => x.i);
  if (items.length) h += '<div class="sect"><span>Where to find it</span></div>' + items.map(x => findCard(x.i, x.why)).join('');
  if (r.cold && r.cold.length) h += '<div class="sect"><span>❄️ Cold storage</span></div>' + r.cold.map(coldCard).join('');
  if (!items.length && !(r.cold && r.cold.length)) h += '<div class="hint">Not found in the inventory. If you have it, add it with ＋ so the lab can find it next time.</div><button class="full" data-go="#/add">＋ Add it</button>';
  if (r.note) h += '<p class="muted small">AI was unavailable (' + esc(r.note) + '), so this is a basic search.</p>';
  $('results').innerHTML = h;
}

act('example', d => { lastQuery = d.q; if ($('q')) $('q').value = d.q; quick(d.q); askAI(d.q); });
act('ask', () => askAI($('q').value));
act('scan', () => scanLabel(id => go('#/loc/' + id)));
act('findBarcode', () => scanBarcode(b => {
  busy(true, 'Looking it up…');
  call('api_lookupBarcode', { key: b.key, cat: b.cat }).then(r => {
    busy(false);
    if (!$('results')) go('#/');
    const k = r.known;
    $('homeQuick').style.display = 'none';
    if (r.where.length) {
      $('results').innerHTML = '<div class="sect"><span>' + esc(k ? k.name : 'This product') + ' is in</span></div>' + r.where.map(w => { const i = item(w.id); return i ? findCard(i) : ''; }).join('');
    } else if (k) { lastQuery = k.name; $('q').value = k.name; askAI(k.name); }
    else $('results').innerHTML = '<div class="hint">We haven\'t seen this barcode yet' + (b.cat ? ' (catalog # ' + esc(b.cat) + ')' : '') + '. Add the item once with the barcode and it will be found next time.</div><button class="green full" data-go="#/add">＋ Add it now</button>';
  }).catch(fail);
}, 'Scan a product barcode to find it'));

function low() {
  frame('home', 'Running low', 1);
  const list = lowItems().sort((a, b) => Number(a.qty) - Number(b.qty));
  main('<p class="muted">Items with 2 or fewer left. Tap one to open its drawer.</p>' + (list.map(i => findCard(i)).join('') || '<div class="ok">Nothing is running low.</div>'));
}

route('/', home, { live: true });
route('/low', low, { live: true, depth: 1 });

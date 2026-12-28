/* Home (Find): search, Scan / Add / Lab map, what needs attention, the lab map, recently changed. Also the "running low" list. */
import { $, $$, esc, greet, plural, debounce, COLOUR_GAUGE, areaShort } from '../util.js';
import { D, loc, inbox, byCode, item } from '../store.js';
import { notPresent } from './physical.js';
import { route, frame, main, act, go, WHO, busy, fail, sheet, closeSheet } from '../ui.js';
import { call } from '../api.js';
import { scanLabel, scanBarcode } from '../camera.js';
import { findCard, locCard, coldCard } from './parts.js';
import { mapSvg, bindMap } from './places.js';
import { installCard } from './more.js';

const EXAMPLES = ['pink needles', 'nitrile gloves M', '200 µl tips', 'petri dish', 'ethanol'];
export const lowAt = i => (i.low !== '' && i.low != null && !isNaN(Number(i.low)) ? Number(i.low) : 2);
export const lowItems = () => D.items.filter(i => i.locId && i.qty !== '' && i.qty != null && Number(i.qty) <= lowAt(i));
export const checkedThisWeek = id => { const a = D.audit, x = a && a.last && a.last[id]; return x && String(x.date).slice(0, 10) >= a.weekStart ? x : null; };
let lastQuery = '', coldWaiting = null;
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;

function home() {
  frame('home', 'Lab Inventory', 0);
  const nIn = inbox().length, low = lowItems();
  const checked = D.audit ? D.locations.filter(l => checkedThisWeek(l.id)).length : null;
  main('<div class="ask"><div class="hi">' + greet() + (WHO ? ', ' + esc(WHO.split(' ')[0]) : '') + '</div><h2>What are you looking for?</h2>' +
    '<form class="sbox" id="askForm"><div class="in"><input id="q" type="search" placeholder="Search or a label code" enterkeyhint="search" autocomplete="off" value="' + esc(lastQuery) + '"></div>' +
    (SR ? '<button type="button" class="lens mic" data-act="voice" aria-label="Search by voice">🎤</button>' : '') +
    '</form>' +
    '<div class="chips">' + EXAMPLES.map(e => '<button type="button" data-act="example" data-q="' + esc(e) + '">' + esc(e) + '</button>').join('') +
    '<button type="button" data-act="findBarcode">▮▮▮ Barcode</button></div></div>' +
    '<div id="results"></div><div id="homeQuick">' +
    '<div class="acts3">' +
    '<button class="act3 dark" data-act="scanAny"><span class="e">⌗</span><b>Scan</b><span>Label, barcode or anything</span></button>' +
    '<button class="act3 green" data-act="scanNew"><span class="e">📦</span><b>Add a new item</b><span>2 photos, the app does the rest</span></button>' +
    '<button class="act3" data-act="mapPop"><span class="e">🗺</span><b>Lab map</b><span>Every drawer & shelf</span></button></div>' +
    '<button class="sec full" data-act="newLoc" data-t="Drawer" style="margin-top:8px">＋ Create a new drawer / shelf</button>' +
    installCard() +
    '<div class="sect"><span>Needs attention</span></div><div class="todo">' +
    (D.items.some(notPresent) ? '<button class="todo1 warn" data-go="#/inbox"><span class="e">📥</span><span class="t"><b>Put items away</b><span>Added but not on their shelf yet: print, stick, scan</span></span><span class="n">' + D.items.filter(notPresent).length + '</span></button>' : '') +
    (low.length ? '<button class="todo1 warn" data-go="#/low"><span class="e">⚠️</span><span class="t"><b>Running low</b><span>' + plural(low.length, 'item') + ' at or below their warning level</span></span><span class="n">' + low.length + '</span></button>' : '') +
    (nIn ? '<button class="todo1 warn" data-go="#/inbox"><span class="e">📍</span><span class="t"><b>New purchases to put away</b><span>Pick a drawer or shelf for each</span></span><span class="n">' + nIn + '</span></button>' : '') +
    '<button class="todo1' + (coldWaiting ? ' warn' : '') + '" data-go="#/cold" id="coldRow"><span class="e">❄️</span><span class="t"><b>Cold items</b><span id="coldWaitN">' + (coldWaiting ? coldWaiting + ' waiting for a box' : '4°C · −20°C · −80°C') + '</span></span><span class="n" id="coldN">' + (coldWaiting || '›') + '</span></button>' +
    '<button class="todo1" data-go="#/audit"><span class="e">✅</span><span class="t"><b>Weekly audit</b><span>' + (checked == null ? '…' : checked + ' of ' + D.locations.length + ' checked this week') + '</span>' +
    (checked == null ? '' : '<i class="bar"><i style="width:' + Math.round(100 * checked / Math.max(1, D.locations.length)) + '%"></i></i>') + '</span><span class="n">›</span></button>' +
    '</div>' +
    '<div class="sect"><span>Recently changed</span></div><div id="recent">' + recent() + '</div></div>');
  if (!localStorage.getItem('labGuide') && !document.getElementById('sheet')) setTimeout(guide, 400);
  const q = $('q');
  q.oninput = debounce(() => { lastQuery = q.value; quick(q.value); }, 200);
  $('askForm').onsubmit = e => { e.preventDefault(); submit(q.value); q.blur(); };
  if (lastQuery) quick(lastQuery);
  if (coldWaiting == null) call('api_coldLog').then(rows => { coldWaiting = rows.filter(r => !/✅/.test(r.status)).length; if ($('coldWaitN') && coldWaiting) { $('coldWaitN').textContent = coldWaiting + ' waiting for a box'; $('coldN').textContent = coldWaiting; $('coldRow').classList.add('warn'); } }).catch(() => {});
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
act('mapPop', () => { sheet('<h3>Lab map</h3><p class="muted small" style="margin-top:0">Tap an area to see its drawers and shelves.</p><div class="map" id="mp">' + mapSvg() + '</div><div class="legend"><span><i style="background:#16a34a"></i>Drawer has items</span><span><i style="background:#cbd5e1"></i>Empty</span></div><div class="gap8"></div><button class="sec full" data-go="#/places/list">🗂 See them as a list</button>'); bindMap($('mp')); });
/* First visit: what the app does, in three steps. */
function guide(force) {
  if (!force && (document.getElementById('sheet') || (location.hash || '#/') !== '#/')) return;
  sheet('<h3>Welcome to Lab Inventory</h3><div class="guide">' +
    '<div><span class="gi dark">⌗</span><p><b>Scan</b> (middle button)<br><span class="muted">Point at a drawer label to open it, a barcode to find the product, or tap the shutter to ask the AI what something is.</span></p></div>' +
    '<div><span class="gi green">＋</span><p><b>Add</b><br><span class="muted">New delivery? Photo each item and it goes into the inventory and its sheets.</span></p></div>' +
    '<div><span class="gi">🔎</span><p><b>Find</b><br><span class="muted">Type or say what you need, like “pink needles”. It shows the drawer.</span></p></div>' +
    '</div><button class="full" data-act="guideOk">Got it</button>');
}
act('guideOk', () => { localStorage.setItem('labGuide', '1'); closeSheet(); });
act('guideShow', () => guide(true));
act('voice', (d, el) => {
  const r = new SR(); r.lang = navigator.language || 'en-US'; r.interimResults = true; r.maxAlternatives = 1;
  el.classList.add('on'); if ($('q')) $('q').placeholder = 'Listening… say what you need';
  r.onresult = e => { const t = Array.from(e.results).map(x => x[0].transcript).join(''); if ($('q')) { $('q').value = t; lastQuery = t; quick(t); } if (e.results[e.results.length - 1].isFinal) submit(t); };
  r.onend = r.onerror = () => { el.classList.remove('on'); if ($('q')) $('q').placeholder = 'Search or a label code'; };
  try { r.start(); } catch (e) { el.classList.remove('on'); }
});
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
  main('<p class="muted">Items at or below their warning level (2 unless you set one on the item: ⋯ More › Edit). Tap one to open its drawer.</p>' + (list.map(i => findCard(i)).join('') || '<div class="ok">Nothing is running low.</div>'));
}

route('/', home, { live: true });
route('/low', low, { live: true, depth: 1 });

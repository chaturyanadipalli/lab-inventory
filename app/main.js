/* Starts the app: shows the saved copy at once, refreshes in the background, and keeps the screen in step. */
import { $, esc, plural } from './util.js';
import * as store from './store.js';
import { show, go, redraw, whoLabel, askName, WHO, toast, back, main, route, frame, sheet, closeSheet } from './ui.js';
import { call, pin } from './api.js';
import { scanLabel, stopScan, warmScanner } from './camera.js';
import './views/home.js';
import './views/places.js';
import './views/loc.js';
import './views/lens.js';
import './views/add.js';
import './views/audit.js';
import './views/more.js';
import './views/scan.js';
import './views/scanner.js';

/* Where to start: a printed label (lab.m8.ink/K7Q, ?c=K7Q, ?loc=D-A1-A), an old link (?inbox=1, ?audit=1), or the last hash. */
function startHash() {
  const qs = new URLSearchParams(location.search);
  if (qs.get('page') === 'labels') { location.replace('labels.html'); return null; }
  const code = (qs.get('c') || (location.pathname.match(/\/([A-Za-z0-9]{3})\/?$/) || [])[1] || '').toUpperCase();
  if (code) { const l = store.byCode(code); return l ? '#/loc/' + l.id : (store.status.ready ? '#/notfound/' + code : null); }
  const itemId = (qs.get('item') || '').replace(/[^A-Za-z0-9_\-]/g, '');
  if (itemId) return '#/item/' + itemId;
  const locId = (qs.get('loc') || '').replace(/[^A-Za-z0-9_\-]/g, '');
  if (locId) return '#/loc/' + locId;
  if (qs.get('inbox')) return '#/inbox';
  if (qs.get('audit')) return '#/audit';
  if (qs.get('add')) return '#/add';
  return location.hash || '#/';
}
function cleanUrl(hash) {
  const base = location.pathname.replace(/\/[A-Za-z0-9]{3}\/?$/, '/');
  history.replaceState(null, '', base + hash);
}

/* A slim bar under the header, only when it matters: no signal, or saves taking longer than usual. */
let slowT = null;
function paintStatus(s) {
  const n = store.pendingCount(), el = $('sync');
  if (!el) return;
  let txt = '', cls = '';
  if (!s.online) { txt = n ? '⚡ No signal · ' + plural(n, 'change') + ' will save when it\'s back' : '⚡ No signal · showing the copy saved on this phone'; cls = 'is-off'; }
  else if (n && el.dataset.slow) { txt = 'Saving ' + plural(n, 'change') + '…'; cls = 'is-saving'; }
  el.textContent = txt; el.className = 'netbar ' + cls; el.hidden = !txt;
  clearTimeout(slowT);
  if (n && s.online && !el.dataset.slow) slowT = setTimeout(() => { el.dataset.slow = '1'; paintStatus(store.status); }, 2500);
  if (!n) delete el.dataset.slow;
  const pq = $('pQs'); if (pq && !n) pq.textContent = 'saved ✓';
  const nb = $('inboxBadge'); if (nb) { const k = store.inbox().length; nb.textContent = k; nb.classList.toggle('hide', !k); }
}

/* The lab PIN (only if the lab turned it on): asked once per phone, the first time a change needs it. */
export function askPin(then) {
  if ($('pinIn')) return;
  sheet('<h3>Lab PIN</h3><p class="muted">Changes to the inventory need the lab\'s PIN. You only enter it once on this phone. Your change is kept and saves as soon as the PIN is right.</p>' +
    '<input id="pinIn" type="password" inputmode="numeric" autocomplete="off" placeholder="PIN"><div class="gap"></div><button class="full" id="pinOk">Save</button><p class="muted small" id="pinMsg"></p>');
  const ok = () => {
    const v = $('pinIn').value.trim(); if (!v) return;
    call('api_checkPin', { pin: v }).then(r => {
      if (!r.ok) { $('pinMsg').textContent = 'That PIN is not right. Ask the lab admin.'; return; }
      pin.set(v); closeSheet(); toast('✓ PIN saved'); store.flush(); if (then) then();
    }).catch(e => { $('pinMsg').textContent = e.message; });
  };
  $('pinOk').onclick = ok; $('pinIn').onkeydown = e => { if (e.key === 'Enter') ok(); };
  setTimeout(() => $('pinIn') && $('pinIn').focus(), 50);
}
pin.onNeed = () => setTimeout(() => askPin(), 0);
if (localStorage.getItem('labBig') === '1') document.documentElement.classList.add('big');

async function boot() {
  whoLabel();
  $('backBtn').onclick = back;
  if ($('whoBtn')) $('whoBtn').onclick = () => askName();
  if ($('scanBtn')) $('scanBtn').onclick = () => scanLabel(id => go('#/loc/' + id));
  window.addEventListener('hashchange', () => { stopScan(); show(); });
  store.onStatus(paintStatus);
  store.onData(() => { paintStatus(store.status); redraw(); });
  store.onError(msg => toast('⚠️ Not saved: ' + msg));
  try {
    await store.init();
  } catch (e) {
    main('<div class="card center pad"><div style="font-size:40px">📶</div><h2>Can\'t reach the inventory</h2><p class="muted">' + esc(e.message) + '</p><button class="full" onclick="location.reload()">Try again</button></div>');
    return;
  }
  const h = startHash();
  if (h) { cleanUrl(h); show(); }
  if (!WHO && !/^#\/(item|place)\//.test(h || '')) askName();   // an item label opens its card first; the name is asked when something is saved
}

route('/notfound/([^/]+)', code => { frame('places', 'Label ' + code, 1); main('<div class="hint">Label <b>' + esc(code) + '</b> is not linked to a drawer or shelf yet. Check the code, or ask whoever printed it.</div><button class="full" data-go="#/places">See all drawers & shelves</button>'); }, { depth: 1 });

if ('serviceWorker' in navigator && location.protocol === 'https:') window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
boot();
warmScanner();

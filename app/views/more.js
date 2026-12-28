/* More menu, "To place" (new purchases without a spot), cold items, how it works, and installing the app. */
import { resetTips } from './tips.js';
import { $, esc, plural } from '../util.js';
import { D, loc, item, inbox, change, now, status, pendingCount, flush, refresh } from '../store.js';
import { route, frame, main, act, go, busy, toast, fail, needName, WHO, askName, redraw, sheet, closeSheet } from '../ui.js';
import { call, pin } from '../api.js';
import { notPresent } from './physical.js';
import { pickLocation } from './picker.js';

/* ---------- more ---------- */
function more() {
  frame('more', 'More', 0);
  const nIn = inbox().filter(i => !/^GO:/.test(i.hint || '')).length + D.items.filter(notPresent).length;
  const row = (ic, t, sub, attr) => '<button class="card" ' + attr + '><span class="ic">' + ic + '</span><span class="t">' + t + '<div class="muted">' + sub + '</div></span><span class="muted">›</span></button>';
  main('<div class="menu">' +
    row('💡', 'Show the beginner tips again', 'The yellow notes that explain each step', 'data-act="tipsAgain"') +
    row('📍', 'To place' + (nIn ? ' <span class="pill red">' + nIn + '</span>' : ''), 'Not physically present yet, and purchases with no spot', 'data-go="#/inbox"') +
    row('❄️', 'Cold items', '4°C, −20°C, −80°C and their Data Matrix positions', 'data-go="#/cold"') +
    row('🗂', 'All drawers & shelves', 'A plain list, grouped by area', 'data-go="#/places/list"') +
    row('＋', 'Create a new spot', 'New drawer, shelf, freezer or cold room, with the next free number', 'data-act="newLoc" data-t="Drawer"') +
    '<a class="card" href="labels.html" target="_blank"><span class="ic">🖨</span><span class="t">Print QR labels<div class="muted">1.5×1.5 in labels with permanent codes</div></span><span class="muted">›</span></a>' +
    '<a class="card" href="item-labels.html?since=today" target="_blank"><span class="ic">🏷</span><span class="t">Print item labels<div class="muted">4×2 in QR labels on the Zebra; pick items, text and QR size</div></span><span class="muted">›</span></a>' +
    row('📲', 'Install on my phone', 'Open it from the home screen like an app', 'data-act="showInstall"') +
    row('👤', 'My name' + (WHO ? ': ' + esc(WHO) : ''), 'Shown in the activity log', 'data-act="name"') +
    row('🔄', 'Sync now', syncText(), 'data-act="syncNow"') +
    row('⬇️', 'Download inventory (CSV)', 'Every item with its spot, count and details', 'data-act="csv"') +
    '<a class="card" href="https://docs.google.com/spreadsheets/d/1Hfywa_C_Lj-n_4FPzBnBiFFNhaTe9CAOtzLghaeqjyk/edit#gid=0" target="_blank" rel="noopener"><span class="ic">📗</span><span class="t">Open the Lab Inventory sheet<div class="muted">Items tab: updated live with every save</div></span><span class="muted">›</span></a>' +
    row('🔠', 'Bigger text: ' + (document.documentElement.classList.contains('big') ? 'on' : 'off'), 'Easier to read on the bench and in the cold room', 'data-act="bigText"') +
    row('📧', 'Warning emails', 'Who is emailed when an item is not physically entered after 3 days', 'data-act="alertEmails"') +
    row('🔒', 'Lab PIN', pin.get() ? 'Saved on this phone' : 'Only needed if the lab turned it on', 'data-act="pinSet"') +
    (D.aiEnabled ? row('✨', 'AI use', '<span id="aiUse">…</span>', 'data-act="aiUse"') : '') +
    row('✅', 'Weekly audit', 'Check each drawer and shelf once a week', 'data-go="#/audit"') +
    row('👋', 'Quick tour', 'Scan, Add, Find in three steps', 'data-act="guideShow"') +
    row('❔', 'How it works', 'Who enters what, and where it goes', 'data-go="#/help"') +
    '</div>');
  if (D.aiEnabled) call('api_aiUsage').then(u => { if ($('aiUse')) $('aiUse').textContent = u.today + ' of ' + u.cap + ' photos today · ' + u.month + ' this month'; })
    .catch(() => { if ($('aiUse')) $('aiUse').textContent = 'Photos the AI looked at'; });
}
act('bigText', () => { const on = document.documentElement.classList.toggle('big'); localStorage.setItem('labBig', on ? '1' : '0'); more(); });
act('pinSet', () => import('../main.js').then(m => m.askPin(() => more())));
act('aiUse', () => toast('The lens stops after the daily limit to protect the AI budget. The lab admin can change it (AI_DAILY_CAP).', null, 5000));
function syncText() {
  const n = pendingCount();
  if (n) return plural(n, 'change') + ' waiting to save' + (status.online ? '' : ' (offline)');
  return status.lastSync ? 'Up to date · checked ' + new Date(status.lastSync).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : 'Get the latest from the sheet';
}
act('name', () => askName(() => redraw()));
/* CSV of the whole inventory, made on the phone from the copy it already has (works offline too). */
const CSV_D = ['supplier', 'cat_no', 'lot_no', 'batch_no', 'cas_no', 'mol_wt', 'amount', 'purity', 'expiry', 'sample_type', 'sterile', 'dnase_free', 'wrapped', 'properties', 'comment', 'added'];
act('csv', () => {
  const q = v => { v = v == null ? '' : String(v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
  const head = ['Item_ID', 'Item', 'Location', 'Area', 'Qty', 'Description'].concat(['Supplier', 'Catalog No.', 'Lot No.', 'Batch No.', 'CAS No.', 'Mol. Wt', 'Amount', 'Purity', 'Expiry', 'Sample type', 'Sterile', 'DNase/RNase free', 'Individually wrapped', 'Properties', 'Comment', 'Date added', 'Updated', 'Updated by']);
  const rows = D.items.map(i => { const l = loc(i.locId), d = i.d || {}; return [i.id, i.item, l ? l.name.split(' · ')[0] : 'To place', l ? l.area : '', i.qty, i.description].concat(CSV_D.map(k => d[k] || '')).concat([i.updated, i.by]); });
  const blob = new Blob(['\ufeff' + [head].concat(rows).map(r => r.map(q).join(',')).join('\r\n')], { type: 'text/csv' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'lab-inventory-' + new Date().toISOString().slice(0, 10) + '.csv';
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  toast('⬇️ ' + rows.length + ' items downloaded');
});
act('syncNow', async () => {
  busy(true, 'Syncing…');
  try { await flush(); await refresh(); busy(false); toast('✓ Up to date'); more(); } catch (e) { fail(e); }
});

/* ---------- to place ---------- */
function inboxView() {
  frame('more', 'To place', 1);
  const its = inbox().filter(i => !/^GO:/.test(i.hint || '')), np = D.items.filter(notPresent);
  let h = (np.length ? '<div class="sect"><span>⛔ Not physically present</span><span>' + np.length + '</span></div><p class="muted small" style="margin-top:0">Added, but nobody has scanned them into their spot yet. After 3 days a warning email goes out.</p>' +
    np.map(i => { const l = loc(i.locId), d = i.d || {}; return '<div class="card flexrow"><div style="flex:1;min-width:0"><b>' + esc(i.item) + '</b><div class="muted small">' + esc(l ? l.name.split(' · ')[0] : 'No spot') + ' · added ' + esc(d.added || i.updated || '') + (d.printed_at ? ' · label printed' : ' · label not printed') + '</div></div><button class="sm" data-go="#/place/' + esc(i.id) + '">Put away</button></div>'; }).join('') +
    '<a class="btn sec full" target="_blank" href="item-labels.html?ids=' + np.map(i => i.id).join(',') + '">🖨 Print labels for all of them</a><div class="sect"><span>No spot yet</span><span>' + its.length + '</span></div>' : '') + '<p class="muted" style="margin-top:0">New purchases from the PI purchase sheet that don\'t have a clear drawer or shelf yet. Give each one a spot. It is added there, and the purchase sheet shows its new status.</p>';
  if (!its.length) h += '<div class="ok">✅ Everything has a spot. Nothing to place.</div>';
  its.forEach(i => {
    const hint = i.hint || '', go2 = /^GO:/.test(hint), amb = hint && !go2 && hint.indexOf('NEW:') !== 0;
    if (go2 && false) { const t = loc(hint.slice(3)); h += '<div class="card"><b>' + esc(i.item) + '</b>' + (i.qty !== '' ? ' <span class="pill">' + esc(i.qty) + '</span>' : '') + '<div class="hint" style="margin:10px 0 0">📦 Scanned in. Put it in <b>' + esc(t ? t.name.split(' · ')[0] : '?') + '</b> and scan that label to confirm.</div><div class="actions"><button class="sm" data-act="placeScan">⌗ Scan the label</button><button class="sec sm" data-act="placePick" data-id="' + esc(i.id) + '">📍 Choose another spot</button><button class="sec sm danger" data-act="inboxRemove" data-id="' + esc(i.id) + '">Remove</button></div></div>'; return; }
    let btns = '';
    if (amb) btns = hint.split(',').filter(id => loc(id)).map(id => '<button class="ghost sm" data-act="place" data-id="' + esc(i.id) + '" data-to="' + esc(id) + '">' + esc(loc(id).name) + '</button>').join('');
    else if (hint) btns = '<button class="ghost sm" data-act="placeNew" data-id="' + esc(i.id) + '">＋ Make “' + esc(hint.slice(4)) + '” a spot</button>';
    h += '<div class="card"><b>' + esc(i.item) + '</b>' + (i.qty !== '' ? ' <span class="pill">' + esc(i.qty) + '</span>' : '') + '<div class="muted small">' + esc(i.description) + '</div>' +
      '<div class="hint" style="margin:10px 0 0">' + (amb ? '❓ The location could mean either of these. Which one?' : hint ? '✍️ Written in the sheet as <b>' + esc(hint.slice(4)) + '</b>' : '✍️ No location was written in the sheet') + '</div>' +
      '<div class="actions">' + btns + '<button class="sm" data-act="placePick" data-id="' + esc(i.id) + '">📍 Choose a spot</button><button class="sec sm danger" data-act="inboxRemove" data-id="' + esc(i.id) + '">Remove</button></div></div>';
  });
  main(h);
}
const place = (itemId, to) => needName(() => { change('api_moveItem', { itemId, toLoc: to, who: WHO }); toast('Placed in ' + loc(to).name); });
act('place', d => place(d.id, d.to));
act('placePick', d => { const i = item(d.id); pickLocation('Where is “' + i.item + '” kept?', null, to => place(d.id, to), i.item + ' ' + i.description); });
act('placeNew', d => {
  const name = (item(d.id).hint || '').slice(4);
  needName(() => {
    busy(true, 'Creating “' + name + '”…');
    now('api_addLocation', { type: 'Shelf', name, area: 'Other spots', who: WHO }).then(r => { busy(false); place(d.id, r.newLocId); }).catch(fail);
  });
});
act('inboxRemove', (d, el) => {
  if (!el.dataset.armed) { el.dataset.armed = 1; el.textContent = 'Tap again to remove'; return; }
  needName(() => { change('api_removeItem', { itemId: d.id, who: WHO }); toast('Removed'); });
});

/* ---------- cold items ---------- */
function cold() {
  frame('more', 'Cold items', 1);
  main('<div class="muted" style="margin-bottom:10px">Items for 4°C, −20°C and −80°C. They are logged in the <b>Cold Items</b> tab, sent to the Data Matrix, and the box position it gives fills in here by itself.</div>' +
    '<button class="bigbtn" data-act="addCold">＋ Add a cold item</button><div id="coldList" style="margin-top:12px"><div class="card sk"></div><div class="card sk"></div></div>');
  call('api_coldLog').then(rows => {
    if (!$('coldList')) return;
    $('coldList').innerHTML = rows.length ? rows.map(r => {
      const ok = /✅/.test(r.status);
      return '<div class="card loc" style="--acc:' + (ok ? '#059669' : '#f59e0b') + ';--acc2:#ecfeff"><div class="thumb">❄️</div><div class="t"><b>' + esc(r.name) + '</b>' +
        '<div class="muted">' + (ok ? '📦 ' + esc(r.box) + (r.location ? ' · ' + esc(r.location) : '') : esc(String(r.status).replace(/^\S+\s/, ''))) + '</div>' +
        '<div class="small muted">' + esc(r.storage) + ' · added ' + esc(r.added) + ' by ' + esc(r.by) + (r.code ? ' · code ' + esc(r.code) : '') + '</div>' +
        (r.vt ? '<div class="small"><a href="' + esc(String(r.vt).split(/;\s*/)[0]) + '" target="_blank" rel="noopener">Open in VialTrack ›</a></div>' : '') +
        '</div><span class="chip ' + (ok ? 'ok' : 'wait') + '">' + (ok ? '✅' : '⏳') + '</span></div>';
    }).join('') : '<div class="card muted">No cold items added from the app yet.</div>';
  }).catch(fail);
}

/* ---------- install as an app ---------- */
let INSTALL_EVT = null;
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); INSTALL_EVT = e; redraw(); });
window.addEventListener('appinstalled', () => { INSTALL_EVT = null; const b = $('installCard'); if (b) b.remove(); toast('✅ Installed. Open it from your home screen.'); });
const isStandalone = () => (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
function installHow() {
  const ua = navigator.userAgent;
  if (/GSA\/|FBAN|FBAV|Instagram|Line\/|WhatsApp|Snapchat|; wv\)|GoogleLens|Gmail/i.test(ua)) return 'This opened inside another app, which can\'t install it. Tap <b>⋯</b> or <b>⋮</b> and choose <b>Open in browser</b> (Safari or Chrome), then install from there.';
  if (isIOS()) {
    if (/CriOS/i.test(ua)) return 'In Chrome, tap <b>Share</b> ⬆︎ at the top right, then <b>Add to Home Screen</b>.';
    if (/FxiOS|EdgiOS/i.test(ua)) return 'Open this page in <b>Safari</b>, tap <b>Share</b> ⬆︎, then <b>Add to Home Screen</b>.';
    return 'Tap <b>Share</b> ⬆︎ at the bottom of Safari, scroll down, and tap <b>Add to Home Screen</b>.';
  }
  if (/SamsungBrowser/i.test(ua)) return 'Tap the menu <b>☰</b> at the bottom, then <b>Add page to</b> › <b>Home screen</b>.';
  if (/Android/i.test(ua)) return 'Tap Chrome\'s menu <b>⋮</b> at the top right, then <b>Install app</b> or <b>Add to Home screen</b>.';
  return 'In Chrome or Edge on a computer, click the install icon at the right end of the address bar.';
}
export function installCard() {
  let hidden = false; try { hidden = localStorage.getItem('labInstallHide') === '1'; } catch (e) { /* private mode */ }
  if (isStandalone() || hidden) return '';
  return '<div class="install" id="installCard"><img src="icons/icon-192.png" alt=""><div style="flex:1"><b>Put Lab Inventory on your home screen</b><div class="small">' +
    (INSTALL_EVT ? 'Opens full screen, like a normal app, and works with bad signal.' : installHow()) + '</div></div>' +
    (INSTALL_EVT ? '<button data-act="install">Install</button>' : '') + '<button class="x" data-act="hideInstall" aria-label="Hide">✕</button></div>';
}
act('install', () => { if (!INSTALL_EVT) return; INSTALL_EVT.prompt(); INSTALL_EVT.userChoice.then(() => { INSTALL_EVT = null; redraw(); }); });
act('hideInstall', () => { try { localStorage.setItem('labInstallHide', '1'); } catch (e) { /* private mode */ } const c = $('installCard'); if (c) c.remove(); });
act('showInstall', () => { try { localStorage.removeItem('labInstallHide'); } catch (e) { /* private mode */ } go('#/'); });

/* ---------- how it works ---------- */
function help() {
  frame('more', 'How it works', 1);
  main('<h2>Three places to enter things. Everything ends up in one inventory.</h2><div class="flow">' +
    '<div class="card"><span class="i">🧾</span><div><b>1 · PI purchase sheet</b><div class="muted">The PI or lab manager types each purchase there, with its Location (N2, 51…). Every 15 minutes it is added to that drawer or shelf automatically. If the location isn\'t clear, it waits under <b>📍 To place</b>.</div></div></div>' +
    '<div class="card"><span class="i">📱</span><div><b>2 · This app (technicians)</b><div class="muted"><b>Find:</b> type what you need in plain words (“pink needles”) or tap 📷 and show it to the camera. <b>Add:</b> point the camera at the item; the AI names it, reads any label, counts it and suggests a spot. Changes show at once and save in the background, even with no signal.</div></div></div>' +
    '<div class="card"><span class="i">🧪</span><div><b>3 · VialTrack (vials, unchanged)</b><div class="muted">Keep scanning vials and cryoboxes in VialTrack as now. Their box locations show here under 🔎 Find.</div></div></div>' +
    '<div class="arrow">▼ all of it lands in ▼</div>' +
    '<div class="card tint"><span class="i">📒</span><div><b>LAB_INVENTORY sheet: the one inventory</b><div class="muted"><b>🏠 Room temperature:</b> stays in the drawers and shelves. You can also add, move (LocationID dropdown) or delete items straight in the <b>Items</b> tab, and the Drawers and Shelves tabs and the Dashboard update by themselves.</div></div></div>' +
    '<div class="arrow">▼ only cold items go on to ▼</div>' +
    '<div class="card tint2"><span class="i">❄️</span><div><b>4°C · −20°C · −80°C → Data Matrix</b><div class="muted">Logged in the <b>Cold Items</b> tab and sent to SUPPLY_SHEET, which the Data Matrix reads. The code and box position the Data Matrix gives fill back into Cold Items (⏳ → ✅) and the purchase sheet.</div></div></div></div>' +
    '<div class="sect" style="margin-top:22px"><span>Everyday tasks</span></div>' +
    '<div class="card"><b>“What\'s in this drawer?”</b><div class="muted">Point the phone camera at the drawer\'s QR label, or tap ⌗ Scan in the app.</div></div>' +
    '<div class="card"><b>“Something new arrived”</b><div class="muted">＋ › Open the lens › tap what it is › check › Save.</div></div>' +
    '<div class="card"><b>“I took one”</b><div class="muted">Scan the drawer › tap the item › ✋ Took one. Undo is right there if you tapped by mistake.</div></div>' +
    '<div class="card"><b>“I moved things around”</b><div class="muted">Scan the drawer › tap the item › ↔ Move › scan or pick the new spot.</div></div>' +
    '<div class="card"><b>“Where is X?”</b><div class="muted">🔎 Find › type any part of the name, brand, catalog number or a label code, or ▮▮▮ scan the product barcode.</div></div>' +
    '<div class="card"><b>“Weekly audit”</b><div class="muted">✅ Audit › Start with the next one. Fix counts, tap Not here for anything missing, Confirm. Or 📷 Photo check to let the camera compare. Progress resets every Monday and is saved in the <b>Audit</b> tab.</div></div>' +
    '<div class="card"><b>“No signal in the cold room”</b><div class="muted">Keep working. Changes wait on the phone (the top bar says how many) and save by themselves when the signal is back.</div></div>');
}

route('/more', more, { live: true });
route('/inbox', inboxView, { live: true, depth: 1 });
route('/cold', cold, { depth: 1 });
route('/help', help, { depth: 1 });

/* ---------- who gets the 3-day "not physically entered" warning (admin) ---------- */
act('alertEmails', () => {
  busy(true, 'Loading…');
  call('api_getAlertEmails', {}).then(r => {
    busy(false);
    sheet('<h3>📧 Warning emails</h3><p class="muted small">Every morning at 8 AM, if any item has been NOT PHYSICALLY PRESENT for more than ' + r.days + ' days, one email listing them goes to these addresses' + (r.owner ? ' and to the sheet owner (' + esc(r.owner) + ')' : '') + '.</p>' +
      '<label for="aeL">Email addresses (one per line, or separated by commas)</label><textarea id="aeL" rows="5" style="width:100%;font:inherit;padding:10px;border-radius:10px;border:1px solid var(--line)">' + esc(r.emails.join('\n')) + '</textarea>' +
      '<div class="gap8"></div><button class="full" id="aeOk">Save</button>');
    $('aeOk').onclick = () => needName(() => {
      busy(true, 'Saving…');
      now('api_setAlertEmails', { emails: $('aeL').value, who: WHO }).then(x => { busy(false); closeSheet(); toast('✅ Saved: ' + (x.emails.length ? x.emails.join(', ') : 'only the sheet owner')); }).catch(fail);
    });
  }).catch(fail);
});

act('tipsAgain', () => { resetTips(); toast('💡 Tips are back. They show on each step until you tap Got it.'); });

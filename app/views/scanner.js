/* The Scan button: one camera for everything.
   Drawer/shelf label -> opens it. Product barcode -> a pop-up: where the lab keeps it, or add it. Shutter -> the AI lens ("what is this?"). */
import { esc } from '../util.js';
import { item } from '../store.js';
import { act, go, sheet, closeSheet, busy, fail } from '../ui.js';
import { call } from '../api.js';
import { scanAny } from '../camera.js';
import { findCard } from './parts.js';
import { lensOnFile } from './lens.js';
import { addWithBarcode } from './add.js';
import { spotMenu } from './physical.js';
import { addFromPhoto } from './scan.js';
import { startAdd } from './add.js';

export function openScanner() {
  scanAny({
    label: id => spotMenu(id),
    item: id => go('#/item/' + id),
    barcode: showBarcode,
    photo: f => lensOnFile({ mode: 'find' }, f),
    add: f => addFromPhoto(f),
    type: () => startAdd({})
  });
}

export function showBarcode(b) {
  busy(true, 'Looking up the barcode…');
  call('api_lookupBarcode', { key: b.key, cat: b.cat }).then(r => {
    busy(false);
    const k = r.known, where = (r.where || []).map(w => item(w.id)).filter(Boolean);
    const extra = [b.cat && 'Cat ' + b.cat, b.lot && 'Lot ' + b.lot, b.exp && 'Exp ' + b.exp].filter(Boolean).map(x => '<span>' + esc(x) + '</span>').join('');
    let h = '<div class="pophead"><span class="pe">' + (where.length ? '📍' : '🆕') + '</span><div><h3>' + esc(k ? k.name : (where.length ? where[0].item : 'New to the lab')) + '</h3>' +
      '<div class="muted small">' + (where.length ? 'The lab keeps it here. Tap to open the drawer.' : k ? 'Seen before, but none are in a drawer right now.' : 'This barcode hasn\'t been scanned before.') + '</div></div></div>' +
      (extra ? '<div class="mini">' + extra + '</div>' : '');
    if (where.length) h += where.map(i => findCard(i)).join('') + '<div class="gap8"></div><button class="sec full" data-act="bcAdd">＋ Add a new box of it</button>';
    else h += '<div class="gap8"></div><button class="full green" data-act="bcAdd">＋ Add it to the inventory</button>';
    h += '<div class="gap8"></div><button class="sec full" data-act="bcAgain">▮▮▮ Scan something else</button>';
    sheet(h);
    LAST = b;
  }).catch(fail);
}
let LAST = null;
act('scanAny', () => openScanner());
act('bcAdd', () => { closeSheet(); addWithBarcode(LAST); });
act('bcAgain', () => { closeSheet(); openScanner(); });

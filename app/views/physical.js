/* Physical entry: an item is only PHYSICALLY PRESENT once someone scans its spot's label, chooses
   "Physically enter item", and scans the item's own QR label. Everything newly added (drawers, shelves,
   freezers, cold room) starts NOT PHYSICALLY PRESENT, and nothing else changes that.
   Scanning any drawer / shelf / freezer label opens the three choices: enter, remove, check. */
import { esc, shortN, areaShort, plural } from '../util.js';
import { loc, item, itemsIn, change, bump, refresh } from '../store.js';
import { act, go, sheet, closeSheet, toast, needName, WHO } from '../ui.js';
import { scanItem } from '../camera.js';

export const NPP = 'NOT PHYSICALLY PRESENT', PP = 'PHYSICALLY PRESENT';
/** Old rows (blank or "In place") count as present; new ones say NOT PHYSICALLY PRESENT until scanned in. */
export const notPresent = i => { const s = String((i && i.d && i.d.status) || ''); return s === NPP || /^Waiting/i.test(s); };
const spotName = l => (l ? shortN(l) : '?');
export const statusHtml = i => notPresent(i)
  ? '<span class="npp">⛔ NOT PHYSICALLY PRESENT</span>'
  : '<span class="pp">✅ PHYSICALLY PRESENT</span>' + (i.d && i.d.entered_at ? '<span class="muted small"> · entered ' + esc(i.d.entered_at) + (i.d.entered_by ? ' by ' + esc(i.d.entered_by) : '') + '</span>' : '');

/** A spot's label was scanned: the three choices. */
export function spotMenu(locId) {
  const l = loc(locId); if (!l) return;
  const all = itemsIn(locId), np = all.filter(notPresent);
  sheet('<div class="pophead"><span class="pe">' + (l.type === 'Shelf' ? '📚' : l.type === 'Drawer' ? '🗄' : '❄️') + '</span><div><h3>' + esc(spotName(l)) + '</h3><div class="muted small">' + esc(areaShort(l.area)) + ' · ' + plural(all.length, 'item') + '</div></div></div>' +
    '<div class="menu3">' +
    '<button class="big3 green" data-act="spEnter" data-id="' + esc(locId) + '"><span class="i">📥</span><span><b>PHYSICALLY ENTER ITEM</b><small>' + (np.length ? np.length + ' waiting here: ' + esc(np.slice(0, 3).map(i => i.item).join(', ')) + (np.length > 3 ? '…' : '') : 'Nothing is waiting to be entered here') + '</small></span></button>' +
    '<button class="big3" data-act="spRemove" data-id="' + esc(locId) + '"><span class="i">📤</span><span><b>REMOVE AN ITEM</b><small>Took some, used up or thrown away</small></span></button>' +
    '<button class="big3" data-act="spCheck" data-id="' + esc(locId) + '"><span class="i">🔎</span><span><b>CHECK AN ITEM</b><small>Does it belong here? Is it entered?</small></span></button>' +
    '</div><button class="sec full" data-act="spOpen" data-id="' + esc(locId) + '">Open ' + esc(spotName(l)) + '</button>');
}
act('spOpen', d => { closeSheet(); go('#/loc/' + d.id); });
act('spEnter', d => { closeSheet(); enterAt(d.id); });
act('spRemove', d => { closeSheet(); removeAt(d.id); });
act('spCheck', d => { closeSheet(); checkAt(d.id); });

/**
 * Scan item labels into this spot. opts.expect: the one item we came for (closes when it is in); opts.after: what to show next.
 * Only an item assigned to this spot and NOT PHYSICALLY PRESENT is entered. Its status changes the moment its label is read.
 */
export function enterAt(locId, opts) {
  opts = opts || {};
  const l = loc(locId), done = [];
  needName(() => scanItem(id => {
    const finish = r => {
      if (!r.entered) {
        if (r.moveable) r.action = { label: '↪ It is here: move it to ' + spotName(l) + ' and enter it', run: () => finish(moveEnter(locId, id)) };
        return r;
      }
      done.push(r.item);
      if (opts.expect === id) { toast('✅ ' + r.item + ': PHYSICALLY PRESENT in ' + spotName(l)); if (opts.after) opts.after(); else go('#/loc/' + locId); return null; }
      return r;
    };
    if (item(id)) return finish(tryEnter(locId, id));
    // added on another phone a moment ago: get the latest list once, then try again
    return refresh().catch(() => null).then(() => finish(tryEnter(locId, id)));
  }, {
    title: 'Physically enter into ' + spotName(l) + ': scan the QR label on the item',
    list: () => { const np = itemsIn(locId).filter(notPresent); return np.length ? '<b>Still to enter here (' + np.length + '):</b> ' + np.map(i => esc(i.item)).join(', ') : (done.length ? '<b>Everything for ' + esc(spotName(l)) + ' is entered.</b>' : ''); },
    done: 'Done',
    onDone: () => { if (done.length) toast('✅ Entered ' + plural(done.length, 'item') + ' into ' + spotName(l)); if (opts.after) opts.after(); else go('#/loc/' + locId); }
  }));
}

/** One item label read at a spot: enter it only if it is assigned here and NOT PHYSICALLY PRESENT. */
export function tryEnter(locId, id) {
  const i = item(id), l = loc(locId);
  if (!i) return { ok: false, msg: '✗ This label is not in the inventory (it may have been removed).' };
  if (i.locId !== locId) return { ok: false, moveable: true, msg: '✗ ' + i.item + ' is assigned to ' + (i.locId ? spotName(loc(i.locId)) : 'no spot yet') + ', not ' + spotName(l) + '. Not entered.' };
  if (!notPresent(i)) return { ok: true, msg: '✓ ' + i.item + ' is already PHYSICALLY PRESENT' + (i.d && i.d.entered_at ? ' (entered ' + i.d.entered_at + (i.d.entered_by ? ' by ' + i.d.entered_by : '') + ')' : '') };
  change('api_enterItem', { locId, itemId: id, who: WHO });
  return { ok: true, entered: true, item: i.item, msg: '✅ ' + i.item + ': PHYSICALLY PRESENT' };
}

/** The item is really here although it was assigned elsewhere: move it here, scanned, so it is PHYSICALLY PRESENT. */
export function moveEnter(locId, id) {
  const i = item(id); if (!i) return { ok: false, msg: '✗ This label is not in the inventory.' };
  change('api_moveItem', { itemId: id, toLoc: locId, who: WHO, scanned: true });
  return { ok: true, entered: true, item: i.item, msg: '✅ ' + i.item + ': moved to ' + spotName(loc(locId)) + ', PHYSICALLY PRESENT' };
}

/** Remove: scan the item's label, then take some or remove it from the inventory. */
export function removeAt(locId) {
  scanItem(id => { setTimeout(() => removeSheet(id, locId), 50); return null; }, { title: 'Remove: scan the QR label on the item' });
}
function removeSheet(id, locId) {
  const i = item(id);
  if (!i) return toast('This label is not in the inventory.');
  const q = i.qty === '' || i.qty == null ? null : Number(i.qty), other = i.locId !== locId;
  sheet('<h3>' + esc(i.item) + '</h3>' + (other ? '<div class="hint">⚠️ This item is assigned to <b>' + esc(spotName(loc(i.locId))) + '</b>, not ' + esc(spotName(loc(locId))) + '.</div>' : '') +
    '<p class="muted small">' + (q === null ? 'Not counted.' : q + ' in stock.') + '</p>' +
    (q ? '<label for="rmN">How many are you taking?</label><input id="rmN" type="number" inputmode="numeric" min="1" max="' + q + '" value="1"><div class="gap8"></div><button class="full" data-act="rmTake" data-id="' + esc(id) + '">✋ Take them</button><div class="gap8"></div>' : '') +
    '<button class="danger-btn full" data-act="rmAll" data-id="' + esc(id) + '">🗑 Used up / thrown away: remove from the inventory</button><div class="gap8"></div><button class="sec full" data-act="close">Cancel</button>');
}
act('rmTake', d => needName(() => { const n = Math.max(1, parseInt(document.getElementById('rmN').value, 10) || 1); bump(d.id, -n, WHO); closeSheet(); toast('✋ Took ' + n); }));
act('rmAll', d => needName(() => { const i = item(d.id); change('api_removeItem', { itemId: d.id, who: WHO, note: 'Removed after scanning its label' }); closeSheet(); toast('🗑 Removed ' + (i ? i.item : '')); }));

/** Check: scan the item's label and see if it belongs here and whether it is physically entered. */
export function checkAt(locId) {
  scanItem(id => { setTimeout(() => checkSheet(id, locId), 50); return null; }, { title: 'Check: scan the QR label on the item' });
}
function checkSheet(id, locId) {
  const i = item(id), here = loc(locId);
  if (!i) return toast('This label is not in the inventory.');
  const mine = i.locId === locId, d = i.d || {};
  sheet('<h3>' + esc(i.item) + '</h3>' +
    (mine ? '<div class="okbox">✓ Belongs in ' + esc(spotName(here)) + '</div>' : '<div class="hint">⚠️ Does not belong here. It is assigned to <b>' + esc(spotName(loc(i.locId))) + '</b>.</div>') +
    '<p>' + statusHtml(i) + '</p>' +
    '<p class="muted small">' + [d.cat_no && 'Cat ' + d.cat_no, d.model_no && 'Model ' + d.model_no, d.lot_no && 'Lot ' + d.lot_no, d.expiry && 'Exp ' + d.expiry, i.qty !== '' && 'Qty ' + i.qty].filter(Boolean).map(esc).join(' · ') + '</p>' +
    (d.printed_at ? '<p class="muted small">QR label printed ' + esc(d.printed_at) + (d.printed_by ? ' by ' + esc(d.printed_by) : '') + '</p>' : '') +
    (mine && notPresent(i) ? '<button class="full green" data-act="spEnter1" data-id="' + esc(locId) + '" data-i="' + esc(id) + '">📥 Physically enter it now</button><div class="gap8"></div>' : '') +
    '<button class="sec full" data-act="spCheck" data-id="' + esc(locId) + '">🔎 Check another item</button><div class="gap8"></div><button class="sec full" data-act="close">Done</button>');
}
act('spEnter1', d => needName(() => {
  const i = item(d.i);
  change('api_enterItem', { locId: d.id, itemId: d.i, who: WHO });
  closeSheet(); toast('✅ ' + (i ? i.item : '') + ': PHYSICALLY PRESENT');
}));

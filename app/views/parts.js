/* Cards used on several screens. */
import { esc, icon, tagChips, shortN, areaShort, itemPhoto, locPhoto, thumb } from '../util.js';
import { loc, itemsIn, isPending } from '../store.js';

const PALETTE = [['#0f766e', '#e6f4f1'], ['#475569', '#eef2f6'], ['#b45309', '#fdf3e4'], ['#be123c', '#fdecef'], ['#1d4ed8', '#e8eefc'], ['#6d28d9', '#f1ecfb'], ['#4d7c0f', '#eef6e3']];
const areaIdx = {};
export function areaColor(area) { if (!(area in areaIdx)) areaIdx[area] = Object.keys(areaIdx).length; return PALETTE[areaIdx[area] % PALETTE.length]; }

export function thumbHtml(src, emoji) {
  return src ? '<img class="thumb" src="' + esc(String(src).replace(/sz=w\d+/, 'sz=w200')) + '" loading="lazy" alt="">' : '<div class="thumb">' + (emoji || '🗄') + '</div>';
}
export const whereText = l => l ? shortN(l) + (l.area ? ' · ' + areaShort(l.area) : '') : 'Needs a spot';

/** An item with where it is. Tapping opens its drawer with the item lit up. */
export function findCard(i, why) {
  const l = loc(i.locId);
  return '<button class="card icard" data-go="' + (l ? '#/loc/' + esc(l.id) + '/' + esc(i.id) : '#/inbox') + '">' + thumbHtml(itemPhoto(i) || locPhoto(l), icon(i.item)) +
    '<div class="t"><b>' + esc(i.item) + '</b>' + (why ? '<div class="muted small">' + esc(why) + '</div>' : '') + '<div>' + tagChips(i.tags) + '</div>' +
    '<span class="where' + (l ? '' : ' none') + '">📍 ' + esc(whereText(l)) + '</span></div>' +
    '<span class="pill' + (isPending(i.id) ? ' sync' : '') + '">' + (i.qty !== '' && i.qty != null ? esc(i.qty) : '›') + '</span></button>';
}

export function locCard(l, sub) {
  const its = itemsIn(l.id), c = areaColor(l.area);
  return '<button class="card loc" style="--acc:' + c[0] + ';--acc2:' + c[1] + '" data-go="#/loc/' + esc(l.id) + '">' + thumbHtml(locPhoto(l), l.type === 'Shelf' ? '📚' : '🗄') +
    '<div class="t"><b>' + esc(l.name) + '</b><div class="muted">' + esc(sub != null ? sub : (its.map(i => i.item).join(', ') || 'Empty')) + '</div></div>' +
    '<span class="pill" style="background:' + c[1] + ';color:' + c[0] + ';font-weight:700">' + its.length + '</span></button>';
}

export function coldCard(c) {
  return '<div class="card"><div class="row"><b style="flex:1">' + esc(c.name) + '</b><span class="pill cold" style="flex:none">❄️ ' + esc(c.storage) + '</span></div>' +
    '<div class="muted">' + esc(c.box || 'No box yet') + (c.location ? ' · ' + esc(c.location) : '') + '</div>' +
    (c.vt ? '<div class="small" style="margin-top:4px">' + String(c.vt).split(/;\s*/).map(u => '<a href="' + esc(u) + '" target="_blank" rel="noopener">Open in VialTrack ›</a>').join(' · ') + '</div>' : '') + '</div>';
}

export const photoUrl = thumb;

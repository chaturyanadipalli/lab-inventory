/* Places: the lab map (drawn from the lab photos; layout approximate), each area drawn as the real furniture, and a plain list. */
import { $, $$, esc, num, labelOf, areaShort, icon } from '../util.js';
import { D, itemsIn } from '../store.js';
import { route, frame, main, act, go, sheet } from '../ui.js';
import { scanLabel } from '../camera.js';
import { locCard, areaColor } from './parts.js';
import { newLocation } from './picker.js';

const AREAS = [
  { a: 'Lab Aisle 1', k: 'cab', c: '#ecd5a8', r: [[40, 44, 70, 190]], tag: '#22c55e' },
  { a: 'Lab Aisle 2', k: 'cab', c: '#ecd5a8', r: [[250, 44, 70, 190]], tag: '#ef4444' },
  { a: 'Shelves', k: 'units', c: '#e2e8f0', r: [[12, 44, 24, 190], [324, 44, 24, 190]] },
  { a: 'BSC-1', k: 'bsc', c: '#e8eefc', r: [[12, 250, 98, 66]] },
  { a: 'Wooden Shelf', k: 'wall', c: '#f3e3c7', r: [[118, 250, 80, 66]] },
  { a: 'BSC-2', k: 'bsc', c: '#e8eefc', r: [[250, 250, 98, 66]] },
  { a: 'Other spots', k: 'wall', c: '#fdf3e4', r: [[206, 290, 38, 26]] }
];
const zone = a => AREAS.find(z => z.a === a) || { a, k: 'wall' };
const areaHash = a => '#/area/' + encodeURIComponent(a);

/* The lab as a little 3D room (isometric), drawn in code so it stays sharp and fast. Laid out from photos of the lab:
   two bays side by side, each a walkway with benches and drawers on both sides and wooden shelves above them.
   Aisle 1 ends at the window, Aisle 2 at the whiteboard, with desks at those ends. Looking toward the far end,
   drawers A–J and shelves 1–9 / 19–27 are on the right; drawers K–Z and shelves 10–18 / 28–36 on the left.
   Every area is tappable; drawer tops show which drawers have items (green) and which are empty (grey). */
const C30 = 0.866, S30 = 0.5, RW = 360, RD = 360, WALL = 118;
const P = (x, y, z) => [(x - y) * C30 + RD * C30 + 14, (x + y) * S30 - (z || 0) + WALL + 22];
const pts = a => a.map(p => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' ');
const poly = (a, fill, extra) => '<polygon points="' + pts(a) + '" fill="' + fill + '"' + (extra || '') + '/>';
function shade(hex, k) {
  const n = parseInt(hex.slice(1), 16), f = c => Math.max(0, Math.min(255, Math.round(c * k)));
  return '#' + [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(f).map(v => v.toString(16).padStart(2, '0')).join('');
}
/* a box from height z0 to z1: top + the two faces the viewer sees */
function box(x, y, w, d, z1, c, z0) {
  z0 = z0 || 0;
  const st = ' stroke="' + shade(c, 0.7) + '" stroke-width=".6" stroke-linejoin="round" class="body"';
  return poly([P(x, y + d, z0), P(x + w, y + d, z0), P(x + w, y + d, z1), P(x, y + d, z1)], shade(c, 0.86), st) +
    poly([P(x + w, y, z0), P(x + w, y + d, z0), P(x + w, y + d, z1), P(x + w, y, z1)], shade(c, 0.74), st) +
    poly([P(x, y, z1), P(x + w, y, z1), P(x + w, y + d, z1), P(x, y + d, z1)], c, st);
}
const shadow = (x, y, w, d) => poly([P(x + 3, y + 3, 0), P(x + w + 6, y + 3, 0), P(x + w + 6, y + d + 6, 0), P(x + 3, y + d + 6, 0)], 'rgba(10,40,50,.15)');
function pill(x, y, z, title, sub) {
  const [cx, cy] = P(x, y, z), w = Math.max(title.length * 6.2, sub ? sub.length * 5 : 0) + 14, h = sub ? 28 : 18;
  return '<g class="pill3"><rect x="' + (cx - w / 2) + '" y="' + (cy - h) + '" width="' + w + '" height="' + h + '" rx="8" fill="#fff" opacity=".95" stroke="#cbd5e1" stroke-width=".6"/>' +
    '<text x="' + cx + '" y="' + (cy - h + 12.5) + '" text-anchor="middle">' + esc(title) + '</text>' + (sub ? '<text class="sub" x="' + cx + '" y="' + (cy - 4.5) + '" text-anchor="middle">' + esc(sub) + '</text>' : '') + '</g>';
}
const RUN0 = 44, RUN1 = 262;                 // benches run from near the far wall (y=0) toward the front
const BAYS = [
  { a: 'Lab Aisle 1', x: 0, end: 'window', shelvesR: [1, 9], shelvesL: [10, 18] },
  { a: 'Lab Aisle 2', x: 188, end: 'whiteboard', shelvesR: [19, 27], shelvesL: [28, 36] }
];
const BW = 172, BENCH = 38, BH = 34;           // bay width, bench depth, bench height
const sideOf = l => { const c = num(l).charAt(0).toUpperCase(); return /[A-J0-9]/.test(c) ? 'R' : 'L'; };

export function mapSvg(lit) {
  const W = Math.ceil(P(RW, 0, 0)[0] + 16), H = Math.ceil(P(RW, RD, 0)[1] + 22);
  let g = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Lab floor plan, 3D view"><defs>' +
    '<linearGradient id="wl" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f6f6f3"/><stop offset="1" stop-color="#e4e6e3"/></linearGradient>' +
    '<linearGradient id="fl" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#dfe4e3"/><stop offset="1" stop-color="#c9d1cf"/></linearGradient></defs>';
  const T = 14;
  g += poly([P(0, RD, 0), P(RW, RD, 0), P(RW, RD, -T), P(0, RD, -T)], '#1f5f66') + poly([P(RW, 0, 0), P(RW, RD, 0), P(RW, RD, -T), P(RW, 0, -T)], '#174c53');
  g += poly([P(0, 0, 0), P(RW, 0, 0), P(RW, RD, 0), P(0, RD, 0)], 'url(#fl)');
  for (let x = 24; x < RW; x += 24) g += '<line x1="' + P(x, 0)[0] + '" y1="' + P(x, 0)[1] + '" x2="' + P(x, RD)[0] + '" y2="' + P(x, RD)[1] + '" stroke="#b7c1bf" stroke-width=".45"/>';
  for (let y = 24; y < RD; y += 24) g += '<line x1="' + P(0, y)[0] + '" y1="' + P(0, y)[1] + '" x2="' + P(RW, y)[0] + '" y2="' + P(RW, y)[1] + '" stroke="#b7c1bf" stroke-width=".45"/>';
  /* walls */
  g += poly([P(0, 0, 0), P(0, RD, 0), P(0, RD, WALL), P(0, 0, WALL)], 'url(#wl)', ' stroke="#c9cdc9" stroke-width=".8"') +
    poly([P(0, 0, 0), P(RW, 0, 0), P(RW, 0, WALL), P(0, 0, WALL)], 'url(#wl)', ' stroke="#c9cdc9" stroke-width=".8"');
  g += poly([P(0, 0, WALL), P(RW, 0, WALL), P(RW, 0, WALL + 5), P(0, 0, WALL + 5)], '#2f6f74') + poly([P(0, 0, WALL), P(0, RD, WALL), P(0, RD, WALL + 5), P(0, 0, WALL + 5)], '#3a7f84');
  /* far wall: window over Aisle 1, whiteboard over Aisle 2 */
  g += poly([P(44, 0, 30), P(128, 0, 30), P(128, 0, 108), P(44, 0, 108)], '#9fc9e3', ' stroke="#58616a" stroke-width="2.5"');
  for (let k = 1; k < 3; k++) { const xx = 44 + k * 28; g += '<polyline points="' + pts([P(xx, 0, 30), P(xx, 0, 108)]) + '" stroke="#58616a" stroke-width="1.2" fill="none"/>'; }
  for (let k = 1; k < 4; k++) { const zz = 30 + k * 19.5; g += '<polyline points="' + pts([P(44, 0, zz), P(128, 0, zz)]) + '" stroke="#58616a" stroke-width="1" fill="none"/>'; }
  g += poly([P(250, 0, 48), P(310, 0, 48), P(310, 0, 86), P(250, 0, 86)], '#ffffff', ' stroke="#9aa3ab" stroke-width="2"') +
    '<polyline points="' + pts([P(260, 0, 74), P(272, 0, 80), P(284, 0, 72), P(296, 0, 78)]) + '" stroke="#d9534f" stroke-width="1.2" fill="none"/>' +
    '<polyline points="' + pts([P(262, 0, 60), P(280, 0, 64)]) + '" stroke="#d9534f" stroke-width="1" fill="none"/>';

  const parts = [], labels = [];
  const add = (k, area, html, sec) => parts.push({ k, html: area ? '<g class="blk' + (area === lit ? ' lit' : '') + '" data-a="' + esc(area) + '"' + (sec ? ' data-s="' + sec + '"' : '') + ' role="button" tabindex="0" aria-label="' + esc(area) + '">' + html + '</g>' : html });
  const label = (area, html, sec) => labels.push('<g class="blk" data-a="' + esc(area) + '"' + (sec ? ' data-s="' + sec + '"' : '') + '>' + html + '</g>');
  const shelves = D.locations.filter(l => l.area === 'Shelves');
  const shelfFull = (a, b) => { const r = shelves.filter(l => { const n = Number(num(l)); return n >= a && n <= b; }); return [r.length, r.filter(l => itemsIn(l.id).length).length]; };

  BAYS.forEach(B => {
    const ds = D.locations.filter(l => l.area === B.a), n = ds.length;
    [['L', B.x, B.shelvesL], ['R', B.x + BW - BENCH, B.shelvesR]].forEach(([side, x, sh]) => {
      const mine = ds.filter(l => sideOf(l) === side).slice(0, 18);
      let h = shadow(x, RUN0, BENCH, RUN1 - RUN0) + box(x, RUN0, BENCH, RUN1 - RUN0, BH - 3, '#d9b07a') + box(x - 1, RUN0 - 1, BENCH + 2, RUN1 - RUN0 + 2, BH, '#eceeed', BH - 3);
      const m = mine.length, ch = m ? (RUN1 - RUN0 - 6) / m : 0;
      mine.forEach((l, i) => {                       // one tile per drawer on the bench top, green = has items
        const y0 = RUN0 + 3 + i * ch, full = itemsIn(l.id).length, xo = side === 'L' ? x + BENCH - 13 : x + 3;
        h += poly([P(xo, y0, BH), P(xo + 10, y0, BH), P(xo + 10, y0 + ch - 1.5, BH), P(xo, y0 + ch - 1.5, BH)], full ? '#16a34a' : '#c3ccd4', ' opacity=".9"');
      });
      if (side === 'L') for (let k = 1; k < 6; k++) { const yy = RUN0 + k * (RUN1 - RUN0) / 6; h += '<polyline points="' + pts([P(x + BENCH, yy, 4), P(x + BENCH, yy, BH - 4)]) + '" stroke="#a98250" stroke-width=".7" fill="none"/>'; }
      add(x + RUN0 + (BENCH + RUN1 - RUN0) / 2, B.a, h, side);
      /* wooden shelves above the bench, against the wall or back-to-back between the bays */
      const sx = side === 'L' ? x : x + BENCH - 20;
      let s = '';
      [62, 84, 106].forEach(zz => { s += box(sx, RUN0, 20, RUN1 - RUN0, zz, '#d8b27a', zz - 3); });
      [RUN0, (RUN0 + RUN1) / 2, RUN1 - 3].forEach(yy => { s += box(sx + (side === 'L' ? 0 : 17), yy, 3, 3, 106, '#9aa1a8', BH); });
      add(x + RUN0 + (BENCH + RUN1 - RUN0) / 2 + 1, 'Shelves', s, sh[0] + '-' + sh[1]);
      const [tot, full] = shelfFull(sh[0], sh[1]);
      label('Shelves', pill(sx + 10, side === 'L' ? RUN0 + 14 : (RUN0 + RUN1) / 2, 112, 'Shelves ' + sh[0] + '–' + sh[1], tot ? full + ' of ' + tot + ' in use' : ''), sh[0] + '-' + sh[1]);
    });
    /* desk at the far end + chairs */
    let d = box(B.x + BENCH + 4, 6, BW - 2 * BENCH - 8, 26, 30, '#eceeed') + box(B.x + BENCH + 30, 8, 18, 3, 52, '#2b2f33', 32);
    add(B.x + 70, null, d);
    [B.x + 66, B.x + 104].forEach(cx => { const c0 = P(cx, 46, 0), c1 = P(cx, 46, 20); add(cx + 46, null, '<line x1="' + c0[0] + '" y1="' + c0[1] + '" x2="' + c1[0] + '" y2="' + c1[1] + '" stroke="#333" stroke-width="2"/><ellipse cx="' + c1[0] + '" cy="' + c1[1] + '" rx="9" ry="4.5" fill="#26292c"/>' + box(cx - 7, 50, 14, 3, 40, '#2b2f33', 22)); });
    label(B.a, pill(B.x + BW / 2, (RUN0 + RUN1) / 2, 4, areaShort(B.a), n + ' drawers'));
    if (B.a === lit) { const f = P(B.x + BW / 2, (RUN0 + RUN1) / 2, 60); labels.push('<circle class="pulse" cx="' + f[0] + '" cy="' + f[1] + '" r="9"/><circle cx="' + f[0] + '" cy="' + f[1] + '" r="6" fill="#f59e0b" stroke="#fff" stroke-width="2"/>'); }
  });

  /* near end of Aisle 1 (from the photos): sink, gas cylinders, tall cabinet */
  add(330, null, shadow(46, 312, 56, 40) + box(46, 312, 56, 40, 34, '#d9b07a') + box(45, 311, 58, 42, 37, '#eceeed', 34));
  [[110, 334], [122, 340]].forEach(([cx, cy]) => { const b0 = P(cx, cy, 0), b1 = P(cx, cy, 62); add(cx + cy + 10, null, '<rect x="' + (b0[0] - 4) + '" y="' + b1[1] + '" width="8" height="' + (b0[1] - b1[1]) + '" rx="4" fill="#3f474d"/><ellipse cx="' + b1[0] + '" cy="' + b1[1] + '" rx="4" ry="2" fill="#5b646b"/>'); });
  add(440, null, shadow(134, 300, 36, 52) + box(134, 300, 36, 52, 100, '#9da3a8'));
  /* other spots, near the front of Aisle 2 (their exact places weren't in the photos) */
  const near = [
    { a: 'BSC-1', r: [194, 296, 56, 52], h: 56, c: '#e6edf8', bsc: 1 },
    { a: 'Wooden Shelf', r: [256, 300, 44, 48], h: 50, c: '#e3c592', lz: 6 },
    { a: 'BSC-2', r: [306, 296, 52, 52], h: 56, c: '#e6edf8', bsc: 1 },
    { a: 'Other spots', r: [62, 276, 30, 22], h: 18, c: '#f3e2c2' }
  ];
  near.forEach(z => {
    const [x, y, w, d] = z.r, n = D.locations.filter(l => l.area === z.a).length;
    let h = shadow(x, y, w, d) + box(x, y, w, d, z.h, z.c);
    if (z.bsc) h += poly([P(x + 5, y + d, 28), P(x + w - 5, y + d, 28), P(x + w - 5, y + d, 50), P(x + 5, y + d, 50)], '#bfe0f2', ' opacity=".9" stroke="#8fb8cf" stroke-width=".6"');
    else if (z.h > 30) for (let j = 1; j < 4; j++) { const zz = z.h * j / 4; h += '<polyline points="' + pts([P(x + 2, y + d, zz), P(x + w - 2, y + d, zz)]) + '" stroke="#b9925a" stroke-width="1.1" fill="none"/>'; }
    add(x + y + (w + d) / 2, z.a, h);
    label(z.a, pill(x + w / 2, y + d / 2, z.lz != null ? z.lz : z.h + 22, (z.a === 'Other spots' ? 'Other' : z.a) + ' · ' + n));
    if (z.a === lit) { const f = P(x + w / 2, y + d / 2, z.h + 50); labels.push('<circle class="pulse" cx="' + f[0] + '" cy="' + f[1] + '" r="9"/><circle cx="' + f[0] + '" cy="' + f[1] + '" r="6" fill="#f59e0b" stroke="#fff" stroke-width="2"/>'); }
  });
  parts.sort((a, b) => a.k - b.k).forEach(p => { g += p.html; });
  return g + labels.join('') + '</svg>';
}
export function bindMap(root) {
  $$('.blk', root).forEach(b => {
    const open = () => sectionSheet(b.getAttribute('data-a'), b.getAttribute('data-s') || '');
    b.addEventListener('click', open);
    b.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') open(); });
  });
}
/* Tapping the map: a pop-up with every drawer/shelf in the part you touched and what is inside. Tap one to open it. */
export function sectionSheet(area, sec) {
  let ls = D.locations.filter(l => l.area === area), title = areaShort(area), sub = '';
  if (area === 'Shelves' && /^\d+-\d+$/.test(sec)) {
    const [lo, hi] = sec.split('-').map(Number);
    ls = ls.filter(l => { const n = Number(num(l)); return n >= lo && n <= hi; }).sort((x, y) => Number(num(x)) - Number(num(y)));
    title = 'Shelves ' + lo + '–' + hi;
  } else if (sec === 'L' || sec === 'R') {
    ls = ls.filter(l => sideOf(l) === sec);
    sub = (sec === 'R' ? 'Right' : 'Left') + ' side, looking toward the ' + (area === 'Lab Aisle 1' ? 'window' : 'whiteboard');
  }
  const used = ls.filter(l => itemsIn(l.id).length).length;
  sheet('<h3 style="margin-bottom:2px">' + esc(title) + '</h3><p class="muted small" style="margin:0 0 10px">' + (sub ? esc(sub) + ' · ' : '') + ls.length + ' spots · ' + used + ' with items. Tap one to open it.</p>' +
    '<div class="secgrid">' + (ls.map(l => {
      const its = itemsIn(l.id);
      return '<button class="sec1' + (its.length ? ' full' : '') + '" data-go="#/loc/' + esc(l.id) + '"><b>' + esc(num(l) || l.name) + '</b><span class="nm">' + esc(labelOf(l) || '') + '</span>' +
        '<span class="in">' + (its.length ? its.slice(0, 3).map(i => esc(i.item) + (i.qty !== '' && i.qty != null ? ' (' + esc(i.qty) + ')' : '')).join('<br>') + (its.length > 3 ? '<br>+' + (its.length - 3) + ' more' : '') : 'Empty') + '</span></button>';
    }).join('') || '<p class="muted">Nothing here yet.</p>') + '</div>' +
    '<div class="gap8"></div><button class="sec full" data-go="' + esc(areaHash(area)) + '">See all of ' + esc(areaShort(area)) + '</button>');
}

function places() {
  frame('places', 'Drawers & shelves', 0);
  const known = AREAS.map(z => z.a), other = [];
  D.locations.forEach(l => { if (known.indexOf(l.area) < 0 && other.indexOf(l.area) < 0) other.push(l.area); });
  main('<button class="bigscan" data-act="scan" style="margin-top:0"><span class="e">⌗</span><div><b>Scan a drawer or shelf label</b><span>Or tap an area on the map</span></div></button>' +
    '<button class="card newspot" data-act="newLoc" data-t="Drawer"><span class="ic">＋</span><span class="t"><b>Create a new spot</b><div class="muted">A drawer, shelf, freezer or cold room. Shows the next free number.</div></span><span class="muted">›</span></button>' +
    '<div class="map" id="pm" style="margin-top:10px">' + mapSvg() + '</div>' +
    (other.length ? '<div class="sect"><span>Other areas</span></div>' + other.map(a => '<button class="card loc" data-go="' + esc(areaHash(a)) + '"><div class="thumb">🗂</div><div class="t"><b>' + esc(a || 'No area') + '</b></div><span class="pill">›</span></button>').join('') : '') +
    '<div class="row" style="margin-top:14px"><button class="sec" data-go="#/places/list">☰ List view</button><button class="sec" data-act="newLoc" data-t="Drawer">＋ Create drawer</button><button class="sec" data-act="newLoc" data-t="Shelf">＋ Create shelf</button></div>' +
    '<div class="row" style="margin-top:8px"><a class="btn sec" href="labels.html" target="_blank">🖨 Print QR labels</a></div>');
  bindMap($('pm'));
}

function list() {
  frame('places', 'All drawers & shelves', 1);
  const tab = localStorage.getItem('labTab') || 'Drawer';
  const nD = D.locations.filter(l => l.type === 'Drawer').length;
  let h = '<div class="tabs"><button class="' + (tab === 'Drawer' ? 'on' : '') + '" data-act="tab" data-t="Drawer">🗄 Drawers · ' + nD + '</button><button class="' + (tab === 'Shelf' ? 'on' : '') + '" data-act="tab" data-t="Shelf">📚 Shelves · ' + (D.locations.length - nD) + '</button></div>';
  const groups = {}, order = [];
  D.locations.filter(l => (l.type === 'Drawer') === (tab === 'Drawer')).forEach(l => { const a = l.area || 'Other'; if (!groups[a]) { groups[a] = []; order.push(a); } groups[a].push(l); });
  order.forEach(a => {
    const c = areaColor(a);
    h += '<details open><summary class="sect"><span><span class="dot" style="background:' + c[0] + '"></span>' + esc(a) + '</span><span>' + groups[a].length + ' ▾</span></summary>' + groups[a].map(l => locCard(l)).join('') + '</details>';
  });
  main(h);
}

const UNITS = [[[1, 2, 3], [4, 5, 6], [7, 8, 9]], [[12, 11, 10], [15, 14, 13], [18, 17, 16]], [[19, 20, 21], [22, 23, 24], [25, 26, 27]], [[30, 29, 28], [33, 32, 31], [36, 35, 34]]];
const bxs = (id, n) => { const ps = itemsIn(id); return ps.length ? ps.slice(0, n).map(p => '<span class="bx" title="' + esc(p.item) + '">' + icon(p.item) + '</span>').join('') : '<span class="em">empty</span>'; };

function area(a, litId) {
  const z = zone(a), ls = D.locations.filter(l => l.area === a);
  frame('places', areaShort(a) || 'Area', 1);
  const lit = id => (id === litId ? ' lit' : '');
  const wb = l => '<button class="wb' + lit(l.id) + '" data-go="#/loc/' + esc(l.id) + '"><span class="no">' + esc(num(l)) + '</span>' + bxs(l.id, 8) + '</button>';
  let h = '<div class="map" style="padding:6px;margin-bottom:12px" id="am">' + mapSvg(a) + '</div>';
  if (z.k === 'cab') {
    const drs = ls.filter(l => l.type === 'Drawer'), shs = ls.filter(l => l.type !== 'Drawer');
    if (shs.length) h += '<div class="sect" style="margin-top:0"><span>Shelves in this aisle · tap one</span><span>' + shs.length + '</span></div><div class="wall" style="margin-bottom:14px"><span class="post" style="left:30%"></span><span class="post" style="left:70%"></span>' + shs.map(wb).join('') + '</div>';
    h += '<div class="sect" style="margin-top:0"><span>Under the bench · tap a drawer</span><span>' + drs.length + '</span></div><div class="bench" style="--tag:' + z.tag + '"><div class="top"></div><div class="rw">' + drs.map(l => {
      const n = itemsIn(l.id).length;
      return '<button class="dr' + lit(l.id) + '" data-go="#/loc/' + esc(l.id) + '"><i class="tg"></i><span class="fl">' + [0, 1, 2].map(k => '<i class="' + (n > k ? 'on' : '') + '"></i>').join('') + '</span><b>' + esc(num(l)) + '</b><span class="nm">' + esc(labelOf(l) || (itemsIn(l.id)[0] || {}).item || 'Empty') + '</span></button>';
    }).join('') + '</div></div>';
  } else if (z.k === 'units') {
    const used = {};
    h += UNITS.map((u, i) => {
      const nums = [].concat(...u);
      return '<div class="unit"><h5>Shelf unit ' + (i + 1) + ' <small>· ' + Math.min(...nums) + '–' + Math.max(...nums) + '</small></h5><div class="ugrid">' + nums.map(k => {
        const l = ls.find(x => x.id === 'S-' + k); if (!l) return '<div class="uc"></div>'; used[l.id] = 1;
        return '<button class="uc' + lit(l.id) + '" data-go="#/loc/' + esc(l.id) + '"><span class="no">' + k + '</span>' + bxs(l.id, 6) + '</button>';
      }).join('') + '</div></div>';
    }).join('');
    const rest = ls.filter(l => !used[l.id]);
    if (rest.length) h += '<div class="sect"><span>More shelves</span></div><div class="wall">' + rest.map(wb).join('') + '</div>';
  } else if (z.k === 'bsc') {
    const cab = ls.filter(l => /^S-(49|50|51)$/.test(l.id)), oth = ls.filter(l => cab.indexOf(l) < 0);
    h += '<div class="hood"><span class="lb">' + esc(a) + '</span><div class="sash"></div></div>' +
      (oth.length ? '<div class="sect"><span>Storage beside it</span></div><div class="wall"><span class="post" style="left:30%"></span><span class="post" style="left:70%"></span>' + oth.map(wb).join('') + '</div>' : '') +
      (cab.length ? '<div class="sect"><span>Cabinet under the counter</span></div><div class="ctr"><div class="top"></div><div class="cg">' + cab.map((l, i) => '<button class="cub' + (i === 0 ? ' drw' : '') + lit(l.id) + '" data-go="#/loc/' + esc(l.id) + '"><span class="no">' + esc(num(l)) + '</span>' + bxs(l.id, 6) + '</button>').join('') + '</div></div>' : '');
  } else {
    h += ls.length ? '<div class="wall"><span class="post" style="left:30%"></span><span class="post" style="left:70%"></span>' + ls.map(wb).join('') + '</div>' : '<p class="muted">Nothing in this area yet.</p>';
  }
  main(h);
  bindMap($('am'));
  const el = document.querySelector('#main .lit[data-go]'); if (el) el.scrollIntoView({ block: 'center', behavior: 'smooth' });
}

act('tab', d => { localStorage.setItem('labTab', d.t); list(); });
act('newLoc', d => newLocation(id => go('#/loc/' + id), d.t));
act('scan', () => import('./scanner.js').then(m => m.openScanner()));

route('/places', places, { live: true });
route('/places/list', list, { live: true, depth: 1 });
route('/area/([^/]+)', a => area(a), { live: true, depth: 1 });
route('/area/([^/]+)/([^/]+)', area, { live: true, depth: 1 });
export { areaHash };

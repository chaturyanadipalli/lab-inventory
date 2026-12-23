/* Places: the lab map (drawn from the lab photos; layout approximate), each area drawn as the real furniture, and a plain list. */
import { $, $$, esc, num, labelOf, areaShort, icon } from '../util.js';
import { D, itemsIn } from '../store.js';
import { route, frame, main, act, go } from '../ui.js';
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

/* The lab as a little 3D room (isometric), drawn in code so it stays sharp and fast. Each area is tappable;
   drawer tops show which drawers have items (green handle) and which are empty (grey). */
const C30 = 0.866, S30 = 0.5, RW = 360, RD = 330, WALL = 96;
const P = (x, y, z) => [(x - y) * C30 + RD * C30 + 14, (x + y) * S30 - (z || 0) + WALL + 26];
const pts = a => a.map(p => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' ');
const poly = (a, fill, extra) => '<polygon points="' + pts(a) + '" fill="' + fill + '"' + (extra || '') + '/>';
function shade(hex, k) {
  const n = parseInt(hex.slice(1), 16), f = c => Math.max(0, Math.min(255, Math.round(c * k)));
  return '#' + [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(f).map(v => v.toString(16).padStart(2, '0')).join('');
}
/* a box standing on the floor: top + the two faces the viewer sees */
function box(x, y, w, d, h, c, edge) {
  const st = ' stroke="' + (edge || shade(c, 0.72)) + '" stroke-width=".7" stroke-linejoin="round"';
  return poly([P(x, y + d, 0), P(x + w, y + d, 0), P(x + w, y + d, h), P(x, y + d, h)], shade(c, 0.86), st + ' class="body"') +
    poly([P(x + w, y, 0), P(x + w, y + d, 0), P(x + w, y + d, h), P(x + w, y, h)], shade(c, 0.74), st + ' class="body"') +
    poly([P(x, y, h), P(x + w, y, h), P(x + w, y + d, h), P(x, y + d, h)], c, st + ' class="body"');
}
const shadow = (x, y, w, d) => poly([P(x + 4, y + 4, 0), P(x + w + 8, y + 4, 0), P(x + w + 8, y + d + 8, 0), P(x + 4, y + d + 8, 0)], 'rgba(15,40,50,.16)');
function pill(x, y, z, title, sub) {
  const [cx, cy] = P(x, y, z), w = Math.max(title.length * 6.4, sub ? sub.length * 5.2 : 0) + 16, h = sub ? 30 : 19;
  return '<g class="pill3"><rect x="' + (cx - w / 2) + '" y="' + (cy - h) + '" width="' + w + '" height="' + h + '" rx="8" fill="#fff" opacity=".95" stroke="#cbd5e1" stroke-width=".6"/>' +
    '<text x="' + cx + '" y="' + (cy - h + 13) + '" text-anchor="middle">' + esc(title) + '</text>' + (sub ? '<text class="sub" x="' + cx + '" y="' + (cy - 5) + '" text-anchor="middle">' + esc(sub) + '</text>' : '') + '</g>';
}

export function mapSvg(lit) {
  const top = P(0, 0, WALL), W = Math.ceil(P(RW, 0, 0)[0] + 16), H = Math.ceil(P(RW, RD, 0)[1] + 24);
  let g = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Lab floor plan, 3D view"><defs>' +
    '<linearGradient id="wl" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f8f5ee"/><stop offset="1" stop-color="#ece6da"/></linearGradient>' +
    '<linearGradient id="fl" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#5fa8a8"/><stop offset="1" stop-color="#3f8a8e"/></linearGradient></defs>';
  /* base slab + floor tiles */
  const T = 14;
  g += poly([P(0, RD, 0), P(RW, RD, 0), P(RW, RD, -T), P(0, RD, -T)], '#1f5f66') + poly([P(RW, 0, 0), P(RW, RD, 0), P(RW, RD, -T), P(RW, 0, -T)], '#174c53');
  g += poly([P(0, 0, 0), P(RW, 0, 0), P(RW, RD, 0), P(0, RD, 0)], 'url(#fl)');
  for (let x = 30; x < RW; x += 30) g += '<line x1="' + P(x, 0)[0] + '" y1="' + P(x, 0)[1] + '" x2="' + P(x, RD)[0] + '" y2="' + P(x, RD)[1] + '" stroke="#8cc4c2" stroke-width=".5" opacity=".7"/>';
  for (let y = 30; y < RD; y += 30) g += '<line x1="' + P(0, y)[0] + '" y1="' + P(0, y)[1] + '" x2="' + P(RW, y)[0] + '" y2="' + P(RW, y)[1] + '" stroke="#8cc4c2" stroke-width=".5" opacity=".7"/>';
  /* back walls: cream above, teal tiles below, with the window/whiteboard and a clock */
  g += poly([P(0, 0, 0), P(0, RD, 0), P(0, RD, WALL), P(0, 0, WALL)], 'url(#wl)', ' stroke="#cfc6b4" stroke-width=".8"') +
    poly([P(0, 0, 0), P(RW, 0, 0), P(RW, 0, WALL), P(0, 0, WALL)], 'url(#wl)', ' stroke="#cfc6b4" stroke-width=".8"');
  g += poly([P(0, 0, 0), P(0, RD, 0), P(0, RD, 34), P(0, 0, 34)], '#7fb9b6', ' opacity=".55"') + poly([P(0, 0, 0), P(RW, 0, 0), P(RW, 0, 34), P(0, 0, 34)], '#7fb9b6', ' opacity=".55"');
  g += poly([P(0, 0, WALL), P(RW, 0, WALL), P(RW, 0, WALL + 5), P(0, 0, WALL + 5)], '#2f6f74') + poly([P(0, 0, WALL), P(0, RD, WALL), P(0, RD, WALL + 5), P(0, 0, WALL + 5)], '#3a7f84');
  g += poly([P(110, 0, 52), P(250, 0, 52), P(250, 0, 84), P(110, 0, 84)], '#bfe6f5', ' stroke="#2f6f74" stroke-width="2"') +
    '<text x="' + P(180, 0, 66)[0] + '" y="' + P(180, 0, 66)[1] + '" text-anchor="middle" font-size="8" fill="#476" transform="rotate(30 ' + P(180, 0, 66)[0] + ' ' + P(180, 0, 66)[1] + ')">window · whiteboard</text>';
  const ck = P(300, 0, 76); g += '<ellipse cx="' + ck[0] + '" cy="' + ck[1] + '" rx="7" ry="8" fill="#fff" stroke="#2f6f74" stroke-width="2.5" transform="skewY(30)" transform-origin="' + ck[0] + ' ' + ck[1] + '"/>';
  /* door gap on the front edge */
  g += poly([P(206, RD, 0), P(244, RD, 0), P(244, RD, -T), P(206, RD, -T)], '#e8f4f3');
  const dt = P(225, RD + 8, 0); g += '<text x="' + dt[0] + '" y="' + (dt[1] + 4) + '" text-anchor="middle" font-size="8.5" fill="#cde">door</text>';

  /* furniture, back to front */
  const parts = [], labels = [];
  AREAS.forEach(z => {
    const ls = D.locations.filter(l => l.area === z.a), n = ls.length, isLit = z.a === lit;
    z.r.forEach((rc, ri) => {
      const [x, y, w, d] = rc;
      let h = '', lab = '';
      if (z.k === 'cab') {
        h += shadow(x, y, w, d) + box(x, y, w, d, 46, '#e2c08c');
        const m = Math.min(n, 24), rows = Math.max(1, Math.ceil(m / 2)), cw = (w - 8) / 2, ch = (d - 6) / rows;
        for (let i = 0; i < m; i++) {
          const x0 = x + 3 + (i % 2) * (cw + 2), y0 = y + 3 + Math.floor(i / 2) * ch, full = itemsIn(ls[i].id).length;
          h += poly([P(x0, y0, 46), P(x0 + cw, y0, 46), P(x0 + cw, y0 + ch - 1.5, 46), P(x0, y0 + ch - 1.5, 46)], full ? '#efd3a4' : '#f4e7cf', ' stroke="#c49a64" stroke-width=".5"');
          const c = P(x0 + cw / 2, y0 + ch / 2, 46); h += '<circle cx="' + c[0] + '" cy="' + c[1] + '" r="1.9" fill="' + (full ? '#16a34a' : '#b8c2cc') + '"/>';
        }
        for (let k = 1; k < 4; k++) { const zz = 46 * k / 4; h += '<polyline points="' + pts([P(x + w, y + 2, zz), P(x + w, y + d - 2, zz)]) + '" stroke="#b08850" stroke-width=".6" fill="none"/>'; }
        lab = pill(x + w / 2, y + d * 0.35, 70, areaShort(z.a), n + ' drawers');
      } else if (z.k === 'units') {
        h += shadow(x, y, w, d) + box(x, y, w, d, 84, '#dfe7ee');
        for (let j = 1; j < 6; j++) { const zz = 84 * j / 6; h += '<polyline points="' + pts([P(x + w, y + 1, zz), P(x + w, y + d - 1, zz)]) + '" stroke="#c9a06a" stroke-width="1.6" fill="none"/>'; }
        lab = pill(x + w / 2, y + d * 0.85, 100, ri ? 'Shelves 19–36' : 'Shelves 1–18');
      } else if (z.k === 'bsc') {
        h += shadow(x, y, w, d) + box(x, y, w, d, 58, '#e6edf8');
        h += poly([P(x + 6, y + d, 30), P(x + w - 6, y + d, 30), P(x + w - 6, y + d, 52), P(x + 6, y + d, 52)], '#bfe0f2', ' opacity=".9" stroke="#8fb8cf" stroke-width=".6"');
        lab = pill(x + w / 2, y + d / 2, 84, z.a, n + ' spots');
      } else {
        const hh = z.a === 'Other spots' ? 22 : 52, col = z.a === 'Other spots' ? '#f6e6c8' : '#e9cf9e';
        h += shadow(x, y, w, d) + box(x, y, w, d, hh, col);
        if (hh > 30) for (let j = 1; j < 4; j++) { const zz = hh * j / 4; h += '<polyline points="' + pts([P(x + 2, y + d, zz), P(x + w - 2, y + d, zz)]) + '" stroke="#b9925a" stroke-width="1.2" fill="none"/>'; }
        lab = pill(x + w / 2, y + d / 2, hh + 26, z.a === 'Other spots' ? 'Other' : z.a, n + ' spots');
      }
      if (isLit && !ri) { const f = P(x + w / 2, y + d / 2, 120); h += '<circle class="pulse" cx="' + f[0] + '" cy="' + f[1] + '" r="9"/><circle cx="' + f[0] + '" cy="' + f[1] + '" r="6" fill="#f59e0b" stroke="#fff" stroke-width="2"/>'; }
      labels.push('<g class="blk" data-a="' + esc(z.a) + '">' + lab + '</g>');
      parts.push({ k: x + y + (w + d) / 2, html: '<g class="blk' + (isLit ? ' lit' : '') + '" data-a="' + esc(z.a) + '" role="button" tabindex="0" aria-label="' + esc(z.a) + '">' + h + '</g>' });
    });
  });
  /* a stool and a plant, for scale */
  const st = P(180, 200, 0), stt = P(180, 200, 26);
  parts.push({ k: 380, html: '<g opacity=".95"><line x1="' + st[0] + '" y1="' + st[1] + '" x2="' + stt[0] + '" y2="' + stt[1] + '" stroke="#e5e7eb" stroke-width="2.5"/><ellipse cx="' + st[0] + '" cy="' + st[1] + '" rx="9" ry="4.5" fill="none" stroke="#e5e7eb" stroke-width="1.5"/><ellipse cx="' + stt[0] + '" cy="' + stt[1] + '" rx="10" ry="5" fill="#e8a1a6" stroke="#c97c82" stroke-width=".8"/></g>' });
  const pp = P(345, 18, 0);
  parts.push({ k: 363, html: '<g><path d="M' + (pp[0] - 6) + ' ' + (pp[1] - 12) + ' h12 l-2 12 h-8 z" fill="#c97c82"/><path d="M' + pp[0] + ' ' + (pp[1] - 12) + ' q-12 -14 -8 -26 q6 10 8 26 q2 -20 10 -24 q0 14 -10 24" fill="#7cc26d"/></g>' });
  parts.sort((a, b) => a.k - b.k).forEach(p => { g += p.html; });
  return g + labels.join('') + '</svg>';
}
export function bindMap(root) {
  $$('.blk', root).forEach(b => {
    const open = () => go(areaHash(b.getAttribute('data-a')));
    b.addEventListener('click', open);
    b.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') open(); });
  });
}

function places() {
  frame('places', 'Drawers & shelves', 0);
  const known = AREAS.map(z => z.a), other = [];
  D.locations.forEach(l => { if (known.indexOf(l.area) < 0 && other.indexOf(l.area) < 0) other.push(l.area); });
  main('<button class="bigscan" data-act="scan" style="margin-top:0"><span class="e">⌗</span><div><b>Scan a drawer or shelf label</b><span>Or tap an area on the map</span></div></button>' +
    '<div class="map" id="pm" style="margin-top:10px">' + mapSvg() + '</div>' +
    (other.length ? '<div class="sect"><span>Other areas</span></div>' + other.map(a => '<button class="card loc" data-go="' + esc(areaHash(a)) + '"><div class="thumb">🗂</div><div class="t"><b>' + esc(a || 'No area') + '</b></div><span class="pill">›</span></button>').join('') : '') +
    '<div class="row" style="margin-top:14px"><button class="sec" data-go="#/places/list">☰ List view</button><button class="sec" data-act="newLoc">＋ New spot</button></div>' +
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
    h += '<div class="sect" style="margin-top:0"><span>Under the bench · tap a drawer</span><span>' + ls.length + '</span></div><div class="bench" style="--tag:' + z.tag + '"><div class="top"></div><div class="rw">' + ls.map(l => {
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
act('newLoc', () => newLocation(id => go('#/loc/' + id)));
act('scan', () => import('./scanner.js').then(m => m.openScanner()));

route('/places', places, { live: true });
route('/places/list', list, { live: true, depth: 1 });
route('/area/([^/]+)', a => area(a), { live: true, depth: 1 });
route('/area/([^/]+)/([^/]+)', area, { live: true, depth: 1 });
export { areaHash };

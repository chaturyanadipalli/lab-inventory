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

export function mapSvg(lit) {
  const t = (x, y, s, cls, at) => '<text' + (cls ? ' class="' + cls + '"' : '') + ' x="' + x + '" y="' + y + '"' + (at ? ' ' + at : '') + '>' + s + '</text>';
  let g = '<svg viewBox="0 0 360 330" role="img" aria-label="Lab floor plan"><rect x="4" y="4" width="352" height="322" rx="12" fill="#f8fafc" stroke="#94a3b8" stroke-width="2"/>' +
    '<rect x="110" y="2" width="140" height="8" rx="3" fill="#bae6fd" stroke="#7dd3fc"/><text x="180" y="24" text-anchor="middle" font-size="9" fill="#64748b">window · whiteboard</text>' +
    '<text x="180" y="150" text-anchor="middle" font-size="10" fill="#cbd5e1" letter-spacing="2">WALKWAY</text><rect x="206" y="322" width="38" height="6" fill="#f8fafc"/><text x="225" y="285" text-anchor="middle" font-size="8.5" fill="#94a3b8">door</text>';
  AREAS.forEach(z => {
    const ls = D.locations.filter(l => l.area === z.a), n = ls.length, isLit = z.a === lit;
    g += '<g class="blk' + (isLit ? ' lit' : '') + '" data-a="' + esc(z.a) + '" role="button" tabindex="0" aria-label="' + esc(z.a) + '">';
    z.r.forEach((rc, ri) => {
      const [x, y, w, h] = rc;
      g += '<rect class="body" x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" rx="6" fill="' + z.c + '" stroke="#94a3b8"/>';
      if (z.k === 'cab') {
        const m = Math.min(n, 24), rows = Math.max(1, Math.ceil(m / 2)), dh = (h - 8) / rows;
        for (let i = 0; i < m; i++) { const cx = x + 4 + (i % 2) * (w / 2 - 2), cy = y + 4 + Math.floor(i / 2) * dh; g += '<rect x="' + cx + '" y="' + cy + '" width="' + (w / 2 - 6) + '" height="' + (dh - 2) + '" rx="1.5" fill="#e3c28f" stroke="#c49a64" stroke-width=".6"/><rect x="' + (cx + w / 4 - 4) + '" y="' + (cy + 2) + '" width="3" height="4" fill="' + (itemsIn(ls[i].id).length ? '#16a34a' : '#cbd5e1') + '"/>'; }
        g += '<rect x="' + (x + 6) + '" y="' + (y + h / 2 - 22) + '" width="' + (w - 12) + '" height="40" rx="6" fill="#fff" opacity=".93"/>' + t(x + w / 2, y + h / 2 - 6, esc(areaShort(z.a)), '', 'text-anchor="middle"') + t(x + w / 2, y + h / 2 + 9, n + ' drawers', 'sub', 'text-anchor="middle"');
      } else if (z.k === 'units') {
        for (let j = 1; j < 6; j++) g += '<line x1="' + x + '" x2="' + (x + w) + '" y1="' + (y + j * h / 6) + '" y2="' + (y + j * h / 6) + '" stroke="#d4ae78" stroke-width="2"/>';
        g += t(x + w / 2 + 3, y + h / 2, ri ? 'Shelves 19–36' : 'Shelves 1–18', 'sub', 'text-anchor="middle" transform="rotate(-90 ' + (x + w / 2 + 3) + ' ' + (y + h / 2) + ')" style="font-weight:600;fill:#334155"');
      } else {
        if (z.k === 'bsc') g += '<rect x="' + (x + 8) + '" y="' + (y + h - 18) + '" width="' + (w - 16) + '" height="10" rx="2" fill="#cbd5e1"/>';
        g += t(x + 8, y + 17, esc(z.a === 'Other spots' ? 'Other' : z.a)) + (h > 30 ? t(x + 8, y + 31, n + ' spots', 'sub') : '');
      }
    });
    if (isLit) { const f = z.r[0]; g += '<circle class="pulse" cx="' + (f[0] + f[2] / 2) + '" cy="' + (f[1] + 12) + '" r="9"/><circle cx="' + (f[0] + f[2] / 2) + '" cy="' + (f[1] + 12) + '" r="6" fill="#f59e0b" stroke="#fff" stroke-width="2"/>'; }
    g += '</g>';
  });
  return g + '</svg>';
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

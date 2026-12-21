/* v3: permanent label codes, illustrated drawers & shelves, pop-up item cards, the new lens and drawer check.
   Loaded after index.html's main script; it replaces some of its screens (assignments, so other code calls the new ones). */
(function () {
  var GAUGE_HEX = { '14G': '#9fd89f', '16G': '#ffffff', '18G': '#f9a8c9', '19G': '#f5e6c8', '20G': '#fde047', '21G': '#15803d', '22G': '#111827', '23G': '#1d4ed8', '24G': '#7c3aed', '25G': '#f97316', '26G': '#7c4a1e', '27G': '#9ca3af', '30G': '#fde047' };
  function gaugeOf(t) { var m = String(t || '').match(/\b(\d{2})\s?G\b/i); return m ? m[1] + 'G' : ''; }
  function icon(n) {
    var t = String(n || '').toLowerCase();
    var r = [[/needle/, '📍'], [/syringe/, '💉'], [/tip/, '🔺'], [/pipet/, '🧪'], [/glove/, '🧤'], [/plate|well/, '🧇'], [/dish|petri/, '🥏'], [/flask/, '⚗️'], [/tube|eppendorf|conical|vial|falcon/, '🧫'], [/bottle|ethanol|water|chemical|acetonitrile|xylene|rnase|buffer/, '🧴'],
      [/box/, '📦'], [/tape|foil|label|paper|folder|book|stationery/, '📎'], [/tray/, '🍱'], [/forcep|punch|scalpel|scissor/, '✂️'], [/cord|power|regulator|cable/, '🔌'], [/filter|strainer|stericup/, '🧻'], [/bag/, '🛍️'], [/wipe|tissue|kimtech/, '🧻'], [/cage|mice|mouse/, '🐭'], [/scale|ph /, '⚖️'], [/first aid/, '🩹'], [/sanitizer|soap|dispenser/, '🧼'], [/ice/, '🧊'], [/rotor|centrifuge/, '🌀'], [/stand|rack/, '🗜️'], [/slide|cassette|casette|biopsy/, '🔬']];
    for (var k = 0; k < r.length; k++) if (r[k][0].test(t)) return r[k][1];
    return '📦';
  }
  window.v3icon = icon;
  function shortN(l) { return String(l.name).split(' · ')[0]; }
  function labelOf(l) { return String(l.name).split(' · ')[1] || ''; }
  function num(l) { return shortN(l).replace(/^(Drawer|Shelf)\s*/, ''); }
  function areaShort(a) { return String(a || '').replace(/^Lab\s+/i, ''); }
  function labelName(l) { var a = areaShort(l.area).replace(/\s+/g, ''); return shortN(l) + (a && !/^shelves$/i.test(a) ? '_' + a : ''); }
  function qrText(l) { return l.code && D.qrBase ? D.qrBase + l.code : APP_URL + '?loc=' + encodeURIComponent(l.id); }
  function byCode(c) { c = String(c || '').toUpperCase(); return D.locations.find(function (l) { return l.code && l.code === c; }); }
  function on(sel, fn) { Array.prototype.forEach.call(document.querySelectorAll(sel), fn); }

  /* ---------- label codes: scanner, links and search ---------- */
  labelId = function (txt) {
    txt = String(txt || '').trim();
    var m = txt.match(/[?&]loc=([^&#]+)/); if (m) return decodeURIComponent(m[1]);
    m = txt.match(/[?&]c=([A-Za-z0-9]{2,6})/) || txt.match(/m8\.ink\/([A-Za-z0-9]{2,6})\b/i) || txt.match(/\/exec\/([A-Za-z0-9]{2,6})\b/) || txt.match(/^([A-Za-z0-9]{3})$/);
    if (m) { var l = byCode(m[1]); if (l) return l.id; }
    return txt;
  };
  var origQuick = quickResults;
  quickResults = function (q) {
    var l = byCode(String(q || '').trim().replace(/^.*\//, ''));
    origQuick(q);
    if (l && $('results')) $('results').insertAdjacentHTML('afterbegin', '<div class="card icard" onclick="showLoc(\'' + esc(l.id) + '\')"><div class="thumb">🏷</div><div class="t"><b>' + esc(l.name) + '</b><span class="where">Label code ' + esc(l.code) + ' · ' + esc(areaShort(l.area)) + '</span></div><span class="pill">›</span></div>');
  };

  /* ---------- floor map (drawn from the lab photos; the room layout is approximate) ---------- */
  var AREAS = [
    { a: 'Lab Aisle 1', k: 'cab', c: '#ecd5a8', r: [[40, 44, 70, 190]], tag: '#22c55e' },
    { a: 'Lab Aisle 2', k: 'cab', c: '#ecd5a8', r: [[250, 44, 70, 190]], tag: '#ef4444' },
    { a: 'Shelves', k: 'units', c: '#e2e8f0', r: [[12, 44, 24, 190], [324, 44, 24, 190]] },
    { a: 'BSC-1', k: 'bsc', c: '#e8eefc', r: [[12, 250, 98, 66]] },
    { a: 'Wooden Shelf', k: 'wall', c: '#f3e3c7', r: [[118, 250, 80, 66]] },
    { a: 'BSC-2', k: 'bsc', c: '#e8eefc', r: [[250, 250, 98, 66]] },
    { a: 'Other spots', k: 'wall', c: '#fdf3e4', r: [[206, 290, 38, 26]] }
  ];
  function zone(a) { return AREAS.find(function (z) { return z.a === a; }) || { a: a, k: 'wall' }; }
  function mapSvg(lit) {
    function t(x, y, s, cls, at) { return '<text' + (cls ? ' class="' + cls + '"' : '') + ' x="' + x + '" y="' + y + '"' + (at ? ' ' + at : '') + '>' + s + '</text>'; }
    var g = '<svg viewBox="0 0 360 330" role="img" aria-label="Lab floor plan"><rect x="4" y="4" width="352" height="322" rx="12" fill="#f8fafc" stroke="#94a3b8" stroke-width="2"/>' +
      '<rect x="110" y="2" width="140" height="8" rx="3" fill="#bae6fd" stroke="#7dd3fc"/><text x="180" y="24" text-anchor="middle" font-size="9" fill="#64748b">window · whiteboard</text>' +
      '<text x="180" y="150" text-anchor="middle" font-size="10" fill="#cbd5e1" letter-spacing="2">WALKWAY</text><rect x="206" y="322" width="38" height="6" fill="#f8fafc"/><text x="225" y="285" text-anchor="middle" font-size="8.5" fill="#94a3b8">door</text>';
    AREAS.forEach(function (z) {
      var n = D.locations.filter(function (l) { return l.area === z.a; }).length, isLit = z.a === lit;
      g += '<g class="blk' + (isLit ? ' lit' : '') + '" data-a="' + esc(z.a) + '">';
      z.r.forEach(function (rc, ri) {
        var x = rc[0], y = rc[1], w = rc[2], h = rc[3];
        g += '<rect class="body" x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" rx="6" fill="' + z.c + '" stroke="#94a3b8"/>';
        if (z.k === 'cab') {
          var m = Math.min(n, 24), rows = Math.max(1, Math.ceil(m / 2)), dh = (h - 8) / rows;
          for (var i = 0; i < m; i++) { var cx = x + 4 + (i % 2) * (w / 2 - 2), cy = y + 4 + Math.floor(i / 2) * dh; g += '<rect x="' + cx + '" y="' + cy + '" width="' + (w / 2 - 6) + '" height="' + (dh - 2) + '" rx="1.5" fill="#e3c28f" stroke="#c49a64" stroke-width=".6"/><rect x="' + (cx + w / 4 - 4) + '" y="' + (cy + 2) + '" width="3" height="4" fill="' + z.tag + '"/>'; }
          g += '<rect x="' + (x + 6) + '" y="' + (y + h / 2 - 22) + '" width="' + (w - 12) + '" height="40" rx="6" fill="#fff" opacity=".93"/>' + t(x + w / 2, y + h / 2 - 6, esc(areaShort(z.a)), '', 'text-anchor="middle"') + t(x + w / 2, y + h / 2 + 9, n + ' drawers', 'sub', 'text-anchor="middle"');
        } else if (z.k === 'units') {
          for (var j = 1; j < 6; j++) g += '<line x1="' + x + '" x2="' + (x + w) + '" y1="' + (y + j * h / 6) + '" y2="' + (y + j * h / 6) + '" stroke="#d4ae78" stroke-width="2"/>';
          g += t(x + w / 2 + 3, y + h / 2, ri ? 'Shelves 19–36' : 'Shelves 1–18', 'sub', 'text-anchor="middle" transform="rotate(-90 ' + (x + w / 2 + 3) + ' ' + (y + h / 2) + ')" style="font-weight:600;fill:#334155"');
        } else {
          if (z.k === 'bsc') g += '<rect x="' + (x + 8) + '" y="' + (y + h - 18) + '" width="' + (w - 16) + '" height="10" rx="2" fill="#cbd5e1"/>';
          g += t(x + 8, y + 17, esc(z.a === 'Other spots' ? 'Other' : z.a)) + (h > 30 ? t(x + 8, y + 31, n + ' spots', 'sub') : '');
        }
      });
      if (isLit) { var f = z.r[0]; g += '<circle class="pulse" cx="' + (f[0] + f[2] / 2) + '" cy="' + (f[1] + 12) + '" r="9"/><circle cx="' + (f[0] + f[2] / 2) + '" cy="' + (f[1] + 12) + '" r="6" fill="#f59e0b" stroke="#fff" stroke-width="2"/>'; }
      g += '</g>';
    });
    return g + '</svg>';
  }
  function bindMap(root) { Array.prototype.forEach.call(root.querySelectorAll('.blk'), function (b) { b.onclick = function () { areaView(b.getAttribute('data-a')); }; }); }

  /* ---------- home ---------- */
  goHome = function () {
    CUR = null; screen('home', 'Lab Inventory', false, goHome);
    var nIn = inboxItems().length;
    var low = D.items.filter(function (i) { return i.locId && i.qty !== '' && Number(i.qty) <= 2; });
    $('main').innerHTML = '<div class="ask"><div class="hi">' + greet() + (WHO ? ', ' + esc(WHO.split(' ')[0]) : '') + '</div><h2>What are you looking for?</h2>' +
      '<form class="sbox" id="askForm"><div class="in"><input id="q" type="search" placeholder="e.g. pink needles, gloves M, K7Q…" enterkeyhint="search" autocomplete="off"></div>' +
      '<button type="button" class="lens" onclick="lensFlow({mode:\'find\'})" aria-label="Find with the camera">📷</button></form>' +
      '<div class="chips" id="chips">' + EXAMPLES.map(function (e) { return '<button type="button" data-q="' + esc(e) + '">' + esc(e) + '</button>'; }).join('') + '<button type="button" onclick="findByBarcode()">▮▮▮ Barcode</button></div></div>' +
      '<div id="results"></div><div id="homeQuick">' +
      '<button class="bigscan" onclick="scanLabel(showLoc)"><span class="e">⌗</span><div><b>Scan a drawer or shelf label</b><span>Opens it straight away</span></div></button>' +
      '<div class="sect"><span>For you</span></div><div class="tiles2">' +
      (low.length ? '<button class="tile2 warn" onclick="showLow()"><span class="e">⚠️</span><b>Running low</b><span>' + low.length + ' item' + (low.length > 1 ? 's' : '') + ' at 2 or fewer</span></button>' : '') +
      '<button class="tile2" onclick="showAudit()"><span class="e">✅</span><b>Weekly audit</b><span id="auditLeftN">…</span></button>' +
      (nIn ? '<button class="tile2 warn" onclick="showInbox()"><span class="e">📍</span><b>To place</b><span>' + nIn + ' new purchase' + (nIn > 1 ? 's' : '') + '</span></button>' : '') +
      '<button class="tile2" onclick="lensFlow({mode:\'find\'})"><span class="e">📷</span><b>What is this?</b><span>Point the lens at anything</span></button>' +
      '<button class="tile2" onclick="showCold()"><span class="e">❄️</span><b>Cold items</b><span id="coldWaitN">4°C · −20°C · −80°C</span></button>' +
      (low.length && nIn ? '' : '<button class="tile2" onclick="window.open(APP_URL + \'labels.html\', \'_blank\')"><span class="e">🏷</span><b>QR labels</b><span>Print once, never again</span></button>') +
      '</div><div class="sect"><span>Your lab</span><span>tap an area</span></div><div class="map" id="hm">' + mapSvg() + '</div>' +
      '<div class="sect"><span>Recently changed</span></div><div id="recent"></div></div>';
    bindMap($('hm'));
    var recent = D.items.filter(function (i) { return i.locId; }).slice().sort(function (a, b) { return String(b.updated).localeCompare(String(a.updated)); }).slice(0, 4);
    $('recent').innerHTML = recent.map(function (i) { return findCard(i); }).join('') || '<p class="muted">Nothing yet.</p>';
    var tm = null;
    $('q').oninput = function () { clearTimeout(tm); tm = setTimeout(function () { quickResults($('q').value); }, 250); };
    $('askForm').onsubmit = function (e) { e.preventDefault(); var v = $('q').value.trim(), l = byCode(v.replace(/^.*\//, '')); if (l) return showLoc(l.id); askAI(v); $('q').blur(); };
    on('#chips button[data-q]', function (b) { b.onclick = function () { $('q').value = b.dataset.q; askAI(b.dataset.q); }; });
    injectInstall();
    var setAud = function () { if ($('auditLeftN') && AUD) { var left = D.locations.filter(function (l) { return !checkedThisWeek(l.id); }).length; $('auditLeftN').textContent = (D.locations.length - left) + ' of ' + D.locations.length + ' checked'; } };
    if (!AUD) loadAudit().then(setAud).catch(function () {}); else setAud();
    call('api_coldLog').then(function (rows) { var n = rows.filter(function (r) { return !/✅/.test(r.status); }).length; if ($('coldWaitN') && n) $('coldWaitN').textContent = n + ' waiting for a box'; }).catch(function () {});
  };
  window.showLow = function () {
    CUR = null; screen('home', 'Running low', true, showLow);
    var low = D.items.filter(function (i) { return i.locId && i.qty !== '' && Number(i.qty) <= 2; }).sort(function (a, b) { return Number(a.qty) - Number(b.qty); });
    $('main').innerHTML = '<p class="muted">Items with 2 or fewer left. Tap one to open its drawer.</p>' + low.map(function (i) { return findCard(i); }).join('');
  };

  /* ---------- places: map + illustrated areas ---------- */
  window.showPlacesList = showPlaces;
  showPlaces = function () {
    CUR = null; screen('places', 'Drawers & shelves', false, showPlaces);
    var known = AREAS.map(function (z) { return z.a; });
    var other = []; D.locations.forEach(function (l) { if (known.indexOf(l.area) < 0 && other.indexOf(l.area) < 0) other.push(l.area); });
    $('main').innerHTML = '<button class="bigscan" onclick="scanLabel(showLoc)" style="margin-top:0"><span class="e">⌗</span><div><b>Scan a drawer or shelf label</b><span>Or tap an area on the map</span></div></button>' +
      '<div class="map" id="pm" style="margin-top:10px">' + mapSvg() + '</div>' +
      (other.length ? '<div class="sect"><span>Other areas</span></div>' + other.map(function (a) { return '<div class="card loc" onclick="areaView(\'' + esc(a).replace(/'/g, "\\'") + '\')"><div class="thumb">🗂</div><div class="t"><b>' + esc(a || 'No area') + '</b></div><span class="pill">›</span></div>'; }).join('') : '') +
      '<div class="row" style="margin-top:14px"><button class="sec" onclick="showPlacesList()">☰ List view</button><button class="sec" onclick="newLocation()">＋ New spot</button></div>' +
      '<div class="row" style="margin-top:8px"><a class="btn sec" href="' + esc(APP_URL) + 'labels.html" target="_blank">🖨 Print QR labels</a></div>';
    bindMap($('pm'));
  };
  var UNITS = [[[1, 2, 3], [4, 5, 6], [7, 8, 9]], [[12, 11, 10], [15, 14, 13], [18, 17, 16]], [[19, 20, 21], [22, 23, 24], [25, 26, 27]], [[30, 29, 28], [33, 32, 31], [36, 35, 34]]];
  function bxs(id, n) { var ps = itemsIn(id); return ps.length ? ps.slice(0, n).map(function (p) { return '<span class="bx" title="' + esc(p.item) + '">' + icon(p.item) + '</span>'; }).join('') : '<span class="em">empty</span>'; }
  window.areaView = function (a, litId) {
    var z = zone(a), ls = D.locations.filter(function (l) { return l.area === a; });
    CUR = null; screen('places', areaShort(a) || 'Area', true, function () { areaView(a, litId); });
    var lit = function (id) { return id === litId ? ' lit' : ''; };
    var wb = function (l) { return '<button class="wb' + lit(l.id) + '" data-id="' + esc(l.id) + '"><span class="no">' + esc(num(l)) + '</span>' + bxs(l.id, 8) + '</button>'; };
    var h = '<div class="map" style="padding:6px;margin-bottom:12px" id="am">' + mapSvg(a) + '</div>';
    if (z.k === 'cab') {
      h += '<div class="sect" style="margin-top:0"><span>Under the bench · tap a drawer</span><span>' + ls.length + '</span></div><div class="bench" style="--tag:' + z.tag + '"><div class="top"></div><div class="rw">' + ls.map(function (l) {
        var n = itemsIn(l.id).length;
        return '<button class="dr' + lit(l.id) + '" data-id="' + esc(l.id) + '"><i class="tg"></i><span class="fl">' + [0, 1, 2].map(function (k) { return '<i class="' + (n > k ? 'on' : '') + '"></i>'; }).join('') + '</span><b>' + esc(num(l)) + '</b><span class="nm">' + esc(labelOf(l) || (itemsIn(l.id)[0] || {}).item || 'Empty') + '</span></button>';
      }).join('') + '</div></div>';
    } else if (z.k === 'units') {
      var used = {};
      h += UNITS.map(function (u, i) {
        var nums = [].concat.apply([], u);
        return '<div class="unit"><h5>Shelf unit ' + (i + 1) + ' <small>· ' + Math.min.apply(null, nums) + '–' + Math.max.apply(null, nums) + '</small></h5><div class="ugrid">' + nums.map(function (k) {
          var l = ls.find(function (x) { return x.id === 'S-' + k; }); if (!l) return '<div class="uc"></div>'; used[l.id] = 1;
          return '<button class="uc' + lit(l.id) + '" data-id="' + esc(l.id) + '"><span class="no">' + k + '</span>' + bxs(l.id, 6) + '</button>';
        }).join('') + '</div></div>';
      }).join('');
      var rest = ls.filter(function (l) { return !used[l.id]; });
      if (rest.length) h += '<div class="sect"><span>More shelves</span></div><div class="wall">' + rest.map(wb).join('') + '</div>';
    } else if (z.k === 'bsc') {
      var cab = ls.filter(function (l) { return /^S-(49|50|51)$/.test(l.id); }), oth = ls.filter(function (l) { return cab.indexOf(l) < 0; });
      h += '<div class="hood"><span class="lb">' + esc(a) + '</span><div class="sash"></div></div>' +
        (oth.length ? '<div class="sect"><span>Storage beside it</span></div><div class="wall"><span class="post" style="left:30%"></span><span class="post" style="left:70%"></span>' + oth.map(wb).join('') + '</div>' : '') +
        (cab.length ? '<div class="sect"><span>Cabinet under the counter</span></div><div class="ctr"><div class="top"></div><div class="cg">' + cab.map(function (l, i) { return '<button class="cub' + (i === 0 ? ' drw' : '') + lit(l.id) + '" data-id="' + esc(l.id) + '"><span class="no">' + esc(num(l)) + '</span>' + bxs(l.id, 6) + '</button>'; }).join('') + '</div></div>' : '');
    } else {
      h += '<div class="wall"><span class="post" style="left:30%"></span><span class="post" style="left:70%"></span>' + ls.map(wb).join('') + '</div>';
    }
    $('main').innerHTML = h;
    bindMap($('am'));
    on('#main [data-id]', function (b) { b.onclick = function () { showLoc(b.getAttribute('data-id')); }; });
    var el = document.querySelector('#main .lit[data-id]'); if (el) el.scrollIntoView({ block: 'center', behavior: 'smooth' });
  };

  /* ---------- a drawer or shelf ---------- */
  showLoc = function (id, litItem) {
    var l = loc(id); if (!l) { toast('Unknown label'); return goHome(); }
    CUR = id; screen('places', shortN(l), true, function () { showLoc(id); });
    var its = itemsIn(id), isDrawer = l.type === 'Drawer';
    var tiles = its.map(function (i, k) {
      var g = gaugeOf(i.item), q = i.qty === '' ? '' : i.qty;
      return '<button class="it' + (i.id === litItem ? ' lit' : '') + '" style="animation-delay:' + (k * 50) + 'ms" data-i="' + esc(i.id) + '">' + (i.photos[0] ? '<img src="' + esc(small(i.photos[0])) + '" loading="lazy">' : '<span class="e">' + icon(i.item) + '</span>') +
        '<span class="nm2">' + (g && GAUGE_HEX[g] ? '<span class="needle" style="background:' + GAUGE_HEX[g] + '"></span>' : '') + esc(i.item) + '</span><span class="q' + (q === '' ? ' none' : '') + '">' + (q === '' ? '#?' : esc(q)) + '</span></button>';
    }).join('') || '<p style="grid-column:1/-1;text-align:center;color:#94a3b8;margin:50px 0">Empty. Tap ＋ Add here.</p>';
    $('main').innerHTML = '<div class="locbar">' + (l.code ? '<button class="code" onclick="labelSheet(\'' + esc(id) + '\')">' + esc(l.code) + ' <small>🏷 label</small></button>' : '') +
      '<span class="muted">' + esc(areaShort(l.area)) + (labelOf(l) ? ' · ' + esc(labelOf(l)) : '') + ' · ' + its.length + ' item' + (its.length === 1 ? '' : 's') + '</span></div>' +
      (isDrawer ? '<div class="open"><div class="tray"><div class="inner">' + tiles + '</div></div><div class="front"><span>' + esc(num(l)) + '</span></div></div>'
        : '<div class="sview"><div class="inner">' + tiles + '</div><div class="board"><span>' + esc(num(l)) + '</span></div></div>') +
      '<div class="row" style="margin-top:16px"><button onclick="lensFlow({mode:\'add\',locId:\'' + esc(id) + '\'})">📷 Add here</button><button class="sec" onclick="drawerCheck(\'' + esc(id) + '\')">🔎 Check this ' + (isDrawer ? 'drawer' : 'shelf') + '</button></div>' +
      '<div class="row" style="margin-top:8px"><button class="sec sm" onclick="addFlow({locId:\'' + esc(id) + '\'})">✎ Type an item in</button><button class="sec sm" onclick="areaView(\'' + esc(l.area).replace(/'/g, "\\'") + '\',\'' + esc(id) + '\')">🗺 Show on map</button></div>' +
      '<div class="sect"><span>Photos of the inside</span><span>' + l.photos.length + ' of 3</span></div>' +
      '<div class="gallery">' + l.photos.map(function (p, k) { return '<div class="ph"><img src="' + esc(p) + '" onclick="view(this.src)"><button class="x" onclick="delLocPhoto(\'' + esc(id) + '\',\'' + esc(l.photoIds[k]) + '\')" aria-label="Delete photo">✕</button></div>'; }).join('') +
      (l.photos.length < 3 ? '<button class="addph" onclick="takeLocPhoto(\'' + esc(id) + '\')"><span style="font-size:30px">📸</span>Add a photo</button>' : '') + '</div>' +
      '<p class="muted small">Tap an item for its card: count, use one, move, photos.</p>';
    on('#main .it[data-i]', function (b) { b.onclick = function () { itemPop(b.getAttribute('data-i')); }; });
    var li = document.querySelector('#main .it.lit'); if (li) li.scrollIntoView({ block: 'center', behavior: 'smooth' });
  };

  /* ---------- the item pop-up card ---------- */
  function undoToast(msg, undo) {
    var t = document.createElement('div'); t.className = 'toast'; t.textContent = msg;
    var b = document.createElement('button'); b.textContent = 'Undo'; b.onclick = function () { t.remove(); undo(); }; t.appendChild(b);
    document.querySelectorAll('.toast').forEach(function (x) { x.remove(); });
    document.body.appendChild(t); setTimeout(function () { t.remove(); }, 5000);
  }
  function saveQty(id, q, msg) {
    var i = item(id), old = i.qty;
    needName(function () {
      call('api_updateItem', { itemId: id, qty: q, who: WHO }).then(function (d) {
        setData(d); refresh();
        if (msg) undoToast(msg, function () { call('api_updateItem', { itemId: id, qty: old === '' ? '' : Number(old), who: WHO }).then(function (d2) { setData(d2); refresh(); toast('Undone'); }).catch(fail); });
      }).catch(fail);
    });
  }
  window.itemPop = function (id) {
    var i = item(id); if (!i) return;
    var l = loc(i.locId), g = gaugeOf(i.item), q = i.qty === '' ? null : Number(i.qty);
    openSheet('<div class="pophero">' + (i.photos[0] ? '<img src="' + esc(i.photos[0]) + '" onclick="view(this.src)">' : icon(i.item)) + '</div>' +
      '<h3 style="font-size:19px;margin-bottom:4px">' + (g && GAUGE_HEX[g] ? '<span class="needle" style="background:' + GAUGE_HEX[g] + ';width:14px;height:14px"></span>' : '') + esc(i.item) + '</h3>' +
      (i.description ? '<div class="muted small">' + esc(i.description) + '</div>' : '') + '<div>' + tagChips(i.tags) + '</div>' +
      (l ? '<span class="where">📍 ' + esc(shortN(l)) + ' · ' + esc(areaShort(l.area)) + '</span>' : '') +
      '<div class="stepper"><button id="pMi" aria-label="One less">−</button><div style="text-align:center"><b id="pQ">' + (q === null ? '?' : q) + '</b><div class="muted small">' + (q === null ? 'not counted yet' : 'in stock') + '</div></div><button id="pPl" aria-label="One more">＋</button></div>' +
      '<div class="acts2"><button id="pUse">✋ Took one</button><button class="sec" id="pMove">↔ Move</button><button class="sec" id="pCount">' + (D.aiEnabled ? '📷 Recount' : '# Count') + '</button><button class="sec" id="pMore">⋯ More</button></div>' +
      (i.updated ? '<p class="muted small" style="margin:10px 0 0">Updated ' + esc(i.updated) + (i.by ? ' by ' + esc(i.by) : '') + '</p>' : ''));
    var cur = q;
    var bump = function (d) { if (cur === null) cur = 0; cur = Math.max(0, cur + d); $('pQ').textContent = cur; clearTimeout(window._pqT); window._pqT = setTimeout(function () { saveQty(id, cur); }, 900); };
    $('pMi').onclick = function () { bump(-1); }; $('pPl').onclick = function () { bump(1); };
    $('pUse').onclick = function () { if (q === null) { closeSheet(); return askQty(id); } closeSheet(); saveQty(id, Math.max(0, q - 1), 'Took one · ' + Math.max(0, q - 1) + ' left'); };
    $('pMove').onclick = function () { closeSheet(); moveItem(id); };
    $('pMore').onclick = function () { closeSheet(); itemMenu(id); };
    $('pCount').onclick = function () {
      closeSheet();
      if (!D.aiEnabled) return askQty(id);
      pickImage().then(function (f) { return toJpeg(f, 1280, 0.85); }).then(function (u) {
        busy(true, 'Counting…');
        return call('api_lens', { images: [{ data: b64(u), mime: 'image/jpeg' }] }).then(function (r) {
          busy(false);
          openSheet('<h3>The camera counted ' + (r.count_how === 'counted' ? '' : 'about ') + esc(r.count) + '</h3><p class="muted">The sheet says ' + esc(i.qty === '' ? 'nothing yet' : i.qty) + '.</p><button class="full" id="cY">Set to ' + esc(r.count) + '</button><div style="height:8px"></div><button class="sec full" onclick="closeSheet()">Keep ' + esc(i.qty === '' ? 'blank' : i.qty) + '</button>');
          $('cY').onclick = function () { closeSheet(); saveQty(id, Number(r.count), 'Count set to ' + r.count); };
        });
      }).catch(fail);
    };
  };

  /* ---------- printed label preview ---------- */
  var qrLib = null;
  function loadQR() { return qrLib || (qrLib = new Promise(function (ok, bad) { var s = document.createElement('script'); s.src = 'https://cdn.jsdelivr.net/npm/qrcodejs@1.0.0/qrcode.min.js'; s.onload = ok; s.onerror = bad; document.head.appendChild(s); })); }
  window.labelSheet = function (id) {
    var l = loc(id);
    openSheet('<h3 style="text-align:center">Printed label · 1.5 × 1.5 in</h3><div class="lab15"><div class="q" id="lq"></div><div class="n">' + esc(labelName(l)) + '</div><div class="a">' + esc(qrText(l).replace(/^https?:\/\//, '')) + '</div></div>' +
      '<div class="answer" style="font-size:14px"><div class="lbl">Why it never needs reprinting</div>The QR holds only <b>' + esc(qrText(l).replace(/^https?:\/\//, '')) + '</b>. Code <b>' + esc(l.code) + '</b> belongs to this ' + l.type.toLowerCase() + ' for good: rename it, empty it, or rebuild the app, and the label still opens it. If a label gets scratched, type <b>' + esc(l.code) + '</b> in the search box.</div>' +
      '<div class="row"><a class="btn sec" href="' + esc(APP_URL) + 'labels.html" target="_blank">🖨 Print labels</a><button onclick="closeSheet()">Done</button></div>');
    loadQR().then(function () { if ($('lq')) new QRCode($('lq'), { text: qrText(l), width: 300, height: 300, correctLevel: QRCode.CorrectLevel.M }); }).catch(function () {});
  };

  /* ---------- the lens: identify, count with dots, match the inventory ---------- */
  var LENS = null;
  /* One photo -> a sharp full view (2048 px) + a close crop of the middle at full resolution, so small label print is readable,
     and any barcode on it decoded on the phone. */
  function prepPhoto(file) {
    return loadImg(file).then(function (img) {
      var W = img.naturalWidth || img.width, H = img.naturalHeight || img.height;
      var s = Math.min(1, 2048 / Math.max(W, H)), c = document.createElement('canvas');
      c.width = Math.round(W * s); c.height = Math.round(H * s); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      var out = { full: c.toDataURL('image/jpeg', 0.9), crop: '', barcode: '' };
      if (Math.max(W, H) >= 1600) {                       // the middle 60%, where the frame guide is, at native resolution
        var cw = W * 0.6, ch = H * 0.6, cs = Math.min(1, 1800 / Math.max(cw, ch)), k = document.createElement('canvas');
        k.width = Math.round(cw * cs); k.height = Math.round(ch * cs); k.getContext('2d').drawImage(img, W * 0.2, H * 0.2, cw, ch, 0, 0, k.width, k.height);
        out.crop = k.toDataURL('image/jpeg', 0.9);
      }
      return Promise.race([loadZXing(), new Promise(function (ok) { setTimeout(ok, 2500); })]).then(function () {
        if (typeof ZXing === 'undefined') return out;
        var b = Math.min(1, 1600 / Math.max(W, H)), z = document.createElement('canvas'); z.width = Math.round(W * b); z.height = Math.round(H * b);
        var zc = z.getContext('2d'); zc.drawImage(img, 0, 0, z.width, z.height);
        var r = bcDecodeImageData(zc.getImageData(0, 0, z.width, z.height), z.width, z.height);
        if (r && r.format !== 'QR_CODE') out.barcode = r.text;
        return out;
      }).catch(function () { return out; });
    });
  }
  function runLens(o, p, extra) {
    busy(true, extra ? 'Reading the close-up…' : 'Identifying and counting…');
    var t0 = Date.now(), imgs = [{ data: b64(p.full), mime: 'image/jpeg' }];
    if (extra) imgs.push({ data: b64(extra), mime: 'image/jpeg' }); else if (p.crop) imgs.push({ data: b64(p.crop), mime: 'image/jpeg' });
    return call('api_lens', { images: imgs, barcode: p.barcode }).then(function (r) {
      busy(false); r.secs = Math.round((Date.now() - t0) / 1000);
      LENS = { r: r, photo: p.full, p: p, o: o, dots: (r.points || []).slice() }; lensResult();
    });
  }
  window.lensFlow = function (o) {
    o = o || {};
    if (!D.aiEnabled) { if (o.mode === 'add') return addFlow({ locId: o.locId }); return toast('Turn on AI first (setup step 5) to use the lens'); }
    pickImage().then(prepPhoto).then(function (p) { return runLens(o, p); }).catch(fail);
  };
  window.lensCloseUp = function () {
    var keep = LENS;
    pickImage().then(function (f) { return toJpeg(f, 2048, 0.9); }).then(function (u) { return runLens(keep.o, keep.p, u); }).catch(fail);
  };
  function lensResult() {
    var r = LENS.r, o = LENS.o;
    screen(o.mode === 'add' ? 'add' : 'home', 'The lens sees', true, lensResult);
    var ms = (r.matches || []).map(function (m) { return { m: m, i: item(m.id) }; }).filter(function (x) { return x.i; });
    var g = gaugeOf(r.name + ' ' + r.gauge);
    var h = '<div class="shot" id="shot"><img src="' + LENS.photo + '"></div>' +
      '<div class="cnt"><span>Tap a dot to remove it, tap the photo to add one</span><span style="white-space:nowrap"><b id="cn">0</b> ' + esc(r.count_unit || 'units') + '</span></div>' +
      '<div class="mini"><span>' + (g && GAUGE_HEX[g] ? '<span class="needle" style="background:' + GAUGE_HEX[g] + '"></span>' : '') + esc(r.name || 'Unknown') + '</span>' + (r.company || r.brand ? '<span>' + esc(r.company || r.brand) + '</span>' : '') + (r.cat_no ? '<span>Cat ' + esc(r.cat_no) + '</span>' : '') + (r.lot_no ? '<span>Lot ' + esc(r.lot_no) + '</span>' : '') + (r.expiry ? '<span>Exp ' + esc(r.expiry) + '</span>' : '') + (LENS.p && LENS.p.barcode ? '<span>▮▮▮ barcode read</span>' : '') + '<span>⏱ ' + r.secs + ' s</span></div>' +
      (r.text ? '<details class="card" style="margin-top:8px;padding:10px 12px"><summary class="small"><b>🔤 Read on the label</b> <span class="muted">(tap to see)</span></summary><div class="small" style="margin-top:6px;white-space:pre-wrap">' + esc(String(r.text).replace(/\s*\/\s*/g, '\n')) + '</div></details>' : '') +
      (r.label_readable === 'partly' || (r.label_readable === 'no' && r.confidence !== 'high') ? '<div class="hint" style="display:flex;gap:10px;align-items:center"><span style="flex:1">' + (r.text ? 'Some of the label was hard to read.' : 'No label text could be read.') + ' A close-up of the label, flat and in focus, fixes most of it.</span><button class="sm" onclick="lensCloseUp()">📷 Close-up</button></div>' : '');
    if (ms.length) h += '<div class="sect"><span>Already in your lab · is it one of these?</span></div>' + ms.map(function (x) {
      var l = loc(x.i.locId);
      return '<div class="card match">' + thumbHtml(x.i.photos[0], icon(x.i.item)) + '<div class="t"><b>' + esc(x.i.item) + '</b><span class="where' + (l ? '' : ' none') + '">📍 ' + esc(l ? shortN(l) + ' · ' + areaShort(l.area) : 'Needs a spot') + '</span> <span class="why">' + (x.i.qty === '' ? 'not counted' : esc(x.i.qty) + ' in stock') + (x.m.why ? ' · ' + esc(x.m.why) : '') + '</span></div><button class="pk" data-m="' + esc(x.i.id) + '">This one</button></div>';
    }).join('');
    var gs = (r.guesses && r.guesses.length ? r.guesses : [{ name: r.name, confidence: 100, why: r.description || '' }]).filter(function (x) { return x.name; });
    h += '<div class="sect"><span>' + (ms.length ? 'Or is it something new?' : 'What it looks like') + ' · tap the right one</span></div>' + gs.map(function (x, k) {
      return '<div class="card guess" data-g="' + k + '"><div style="flex:1;min-width:0"><b>' + esc(x.name) + '</b><div class="why">' + esc(x.why || '') + '</div><div class="bar"><i style="width:' + Math.max(3, Math.min(100, Number(x.confidence) || 0)) + '%"></i></div></div><span class="pc">' + (Number(x.confidence) || 0) + '%</span></div>';
    }).join('') +
      '<div class="card" style="display:flex;gap:8px;align-items:center"><span style="flex:1;font-size:13px;color:#64748b">Not right? Tell the lens what it is; it learns for next time.</span><button class="sec sm" id="fix">✎ Correct it</button></div>';
    $('main').innerHTML = h;
    var shot = $('shot');
    function paint() {
      on('#shot .dot', function (d) { d.remove(); });
      LENS.dots.forEach(function (p, k) {
        var d = document.createElement('span'); d.className = 'dot'; d.style.left = (p[0] / 10) + '%'; d.style.top = (p[1] / 10) + '%'; d.style.animationDelay = Math.min(k * 60, 900) + 'ms'; d.textContent = k + 1;
        d.onclick = function (e) { e.stopPropagation(); LENS.dots.splice(k, 1); paint(); };
        shot.appendChild(d);
      });
      $('cn').textContent = LENS.dots.length || r.count || 0;
    }
    shot.onclick = function (e) { var b = shot.getBoundingClientRect(); LENS.dots.push([(e.clientX - b.left) / b.width * 1000, (e.clientY - b.top) / b.height * 1000]); paint(); };
    paint();
    on('#main [data-m]', function (b) { b.onclick = function () { confirmMatch(b.getAttribute('data-m')); }; });
    on('#main [data-g]', function (b) { b.onclick = function () { newFromLens(gs[Number(b.getAttribute('data-g'))].name); }; });
    $('fix').onclick = function () {
      openSheet('<h3>What is it really?</h3><input id="fx" value="' + esc(r.name || '') + '"><input id="fxn" placeholder="What gives it away? (optional, e.g. pink hub, blue lid)" style="margin-top:8px"><p class="muted small">Saved in the Lens hints tab, so next time a photo like this is named correctly.</p><button class="full" id="fs">Save and use this name</button>');
      $('fs').onclick = function () {
        var right = $('fx').value.trim(); if (!right) return;
        call('api_lensHint', { wrong: r.name, right: right, note: $('fxn').value, who: WHO }).catch(function () {});
        closeSheet(); toast('✓ Learned: ' + right.slice(0, 30)); newFromLens(right);
      };
    };
  }
  function lensCount() { return LENS.dots.length || Number(LENS.r.count) || 0; }
  function confirmMatch(id) {
    var i = item(id), n = lensCount(), q = i.qty === '' ? 0 : Number(i.qty), l = loc(i.locId);
    openSheet('<div class="match" style="margin-bottom:8px">' + thumbHtml(i.photos[0], icon(i.item)) + '<div class="t"><b>' + esc(i.item) + '</b>' + (l ? '<span class="where">📍 ' + esc(shortN(l)) + ' · ' + esc(areaShort(l.area)) + '</span>' : '') + '</div></div>' +
      '<p>The lens counted <b>' + n + '</b>. What are you doing?</p>' +
      '<button class="full" id="cA">＋ Restocking: add ' + n + ' (' + q + ' → ' + (q + n) + ')</button><div style="height:8px"></div>' +
      '<button class="sec full" id="cT">− Taking ' + n + ' out (' + q + ' → ' + Math.max(0, q - n) + ')</button><div style="height:8px"></div>' +
      '<button class="sec full" id="cS">= That\'s all there is: set to ' + n + '</button><div style="height:8px"></div>' +
      '<button class="sec full" id="cO">Just show me where it is</button>');
    var go = function (nq, msg) { closeSheet(); CUR = i.locId; saveQty(id, nq, msg); if (i.locId) showLoc(i.locId, id); };
    $('cA').onclick = function () { go(q + n, 'Added ' + n + ' · now ' + (q + n)); };
    $('cT').onclick = function () { go(Math.max(0, q - n), 'Took ' + n + ' out'); };
    $('cS').onclick = function () { go(n, 'Count set to ' + n); };
    $('cO').onclick = function () { closeSheet(); if (i.locId) showLoc(i.locId, id); else showInbox(); };
  }
  function newFromLens(name) {
    var r = LENS.r, o = LENS.o;
    addFlow({ locId: o.locId });
    var set = function (fid, v) { if ($(fid) && v) $(fid).value = v; };
    set('fName', name); set('fCompany', r.company || r.brand); set('fCat', r.cat_no); set('fLot', r.lot_no); set('fAmount', r.amount || r.size); set('fDesc', r.description);
    if (/^\d{4}-\d{2}-\d{2}$/.test(r.expiry || '')) set('fExp', r.expiry);
    set('fQty', String(lensCount() || ''));
    ADD.photos = [LENS.photo]; ADD.ai = r; ADD.tags = r.tags || ''; renderSlots();
    if (r.storage && r.storage !== 'Room temp' && ADD.storage === 'Room') setStorage(r.storage);
    if (!o.locId && ADD.storage === 'Room' && r.suggest && r.suggest.dry && r.suggest.dry.length) { var top = r.suggest.dry.find(function (x) { return loc(x.locId); }); if (top) { ADD.chosen = top.locId; renderDest(); } }
    $('lensInfo').innerHTML = '<div class="ok" style="margin-top:10px">✨ Filled in from the lens. Check the details and where it goes, then save.</div>';
    debSuggest();
  }
  // The old "Point the camera" buttons now open the new lens.
  lensFind = function () { lensFlow({ mode: 'find' }); };
  lensAdd = function () { lensFlow({ mode: 'add', locId: ADD && ADD.chosen }); };

  /* ---------- one photo of the whole drawer vs the sheet ---------- */
  window.drawerCheck = function (id) {
    var l = loc(id);
    if (!D.aiEnabled) return showAudit();
    pickImage().then(function (f) { return toJpeg(f, 1600, 0.85); }).then(function (u) {
      busy(true, 'Comparing with the sheet…');
      return call('api_checkDrawer', { locId: id, images: [{ data: b64(u), mime: 'image/jpeg' }] }).then(function (r) { busy(false); checkResult(id, r, u); });
    }).catch(fail);
  };
  function checkResult(id, r, photo) {
    var l = loc(id);
    screen('places', 'Check ' + shortN(l), true, function () { checkResult(id, r, photo); });
    var pick = {}, adds = {};
    var rows = itemsIn(id).map(function (i) { var x = (r.rows || []).find(function (y) { return y.id === i.id; }); return { i: i, x: x }; });
    var diffs = rows.filter(function (o) { return o.x && String(o.x.seen) !== String(o.i.qty); });
    diffs.forEach(function (o) { pick[o.i.id] = o.x.seen; });
    (r.extras || []).forEach(function (e, k) { adds[k] = true; });
    $('main').innerHTML = '<img src="' + photo + '" style="width:100%;border-radius:16px;max-height:200px;object-fit:cover">' +
      '<div class="answer"><div class="lbl">✨ Drawer check</div>' + esc(r.summary || '') + ' ' + diffs.length + ' count' + (diffs.length === 1 ? '' : 's') + ' differ' + ((r.extras || []).length ? ', ' + r.extras.length + ' not on the sheet' : '') + '. Nothing changes until you save.</div>' +
      '<div class="card">' + rows.map(function (o) {
        var same = !o.x || String(o.x.seen) === String(o.i.qty);
        return '<div class="diff"><span class="e">' + icon(o.i.item) + '</span><div class="t">' + esc(o.i.item) + '<small>Sheet ' + esc(o.i.qty === '' ? '?' : o.i.qty) + ' · camera ' + (o.x ? esc(o.x.seen) + (o.x.sure ? '' : ' (unsure)') : 'can\'t tell') + '</small></div>' +
          (same ? '<span class="okc">✓</span>' : '<label style="margin:0;display:flex;gap:6px;align-items:center;color:var(--ink)"><input type="checkbox" data-use="' + esc(o.i.id) + '" checked style="width:20px;height:20px">Use ' + esc(o.x.seen) + '</label>') + '</div>';
      }).join('') +
      (r.extras || []).map(function (e, k) { return '<div class="diff"><span class="e">' + icon(e.name) + '</span><div class="t">' + esc(e.name) + '<small>Not on the sheet · ' + esc(e.count) + ' seen</small></div><label style="margin:0;display:flex;gap:6px;align-items:center;color:var(--ink)"><input type="checkbox" data-add="' + k + '" checked style="width:20px;height:20px">Add</label></div>'; }).join('') +
      '</div><button class="full" id="chkSave" style="padding:16px">✓ Save and mark checked for this week</button>';
    $('chkSave').onclick = function () {
      var qty = {}, add = [];
      on('#main [data-use]', function (c) { if (c.checked) qty[c.getAttribute('data-use')] = pick[c.getAttribute('data-use')]; });
      on('#main [data-add]', function (c) { if (c.checked) add.push(r.extras[Number(c.getAttribute('data-add'))]); });
      needName(function () {
        busy(true, 'Saving…');
        call('api_applyCheck', { locId: id, who: WHO, qty: qty, add: add }).then(function (res) { setData(res.data); if (typeof AUD !== 'undefined') AUD = res.status; busy(false); toast('✓ ' + shortN(l) + ' checked'); showLoc(id); }).catch(fail);
      });
    };
  }

  /* ---------- the ＋ button: lens first ---------- */
  window.addStart = function () {
    if (!D.aiEnabled) return addFlow({});
    CUR = null; screen('add', 'Add something', false, addStart);
    $('main').innerHTML = '<div class="card" style="text-align:center;padding:24px 16px"><div style="font-size:52px">📷</div><h2 style="margin:6px 0">Point the camera at it</h2><p class="muted" style="margin:0 0 14px">The lens names it (even without a label), counts how many, and checks whether the lab already has it.</p><button class="bigbtn" onclick="lensFlow({mode:\'add\'})">Open the lens</button></div>' +
      '<div class="row"><button class="sec" onclick="addFlow({});addScanBarcode()">▮▮▮ Scan a barcode</button><button class="sec" onclick="addFlow({})">✎ Type it in</button></div>' +
      '<div class="row" style="margin-top:8px"><button class="sec" onclick="addFlow({cold:true})">❄️ Cold item (4 / −20 / −80)</button></div>';
  };
  var addBtn = document.querySelector('nav button[data-n="add"]'); if (addBtn) addBtn.setAttribute('onclick', 'addStart()');
  var placesBtn = document.querySelector('nav button[data-n="places"]'); if (placesBtn) placesBtn.innerHTML = '<span class="i">🗺</span>Places';

  /* ---------- start: a ?c=CODE link opens that drawer ---------- */
  var startCode = (QS.get('c') || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (startCode) {
    var origSet = setData, done = false;
    setData = function (d) { origSet(d); if (!done) { done = true; setData = origSet; var l = byCode(startCode); if (l) setTimeout(function () { STACK = [{ key: 'Lab Inventory', render: goHome }]; showLoc(l.id); }, 0); else setTimeout(function () { toast('Label ' + startCode + ' is not linked to a drawer or shelf yet'); }, 300); } };
  }
})();

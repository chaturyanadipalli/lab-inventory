/* Camera: the in-app photo taker, the drawer-label QR scanner, product barcodes, and photo preparation for the lens. */
import { $, esc, loadScript } from './util.js';
import { toast, redraw } from './ui.js';
import { loc, byCode } from './store.js';

const JSQR = 'https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.js';
const ZXING = 'https://cdn.jsdelivr.net/npm/@zxing/library@0.21.3/umd/index.min.js';
let SCAN = null;

export function stopScan() {
  if (!SCAN) return;
  SCAN.on = false;
  if (SCAN.stream) SCAN.stream.getTracks().forEach(t => t.stop());
  if (SCAN.el) SCAN.el.remove();
  SCAN = null;
  setTimeout(redraw, 0);           // the screen behind catches up with what changed while scanning
}
function overlay(inner) {
  stopScan();
  const el = document.createElement('div'); el.className = 'scanner'; el.innerHTML = inner;
  document.body.appendChild(el);
  SCAN = { on: true, el, last: 0 };
  return SCAN;
}
function openCam(me, video, size, deviceId) {
  return navigator.mediaDevices.getUserMedia({ video: Object.assign(deviceId ? { deviceId: { exact: deviceId } } : { facingMode: { ideal: 'environment' } }, { width: { ideal: size[0] }, height: { ideal: size[1] } }), audio: false })
    .then(stream => {
      if (!me.on) { stream.getTracks().forEach(t => t.stop()); throw new Error('closed'); }
      me.stream = stream; video.srcObject = stream;
      try {
        const tr = stream.getVideoTracks()[0], cap = tr.getCapabilities ? tr.getCapabilities() : {};
        if (cap.focusMode && cap.focusMode.indexOf('continuous') >= 0) tr.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }).catch(() => {});
      } catch (e) { /* not supported */ }
      const p = video.play(); if (p && p.catch) p.catch(() => {});
      return stream;
    });
}
const hasCam = () => !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
const vibrate = () => { try { navigator.vibrate && navigator.vibrate(60); } catch (e) { /* no */ } };

/* ---------- files ---------- */
export function loadImg(file) {
  return new Promise((ok, bad) => { const img = new Image(); img.onload = () => ok(img); img.onerror = bad; img.src = typeof file === 'string' ? file : URL.createObjectURL(file); });
}
export async function toJpeg(file, max, q) {
  const img = await loadImg(file);
  const s = Math.min(1, max / Math.max(img.width, img.height));
  const c = document.createElement('canvas'); c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', q || 0.85);
}
export const b64 = dataUrl => dataUrl.split(',')[1];
export const img64 = dataUrl => ({ data: b64(dataUrl), mime: 'image/jpeg' });
function pickFile(capture) {
  return new Promise(ok => {
    const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/*';
    if (capture) inp.capture = 'environment';
    inp.onchange = () => { if (inp.files && inp.files[0]) ok(inp.files[0]); };
    inp.click();
  });
}

/** In-app camera with a shutter button; full-resolution photo where the phone allows. Resolves with a File. */
export function takePhoto(hint) {
  if (!hasCam()) return pickFile(true);
  return new Promise((ok, bad) => {
    const me = overlay('<video playsinline muted autoplay></video>' +
      '<div class="scantop"><button class="iconbtn" data-x aria-label="Close">✕</button><span>' + esc(hint || 'Fill the frame. For labels, get close and hold still.') + '</span></div>' +
      '<div class="scanbot"><button class="shutter" data-shot aria-label="Take photo"></button><button class="sec" data-gal>🖼 Choose from gallery instead</button></div>');
    const el = me.el, v = el.querySelector('video'), shot = el.querySelector('[data-shot]');
    el.querySelector('[data-x]').onclick = () => { stopScan(); bad(new Error('closed')); };
    el.querySelector('[data-gal]').onclick = () => { stopScan(); pickFile(false).then(ok); };
    shot.onclick = () => {
      if (!v.videoWidth) return;
      const fromVideo = () => {
        const c = document.createElement('canvas'); c.width = v.videoWidth; c.height = v.videoHeight;
        c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
        c.toBlob(blob => { stopScan(); ok(new File([blob], 'photo.jpg', { type: 'image/jpeg' })); }, 'image/jpeg', 0.92);
      };
      const track = me.stream && me.stream.getVideoTracks()[0];
      if (window.ImageCapture && track) {
        shot.disabled = true;
        try { new ImageCapture(track).takePhoto().then(blob => { stopScan(); ok(new File([blob], 'photo.jpg', { type: blob.type || 'image/jpeg' })); }).catch(() => { shot.disabled = false; fromVideo(); }); }
        catch (e) { fromVideo(); }
      } else fromVideo();
    };
    openCam(me, v, [3840, 2160]).catch(e => { if (e.message === 'closed') return; stopScan(); toast('Camera blocked. Allow camera access for this site, or pick a photo.'); pickFile(false).then(ok, bad); });
  });
}

/* ---------- drawer & shelf labels (QR) ---------- */
/** Any label text -> a drawer/shelf id: lab.m8.ink/K7Q, ?c=K7Q, ?loc=D-A1-A, /exec/K7Q, or a typed code. */
export function labelId(txt) {
  txt = String(txt || '').trim();
  let m = txt.match(/[?&]loc=([^&#]+)/); if (m) return decodeURIComponent(m[1]);
  m = txt.match(/[?&]c=([A-Za-z0-9]{2,6})/) || txt.match(/m8\.ink\/([A-Za-z0-9]{2,6})\b/i) || txt.match(/\/exec\/([A-Za-z0-9]{2,6})\b/) || txt.match(/^([A-Za-z0-9]{3})$/);
  if (m) { const l = byCode(m[1]); if (l) return l.id; }
  return txt;
}
let JSQR_P = null;
const jsqrReady = () => JSQR_P || (JSQR_P = loadScript(JSQR).catch(e => { JSQR_P = null; throw e; }));
/* the looks a reader takes at one picture: [part of the middle (0 = all), longest side in px, inversion] */
const LOOKS = [[0, 960, 'dontInvert'], [0.62, 900, 'dontInvert'], [0, 1280, 'dontInvert'], [0.85, 1280, 'attemptBoth'], [0.4, 760, 'dontInvert'], [0, 640, 'dontInvert']];
const PHOTO_LOOKS = [[0, 1600, 'attemptBoth'], [0, 1000, 'attemptBoth'], [0.6, 1400, 'attemptBoth'], [0, 640, 'attemptBoth'], [0.35, 1000, 'attemptBoth']];
/* ZXing (C++ compiled to WebAssembly), kept with the app: fast and strong on phones without a built-in reader (iPhone).
   It runs in a background worker, so the camera picture and the buttons never freeze while it reads. */
const ZX_WORKER = new URL('app/vendor/qr-worker.js', document.baseURI).href;
let ZW = null, ZW_N = 0, ZX_P = null;
const ZW_WAIT = new Map();
function zworker() {
  if (ZW) return ZW;
  ZW = new Worker(ZX_WORKER);
  ZW.onmessage = e => { const p = ZW_WAIT.get(e.data.id); if (!p) return; ZW_WAIT.delete(e.data.id); clearTimeout(p.t); if (e.data.error) p.bad(new Error(e.data.error)); else p.ok(e.data); };
  ZW.onerror = () => { ZW_WAIT.forEach(p => { clearTimeout(p.t); p.bad(new Error('reader stopped')); }); ZW_WAIT.clear(); ZW = null; ZX_P = null; };
  return ZW;
}
/** Sends pixels to the worker (moved, not copied). Resolves {text, format}. */
const zdecode = (img, opts, ms) => new Promise((ok, bad) => {
  const id = ++ZW_N, w = zworker();
  const t = setTimeout(() => { if (ZW_WAIT.delete(id)) bad(new Error('slow')); }, ms || 6000);
  ZW_WAIT.set(id, { ok, bad, t });
  w.postMessage({ id, img, opts }, img ? [img.data.buffer] : []);
});
const zxingReady = () => ZX_P || (ZX_P = (window.Worker ? zdecode(null, {}, 20000) : Promise.reject(new Error('no workers'))).then(() => true).catch(e => { ZX_P = null; throw e; }));
/** Gets the QR reader ready in the background (in its worker), so the first scan starts at once. */
export function warmScanner() {
  if ('BarcodeDetector' in window || !window.Worker) return;
  const go = () => zxingReady().catch(() => {});
  if (window.requestIdleCallback) requestIdleCallback(go, { timeout: 4000 }); else setTimeout(go, 1500);
}
/* live frames: quick settings; still photos: everything */
const ZX_LIVE = { formats: ['QRCode'], tryHarder: true, tryInvert: false, tryRotate: false, tryDownscale: true, maxNumberOfSymbols: 1 };
const ZX_PHOTO = { formats: ['QRCode'], tryHarder: true, tryInvert: true, tryRotate: true, tryDownscale: true, maxNumberOfSymbols: 1 };
const ZX_ANY = { formats: ['QRCode', 'DataMatrix', 'Code128', 'EAN13', 'EAN8', 'UPCA', 'UPCE', 'Code39', 'ITF'], tryHarder: true, tryInvert: false, tryRotate: true, tryDownscale: true, textMode: 'Plain', maxNumberOfSymbols: 1 };
/* the looks the fast reader takes, in turn: whole frame, then a closer middle */
const ZLOOKS = [[0, 960], [0.6, 720]];
/** A QR reader: read(src) for camera frames (one quick look per call, taking turns), read.all(src) for a still photo (every look).
    Order of preference: the phone's own reader, then ZXing (WebAssembly), then jsQR. */
async function qrReader() {
  let bd = null, zx = false, jq = false;
  if ('BarcodeDetector' in window) {
    try { const f = await BarcodeDetector.getSupportedFormats(); if (f.indexOf('qr_code') >= 0) bd = new BarcodeDetector({ formats: ['qr_code'] }); } catch (e) { bd = null; }
  }
  if (!bd) { try { zx = await zxingReady(); } catch (e) { zx = false; } }
  if (!bd && !zx) { await jsqrReady(); jq = !!window.jsQR; }
  window.__qrEngine = bd ? 'native' : zx ? 'zxing-worker' : 'jsqr';
  const c = document.createElement('canvas'), ctx = c.getContext('2d', { willReadFrequently: true });
  const pixels = (src, crop, max) => {
    const w = src.videoWidth || src.naturalWidth || src.width, h = src.videoHeight || src.naturalHeight || src.height;
    if (!w || !h) return null;
    const side = crop ? Math.min(w, h) * crop : 0, rw = side || w, rh = side || h;
    const k = Math.min(1, max / Math.max(rw, rh)); c.width = Math.round(rw * k); c.height = Math.round(rh * k);
    ctx.drawImage(src, (w - rw) / 2, (h - rh) / 2, rw, rh, 0, 0, c.width, c.height);
    return ctx.getImageData(0, 0, c.width, c.height);
  };
  const zlook = async (src, L, opts) => { const d = pixels(src, L[0], L[1]); if (!d) return null; return (await zdecode(d, opts || ZX_LIVE)).text; };
  const jlook = (src, L) => { const d = pixels(src, L[0], L[1]); if (!d) return null; const r = window.jsQR(d.data, d.width, d.height, { inversionAttempts: L[2] }); return r && r.data; };
  const native = async src => { try { const r = await bd.detect(src); return (r[0] && r[0].rawValue) || null; } catch (e) { return null; } };
  let n = 0;
  const read = async src => {
    n++;
    if (bd) return native(src);
    if (zx) return zlook(src, ZLOOKS[n % ZLOOKS.length]).catch(() => null);
    return jlook(src, LOOKS[n % LOOKS.length]);
  };
  read.all = async src => {
    if (bd) { const t = await native(src); if (t) return t; }
    if (zx || (zx = await zxingReady().catch(() => false))) { for (const L of [[0, 2400], [0, 1200], [0.6, 1600]]) { const t = await zlook(src, L, ZX_PHOTO).catch(() => null); if (t) return t; } }
    try { await jsqrReady(); for (const L of PHOTO_LOOKS) { const r = jlook(src, L); if (r) return r; } } catch (e) { /* no jsQR */ }
    return null;
  };
  return read;
}
const sleep = ms => new Promise(ok => setTimeout(ok, ms));
/** Opens the camera for a scanner, sturdily: waits for a camera that was just closed to be let go (iPhone),
    tries again once if it fails or shows no picture, and offers the torch where the phone has one. */
async function scanCam(me, v, torchBtn) {
  await sleep(60);
  if (!me.on) throw new Error('closed');
  try { await openCam(me, v, [1280, 720]); }
  catch (e) { if (e.message === 'closed' || /NotAllowed|Security/.test(e.name || '')) throw e; await sleep(500); if (!me.on) throw new Error('closed'); await openCam(me, v, [1280, 720]); }
  for (let k = 0; k < 40 && me.on && !v.videoWidth; k++) await sleep(100);
  if (me.on && !v.videoWidth) {                         // camera opened but shows nothing: once more
    if (me.stream) me.stream.getTracks().forEach(t => t.stop());
    await sleep(500); if (!me.on) throw new Error('closed');
    await openCam(me, v, [1280, 720]);
  }
  if (me.on && IOS) await iosLens(me, v);
  try {
    const tr = me.stream.getVideoTracks()[0], cap = tr.getCapabilities ? tr.getCapabilities() : {};
    if (torchBtn && cap.torch) { torchBtn.hidden = false; let on = false; torchBtn.onclick = () => { on = !on; tr.applyConstraints({ advanced: [{ torch: on }] }).catch(() => {}); torchBtn.classList.toggle('on', on); }; }
    // multi-lens camera (iPhone Pro): start on the main lens; a button doubles the zoom so labels can be read from further away
    if (cap.zoom && cap.zoom.max > cap.zoom.min) {
      const multi = /triple|dual/i.test(tr.label || ''), base = Math.min(cap.zoom.max, Math.max(cap.zoom.min, multi ? 2 : 1));
      if (base !== 1 || multi) await tr.applyConstraints({ advanced: [{ zoom: base }] }).catch(() => {});
      const zb = me.el && me.el.querySelector('[data-zoom]');
      if (zb && cap.zoom.max >= base * 1.8) {
        let z2 = false; zb.hidden = false;
        zb.onclick = () => { z2 = !z2; tr.applyConstraints({ advanced: [{ zoom: z2 ? Math.min(cap.zoom.max, base * 2) : base }] }).catch(() => {}); zb.classList.toggle('on', z2); zb.textContent = z2 ? '🔍 1×' : '🔍 2×'; };
      }
    }
  } catch (e) { /* no torch / zoom */ }
}
const IOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
/* iPhone Pro: the plain back camera cannot focus closer than ~20 cm. The phone's combined ("triple" / "dual wide")
   camera switches lenses by itself, macro included, so close labels stay sharp. Use it when the phone offers it. */
async function iosLens(me, v) {
  try {
    const tr = me.stream.getVideoTracks()[0];
    if (/triple|dual/i.test(tr.label || '')) return;
    const devs = await navigator.mediaDevices.enumerateDevices();
    const cams = devs.filter(d => d.kind === 'videoinput'), want = cams.find(d => /triple/i.test(d.label)) || cams.find(d => /dual wide/i.test(d.label)) || cams.find(d => /back dual/i.test(d.label));
    if (!want || !me.on) return;
    const old = me.stream;
    old.getTracks().forEach(t => t.stop());
    await sleep(120);
    try { await openCam(me, v, [1280, 720], want.deviceId); }
    catch (e) { if (e.message === 'closed') throw e; await openCam(me, v, [1280, 720]); return; }   // fall back to the plain camera
    for (let k = 0; k < 30 && me.on && !v.videoWidth; k++) await sleep(100);
    if (me.on && !v.videoWidth) { me.stream.getTracks().forEach(t => t.stop()); await openCam(me, v, [1280, 720]); }
  } catch (e) { if (e.message === 'closed') throw e; }
}
async function readPhotoFile(f) {
  const read = await qrReader(), img = await loadImg(f);
  return read.all(img).catch(() => null);
}
async function scanFromPhoto(then) {
  const f = await pickFile(true);
  const txt = await readPhotoFile(f);
  const id = labelId(txt);
  if (loc(id)) then(id); else toast(txt ? 'That QR is not a drawer or shelf label' : 'No QR code found. Hold the phone closer and try again.');
}
/** Live scanner for drawer/shelf labels. then(locId) */
export function scanLabel(then) {
  if (!hasCam()) return scanFromPhoto(then);
  const me = overlay('<video playsinline muted autoplay></video><div class="frame"></div>' +
    '<div class="scantop"><button class="iconbtn" data-x aria-label="Close">✕</button><span>Point at a drawer or shelf label</span></div>' +
    '<div class="scanbot"><div data-msg>Starting camera…</div><div class="scanacts"><button class="ghostdark" data-torch hidden>🔦 Light</button><button class="ghostdark" data-zoom hidden>🔍 2×</button><button class="ghostdark" data-ph>📷 Take a photo instead</button></div></div>');
  const el = me.el, v = el.querySelector('video'), msg = el.querySelector('[data-msg]');
  el.querySelector('[data-x]').onclick = stopScan;
  el.querySelector('[data-ph]').onclick = () => { stopScan(); scanFromPhoto(then); };
  Promise.all([qrReader(), scanCam(me, v, el.querySelector('[data-torch]'))]).then(([read]) => {
    msg.textContent = 'Hold steady, it scans by itself';
    let busyRead = false;
    const tick = async () => {
      if (!me.on) return;
      requestAnimationFrame(tick);
      const t = Date.now(); if (busyRead || t - me.last < 40 || v.readyState < 2 || !v.videoWidth) return;
      me.last = t; busyRead = true;
      try {
        const txt = await read(v);
        if (txt && me.on) { const id = labelId(txt); if (loc(id)) { vibrate(); stopScan(); then(id); } else msg.textContent = 'That QR is not a drawer or shelf label'; }
      } catch (e) { /* keep trying */ } finally { busyRead = false; }
    };
    tick();
  }).catch(e => { if (e.message === 'closed') return; stopScan(); toast('Camera blocked. Allow camera access for this site, or pick a photo.'); scanFromPhoto(then); });
}

/* ---------- an item's own QR label (lab.m8.ink/?item=I…) ---------- */
/** Label text -> item id. Takes the QR text (…?item=I…, …#/item/I…) or the code printed under the name (I35FEC5B871). */
export const itemIdOf = txt => {
  txt = String(txt || '').trim();
  const m = /[?&]item=([A-Za-z0-9_\-]+)/.exec(txt) || /#\/(?:item|place)\/([A-Za-z0-9_\-]+)/.exec(txt);
  if (m) return m[1];
  return /^I[0-9A-F]{10}$/i.test(txt) ? txt.toUpperCase() : '';
};
/**
 * Live scanner for item QR labels. onItem(itemId) returns (or resolves to) { msg, ok, action? } to keep the camera open
 * for the next item, or nothing to close it. action: { label, run: () => result } shows a button under the message.
 * opts: { title, list: () => html shown under the camera, done: label of the finish button, onDone }
 * If the camera cannot read a label: 🔦 light, 📷 take a photo of it, or ⌨ type the code printed on it.
 */
export function scanItem(onItem, opts) {
  opts = opts || {};
  const me = overlay('<video playsinline muted autoplay></video><div class="frame"></div>' +
    '<div class="scantop"><button class="iconbtn" data-x aria-label="Close">✕</button><span>' + esc(opts.title || 'Scan the QR label on the item') + '</span></div>' +
    '<div class="scanbot"><div data-msg>Starting camera…</div><div data-act2></div><div class="scanlist" data-list>' + (opts.list ? opts.list() : '') + '</div>' +
    '<div class="scanacts"><button class="ghostdark" data-torch hidden>🔦 Light</button><button class="ghostdark" data-zoom hidden>🔍 2×</button><button class="ghostdark" data-ph>📷 Photo of the label</button><button class="ghostdark" data-ty>⌨ Type the code</button></div>' +
    '<form class="typecode" data-tyf hidden><input data-tyi autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="Code under the name, e.g. I35FEC5B871" aria-label="Item code from the label"><button type="submit">OK</button></form>' +
    (opts.done ? '<button class="sec" data-x2>' + esc(opts.done) + '</button>' : '') + '</div>');
  const el = me.el, v = el.querySelector('video'), msg = el.querySelector('[data-msg]'), list = el.querySelector('[data-list]'), act2 = el.querySelector('[data-act2]');
  const close = () => { stopScan(); };
  el.querySelector('[data-x]').onclick = close;
  if (el.querySelector('[data-x2]')) el.querySelector('[data-x2]').onclick = () => { stopScan(); if (opts.onDone) opts.onDone(); };
  let lastId = '', lastT = 0, busy = false, lastRead = Date.now(), cam = null;
  const show = r => {
    if (!me.on) return;
    if (!r) { stopScan(); return; }
    msg.innerHTML = '<span class="' + (r.ok ? 'scanok' : 'scanbad') + '">' + esc(r.msg) + '</span>';
    act2.innerHTML = '';
    if (r.action) {
      const b = document.createElement('button'); b.className = 'green sm'; b.textContent = r.action.label;
      b.onclick = () => { b.disabled = true; Promise.resolve(r.action.run()).then(show); };
      act2.appendChild(b);
    }
    if (opts.list) list.innerHTML = opts.list();
  };
  /* one label read, by camera, photo or typing */
  const got = (id, how) => {
    if (busy) return;
    const t = Date.now();
    if (how === 'cam' && id === lastId && t - lastT < 2500) return;     // the same label still in view
    lastId = id; lastT = t; lastRead = t; busy = true; vibrate();
    msg.textContent = 'Reading…';
    Promise.resolve().then(() => onItem(id)).then(show, e => show({ ok: false, msg: '✗ ' + (e && e.message ? e.message : 'Something went wrong. Try again.') })).finally(() => { busy = false; });
  };
  const notItem = txt => { msg.textContent = loc(labelId(txt)) ? 'That is a drawer or shelf label. Scan the label on the item.' : 'That QR is not an item label from this app.'; };
  /* fallbacks */
  el.querySelector('[data-ty]').onclick = () => { const f = el.querySelector('[data-tyf]'); f.hidden = !f.hidden; if (!f.hidden) el.querySelector('[data-tyi]').focus(); };
  el.querySelector('[data-tyf]').onsubmit = e => {
    e.preventDefault();
    const inp = el.querySelector('[data-tyi]'), id = itemIdOf(inp.value);
    if (!id) { msg.innerHTML = '<span class="scanbad">Type the code printed under the item name on its label (it starts with I, e.g. I35FEC5B871).</span>'; return; }
    inp.value = ''; inp.blur(); el.querySelector('[data-tyf]').hidden = true; got(id, 'type');
  };
  el.querySelector('[data-ph]').onclick = async () => {
    if (me.stream) me.stream.getTracks().forEach(t => t.stop());     // let the phone's camera app have the camera
    try {
      const f = await pickFile(true); msg.textContent = 'Reading the photo…';
      const txt = await readPhotoFile(f), id = itemIdOf(txt);
      if (id) got(id, 'photo'); else if (txt) notItem(txt); else msg.innerHTML = '<span class="scanbad">No QR code found in that photo. Fill the picture with the label, keep it flat and out of glare, or type the code.</span>';
    } finally { if (me.on) cam = scanCam(me, v, el.querySelector('[data-torch]')).catch(() => {}); }
  };
  if (!hasCam()) { msg.textContent = 'No live camera here: use 📷 Photo of the label or ⌨ Type the code.'; return; }
  cam = scanCam(me, v, el.querySelector('[data-torch]'));
  Promise.all([qrReader(), cam]).then(([read]) => {
    msg.textContent = 'Point at the item\'s QR label, it scans by itself';
    lastRead = Date.now();
    let reading = false;
    const tick = async () => {
      if (!me.on) return;
      requestAnimationFrame(tick);
      const t = Date.now();
      if (!busy && t - lastRead > 7000 && !act2.firstChild) { lastRead = t; msg.innerHTML = 'Can\'t read it? Move the phone back to about 20 to 30 cm (phones can\'t focus closer), keep the label flat and out of glare. Or use 🔍, 📷 or ⌨ below.'; }
      if (reading || busy || t - me.last < 40 || v.readyState < 2 || !v.videoWidth) return;
      me.last = t; reading = true;
      try {
        const txt = await read(v);
        if (!txt || !me.on) return;
        const id = itemIdOf(txt);
        if (!id) { notItem(txt); return; }
        got(id, 'cam');
      } catch (e) { /* keep trying */ } finally { reading = false; }
    };
    tick();
  }).catch(e => {
    if (e.message === 'closed') return;
    msg.innerHTML = '<span class="scanbad">The camera did not open' + (/NotAllowed|Security/.test(e.name || '') ? ' (camera access is blocked for this site: allow it in the browser settings)' : '') + '.</span> Use 📷 Photo of the label or ⌨ Type the code.';
  });
}

/* ---------- product barcodes (1D and 2D, GS1) ---------- */
export const loadZXing = () => (window.ZXing ? Promise.resolve() : loadScript(ZXING));
let BC = null;
function bcReader() {
  if (BC || !window.ZXing) return BC;
  const Z = window.ZXing, hints = new Map(), F = Z.BarcodeFormat;
  hints.set(Z.DecodeHintType.POSSIBLE_FORMATS, [F.DATA_MATRIX, F.CODE_128, F.EAN_13, F.EAN_8, F.UPC_A, F.UPC_E, F.CODE_39, F.QR_CODE, F.ITF]);
  hints.set(Z.DecodeHintType.TRY_HARDER, true); hints.set(Z.DecodeHintType.ASSUME_GS1, true);
  BC = new Z.MultiFormatReader(); BC.setHints(hints);
  return BC;
}
export function bcDecode(imgData, w, h) {
  const r = bcReader(); if (!r) return null;
  const Z = window.ZXing, lum = new Uint8ClampedArray(w * h), d = imgData.data;
  for (let i = 0, j = 0; i < lum.length; i++, j += 4) lum[i] = (d[j] * 77 + d[j + 1] * 150 + d[j + 2] * 29) >> 8;
  try {
    const res = r.decodeWithState(new Z.BinaryBitmap(new Z.HybridBinarizer(new Z.RGBLuminanceSource(lum, w, h))));
    return res ? { text: res.getText(), format: String(Z.BarcodeFormat[res.getBarcodeFormat()] || '') } : null;
  } catch (e) { return null; }
}
const GS1_FIXED = { '00': 18, '01': 14, '02': 14, '11': 6, '12': 6, '13': 6, '15': 6, '16': 6, '17': 6, '20': 2 };
const GS1_VAR3 = ['240', '241', '242', '250', '251', '400', '401', '403', '422'];
export function parseGS1(raw) {
  let s = String(raw || '').trim(); const out = {};
  if (/^\(\d{2,4}\)/.test(s)) { const re = /\((\d{2,4})\)([^(]*)/g; let m; while ((m = re.exec(s))) out[m[1]] = m[2].trim(); return Object.keys(out).length ? out : null; }
  s = s.replace(/^\][A-Za-z]\d/, '').replace(/^\u001d/, '');
  let i = 0, n = 0;
  while (i < s.length && n++ < 12) {
    const ai = s.substr(i, 2), len = GS1_FIXED[ai];
    if (len) { out[ai] = s.substr(i + 2, len); i += 2 + len; if (s[i] === '\u001d') i++; continue; }
    const a3 = s.substr(i, 3), a4 = s.substr(i, 4); let key;
    if (ai === '10' || ai === '21' || ai === '22' || ai === '30' || ai === '37' || /^9\d$/.test(ai)) key = ai;
    else if (GS1_VAR3.indexOf(a3) >= 0) key = a3;
    else if (/^(310|320|330)\d$/.test(a4)) { out[a4] = s.substr(i + 4, 6); i += 10; if (s[i] === '\u001d') i++; continue; }
    else break;
    const start = i + key.length; let end = s.indexOf('\u001d', start); if (end < 0) end = s.length;
    out[key] = s.slice(start, end); i = end + 1;
  }
  return (out['01'] || out['10'] || out['240']) ? out : null;
}
function gs1Date(v) {
  if (!/^\d{6}$/.test(v || '')) return '';
  const y = 2000 + Number(v.slice(0, 2)), m = Number(v.slice(2, 4)); let d = Number(v.slice(4, 6));
  if (m < 1 || m > 12) return '';
  if (!d) d = new Date(y, m, 0).getDate();
  return y + '-' + String(m).padStart(2, '0') + '-' + String(d).padStart(2, '0');
}
/** Scanned text -> {key, cat, lot, exp, gtin, raw, format}. key names the product (not the lot). */
export function readBarcode(text, format) {
  const g = parseGS1(text), o = { raw: text, format: format || '' };
  if (g) { o.gtin = g['01'] || ''; o.lot = g['10'] || ''; o.exp = gs1Date(g['17']) || ''; o.cat = g['240'] || g['241'] || ''; o.key = o.gtin || o.cat || text; }
  else { const t = String(text).trim(); if (/^\d{8,14}$/.test(t)) o.gtin = t; else o.cat = t.length <= 30 ? t : ''; o.key = t; }
  return o;
}
/** Live product barcode scanner. then({key, cat, lot, exp, ...}) */
export function scanBarcode(then, title) {
  if (!hasCam()) return toast('This phone browser cannot open the camera here');
  const me = overlay('<video playsinline muted autoplay></video><div class="frame wide"></div>' +
    '<div class="scantop"><button class="iconbtn" data-x aria-label="Close">✕</button><span>' + esc(title || 'Scan the barcode on the box') + '</span></div>' +
    '<div class="scanbot"><div data-msg>Starting camera…</div><div class="small" style="opacity:.85;font-weight:400">Works with the striped barcode or the small square code. Hold it flat, about a hand away.</div></div>');
  const el = me.el, v = el.querySelector('video'), msg = el.querySelector('[data-msg]');
  const c = document.createElement('canvas'), ctx = c.getContext('2d', { willReadFrequently: true });
  el.querySelector('[data-x]').onclick = stopScan;
  Promise.all([loadZXing(), openCam(me, v, [1920, 1080])]).then(() => {
    msg.textContent = 'Looking for a barcode…';
    const tick = () => {
      if (!me.on) return;
      requestAnimationFrame(tick);
      const t = Date.now(); if (t - me.last < 180 || v.readyState < 2 || !v.videoWidth) return; me.last = t;
      const vw = v.videoWidth, vh = v.videoHeight, cw = Math.round(vw * 0.9), ch = Math.round(vh * 0.6), s = Math.min(1, 1100 / cw);
      c.width = Math.round(cw * s); c.height = Math.round(ch * s);
      ctx.drawImage(v, (vw - cw) / 2, (vh - ch) / 2, cw, ch, 0, 0, c.width, c.height);
      const r = bcDecode(ctx.getImageData(0, 0, c.width, c.height), c.width, c.height);
      if (!r || !r.text) return;
      if (/[?&]loc=|m8\.ink\//i.test(r.text)) { msg.textContent = 'That is a drawer label. Scan the product\'s barcode.'; return; }
      vibrate(); stopScan(); then(readBarcode(r.text, r.format));
    };
    tick();
  }).catch(e => { if (e.message === 'closed') return; stopScan(); toast(/load/.test(e.message) ? e.message : 'Camera blocked. Allow camera access for this site.'); });
}

/* ---------- the lens: one photo -> a sharp full view, a close crop of the middle, and any barcode on it ---------- */
export async function prepPhoto(file) {
  const img = await loadImg(file);
  const W = img.naturalWidth || img.width, H = img.naturalHeight || img.height;
  const s = Math.min(1, 2048 / Math.max(W, H)), c = document.createElement('canvas');
  c.width = Math.round(W * s); c.height = Math.round(H * s); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  const out = { full: c.toDataURL('image/jpeg', 0.9), crop: '', barcode: '' };
  if (Math.max(W, H) >= 1600) {
    const cw = W * 0.6, ch = H * 0.6, cs = Math.min(1, 1800 / Math.max(cw, ch)), k = document.createElement('canvas');
    k.width = Math.round(cw * cs); k.height = Math.round(ch * cs); k.getContext('2d').drawImage(img, W * 0.2, H * 0.2, cw, ch, 0, 0, k.width, k.height);
    out.crop = k.toDataURL('image/jpeg', 0.9);
  }
  try {
    if (window.Worker && await zxingReady().then(() => true, () => false)) {     // in the background: the screen stays smooth
      const b = Math.min(1, 1600 / Math.max(W, H)), z = document.createElement('canvas'); z.width = Math.round(W * b); z.height = Math.round(H * b);
      const zc = z.getContext('2d', { willReadFrequently: true }); zc.drawImage(img, 0, 0, z.width, z.height);
      const r = await zdecode(zc.getImageData(0, 0, z.width, z.height), Object.assign({}, ZX_ANY, { formats: ZX_ANY.formats.filter(f => f !== 'QRCode'), tryInvert: true }), 5000).catch(() => null);
      if (r && r.text) out.barcode = r.text;
      return out;
    }
    await Promise.race([loadZXing(), new Promise(ok => setTimeout(ok, 2500))]);
    if (window.ZXing) {
      const b = Math.min(1, 1600 / Math.max(W, H)), z = document.createElement('canvas'); z.width = Math.round(W * b); z.height = Math.round(H * b);
      const zc = z.getContext('2d'); zc.drawImage(img, 0, 0, z.width, z.height);
      const r = bcDecode(zc.getImageData(0, 0, z.width, z.height), z.width, z.height);
      if (r && r.format !== 'QR_CODE') out.barcode = r.text;
    }
  } catch (e) { /* the photo still goes to the lens */ }
  return out;
}

/* ---------- Scan anything: one camera for drawer labels, product barcodes, and "what is this?" photos ----------
   Drawer label QR  -> h.label(locId)          (opens at once)
   Product barcode  -> h.barcode({key, cat..}) (lot/expiry parsed)
   Shutter button   -> h.photo(File)           (goes to the AI lens)
   Phones with a built-in barcode reader (most Android) use it: fast, nothing to download. Others use ZXing. */
async function anyReader() {
  if ('BarcodeDetector' in window) {
    try {
      const want = ['qr_code', 'data_matrix', 'code_128', 'ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_39', 'itf'];
      const have = await BarcodeDetector.getSupportedFormats(), f = want.filter(x => have.indexOf(x) >= 0);
      if (f.indexOf('qr_code') >= 0 && f.length > 1) {
        const d = new BarcodeDetector({ formats: f });
        return async src => { const r = (await d.detect(src))[0]; return r ? { text: r.rawValue, format: String(r.format).toUpperCase() } : null; };
      }
    } catch (e) { /* fall back */ }
  }
  if (window.Worker && await zxingReady().then(() => true, () => false)) {
    const c = document.createElement('canvas'), ctx = c.getContext('2d', { willReadFrequently: true });
    const FMT = { QRCode: 'QR_CODE', DataMatrix: 'DATA_MATRIX', Code128: 'CODE_128', EAN13: 'EAN_13', EAN8: 'EAN_8', UPCA: 'UPC_A', UPCE: 'UPC_E', Code39: 'CODE_39', ITF: 'ITF' };
    return async v => {
      const vw = v.videoWidth, vh = v.videoHeight; if (!vw) return null;
      const s = Math.min(1, 1100 / Math.max(vw, vh)); c.width = Math.round(vw * s); c.height = Math.round(vh * s);
      ctx.drawImage(v, 0, 0, c.width, c.height);
      const r = await zdecode(ctx.getImageData(0, 0, c.width, c.height), ZX_ANY).catch(() => null);
      return r && r.text ? { text: r.text, format: FMT[r.format] || String(r.format || '').toUpperCase() } : null;
    };
  }
  const [qr] = await Promise.all([qrReader(), loadZXing().catch(() => null)]);
  const c = document.createElement('canvas'), ctx = c.getContext('2d', { willReadFrequently: true });
  let flip = false;
  return async v => {
    flip = !flip;
    if (flip) { const t = await qr(v); return t ? { text: t, format: 'QR_CODE' } : null; }   // alternate: QR, then other barcodes
    if (!window.ZXing) return null;
    const vw = v.videoWidth, vh = v.videoHeight, cw = Math.round(vw * 0.9), ch = Math.round(vh * 0.7), s = Math.min(1, 1000 / cw);
    c.width = Math.round(cw * s); c.height = Math.round(ch * s);
    ctx.drawImage(v, (vw - cw) / 2, (vh - ch) / 2, cw, ch, 0, 0, c.width, c.height);
    return bcDecode(ctx.getImageData(0, 0, c.width, c.height), c.width, c.height);
  };
}
const isLabel = t => /[?&](loc|c)=|m8\.ink\/[A-Za-z0-9]{2,6}\b|\/exec\/[A-Za-z0-9]{2,6}\b/i.test(t);

export function scanAny(h) {
  if (!hasCam()) return pickFile(true).then(f => h.photo(f)).catch(() => {});
  const me = overlay('<video playsinline muted autoplay></video><div class="frame any"></div>' +
    '<div class="scantop"><button class="iconbtn" data-x aria-label="Close">✕</button><span>Scan</span></div>' +
    '<div class="scanbot"><div class="scanmodes"><span>⌗ Drawer / shelf label</span><span>🏷 Item label</span><span>▮▮▮ Barcode</span></div>' +
    '<div data-msg>Starting camera…</div>' +
    (h.add ? '<div class="scanacts"><button class="ghostdark" data-find>🔎 What is this?</button><button class="ghostdark" data-type>✎ Type it in</button></div>' : '') +
    '<div class="shutrow"><button class="ghostdark" data-ph aria-label="Use a saved photo">🖼</button><button class="shutter" data-shut aria-label="' + (h.add ? 'Add a new item: take photo 1 of 2' : 'What is this? Take a photo for the AI') + '"></button><span class="shutlbl">' + (h.add ? 'Add a<br>new item' : 'What is<br>this?') + '</span></div></div>');
  const el = me.el, v = el.querySelector('video'), msg = el.querySelector('[data-msg]');
  el.querySelector('[data-x]').onclick = stopScan;
  el.querySelector('[data-ph]').onclick = () => { stopScan(); pickFile(false).then(f => h.photo(f)).catch(() => {}); };
  const grab = then => {
    if (!v.videoWidth) return;
    const c = document.createElement('canvas'); c.width = v.videoWidth; c.height = v.videoHeight; c.getContext('2d').drawImage(v, 0, 0);
    c.toBlob(b => { stopScan(); then(new File([b], 'photo.jpg', { type: 'image/jpeg' })); }, 'image/jpeg', 0.92);
  };
  el.querySelector('[data-shut]').onclick = () => grab(h.add || h.photo);
  if (el.querySelector('[data-find]')) el.querySelector('[data-find]').onclick = () => grab(h.photo);
  if (el.querySelector('[data-type]')) el.querySelector('[data-type]').onclick = () => { stopScan(); h.type(); };
  Promise.all([anyReader(), openCam(me, v, [1920, 1080])]).then(([read]) => {
    msg.textContent = 'Point at a label or barcode, it scans by itself';
    let reading = false;
    const tick = async () => {
      if (!me.on) return;
      requestAnimationFrame(tick);
      const t = Date.now(); if (reading || t - me.last < 140 || v.readyState < 2 || !v.videoWidth) return;
      me.last = t; reading = true;
      try {
        const r = await read(v);
        if (!r || !r.text || !me.on) return;
        const iid = /[?&]item=|#\/(item|place)\//.test(r.text) ? itemIdOf(r.text) : '';
        if (iid && h.item) { vibrate(); stopScan(); h.item(iid); return; }
        if (isLabel(r.text) || r.format === 'QR_CODE') {
          const id = labelId(r.text);
          if (loc(id)) { vibrate(); stopScan(); h.label(id); return; }
          if (isLabel(r.text)) { msg.textContent = 'This label is not linked to a drawer or shelf'; return; }
        }
        vibrate(); stopScan(); h.barcode(readBarcode(r.text, r.format));
      } catch (e) { /* keep trying */ } finally { reading = false; }
    };
    tick();
  }).catch(e => { if (e.message === 'closed') return; stopScan(); toast('Camera blocked. Allow camera access for this site, or pick a photo.'); });
}

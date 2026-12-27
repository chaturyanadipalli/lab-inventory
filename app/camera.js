/* Camera: the in-app photo taker, the drawer-label QR scanner, product barcodes, and photo preparation for the lens. */
import { $, esc, loadScript } from './util.js';
import { toast } from './ui.js';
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
}
function overlay(inner) {
  stopScan();
  const el = document.createElement('div'); el.className = 'scanner'; el.innerHTML = inner;
  document.body.appendChild(el);
  SCAN = { on: true, el, last: 0 };
  return SCAN;
}
function openCam(me, video, size) {
  return navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: size[0] }, height: { ideal: size[1] } }, audio: false })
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
async function qrReader() {
  if ('BarcodeDetector' in window) {
    try { const f = await BarcodeDetector.getSupportedFormats(); if (f.indexOf('qr_code') >= 0) { const d = new BarcodeDetector({ formats: ['qr_code'] }); return async src => { const r = await d.detect(src); return r[0] && r[0].rawValue; }; } } catch (e) { /* fall back */ }
  }
  await loadScript(JSQR);
  const c = document.createElement('canvas'), ctx = c.getContext('2d', { willReadFrequently: true });
  return async src => {
    const w = src.videoWidth || src.naturalWidth || src.width, h = src.videoHeight || src.naturalHeight || src.height;
    const s = Math.min(1, 800 / Math.max(w, h)); c.width = Math.round(w * s); c.height = Math.round(h * s);
    ctx.drawImage(src, 0, 0, c.width, c.height);
    const r = window.jsQR(ctx.getImageData(0, 0, c.width, c.height).data, c.width, c.height, { inversionAttempts: 'dontInvert' });
    return r && r.data;
  };
}
async function scanFromPhoto(then) {
  const f = await pickFile(true);
  const read = await qrReader(), img = await loadImg(f), txt = await read(img).catch(() => null);
  const id = labelId(txt);
  if (loc(id)) then(id); else toast(txt ? 'That QR is not a drawer or shelf label' : 'No QR code found. Hold the phone closer and try again.');
}
/** Live scanner for drawer/shelf labels. then(locId) */
export function scanLabel(then) {
  if (!hasCam()) return scanFromPhoto(then);
  const me = overlay('<video playsinline muted autoplay></video><div class="frame"></div>' +
    '<div class="scantop"><button class="iconbtn" data-x aria-label="Close">✕</button><span>Point at a drawer or shelf label</span></div>' +
    '<div class="scanbot"><div data-msg>Starting camera…</div><button class="sec" data-ph>🖼 Use a saved photo instead</button></div>');
  const el = me.el, v = el.querySelector('video'), msg = el.querySelector('[data-msg]');
  el.querySelector('[data-x]').onclick = stopScan;
  el.querySelector('[data-ph]').onclick = () => { stopScan(); scanFromPhoto(then); };
  Promise.all([qrReader(), openCam(me, v, [1280, 720])]).then(([read]) => {
    msg.textContent = 'Hold steady, it scans by itself';
    let busyRead = false;
    const tick = async () => {
      if (!me.on) return;
      requestAnimationFrame(tick);
      const t = Date.now(); if (busyRead || t - me.last < 120 || v.readyState < 2 || !v.videoWidth) return;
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
export const itemIdOf = txt => { const m = /[?&]item=([A-Za-z0-9_\-]+)/.exec(String(txt || '')); return m ? m[1] : ''; };
/**
 * Live scanner for item QR labels. onItem(itemId) may return { msg, ok } to keep the camera open for the next item,
 * or nothing to close it. opts: { title, list: () => html shown under the camera, done: label of the finish button }
 */
export function scanItem(onItem, opts) {
  opts = opts || {};
  const me = overlay('<video playsinline muted autoplay></video><div class="frame"></div>' +
    '<div class="scantop"><button class="iconbtn" data-x aria-label="Close">✕</button><span>' + esc(opts.title || 'Scan the QR label on the item') + '</span></div>' +
    '<div class="scanbot"><div data-msg>Starting camera…</div><div class="scanlist" data-list>' + (opts.list ? opts.list() : '') + '</div>' +
    (opts.done ? '<button class="sec" data-x2>' + esc(opts.done) + '</button>' : '') + '</div>');
  const el = me.el, v = el.querySelector('video'), msg = el.querySelector('[data-msg]'), list = el.querySelector('[data-list]');
  el.querySelector('[data-x]').onclick = stopScan;
  if (el.querySelector('[data-x2]')) el.querySelector('[data-x2]').onclick = () => { stopScan(); if (opts.onDone) opts.onDone(); };
  if (!hasCam()) { msg.textContent = 'No camera on this device.'; return; }
  let lastId = '', lastT = 0;
  Promise.all([qrReader(), openCam(me, v, [1280, 720])]).then(([read]) => {
    msg.textContent = 'Point at the item\'s QR label, it scans by itself';
    let busyRead = false;
    const tick = async () => {
      if (!me.on) return;
      requestAnimationFrame(tick);
      const t = Date.now(); if (busyRead || t - me.last < 120 || v.readyState < 2 || !v.videoWidth) return;
      me.last = t; busyRead = true;
      try {
        const txt = await read(v);
        if (!txt || !me.on) return;
        const id = itemIdOf(txt);
        if (!id) { msg.textContent = loc(labelId(txt)) ? 'That is a drawer or shelf label. Scan the label on the item.' : 'That QR is not an item label'; return; }
        if (id === lastId && t - lastT < 2500) return;          // the same label still in view
        lastId = id; lastT = t; vibrate();
        const r = onItem(id);
        if (!r) { stopScan(); return; }
        msg.innerHTML = '<span class="' + (r.ok ? 'scanok' : 'scanbad') + '">' + esc(r.msg) + '</span>';
        if (opts.list) list.innerHTML = opts.list();
      } catch (e) { /* keep trying */ } finally { busyRead = false; }
    };
    tick();
  }).catch(e => { if (e.message === 'closed') return; stopScan(); toast('Camera blocked. Allow camera access for this site.'); });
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
        const im = /[?&]item=([A-Za-z0-9_\-]+)/.exec(r.text);
        if (im && h.item) { vibrate(); stopScan(); h.item(im[1]); return; }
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

/* Screens, the back button, bottom sheets, toasts and the "who are you" name. */
import { $, $$, esc } from './util.js';

/* ---------- who is using the app ---------- */
export let WHO = localStorage.getItem('labWho') || '';
export function whoLabel() { const b = $('whoBtn'); if (b) b.textContent = WHO ? '👤 ' + WHO.split(' ')[0] : '👤 Your name'; }
export function askName(then) {
  sheet('<h3>Who is using the app?</h3><p class="muted">Your name goes in the activity log, so the lab knows who added or moved what.</p>' +
    '<input id="nm" placeholder="Your name" value="' + esc(WHO) + '" autocomplete="name"><div class="gap"></div><button class="full" id="nmOk">Save</button>');
  const go = () => {
    const v = $('nm').value.trim(); if (!v) return;
    WHO = v; localStorage.setItem('labWho', v); whoLabel(); closeSheet(); if (typeof then === 'function') then();
  };
  $('nmOk').onclick = go;
  $('nm').onkeydown = e => { if (e.key === 'Enter') go(); };
  setTimeout(() => $('nm') && $('nm').focus(), 50);
}
export const needName = fn => (WHO ? fn() : askName(fn));

/* ---------- routes: #/loc/D-A1-A etc., so the phone's back button and links just work ---------- */
const routes = [];
let current = null;
export function route(pattern, render, opts) { routes.push({ re: new RegExp('^' + pattern + '$'), render, opts: opts || {} }); }
export const go = (hash, replace) => {
  if (location.hash === hash) return show();
  if (replace) { history.replaceState(null, '', hash); show(); } else location.hash = hash;
};
const trail = [];                 // screens visited in this app session, so ‹ never leaves the app
export const back = () => (trail.length > 1 ? history.back() : go('#/', true));
export function show() {
  const h = decodeURIComponent((location.hash || '#/').slice(1)) || '/';
  if (trail.length > 1 && trail[trail.length - 2] === h) trail.pop(); else if (trail[trail.length - 1] !== h) trail.push(h);
  closeSheet();
  for (const r of routes) {
    const m = h.match(r.re);
    if (!m) continue;
    const same = current && current.h === h;
    const spot = x => x.replace(/^(\/loc\/[^/]+).*/, '$1');
    document.body.classList.toggle('still', !!current && spot(current.h) === spot(h));   // same drawer again: no opening animation
    if (!document.body.classList.contains('still')) { document.body.classList.remove('nav-in'); void document.body.offsetWidth; document.body.classList.add('nav-in'); }   // a gentle fade into a new screen
    current = { h, r, args: m.slice(1), depth: r.opts.depth || 0 };
    if (!same) window.scrollTo(0, 0);
    r.render.apply(null, m.slice(1));
    return;
  }
  go('#/', true);
}
/** Redraws the current screen with fresh data, keeping the scroll position (only screens marked live). */
let missed = false;               // data changed while a sheet was open: redraw when it closes
export function redraw() {
  const a = document.activeElement;
  missed = true;
  if (!current || !current.r.opts.live || $('sheet') || $('busy') || document.querySelector('.scanner') || (a && /INPUT|TEXTAREA|SELECT/.test(a.tagName))) return;
  missed = false;
  document.body.classList.add('still');          // fresh data, same screen: draw it without animations
  const y = window.scrollY;
  current.r.render.apply(null, current.args);
  window.scrollTo(0, y);
}
export const currentHash = () => current && current.h;

/** Sets the header and the highlighted tab. */
export function frame(tab, title, depth) {
  $('title').textContent = title;
  $('backBtn').classList.toggle('hide', !depth);
  $$('nav button').forEach(b => b.classList.toggle('on', b.dataset.n === tab || (tab === 'add' && b.dataset.n === 'scan')));
  if (current) current.depth = depth || 0;
}
export const main = html => { $('main').innerHTML = html; };

/* ---------- taps: data-go="#/..." navigates, data-act="name" runs a registered action ---------- */
const acts = {};
export const act = (name, fn) => { acts[name] = fn; };
document.addEventListener('click', e => {
  const el = e.target.closest('[data-go],[data-act]');
  if (!el || el.disabled) return;
  if (el.dataset.go) { e.preventDefault(); go(el.dataset.go); return; }
  const fn = acts[el.dataset.act];
  if (fn) { e.preventDefault(); fn(el.dataset, el, e); }
});

/* ---------- bottom sheet, viewer, busy, toasts ---------- */
export function sheet(html, opts) {
  closeSheet();
  const s = document.createElement('div'); s.className = 'sheet'; s.id = 'sheet';
  s.innerHTML = '<div role="dialog" aria-modal="true"><div class="grab"></div>' + html + '</div>';
  s.onclick = e => { if (e.target === s) closeSheet(); };
  document.body.appendChild(s);
  if (opts && opts.onClose) s._onClose = opts.onClose;
  return s;
}
export function closeSheet() { const s = $('sheet'); if (s) { s.remove(); if (s._onClose) s._onClose(); if (missed) setTimeout(redraw, 0); } }
export function viewer(src) {
  const v = document.createElement('div'); v.className = 'viewer';
  v.innerHTML = '<img src="' + esc(String(src).replace(/sz=w\d+/, 'sz=w2000')) + '" alt="">';
  v.onclick = () => v.remove();
  document.body.appendChild(v);
}
export function busy(on, msg) {
  let b = $('busy');
  if (on) { if (!b) { b = document.createElement('div'); b.id = 'busy'; b.className = 'busy'; document.body.appendChild(b); } b.innerHTML = '<div class="spin"></div><div>' + esc(msg || 'Saving…') + '</div>'; }
  else if (b) b.remove();
}
export function toast(msg, undo, ms) {
  $$('.toast').forEach(x => x.remove());
  const t = document.createElement('div'); t.className = 'toast'; t.setAttribute('role', 'status');
  t.textContent = msg;
  if (undo) { const b = document.createElement('button'); b.textContent = 'Undo'; b.onclick = () => { t.remove(); undo(); }; t.appendChild(b); }
  document.body.appendChild(t);
  if (navigator.vibrate && !/⚠️/.test(msg)) try { navigator.vibrate(12); } catch (e) { /* no buzz */ }
  setTimeout(() => t.remove(), ms || (undo ? 5000 : 2800));
}
export function fail(e) { busy(false); if (e && e.message === 'closed') return; toast('⚠️ ' + (e && e.message ? e.message : e)); }
export function skeleton(n) { return '<div class="skel">' + Array.from({ length: n || 4 }, () => '<div class="card sk"></div>').join('') + '</div>'; }

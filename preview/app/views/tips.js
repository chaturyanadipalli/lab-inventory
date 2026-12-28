/* First-time tips: a short note at the top of a screen until the person taps "Got it" (remembered on this phone). */
import { esc } from '../util.js';
import { act } from '../ui.js';

const KEY = 'labTips';
const seen = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (e) { return {}; } };
/** The tip's html, or '' once it was dismissed. */
export const tip = (id, text) => (seen()[id] ? '' : '<div class="tipbox" data-tip="' + esc(id) + '"><span class="e">💡</span><div>' + text + '</div><button class="sm" data-act="tipOk" data-id="' + esc(id) + '">Got it</button></div>');
act('tipOk', (d, el) => {
  try { const s = seen(); s[d.id] = 1; localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) { /* private mode */ }
  const box = el.closest('.tipbox'); if (box) box.remove();
});
/** Show all tips again (More › Show the beginner tips again). */
export const resetTips = () => { try { localStorage.removeItem(KEY); } catch (e) { /* no */ } };

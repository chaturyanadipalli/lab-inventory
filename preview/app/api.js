/* Talks to the Apps Script backend. Every request says v:4, so changes answer with small patches. */

const API_URL = window.LAB_API_URL;

export class NetError extends Error {}      // no signal / timed out: worth retrying later
export class ServerError extends Error {}   // the server said no: retrying won't help
export class SlowError extends Error {}     // the AI took too long: the phone's signal is fine
export class PinError extends NetError {}   // the lab PIN is needed: keep the change and ask for the PIN
export const pin = { get: () => localStorage.getItem('labPin') || '', set: v => localStorage.setItem('labPin', v), onNeed: null };

/** call('api_x', args, {op, timeout}) -> result. op makes a change safe to retry (the server applies it once). */
export async function call(fn, args, opts) {
  opts = opts || {};
  const body = { fn, args: args == null ? [] : (Array.isArray(args) ? args : [args]), v: 4 };
  if (opts.op) body.op = opts.op;
  if (pin.get()) body.pin = pin.get();
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), opts.timeout || 30000);
  let res;
  const t0 = Date.now();
  try {
    res = await fetch(API_URL, { method: 'POST', body: JSON.stringify(body), signal: ctl.signal, redirect: 'follow' });
  } catch (e) {
    const slow = ctl.signal.aborted || Date.now() - t0 > 40000;      // a long wait that breaks off is Google, not the phone's signal
    if (slow && opts.ai) throw new SlowError('Google\'s AI took too long to answer. Try again in a minute; the free AI limit may be used up for now.');
    throw new NetError(slow ? 'Google is taking too long to answer. Try again.' : 'No connection. Check your internet.');
  } finally { clearTimeout(timer); }
  if (!res.ok) throw new NetError('The server did not answer (' + res.status + '). Try again.');
  let j;
  try { j = await res.json(); } catch (e) { throw new NetError('The server sent a broken answer. Try again.'); }
  if (!j.ok && /^LAB_PIN/.test(j.error || '')) { if (pin.onNeed) pin.onNeed(); throw new PinError('Enter the lab PIN to make changes.'); }
  if (!j.ok) throw new ServerError(j.error || 'Something went wrong');
  return j.result;
}

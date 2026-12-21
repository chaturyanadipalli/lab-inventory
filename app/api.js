/* Talks to the Apps Script backend. Every request says v:4, so changes answer with small patches. */

const API_URL = window.LAB_API_URL;

export class NetError extends Error {}      // no signal / timed out: worth retrying later
export class ServerError extends Error {}   // the server said no: retrying won't help

/** call('api_x', args, {op, timeout}) -> result. op makes a change safe to retry (the server applies it once). */
export async function call(fn, args, opts) {
  opts = opts || {};
  const body = { fn, args: args == null ? [] : (Array.isArray(args) ? args : [args]), v: 4 };
  if (opts.op) body.op = opts.op;
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), opts.timeout || 30000);
  let res;
  try {
    res = await fetch(API_URL, { method: 'POST', body: JSON.stringify(body), signal: ctl.signal, redirect: 'follow' });
  } catch (e) {
    throw new NetError(ctl.signal.aborted ? 'Google is taking too long to answer. Try again.' : 'No connection. Check your internet.');
  } finally { clearTimeout(timer); }
  if (!res.ok) throw new NetError('The server did not answer (' + res.status + '). Try again.');
  let j;
  try { j = await res.json(); } catch (e) { throw new NetError('The server sent a broken answer. Try again.'); }
  if (!j.ok) throw new ServerError(j.error || 'Something went wrong');
  return j.result;
}

// Local test entrypoint only (never deployed). Fakes Freebuff sign-in with a cookie so
// the real Worker routes, D1 schema and realtime helper can be tested in Wrangler.
import { handleRequest } from '../worker/index.js';

function localUser(request) {
  const cookie = request.headers.get('cookie') || '';
  const m = cookie.match(/(?:^|;\s*)local_user=([^;]+)/);
  if (!m) return null;
  let who = '';
  try { who = decodeURIComponent(m[1]); } catch { who = ''; }
  who = who.replace(/[^A-Za-z0-9 _-]/g, '').slice(0, 18);
  if (!who || who === 'none') return null;
  return { sub: 'local-' + who.toLowerCase(), name: who, email: who.toLowerCase() + '@example.test' };
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/auth/freebuff/session') {
      return Response.json({ user: localUser(request) }, { headers: { 'Cache-Control': 'private, no-store' } });
    }
    if (url.pathname === '/auth/freebuff/signin') {
      const who = (url.searchParams.get('as') || 'alice').replace(/[^A-Za-z0-9 _-]/g, '').slice(0, 18) || 'alice';
      const returnTo = url.searchParams.get('returnTo') || '/';
      const safe = returnTo.startsWith('/') && !returnTo.startsWith('//') ? returnTo : '/';
      return new Response(null, {
        status: 302,
        headers: { Location: safe, 'Set-Cookie': `local_user=${encodeURIComponent(who)}; Path=/; SameSite=Lax`, 'Cache-Control': 'private, no-store' },
      });
    }
    if (url.pathname === '/auth/freebuff/signout' && request.method === 'POST') {
      return new Response(null, {
        status: 302,
        headers: { Location: '/', 'Set-Cookie': 'local_user=; Path=/; Max-Age=0; SameSite=Lax', 'Cache-Control': 'private, no-store' },
      });
    }
    if (url.pathname === '/rt' && request.headers.get('Upgrade')?.toLowerCase() === 'websocket') {
      const target = new URL('https://realtime/.well-known/freebuff/realtime' + url.search);
      const stub = env.REALTIME.get(env.REALTIME.idFromName('hub'));
      return stub.fetch(new Request(target, { method: 'GET', headers: request.headers }));
    }
    // Local preview can arrive through a tunnel host; treat that origin as the app origin.
    const localEnv = Object.create(env);
    const reqOrigin = request.headers.get('origin');
    localEnv.APP_ORIGIN = reqOrigin && /^https?:\/\//.test(reqOrigin) ? reqOrigin : new URL(request.url).origin;
    if (request.method === 'POST') console.log('LOCALREQ', url.pathname, 'origin=', reqOrigin, 'urlOrigin=', url.origin, 'host=', request.headers.get('host'));
    const response = await handleRequest(request, localEnv, localUser(request));
    if (url.pathname === '/api/realtime/ticket' && response.ok) {
      const ticket = await response.json();
      try {
        const ws = new URL(ticket.websocketUrl);
        const pubOrigin = request.headers.get('origin');
        const local = pubOrigin && /^https?:\/\//.test(pubOrigin) ? new URL(pubOrigin) : new URL(request.url);
        ticket.websocketUrl = (local.protocol === 'https:' ? 'wss://' : 'ws://') + local.host + '/rt' + ws.search;
      } catch { /* keep helper URL */ }
      return Response.json(ticket, { headers: { 'Cache-Control': 'private, no-store' } });
    }
    return response;
  },
};

// Cloudflare Worker in front of the static game files. Three routes:
//   GET /api/turn hands out short-lived TURN relay credentials, so players on networks that block direct
//     phone-to-phone connections (some mobile data, office Wi-Fi) can still play.
//   POST /api/room: a host's browser says its room is still there (every few seconds) or has ended.
//   GET /live: how many rooms and players there are, and the rooms anyone may join, for Friends Night.
// The game itself still runs between the players' browsers (PeerJS); this only keeps a list for the hub.
// Everything else is the static site (served straight from the assets, this code never sees those requests).
//
// Setup, once, in the Cloudflare dashboard:
//   1. Realtime > TURN Server > Create a TURN key. Copy the key ID and the secret (shown only once).
//   2. Workers & Pages > 7-guti > Settings > Variables and Secrets: add two secrets,
//      TURN_KEY_ID (the key ID) and TURN_KEY_API_TOKEN (the secret).
// Without them /api/turn answers with an empty list and the game uses direct connections only, as before.

const CORS = { 'access-control-allow-origin': '*', 'content-type': 'application/json', 'cache-control': 'no-store' };

export async function turnCredentials(env, fetchFn = fetch) {
  if (!env || !env.TURN_KEY_ID || !env.TURN_KEY_API_TOKEN) return { iceServers: [], relay: false };
  const r = await fetchFn(`https://rtc.live.cloudflare.com/v1/turn/keys/${env.TURN_KEY_ID}/credentials/generate-ice-servers`, {
    method: 'POST',
    headers: { authorization: `Bearer ${env.TURN_KEY_API_TOKEN}`, 'content-type': 'application/json' },
    body: JSON.stringify({ ttl: 6 * 3600 }), // long enough for a long evening of matches
  });
  if (!r.ok) return { iceServers: [], relay: false, error: 'turn ' + r.status };
  const j = await r.json();
  const iceServers = (j.iceServers || []).map((s) => ({
    ...s,
    // browsers refuse port 53, so leave those addresses out
    urls: (Array.isArray(s.urls) ? s.urls : [s.urls]).filter((u) => !/:53(\?|$)/.test(u)),
  })).filter((s) => s.urls.length);
  return { iceServers, relay: iceServers.some((s) => s.urls.some((u) => u.startsWith('turn'))) };
}

import { DurableObject } from 'cloudflare:workers';

// The list of rooms: one Durable Object for the whole game. A room drops off when its host stops reporting.
export class DirectoryObject extends DurableObject {
  rooms = new Map();
  async report(info) {
    const cur = this.rooms.get(info.room);
    if (cur && cur.key !== info.key) return false; // only the host that listed a room may change it
    if (info.gone) this.rooms.delete(info.room); else this.rooms.set(info.room, { ...info, seen: Date.now() });
    return true;
  }
  async list() { return summary(this.rooms); }
}
export function summary(rooms, now = Date.now()) {
  for (const [id, r] of rooms) if (now - r.seen > 25000) rooms.delete(id);
  const all = [...rooms.values()];
  return {
    rooms: all.length,
    players: all.reduce((n, r) => n + r.players, 0),
    open: all.filter((r) => r.open && r.players < r.max).map(({ room, host, players, max }) => ({ room, host, players, max })),
  };
}
// What a host may report, cleaned: a 5-letter code, a short name, small counts.
export function cleanReport(b) {
  if (!b || typeof b !== 'object') return null;
  const room = String(b.room || '').toUpperCase().replace(/[^A-Z]/g, '');
  const key = String(b.key || '').replace(/[^a-z0-9]/gi, '').slice(0, 40);
  if (room.length !== 5 || key.length < 8) return null;
  if (b.gone) return { room, key, gone: true };
  const max = Math.max(2, Math.min(14, Number(b.max) | 0));
  return { room, key, host: String(b.host || 'Host').replace(/[<>]/g, '').slice(0, 16) || 'Host',
    players: Math.max(1, Math.min(max, Number(b.players) | 0)), max, open: !!b.open };
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/live') {
      if (!env.DIRECTORY) return new Response(JSON.stringify({ rooms: 0, players: 0, open: [] }), { headers: CORS });
      return new Response(JSON.stringify(await env.DIRECTORY.getByName('all').list()), { headers: CORS });
    }
    if (url.pathname === '/api/room' && request.method === 'POST') {
      let info = null;
      try { info = cleanReport(JSON.parse(await request.text())); } catch (_) { /* not JSON */ }
      if (!info || !env.DIRECTORY) return new Response('{"ok":false}', { status: 400, headers: CORS });
      const ok = await env.DIRECTORY.getByName('all').report(info);
      return new Response(JSON.stringify({ ok }), { headers: CORS });
    }
    if (url.pathname === '/api/turn') {
      try { return new Response(JSON.stringify(await turnCredentials(env)), { headers: CORS }); }
      catch (err) { return new Response(JSON.stringify({ iceServers: [], relay: false, error: String(err && err.message || err) }), { headers: CORS }); }
    }
    return new Response('Not found', { status: 404 }); // not a file of the site
  },
};

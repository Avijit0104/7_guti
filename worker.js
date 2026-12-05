// Cloudflare Worker in front of the static game files.
// Only one route is handled here: GET /api/turn hands out short-lived TURN relay credentials, so players on
// networks that block direct phone-to-phone connections (some mobile data, office Wi-Fi) can still play.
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

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/api/turn') {
      try { return new Response(JSON.stringify(await turnCredentials(env)), { headers: CORS }); }
      catch (err) { return new Response(JSON.stringify({ iceServers: [], relay: false, error: String(err && err.message || err) }), { headers: CORS }); }
    }
    return new Response('Not found', { status: 404 }); // not a file of the site
  },
};

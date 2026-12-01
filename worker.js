// Optional Cloudflare Worker that serves the same /api/* proxy as server.js.
// Use it if you host ./public on a static host (e.g. GitHub Pages) and the browser blocks direct calls to SL.
// Deploy with Workers + static assets: put ./public as the assets directory and this file as the worker.

const SL_BASE = 'https://journeyplanner.integration.sl.se/v2/';
const ALLOWED_ENDPOINTS = new Set(['stop-finder', 'trips']);

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/')) {
      const endpoint = url.pathname.slice('/api/'.length);
      if (!ALLOWED_ENDPOINTS.has(endpoint)) return new Response('Not found', { status: 404 });
      const upstream = await fetch(SL_BASE + endpoint + url.search);
      return new Response(upstream.body, {
        status: upstream.status,
        headers: { 'content-type': 'application/json; charset=utf-8' },
      });
    }
    return env.ASSETS.fetch(request);
  },
};

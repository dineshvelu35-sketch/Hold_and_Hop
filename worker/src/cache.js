// A small key/value cache on Cloudflare's free Cache API, so the free plan never
// runs into KV's daily write limit. Each data centre keeps its own copy, which is
// fine for things that are only kept for a few minutes. Outside Cloudflare (tests)
// there is no cache, and every call simply goes to the database.
const BASE = 'https://cache.holdnhop.internal/';

export async function cacheGet(key) {
  if (typeof caches === 'undefined' || !caches.default) return null;
  const hit = await caches.default.match(BASE + encodeURIComponent(key));
  return hit ? hit.json() : null;
}

export async function cachePut(key, value, seconds) {
  if (typeof caches === 'undefined' || !caches.default) return;
  await caches.default.put(BASE + encodeURIComponent(key), new Response(JSON.stringify(value), {
    headers: { 'content-type': 'application/json', 'cache-control': 'max-age=' + seconds },
  }));
}

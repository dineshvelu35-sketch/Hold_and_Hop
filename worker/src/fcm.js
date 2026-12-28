// Firebase Cloud Messaging (HTTP v1) from a Worker, no libraries.
// Needs the secret FCM_SERVICE_ACCOUNT = the whole service account JSON.
import { cacheGet, cachePut } from './cache.js';

function b64url(buf) {
  const bytes = buf instanceof ArrayBuffer ? new Uint8Array(buf) : new TextEncoder().encode(buf);
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function accessToken(env) {
  const cached = await cacheGet('fcm:token');
  if (cached) return cached;
  const sa = JSON.parse(env.FCM_SERVICE_ACCOUNT);
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = b64url(JSON.stringify({
    iss: sa.client_email,
    scope: 'https://www.googleapis.com/auth/firebase.messaging',
    aud: 'https://oauth2.googleapis.com/token',
    iat: now, exp: now + 3600,
  }));
  const pem = sa.private_key.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '');
  const der = Uint8Array.from(atob(pem), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(header + '.' + claim));
  const jwt = header + '.' + claim + '.' + b64url(sig);
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: 'grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Ajwt-bearer&assertion=' + jwt,
  });
  const data = await res.json();
  if (!data.access_token) throw new Error('FCM auth failed');
  await cachePut('fcm:token', data.access_token, 3000);
  return data.access_token;
}

// target: { token } for one phone, or { topic } for everyone subscribed
export async function sendPush(env, target, title, body, data) {
  if (!env.FCM_SERVICE_ACCOUNT) return { skipped: 'no FCM_SERVICE_ACCOUNT' };
  const sa = JSON.parse(env.FCM_SERVICE_ACCOUNT);
  const token = await accessToken(env);
  const message = {
    ...target,
    notification: { title, body },
    data: data || {},
    android: { priority: 'high', notification: { channel_id: 'daily' } },
  };
  const res = await fetch(`https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`, {
    method: 'POST',
    headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
    body: JSON.stringify({ message }),
  });
  return { status: res.status };
}

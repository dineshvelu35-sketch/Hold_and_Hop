// Hold & Hop - talks to the Cloudflare Worker. Falls back to offline mode
// when the server can't be reached, so the game always works.

export const Store = {
  get(k, d) { try { const v = localStorage.getItem('hh.' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem('hh.' + k, JSON.stringify(v)); } catch (e) {} },
};

export const Api = {
  base: (window.HH_API_BASE || '').replace(/\/$/, ''),
  online: false,

  async _req(method, path, body, timeoutMs) {
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = setTimeout(() => ctrl && ctrl.abort(), timeoutMs || 6000);
    try {
      const headers = { 'content-type': 'application/json' };
      const me = Store.get('me', null);
      if (me && me.token) headers.authorization = 'Bearer ' + me.id + '.' + me.token;
      const res = await fetch(this.base + path, { method, headers, body: body ? JSON.stringify(body) : undefined, signal: ctrl ? ctrl.signal : undefined });
      const type = res.headers.get('content-type') || '';
      if (!type.includes('application/json')) throw new Error('not the API');
      const data = await res.json();
      if (!res.ok) throw Object.assign(new Error(data.error || 'request failed'), { status: res.status });
      return data;
    } finally { clearTimeout(timer); }
  },

  async today() {
    try {
      const d = await this._req('GET', '/api/today', null, 3500);
      this.online = true;
      return d;
    } catch (e) {
      this.online = false;
      return null;
    }
  },

  async ensurePlayer(name) {
    let me = Store.get('me', null);
    if (me && me.token) {
      if (name && name !== me.name) {
        await this._req('PATCH', '/api/players/me', { name });
        me.name = name; Store.set('me', me);
      }
      return me;
    }
    const r = await this._req('POST', '/api/players', { name });
    me = { id: r.id, token: r.token, name: r.name };
    Store.set('me', me);
    return me;
  },

  submit(day, steady, events) { return this._req('POST', '/api/runs', { day, steady, events, v: 1 }, 10000); },
  board(scope, code, day, period, country) { return this._req('GET', `/api/leaderboard?scope=${scope}&period=${period || 'day'}&day=${day}${code ? '&code=' + encodeURIComponent(code) : ''}${country ? '&country=' + country : ''}`); },
  createGroup(name) { return this._req('POST', '/api/groups', { name }); },
  joinGroup(code) { return this._req('POST', '/api/groups/' + encodeURIComponent(code) + '/join', {}); },
  myGroups() { return this._req('GET', '/api/groups'); },
  setPush(token) { return this._req('PUT', '/api/players/me/push', { token }); },
};

// 存檔：和資料庫的五個 golf_* 函式說話（db/001_golf.sql）。畫面只認得這裡回傳的動作和 state。
// state = { players, months, settings, loaded, fresh, admin, trouble, problem:'nokey|key', notice, saving:'idle|saving|slow|failed' }
(function () {
  const TOKEN = 'golf-token'; // 打對管理碼後，資料庫發給這支手機的權杖
  const mem = {
    get() { try { return localStorage.getItem(TOKEN) || mem.v || ''; } catch { return mem.v || ''; } },
    set(v) { mem.v = v; try { if (v) localStorage.setItem(TOKEN, v); else localStorage.removeItem(TOKEN); } catch { /* 不能存就只記到關掉 */ } },
  };
  const readKey = () => (/^#k=([a-z0-9]{20,64})$/.exec(location.hash) || [])[1] || '';
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const canon = (x) => JSON.stringify(x, (k, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v));
  const pathOf = (d) => d.k + '/' + d.id;

  async function call(fn, args) {
    const c = window.GOLF_CONFIG, stop = new AbortController(), timer = setTimeout(() => stop.abort(), 12000);
    try {
      const r = await fetch(c.url + '/rest/v1/rpc/' + fn, { method: 'POST', headers: { apikey: c.key, 'content-type': 'application/json' }, body: JSON.stringify(args), signal: stop.signal, cache: 'no-store' });
      if (!r.ok) throw new Error(fn + ' ' + r.status);
      return await r.json();
    } finally { clearTimeout(timer); }
  }

  window.openGolfStore = function () {
    let key = readKey(), rev = -1, admin = false, emit = () => {};
    let trouble = '', problem = key ? '' : 'nokey', notice = '', fresh = false, loaded = false;
    let sending = false, failed = false, slow = false, pulling = null;
    let docs = new Map();          // 'player/p01' -> { v, d }，資料庫確認過的
    const pending = new Map();     // 還沒確定存到的；存到之前都以這份為準

    function state() {
      const s = { players: {}, months: {}, settings: {}, loaded, fresh, admin, trouble, problem, notice };
      const put = (path, d) => {
        const [k, id] = path.split('/');
        if (k === 'player') s.players[id] = d; else if (k === 'month') s.months[id] = d; else s.settings = d;
      };
      for (const [p, x] of docs) put(p, x.d);
      for (const [p, d] of pending) put(p, d);
      s.saving = failed ? 'failed' : pending.size ? (slow ? 'slow' : 'saving') : 'idle';
      return s;
    }
    const push = () => emit(state());

    async function pull() {
      if (!key || sending) return;
      if (pulling) return pulling;
      pulling = (async () => {
        try {
          const had = admin, r = await call('golf_pull', { p_key: key, p_token: mem.get() || null, p_rev: rev });
          if (r.error) { problem = 'key'; push(); return; }
          if (sending) return;                        // 等資料時又開始存檔，這份就不用了，存完會再讀
          const changed = !!r.docs || trouble || had !== r.admin || !fresh;
          admin = r.admin; trouble = ''; problem = ''; fresh = true;
          if (r.docs) { docs = new Map(r.docs.map((x) => [pathOf(x), { v: x.v, d: x.d }])); rev = r.rev; loaded = true; }
          if (changed) push();
        } catch (e) { console.warn('pull', e); if (!trouble) { trouble = 'offline'; push(); } }
      })();
      try { await pulling; } finally { pulling = null; }
    }

    async function run() {
      if (sending || !pending.size) return;
      sending = true; failed = false; push();
      const timer = setTimeout(() => { slow = true; push(); }, 6000);
      let tries = 0, again = false;
      while (pending.size) {
        const batch = [...pending];
        const body = batch.map(([p, d]) => { const [k, id] = p.split('/'); return { k, id, v: docs.get(p)?.v || 0, d }; });
        let r;
        try { r = await call('golf_save', { p_key: key, p_token: mem.get(), p_docs: body }); tries = 0; }
        catch (e) { console.warn('save', e); if (++tries > 2) { failed = true; break; } await wait(tries * 1500); continue; }
        if (r.error === 'token') { mem.set(''); admin = false; failed = true; break; }
        if (r.error) { if (r.error === 'key') problem = 'key'; failed = true; break; }
        const settle = (p, d) => { if (pending.get(p) === d) pending.delete(p); };
        if (r.conflict) {
          // 上次其實有存到、只是沒收到回覆的，內容會一樣，當成存好了
          const other = r.conflict.filter((x) => !x.d || canon(x.d) !== canon(pending.get(pathOf(x))));
          for (const x of r.conflict) { if (x.d) docs.set(pathOf(x), { v: x.v, d: x.d }); else docs.delete(pathOf(x)); }
          if (other.length) { for (const [p] of batch) pending.delete(p); notice = '別支手機剛改過，已經換成最新的。剛才那一筆沒有存，請再看一次。'; again = true; }
          else for (const x of r.conflict) pending.delete(pathOf(x));
        } else {
          for (const [p, d] of batch) { docs.set(p, { v: (docs.get(p)?.v || 0) + 1, d }); settle(p, d); }
          if (r.rev === rev + 1) rev = r.rev; else again = true;
        }
        push();
      }
      clearTimeout(timer); slow = false; sending = false; push();
      if (again) { rev = Math.min(rev, 0); pull(); }
    }
    let queued = false;
    function save(path, d) {
      pending.set(path, JSON.parse(JSON.stringify(d)));
      push();
      if (!queued) { queued = true; Promise.resolve().then(() => { queued = false; run(); }); } // 同一個動作改到的，一批一起存
    }

    return {
      start(onChange) {
        emit = onChange;
        push();
        pull();
        document.addEventListener('visibilitychange', () => { if (!document.hidden) { if (failed) run(); else pull(); } });
        window.addEventListener('online', () => { if (failed) run(); else pull(); });
        window.addEventListener('hashchange', () => { if (readKey() !== key) location.reload(); });
        window.addEventListener('beforeunload', (e) => { if (pending.size) e.preventDefault(); });
        setInterval(() => { if (!document.hidden) pull(); }, 60000);
      },
      savePlayer: (p) => save('player/' + p.id, p),
      saveMonth: (m) => save('month/' + m.id, m),
      saveSettings: (s) => save('settings/main', s),
      retry: () => { if (failed) run(); else pull(); },
      clearNotice() { notice = ''; push(); },
      address: () => location.origin + location.pathname + '?openExternalBrowser=1#k=' + key,
      // 以下三個回傳錯誤訊息，空字串代表成功
      async login(code) {
        try {
          const r = await call('golf_login', { p_key: key, p_code: code });
          if (r.token) { mem.set(r.token); rev = -1; if (pulling) await pulling; rev = -1; await pull(); run(); return admin ? '' : '網路不穩，請再按一次確定'; }
          if (r.error === 'locked') return `打錯太多次，請等 ${Math.max(1, Math.ceil(r.wait / 60))} 分鐘再試`;
          return r.error === 'code' ? `管理碼不對，還可以試 ${r.left} 次` : '網址已經換新，請用新的網址打開';
        } catch { return '網路連不上，請再按一次確定'; }
      },
      async changeCode(code) {
        try { const r = await call('golf_set_code', { p_key: key, p_token: mem.get(), p_code: code }); return r.ok ? '' : '沒有換成，請回上一頁再試'; }
        catch { return '網路連不上，不確定有沒有換成，請再打一次'; }
      },
      async newAddress() {
        try {
          const r = await call('golf_new_key', { p_key: key, p_token: mem.get() });
          if (!r.key) return '沒有換成，請回上一頁再試';
          key = r.key; history.replaceState(history.state, '', location.pathname + location.search + '#k=' + key);
          return '';
        } catch { return '網路連不上，請把這頁重新打開看看還能不能用'; }
      },
    };
  };
})();

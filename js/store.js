// Saving. Opened in Claude, data goes to the page's own database. On GitHub Pages it goes to
// your Supabase account after you sign in, or stays in this browser if js/config.js is empty.
// No balances, names or tasks are ever written in these files.
const LISTS = ['debts', 'dates', 'activities', 'days', 'money', 'spending'];

const Store = (() => {
  const inClaude = () => window.claude?.use || /claude/.test(location.hostname);

  // One write at a time, in the order they were made.
  let last = Promise.resolve();
  const queue = job => (last = last.then(job, job));

  // ---- in this browser ----
  const KEY = 'dashboard:', watching = {};
  const read = list => { try { return JSON.parse(localStorage.getItem(KEY + list)) || {}; } catch { return {}; } };
  const rows = list => Object.entries(read(list)).map(([id, data]) => ({ ...data, id }));
  const tell = list => (watching[list] || []).forEach(fn => fn(rows(list)));
  const write = (list, all) => { localStorage.setItem(KEY + list, JSON.stringify(all)); tell(list); };
  const plain = v => v && typeof v === 'object' && !Array.isArray(v);
  const blend = (a, b) => { const out = { ...a }; for (const k in b) out[k] = plain(b[k]) && plain(a?.[k]) ? blend(a[k], b[k]) : b[k]; return out; };
  // Another tab changed something: show it here too.
  addEventListener('storage', e => { if (e.key?.startsWith(KEY)) tell(e.key.slice(KEY.length)); });

  const browser = {
    where: 'browser',
    watch(list, show) { (watching[list] ||= []).push(show); show(rows(list)); },
    all: async list => rows(list),
    get: async (list, id) => read(list)[id],
    set: async (list, id, data) => write(list, { ...read(list), [id]: data }),
    merge: async (list, id, data) => { const all = read(list); write(list, { ...all, [id]: blend(all[id] || {}, data) }); },
    remove: async (list, id) => { const all = read(list); delete all[id]; write(list, all); },
    // Runs a job in one open tab at a time
    once: job => navigator.locks ? navigator.locks.request(KEY + 'job', { ifAvailable: true }, lock => lock && job()) : job()
  };

  // ---- in Claude ----
  const claude = db => {
    const doc = (list, id) => db.doc(list + '/' + id);
    const out = snap => snap.docs.map(d => ({ ...d.data(), id: d.id }));
    return {
      where: 'claude',
      watch: (list, show, fail) => { db.collection(list).onSnapshot(s => show(out(s)), fail); },
      all: async list => out(await db.collection(list).get()),
      get: (list, id) => queue(async () => (await doc(list, id).get()).data()),
      set: (list, id, data) => queue(() => doc(list, id).set(data)),
      merge: (list, id, data) => queue(async () => {
        try { await doc(list, id).update(data); }
        catch (e) { if (e?.code !== 'invalid_argument') throw e; await doc(list, id).set(data); } // not there yet
      }),
      remove: (list, id) => queue(() => doc(list, id).delete()),
      // Runs a job on one device at a time
      once: async job => { if ((await doc('locks', 'job').acquire({ holder: 'h' + Math.random().toString(36).slice(2), ttlMs: 60000 })).acquired) await job(); }
    };
  };

  // ---- in your Supabase account ----
  const cloud = sb => {
    const have = {}, shows = {}; // what is on screen, and who to tell when it changes
    let writing = 0;
    const tell = list => shows[list]?.forEach(show => show(Object.entries(have[list]).map(([id, d]) => ({ ...d, id }))));
    const ask = async request => { const { data, error } = await request; if (error) throw error; return data; };
    const fetchAll = async list => {
      const all = {};
      for (let from = 0; ; from += 1000) { // the API hands out at most 1000 rows at a time
        const rows = await ask(sb.from('items').select('id,data').eq('list', list).order('id').range(from, from + 999));
        for (const r of rows) all[r.id] = r.data;
        if (rows.length < 1000) return all;
      }
    };
    // Shows a change at once, saves it, and goes back to what is saved if that fails.
    const change = (list, edit, request) => {
      const before = have[list];
      have[list] = edit({ ...before }); tell(list); writing++;
      return queue(async () => {
        try { await ask(request()); }
        catch (e) { have[list] = before; tell(list); setTimeout(refresh, 0, true); throw e; }
        finally { writing--; }
      });
    };
    // every: also the bank lines, which are a lot to fetch and only change when you load a file
    const refresh = every => queue(async () => {
      for (const list of Object.keys(shows)) {
        if (list === 'spending' && !every) continue;
        const all = await fetchAll(list);
        if (!writing && JSON.stringify(all) !== JSON.stringify(have[list])) { have[list] = all; tell(list); }
      }
    }).catch(() => {});
    // Picks up what you changed on another device.
    const look = every => { if (document.visibilityState === 'visible') refresh(every); };
    document.addEventListener('visibilitychange', () => look(true)); addEventListener('online', () => look(true)); setInterval(look, 60000);
    return {
      where: 'account',
      signOut: async () => { await sb.auth.signOut(); location.reload(); },
      watch: async (list, show, fail) => {
        try { have[list] ||= await fetchAll(list); (shows[list] ||= []).push(show); tell(list); } catch (e) { fail?.(e); }
      },
      all: async list => Object.entries(await fetchAll(list)).map(([id, d]) => ({ ...d, id })),
      get: (list, id) => queue(async () => (await ask(sb.from('items').select('data').eq('list', list).eq('id', id).maybeSingle()))?.data),
      set: (list, id, data) => change(list, all => ({ ...all, [id]: data }), () => sb.from('items').upsert({ list, id, data }, { onConflict: 'owner,list,id' })),
      merge: (list, id, data) => change(list, all => ({ ...all, [id]: blend(all[id] || {}, data) }), () => sb.rpc('merge_item', { p_list: list, p_id: id, p_data: data })),
      remove: (list, id) => change(list, ({ [id]: _, ...rest }) => rest, () => sb.from('items').delete().eq('list', list).eq('id', id))
    };
  };

  // Signed in already, or a place that only offers signIn() until you are.
  const account = async () => {
    await new Promise((ok, no) => document.head.append(Object.assign(document.createElement('script'), { src: 'lib/supabase.js?v=13', onload: ok, onerror: no })));
    const sb = window.supabase.createClient(ACCOUNT.url, ACCOUNT.key);
    const { data } = await sb.auth.getSession();
    if (data.session) return cloud(sb);
    return { where: 'signed out', signIn: async (email, password) => {
      const { error } = await sb.auth.signInWithPassword({ email, password });
      if (error) throw error;
      const store = cloud(sb);
      // The first time, what this browser already had moves into the account.
      const mine = LISTS.flatMap(list => rows(list).map(({ id, ...d }) => [list, id, d]));
      if (mine.length && !(await Promise.all(LISTS.map(store.all))).flat().length) for (const [list, id, d] of mine) await store.set(list, id, d);
      return store;
    } };
  };

  // The place to save, or null when it can't be reached.
  const ready = (async () => {
    if (!inClaude()) return ACCOUNT.url ? account().catch(() => null) : browser;
    try { const db = await window.claude.use('db'); return db ? claude(db) : null; } catch { return null; }
  })();
  return { ready };
})();

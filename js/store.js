// Saving. Opened in Claude, data goes to the page's own database and follows your
// account to every device. Opened anywhere else, such as GitHub Pages, it stays in
// this browser. No balances, names or tasks are ever written in these files.
const LISTS = ['debts', 'dates', 'activities', 'days', 'money'];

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
    remove: async (list, id) => { const all = read(list); delete all[id]; write(list, all); }
  };

  // ---- in Claude ----
  const account = db => {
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
      remove: (list, id) => queue(() => doc(list, id).delete())
    };
  };

  // The place to save, or null when Claude can't open it (signed out).
  const ready = (async () => {
    if (!inClaude()) return browser;
    try { const db = await window.claude.use('db'); return db ? account(db) : null; } catch { return null; }
  })();
  return { ready };
})();

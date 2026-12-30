// Small helpers every screen shares: building elements, money, dates, the pop-up form,
// the undo message, and moving data between devices.
const $ = id => document.getElementById(id);

// el('button', {class: 'x', onclick: fn}, 'text', child). Text is always set as text.
const el = (tag, props = {}, ...kids) => {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) node[k] = v;
    else node.setAttribute(k, v === true ? '' : v);
  }
  node.append(...kids.filter(k => k != null && k !== false));
  return node;
};
const fill = (node, ...kids) => node.replaceChildren(...kids.flat().filter(Boolean));
// The same for drawings, and an icon from the set at the top of index.html
const svg = (tag, props = {}, ...kids) => {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(props)) if (v != null && v !== false) node.setAttribute(k, v);
  node.append(...kids.filter(Boolean));
  return node;
};
const icon = name => svg('svg', { class: 'icon', 'aria-hidden': 'true' }, svg('use', { href: '#i-' + name }));
const plural = (n, word, many = word + 's') => n.toLocaleString('en-CA') + ' ' + (n === 1 ? word : many);

const money = n => (n < 0 ? '−$' : '$') + Math.abs(Math.round(n)).toLocaleString('en-CA');
// '' is null, '$1,234.50' is 1234.5, anything else is NaN
const amount = text => {
  const t = text.replace(/[$,\s]/g, '');
  return t === '' ? null : /^(\d+\.?\d*|\.\d+)$/.test(t) ? Math.round(t * 100) / 100 : NaN;
};

// Days are written '2026-12-29' and always mean the local day.
const iso = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const day = text => { const [y, m, d] = String(text).split('-'); return new Date(+y, m - 1, +d, 12); };
const shift = (text, n) => { const d = day(text); d.setDate(d.getDate() + n); return iso(d); };
const between = (a, b) => Math.round((day(b) - day(a)) / 864e5);
const say = (text, how) => day(text).toLocaleDateString('en-CA', how);
const now = () => iso(new Date());

// ---- the message at the bottom, with Undo ----
let toastTimer;
function toast(text, undo) {
  const box = $('toast');
  fill(box, el('span', {}, text), undo && el('button', { type: 'button', onclick: async () => {
    box.hidden = true;
    try { await undo(); } catch { toast('That did not undo. Check your connection.'); }
  } }, 'Undo'));
  box.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { box.hidden = true; }, undo ? 9000 : 5000);
}
// Stays until the next message
function busy(text) { clearTimeout(toastTimer); fill($('toast'), el('span', {}, text)); $('toast').hidden = false; }
const NOT_SAVED = 'That did not save. Check your connection and try again.';

// ---- the pop-up form ----
// openForm({title, body: [nodes], save: async read => 'problem' or nothing, extra: [buttons], keep})
let form = null;
function openForm(f) {
  form = f;
  $('form-title').textContent = f.title;
  fill($('form-body'), f.body);
  fill($('form-extra'), f.extra || []);
  $('form-save').textContent = f.action || 'Save';
  $('form-save').hidden = !f.save;
  $('form-close').textContent = f.save ? 'Cancel' : 'Close';
  problem('');
  if (!$('form').open) $('form').showModal();
}
const closeForm = () => $('form').close();
const problem = text => { $('form-problem').textContent = text || ''; };
const field = (id, label, props = {}, hint) => el('div', { class: 'field' },
  el('label', { for: id }, label),
  el(props.rows ? 'textarea' : 'input', { id, autocomplete: 'off', ...props }),
  hint && el('p', { class: 'hint' }, hint));
// A row of either/or choices
const choice = (name, label, options, picked) => el('fieldset', {}, el('legend', {}, label),
  el('div', { class: 'chips' }, ...options.map(([value, text]) => el('label', { class: 'chip' },
    el('input', { type: 'radio', name, id: name + '-' + value, value, checked: value === picked }), el('span', {}, text)))));
const picked = name => document.querySelector(`input[name="${name}"]:checked`)?.value;

$('form').addEventListener('close', () => { form = null; });
$('form-close').onclick = closeForm;
// A tap outside closes it, unless there's something to fill in
$('form').addEventListener('click', e => { if (e.target === $('form') && !form?.save && e.clientY < $('form').getBoundingClientRect().top) closeForm(); });
$('form').firstElementChild.onsubmit = async e => {
  e.preventDefault();
  if (!form?.save) return;
  $('form-save').disabled = true;
  try { const wrong = await form.save(); if (wrong) problem(wrong); else closeForm(); }
  catch { problem(NOT_SAVED); }
  $('form-save').disabled = false;
};

// Keeps what you typed if the page updates while a form is open.
const hot = window.claude?.hot;
let halfTyped = null;
hot?.snapshot?.(() => form?.keep ? { keep: form.keep, typed: [...document.querySelectorAll('#form-body [id]')]
  .filter(n => 'value' in n).map(n => [n.id, n.type === 'radio' || n.type === 'checkbox' ? n.checked : n.value]) } : {});
hot?.ready?.(d => { if (d?.keep) halfTyped = d; });
// Call once the data is on screen: reopen(keep) opens the same form again.
function putBack(reopen) {
  if (!halfTyped) return;
  const { keep, typed } = halfTyped; halfTyped = null;
  reopen(keep);
  if (form) for (const [id, v] of typed) { const n = $(id); if (n) v === true || v === false ? n.checked = v : n.value = v; }
}

// ---- moving data to another device or site ----
// just: only the loading half, for a page that is still empty
function openMove(store, just) {
  const box = field('move-text', 'Paste copied data here', { rows: 4, spellcheck: 'false' });
  // Pasting is enough: it loads right away.
  box.lastChild.onpaste = () => setTimeout(() => $('form').firstElementChild.requestSubmit());
  const copy = el('button', { type: 'button', class: 'wide', onclick: async () => {
    let text;
    try {
      const lists = {};
      for (const list of LISTS) lists[list] = Object.fromEntries((await store.all(list)).map(({ id, ...data }) => [id, data]));
      text = JSON.stringify({ dashboard: 1, ...lists });
    } catch { return problem('Your data could not be read. Check your connection and try again.'); }
    try { await navigator.clipboard.writeText(text); copy.textContent = 'Copied'; problem(''); }
    catch { $('move-text').value = text; $('move-text').select(); problem('Copying was blocked. Copy the text in the box instead.'); }
  } }, 'Copy my data');
  openForm({
    title: just ? 'Load my data' : 'Move my data',
    body: just ? [box] : [
      el('p', {}, 'Copy everything here, then open this page on the other device or site and paste it there. Keep the copy private: it holds your balances.'),
      copy, box
    ],
    action: 'Load pasted data',
    save: async () => {
      let data;
      try { data = JSON.parse($('move-text').value); } catch { /* handled below */ }
      if (data?.dashboard !== 1) return 'That is not data from this dashboard. Copy it again and paste all of it.';
      const all = LISTS.flatMap(list => Object.entries(data[list] || {}).map(([id, d]) => [list, id, d]))
        .filter(([, id, d]) => /^[\w.~:@+-]+$/.test(id) && d && typeof d === 'object');
      for (const [i, [list, id, d]] of all.entries()) { problem(`Loading ${i + 1} of ${all.length}`); await store.set(list, id, d); }
      toast(plural(all.length, 'item') + ' loaded');
    }
  });
}

// ---- signing in ----
// Shows only the sign-in form until it works, then hands back the place to save.
const signedIn = place => new Promise(done => {
  const wrong = el('p', { id: 'login-problem', role: 'alert' });
  const button = el('button', { class: 'wide main' }, 'Sign in');
  const login = el('div', { id: 'login', role: 'main' }, el('h1', {}, 'Dash'), el('form', { onsubmit: async e => {
    e.preventDefault();
    button.disabled = true; wrong.textContent = '';
    try {
      const store = await place.signIn($('login-email').value.trim(), $('login-password').value);
      login.remove(); document.body.classList.remove('locked'); done(store);
    } catch (error) {
      wrong.textContent = error?.status === 400 ? 'That email and password don\'t match.' : error?.status === 429 ? 'Too many tries. Wait a minute and try again.' : 'Could not sign in. Check your connection and try again.';
      button.disabled = false;
    }
  } }, field('login-email', 'Email', { type: 'email', autocomplete: 'username', required: true }),
  field('login-password', 'Password', { type: 'password', autocomplete: 'current-password', required: true }), wrong, button));
  document.body.classList.add('locked');
  document.body.prepend(login);
});

// ---- starting a page ----
// start(store => ...) runs once saving works. Shows why when it doesn't.
async function start(run) {
  const status = $('status');
  const slow = setTimeout(() => { status.textContent = 'Still loading. Check your connection.'; }, 10000);
  let store = await Store.ready;
  if (!store) {
    clearTimeout(slow);
    status.textContent = window.claude ? 'Sign in to Claude to see your numbers.' : 'Your account could not be reached. Check your connection and reopen the page.';
    return;
  }
  if (store.signIn) { clearTimeout(slow); store = await signedIn(store); }
  const { watch } = store;
  store.watch = (list, show, fail) => watch(list, rows => { clearTimeout(slow); show(rows); }, fail);
  run(store, () => { clearTimeout(slow); status.textContent = 'Your data could not be loaded. Reopen the page.'; });
  // Log what logs itself, now and again when a new day starts.
  let last = '';
  const catchUp = () => { if (last !== now()) { last = now(); store.once?.(() => logDue(store))?.catch(() => { last = ''; }); } };
  catchUp(); setInterval(catchUp, 60000);
}

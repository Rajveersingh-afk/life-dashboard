// Puts the screens together: moving between them, the + button, shortcuts, and loading.
const VIEWS = ['today', 'money', 'spending', 'debts'];
let view = 'today';
const loaded = () => tasks && days && entries && savedDates && savedDebts && bank;

function draw() {
  if (!loaded() || loading) return;
  books();
  const focus = document.activeElement?.id, s = scoreOn(today), soon = dueFrom(coming, today, shift(today, 3)).filter(urgent).length;
  const left = s.of - s.got + once.filter(t => !t.won && t.day && t.day <= today).length;
  badge('today', left, `${left} left today`); badge('money', soon, `${soon} due in 3 days`);
  ({ today: drawToday, money: drawMoney, spending: drawSpending, debts: drawDebts })[view]();
  if (focus && document.activeElement?.id !== focus) $(focus)?.focus({ preventScroll: true });
}
function badge(name, n, label) {
  const mark = $('badge-' + name);
  mark.hidden = !n; mark.textContent = n; mark.title = label;
}

function show() {
  const name = location.hash.slice(1);
  view = VIEWS.includes(name) ? name : 'today';
  for (const v of VIEWS) {
    $('view-' + v).hidden = v !== view;
    if (v === view) $('go-' + v).setAttribute('aria-current', 'page'); else $('go-' + v).removeAttribute('aria-current');
  }
  if (view !== 'spending') only.debt = null;
  scrollTo(0, 0);
  draw();
  if (view === 'spending') land();
}
addEventListener('hashchange', () => {
  if ($('form').open) closeForm();
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (document.startViewTransition && !calm) document.startViewTransition(show); else show();
});

// The + button: anything, from anywhere
function openAdd() {
  if (!loaded()) return;
  const late = view === 'money' ? payDay : view === 'today' && shown > today && shown, date = late || today; // the day you're looking at
  const tile = (name, text, go) => el('button', { type: 'button', class: 'add', onclick: go }, icon(name), el('span', {}, text));
  openForm({ title: 'Add', body: [el('div', { class: 'adds' },
    tile('in', 'Money in', () => editMoney(store, debts, null, 'in', date <= today ? date : today)),
    tile('out', 'Money out', () => editMoney(store, debts, null, 'out', date <= today ? date : today)),
    tile('hit', 'Pay a debt', () => editMoney(store, debts, null, 'debt', date <= today ? date : today)),
    tile('borrow', 'Borrow', () => editMoney(store, debts, null, 'borrow', date <= today ? date : today)),
    tile('calendar', 'Coming up', () => editUpcoming(store, debts, null, date >= today ? date : today)),
    tile('file', 'Bank files', () => { closeForm(); $('bank-file').click(); }),
    tile('list', 'Catch up', () => editOnce(null, date > today ? date : null)),
    tile('today', 'Daily task', () => editTask()),
    tile('card', 'New debt', () => editDebt()))] });
}

function openMore() {
  if (!loaded()) return;
  const keys = [['T M S D', 'Today, Money, Spending, Debts'], ['1 2 3', 'Mark a task'], ['C', 'Catch up'], ['A', 'Attack mode'], ['N', 'Add'], ['← →', 'Back and forward']];
  const where = { claude: 'Saved to your Claude account.', account: 'Saved to your account, on every device you sign in to.', browser: 'Saved in this browser only.' };
  openForm({ title: 'Dash', body: [
    el('p', { class: 'hint' }, where[store.where]),
    el('button', { type: 'button', class: 'wide', onclick: () => openMove(store) }, 'Move my data'),
    store.signOut && el('button', { type: 'button', class: 'wide', onclick: store.signOut }, 'Sign out'),
    el('dl', { class: 'keys' }, ...keys.flatMap(([k, what]) => [el('dt', {}, k), el('dd', {}, what)]))].filter(Boolean) });
}

// Shortcuts, off while you're typing or a form is open
const BACK = { today: 'day-back', money: 'month-back', spending: 'sp-back' }, NEXT = { today: 'day-next', money: 'month-next', spending: 'sp-next' };
addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey || !loaded() || document.querySelector('dialog[open]') || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
  const k = e.key.toLowerCase(), n = Number(k);
  if (k === 't') location.hash = 'today';
  else if (k === 'm') location.hash = 'money';
  else if (k === 's') location.hash = 'spending';
  else if (k === 'd') location.hash = 'debts';
  else if (k === 'n' || k === '+') openAdd();
  else if (k === 'a') openAttack();
  else if (k === 'c') { if (shown < today) shown = today; if (view === 'today') { draw(); $('catch-new').focus(); } else { location.hash = 'today'; setTimeout(() => $('catch-new').focus(), 300); } }
  else if (k === 'arrowleft' && BACK[view]) $(BACK[view]).click();
  else if (k === 'arrowright' && NEXT[view]) $(NEXT[view]).click();
  else if (view === 'today' && shown <= today && n >= 1 && scoreOn(shown).planned[n - 1]) toggle(scoreOn(shown).planned[n - 1], shown);
  else return;
  e.preventDefault();
});

$('quick').onclick = openAdd;
$('more').onclick = $('more-top').onclick = openMore;
$('day-back').onclick = () => { if (loaded()) { shown = shift(shown, -1); draw(); } };
$('day-next').onclick = () => { if (loaded()) { shown = shift(shown, 1); draw(); } };
$('day-now').onclick = () => { shown = today; draw(); };
$('edit-tasks').onclick = () => { editing = !editing; draw(); };
$('month-back').onclick = () => { if (loaded()) { month = moveMonth(month, -1); payDay = null; draw(); } };
$('month-next').onclick = () => { if (loaded()) { month = moveMonth(month, 1); payDay = null; draw(); } };
$('month-now').onclick = () => { month = today.slice(0, 7); payDay = null; draw(); };
$('core').onclick = () => loaded() && openAttack();
$('burn').onclick = startSprint;
$('attack-stop').onclick = () => sprint && endSprint(false);
$('attack-close').onclick = () => $('attack').close();
$('attack').addEventListener('close', () => draw());
new ResizeObserver(() => { if (loaded() && view === 'today') drawToday(); }).observe($('view-today'));
let wide = 0; // the beam and the graph are drawn to fit
new ResizeObserver(([e]) => { const w = e.contentRect.width; if (w && w !== wide) { wide = w; if (loaded() && view === 'spending') drawSpending(); } }).observe($('view-spending'));

show();
start((place, failed) => {
  store = place;
  const reopen = k => k.kind === 'task' ? editTask(k.id) : k.kind === 'once' ? editOnce(k.id, k.day) : k.kind === 'debt' ? editDebt(k.id, k.group)
    : k.kind === 'due' ? editUpcoming(store, debts, coming.find(d => d.id === k.id), k.date) : k.kind === 'money' && editMoney(store, debts, entries.find(e => e.id === k.id));
  let first = true;
  const got = set => rows => { set(rows); if (!loaded()) return; document.body.classList.remove('waiting'); draw(); if (first) { first = false; resumeSprint(); putBack(reopen); } };
  const dated = rows => rows.filter(x => /^\d{4}-\d\d-\d\d$/.test(x.date));
  store.watch('activities', got(rows => {
    tasks = rows.filter(t => t.plan?.length).sort((a, b) => (a.order || 0) - (b.order || 0));
    once = rows.filter(t => t.once && t.name); wins = {}; lines = null;
    for (const t of once) if (t.won) wins[t.won] = (wins[t.won] || 0) + 1;
  }), failed);
  store.watch('days', got(rows => { days = Object.fromEntries(rows.map(d => [d.id, d])); }), failed);
  store.watch('money', got(rows => { entries = dated(rows).filter(e => e.amount > 0); lines = null; }), failed);
  store.watch('dates', got(rows => { savedDates = dated(rows); lines = null; }), failed);
  store.watch('spending', got(rows => {
    const { id, ...rules } = rows.find(r => r.id === 'rules') || {};
    picks = rules; inside = rows.find(r => r.id === 'statements') || {}; lines = null;
    bank = Object.fromEntries(rows.filter(r => /^\d{4}-\d\d$/.test(r.id) && r.items?.length).map(r => [r.id, r.items]));
  }), failed);
  store.watch('debts', got(rows => { savedDebts = rows; lines = null; }), failed);

  // The time left keeps running, and past midnight the page moves on to the new day.
  const beat = () => {
    if (!loaded()) return;
    if (today !== now()) {
      const was = today; today = now();
      if (shown === was) shown = today;
      if (month === was.slice(0, 7)) month = today.slice(0, 7);
      if (payDay && payDay < today) payDay = null;
      draw();
    } else if (view === 'today' && shown === today && !sprint) drawCore();
  };
  setInterval(beat, 30000);
  document.addEventListener('visibilitychange', beat);
});

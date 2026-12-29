// The tracker page: the two graphs, daily tasks marked 1 or 0, the month, and the money log.
//
// A task looks like {name, order, plan: [{from: '2026-12-29', days: [0,1,2,3,4,5,6]}]}.
// days are 0 for Sunday to 6 for Saturday. Changing the days adds a new entry to the plan
// from today on, so old scores never change. Every task is worth 1 when done, 0 when not.
// A day looks like {date, done: {taskId: true}}.
let store, tasks, days, entries, debts, coming;
let today = now(), shown = today, month = today.slice(0, 7), moneyMonth = month;
let payMonth = month, payDay = null; // what the payments calendar shows, and the day picked in it
let peekDay = null, peekMonth = null; // what the pointer is over in a graph
const saving = new Map(); // ticks on their way to being saved, so the page never flickers back

const EVERY_DAY = [0, 1, 2, 3, 4, 5, 6];
const WEEK = [[1, 'Mon'], [2, 'Tue'], [3, 'Wed'], [4, 'Thu'], [5, 'Fri'], [6, 'Sat'], [0, 'Sun']];
const latest = t => t.plan[t.plan.length - 1];
const active = () => tasks.filter(t => latest(t).days.length);
const listed = names => names.length < 2 ? names.join('') : names.slice(0, -1).join(', ') + ' and ' + names.at(-1);

// ---- keeping score ----
function planOn(t, date, weekday = day(date).getDay()) {
  let plan = null;
  for (const p of t.plan) if (p.from <= date) plan = p;
  return plan?.days.includes(weekday) ? plan : null;
}
const did = (t, date) => saving.get(date + ' ' + t.id) ?? !!days[date]?.done?.[t.id];

function scoreOn(date) {
  const weekday = day(date).getDay(), planned = tasks.filter(t => planOn(t, date, weekday));
  const done = planned.filter(t => did(t, date));
  return { got: done.length, of: planned.length, done, full: planned.length > 0 && done.length === planned.length };
}
const firstDay = () => tasks.map(t => t.plan[0].from).sort()[0];

// Days in a row with everything done. Days with nothing planned don't count either way,
// and today can't break the streak until it's over.
function record() {
  let streak = 0, points = 0;
  for (let d = firstDay(); d && d <= today; d = shift(d, 1)) {
    const s = scoreOn(d);
    points += s.got;
    if (s.full) streak++;
    else if (s.of && d !== today) streak = 0;
  }
  return { streak, points };
}
// Times in a row one task was done, up to a day
function run(t, date) {
  let n = 0;
  for (let d = date; d >= t.plan[0].from; d = shift(d, -1)) {
    if (!planOn(t, d)) continue;
    if (did(t, d)) n++;
    else if (d !== today) break;
  }
  return n;
}
const monday = date => shift(date, -((day(date).getDay() + 6) % 7));

// ---- adding up money ----
const moveMonth = (m, n) => { const d = day(m + '-01'); d.setMonth(d.getMonth() + n); return iso(d).slice(0, 7); };
function sumOf(m) {
  const s = { in: 0, out: 0, debt: 0 };
  for (const e of entries) if (e.date?.startsWith(m) && e.kind in s) s[e.kind] += e.amount || 0;
  return s;
}

// What's still to come in a month. Anything overdue counts in this month.
function planOf(m) {
  const s = { in: 0, out: 0, debt: 0 }, now = today.slice(0, 7);
  if (m >= now) for (const { d, amount } of timesDue(coming, m === now ? '0000' : m + '-01', m + '-31')) if (isMoney(d)) s[kindOf(d)] += amount;
  return s;
}

// ---- drawing ----
const loaded = () => tasks && days && entries && debts && coming;
const openComing = d => editUpcoming(store, debts, d);
function draw() {
  if (!loaded()) return;
  const focus = document.activeElement?.id;
  drawScore(); drawMoney(); drawDay(); drawMonth(); drawPayMonth(); drawComing();
  if (focus && document.activeElement?.id !== focus) $(focus)?.focus({ preventScroll: true });
}

function drawScore() {
  const s = scoreOn(today), r = record();
  $('score').textContent = `${s.got} / ${s.of}`;
  $('streak').textContent = plural(r.streak, 'day');
  $('points').textContent = r.points.toLocaleString('en-CA');
  let got = 0, of = 0;
  for (let i = 0, d = monday(today); i < 7; i++, d = shift(d, 1)) { const x = scoreOn(d); got += x.got; of += x.of; }
  $('week').textContent = `${got} / ${of}`;
  daysGraph($('days-graph'), { today, first: firstDay(), shown, scoreOn, onPick: goTo, onPeek: d => { peekDay = d; drawStatus(); } });
  drawStatus();
}

function drawStatus() {
  const s = peekDay && scoreOn(peekDay);
  $('status').textContent = s ? `${say(peekDay, { weekday: 'short', month: 'short', day: 'numeric' })}: ` +
      (s.got ? `${listed(s.done.map(t => t.name))} done.` : s.of ? 'nothing done.' : 'nothing planned.')
    : !active().length ? 'Tap + to add your first task.'
    : scoreOn(today).full ? 'Everything done today.' : '';
}

function drawMoney() {
  const now = today.slice(0, 7), first = entries.map(e => e.date.slice(0, 7)).sort()[0] || now;
  const start = first > moveMonth(now, -5) ? (first < now ? first : now) : moveMonth(now, -5);
  const months = Array.from({ length: 6 }, (_, i) => moveMonth(start, i));
  moneyGraph($('money-graph'), {
    months, sums: months.map(sumOf), plans: months.map(planOf), shown: moneyMonth,
    onPick: m => { moneyMonth = payMonth = m; payDay = null; draw(); }, onPeek: m => { peekMonth = m; drawSums(); }
  });
  drawSums();
  $('log-name').textContent = 'Money in ' + say(moneyMonth + '-01', { month: 'long' });
  const list = entries.filter(e => e.date.startsWith(moneyMonth)).sort((a, b) => (a.date + a.id < b.date + b.id ? 1 : -1));
  const kinds = { in: 'Money in', out: 'Money out', debt: 'Debt payment' };
  fill($('log'), list.length ? list.map(e => el('button', { type: 'button', class: 'row line', id: 'line-' + e.id, onclick: () => editMoney(store, debts, e) },
    el('span', { class: 'top' }, el('span', { class: 'key ' + e.kind }, e.name || e.note || kinds[e.kind]), el('b', {}, (e.kind === 'in' ? '+' : '−') + money(e.amount))),
    el('small', {}, say(e.date, { weekday: 'short', month: 'short', day: 'numeric' }) + (e.name && e.note ? '. ' + e.note : ''))))
    : el('p', { class: 'empty' }, moneyMonth > now ? 'Nothing logged yet.' : 'Nothing logged this month.'));
}

function drawSums() {
  const m = peekMonth || moneyMonth, later = m > today.slice(0, 7), p = planOf(m), s = later ? p : sumOf(m), left = s.in - s.out - s.debt;
  const name = say(m + '-01', { month: 'long' });
  $('left-name').textContent = later ? (left < 0 ? 'Planned short in ' : 'Planned left in ') + name : (left < 0 ? 'Overspent in ' : 'Left in ') + name;
  $('still').textContent = later ? 'Planned, from what repeats and what\'s due.'
    : p.in + p.out + p.debt ? `Still to come in ${name}: ${money(p.in)} in, ${money(p.out + p.debt)} out.` : '';
  $('left').textContent = money(Math.abs(left));
  $('sum-in').textContent = money(s.in);
  $('sum-out').textContent = money(s.out);
  $('sum-debt').textContent = money(s.debt);
}

const dayList = list => list.length === 7 ? 'Every day'
  : String([...list].sort()) === '1,2,3,4,5' ? 'Weekdays'
  : String([...list].sort()) === '0,6' ? 'Weekends'
  : WEEK.filter(([n]) => list.includes(n)).map(([, name]) => name).join(', ');
const editButton = t => el('button', { type: 'button', class: 'edit', id: 'edit-' + t.id, 'aria-label': 'Edit ' + t.name, onclick: () => editTask(t.id) }, 'Edit');

function drawDay() {
  const ago = between(shown, today), s = scoreOn(shown);
  $('day-name').textContent = say(shown, { weekday: 'long', month: 'short', day: 'numeric' });
  $('day-score').textContent = (ago === 0 ? 'Today' : ago === 1 ? 'Yesterday' : ago + ' days ago') + (s.of ? `. ${s.got} of ${s.of}` : '');
  $('day-today').hidden = ago === 0;
  $('day-next').disabled = ago === 0;

  const planned = tasks.filter(t => planOn(t, shown));
  fill($('tasks'), planned.length ? planned.map(t => {
    const n = run(t, shown);
    return el('div', { class: 'task' },
      el('button', { type: 'button', class: 'tick', id: 'tick-' + t.id, 'aria-pressed': String(did(t, shown)), onclick: () => toggle(t, shown) },
        el('span', { class: 'box' }), el('span', {}, t.name, n > 1 && el('small', {}, `${n} in a row`))),
      latest(t).days.length > 0 && editButton(t));
  }) : el('p', { class: 'empty' }, active().length ? 'Nothing planned for this day.' : 'No tasks yet.'));

  const rest = active().filter(t => !planned.includes(t));
  fill($('other'), rest.length ? [el('h3', {}, 'On other days'), ...rest.map(t => el('div', { class: 'rest' },
    el('span', {}, t.name, ' ', el('small', {}, dayList(latest(t).days))), editButton(t)))] : []);
}

// One month of days. cell(date) gives {class, label, inside, pick} for each; no pick means it can't be tapped.
function drawDays(node, prefix, m, cell) {
  const first = m + '-01', length = new Date(+m.slice(0, 4), +m.slice(5), 0).getDate();
  fill(node, Array.from({ length }, (_, i) => {
    const date = m + '-' + String(i + 1).padStart(2, '0'), c = cell(date);
    const box = el('button', {
      type: 'button', id: prefix + date, disabled: !c.pick, onclick: c.pick, class: 'cell ' + c.class + (date === today ? ' now' : ''),
      'aria-label': say(date, { weekday: 'long', month: 'long', day: 'numeric' }) + c.label
    }, c.inside, el('span', {}, String(i + 1)));
    if (!i) box.style.gridColumnStart = (day(first).getDay() + 6) % 7 + 1;
    return box;
  }));
}

// Your progress: each day fills up with what you got done.
function drawMonth() {
  $('month-name').textContent = say(month + '-01', { month: 'long', year: 'numeric' });
  $('month-next').disabled = month >= today.slice(0, 7);
  let got = 0, of = 0, full = 0;
  drawDays($('month'), 'day-', month, date => {
    if (date > today) return { class: '', label: '' };
    const s = scoreOn(date), level = s.got > 0 && el('i');
    got += s.got; of += s.of; full += s.full;
    if (level) level.style.height = 100 * s.got / s.of + '%';
    return {
      class: (!s.of ? 'none' : s.full ? 'full' : '') + (date === shown ? ' shown' : ''), label: s.of ? `, ${s.got} of ${s.of}` : '',
      inside: level, pick: () => { shown = date; draw(); see('day-name'); }
    };
  });
  $('month-score').textContent = of ? `${plural(full, 'full day')}. ${got} of ${of}` : 'No scores this month';
}

// Payments, paydays and dates, as far ahead as you like.
function drawPayMonth() {
  const now = today.slice(0, 7), end = payMonth + '-31';
  const due = payMonth === now ? dueFrom(coming, today, end) : timesDue(coming, payMonth + '-01', end);
  $('pay-name').textContent = say(payMonth + '-01', payMonth < moveMonth(now, 12) ? { month: 'long' } : { month: 'short', year: 'numeric' }) + ' payments';
  $('pay-back').disabled = payMonth <= now; $('pay-next').disabled = payMonth >= moveMonth(now, 24);
  drawDays($('pay-month'), 'pay-', payMonth, date => {
    const here = due.filter(x => x.date === date);
    return {
      class: (here.length ? 'has' : 'none') + (date === payDay ? ' shown' : ''), label: here.map(x => `, ${x.d.name}`).join(''),
      inside: here.length > 0 && el('u', {}, ...here.slice(0, 4).map(x => el('s', { class: kindOf(x.d) }))),
      pick: date >= today || here.length ? () => { payDay = payDay === date ? null : date; draw(); } : null
    };
  });
}

// The list under it: paycheck by paycheck, or the day or month you picked.
function drawComing() {
  const now = today.slice(0, 7), picked = payDay || payMonth > now, soon = dueFrom(coming, today, shift(today, 7)).filter(x => isMoney(x.d) && !x.d.income);
  const groups = paychecks(coming, today, 2), row = x => comingRow(x, openComing), sum = list => list.reduce((n, x) => n + x.amount, 0);
  $('coming-all').hidden = !picked;
  if (picked) {
    const list = payDay ? timesDue(coming, payDay, payDay) : timesDue(coming, payMonth + '-01', payMonth + '-31'), out = sum(list.filter(x => isMoney(x.d) && !x.d.income));
    $('coming-name').textContent = payDay ? say(payDay, { weekday: 'long', month: 'short', day: 'numeric' }) : 'Payments in ' + say(payMonth + '-01', { month: 'long' });
    $('coming-sum').textContent = out ? money(out) + ' to pay' : 'Nothing to pay';
    fill($('coming'), list.length ? list.map(row) : el('p', { class: 'empty' }, 'Nothing coming up.'));
  } else {
    $('coming-name').textContent = 'Payments due';
    $('coming-sum').textContent = soon.length ? `${money(sum(soon))} in the next 7 days` : 'Nothing in the next 7 days';
    fill($('coming'), groups.length ? groups.map(g => el('div', { class: 'check' },
      ...(g.pays.length ? g.pays.map(row) : [el('h3', {}, 'Before your next pay')]), ...g.items.map(row),
      g.out > 0 && el('p', { class: 'after' + (g.pays.length && g.left < 0 ? ' short' : '') },
        !g.pays.length ? money(g.out) + ' to pay first' : g.left < 0 ? money(-g.left) + ' short on this pay' : money(g.left) + ' left from this pay')))
      : el('p', { class: 'empty' }, 'Nothing coming up. Add rent, bills and paydays to see what each pay has to cover.'));
  }
  drawStrip(soon, groups);
}

// The reminder at the top of the page
function drawStrip(soon, groups) {
  const next = soon.length ? soon : dueFrom(coming, today, shift(today, 200)).filter(x => isMoney(x.d) && !x.d.income).slice(0, 1);
  const short = soon.length && groups.find(g => g.pays.length && g.left < 0 && g.items.some(x => soon.some(y => y.d === x.d && y.date === x.date)));
  $('strip').hidden = !next.length;
  fill($('strip'), el('b', {}, soon.length ? 'Due soon' : 'Next payment'),
    ...next.slice(0, 3).map(x => el('span', { class: between(today, x.date) <= 3 && 'soon' }, `${x.d.name} ${money(x.amount)} `, el('em', {}, countdown(x.date)))),
    next.length > 3 && el('span', {}, `${next.length - 3} more`),
    short && el('strong', {}, `${say(short.pays[0].date, { month: 'short', day: 'numeric' })} pay is ${money(-short.left)} short`));
}

// ---- changing things ----
// On a phone the list you just opened can be off screen: bring it into view.
function see(id) {
  const box = $(id).getBoundingClientRect();
  if (box.top < 0 || box.bottom > innerHeight - 120) $(id).scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}
function goTo(date) { shown = date; month = date.slice(0, 7); draw(); }

async function toggle(t, date) {
  const key = date + ' ' + t.id, on = !did(t, date);
  saving.set(key, on); draw();
  try { await store.merge('days', date, { date, done: { [t.id]: on } }); }
  catch { toast(NOT_SAVED); }
  if (saving.get(key) === on) { saving.delete(key); draw(); }
}

function editTask(id) {
  const t = id && tasks.find(x => x.id === id);
  if (id && !t) return;
  const plan = t ? latest(t) : { days: EVERY_DAY }, from = t ? today : shown;
  const tickDays = list => WEEK.forEach(([n]) => { $('task-day-' + n).checked = list.includes(n); });
  const preset = (name, list) => el('button', { type: 'button', class: 'link', onclick: () => tickDays(list) }, name);
  const mates = active(), at = mates.indexOf(t);
  openForm({
    title: t ? t.name : 'New task',
    keep: { kind: 'task', id },
    body: [
      field('task-name', 'Name', { value: t?.name, maxlength: 60 }),
      el('fieldset', {}, el('legend', {}, 'Days'),
        el('div', { class: 'chips week' }, ...WEEK.map(([n, name]) => el('label', { class: 'chip' },
          el('input', { type: 'checkbox', id: 'task-day-' + n, checked: plan.days.includes(n) }), el('span', {}, name)))),
        el('div', { class: 'presets' }, preset('Every day', EVERY_DAY), preset('Weekdays', [1, 2, 3, 4, 5]), preset('Weekends', [0, 6]))),
      el('p', { class: 'hint' }, t ? 'New days count from today. Past scores stay as they are.'
        : 'Done is 1, not done is 0. ' + (from === today ? 'It counts from today.' : 'It counts from ' + say(from, { weekday: 'long', month: 'long', day: 'numeric' }) + '.'))
    ],
    extra: t && [
      at > 0 && el('button', { type: 'button', onclick: () => moveUp(t, mates[at - 1]) }, 'Move up'),
      el('button', { type: 'button', onclick: () => removeTask(t) }, 'Remove')].filter(Boolean),
    save: async () => {
      const name = $('task-name').value.trim();
      const list = WEEK.map(([n]) => n).filter(n => $('task-day-' + n).checked).sort();
      if (!name) return 'Give it a name.';
      if (!list.length) return 'Pick at least one day.';
      if (!t) { await store.set('activities', 't' + Date.now(), { name, order: Date.now(), plan: [{ from, days: list }] }); return; }
      const same = String(list) === String([...plan.days].sort());
      await store.merge('activities', t.id, same ? { name } : { name, plan: [...t.plan.filter(p => p.from < today), { from: today, days: list }] });
    }
  });
}

async function moveUp(t, above) {
  try {
    await store.merge('activities', t.id, { order: above.order });
    await store.merge('activities', above.id, { order: t.order });
    closeForm();
  } catch { problem(NOT_SAVED); }
}

// Past days keep their scores. A task that only started today goes completely.
async function removeTask(t) {
  const { id, ...before } = t, past = t.plan.filter(p => p.from < today);
  try {
    if (past.length) await store.merge('activities', id, { plan: [...past, { from: today, days: [] }] });
    else await store.remove('activities', id);
    closeForm();
    toast(`${t.name} removed. Past scores stay.`, () => store.set('activities', id, before));
  } catch { problem(NOT_SAVED); }
}

start((place, failed) => {
  store = place;
  const show = () => {
    if (!loaded()) return;
    wake(); draw();
    putBack(k => k.kind === 'task' ? editTask(k.id)
      : k.kind === 'due' ? (!k.id || coming.some(d => d.id === k.id)) && editUpcoming(store, debts, coming.find(d => d.id === k.id), k.date)
      : k.kind === 'money' && (!k.id || entries.some(e => e.id === k.id)) && editMoney(store, debts, entries.find(e => e.id === k.id)));
  };
  store.watch('activities', rows => { tasks = rows.filter(t => t.plan?.length).sort((a, b) => (a.order || 0) - (b.order || 0)); show(); }, failed);
  store.watch('days', rows => { days = Object.fromEntries(rows.map(d => [d.id, d])); show(); }, failed);
  store.watch('money', rows => { entries = rows.filter(e => /^\d{4}-\d\d-\d\d$/.test(e.date)); show(); }, failed);
  store.watch('debts', rows => { debts = rows; show(); }, failed);
  store.watch('dates', rows => { coming = rows.filter(d => /^\d{4}-\d\d-\d\d$/.test(d.date)); show(); }, failed);

  $('day-back').onclick = () => goTo(shift(shown, -1));
  $('day-next').onclick = () => goTo(shift(shown, 1));
  $('day-today').onclick = () => goTo(today);
  $('month-back').onclick = () => { month = moveMonth(month, -1); draw(); };
  $('month-next').onclick = () => { month = moveMonth(month, 1); draw(); };
  const showAll = () => { payDay = null; payMonth = today.slice(0, 7); draw(); };
  const goPay = n => { payMonth = moveMonth(payMonth, n); payDay = null; draw(); };
  $('pay-back').onclick = () => goPay(-1);
  $('pay-next').onclick = () => goPay(1);
  $('coming-all').onclick = showAll;
  $('strip').onclick = () => { showAll(); see('coming-name'); };
  $('add-task').onclick = () => editTask();
  $('add-money').onclick = () => editMoney(store, debts);
  $('add-coming').onclick = () => editUpcoming(store, debts, null, payDay || (payMonth > today.slice(0, 7) ? payMonth + '-01' : today));
  addEventListener('resize', () => { if (tasks && days) drawScore(); });

  // Left open past midnight, the page moves on to the new day.
  const newDay = () => {
    if (today === now()) return;
    const was = today; today = now();
    if (moneyMonth === was.slice(0, 7)) moneyMonth = today.slice(0, 7);
    if (payMonth < today.slice(0, 7)) payMonth = today.slice(0, 7);
    if (payDay && payDay < today) payDay = null;
    if (shown === was) goTo(today); else draw();
  };
  setInterval(newDay, 30000);
  document.addEventListener('visibilitychange', newDay);
});

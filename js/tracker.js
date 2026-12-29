// The tracker page: daily goals, points, streaks and the month.
//
// A goal looks like {name, order, plan: [{from: '2026-12-29', points: 10, days: [1,2,3,4,5]}]}.
// days are 0 for Sunday to 6 for Saturday. Changing the points or days adds a new entry
// to the plan from today on, so old scores never change.
// A day looks like {date, done: {goalId: true}}.
let store, goals, days;
let today = now(), shown = today, month = today.slice(0, 7);
const saving = new Map(); // ticks on their way to being saved, so the page never flickers back

const WEEK = [[1, 'Mon'], [2, 'Tue'], [3, 'Wed'], [4, 'Thu'], [5, 'Fri'], [6, 'Sat'], [0, 'Sun']];
const latest = g => g.plan[g.plan.length - 1];
const active = () => goals.filter(g => latest(g).days.length);

// ---- keeping score ----
function planOn(g, date, weekday = day(date).getDay()) {
  let plan = null;
  for (const p of g.plan) if (p.from <= date) plan = p;
  return plan?.days.includes(weekday) ? plan : null;
}
const did = (g, date) => saving.get(date + ' ' + g.id) ?? !!days[date]?.done?.[g.id];

function scoreOn(date) {
  const s = { got: 0, of: 0, goals: 0, done: 0 }, weekday = day(date).getDay();
  for (const g of goals) {
    const plan = planOn(g, date, weekday);
    if (!plan) continue;
    s.goals++; s.of += plan.points;
    if (did(g, date)) { s.done++; s.got += plan.points; }
  }
  s.full = s.goals > 0 && s.done === s.goals;
  return s;
}
const firstDay = () => goals.map(g => g.plan[0].from).sort()[0];

// Days in a row with everything done. Days with nothing planned don't count either way,
// and today can't break the streak until it's over.
function record() {
  let streak = 0, points = 0;
  for (let d = firstDay(); d && d <= today; d = shift(d, 1)) {
    const s = scoreOn(d);
    points += s.got;
    if (s.full) streak++;
    else if (s.goals && d !== today) streak = 0;
  }
  return { streak, points };
}
// Times in a row one goal was done, up to a day
function run(g, date) {
  let n = 0;
  for (let d = date; d >= g.plan[0].from; d = shift(d, -1)) {
    if (!planOn(g, d)) continue;
    if (did(g, d)) n++;
    else if (d !== today) break;
  }
  return n;
}
const monday = date => shift(date, -((day(date).getDay() + 6) % 7));

// ---- drawing ----
function draw() {
  if (!goals || !days) return;
  const focus = document.activeElement?.id;
  drawScore(); drawDay(); drawMonth();
  if (focus && document.activeElement?.id !== focus) $(focus)?.focus({ preventScroll: true });
}

function drawScore() {
  const s = scoreOn(today), r = record();
  $('score').textContent = s.goals ? `${s.got} / ${s.of}` : String(s.got);
  $('streak').textContent = plural(r.streak, 'day');
  $('points').textContent = r.points.toLocaleString('en-CA');
  let got = 0, of = 0;
  for (let i = 0, d = monday(today); i < 7; i++, d = shift(d, 1)) { const x = scoreOn(d); got += x.got; of += x.of; }
  $('week').textContent = `${got} / ${of}`;
  $('status').textContent = !active().length ? 'Add your first activity to start keeping score.'
    : s.full ? 'Everything done today.'
    : s.goals ? plural(s.goals - s.done, 'goal') + ' left today.' : 'Nothing planned today.';
}

const dayList = list => list.length === 7 ? 'Every day'
  : String([...list].sort()) === '1,2,3,4,5' ? 'Weekdays'
  : String([...list].sort()) === '0,6' ? 'Weekends'
  : WEEK.filter(([n]) => list.includes(n)).map(([, name]) => name).join(', ');

function drawDay() {
  const ago = between(shown, today), s = scoreOn(shown);
  $('day-name').textContent = say(shown, { weekday: 'long', month: 'short', day: 'numeric' });
  $('day-score').textContent = (ago === 0 ? 'Today' : ago === 1 ? 'Yesterday' : ago + ' days ago') + (s.goals ? `. ${s.got} of ${s.of} points` : '');
  $('day-today').hidden = ago === 0;
  $('day-next').disabled = ago === 0;

  const planned = goals.filter(g => planOn(g, shown));
  fill($('goals'), planned.length ? planned.map(g => {
    const on = did(g, shown), n = run(g, shown), points = planOn(g, shown).points;
    return el('div', { class: 'goal' },
      el('button', { type: 'button', class: 'tick', id: 'tick-' + g.id, 'aria-pressed': String(on), onclick: () => toggle(g, shown) },
        el('span', { class: 'box' }),
        el('span', {}, g.name, el('small', {}, plural(points, 'point') + (n > 1 ? `. ${n} in a row` : '')))),
      latest(g).days.length > 0 && el('button', { type: 'button', class: 'edit', id: 'edit-' + g.id, 'aria-label': 'Edit ' + g.name, onclick: () => editGoal(g.id) }, 'Edit'));
  }) : el('p', { class: 'empty' }, active().length ? 'Nothing planned for this day.' : 'No activities yet. Add the things you want to do every day or on set days.'));

  const rest = active().filter(g => !planned.includes(g));
  fill($('other'), rest.length ? [el('h3', {}, 'On other days'), ...rest.map(g => el('div', { class: 'rest' },
    el('span', {}, g.name, ' ', el('small', {}, dayList(latest(g).days))),
    el('button', { type: 'button', class: 'edit', id: 'edit-' + g.id, 'aria-label': 'Edit ' + g.name, onclick: () => editGoal(g.id) }, 'Edit')))] : []);
}

function drawMonth() {
  const first = month + '-01', length = new Date(+month.slice(0, 4), +month.slice(5), 0).getDate();
  $('month-name').textContent = say(first, { month: 'long', year: 'numeric' });
  $('month-next').disabled = month >= today.slice(0, 7);
  let got = 0, of = 0, full = 0;
  const cells = Array.from({ length }, (_, i) => {
    const date = month + '-' + String(i + 1).padStart(2, '0'), later = date > today, s = scoreOn(date);
    if (!later) { got += s.got; of += s.of; full += s.full; }
    const level = !later && s.got > 0 && el('i');
    if (level) level.style.height = 100 * s.got / s.of + '%';
    const cell = el('button', {
      type: 'button', id: 'day-' + date, disabled: later, onclick: () => { shown = date; draw(); },
      class: 'cell' + (!s.goals ? ' none' : s.full ? ' full' : '') + (date === today ? ' now' : '') + (date === shown ? ' shown' : ''),
      'aria-label': say(date, { weekday: 'long', month: 'long', day: 'numeric' }) + (s.goals ? `, ${s.got} of ${s.of} points` : ''),
      'aria-current': date === shown && 'date'
    }, level, el('span', {}, String(i + 1)));
    if (!i) cell.style.gridColumnStart = (day(first).getDay() + 6) % 7 + 1;
    return cell;
  });
  fill($('month'), cells);
  $('month-score').textContent = of ? `${plural(full, 'full day')}. ${got} of ${of} points` : 'No scores this month';
}

// ---- changing things ----
async function toggle(g, date) {
  const key = date + ' ' + g.id, on = !did(g, date);
  saving.set(key, on); draw();
  try { await store.merge('days', date, { date, done: { [g.id]: on } }); }
  catch { toast(NOT_SAVED); }
  if (saving.get(key) === on) { saving.delete(key); draw(); }
}

function editGoal(id) {
  const g = id && goals.find(x => x.id === id);
  if (id && !g) return;
  const plan = g ? latest(g) : { points: 10, days: [0, 1, 2, 3, 4, 5, 6] };
  const from = g ? today : shown;
  const tickDays = list => WEEK.forEach(([n]) => { $('goal-day-' + n).checked = list.includes(n); });
  const preset = (name, list) => el('button', { type: 'button', class: 'link', onclick: () => tickDays(list) }, name);
  const mates = active(), at = mates.indexOf(g);
  openForm({
    title: g ? g.name : 'Add an activity',
    keep: { kind: 'goal', id },
    body: [
      field('goal-name', 'Name', { value: g?.name, maxlength: 60 }),
      field('goal-points', 'Points', { value: plan.points, inputmode: 'numeric' }, 'Give the ones that matter most more points.'),
      el('fieldset', {}, el('legend', {}, 'Days'),
        el('div', { class: 'chips week' }, ...WEEK.map(([n, name]) => el('label', { class: 'chip' },
          el('input', { type: 'checkbox', id: 'goal-day-' + n, checked: plan.days.includes(n) }), el('span', {}, name)))),
        el('div', { class: 'presets' }, preset('Every day', [0, 1, 2, 3, 4, 5, 6]), preset('Weekdays', [1, 2, 3, 4, 5]), preset('Weekends', [0, 6]))),
      el('p', { class: 'hint' }, g ? 'New points and days count from today. Past scores stay as they are.'
        : from === today ? 'It counts from today.' : 'It counts from ' + say(from, { weekday: 'long', month: 'long', day: 'numeric' }) + '.')
    ],
    extra: g && [
      at > 0 && el('button', { type: 'button', onclick: () => moveUp(g, mates[at - 1]) }, 'Move up'),
      el('button', { type: 'button', onclick: () => removeGoal(g) }, 'Remove')].filter(Boolean),
    save: async () => {
      const name = $('goal-name').value.trim(), points = Number($('goal-points').value.trim() || NaN);
      const list = WEEK.map(([n]) => n).filter(n => $('goal-day-' + n).checked).sort();
      if (!name) return 'Give the activity a name.';
      if (!Number.isInteger(points) || points < 1 || points > 1000) return 'Points must be a whole number from 1 to 1000.';
      if (!list.length) return 'Pick at least one day.';
      if (!g) { await store.set('activities', 'g' + Date.now(), { name, order: Date.now(), plan: [{ from, points, days: list }] }); return; }
      const same = points === plan.points && String(list) === String([...plan.days].sort());
      await store.merge('activities', g.id, same ? { name } : { name, plan: [...g.plan.filter(p => p.from < today), { from: today, points, days: list }] });
    }
  });
}

async function moveUp(g, above) {
  try {
    await store.merge('activities', g.id, { order: above.order });
    await store.merge('activities', above.id, { order: g.order });
    closeForm();
  } catch { problem(NOT_SAVED); }
}

// Past days keep their scores. A goal that only started today goes completely.
async function removeGoal(g) {
  const { id, ...before } = g, past = g.plan.filter(p => p.from < today);
  try {
    if (past.length) await store.merge('activities', id, { plan: [...past, { from: today, points: latest(g).points, days: [] }] });
    else await store.remove('activities', id);
    closeForm();
    toast(`${g.name} removed. Past scores stay.`, () => store.set('activities', id, before));
  } catch { problem(NOT_SAVED); }
}

start((place, failed) => {
  store = place;
  const show = () => {
    if (!goals || !days) return;
    wake(); draw();
    putBack(k => k.kind === 'goal' && editGoal(k.id));
  };
  store.watch('activities', rows => {
    goals = rows.filter(g => g.plan?.length).sort((a, b) => (a.order || 0) - (b.order || 0)); show();
  }, failed);
  store.watch('days', rows => { days = Object.fromEntries(rows.map(d => [d.id, d])); show(); }, failed);

  const go = date => { shown = date; month = date.slice(0, 7); draw(); };
  const goMonth = n => { const d = day(month + '-01'); d.setMonth(d.getMonth() + n); month = iso(d).slice(0, 7); draw(); };
  $('day-back').onclick = () => go(shift(shown, -1));
  $('day-next').onclick = () => go(shift(shown, 1));
  $('day-today').onclick = () => go(today);
  $('month-back').onclick = () => goMonth(-1);
  $('month-next').onclick = () => goMonth(1);
  $('add-goal').onclick = () => editGoal();

  // Left open past midnight, the page moves on to the new day.
  const newDay = () => { if (today === now()) return; const was = today; today = now(); if (shown === was) go(today); else draw(); };
  setInterval(newDay, 30000);
  document.addEventListener('visibilitychange', newDay);
});

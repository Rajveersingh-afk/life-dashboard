// What every screen shares: the saved lists, today, and the day being looked at.
let store, tasks, days, entries, debts = [], coming = [];
let today = now(), shown = today;

// Daily tasks: 1 when done, 0 when not.
//
// A task looks like {name, order, plan: [{from: '2026-12-29', days: [0,1,2,3,4,5,6]}]}.
// days are 0 for Sunday to 6 for Saturday. Changing the days adds a new entry to the plan
// from today on, so old scores never change.
// A day looks like {date, done: {taskId: true}}.
const EVERY_DAY = [0, 1, 2, 3, 4, 5, 6];
const WEEK = [[1, 'Mon'], [2, 'Tue'], [3, 'Wed'], [4, 'Thu'], [5, 'Fri'], [6, 'Sat'], [0, 'Sun']];
const saving = new Map(); // ticks on their way to being saved, so the page never flickers back
const latest = t => t.plan[t.plan.length - 1];
const active = () => tasks.filter(t => latest(t).days.length);
const monday = date => shift(date, -((day(date).getDay() + 6) % 7));

function planOn(t, date, weekday = day(date).getDay()) {
  let plan = null;
  for (const p of t.plan) if (p.from <= date) plan = p;
  return plan?.days.includes(weekday) ? plan : null;
}
const did = (t, date) => saving.get(date + ' ' + t.id) ?? !!days[date]?.done?.[t.id];

function scoreOn(date) {
  const weekday = day(date).getDay(), planned = tasks.filter(t => planOn(t, date, weekday)), done = planned.filter(t => did(t, date));
  return { planned, done, got: done.length, of: planned.length, full: planned.length > 0 && done.length === planned.length, extra: wins[date] || 0 };
}
const firstDay = () => tasks.map(t => t.plan[0].from).sort()[0];

// Days in a row with everything done. Days with nothing planned don't count either way,
// and today can't break the streak until it's over.
function record() {
  let streak = 0, best = 0, points = Object.values(wins).reduce((n, w) => n + w, 0);
  for (let d = firstDay(); d && d <= today; d = shift(d, 1)) {
    const s = scoreOn(d);
    points += s.got;
    if (s.full) best = Math.max(best, ++streak);
    else if (s.of && d !== today) streak = 0;
  }
  return { streak, best, points };
}
// Times in a row one task was done, up to a day
function runOf(t, date) {
  let n = 0;
  for (let d = date; d >= t.plan[0].from; d = shift(d, -1)) {
    if (!planOn(t, d)) continue;
    if (did(t, d)) n++;
    else if (d !== today) break;
  }
  return n;
}

async function toggle(t, date) {
  const key = date + ' ' + t.id, on = !did(t, date), was = record(), full = scoreOn(date).full;
  saving.set(key, on); draw();
  if (on) { flash(); if (date === today) cheer(was, !full && scoreOn(today).full); }
  try { await store.merge('days', date, { date, done: { [t.id]: on } }); }
  catch { toast(NOT_SAVED); }
  if (saving.get(key) === on) { saving.delete(key); draw(); }
}

// Only good news: a full day, a new best, a round number of points
const ROUND = [10, 25, 50, 75, 100, 150, 200, 250, 300, 365, 400, 500, 600, 750, 1000, 1250, 1500, 2000, 2500, 3000, 4000, 5000, 7500, 10000];
function cheer(was, full) {
  const r = record(), round = ROUND.find(n => was.points < n && r.points >= n), run = r.streak > 1 ? ` ${r.streak} in a row${r.best > was.best ? ', your best yet' : ''}.` : '';
  if (full || round) toast([full && 'Full day.' + run, round && `${round.toLocaleString('en-CA')} points.`].filter(Boolean).join(' '));
}

function editTask(id) {
  const t = id && tasks.find(x => x.id === id);
  if (id && !t) return;
  const plan = t ? latest(t) : { days: EVERY_DAY }, start = t ? (plan.from > today ? plan.from : today) : view === 'today' && shown > today ? shown : today;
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
      start > today ? el('p', { class: 'hint' }, `Starts ${say(start, { weekday: 'long', month: 'long', day: 'numeric' })}.`) : t && el('p', { class: 'hint' }, 'New days count from today. Past scores stay as they are.')
    ],
    extra: t && [
      at > 0 && el('button', { type: 'button', onclick: () => moveUp(t, mates[at - 1]) }, 'Move up'),
      el('button', { type: 'button', onclick: () => removeTask(t) }, 'Remove')].filter(Boolean),
    save: async () => {
      const name = $('task-name').value.trim(), list = WEEK.map(([n]) => n).filter(n => $('task-day-' + n).checked).sort();
      if (!name) return 'Give it a name.';
      if (!list.length) return 'Pick at least one day.';
      if (!t) { await store.set('activities', 't' + Date.now(), { name, order: Date.now(), plan: [{ from: start, days: list }] }); return; }
      const same = String(list) === String([...plan.days].sort());
      await store.merge('activities', t.id, same ? { name } : { name, plan: [...t.plan.filter(p => p.from < start), { from: start, days: list }] });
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

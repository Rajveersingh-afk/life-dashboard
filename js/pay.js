// Money: what each pay has to cover, the month as a calendar, six months as a graph, and the log.
let month = today.slice(0, 7), payDay = null; // the month on show, and the day picked in it

const moveMonth = (m, n) => { const d = day(m + '-01'); d.setMonth(d.getMonth() + n); return iso(d).slice(0, 7); };
const brief = n => n >= 1000 ? (Math.round(n / 100) / 10).toLocaleString('en-CA') + 'k' : String(Math.round(n));
const away = date => { const n = between(today, date); return n === 0 ? 'today' : n > 0 ? n + 'd' : -n + 'd late'; };
const urgent = x => isMoney(x.d) && !x.d.income && between(today, x.date) <= 3;
const openComing = d => editUpcoming(store, debts, d);
const total = list => list.reduce((n, x) => n + (x.amount || 0), 0);

// One pay as a bar: each thing it covers takes its share, and what it can't cover runs past the line.
function payBlock(g) {
  const pay = total(g.pays), all = Math.max(pay, g.out) || 1, p = g.pays[0], bar = el('div', { class: 'fuel' + (p && g.left < 0 ? ' over' : ''), 'aria-hidden': 'true' });
  for (const x of g.items) if (isMoney(x.d)) { const i = el('i', { class: kindOf(x.d) }); i.style.width = 100 * x.amount / all + '%'; bar.append(i); }
  if (p && g.left < 0) { const past = el('u'); past.style.left = 100 * pay / all + '%'; bar.append(past); }
  return el('div', { class: 'pay' },
    el('div', { class: 'pay-top' },
      p ? el('button', { type: 'button', class: 'pay-day', onclick: () => openComing(p.d), 'aria-label': `${p.d.name}, ${money(pay)}, ${say(p.date, { month: 'long', day: 'numeric' })}` },
        el('b', {}, say(p.date, { month: 'short', day: 'numeric' })), el('em', {}, away(p.date)), el('span', { class: 'key in' }, money(pay)))
        : el('span', { class: 'pay-day' }, el('b', {}, 'Before payday')),
      g.out > 0 && el('strong', { class: p && g.left < 0 && 'short' }, !p ? money(g.out) + ' to pay' : g.left < 0 ? money(-g.left) + ' short' : money(g.left) + ' left')),
    bar, g.items.length > 0 && el('div', { class: 'dues' }, ...g.items.map(x => el('button', { type: 'button', class: 'due' + (urgent(x) ? ' soon' : ''), title: x.d.note || null, onclick: () => openComing(x.d),
      'aria-label': `${x.d.name}${isMoney(x.d) ? ', ' + money(x.amount) : ''}, ${countdown(x.date)}` },
    el('span', { class: 'key ' + kindOf(x.d) }, x.d.name), isMoney(x.d) && el('b', {}, money(x.amount)), el('em', {}, away(x.date))))));
}
function drawPays(node, count) {
  const groups = paychecks(coming, today, count);
  fill(node, groups.length ? groups.map(payBlock) : el('button', { type: 'button', class: 'more-tasks', onclick: () => editUpcoming(store, debts) }, icon('plus'), ' Payday or bill'));
}

// One line of the list: something to come, or something logged
const comingLine = x => el('button', { type: 'button', class: 'r' + (urgent(x) ? ' soon' : ''), onclick: () => openComing(x.d) },
  el('span', { class: 'key plan ' + kindOf(x.d) }, x.d.name, x.d.note && el('small', {}, x.d.note)), el('em', {}, `${x.d.about ? '~' : ''}${say(x.date, { month: 'short', day: 'numeric' })}`), el('b', {}, isMoney(x.d) ? (x.d.income ? '+' : '−') + money(x.amount) : ''));
const KINDS = { in: 'Money in', out: 'Money out', debt: 'Debt payment' };
const loggedLine = e => el('button', { type: 'button', class: 'r', id: 'line-' + e.id, onclick: () => editMoney(store, debts, e) },
  el('span', { class: 'key ' + e.kind }, e.name || e.note || KINDS[e.kind]), el('em', {}, say(e.date, { month: 'short', day: 'numeric' })), el('b', {}, (e.kind === 'in' ? '+' : '−') + money(e.amount)));

const sumOf = list => list.reduce((s, x) => { const k = x.kind || kindOf(x.d); if (k in s) s[k] += x.amount; return s; }, { in: 0, out: 0, debt: 0 });
const loggedIn = m => entries.filter(e => e.date.startsWith(m)).sort((a, b) => (a.date + a.id < b.date + b.id ? 1 : -1));
function plannedIn(m) {
  const now = today.slice(0, 7);
  return m < now ? [] : m === now ? dueFrom(coming, today, m + '-31') : timesDue(coming, m + '-01', m + '-31');
}

function drawMoney() {
  const now = today.slice(0, 7), log = loggedIn(month), plan = plannedIn(month), s = sumOf(log), p = sumOf(plan), end = s.in + p.in - s.out - p.out - s.debt - p.debt;
  $('month-name').textContent = say(month + '-01', { month: 'long', year: month.slice(0, 4) === today.slice(0, 4) ? undefined : 'numeric' });
  $('month-next').disabled = month >= moveMonth(now, 24); $('month-now').hidden = month === now && !payDay;
  const box = (kind, name) => el('p', {}, el('span', { class: 'key ' + kind }, name), el('b', {}, money(s[kind])), p[kind] > 0 && el('small', {}, '+' + money(p[kind])));
  fill($('sums'), box('in', 'In'), box('out', 'Out'), box('debt', 'Debt'),
    el('p', { class: end < 0 && 'short' }, el('span', {}, month < now ? 'Left' : 'By month end'), el('b', {}, money(end))));
  drawCalendar(log, plan);
  drawList(log, plan);
  drawSix(now);
}

// Each day holds its amounts: solid once logged, outlined while still to come.
function drawCalendar(log, plan) {
  const first = month + '-01', length = new Date(+month.slice(0, 4), +month.slice(5), 0).getDate(), room = 3;
  fill($('month'), Array.from({ length }, (_, i) => {
    const date = month + '-' + String(i + 1).padStart(2, '0');
    const all = [...log.filter(e => e.date === date).map(e => ({ kind: e.kind, amount: e.amount, name: e.name || e.note || KINDS[e.kind], done: true })),
      ...plan.filter(x => x.date === date).map(x => ({ kind: kindOf(x.d), amount: isMoney(x.d) && x.amount, name: x.d.name }))];
    const cell = el('button', { type: 'button', id: 'day-' + date, class: 'cell' + (all.length ? ' has' : '') + (date === today ? ' now' : '') + (date < today ? ' gone' : '') + (date === payDay ? ' shown' : ''),
      'aria-pressed': String(date === payDay), 'aria-label': say(date, { weekday: 'long', month: 'long', day: 'numeric' }) + all.map(x => `, ${x.name}${x.amount ? ' ' + money(x.amount) : ''}`).join(''),
      onclick: () => { payDay = payDay === date ? null : date; draw(); } },
    el('span', {}, String(i + 1)), ...all.slice(0, room).map(x => el('i', { class: x.kind + (x.done ? '' : ' plan') }, x.amount ? brief(x.amount) : '•')), all.length > room && el('small', {}, '+' + (all.length - room)));
    if (!i) cell.style.gridColumnStart = (day(first).getDay() + 6) % 7 + 1;
    return cell;
  }));
}

function drawList(log, plan) {
  const now = today.slice(0, 7), on = x => x.date === payDay;
  if (payDay) { log = log.filter(on); plan = plan.filter(on); }
  $('list-name').textContent = payDay ? say(payDay, { weekday: 'long', month: 'short', day: 'numeric' }) : month === now ? 'What each pay covers' : month < now ? 'Logged' : 'Planned';
  const none = () => el('p', { class: 'empty' }, 'Nothing here.');
  if (!payDay && month === now) drawPays($('list'), 3);
  else fill($('list'), plan.map(comingLine), log.map(loggedLine), !plan.length && !log.length && none());
  $('log-box').hidden = !!payDay || month !== now;
  fill($('log'), log.length ? log.map(loggedLine) : none());
}

// Six months side by side: money in on the left, out and debt payments stacked on the right. Outlines are planned.
function drawSix(now) {
  const oldest = entries.map(e => e.date.slice(0, 7)).sort()[0] || now, back = moveMonth(now, -2), start = month < now ? moveMonth(month, -1) : oldest < now && oldest > back ? oldest : oldest <= back ? back : now;
  const from = month > moveMonth(start, 5) ? moveMonth(month, -5) : start, months = Array.from({ length: 6 }, (_, i) => moveMonth(from, i));
  const sums = months.map(m => sumOf(loggedIn(m))), plans = months.map(m => sumOf(plannedIn(m)));
  const most = Math.max(...sums.map((s, i) => Math.max(s.in + plans[i].in, s.out + s.debt + plans[i].out + plans[i].debt)));
  const size = 10 ** Math.floor(Math.log10(most || 1000)), step = [.25, .5, 1, 2, 2.5, 5].map(n => n * size).find(n => most / n <= 3) || size, top = Math.max(1, Math.ceil(most / step)) * step;
  const bar = (kind, n) => { const i = el('i', { class: kind }); i.style.height = 100 * n / top + '%'; return n > 0 && i; };
  fill($('six'),
    el('div', { class: 'levels', 'aria-hidden': 'true' }, ...(most ? Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step) : [0]).map(n => {
      const line = el('span', {}, el('small', {}, n ? brief(n) : '0')); line.style.bottom = 100 * n / top + '%'; return line;
    })),
    el('div', { class: 'months' }, ...months.map((m, i) => {
      const s = sums[i], p = plans[i];
      return el('button', { type: 'button', id: 'six-' + m, class: 'pair' + (m === month ? ' shown' : ''), 'aria-pressed': String(m === month), onclick: () => { month = m; payDay = null; draw(); },
        'aria-label': `${say(m + '-01', { month: 'long', year: 'numeric' })}, ${money(s.in)} in, ${money(s.out)} out, ${money(s.debt)} paid on debt` + (p.in + p.out + p.debt ? `. Planned: ${money(p.in)} in, ${money(p.out + p.debt)} out` : '') },
      el('span', {}, bar('in', s.in), bar('in plan', p.in)), el('span', {}, bar('out', s.out), bar('debt', s.debt), bar('out plan', p.out), bar('debt plan', p.debt)), el('small', {}, say(m + '-01', { month: 'short' })));
    })));
}

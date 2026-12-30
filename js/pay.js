// Money: what each pay has to cover, the month as a calendar, six months as a graph, and what came and went.
let month = today.slice(0, 7), payDay = null; // the month on show, and the day picked in it

const moveMonth = (m, n) => { const d = day(m + '-01'); d.setMonth(d.getMonth() + n); return iso(d).slice(0, 7); };
const brief = n => n >= 1000 ? (Math.round(n / 100) / 10).toLocaleString('en-CA') + 'k' : String(Math.round(n));
const away = date => { const n = between(today, date); return n === 0 ? 'today' : n > 0 ? n + 'd' : -n + 'd late'; };
const urgent = x => isMoney(x.d) && !x.d.income && between(today, x.date) <= 3;
const openComing = d => d.once ? editOnce(d.id) : editUpcoming(store, debts, d);
const total = list => list.reduce((n, x) => n + (x.amount || 0), 0);

// What everyday things cost you a day, from the last 60 days in your bank files. Rent, bills and debts have their own dates.
function everyday() {
  const all = books().filter(l => !l.entry), newest = all[0]?.date, from = newest && [shift(newest, -59), all.at(-1).date].sort()[1];
  return newest ? Math.max(0, -total(all.filter(l => l.date >= from && !COMES_IN[l.cat] && !['move', 'home', 'bills', 'debt'].includes(l.cat))) / (between(from, newest) + 1)) : 0;
}

// One pay as a bar: each thing it covers takes its share, and what it can't cover runs past the line.
function payBlock(g) {
  const pay = total(g.pays), all = Math.max(pay, g.out) || 1, p = g.pays[0], usual = p && Math.round(everyday() * between(p.date, nextTime(p.d, p.date) || shift(p.date, 14)) / 10) * 10, bar = el('div', { class: 'fuel' + (p && g.left < 0 ? ' over' : ''), 'aria-hidden': 'true' });
  for (const x of g.items) if (isMoney(x.d)) { const i = el('i', { class: kindOf(x.d) }); i.style.width = 100 * x.amount / all + '%'; bar.append(i); }
  if (usual && g.left > 0) { const i = el('i', { class: 'usual' }); i.style.width = 100 * Math.min(usual, g.left) / all + '%'; bar.append(i); }
  if (p && g.left < 0) { const past = el('u'); past.style.left = 100 * pay / all + '%'; bar.append(past); }
  return el('div', { class: 'pay' },
    el('div', { class: 'pay-top' },
      p ? el('button', { type: 'button', class: 'pay-day', onclick: () => openComing(p.d), 'aria-label': `${p.d.name}, ${money(pay)}, ${say(p.date, { month: 'long', day: 'numeric' })}` },
        el('b', {}, say(p.date, { month: 'short', day: 'numeric' })), el('em', {}, away(p.date)), el('span', { class: 'key in' }, money(pay)))
        : el('span', { class: 'pay-day' }, el('b', {}, 'Before payday')),
      g.out > 0 && el('strong', { class: p && g.left < 0 && 'short' }, !p ? money(g.out) + ' to pay' : g.left < 0 ? money(-g.left) + ' short' : money(g.left) + ' left')),
    bar, (g.items.length > 0 || usual > 0) && el('div', { class: 'dues' }, ...g.items.map(x => el('button', { type: 'button', class: 'due' + (urgent(x) ? ' soon' : ''), title: x.d.note || null, onclick: () => openComing(x.d),
      'aria-label': `${x.d.name}${isMoney(x.d) ? ', ' + money(x.amount) : ''}, ${countdown(x.date)}` },
    el('span', { class: 'key ' + kindOf(x.d) }, x.d.name), isMoney(x.d) && el('b', {}, money(x.amount)), el('em', {}, away(x.date)))),
    usual > 0 && el('button', { type: 'button', class: 'due usual', title: 'What you usually spend until the next pay. Rent, bills and debts are not in it.', onclick: () => openSpending({}, isYear(period || '') ? undefined : period) }, el('span', { class: 'key' }, 'Everyday'), el('b', {}, '~' + money(usual)))));
}
function drawPays(node, count) {
  const groups = paychecks(coming, today, count);
  fill(node, groups.length ? groups.map(payBlock) : el('button', { type: 'button', class: 'more-tasks', onclick: () => editUpcoming(store, debts) }, icon('plus'), ' Payday or bill'));
}

// One line of the list: something to come, or something logged
const comingLine = x => el('button', { type: 'button', class: 'r' + (urgent(x) ? ' soon' : ''), onclick: () => openComing(x.d) },
  el('span', { class: 'key plan ' + kindOf(x.d) }, x.d.name, x.d.note && el('small', {}, x.d.note)), el('em', {}, `${x.d.about ? '~' : ''}${say(x.date, { month: 'short', day: 'numeric' })}`), el('b', {}, isMoney(x.d) ? (x.d.income ? '+' : '−') + money(x.amount) : ''));
const sumOf = list => list.reduce((s, x) => { const k = x.kind || kindOf(x.d); if (k in s) s[k] += x.amount; return s; }, { in: 0, out: 0, debt: 0 });
// What really came and went, out of the books: {line, date, kind, amount}
const flowOf = l => { const kind = COMES_IN[l.cat] ? 'in' : l.cat === 'debt' ? 'debt' : 'out'; return { line: l, date: l.date, kind, amount: kind === 'in' ? l.amount : -l.amount }; };
const loggedIn = m => books().filter(l => l.month === m && l.cat !== 'move').map(flowOf);
function plannedIn(m) {
  const now = today.slice(0, 7);
  return m < now ? [] : m === now ? dueFrom(coming, today, m + '-31') : timesDue(coming, m + '-01', m + '-31');
}

function drawMoney() {
  const now = today.slice(0, 7), log = loggedIn(month), plan = plannedIn(month), s = sumOf(log), p = sumOf(plan), end = s.in + p.in - s.out - p.out - s.debt - p.debt;
  $('month-name').textContent = say(month + '-01', { month: 'long', year: month.slice(0, 4) === today.slice(0, 4) ? undefined : 'numeric' });
  $('month-next').disabled = month >= moveMonth(now, 24); $('month-now').hidden = month === now && !payDay;
  const box = (kind, name, what) => el('button', { type: 'button', id: 'sum-' + kind, disabled: !log.length, title: 'See it in Spending', onclick: () => openSpending(what, month) },
    el('span', { class: 'key ' + kind }, name), el('b', {}, money(s[kind])), p[kind] > 0 && el('small', {}, '+' + money(p[kind])));
  fill($('sums'), box('in', 'In', { cat: 'came' }), box('out', 'Out'), box('debt', 'Debt', { cat: 'debt' }),
    el('p', { class: end < 0 && 'short' }, el('span', {}, month < now ? 'Left' : 'By month end'), el('b', {}, money(end))));
  drawCalendar(log, plan);
  drawList(log, plan);
  drawSix(now);
}

// Each day holds what came in, went out and paid off debt: solid once it happened, outlined while still to come.
function drawCalendar(log, plan) {
  const first = month + '-01', length = new Date(+month.slice(0, 4), +month.slice(5), 0).getDate(), room = 3;
  fill($('month'), Array.from({ length }, (_, i) => {
    const date = month + '-' + String(i + 1).padStart(2, '0');
    const all = [...['in', 'out', 'debt'].flatMap(kind => {
      const some = log.filter(x => x.date === date && x.kind === kind), sum = total(some);
      return Math.abs(sum) < .5 ? [] : [{ kind, amount: sum, name: some.length > 1 ? plural(some.length, 'line') : titleOf(some[0].line), done: true }];
    }),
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
  $('list-name').textContent = payDay ? say(payDay, { weekday: 'long', month: 'short', day: 'numeric' }) : month === now ? 'What each pay covers' : month < now ? 'What came and went' : 'Planned';
  // The big things one by one. Everyday spending is one line that opens the spending screen.
  const real = payDay ? log : log.filter(x => !x.line.back && !x.line.bounced), big = payDay ? log : real.filter(x => x.kind !== 'out' || x.line.entry || x.line.cat === 'home' || x.line.cat === 'bills'), rest = real.filter(x => !big.includes(x));
  const past = [...big.map(x => lineRow(x.line)), rest.length > 0 && el('button', { type: 'button', class: 'r', id: 'the-rest', onclick: () => openSpending({}, month) },
    el('span', { class: 'key out' }, 'Everything else', el('small', {}, 'See it in Spending')), el('em', {}, plural(rest.length, 'line')), el('b', {}, exact(-total(rest))))].filter(Boolean), none = el('p', { class: 'empty' }, 'Nothing here.');
  const current = !payDay && month === now; // the pays on top, and what happened under them
  $('log-box').hidden = !current;
  if (current) { drawPays($('list'), 3); fill($('log'), past.length ? past : none); }
  else fill($('list'), plan.map(comingLine), past, !plan.length && !past.length && none);
}

// Six months side by side: money in on the left, out and debt payments stacked on the right. Outlines are planned.
function drawSix(now) {
  const oldest = books().at(-1)?.month || now, back = moveMonth(now, -2), start = month < now ? moveMonth(month, -1) : oldest < now && oldest > back ? oldest : oldest <= back ? back : now;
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

// Where the money goes: a month or a year as one beam that splits into everything it was spent on.
// Everything on it comes from the books in js/books.js. This file also loads your bank files.
let period = null;                       // what's on show: a month like '2026-12' or a year like '2026'
const NOTHING = { account: null, cat: null, place: null, debt: null, find: '' }; // cat can also be 'came': everything that came in
let only = { ...NOTHING }, listAll = false;

const exact = n => (n < 0 ? '−$' : '$') + Math.abs(n).toLocaleString('en-CA', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const colourOf = cat => cat === 'debt' || cat === 'borrow' ? 'debt' : cat === 'kept' || COMES_IN[cat] ? 'in' : cat === 'move' ? 'other' : 'out';
const isYear = p => p.length === 4;
const nameOf = p => isYear(p) ? p : say(p + '-01', { month: 'long', year: p.slice(0, 4) === today.slice(0, 4) ? undefined : 'numeric' });
const startOf = p => isYear(p) ? p + '-01-01' : p + '-01';
const endOf = p => isYear(p) ? p + '-12-31' : p + '-' + new Date(+p.slice(0, 4), +p.slice(5), 0).getDate();
const beforeThat = p => isYear(p) ? String(p - 1) : moveMonth(p, -1);

const accountCalled = a => inside.names?.[a] || a;

function sumUp(list) {
  const s = { in: 0, out: 0, borrowed: 0, cats: {} };
  for (const l of list) if (COMES_IN[l.cat]) { s.in += l.amount; if (l.cat === 'borrow') s.borrowed += l.amount; } else if (l.cat !== 'move') { s.out -= l.amount; s.cats[l.cat] = (s.cats[l.cat] || 0) - l.amount; }
  // More came back than went out, like one big refund: that's money in
  for (const c in s.cats) if (s.cats[c] < 0) { s.in -= s.cats[c]; s.out -= s.cats[c]; delete s.cats[c]; }
  return s;
}

function drawSpending() {
  const every = books(), months = [...new Set(every.map(l => l.month))].sort(), some = months.length > 0;
  $('sp-empty').hidden = some; $('sp-full').hidden = !some; $('sp-back').hidden = $('sp-next').hidden = !some;
  if (!some) { $('sp-month').textContent = 'Spending'; $('sp-now').hidden = true; return; }
  if (!period || !months.some(m => m.startsWith(period))) period = months.at(-1);
  const newest = (every.find(l => !l.entry) || every[0]).date, oldest = every.at(-1).date, from = startOf(period), to = endOf(period), before = beforeThat(period);
  drawAccounts(every);
  const all = only.account ? every.filter(l => l.account === only.account) : every, here = all.filter(l => l.date.startsWith(period + '-'));
  // While it's still running it's held against the same days of the one before. That one has to be there from its start.
  const running = newest < to && newest >= from, day = running ? newest.slice(period.length) : '-99', fair = oldest <= shift(startOf(before), isYear(period) ? 12 : 4);
  const past = fair ? all.filter(l => l.date.startsWith(before + '-')) : [], then = past.filter(l => l.date.slice(period.length) <= day);
  const s = sumUp(here), was = then.length ? sumUp(then) : null, left = s.in - s.out, days = between(oldest > from ? oldest : from, running ? newest : to) + 1;
  $('sp-month').textContent = nameOf(period);
  const steps = isYear(period) ? [...new Set(months.map(m => m.slice(0, 4)))] : months;
  $('sp-back').disabled = period <= steps[0]; $('sp-next').disabled = period >= steps.at(-1); $('sp-now').hidden = period === months.at(-1);
  const box = (name, n, kind, bad) => el('p', { class: bad && 'short' }, el('span', { class: kind && 'key ' + kind }, name), el('b', {}, money(n)));
  const cameIn = el('button', { type: 'button', id: 'sp-in', 'aria-pressed': String(only.cat === 'came'), title: 'See who from', onclick: () => { only = { ...only, cat: only.cat === 'came' ? null : 'came', place: null }; listAll = false; draw(); } },
    el('span', { class: 'key in' }, 'In'), el('b', {}, money(s.in)), s.borrowed > 0 && el('small', {}, money(s.borrowed) + ' borrowed'));
  // Moving money between your own accounts isn't spending. Looking at one account, it's shown as what it is.
  const moved = only.account ? here.reduce((n, l) => n + (l.cat === 'move' ? l.amount : 0), 0) : 0;
  fill($('sp-sums'), cameIn, box('Out', s.out, 'out'),
    !only.account ? box(left < 0 ? 'Over' : 'Kept', Math.abs(left), null, left < 0) : box(CARD.test(only.account) ? 'Paid off' : moved < 0 ? 'Moved out' : 'Moved in', Math.abs(moved), 'other'), box('A day', s.out / days));
  if (moved < 0) { s.out -= moved; s.cats.move = -moved; } else s.in += moved;
  drawBars(all, months);
  drawFlow(s, was, before);
  drawPace(here, past, before, running && newest);
  drawPlaces(here);
  drawRepeats(all);
  drawLinesOf(all, here);
}

// Every account with what was on it at the last statement. Tap one to see only that one.
function drawAccounts(every) {
  const list = statementList(inside.loaded), names = [...new Set([...every.map(l => l.account), ...list.map(s => s.account)])].sort((a, b) => CARD.test(a) - CARD.test(b) || (a < b ? -1 : 1));
  $('sp-accounts').hidden = names.length < 2;
  if (only.account && !names.includes(only.account)) only.account = null;
  const pick = a => () => { only = { ...only, account: only.account === a ? null : a, cat: null, place: null }; listAll = false; draw(); };
  fill($('sp-accounts'), el('button', { type: 'button', id: 'acct-all', class: 'acct', 'aria-pressed': String(!only.account), onclick: pick(null) }, el('span', {}, 'All'), el('b', {}, String(names.length)), el('small', {}, 'accounts')),
    ...names.map((a, i) => {
      const mine = list.filter(s => s.account === a), last = mine.map(s => s.to).sort().at(-1), sum = mine.filter(s => s.to === last).reduce((n, s) => n + s.closing, 0) / 100, card = CARD.test(a);
      return el('button', { type: 'button', id: 'acct-' + i, class: 'acct', 'aria-pressed': String(only.account === a), title: only.account === a ? 'Show all again' : null, onclick: pick(a) },
        el('span', {}, accountCalled(a)), el('b', {}, last ? money(sum) : '–'), el('small', {}, last ? (card && sum > 0 ? 'owed, ' : '') + say(last, { month: 'short', day: 'numeric' }) : 'no statement'));
    }), only.account && el('button', { type: 'button', class: 'ico', id: 'acct-name', 'aria-label': 'Rename this account', title: 'Rename this account', onclick: renameAccount }, icon('edit')));
}
function renameAccount() {
  const a = only.account;
  openForm({ title: accountCalled(a), body: [field('acct-new', 'Name', { value: accountCalled(a), maxlength: 24 })], save: async () => {
    const name = $('acct-new').value.trim(), { id, ...row } = inside, { [a]: _, ...names } = row.names || {};
    if (!name) return 'Give it a name.';
    await store.set('spending', 'statements', { loaded: {}, ...row, names: name === a ? names : { ...names, [a]: name } });
  } });
}

// The year as twelve bars: what went out, with a line for what came in. Tap one to open that month, or the year for all of it.
function drawBars(all, months) {
  const year = period.slice(0, 4), sums = Array.from({ length: 12 }, (_, i) => year + '-' + String(i + 1).padStart(2, '0')).map(m => ({ m, ...(months.includes(m) ? sumUp(all.filter(l => l.month === m)) : {}) }));
  const high = Math.max(1, ...sums.flatMap(s => [s.in || 0, s.out || 0])), open = p => () => { period = p; only.place = null; listAll = false; draw(); };
  fill($('sp-bars'), el('button', { type: 'button', id: 'bar-year', class: 'year', 'aria-pressed': String(isYear(period)), 'aria-label': `All of ${year}`, onclick: open(year) }, year),
    ...sums.map(s => {
      const bar = el('i', {}), line = s.in > 0 && el('u', {});
      if (s.out > 0) bar.style.height = 100 * s.out / high + '%';
      if (line) line.style.bottom = 100 * s.in / high + '%';
      return el('button', { type: 'button', id: 'bar-' + s.m, class: 'mo', disabled: s.out == null, 'aria-pressed': String(period === s.m), 'aria-label': nameOf(s.m) + (s.out == null ? ', nothing loaded' : `, ${money(s.out)} out, ${money(s.in)} in`), title: s.out == null ? null : `${money(s.out)} out, ${money(s.in)} in`, onclick: open(s.m) },
        el('span', {}, bar, line), el('small', {}, say(s.m + '-01', { month: 'short' })[0]));
    }));
}

// The beam: what came in on the left, one branch for each thing it went to. The amber end wasn't covered by what came in.
const ROW = 42;
function drawFlow(s, was, before) {
  const rows = Object.entries(s.cats).filter(([, n]) => n >= .5).sort((a, b) => b[1] - a[1]).map(([id, n]) => ({ id, n, name: CATEGORIES[id] })), kept = s.in - s.out;
  if (kept >= .5) rows.push({ id: 'kept', n: kept, name: 'Kept' });
  const box = $('flow'), whole = rows.reduce((sum, r) => sum + r.n, 0) || 1, H = rows.length * ROW, room = box.clientWidth, W = Math.round(room * (room > 560 ? .4 : room < 330 ? .24 : .31));
  box.style.setProperty('--art', W + 'px'); box.classList.toggle('roomy', room > 560);
  const k = Math.min((H - 6) / whole, (ROW - 9) / Math.max(1, ...rows.map(r => r.n))), top = (H - whole * k) / 2, at = 9, bend = at + (W - at) * .52;
  let y = top;
  const art = rows.map((r, i) => {
    const t = Math.max(1.5, r.n * k), a = y, b = i * ROW + ROW / 2 - t / 2, off = only.cat && only.cat !== r.id ? ' off' : '';
    y += r.n * k;
    const mid = `M${at} ${a + t / 2}C${bend} ${a + t / 2} ${bend} ${b + t / 2} ${W} ${b + t / 2}`, beat = svg('path', { class: 'pulse', d: mid, pathLength: 100 });
    beat.style.animationDuration = 2 + i * .35 + 's';
    return svg('g', { class: colourOf(r.id) + off }, svg('path', { d: `M${at} ${a}C${bend} ${a} ${bend} ${b} ${W} ${b}V${b + t}C${bend} ${b + t} ${bend} ${a + t} ${at} ${a + t}Z` }), t > 3 && beat);
  });
  const covered = Math.min(1, s.in / whole) * whole * k;
  fill(box, svg('svg', { width: W, height: H, viewBox: `0 0 ${W} ${H}`, 'aria-hidden': 'true' }, ...art,
    covered > 0 && svg('rect', { class: 'source', x: 0, y: top, width: 6, height: covered }), whole * k - covered > .5 && svg('rect', { class: 'beyond', x: 0, y: top + covered, width: 6, height: whole * k - covered })),
  el('div', { class: 'flow-rows' }, ...rows.map(r => {
    const change = was && r.id !== 'kept' ? r.n - (was.cats[r.id] || 0) : 0;
    return el('button', { type: 'button', id: 'cat-' + r.id, disabled: r.id === 'kept', 'aria-pressed': String(only.cat === r.id), onclick: () => { only = { ...only, cat: only.cat === r.id ? null : r.id, place: null }; listAll = false; draw(); },
      'aria-label': `${r.name}, ${money(r.n)}` + (Math.abs(change) >= 1 ? `, ${money(Math.abs(change))} ${change > 0 ? 'more' : 'less'} than in ${nameOf(before)}` : '') },
    el('span', { class: 'key ' + colourOf(r.id) }, r.name), Math.abs(change) >= 1 ? el('em', { class: change > 0 !== (r.id === 'debt') ? 'more' : 'less', title: `Against the same days of ${nameOf(before)}` }, (change > 0 ? '▲' : '▼') + money(Math.abs(change))) : el('em'),
    el('small', {}, r.n / whole < .01 ? '<1%' : Math.round(100 * r.n / whole) + '%'), el('b', {}, money(r.n)));
  })));
}

// Spending day by day, added up, against the month or year before
function drawPace(here, past, before, newest) { // newest: the last day there is, while the period is still running
  const cost = l => COMES_IN[l.cat] || l.cat === 'move' ? 0 : -l.amount, year = isYear(period), N = year ? 366 : 31, spot = (date, p) => year ? between(startOf(p), date) + 1 : +date.slice(8);
  const run = (list, p, to) => { const out = Array(to + 1).fill(0); for (const l of list) out[Math.min(to, spot(l.date, p))] += cost(l); for (let i = 1; i <= to; i++) out[i] += out[i - 1]; return out; };
  const now = run(here, period, spot(newest || endOf(period), period)), then = past.length ? run(past, before, spot(endOf(before), before)) : null, D = now.length - 1;
  const box = $('pace'), W = box.clientWidth, H = 116, high = Math.max(...now, ...(then || [1])) || 1, x = d => (d / N * W).toFixed(1), yy = n => (H - n / high * (H - 8)).toFixed(1);
  const path = a => a.map((n, d) => (d ? 'L' : 'M') + x(d) + ' ' + yy(n)).join('');
  const word = $('pace-say'), gap = then && now[D] - then[Math.min(D, then.length - 1)], name = nameOf(before);
  const rest = () => { word.className = gap >= 1 ? 'short' : ''; word.textContent = !then ? `${money(now[D])} so far` : Math.abs(gap) < 1 ? `Same as ${name} by this day` : `${money(Math.abs(gap))} ${gap > 0 ? 'more' : 'less'} than ${name}` + (newest ? ' by this day' : ''); };
  fill($('pace-name'), el('span', { class: 'run now' }, nameOf(period), el('b', {}, money(now[D]))), then && el('span', { class: 'run then' }, name, el('b', {}, money(then.at(-1)))));
  const mark = svg('line', { class: 'mark', y1: 0, y2: H, x1: 0, x2: 0 });
  fill(box, svg('svg', { width: W, height: H + 1, viewBox: `0 0 ${W} ${H + 1}`, role: 'img', 'aria-label': `${nameOf(period)}: ${money(now[D])} spent` + (then ? `. ${name}: ${money(then.at(-1))} in all` : '') },
    svg('path', { class: 'base', d: `M0 ${H}H${W}` }), svg('path', { class: 'under', d: path(now) + `L${x(D)} ${H}L0 ${H}Z` }), then && svg('path', { class: 'then', d: path(then) }), svg('path', { class: 'now', d: path(now) }),
    svg('circle', { cx: x(D), cy: yy(now[D]), r: 4 }), mark));
  rest();
  box.onpointermove = box.onpointerdown = e => {
    const r = box.getBoundingClientRect(), d = Math.min(N, Math.max(1, Math.round((e.clientX - r.left) / r.width * N)));
    mark.setAttribute('x1', x(d)); mark.setAttribute('x2', x(d)); mark.style.opacity = 1;
    word.className = ''; word.textContent = (year ? say(shift(startOf(period), d - 1), { month: 'short', day: 'numeric' }) : 'Day ' + d) + ': ' + [d <= D && money(now[d]), then && d < then.length && `${money(then[d])} in ${name}`].filter(Boolean).join(', ');
  };
  box.onpointerleave = () => { mark.style.opacity = 0; rest(); };
}

const fits = l => !only.cat || l.cat === only.cat || (only.cat === 'came' && COMES_IN[l.cat]);
const catName = c => c === 'came' ? 'Money in' : CATEGORIES[c];
const debtOf = id => id && debts.find(d => d.id === id);
// Under a debt payment: which debt, and what's left of it
const debtSays = (l, name) => { const d = debtOf(l.debt); return !d ? 'Which debt?' : (d.name.toUpperCase() === name ? '' : d.name + ', ') + (d.owed === 0 ? 'paid off' : d.owed > 0 ? money(d.owed) + ' left' : 'amount not set'); };
function drawPlaces(here) {
  const by = {}, came = only.cat === 'came' || COMES_IN[only.cat], sign = came ? 1 : -1;
  for (const l of here) if (only.cat ? fits(l) : !COMES_IN[l.cat] && l.cat !== 'move') { const p = by[l.place] ||= { place: l.place, n: 0, times: 0, cat: l.cat, debt: l.debt }; p.n += sign * l.amount; p.times += l.amount * sign > 0 ? 1 : l.bounced ? -1 : 0; }
  const top = Object.values(by).filter(p => p.n > 0).sort((a, b) => b.n - a.n).slice(0, 8);
  $('places-name').textContent = only.cat ? catName(only.cat) : 'Top places';
  fill($('places'), top.length ? top.map(p => el('button', { type: 'button', class: 'r', 'aria-pressed': String(only.place === p.place), onclick: () => { only = { ...only, place: only.place === p.place ? null : p.place }; listAll = false; draw(); } },
    el('span', { class: 'key ' + colourOf(p.cat) }, showName(p.place), colourOf(p.cat) === 'debt' && el('small', { class: !debtOf(p.debt) && 'ask' }, debtSays(p, p.place))), el('em', {}, p.times > 1 && p.times + '×'), el('b', {}, money(p.n)))) : el('p', { class: 'empty' }, 'Nothing here.'));
}

// Charges that come back: about the same amount, at the same place, every week, two weeks or month.
function findRepeats(all) {
  const by = {}, newest = all[0]?.date, since = newest && shift(newest, -400); // prices go up, so older ones don't count
  for (const l of all) if (l.date >= since && l.amount < 0 && !l.back && !l.entry && !['move', 'cash', 'fees'].includes(l.cat)) (by[l.place] ||= []).push(l);
  const middle = a => [...a].sort((x, y) => x - y)[a.length >> 1];
  return Object.values(by).flatMap(list => {
    if (list.length < 2) return [];
    const usual = middle(list.map(l => -l.amount)), same = list.filter(l => Math.abs(-l.amount - usual) <= Math.max(1.5, usual * .1)); // newest first
    if (same.length < 2 || same.length < list.length * .7) return [];
    const gaps = same.slice(1).map((l, i) => between(l.date, same[i].date)), gap = middle(gaps);
    const every = gap >= 26 && gap <= 35 ? 'month' : gap >= 12 && gap <= 17 ? '2 weeks' : gap >= 6 && gap <= 8 && same.length > 3 ? 'week' : null;
    if (!every || gaps.some(g => Math.abs(g - gap) > gap * .35 + 2) || between(same[0].date, newest) > gap * 1.6) return [];
    return [{ place: same[0].place, cat: same[0].cat, n: -same[0].amount, every, next: shift(same[0].date, gap), monthly: -same[0].amount * { month: 1, '2 weeks': 26 / 12, week: 52 / 12 }[every] }];
  }).sort((a, b) => b.monthly - a.monthly);
}
function drawRepeats(all) {
  const list = findRepeats(all);
  $('repeats-box').hidden = !list.length;
  fill($('repeats-name'), 'Keeps coming back', el('b', {}, money(list.reduce((n, r) => n + r.monthly, 0)) + ' a month'));
  fill($('repeats'), list.slice(0, 8).map(r => el('button', { type: 'button', class: 'r', title: 'Next around ' + say(r.next, { month: 'long', day: 'numeric' }), onclick: () => { only = { ...only, cat: null, place: null, find: showName(r.place) }; $('sp-find').value = only.find; listAll = false; draw(); $('sp-list-name').scrollIntoView({ block: 'center' }); } },
    el('span', { class: 'key ' + colourOf(r.cat) }, showName(r.place)), el('em', {}, 'every ' + r.every), el('b', {}, money(r.n)))));
}

function drawLinesOf(all, here) {
  const find = only.find.trim().toUpperCase(), wide = find || only.debt, from = !wide ? here : all.filter(l => (!only.debt || l.debt === only.debt) && (!find || `${l.place} ${l.text} ${l.how} ${CATEGORIES[l.cat]} ${debtOf(l.debt)?.name || ''} ${Math.abs(l.amount)}`.toUpperCase().includes(find)));
  const list = from.filter(l => fits(l) && (!only.place || l.place === only.place)), shown = listAll ? list : list.slice(0, 40);
  $('sp-list-name').textContent = [wide ? 'Every month' : nameOf(period), only.account && accountCalled(only.account), only.debt && debtOf(only.debt)?.name, only.cat && catName(only.cat), only.place && showName(only.place), plural(list.length, 'line')].filter(Boolean).join(', ');
  $('sp-clear').hidden = !only.cat && !only.place && !wide;
  fill($('sp-list'), shown.map(lineRow), !list.length && el('p', { class: 'empty' }, 'Nothing here.'), list.length > shown.length && el('button', { type: 'button', class: 'wide', onclick: () => { listAll = true; draw(); } }, `Show all ${list.length}`));
}
// One line of the books. The money and debts screens use it too. What you typed yourself stays as you typed it.
const titleOf = l => l.entry ? l.text : showName(l.place);
function lineRow(l) {
  const owes = colourOf(l.cat) === 'debt', debt = debtOf(l.debt), fine = l.entry || l.back || l.bounced, ask = l.cat === 'other' || (owes && !debt && !fine);
  const what = CATEGORIES[l.cat] + (!owes ? '' : debt ? (debt.name.toUpperCase() === l.place ? '' : ', ' + debt.name) : fine ? '' : ', which debt?');
  return el('button', { type: 'button', class: 'r', onclick: () => editLine(l) },
    el('span', { class: 'key ' + colourOf(l.cat) }, titleOf(l), el('small', {}, el('i', { class: ask && 'ask' }, what), l.bounced || l.back ? ', bounced' : '', l.entry ? ', logged' : only.account ? '' : ', ' + accountCalled(l.account))),
    el('em', {}, say(l.date, { month: 'short', day: 'numeric' })), el('b', {}, (l.amount > 0 ? '+' : '') + exact(l.amount)));
}

// Other screens open this one at what they're about: openSpending({debt: 'd1'}) or openSpending({cat: 'debt'}, '2026-12')
let landing = null;
function openSpending(what = {}, when = period) {
  only = { ...NOTHING, ...what }; period = when; listAll = false; $('sp-find').value = '';
  landing = what.debt || what.place || what.find ? 'sp-list-name' : null;
  if (view !== 'spending') { location.hash = 'spending'; return; }
  draw(); land();
}
function land() { if (landing) $(landing).scrollIntoView({ block: 'start' }); landing = null; }

// Tap a line to say what it was for. Usually that goes for the whole place, past and future.
function editLine(l) {
  if (l.entry) return editMoney(store, debts, l.entry);
  const name = showName(l.place), title = name.toUpperCase(), came = l.amount > 0, same = books().filter(x => x.place === l.place && !x.entry).length;
  const spent = Object.keys(CATEGORIES).filter(c => !COMES_IN[c] && c !== 'move'), offer = came ? ['pay', 'in', 'borrow', 'move', ...spent.filter(c => c !== 'debt' || l.cat === c)] : [...spent, 'move'];
  // The debt it's linked to, or one with the same name
  const alike = debts.find(d => d.name.length > 2 && (title.includes(d.name.toUpperCase()) || d.name.toUpperCase().includes(title))), said = l.debt || (picks[l.place] === 'debt' && 'none') || alike?.id;
  const cats = choice('line-cat', 'What was it for', offer.map(c => [c, CATEGORIES[c]]), l.cat);
  const which = choice('line-debt', came ? 'Added to which debt' : 'Which debt', [...debts.map(d => [d.id, d.name]), ['new', 'A new one'], ['none', 'Not on my list']], said);
  const fresh = el('div', { class: 'two' }, field('line-new', 'Name of the debt', { value: name, maxlength: 60 }), field('line-owed', 'You owe now ($)', { inputmode: 'decimal' }));
  const every = el('label', { class: 'chip' }, el('input', { type: 'checkbox', id: 'line-every', checked: true }), el('span', {}, same > 1 ? `Every ${name} (${same})` : `Every ${name}`));
  const sort = () => { which.hidden = !['debt', 'borrow'].includes(picked('line-cat')); fresh.hidden = which.hidden || picked('line-debt') !== 'new'; };
  cats.onchange = which.onchange = sort;
  openForm({
    title: name,
    body: [
      el('p', { class: 'hint' }, `${exact(Math.abs(l.amount))} ${came ? 'in' : 'out'}, ${say(l.date, { weekday: 'long', month: 'long', day: 'numeric' })}, ${accountCalled(l.account)}. The bank wrote: ${[l.how, l.text].filter(Boolean).join(', ')}`),
      cats, which, fresh, el('div', { class: 'chips' }, every),
      el('details', {}, el('summary', {}, 'Change the name'), field('line-name', 'Name', { value: name, maxlength: 40 }, 'Two names for the same person? Give both the same one.'))],
    save: () => sortLine(l, title, said)
  });
  sort();
}

// Puts a place under another name. Its own name brings it back.
function called(rules, l, name) {
  const next = { ...rules }, had = next[l.place];
  if (name === l.raw) { delete next[name]; return next; }
  if (next[name]?.startsWith('=')) delete next[name]; // the new name leads, so it can't point at another
  next[l.place] = '=' + name;
  if (had && !next[name]) next[name] = had;
  return next;
}
const pickFor = (x, said) => { const y = [...x]; y[5] = said; return y; };
async function sortLine(l, title, first) {
  const cat = picked('line-cat'), owes = cat === 'debt' || cat === 'borrow', every = $('line-every').checked, name = $('line-name').value.trim().toUpperCase() || title;
  let id = owes ? picked('line-debt') : null;
  // A name that's here already brings its own category, unless you picked another one
  const joins = name !== title && books().some(x => x.place === name), brings = joins && cat === l.cat && id === (owes ? first || null : null);
  if (owes && !id && !brings) return 'Pick which debt.';
  if (id === 'new') {
    const owed = amount($('line-owed').value), label = $('line-new').value.trim();
    if (!label) return 'Give the debt a name.';
    if (owed == null || Number.isNaN(owed)) return 'Enter what you owe now, like 600.';
    await store.set('debts', id = 'd' + Date.now(), { name: label, note: '', group: 'mine', order: Date.now(), owed, start: owed, asOf: today });
  } else if (id) { const d = savedDebts.find(x => x.id === id); if (d?.owed != null && !d.asOf) await store.merge('debts', id, { asOf: today }); }

  const said = !owes ? cat : id === 'none' ? 'debt' : 'debt:' + id, old = { ...picks }, items = bank[l.month], was = items[l.i][5] || null, own = brings ? was : every ? null : said;
  const place = name === title ? l.place : name, rules = name === title ? { ...picks } : called(picks, l, name);
  if (every && !brings) rules[place] = said;
  if (was !== own) await store.set('spending', l.month, { items: items.map((x, i) => (i === l.i ? pickFor(x, own) : x)) });
  if (JSON.stringify(rules) !== JSON.stringify(old)) await store.set('spending', 'rules', rules);

  const undo = async () => {
    await store.set('spending', 'rules', old);
    if (was !== own) await store.set('spending', l.month, { items });
  };
  if (brings) {
    const x = books().find(x => !x.entry && x.month === l.month && x.i === l.i), to = debtOf(x.debt);
    return void toast(`${showName(l.place)} and ${showName(place)} are one now, under ${CATEGORIES[x.cat]}${to ? ', ' + to.name : ''}.`, undo);
  }
  const d = id && id !== 'none' && debtOf(id), who = every ? showName(place) : 'This one', mine = d ? books().filter(x => x.debt === id && (every ? x.place === place : x.month === l.month && x.i === l.i)) : [];
  const counted = d && d.asOf ? mine.filter(x => x.date > d.asOf) : [];
  toast(!d ? `${who} is ${CATEGORIES[cat]}${every ? ' from now on' : ''}.` : `${who} goes to ${d.name}. ` + (counted.length ? `It's at ${money(d.owed)} now.` : d.asOf ? `Its balance is from ${say(d.asOf, { month: 'long', day: 'numeric' })}, so only payments after that change it.` : 'Give it an amount and payments will lower it.'), undo);
}

// ---- loading files: PDF statements and CSV files, as many at once as you like ----
let loading = false;
async function loadFiles(found) {
  if (loading || !loaded()) return;
  const isPdf = f => /\.pdf$/i.test(f.name) || f.type === 'application/pdf', files = found.filter(f => isPdf(f) || /\.(csv|txt)$/i.test(f.name) || /^text\//.test(f.type));
  if (!files.length) return found.length && toast('Dash reads PDF statements and CSV files.');
  loading = true; document.body.classList.add('loading');
  const statements = [], csv = [], no = [];
  let left = 0;
  try {
    if (files.some(isPdf)) try { await openReader(); } catch { return toast('The PDF reader did not load. Check your connection and try again.'); }
    for (const [i, f] of files.entries()) {
      if (files.length > 1 || isPdf(f)) busy(`Reading ${i + 1} of ${files.length}`);
      try {
        if (isPdf(f)) {
          const got = readStatements(await readPdf(new Uint8Array(await f.arrayBuffer())));
          if (!got.length) no.push([f.name, 'not an RBC account or card statement']);
          for (const s of got) if (s.usd) no.push([f.name, 'in US dollars']); else if (s.off) no.push([f.name, `${exact(s.off / 100)} off from its own total`]); else statements.push(s);
        } else {
          const got = readBankFile(await f.text());
          if (got) { csv.push(got.lines); left += got.left; } else no.push([f.name, 'no transactions found']);
        }
      } catch (e) { no.push([f.name, e?.name === 'PasswordException' ? 'locked with a password' : 'could not be opened']); }
    }
    const before = { bank, inside }, next = addFiles(bank, inside, statements, csv), months = Object.keys(next.months).sort();
    const rows = Object.fromEntries(months.map(m => [m, { items: next.months[m] }]));
    if (next.fresh.length || next.renamed || Object.keys(next.accounts).length > Object.keys(inside.accounts || {}).length) rows.statements = { loaded: next.loaded, accounts: next.accounts, names: inside.names || {} };
    busy('Saving');
    if (Object.keys(rows).length) await store.setMany('spending', rows); // all of it or nothing
    const carried = Object.keys(rows).length ? await carryOver() : null;
    const undo = carried && (async () => {
      await carried.undo();
      const back = {}, gone = [];
      for (const m of months) before.bank[m] ? back[m] = { items: before.bank[m] } : gone.push(m);
      if (rows.statements) { const { id, ...row } = before.inside; row.loaded ? back.statements = row : gone.push('statements'); }
      if (Object.keys(back).length) await store.setMany('spending', back);
      if (gone.length) await store.removeMany('spending', gone);
    });
    if (next.added) { period = months.at(-1); only = { ...NOTHING }; $('sp-find').value = ''; }
    if ((statements.length || csv.length) && view !== 'spending') await new Promise(done => { addEventListener('hashchange', done, { once: true }); location.hash = 'spending'; });
    report({ ...next, months, statements, csv, no, left, undo, said: carried?.said });
  } catch (e) { console.error(e); toast(NOT_SAVED); } finally { loading = false; document.body.classList.remove('loading'); draw(); }
}

// Says what came in. A list only when something was left out or is missing.
function report({ added, had, fresh, renamed, loaded: all, no, left, undo, statements, csv, said }) {
  const what = [added ? `${plural(added, 'line')} added${fresh.length ? ` from ${plural(fresh.length, 'statement')}` : ''}.` : renamed ? 'Nothing new, but your accounts are kept apart now.' : statements.length || csv.length ? 'Nothing new in there.' : 'Nothing was loaded.',
    added && had && `${had.toLocaleString('en-CA')} were here already.`, left && `${left} without a date or Canadian amount left out.`, said].filter(Boolean).join(' ');
  const gaps = fresh.length || renamed ? missingBetween(all) : [], when = d => say(d, { month: 'short', day: 'numeric', year: 'numeric' });
  if (!no.length && !gaps.length) return toast(what, undo);
  $('toast').hidden = true;
  const list = (title, rows) => rows.length > 0 && el('div', {}, el('h3', {}, title), el('ul', { class: 'said' }, ...rows.map(([a, b]) => el('li', {}, a, el('small', {}, b)))));
  openForm({ title: added ? 'Loaded' : 'Not loaded', body: [el('p', {}, what), list('Left out', no), list('Statements missing in between', gaps.map(([account, a, b]) => [accountCalled(account), `${when(a)} to ${when(b)}`]))].filter(Boolean),
    extra: undo && [el('button', { type: 'button', onclick: async () => { try { await undo(); closeForm(); } catch { problem(NOT_SAVED); } } }, 'Undo')] });
}

$('load-file').onclick = $('sp-choose').onclick = () => $('bank-file').click();
$('bank-file').onchange = e => { loadFiles([...e.target.files]); e.target.value = ''; };
// Files or whole folders dropped anywhere in Dash are loaded
async function filesIn(transfer) {
  const top = [...transfer.items].map(i => i.webkitGetAsEntry?.()).filter(Boolean), plainFiles = [...transfer.files], out = [];
  if (!top.some(e => e.isDirectory)) return plainFiles;
  const walk = async e => {
    if (e.isFile) return out.push(await new Promise((ok, no) => e.file(ok, no)));
    for (const r = e.createReader(); ;) { const some = await new Promise((ok, no) => r.readEntries(ok, no)); if (!some.length) return; for (const x of some) await walk(x); }
  };
  for (const e of top) await walk(e);
  return out;
}
addEventListener('dragover', e => { if (e.dataTransfer?.types.includes('Files')) { e.preventDefault(); document.body.classList.add('dropping'); } });
addEventListener('dragleave', e => { if (!e.relatedTarget) document.body.classList.remove('dropping'); });
addEventListener('drop', e => { if (!e.dataTransfer?.types.includes('Files')) return; e.preventDefault(); document.body.classList.remove('dropping'); filesIn(e.dataTransfer).then(loadFiles, () => toast('Those files could not be opened.')); });
$('sp-find').oninput = e => { only.find = e.target.value; listAll = false; draw(); };
$('sp-clear').onclick = () => { only = { ...NOTHING, account: only.account }; $('sp-find').value = ''; draw(); };
const stepPeriod = n => { if (!period) return; const m = [...new Set(Object.keys(bank || {}).sort().map(k => k.slice(0, period.length)))], i = m.indexOf(period) + n; if (m[i]) { period = m[i]; only.place = null; listAll = false; draw(); } };
$('sp-back').onclick = () => stepPeriod(-1);
$('sp-next').onclick = () => stepPeriod(1);
$('sp-now').onclick = () => { period = null; draw(); };

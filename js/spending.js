// Where the money goes: a month or a year as one beam that splits into everything it was spent on.
// Reads what js/bank.js and js/statement.js took out of your files. Nothing here touches the log on the money screen, so nothing is counted twice.
let bank = null, picks = {}, inside = {}; // month → lines as saved, place → category you picked, and the statements that are in
let lines = null;                        // every line, sorted out, newest first. null means: work it out again
let period = null;                       // what's on show: a month like '2026-12' or a year like '2026'
let only = { cat: null, place: null, find: '' }, listAll = false;

const exact = n => (n < 0 ? '−$' : '$') + Math.abs(n).toLocaleString('en-CA', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const colourOf = cat => cat === 'debt' ? 'debt' : cat === 'kept' || COMES_IN[cat] ? 'in' : cat === 'move' ? 'other' : 'out';
const isYear = p => p.length === 4;
const nameOf = p => isYear(p) ? p : say(p + '-01', { month: 'long', year: p.slice(0, 4) === today.slice(0, 4) ? undefined : 'numeric' });
const startOf = p => isYear(p) ? p + '-01-01' : p + '-01';
const endOf = p => isYear(p) ? p + '-12-31' : p + '-' + new Date(+p.slice(0, 4), +p.slice(5), 0).getDate();
const beforeThat = p => isYear(p) ? String(p - 1) : moveMonth(p, -1);

function sorted() {
  if (lines) return lines;
  const cards = new Set(Object.keys(bank).filter(m => bank[m].some(x => CARD.test(x[4])))), bills = coming.filter(isMoney);
  lines = Object.entries(bank).flatMap(([month, items]) => {
    const covered = cards.has(month) || cards.has(moveMonth(month, -1));
    return items.map((x, i) => {
      const place = placeOf(x[2]);
      return { month, i, date: month + '-' + x[0], amount: x[1], text: x[2], how: x[3], account: x[4], place, cat: x[5] || picks[place] || sortOut(x, place, covered, bills) };
    });
  });
  return lines.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : a.amount - b.amount));
}
function sumUp(list) {
  const s = { in: 0, out: 0, cats: {} };
  for (const l of list) if (COMES_IN[l.cat]) s.in += l.amount; else if (l.cat !== 'move') { s.out -= l.amount; s.cats[l.cat] = (s.cats[l.cat] || 0) - l.amount; }
  // More came back than went out, like one big refund: that's money in
  for (const c in s.cats) if (s.cats[c] < 0) { s.in -= s.cats[c]; s.out -= s.cats[c]; delete s.cats[c]; }
  return s;
}

function drawSpending() {
  const months = Object.keys(bank).sort(), some = months.length > 0;
  $('sp-empty').hidden = some; $('sp-full').hidden = !some; $('sp-back').hidden = $('sp-next').hidden = !some;
  if (!some) { $('sp-month').textContent = 'Spending'; $('sp-now').hidden = true; return; }
  if (!period || !months.some(m => m.startsWith(period))) period = months.at(-1);
  const all = sorted(), newest = all[0].date, oldest = all.at(-1).date, from = startOf(period), to = endOf(period), before = beforeThat(period);
  const here = all.filter(l => l.date.startsWith(period + '-'));
  // While it's still running it's held against the same days of the one before. That one has to be there from its start.
  const running = newest < to && newest >= from, day = running ? newest.slice(period.length) : '-99', fair = oldest <= shift(startOf(before), isYear(period) ? 12 : 4);
  const past = fair ? all.filter(l => l.date.startsWith(before + '-')) : [], then = past.filter(l => l.date.slice(period.length) <= day);
  const s = sumUp(here), was = then.length ? sumUp(then) : null, left = s.in - s.out, days = between(oldest > from ? oldest : from, running ? newest : to) + 1;
  $('sp-month').textContent = nameOf(period);
  const steps = isYear(period) ? [...new Set(months.map(m => m.slice(0, 4)))] : months;
  $('sp-back').disabled = period <= steps[0]; $('sp-next').disabled = period >= steps.at(-1); $('sp-now').hidden = period === months.at(-1);
  const box = (name, n, kind, bad) => el('p', { class: bad && 'short' }, el('span', { class: kind && 'key ' + kind }, name), el('b', {}, money(n)));
  fill($('sp-sums'), box('In', s.in, 'in'), box('Out', s.out, 'out'), box(left < 0 ? 'Over' : 'Kept', Math.abs(left), null, left < 0), box('A day', s.out / days));
  drawBars(all, months);
  drawFlow(s, was, before);
  drawPace(here, past, before, running);
  drawPlaces(here);
  drawRepeats(all);
  drawLinesOf(all, here);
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
    el('span', { class: 'key ' + colourOf(r.id) }, r.name), Math.abs(change) >= 1 ? el('em', { class: change > 0 ? 'more' : 'less', title: `Against the same days of ${nameOf(before)}` }, (change > 0 ? '▲' : '▼') + money(Math.abs(change))) : el('em'),
    el('small', {}, r.n / whole < .01 ? '<1%' : Math.round(100 * r.n / whole) + '%'), el('b', {}, money(r.n)));
  })));
}

// Spending day by day, added up, against the month or year before
function drawPace(here, past, before, running) {
  const cost = l => COMES_IN[l.cat] || l.cat === 'move' ? 0 : -l.amount, year = isYear(period), N = year ? 366 : 31, spot = (date, p) => year ? between(startOf(p), date) + 1 : +date.slice(8);
  const run = (list, p, to) => { const out = Array(to + 1).fill(0); for (const l of list) out[spot(l.date, p)] += cost(l); for (let i = 1; i <= to; i++) out[i] += out[i - 1]; return out; };
  const now = run(here, period, spot(running ? here[0].date : endOf(period), period)), then = past.length ? run(past, before, spot(endOf(before), before)) : null, D = now.length - 1;
  const box = $('pace'), W = box.clientWidth, H = 116, high = Math.max(...now, ...(then || [1])) || 1, x = d => (d / N * W).toFixed(1), yy = n => (H - n / high * (H - 8)).toFixed(1);
  const path = a => a.map((n, d) => (d ? 'L' : 'M') + x(d) + ' ' + yy(n)).join('');
  const word = $('pace-say'), gap = then && now[D] - then[Math.min(D, then.length - 1)], name = nameOf(before);
  const rest = () => { word.className = gap >= 1 ? 'short' : ''; word.textContent = !then ? `${money(now[D])} so far` : Math.abs(gap) < 1 ? `Same as ${name} by this day` : `${money(Math.abs(gap))} ${gap > 0 ? 'more' : 'less'} than ${name}` + (running ? ' by this day' : ''); };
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

function drawPlaces(here) {
  const by = {};
  for (const l of here) if (!COMES_IN[l.cat] && l.cat !== 'move' && (!only.cat || l.cat === only.cat)) { const p = by[l.place] ||= { place: l.place, n: 0, times: 0, cat: l.cat }; p.n -= l.amount; p.times++; }
  const top = Object.values(by).filter(p => p.n > 0).sort((a, b) => b.n - a.n).slice(0, 8);
  $('places-name').textContent = only.cat ? CATEGORIES[only.cat] : 'Top places';
  fill($('places'), top.length ? top.map(p => el('button', { type: 'button', class: 'r', 'aria-pressed': String(only.place === p.place), onclick: () => { only = { ...only, place: only.place === p.place ? null : p.place }; listAll = false; draw(); } },
    el('span', { class: 'key ' + colourOf(p.cat) }, showName(p.place)), el('em', {}, p.times > 1 && p.times + '×'), el('b', {}, money(p.n)))) : el('p', { class: 'empty' }, 'Nothing here.'));
}

// Charges that come back: about the same amount, at the same place, every week, two weeks or month.
function findRepeats(all) {
  const by = {}, newest = all[0]?.date, since = newest && shift(newest, -400); // prices go up, so older ones don't count
  for (const l of all) if (l.date >= since && l.amount < 0 && !['move', 'cash', 'fees'].includes(l.cat)) (by[l.place] ||= []).push(l);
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
  fill($('repeats'), list.slice(0, 8).map(r => el('button', { type: 'button', class: 'r', title: 'Next around ' + say(r.next, { month: 'long', day: 'numeric' }), onclick: () => { only = { cat: null, place: null, find: showName(r.place) }; $('sp-find').value = only.find; listAll = false; draw(); $('sp-list-name').scrollIntoView({ block: 'center' }); } },
    el('span', { class: 'key ' + colourOf(r.cat) }, showName(r.place)), el('em', {}, 'every ' + r.every), el('b', {}, money(r.n)))));
}

function drawLinesOf(all, here) {
  const find = only.find.trim().toUpperCase(), from = find ? all.filter(l => `${l.place} ${l.text} ${l.how} ${CATEGORIES[l.cat]} ${Math.abs(l.amount)}`.toUpperCase().includes(find)) : here;
  const list = from.filter(l => (!only.cat || l.cat === only.cat) && (!only.place || l.place === only.place)), shown = listAll ? list : list.slice(0, 40);
  $('sp-list-name').textContent = [find ? 'Every month' : nameOf(period), only.cat && CATEGORIES[only.cat], only.place && showName(only.place), plural(list.length, 'line')].filter(Boolean).join(', ');
  $('sp-clear').hidden = !only.cat && !only.place && !find;
  fill($('sp-list'), shown.map(l => el('button', { type: 'button', class: 'r', onclick: () => editLine(l) },
    el('span', { class: 'key ' + colourOf(l.cat) }, showName(l.place), el('small', { class: l.cat === 'other' && 'ask' }, CATEGORIES[l.cat])), el('em', {}, say(l.date, { month: 'short', day: 'numeric' })), el('b', {}, (l.amount > 0 ? '+' : '') + exact(l.amount)))),
  !list.length && el('p', { class: 'empty' }, 'Nothing here.'), list.length > shown.length && el('button', { type: 'button', class: 'wide', onclick: () => { listAll = true; draw(); } }, `Show all ${list.length}`));
}

const pickFor = (x, cat) => { const y = [...x]; y[5] = cat; return y; };
// Tap a line to say what it was for. Usually that goes for the whole place, past and future.
function editLine(l) {
  const same = sorted().filter(x => x.place === l.place).length, spent = Object.keys(CATEGORIES).filter(c => !COMES_IN[c] && c !== 'move');
  const every = el('label', { class: 'chip' }, el('input', { type: 'checkbox', id: 'line-every', checked: true }), el('span', {}, same > 1 ? `Every ${showName(l.place)} (${same})` : `Every ${showName(l.place)}`));
  openForm({
    title: showName(l.place),
    body: [
      el('p', { class: 'hint' }, `${exact(Math.abs(l.amount))} ${l.amount > 0 ? 'in' : 'out'}, ${say(l.date, { weekday: 'long', month: 'long', day: 'numeric' })}, ${l.account}. The bank wrote: ${[l.how, l.text].filter(Boolean).join(', ')}`),
      choice('line-cat', 'What was it for', (l.amount > 0 ? ['pay', 'in', 'move', ...spent] : [...spent, 'move']).map(c => [c, CATEGORIES[c]]), l.cat),
      el('div', { class: 'chips' }, every)],
    save: async () => {
      const cat = picked('line-cat'), items = bank[l.month], old = { ...picks };
      if ($('line-every').checked) {
        await store.set('spending', 'rules', { ...picks, [l.place]: cat });
        if (items[l.i]?.[5]) await store.set('spending', l.month, { items: items.map((x, i) => (i === l.i ? pickFor(x, null) : x)) });
        toast(`${showName(l.place)} is ${CATEGORIES[cat]} from now on.`, () => store.set('spending', 'rules', old));
      } else {
        await store.set('spending', l.month, { items: items.map((x, i) => (i === l.i ? pickFor(x, cat) : x)) });
        toast(`Moved to ${CATEGORIES[cat]}.`, () => store.set('spending', l.month, { items }));
      }
    }
  });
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
    if (next.fresh.length) rows.statements = { loaded: next.loaded };
    busy('Saving');
    if (Object.keys(rows).length) await store.setMany('spending', rows); // all of it or nothing
    const undo = Object.keys(rows).length > 0 && (async () => {
      const back = {}, gone = [];
      for (const m of months) before.bank[m] ? back[m] = { items: before.bank[m] } : gone.push(m);
      if (rows.statements) Object.keys(before.inside).length ? back.statements = { loaded: before.inside } : gone.push('statements');
      if (Object.keys(back).length) await store.setMany('spending', back);
      if (gone.length) await store.removeMany('spending', gone);
    });
    if (next.added) { period = months.at(-1); only = { cat: null, place: null, find: '' }; $('sp-find').value = ''; }
    if ((statements.length || csv.length) && view !== 'spending') await new Promise(done => { addEventListener('hashchange', done, { once: true }); location.hash = 'spending'; });
    report({ ...next, months, statements, csv, no, left, undo });
  } catch { toast(NOT_SAVED); } finally { loading = false; document.body.classList.remove('loading'); draw(); }
}

// Says what came in. A list only when something was left out or is missing.
function report({ added, had, fresh, months, loaded: all, no, left, undo, statements, csv }) {
  const what = [added ? `${plural(added, 'line')} added${fresh.length ? ` from ${plural(fresh.length, 'statement')}` : ''}.` : statements.length || csv.length ? 'Nothing new in there.' : 'Nothing was loaded.',
    added && had && `${had.toLocaleString('en-CA')} were here already.`, left && `${left} without a date or Canadian amount left out.`].filter(Boolean).join(' ');
  const gaps = fresh.length ? missingBetween(all) : [], when = d => say(d, { month: 'short', day: 'numeric', year: 'numeric' });
  if (!no.length && !gaps.length) return toast(what, undo);
  $('toast').hidden = true;
  const list = (title, rows) => rows.length > 0 && el('div', {}, el('h3', {}, title), el('ul', { class: 'said' }, ...rows.map(([a, b]) => el('li', {}, a, el('small', {}, b)))));
  openForm({ title: added ? 'Loaded' : 'Not loaded', body: [el('p', {}, what), list('Left out', no), list('Statements missing in between', gaps.map(([account, a, b]) => [account, `${when(a)} to ${when(b)}`]))].filter(Boolean),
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
$('sp-clear').onclick = () => { only = { cat: null, place: null, find: '' }; $('sp-find').value = ''; draw(); };
const stepPeriod = n => { if (!period) return; const m = [...new Set(Object.keys(bank || {}).sort().map(k => k.slice(0, period.length)))], i = m.indexOf(period) + n; if (m[i]) { period = m[i]; only.place = null; listAll = false; draw(); } };
$('sp-back').onclick = () => stepPeriod(-1);
$('sp-next').onclick = () => stepPeriod(1);
$('sp-now').onclick = () => { period = null; draw(); };

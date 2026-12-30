// The first screen. The core is in the middle: your tasks feed it from the left, what you catch up on from the right.
// Each task is a power line: one segment per day, lit when it was done and thicker the
// longer the run. The lines meet today's switches and feed the core. Under it: what the next pays must cover.
let editing = false; // the pencil is on: tapping a switch edits the task
const FAR = 400; // how many days ahead you can go

const polar = (r, a) => [100 + r * Math.cos(a * Math.PI / 180), 100 + r * Math.sin(a * Math.PI / 180)].map(n => n.toFixed(2));
const arc = (r, from, to) => {
  if (to - from >= 359.9) return `M${polar(r, from)}A${r} ${r} 0 1 1 ${polar(r, from + 180)}A${r} ${r} 0 1 1 ${polar(r, from)}`;
  return `M${polar(r, from)}A${r} ${r} 0 ${to - from > 180 ? 1 : 0} 1 ${polar(r, to)}`;
};
const minutesLeft = () => { const d = new Date(); return 1440 - d.getHours() * 60 - d.getMinutes(); };
const hours = m => m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}m`;

// The core: an arc for each task, lit one by one as you get them done, a thin arc for the time left today,
// a spark for everything extra you caught up on, and a glow that grows with the score.
function coreArt(lit, count, left, extra) {
  const step = 360 / (count || 1), gap = count > 1 ? 8 : 0;
  return svg('svg', { viewBox: '0 0 200 200', 'aria-hidden': 'true' },
    svg('circle', { class: 'heat', cx: 100, cy: 100, r: 66 }),
    svg('circle', { class: 'spin', cx: 100, cy: 100, r: 62 }),
    svg('path', { class: 'time-track', d: arc(94, -90, 270) }),
    left > 0 && svg('path', { class: 'time', d: arc(94, -90, -90 + 360 * left) }),
    ...Array.from({ length: Math.min(extra, 24) }, (_, i, n = Math.min(extra, 24)) => { const [x, y] = polar(69, 90 - (i - (n - 1) / 2) * 12); return svg('circle', { class: 'spark', cx: x, cy: y, r: 2.6 }); }),
    ...Array.from({ length: count || 1 }, (_, i) => svg('path', { class: 'arc' + (i < lit ? ' on' : ''), d: arc(79, -90 + i * step + gap / 2, -90 + (i + 1) * step - gap / 2) })));
}

function drawToday() {
  const s = scoreOn(shown), r = record(), now = shown === today;
  $('day-name').textContent = say(shown, { weekday: 'short', month: 'short', day: 'numeric' });
  $('day-next').disabled = shown >= shift(today, FAR); $('day-now').hidden = now;
  $('streak').textContent = r.streak; $('best').textContent = r.best; $('points').textContent = r.points.toLocaleString('en-CA'); $('points-word').textContent = r.points === 1 ? 'point' : 'points';
  let got = 0, of = 0;
  for (let i = 0, d = monday(today); i < 7; i++, d = shift(d, 1)) { const x = scoreOn(d); got += x.got; of += x.of; }
  $('week').textContent = `${got}/${of}`;
  $('edit-tasks').setAttribute('aria-pressed', String(editing));

  drawLines(s.planned);
  const power = Math.min(1, (s.got + s.extra) / Math.max(1, s.of));
  $('core').style.setProperty('--power', power);
  $('view-today').style.setProperty('--power', power);
  $('core').classList.toggle('full', s.full);
  if (!sprint) drawCore(s, now);
  drawCatch();
  drawWires();
  drawYear();
  drawPays($('pays'), 2);
  drawAim();
}

function drawCore(s = scoreOn(shown), now = shown === today) {
  const off = shown > today ? between(today, shown) : 0; // a day ahead: how far away it is
  fill($('core'), coreArt(s.got, s.of, now ? minutesLeft() / 1440 : 0, s.extra),
    off ? el('b', {}, String(off)) : el('b', {}, `${s.got}/${s.of}`, s.extra > 0 && el('i', {}, '+' + s.extra)), el('small', {}, off ? (off === 1 ? 'day away' : 'days away') : now ? hours(minutesLeft()) + ' left' : say(shown, { weekday: 'long' })), icon('play'));
  $('core').setAttribute('aria-label', off ? `Attack mode. ${plural(off, 'day')} away` : `Attack mode. ${s.got} of ${s.of} done` + (s.extra ? `, and ${s.extra} caught up` : '') + (now ? `, ${hours(minutesLeft())} left today` : ''));
}

function drawLines(planned) {
  const box = $('lines'), wide = box.clientWidth > 620, room = Math.floor((box.clientWidth - (wide ? 206 : 150)) / (wide ? 18 : 15));
  const count = Math.max(7, Math.min(room, between(firstDay() || today, today))); // as many days as there are, up to what fits
  // The days up to yesterday, or further back when you're looking at an older day
  const last = shown > shift(today, -count - 1) ? shift(today, -1) : shift(shown, 3), dates = Array.from({ length: count }, (_, i) => shift(last, i + 1 - count));
  box.style.setProperty('--rows', planned.length || 1);
  $('stage').style.setProperty('--bus', planned.length * 7 + 12 + 'px');
  fill(box, planned.map((t, k) => {
    let run = runOf(t, shift(dates[0], -1));
    const on = did(t, shown), n = runOf(t, shown);
    const cells = dates.map(date => {
      const plan = planOn(t, date), done = plan && did(t, date);
      if (plan) run = done ? run + 1 : 0;
      const cell = el('i', { class: (done ? 'on' : plan ? 'off' : 'skip') + (date === shown ? ' here' : '') + (day(date).getDay() === 1 ? ' mon' : '') });
      if (done) cell.style.setProperty('--h', Math.min(22, 5 + run * 1.5) + 'px');
      return cell;
    });
    const hit = dates.filter(d => did(t, d)).length, due = dates.filter(d => planOn(t, d)).length;
    return el('div', { class: 'line' },
      // Tapping the line picks the day under your finger
      el('div', { class: 'past', role: 'img', 'aria-label': `${t.name}: ${hit} of the last ${due} days`, onclick: e => {
        const r = e.currentTarget.getBoundingClientRect(), date = dates[Math.min(count - 1, Math.max(0, Math.floor((e.clientX - r.left) / r.width * count)))];
        shown = shown === date ? today : date; draw();
      } }, ...cells),
      el('button', { type: 'button', class: 'node', id: 'tick-' + t.id, disabled: shown > today && !editing, title: editing ? 'Edit' : shown > today ? 'Not yet' : `Press ${k + 1}`, 'aria-pressed': String(on), 'aria-label': editing ? 'Edit ' + t.name : t.name,
        onclick: () => editing ? editTask(t.id) : toggle(t, shown) },
      icon(editing ? 'edit' : on ? 'check' : 'box'), el('span', {}, t.name), n > 1 && el('em', { title: `${n} in a row` }, String(n))));
  }), (editing || !planned.length) && el('button', { type: 'button', class: 'more-tasks', onclick: () => editTask() }, icon('plus'), ' Task'),
  editing && active().filter(t => !planned.includes(t)).map(t => el('button', { type: 'button', class: 'more-tasks', onclick: () => editTask(t.id) }, icon('edit'), ' ' + t.name)),
  planned.length > 0 && !editing && el('div', { class: 'scale', 'aria-hidden': 'true' }, ...dates.map((date, i) => el('i', {}, day(date).getDay() === 1 && date >= firstDay() && i < count - (wide ? 2 : 3) && el('small', {}, say(date, { month: 'short', day: 'numeric' }))))));
}

// The wires from each switch to the core. Beside it on a wide screen, up the right edge on a phone.
function drawWires() {
  const box = $('stage').getBoundingClientRect(), c = $('core').getBoundingClientRect(), nodes = [...document.querySelectorAll('#lines .node')], n = nodes.length;
  if (!box.width) return;
  const cx = c.left - box.left + c.width / 2, cy = c.top - box.top + c.height / 2, R = c.width * .435;
  // The focus lines behind everything point at the core
  $('view-today').style.setProperty('--cx', c.left + c.width / 2 + 'px'); $('view-today').style.setProperty('--cy', c.top + scrollY + c.height / 2 + 'px');
  $('wires').setAttribute('viewBox', `0 0 ${box.width} ${box.height}`);
  fill($('wires'), nodes.map((node, i) => {
    const b = node.getBoundingClientRect(), x = b.right - box.left, y = b.top - box.top + b.height / 2, at = (r, a) => [cx + r * Math.cos(a * Math.PI / 180), cy + r * Math.sin(a * Math.PI / 180)];
    let d;
    if (c.left > b.right) {
      const [px, py] = at(R, 180 + ((n - 1) / 2 - i) * (n > 1 ? Math.min(36, 120 / (n - 1)) : 0)), turn = px - 16 - Math.abs(py - y);
      d = `M${x} ${y}` + (turn > x + 4 ? `L${turn} ${y}` : '') + `L${px - 16} ${py}L${px} ${py}`;
    } else {
      const lane = x + 9 + (n - 1 - i) * 7, [px, py] = at(R, 46 - i * Math.min(26, 90 / n));
      d = `M${x} ${y}L${lane - 5} ${y}L${lane} ${y + 5}L${lane} ${py - 9}L${lane - 9} ${py}L${px} ${py}`;
    }
    const on = node.getAttribute('aria-pressed') === 'true';
    return wire(d, on);
  }), catchWire(box, c, cx, cy));
}
const wire = (d, on, flow = d) => svg('g', { class: on ? 'on' : '' }, on && svg('path', { class: 'glow', d }), svg('path', { d }), on && svg('path', { class: 'pulse', d: flow, pathLength: 100 }));
// On the other side of the core one wire runs along everything there is to catch up on
function catchWire(box, c, cx, cy) {
  const k = $('catch').getBoundingClientRect(), list = $('catch-list').getBoundingClientRect(), rows = [...document.querySelectorAll('#catch-add, .do')].filter(e => !e.hidden).map(e => e.getBoundingClientRect()).map(r => r.top + r.height / 2).filter(y => y < list.bottom || !list.height);
  if (k.left < c.right || !rows.length) return null;
  const x = k.left - box.left - 14, top = Math.min(cy, rows[0] - box.top), end = Math.max(cy, rows.at(-1) - box.top), into = `M${x} ${cy}H${cx + c.width * .435}`;
  return wire(`M${x} ${top}V${end}${into}`, scoreOn(shown).extra > 0, into);
}

// A square a day, weeks side by side: half a year on a phone, the whole year on a PC.
function drawYear() {
  const box = $('year'), weeks = box.clientWidth > 700 ? 53 : 26, start = monday([firstDay() || today, today].sort()[0]), late = shift(monday(today), -7 * (weeks - 5));
  let from = start > late ? start : late; // starts where you did, then moves along once there's no room ahead
  if (shown < from) from = shift(monday(shown), -14);
  if (shown >= shift(from, weeks * 7)) from = shift(monday(shown), -7 * (weeks - 3));
  const dates = Array.from({ length: weeks * 7 }, (_, i) => shift(from, i)), done = dates.filter(d => d <= today).map(scoreOn);
  // What's planned: a bright dot for something to do, an amber one when it's only bills
  const ahead = {}, bills = {}, put = (date, name, bill) => { (ahead[date] ||= []).push(name); bills[date] = bill && bills[date] !== false; };
  for (const x of timesDue(coming.filter(d => !d.once), shift(today, 1), dates.at(-1))) if (!x.d.income) put(x.date, x.d.name + (isMoney(x.d) ? ' ' + money(x.amount) : ''), isMoney(x.d));
  for (const t of once) if (!t.won && t.day > today) put(t.day, t.name, false);
  const grid = el('div', { class: 'days', role: 'img', 'aria-label': `Full days: ${done.filter(s => s.full).length} of the last ${done.filter(s => s.of).length}`, onclick: e => {
    const r = e.currentTarget.getBoundingClientRect(), at = (n, x, size) => Math.min(n - 1, Math.max(0, Math.floor(x / size * n)));
    const date = dates[at(weeks, e.clientX - r.left, r.width) * 7 + at(7, e.clientY - r.top, r.height)];
    if (date <= shift(today, FAR)) { shown = date; draw(); }
  }, onmouseover: e => { const i = [...grid.children].indexOf(e.target); if (i >= 0) e.target.title = [say(dates[i], { weekday: 'short', month: 'short', day: 'numeric' }), ...(ahead[dates[i]] || [])].join('\n'); } }, ...dates.map(date => {
    const s = date <= today && scoreOn(date);
    return el('i', { class: (s.extra ? 'won ' : '') + (ahead[date] ? (bills[date] ? 'bill ' : 'plan ') : '') + (!s ? 'later' : !s.of ? 'skip' : s.full ? 'full' : s.got > s.of / 2 ? 'most' : s.got ? 'some' : 'none') + (date === today ? ' now' : '') + (date === shown && shown !== today ? ' here' : '') });
  }));
  // A month's name goes under the week it starts in
  const names = Array.from({ length: weeks }, (_, w) => { const d = dates.slice(w * 7, w * 7 + 7).find(x => x.endsWith('-01')); return el('small', {}, d && w < weeks - 1 ? say(d, { month: 'short' }) : ''); });
  fill(box, grid, el('div', { class: 'months-row', 'aria-hidden': 'true' }, ...names));
}

// A burst in the core and a point, when something gets done
function flash() {
  const core = $('core'), plus = el('i', { class: 'plus', 'aria-hidden': 'true' }, '+1');
  core.classList.remove('hit'); void core.offsetWidth; core.classList.add('hit');
  plus.style.left = core.offsetLeft + core.offsetWidth / 2 + 'px'; plus.style.top = core.offsetTop + core.offsetHeight * .3 + 'px';
  $('stage').append(plus); setTimeout(() => plus.remove(), 1000);
}

// The debt you're going after: the one you aimed at, or the smallest one.
const aimed = () => { const list = debts.filter(d => d.owed > 0 && d.group !== 'parents'); return list.find(d => d.target) || list.sort((a, b) => a.owed - b.owed)[0]; };
function drawAim() {
  const d = aimed();
  $('aim').hidden = !d;
  if (!d) return;
  const bar = el('span', { class: 'hp' }, el('i'));
  bar.firstChild.style.width = 100 * d.owed / (d.start || d.owed) + '%';
  fill($('aim'), icon('aim'), el('span', { class: 'who' }, d.name), el('b', {}, money(d.owed)), bar);
  $('aim').setAttribute('aria-label', `Your target: ${d.name}, ${money(d.owed)} left. Log a payment`);
  $('aim').onclick = () => editDebt(d.id);
}

// The two graphs at the top of the tracker. Plain HTML columns, no chart library.

// Day by day: one column per day, one block per task. Lit is 1, dark is 0.
// It starts on your first day and leaves the days ahead empty, then slides along with today.
function daysGraph(node, { today, first, shown, scoreOn, onPick, onPeek }) {
  const count = Math.max(14, Math.min(28, Math.floor(node.clientWidth / 21)));
  const early = shift(today, 1 - count), from = first && first > early ? first : early;
  const dates = Array.from({ length: count }, (_, i) => shift(from, i)), at = dates.indexOf(today);
  const scores = dates.map(scoreOn);
  node.style.setProperty('--tall', Math.max(3, ...scores.map(s => s.of)));
  fill(node, dates.map((date, i) => {
    const s = scores[i], later = date > today;
    const label = i === at ? 'Today' : day(date).getDay() === 1 && Math.abs(i - at) > 2 && i < count - 1 && i > 0 && say(date, { month: 'short', day: 'numeric' });
    return el('button', {
      type: 'button', id: 'col-' + date, disabled: later, onclick: () => onPick(date),
      onpointerenter: () => onPeek(date), onfocus: () => onPeek(date), onpointerleave: () => onPeek(null), onblur: () => onPeek(null),
      class: 'col' + (later ? ' later' : '') + (!later && s.full ? ' full' : '') + (date === shown ? ' shown' : ''),
      'aria-label': `${say(date, { weekday: 'long', month: 'long', day: 'numeric' })}, ${s.got} of ${s.of}`
    }, ...Array.from({ length: s.of }, (_, k) => el('i', { class: !later && k < s.got && 'on' })),
      label && el('small', { class: i === 0 ? 'start' : i === count - 1 ? 'end' : null }, label));
  }));
}

// Money by month: in on the left, out and debt payments stacked on the right.
// When the right column is taller, more went out than came in. Outlines are still to come.
function moneyGraph(node, { months, sums, plans, shown, onPick, onPeek }) {
  const most = Math.max(...sums.map((s, i) => Math.max(s.in + plans[i].in, s.out + s.debt + plans[i].out + plans[i].debt)));
  const size = 10 ** Math.floor(Math.log10(most || 1000));
  const step = [.25, .5, 1, 2, 2.5, 5].map(n => n * size).find(n => most / n <= 3) || size;
  const top = Math.max(1, Math.ceil(most / step)) * step;
  const short = n => top >= 10000 ? '$' + n / 1000 + 'K' : money(n);
  const lines = most ? Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step) : [0];
  const bar = (kind, n) => { const i = el('i', { class: kind }); i.style.height = 100 * n / top + '%'; return n > 0 && i; };
  fill(node,
    el('div', { class: 'lines', 'aria-hidden': 'true' }, ...lines.map(n => {
      const line = el('span', {}, el('small', {}, short(n))); line.style.bottom = 100 * n / top + '%'; return line;
    })),
    el('div', { class: 'months' }, ...months.map((m, i) => {
      const s = sums[i], p = plans[i], name = say(m + '-01', { month: 'long', year: 'numeric' });
      return el('button', {
        type: 'button', id: 'money-' + m, onclick: () => onPick(m),
        onpointerenter: () => onPeek(m), onfocus: () => onPeek(m), onpointerleave: () => onPeek(null), onblur: () => onPeek(null),
        class: 'pair' + (m === shown ? ' shown' : ''), 'aria-pressed': String(m === shown),
        'aria-label': `${name}, ${money(s.in)} in, ${money(s.out)} out, ${money(s.debt)} paid on debt` +
          (p.in + p.out + p.debt ? `. Still to come: ${money(p.in)} in, ${money(p.out + p.debt)} out` : '')
      }, el('span', {}, bar('in', s.in), bar('in plan', p.in)), el('span', {}, bar('out', s.out), bar('debt', s.debt), bar('out plan', p.out), bar('debt plan', p.debt)), el('small', {}, say(m + '-01', { month: 'short' })));
    })),
    !most && el('p', { class: 'nothing' }, 'Tap + to log money in, money out or a debt payment.'));
}

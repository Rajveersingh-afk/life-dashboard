// What's coming: payments, paydays and other dates. The calendar on the tracker and "Coming up"
// on the debts page both show this one list.
// An item looks like {name, date, note, about, amount, income, debt: debtId, repeat, day, left, auto}.
//   date    the next time it comes round           day   the day of the month a monthly one aims for
//   amount  missing for things that aren't money   left  what's still due after paying part of it
//   income  true for money coming in               auto  logs itself on the day, see logDue()
const REPEATS = { '': 'Once', weeks: 'Every 2 weeks', twice: 'Twice a month', month: 'Every month' };
const isMoney = d => d.amount > 0;
const stillDue = d => d.left ?? d.amount;
const kindOf = d => !isMoney(d) ? 'other' : d.income ? 'in' : d.debt ? 'debt' : 'out';

// The time after this one, or null when it doesn't repeat
function nextTime(d, date = d.date) {
  if (d.repeat === 'weeks') return shift(date, 14);
  const [y, m, n] = date.split('-').map(Number); // m counts from 1 and JavaScript from 0, so m is already next month
  const on = (month, n) => iso(new Date(y, month, Math.min(n, new Date(y, month + 1, 0).getDate()), 12));
  if (d.repeat === 'month') return on(m, d.day || n);
  if (d.repeat === 'twice') return n < 15 ? on(m - 1, 15) : date < on(m - 1, 31) ? on(m - 1, 31) : on(m, 15);
  return null;
}

// Every time each item comes round between two days. The first one counts only what's left on it.
function timesDue(list, from, to) {
  const out = [];
  for (const d of list) for (let date = d.date, i = 0; date && date <= to && i < 800; date = nextTime(d, date), i++)
    if (date >= from) out.push({ d, date, amount: i ? d.amount : stillDue(d) });
  const place = x => x.date + (x.d.income ? 0 : 1) + x.d.name; // on the same day, pay comes in before it goes out
  return out.sort((a, b) => (place(a) < place(b) ? -1 : 1));
}
// The same, from a day on, plus anything overdue
const dueFrom = (list, from, to) => timesDue(list, '0000', to).filter(x => x.date >= from || x.date === x.d.date);

const countdown = date => { const n = between(now(), date); return n === 0 ? 'today' : n === 1 ? 'tomorrow' : n > 0 ? `in ${n} days` : n === -1 ? '1 day overdue' : `${-n} days overdue`; };

// Splits what's coming into paychecks: each payday, with everything due before the next one.
// What's due before the first payday comes first, with no pay of its own.
function paychecks(list, from, count = 3) {
  const groups = [{ pays: [], items: [] }];
  for (const x of dueFrom(list, from, shift(from, 200))) {
    const last = groups.at(-1);
    if (!x.d.income) last.items.push(x);
    else if (last.pays[0]?.date === x.date) last.pays.push(x);
    else if (groups.length > count) break;
    else groups.push({ pays: [x], items: [] });
  }
  for (const g of groups) {
    g.out = g.items.reduce((sum, x) => sum + (isMoney(x.d) ? x.amount : 0), 0);
    g.left = g.pays.reduce((sum, x) => sum + x.amount, 0) - g.out;
  }
  return groups.filter(g => g.pays.length || g.items.length);
}

// One line in a list
const comingRow = ({ d, date, amount }, open) => el('button', { type: 'button', class: 'row line' + (isMoney(d) && !d.income && between(now(), date) <= 3 ? ' soon' : ''), onclick: () => open(d) },
  el('span', { class: 'top' }, el('span', { class: 'key ' + kindOf(d) }, d.name), amount > 0 && el('b', {}, (d.income ? '+' : '−') + money(amount))),
  el('small', {}, (d.about ? 'Around ' : '') + say(date, { weekday: d.about ? undefined : 'short', month: 'short', day: 'numeric' }) + ', ', el('em', {}, countdown(date)),
    ...[d.repeat && REPEATS[d.repeat], d.note].filter(Boolean).map(text => '. ' + text)));

// Takes money off an item: what's left stays due, a repeating one moves on, a finished one goes.
async function settle(store, d, paid) {
  const { id, ...before } = d, left = cents(stillDue(d) - paid), next = nextTime(d);
  if (left > 0) await store.merge('dates', id, { left });
  else if (next) await store.merge('dates', id, { date: next, left: null });
  else await store.remove('dates', id);
  return {
    undo: () => store.set('dates', id, before),
    text: left > 0 ? ` ${money(left)} is still due.` : next ? ` Next one ${say(next, { month: 'short', day: 'numeric' })}.` : ''
  };
}

// Logs the items marked to log themselves, once their day has come. On GitHub Pages with your account a
// daily job in the database does this (database/automatic.sql); everywhere else it happens when you open the page.
// Each time has its own id in the money log, so nothing is ever logged twice.
async function logDue(store) {
  const today = now();
  for (const d of (await store.all('dates')).filter(d => d.auto && isMoney(d) && d.date <= today)) {
    let date = d.date, sum = stillDue(d);
    for (; date && date <= today; date = nextTime(d, date), sum = d.amount) {
      const id = `auto-${d.id}-${date}`, debt = !d.income && d.debt && await store.get('debts', d.debt);
      if (await store.get('money', id)) continue;
      await store.set('money', id, { date, amount: sum, auto: true, kind: d.income ? 'in' : debt ? 'debt' : 'out',
        note: debt ? 'Logged by itself' : d.name, ...(debt ? { debt: d.debt, name: debt.name } : {}) });
      if (debt?.owed != null) await store.merge('debts', d.debt, { owed: cents(Math.max(0, debt.owed - sum)) });
    }
    if (date) await store.merge('dates', d.id, { date, left: null }); else await store.remove('dates', d.id);
  }
}

// The form behind "+ Upcoming payment" and behind every line of the list.
function editUpcoming(store, debts, d, date) {
  const open = debts.filter(x => x.owed > 0 || x.id === d?.debt).sort((a, b) => (a.order || 0) - (b.order || 0));
  const paying = d && isMoney(d);
  const kinds = choice('due-kind', 'What is it', [['pay', 'Payment'], ['in', 'Money in'], ['other', 'Something else']], !d ? 'pay' : !paying ? 'other' : d.income ? 'in' : 'pay');
  const pick = (id, label, options, value) => el('div', { class: 'field' }, el('label', { for: id }, label),
    el('select', { id }, ...options.map(([v, text]) => el('option', { value: v, selected: v === value }, text))));
  const which = pick('due-debt', 'Which debt', [...open.map(x => [x.id, x.name]), ['', 'Not a debt, like rent or a bill']], d ? d.debt || '' : open[0]?.id || '');
  const sum = field('due-amount', 'Amount ($)', { inputmode: 'decimal', value: d?.amount });
  const tickbox = (id, text, on) => el('label', { class: 'chip' }, el('input', { type: 'checkbox', id, checked: on }), el('span', {}, text));
  const auto = tickbox('due-auto', 'Log it by itself on the day', !!d?.auto);
  const fields = [kinds, which, sum,
    field('due-name', 'Name', { value: d?.name, maxlength: 80 }, 'For a debt you can leave this empty.'),
    field('due-day', 'Day', { type: 'date', value: d?.date || date || now() }),
    pick('due-repeat', 'Repeats', Object.entries({ ...REPEATS, twice: 'Twice a month (15th and last day)' }), d?.repeat || ''),
    field('due-note', 'Note', { value: d?.note, maxlength: 120 }),
    el('div', { class: 'chips' }, auto, tickbox('due-about', 'Roughly around this day', !!d?.about))];
  const sort = () => {
    const kind = picked('due-kind');
    which.hidden = kind !== 'pay'; sum.hidden = kind === 'other';
    auto.hidden = kind === 'other';
  };
  kinds.onchange = sort;

  const paid = paying && el('button', { type: 'button', class: 'wide main', onclick: async () => {
    const got = amount($('due-paid').value), debt = d.debt && debts.find(x => x.id === d.debt);
    if (!(got > 0)) return problem('Enter an amount, like 305 or 305.50.');
    paid.disabled = true;
    try {
      const wrong = await logMoney(store, { date: now(), kind: debt ? 'debt' : d.income ? 'in' : 'out', amount: got, note: debt ? '' : d.name, ...(debt ? { debt: debt.id, name: debt.name } : {}) }, d);
      if (wrong) problem(wrong); else closeForm();
    } catch { problem(NOT_SAVED); }
    paid.disabled = false;
  } }, d.income ? 'Got it' : 'Paid');
  const more = el('details', {}, el('summary', {}, 'Change it'), ...fields);
  more.ontoggle = () => { $('form-save').hidden = !more.open; };

  openForm({
    title: d ? d.name : 'Coming up',
    keep: { kind: 'due', id: d?.id, date },
    body: paying ? [
      field('due-paid', d.income ? 'I got ($)' : 'I paid ($)', { inputmode: 'decimal', value: stillDue(d) },
        `Due ${say(d.date, { weekday: 'long', month: 'long', day: 'numeric' })}.` + (d.auto ? ' It logs itself that day.' : '')),
      paid, more] : fields,
    extra: d && [el('button', { type: 'button', onclick: () => {
      const { id, ...before } = d;
      store.remove('dates', id).then(() => { closeForm(); toast(`${d.name} removed.`, () => store.set('dates', id, before)); }, () => problem(NOT_SAVED));
    } }, 'Remove')],
    save: async () => {
      const kind = picked('due-kind'), cash = kind === 'other' ? null : amount($('due-amount').value);
      const debt = kind === 'pay' && debts.find(x => x.id === $('due-debt').value);
      const name = $('due-name').value.trim() || debt?.name || (kind === 'in' ? 'Money in' : ''), day = $('due-day').value;
      if (kind !== 'other' && !(cash > 0)) return 'Enter an amount, like 305 or 305.50.';
      if (!name) return 'Give it a name.';
      if (!/^\d{4}-\d\d-\d\d$/.test(day)) return 'Pick a day.';
      const data = {
        name, date: day, note: $('due-note').value.trim(), about: $('due-about').checked, amount: cash, income: kind === 'in',
        debt: debt ? debt.id : null, repeat: $('due-repeat').value, day: d?.date === day && d.day ? d.day : +day.slice(8),
        left: d?.amount === cash ? d?.left ?? null : null, auto: kind !== 'other' && $('due-auto').checked
      };
      if (d) await store.merge('dates', d.id, data); else await store.set('dates', 'e' + Date.now(), data);
    }
  });
  if (paying) $('form-save').hidden = true;
  sort();
}

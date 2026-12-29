// The debts page: the total, my debt and parents' debt, and dates coming up.
let store, debts, dates;

const isParents = d => d.group === 'parents';
const owed = list => Math.round(list.reduce((sum, d) => sum + (d.owed || 0), 0));

function drawDebts() {
  const mine = debts.filter(d => !isParents(d)), parents = debts.filter(isParents);
  $('total').textContent = money(owed(mine) + owed(parents));
  $('mine-total').textContent = money(owed(mine));
  $('parents-total').textContent = money(owed(parents));

  const known = debts.filter(d => d.owed != null);
  const paid = known.reduce((sum, d) => sum + Math.max(0, (d.start || 0) - d.owed), 0);
  const missing = debts.length - known.length;
  $('status').textContent = [
    paid >= 1 && money(paid) + ' paid off so far.',
    missing && plural(missing, 'debt') + (missing === 1 ? ' still needs' : ' still need') + ' an amount.',
    !debts.length && store.where === 'browser' && 'Used this somewhere else? Bring it over with "Move my data" at the bottom.'
  ].filter(Boolean).join(' ');

  // Paid-off debts drop to the bottom of their list.
  const order = (a, b) => (a.owed === 0) - (b.owed === 0) || (a.order || 0) - (b.order || 0);
  fill($('mine'), mine.length ? mine.sort(order).map(debtRow) : el('p', { class: 'empty' }, 'No debts here yet.'));
  fill($('parents'), parents.length ? parents.sort(order).map(debtRow) : el('p', { class: 'empty' }, 'No debts here yet.'));
}

function debtRow(d) {
  const bar = el('span', { class: 'bar' }, el('i'));
  bar.firstChild.style.width = (d.owed != null && d.start > 0 ? 100 * Math.max(0, d.start - d.owed) / d.start : 0) + '%';
  return el('button', { type: 'button', class: 'row' + (d.owed === 0 ? ' done' : ''), onclick: () => editDebt(d.id) },
    el('span', { class: 'top' }, el('span', {}, d.name),
      d.owed == null ? el('mark', {}, 'Add amount') : el('b', {}, d.owed === 0 ? 'Paid off' : money(d.owed))),
    d.note && el('small', {}, d.note), bar);
}

// id for a debt that exists, group ('mine' or 'parents') for a new one
function editDebt(id, group = 'mine') {
  const d = id && debts.find(x => x.id === id);
  if (id && !d) return;
  const canPay = d && d.owed > 0;
  const about = [
    field('debt-name', 'Name', { value: d?.name, maxlength: 60 }),
    field('debt-note', 'Note', { value: d?.note, maxlength: 120 }),
    choice('debt-group', 'Whose debt', [['mine', 'Mine'], ['parents', "Parents'"]], d ? (isParents(d) ? 'parents' : 'mine') : group)
  ];
  const cash = { inputmode: 'decimal' };
  openForm({
    title: d ? d.name : 'Add a debt',
    keep: { kind: 'debt', id, group },
    body: d
      ? [canPay && field('debt-paid', 'I paid ($)', cash, money(d.owed) + ' left to pay.'),
         field('debt-owed', d.owed == null ? 'Amount owed ($)' : 'Or set the balance ($)', cash),
         el('details', {}, el('summary', {}, 'Name, note and whose debt'), ...about)]
      : [about[0], field('debt-owed', 'Amount owed ($)', cash, 'Leave it empty if you don\'t know yet.'), ...about.slice(1)],
    extra: d && [el('button', { type: 'button', onclick: () => removeItem('debts', d) }, 'Remove')],
    save: async () => {
      const paid = canPay ? amount($('debt-paid').value) : null, set = amount($('debt-owed').value);
      const name = $('debt-name').value.trim();
      if (Number.isNaN(paid) || Number.isNaN(set)) return 'Use numbers only, like 305 or 305.50.';
      if (paid != null && set != null) return 'Fill in one amount, not both.';
      if (!name) return 'Give the debt a name.';
      // Start from the balance saved right now, in case another device changed it.
      const before = d && await store.get('debts', d.id);
      if (d && !before) return 'This debt was removed on another device.';
      if (paid > before?.owed) return `Only ${money(before.owed)} is left on this one.`;
      const data = { name, note: $('debt-note').value.trim(), group: picked('debt-group') };
      const left = paid != null ? Math.round((before.owed - paid) * 100) / 100 : set;
      if (left != null) Object.assign(data, { owed: left, start: Math.max(before?.start || 0, left) });
      if (!d) {
        await store.set('debts', 'd' + Date.now(), { owed: null, start: null, order: Date.now(), ...data });
        return;
      }
      await store.merge('debts', d.id, data);
      if (paid) toast(left === 0 ? `${name} is paid off.` : `${money(paid)} paid on ${name}.`, () => store.set('debts', d.id, before));
    }
  });
}

function removeItem(list, item) {
  const { id, ...before } = item;
  store.remove(list, id).then(() => { closeForm(); toast(`${item.name} removed.`, () => store.set(list, id, before)); }, () => problem(NOT_SAVED));
}

function drawDates() {
  const list = [...dates].sort((a, b) => (a.date < b.date ? -1 : 1));
  fill($('dates'), list.length ? list.map(d => {
    const n = between(now(), d.date);
    return el('button', { type: 'button', class: 'row date' + (n <= 3 ? ' soon' : ''), onclick: () => editDate(d.id) },
      el('span', {}, el('b', {}, n === 0 ? 'Now' : String(Math.abs(n))),
        el('small', {}, n === 0 ? 'today' : (Math.abs(n) === 1 ? 'day' : 'days') + (n < 0 ? ' ago' : ''))),
      el('span', {}, el('span', { class: 'name' }, d.name),
        el('small', {}, (d.about ? 'Around ' : '') + say(d.date, { weekday: d.about ? undefined : 'short', month: 'short', day: 'numeric' }) + (d.note ? '. ' + d.note : ''))));
  }) : el('p', { class: 'empty' }, 'No dates yet.'));
}

function editDate(id) {
  const d = id && dates.find(x => x.id === id);
  if (id && !d) return;
  openForm({
    title: d ? d.name : 'Add a date',
    keep: { kind: 'date', id },
    body: [
      field('date-name', 'What is it', { value: d?.name, maxlength: 80 }),
      field('date-day', 'Day', { type: 'date', value: d?.date || now() }),
      field('date-note', 'Note', { value: d?.note, maxlength: 120 }),
      el('div', { class: 'chips' }, el('label', { class: 'chip' }, el('input', { type: 'checkbox', id: 'date-about', checked: !!d?.about }), el('span', {}, 'Roughly around this day')))
    ],
    extra: d && [el('button', { type: 'button', onclick: () => removeItem('dates', d) }, 'Done, remove it')],
    save: async () => {
      const data = { name: $('date-name').value.trim(), date: $('date-day').value, note: $('date-note').value.trim(), about: $('date-about').checked };
      if (!data.name) return 'Say what it is.';
      if (!/^\d{4}-\d\d-\d\d$/.test(data.date)) return 'Pick a day.';
      if (d) await store.merge('dates', d.id, data); else await store.set('dates', 'e' + Date.now(), data);
    }
  });
}

start((place, failed) => {
  store = place;
  const both = () => {
    if (!debts || !dates) return;
    wake();
    putBack(k => k.kind === 'debt' ? editDebt(k.id, k.group) : k.kind === 'date' && editDate(k.id));
  };
  store.watch('debts', rows => { debts = rows; drawDebts(); both(); }, failed);
  store.watch('dates', rows => { dates = rows; drawDates(); both(); }, failed);
  $('add-mine').onclick = () => editDebt(null, 'mine');
  $('add-parents').onclick = () => editDebt(null, 'parents');
  $('add-date').onclick = () => editDate();
  // Left open overnight, "in 2 days" still has to turn into "in 1 day".
  let today = now();
  setInterval(() => { if (dates && today !== now()) { today = now(); drawDates(); } }, 30000);
});

// Money in, money out, debt payments and money you borrow. Every screen uses this, so a payment logged on
// any of them lowers the debt and shows up everywhere.
// An entry looks like {date, kind: 'in' | 'out' | 'debt', amount, note, debt: debtId, name: debtName}.
// Borrowed money is an 'in' with a debt and borrowed: true. It raises the debt.
const cents = n => Math.round(n * 100) / 100;

async function changeOwed(store, id, by, borrowed) {
  const debt = await store.get('debts', id);
  if (debt) await store.merge('debts', id, { owed: cents((debt.owed || 0) + by), ...(borrowed ? { start: cents((debt.start || 0) + by) } : {}) });
}

// What this entry pays off, if anything was coming up for it: the same debt due within two weeks,
// or the same amount within four days. Keeps a payment from being counted twice.
const matches = entry => d => !entry.borrowed && isMoney(d) && kindOf(d) === entry.kind && (entry.kind === 'debt'
  ? d.debt === entry.debt && d.date <= shift(entry.date, 14)
  : d.amount === entry.amount && Math.abs(between(entry.date, d.date)) <= 4);

// Saves an entry. item: the upcoming one it pays, when you started from there.
// Returns a problem to show, or nothing when it worked.
async function logMoney(store, { id = 'm' + Date.now(), ...entry }, item) {
  let left = null, done = null;
  if (entry.debt) {
    // Start from the balance saved right now, in case another device changed it.
    const debt = await store.get('debts', entry.debt);
    if (!debt) return 'This debt was removed on another device.';
    // What the bank's lines did to it isn't in the saved balance
    const bank = ((debts.find(d => d.id === entry.debt)?.owed || 0) - (savedDebts.find(d => d.id === entry.debt)?.owed || 0)), owed = cents((debt.owed || 0) + bank);
    if (!entry.borrowed && !(entry.amount <= owed)) return `Only ${money(owed)} is left on this one.`;
    left = cents(owed + moves(entry));
    await changeOwed(store, entry.debt, moves(entry), entry.borrowed);
  }
  try { await store.set('money', id, entry); }
  catch (e) { if (entry.debt) await changeOwed(store, entry.debt, -moves(entry), entry.borrowed); throw e; }
  try {
    item ||= [...await store.all('dates'), ...dueOnce()].filter(matches(entry)).sort((a, b) => (a.date < b.date ? -1 : 1))[0];
    if (item) done = await settle(store, item, entry.amount);
  } catch (e) { await dropMoney(store, { ...entry, id }); throw e; }
  toast((entry.borrowed ? `${money(entry.amount)} added to ${entry.name}. It's at ${money(left)}.`
    : left === 0 ? `${entry.name} is paid off.`
    : entry.kind === 'in' ? `${money(entry.amount)} in.`
    : entry.kind === 'out' ? `${money(entry.amount)} out.`
    : `${money(entry.amount)} paid${entry.name ? ' on ' + entry.name : ' on debt'}.`) + (done?.text || ''),
  async () => { await dropMoney(store, { ...entry, id }); await done?.undo(); });
}

// Takes an entry out, and undoes what it did to its debt.
async function dropMoney(store, entry) {
  await store.remove('money', entry.id);
  if (entry.debt) await changeOwed(store, entry.debt, -moves(entry), entry.borrowed);
}

// The form for logging money, and behind each line of the log.
function editMoney(store, debts, entry, kind = 'in', date) {
  const all = [...debts].sort((a, b) => (a.order || 0) - (b.order || 0)), linked = entry?.debt, borrowing = () => picked('money-kind') === 'borrow';
  const kinds = choice('money-kind', 'What is it', [['in', 'Money in'], ['out', 'Money out'], ['debt', 'Debt payment'], ...(entry ? [] : [['borrow', 'Borrowed']])], entry?.kind || kind);
  const pick = el('select', { id: 'money-debt' }), which = el('div', { class: 'field' }, el('label', { for: 'money-debt' }, 'Which debt'), pick), who = field('money-who', 'Who from', { maxlength: 60 });
  const newOne = () => { who.hidden = which.hidden || pick.value !== 'new'; };
  const sort = () => {
    which.hidden = !!entry || !['debt', 'borrow'].includes(picked('money-kind'));
    fill(pick, all.filter(d => borrowing() || d.owed > 0).map(d => el('option', { value: d.id }, `${d.name} (${money(d.owed || 0)})`)), borrowing() ? el('option', { value: 'new' }, 'Someone new') : el('option', { value: '' }, 'Not on my list'));
    newOne();
  };
  kinds.onchange = sort; pick.onchange = newOne;
  openForm({
    title: linked ? `${money(entry.amount)} ${entry.borrowed ? 'added to' : 'paid on'} ${entry.name}` : entry ? 'Change this' : 'Log money',
    keep: { kind: 'money', id: entry?.id },
    body: [
      linked ? el('p', { class: 'hint' }, 'To change the amount, remove it and log it again.') : kinds,
      !linked && field('money-amount', 'Amount ($)', { inputmode: 'decimal', value: entry?.amount }),
      which, who,
      field('money-note', 'What for', { value: entry?.note, maxlength: 80 }),
      field('money-date', 'Day', { type: 'date', value: entry?.date || date || now() })
    ],
    extra: entry && [el('button', { type: 'button', onclick: async () => {
      try { await dropMoney(store, entry); closeForm(); const { id, ...again } = entry; toast('Removed.', () => logMoney(store, again)); }
      catch { problem(NOT_SAVED); }
    } }, 'Remove')],
    save: async () => {
      const date = $('money-date').value, note = $('money-note').value.trim();
      if (!/^\d{4}-\d\d-\d\d$/.test(date)) return 'Pick a day.';
      if (linked) { await store.merge('money', entry.id, { date, note }); return; }
      const sum = amount($('money-amount').value), kind = picked('money-kind');
      if (!(sum > 0)) return 'Enter an amount, like 305 or 305.50.';
      if (entry) { await store.merge('money', entry.id, { date, note, amount: sum, kind }); return; }
      let debt = ['debt', 'borrow'].includes(kind) && all.find(d => d.id === pick.value);
      if (kind === 'borrow' && !debt) { // the first time you borrow from someone
        const name = $('money-who').value.trim();
        if (!name) return 'Who is it from?';
        debt = { id: 'd' + Date.now(), name };
        await store.set('debts', debt.id, { name, note: '', group: 'mine', order: Date.now(), owed: 0, start: 0, asOf: date });
      }
      return logMoney(store, { date, kind: kind === 'borrow' ? 'in' : kind, amount: sum, note, ...(debt ? { debt: debt.id, name: debt.name } : {}), ...(kind === 'borrow' ? { borrowed: true } : {}) });
    }
  });
  sort();
}

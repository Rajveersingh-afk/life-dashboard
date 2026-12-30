// Money in, money out and debt payments. Every screen uses this, so a payment logged on
// any of them lowers the debt and shows up everywhere.
// An entry looks like {date, kind: 'in' | 'out' | 'debt', amount, note, debt: debtId, name: debtName}.
const cents = n => Math.round(n * 100) / 100;

async function changeOwed(store, id, by) {
  const debt = await store.get('debts', id);
  if (debt) await store.merge('debts', id, { owed: cents((debt.owed || 0) + by) });
}

// What this entry pays off, if anything was coming up for it: the same debt due within two weeks,
// or the same amount within four days. Keeps a payment from being counted twice.
const matches = entry => d => isMoney(d) && kindOf(d) === entry.kind && (entry.kind === 'debt'
  ? d.debt === entry.debt && d.date <= shift(entry.date, 14)
  : d.amount === entry.amount && Math.abs(between(entry.date, d.date)) <= 4);

// Saves an entry. item: the upcoming one it pays, when you started from there.
// Returns a problem to show, or nothing when it worked.
async function logMoney(store, entry, item) {
  let left = null, done = null;
  if (entry.debt) {
    // Start from the balance saved right now, in case another device changed it.
    const debt = await store.get('debts', entry.debt);
    if (!debt) return 'This debt was removed on another device.';
    if (!(entry.amount <= debt.owed)) return `Only ${money(debt.owed || 0)} is left on this one.`;
    left = cents(debt.owed - entry.amount);
    await store.merge('debts', entry.debt, { owed: left });
  }
  const id = 'm' + Date.now();
  try { await store.set('money', id, entry); }
  catch (e) { if (entry.debt) await changeOwed(store, entry.debt, entry.amount); throw e; }
  try {
    item ||= (await store.all('dates')).filter(matches(entry)).sort((a, b) => (a.date < b.date ? -1 : 1))[0];
    if (item) done = await settle(store, item, entry.amount);
  } catch (e) { await dropMoney(store, { ...entry, id }); throw e; }
  toast((left === 0 ? `${entry.name} is paid off.`
    : entry.kind === 'in' ? `${money(entry.amount)} in.`
    : entry.kind === 'out' ? `${money(entry.amount)} out.`
    : `${money(entry.amount)} paid${entry.name ? ' on ' + entry.name : ' on debt'}.`) + (done?.text || ''),
  async () => { await dropMoney(store, { ...entry, id }); await done?.undo(); });
}

// Takes an entry out, and puts a payment back on its debt.
async function dropMoney(store, { id, debt, amount }) {
  await store.remove('money', id);
  if (debt) await changeOwed(store, debt, amount);
}

// The form for logging money, and behind each line of the log.
function editMoney(store, debts, entry, kind = 'in', date) {
  const open = debts.filter(d => d.owed > 0).sort((a, b) => (a.order || 0) - (b.order || 0));
  const linked = entry?.debt;
  const kinds = choice('money-kind', 'What is it', [['in', 'Money in'], ['out', 'Money out'], ['debt', 'Debt payment']], entry?.kind || kind);
  const which = el('div', { class: 'field' }, el('label', { for: 'money-debt' }, 'Which debt'),
    el('select', { id: 'money-debt' }, ...open.map(d => el('option', { value: d.id }, `${d.name} (${money(d.owed)})`)), el('option', { value: '' }, 'Not on my list')));
  const sort = () => { which.hidden = !!entry || picked('money-kind') !== 'debt'; };
  kinds.onchange = sort;
  openForm({
    title: linked ? `${money(entry.amount)} paid on ${entry.name}` : entry ? 'Change this' : 'Log money',
    keep: { kind: 'money', id: entry?.id },
    body: [
      linked ? el('p', { class: 'hint' }, 'To change the amount, remove it and log it again.') : kinds,
      !linked && field('money-amount', 'Amount ($)', { inputmode: 'decimal', value: entry?.amount }),
      which,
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
      const debt = kind === 'debt' && open.find(d => d.id === $('money-debt').value);
      return logMoney(store, { date, kind, amount: sum, note, ...(debt ? { debt: debt.id, name: debt.name } : {}) });
    }
  });
  sort();
}

// Debts, smallest first, each with what's left of it as a bar that shrinks as you pay.
const isParents = d => d.group === 'parents';
const owed = list => Math.round(list.reduce((sum, d) => sum + (d.owed || 0), 0));

function drawDebts() {
  const mine = debts.filter(d => !isParents(d)), parents = debts.filter(isParents), known = debts.filter(d => d.owed != null);
  const paid = known.reduce((sum, d) => sum + Math.max(0, (d.start || 0) - d.owed), 0), began = known.reduce((sum, d) => sum + (d.start || 0), 0);
  $('total').textContent = money(owed(mine) + owed(parents));
  $('mine-total').textContent = money(owed(mine));
  $('parents-total').textContent = money(owed(parents));
  $('paid-total').textContent = money(paid);
  $('paid-bar').style.width = (began ? 100 * paid / began : 0) + '%';
  const rank = d => d.owed == null ? -1 : d.owed === 0 ? Infinity : d.owed, order = (a, b) => rank(a) - rank(b) || (a.order || 0) - (b.order || 0);
  fill($('mine'), mine.length ? mine.sort(order).map(debtTile) : [el('p', { class: 'empty' }, 'No debts here yet.'),
    !debts.length && store.where === 'browser' && el('button', { type: 'button', class: 'wide main', onclick: () => openMove(store, true) }, 'Load my data')]);
  fill($('parents'), parents.sort(order).map(debtTile));
  $('parents-box').hidden = !parents.length;
}

function debtTile(d) {
  const target = aimed()?.id === d.id, bar = el('span', { class: 'hp' }, el('i')), next = dueFrom(coming, today, shift(today, 400)).find(x => x.d.debt === d.id);
  bar.firstChild.style.width = (d.owed != null && d.start > 0 ? Math.min(100, 100 * d.owed / d.start) : d.owed ? 100 : 0) + '%';
  return el('div', { class: 'tile' + (d.owed === 0 ? ' done' : '') + (target ? ' target' : '') },
    el('button', { type: 'button', class: 'open', onclick: () => editDebt(d.id) },
      el('span', { class: 'top' }, el('span', {}, d.name), d.owed == null ? el('mark', {}, 'Add amount') : el('b', {}, d.owed === 0 ? 'Paid off' : money(d.owed))), bar,
      el('span', { class: 'foot' }, el('small', { title: d.note || null }, d.note || ''), next && el('em', { class: urgent(next) && 'soon' }, `${money(next.amount)} ${away(next.date)}`))),
    d.owed > 0 && !isParents(d) && el('button', { type: 'button', class: 'aimer', title: 'Make this the target', 'aria-label': `Make ${d.name} the target`, 'aria-pressed': String(target), onclick: () => aimAt(d) }, icon('aim')));
}

async function aimAt(d) {
  try {
    for (const old of debts.filter(x => x.target && x.id !== d.id)) await store.merge('debts', old.id, { target: false });
    await store.merge('debts', d.id, { target: !d.target });
  } catch { toast(NOT_SAVED); }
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
      const data = { name, note: $('debt-note').value.trim(), group: picked('debt-group') };
      if (set != null) Object.assign(data, { owed: set, start: Math.max(d?.start || 0, set) });
      if (!d) { await store.set('debts', 'd' + Date.now(), { owed: null, start: null, order: Date.now(), ...data }); return; }
      if (paid) {
        const wrong = await logMoney(store, { date: now(), kind: 'debt', amount: paid, note: '', debt: d.id, name });
        if (wrong) return wrong;
      }
      await store.merge('debts', d.id, data);
    }
  });
}

function removeItem(list, item) {
  const { id, ...before } = item;
  store.remove(list, id).then(() => { closeForm(); toast(`${item.name} removed.`, () => store.set(list, id, before)); }, () => problem(NOT_SAVED));
}

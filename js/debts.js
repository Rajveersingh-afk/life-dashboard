// Debts, smallest first, each with what's left of it as a bar that shrinks as you pay, and twelve months of payments.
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

// Twelve months of payments, a bar for each
function beat(paid) {
  const sums = Array.from({ length: 12 }, (_, i) => moveMonth(today.slice(0, 7), i - 11)).map(m => -total(paid.filter(l => l.month === m))), high = Math.max(...sums);
  return high > 0 && svg('svg', { class: 'beat', viewBox: '0 0 71 16', 'aria-hidden': 'true' }, ...sums.map((n, i) => { const h = n > 0 ? 3 + 13 * n / high : 1; return svg('rect', { class: n > 0 && 'on', x: i * 6, y: 16 - h, width: 5, height: h }); }));
}
// The newest statement of the card a debt is about, when its statements are loaded
const cardOf = d => d.follows ? newestStatement(d.follows) : /card|visa|master|credit/i.test(d.name) && !isParents(d) ? [...new Set(statementList(inside.loaded).map(s => s.account))].filter(a => CARD.test(a)).map(newestStatement).find(s => d.name.toUpperCase().includes(accountCalled(s.account).toUpperCase()) || /credit|card/i.test(d.name)) : null;
const shortDay = date => say(date, { month: 'short', day: 'numeric' });

function debtTile(d) {
  const target = aimed()?.id === d.id, bar = el('span', { class: 'hp' }, el('i')), next = dueFrom(coming, today, shift(today, 400)).find(x => x.d.debt === d.id);
  const paid = paymentsOn(d.id).filter(l => l.cat === 'debt'), card = cardOf(d);
  bar.firstChild.style.width = (d.owed != null && d.start > 0 ? Math.min(100, 100 * d.owed / d.start) : d.owed ? 100 : 0) + '%';
  return el('div', { class: 'tile' + (d.owed === 0 ? ' done' : '') + (target ? ' target' : '') },
    el('button', { type: 'button', class: 'open', id: 'debt-' + d.id, onclick: () => editDebt(d.id) },
      el('span', { class: 'top' }, el('span', {}, d.name), d.owed == null ? el('mark', {}, 'Add amount') : el('b', {}, d.owed === 0 ? 'Paid off' : money(d.owed)), beat(paid)), bar,
      el('span', { class: 'foot' }, el('small', { title: d.note || null }, d.note || ''),
        card && el('small', { class: !d.follows && Math.abs(card.closing / 100 - d.owed) >= 1 && 'ask' }, `${accountCalled(card.account)} said ${money(card.closing / 100)}, ${shortDay(card.to)}`),
        paid[0] && el('small', { class: 'went' }, `${money(-paid[0].amount)} paid ${shortDay(paid[0].date)}`),
        next && el('em', { class: urgent(next) && 'soon' }, `${money(next.amount)} ${away(next.date)}`))),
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
  const d = id && debts.find(x => x.id === id), saved = id && savedDebts.find(x => x.id === id);
  if (id && !d) return;
  const open = d && d.owed != null, all = d ? paymentsOn(id) : [], paid = all.filter(l => l.cat === 'debt'), card = d && cardOf(d);
  const about = [
    field('debt-name', 'Name', { value: d?.name, maxlength: 60 }),
    field('debt-note', 'Note', { value: d?.note, maxlength: 120 }),
    choice('debt-group', 'Whose debt', [['mine', 'Mine'], ['parents', "Parents'"]], d ? (isParents(d) ? 'parents' : 'mine') : group)
  ];
  const sum = (label, hint) => field('debt-sum', label, { inputmode: 'decimal' }, hint);
  openForm({
    title: d ? d.name : 'Add a debt',
    keep: { kind: 'debt', id, group },
    body: d ? [
      open && el('p', { class: 'left' }, el('b', {}, money(d.owed)), d.owed ? ' left' : ', paid off', d.follows && el('small', {}, `Follows your ${accountCalled(d.follows)} statements`)),
      open && choice('debt-do', 'What happened', [...(d.owed ? [['paid', 'I paid']] : []), ['more', 'I borrowed'], ['set', 'Set the balance']], d.owed ? 'paid' : 'more'),
      sum(open ? 'Amount ($)' : 'Amount owed ($)'),
      card && el('button', { type: 'button', class: 'wide', id: 'debt-follow', onclick: async () => {
        const { id: _, ...before } = saved;
        try { await (d.follows ? store.merge('debts', id, { follows: null }) : follow(saved, card)); closeForm(); toast(d.follows ? `${d.name} stays at ${money(d.owed)} until you change it.` : `${d.name} follows your ${accountCalled(card.account)} statements now.`, () => store.set('debts', id, before)); }
        catch { problem(NOT_SAVED); }
      } }, d.follows ? 'Stop following the statements' : `Follow the ${accountCalled(card.account)} statements: ${money(card.closing / 100)}, ${shortDay(card.to)}`),
      all.length > 0 && el('div', { class: 'payments' }, el('h3', {}, `${money(-total(paid))} paid`, el('small', {}, plural(paid.length, 'payment') + (paid.length ? ' since ' + say(paid.at(-1).date, { month: 'long', year: 'numeric' }) : ''))),
        ...all.slice(0, 4).map(lineRow), el('button', { type: 'button', class: 'wide', id: 'debt-all', onclick: () => { closeForm(); openSpending({ debt: id }); } }, `See ${all.length > 1 ? 'all ' + all.length : 'it'} in Spending`)),
      el('details', {}, el('summary', {}, 'Name, note and whose debt'), ...about)]
      : [about[0], sum('Amount owed ($)', 'Leave it empty if you don\'t know yet.'), ...about.slice(1)],
    extra: d && [el('button', { type: 'button', onclick: () => removeItem('debts', saved) }, 'Remove')],
    save: async () => {
      const n = amount($('debt-sum').value), what = open ? picked('debt-do') : 'set', name = $('debt-name').value.trim();
      if (Number.isNaN(n)) return 'Use numbers only, like 305 or 305.50.';
      if (!name) return 'Give the debt a name.';
      const data = { name, note: $('debt-note').value.trim(), group: picked('debt-group') };
      // Payments up to today are in the balance you type. Later ones lower it.
      if (what === 'set' && n != null) Object.assign(data, { owed: n, start: Math.max(saved?.start || 0, n), asOf: today, ...(d?.follows ? { follows: null } : {}) });
      if (!d) { await store.set('debts', 'd' + Date.now(), { owed: null, start: null, order: Date.now(), ...data }); return; }
      if (what !== 'set' && n) {
        const wrong = await logMoney(store, { date: now(), kind: what === 'paid' ? 'debt' : 'in', amount: n, note: '', debt: d.id, name, ...(what === 'more' ? { borrowed: true } : {}) });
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

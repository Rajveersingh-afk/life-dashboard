// Catch up: calls, payments and anything else to do once. Each one done is a point, and nothing here ever takes one
// away: what's still open doesn't count against the day or the streak.
//
// An item is a row in the list "activities" without a plan: {once: true, name, order, from, won, day, amount, debt}.
//   from   the day it was added             day     when it should be done, if you said so
//   won    the day it was done, or null     amount  for a payment: ticking it logs it, on its debt if it has one
let once = [], wins = {}; // all of them, and how many were done on each day

// Due within three days comes first, then what has no day, then what's further ahead
const openOnce = () => { const soon = shift(today, 3), rank = t => !t.day ? 1 : t.day <= soon ? 0 : 2; return once.filter(t => !t.won).sort((a, b) => rank(a) - rank(b) || (a.day || '').localeCompare(b.day || '') || b.order - a.order); };
// The ones with an amount and a day are bills like any other, so the money screens show them too
const dueOnce = () => once.filter(t => !t.won && t.amount > 0 && t.day).map(t => ({ id: t.id, once: true, name: t.name, date: t.day, amount: t.amount, debt: t.debt || null }));

// 'Phone bill $45 friday' is a name, an amount and a day
const WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'], weekdayOf = date => day(date).getDay();
function readQuick(text) {
  let amount = null, day = null, name = text.replace(/\s*\$\s?(\d[\d,]*(?:\.\d{1,2})?)(?![\d.])/, (all, n) => { amount = +n.replace(/,/g, '') || null; return ''; }).replace(/\s+/g, ' ').trim();
  const m = /^(.+?) (?:(?:on|by|before|this|next) )?(today|tonight|tomorrow|mon|tues?|wed|thu(?:rs?)?|fri|(?:mon|tues|wednes|thurs|fri|satur|sun)day|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.? \d{1,2})$/i.exec(name);
  if (m && !/ (from|since|last|every|on|by)$/i.test(' ' + m[1])) {
    const word = m[2].toLowerCase(), date = / \d/.test(word) && [today.slice(0, 4), +today.slice(0, 4) + 1].map(y => readDay(`${y}-${monthNumber(word)}-${word.match(/\d+$/)[0]}`)).find(d => d >= today);
    day = date || (/^to(day|night)$/.test(word) ? today : word === 'tomorrow' ? shift(today, 1) : WEEKDAYS.includes(word.slice(0, 3)) ? shift(today, (WEEKDAYS.indexOf(word.slice(0, 3)) - weekdayOf(today) + 6) % 7 + 1) : null);
    if (day) name = m[1];
  }
  return { name, amount, day };
}
// 'Pay Sam $50' pays Sam's debt, if there is one
const debtIn = name => /^(re)?pay\b/i.test(name) && debts.find(d => d.owed > 0 && d.name.length > 2 && ` ${name} `.toUpperCase().replace(/[^A-Z\d']+/g, ' ').includes(` ${d.name.toUpperCase().replace(/[^A-Z\d']+/g, ' ').trim()} `));

const addOnce = item => store.set('activities', 'o' + Date.now(), { once: true, from: today, order: Date.now(), won: null, day: null, amount: null, debt: null, ...item });
$('catch-add').onsubmit = async e => {
  e.preventDefault();
  const box = $('catch-new'), text = box.value, item = readQuick(text), page = { m: 'money', s: 'spending', d: 'debts' }[text.trim().toLowerCase()];
  if (page) { box.value = ''; location.hash = page; return; } // one of the page keys, typed in here by mistake
  if (!loaded() || !item.name) return;
  const day = item.day || (shown > today ? shown : null), here = shown; // on a day ahead, it's for that day
  box.value = '';
  try { await addOnce({ ...item, day, debt: (item.amount && debtIn(item.name)?.id) || null }); if (day && day !== here) toast(`Added for ${dayName(day)}.`); } catch { box.value = text; toast(NOT_SAVED); }
};

const whenOnce = date => date === today ? 'today' : date < today ? 'since ' + say(date, { month: 'short', day: 'numeric' }) : between(today, date) < 7 ? say(date, { weekday: 'long' }) : say(date, { month: 'short', day: 'numeric' });
const dayName = date => say(date, { weekday: 'short', month: 'short', day: 'numeric' });
const inFull = n => Number.isInteger(n) ? money(n) : exact(n);

// The column. Today it has what's open, with what you got done under it. A day ahead has what's planned for it, bills
// and other dates too. A past day has what was done then.
function drawCatch() {
  const now = shown === today, later = shown > today, done = once.filter(t => later ? t.won && t.day === shown : t.won === shown).sort((a, b) => b.order - a.order);
  const open = now ? openOnce() : later ? once.filter(t => !t.won && t.day === shown).sort((a, b) => a.order - b.order) : [], due = later ? timesDue(coming.filter(d => !d.once), shown, shown) : [];
  $('catch-name').textContent = later ? 'Planned' : 'Catch up';
  $('catch-add').hidden = shown < today; $('catch-new').placeholder = later ? 'Add for ' + dayName(shown) : 'Call, pay, send, fix';
  if (later) fill($('catch-tally'), open.length + due.length > 0 && String(open.length + due.length));
  else fill($('catch-tally'), done.length ? el('b', {}, '+' + done.length) : now && 'each one is a point', done.length > 0 && (now ? ' today' : ' that day'));
  fill($('catch-list'), [...open, ...done].map(t => {
    const debt = t.amount > 0 && debtOf(t.debt), on = !!t.won, about = on ? '' : [t.day && !later && whenOnce(t.day), debt && 'pays ' + debt.name].filter(Boolean).join(', ');
    return el('div', { class: 'do' + (on ? ' on' : '') },
      el('button', { type: 'button', class: 'tick', id: 'do-' + t.id, 'aria-pressed': String(on), 'aria-label': t.name, onclick: () => tickOnce(t) }, icon(on ? 'check' : 'box')),
      el('button', { type: 'button', class: 'what', title: 'Change it', onclick: () => editOnce(t.id) }, el('span', {}, t.name), about && el('small', { class: t.day && t.day <= today && 'soon' }, about)),
      t.amount > 0 && el('b', {}, inFull(t.amount)));
  }), due.map(x => el('button', { type: 'button', class: 'do bill', onclick: () => openComing(x.d) }, el('span', { class: 'key ' + kindOf(x.d) }, x.d.name), isMoney(x.d) && el('b', {}, money(x.amount)))),
  shown < today && !done.length && el('p', { class: 'empty' }, 'Nothing here.'));
}

async function tickOnce(t) {
  const was = record(), row = $('do-' + t.id)?.closest('.do').getBoundingClientRect(), debt = t.amount > 0 && debtOf(t.debt);
  if (!t.won && debt && t.amount > debt.owed) return toast(`Only ${money(debt.owed || 0)} is left on ${debt.name}.`);
  try {
    if (t.won) {
      const paid = entries.find(e => e.id === 'once-' + t.id);
      if (paid) await dropMoney(store, paid);
      return await store.merge('activities', t.id, { won: null });
    }
    const job = t.amount > 0 ? logMoney(store, { id: 'once-' + t.id, date: today, kind: debt ? 'debt' : 'out', amount: t.amount, note: t.name, ...(debt ? { debt: debt.id, name: debt.name } : {}) }, { ...t, once: true }) : store.merge('activities', t.id, { won: today });
    shoot(row);
    const wrong = await job;
    if (wrong) toast(wrong); else if (!t.amount) cheer(was);
  } catch { toast(NOT_SAVED); }
}

// Done: the energy runs from the item into the core
function shoot(from) {
  const box = $('stage').getBoundingClientRect(), c = $('core').getBoundingClientRect();
  if (view !== 'today') return;
  if (!from?.width || from.left < c.right || matchMedia('(prefers-reduced-motion: reduce)').matches) return flash();
  const y = from.top + from.height / 2 - box.top, x = from.left - box.left, to = c.left - box.left + c.width * .935, cy = c.top - box.top + c.height / 2;
  const shot = svg('path', { d: `M${x} ${y}H${x - 14}V${cy}H${to}`, pathLength: 100 }), end = () => { if (shot.isConnected) { shot.remove(); flash(); } };
  $('shots').append(shot); shot.addEventListener('animationend', end); setTimeout(end, 700);
}

// The form, for a new one or to change one. Only the name is needed.
function editOnce(id, day) {
  const t = id && once.find(x => x.id === id);
  if (id && !t) return;
  const sum = field('once-amount', 'Amount ($)', { inputmode: 'decimal', value: t?.amount }, 'Only for a payment. Ticking it logs the payment.');
  const which = el('div', { class: 'field' }, el('label', { for: 'once-debt' }, 'Pays off'),
    el('select', { id: 'once-debt' }, el('option', { value: '' }, 'Not a debt'), ...debts.filter(d => d.owed > 0 || d.id === t?.debt).map(d => el('option', { value: d.id, selected: d.id === t?.debt }, `${d.name} (${money(d.owed || 0)})`))));
  const sort = () => { which.hidden = !(amount($('once-amount').value) > 0); };
  sum.oninput = sort;
  openForm({
    title: t ? t.name : 'Catch up on',
    keep: { kind: 'once', id, day },
    body: [t && !t.won && el('button', { type: 'button', class: 'wide main', id: 'once-done', onclick: () => { closeForm(); tickOnce(t); } }, t.amount > 0 ? `Paid ${inFull(t.amount)}` : 'Done'),
      field('once-name', 'What', { value: t?.name, maxlength: 80 }), field('once-day', 'By', { type: 'date', value: t ? t.day : day }, 'Leave it empty if any day will do.'), ...(t?.won ? [] : [sum, which])],
    extra: t && [el('button', { type: 'button', onclick: () => removeItem('activities', t) }, 'Remove')],
    save: async () => {
      const name = $('once-name').value.trim(), day = $('once-day').value || null, n = t?.won ? t.amount : amount($('once-amount').value);
      if (!name) return 'What do you want to catch up on?';
      if (Number.isNaN(n) || n === 0) return 'Enter an amount, like 45 or 45.50, or leave it empty.';
      const item = { name, day, amount: n, debt: (t?.won ? t.debt : n && $('once-debt').value) || null };
      if (t) await store.merge('activities', id, item); else await addOnce(item);
    }
  });
  if (!t?.won) sort();
}

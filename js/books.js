// One set of books for every screen. Two things go in: the lines out of your bank files, and what's logged in Dash.
// The same payment is often in both. Then the bank's line counts and the logged one doesn't, so nothing counts twice.
//
// A line looks like {date, month, amount, place, text, how, account, cat, debt}.
//   amount  minus when it went out      place   who it went to, in capitals and the same every time
//   cat     one of CATEGORIES           debt    the id of the debt it pays off or adds to
//   entry   the log entry it is, when no bank file has it yet
//   logged  the log entry that turned out to be the same payment
let bank = null, picks = {}, inside = {}; // month → lines as saved, what you picked for a place, and the row that says which statements are in
let savedDates = null;                    // what's coming as saved. "coming" has the payments to catch up on too
let savedDebts = null;                    // debts as saved. "debts" has what's owed today, with the bank's lines worked in
let lines = null;                         // the books, newest first. null means: work them out again

// One person can go by several names
const samePlace = place => { for (let i = 0; i < 9 && picks[place]?.startsWith('='); i++) place = picks[place].slice(1); return place; };
const COMES_BACK = /REFUND|CORRECTION|REVERS|CANCEL|RETURN|EXPIRED/i;

function books() {
  if (lines) return lines;
  coming = [...savedDates, ...dueOnce()];
  const bills = coming.filter(isMoney), cards = new Set(Object.keys(bank).filter(m => bank[m].some(x => CARD.test(x[4]))));
  lines = Object.entries(bank).flatMap(([month, items]) => {
    const covered = cards.has(month) || cards.has(moveMonth(month, -1));
    return items.map((x, i) => readLine(month, x, i, covered, bills));
  });
  matchBounced();
  const found = matchLogged();
  for (const e of entries) if (!found.has(e.id)) lines.push(readEntry(e, bills));
  lines.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : a.amount - b.amount));
  debts = savedDebts.map(owedToday);
  return lines;
}

function readLine(month, x, i, covered, bills) {
  const [date, amount, text, how, account, own] = x, raw = placeOf(/^(\d+|ref)$/i.test(text) && how ? how : text, how);
  let place = samePlace(raw), item = x;
  // A bill that names who it goes to, like your share of a phone plan, isn't paying that person back
  const bill = !own && amount < 0 && bills.find(b => !b.income && !b.debt && Math.abs(b.amount + amount) <= b.amount * .02 && ` ${b.name} ${b.note || ''} `.toUpperCase().split(/[^A-Z\d']+/).join(' ').includes(` ${place} `));
  if (bill) { place = samePlace(bill.name.toUpperCase()); item = [date, amount, bill.name, '', account]; }
  let [cat, debt] = (own || picks[place] || sortOut(item, place, covered, bills)).split(':');
  if (bill && cat === 'other') cat = 'bills';
  // Money in from someone you owe is more borrowed, unless it's a payment that came back
  if (cat === 'debt' || cat === 'borrow') cat = amount > 0 && !COMES_BACK.test(how + text) ? 'borrow' : 'debt';
  return { month, i, date: month + '-' + date, amount, text, how, account, raw, place, cat, debt };
}

// A logged entry as a line, for what no bank file has yet
function readEntry(e, bills) {
  const text = e.name || e.note || (e.kind === 'in' ? 'Money in' : 'Money out'), place = samePlace(text.toUpperCase()), amount = e.kind === 'in' ? e.amount : -e.amount;
  // Paying a card whose own lines are here moves money. What was bought is what counts.
  let cat = savedDebts.find(d => d.id === e.debt)?.follows ? 'move' : e.borrowed ? 'borrow' : e.kind === 'debt' ? 'debt' : (picks[place] || sortOut(['', amount, text, '', ''], place, false, bills)).split(':')[0];
  if (e.kind === 'out' && (COMES_IN[cat] || cat === 'move')) cat = 'other';
  if (e.kind === 'in' && !e.debt && !COMES_IN[cat]) cat = 'in';
  return { entry: e, month: e.date.slice(0, 7), date: e.date, amount, text, how: '', account: null, raw: place, place, cat, debt: e.debt };
}

// A payment that bounced comes back as a line of its own. It goes with the payment, so the two cancel out.
function matchBounced() {
  const by = new Map();
  for (const l of lines) if (l.amount < 0) { const k = l.account + l.amount; by.has(k) || by.set(k, []); by.get(k).push(l); }
  for (const l of lines) if (l.amount > 0 && /ITEM RETURNED|RETURNED ITEM/i.test(`${l.how} ${l.text}`)) {
    const paid = (by.get(l.account + -l.amount) || []).filter(o => !o.back && o.date <= l.date && between(o.date, l.date) <= 7).sort((a, b) => (a.date < b.date ? 1 : -1))[0];
    if (paid) { paid.back = true; Object.assign(l, { bounced: true, place: paid.place, cat: paid.cat, debt: paid.debt }); }
  }
}

// Finds what you logged in the bank's lines: about the same amount, within four days. Gives entry id → line.
function matchLogged() {
  const found = new Map(), open = new Set(['debt', 'borrow', 'send', 'in', 'other', 'cash', 'move']);
  for (const e of [...entries].sort((a, b) => (a.date < b.date ? -1 : 1))) {
    const from = shift(e.date, -4), to = shift(e.date, 4), out = e.kind !== 'in';
    let best = null, least = Infinity;
    for (const l of lines) {
      if (l.date < from || l.date > to || l.logged || l.bounced || (l.amount < 0) !== out) continue;
      const same = e.debt && l.debt === e.debt, off = Math.abs(Math.abs(l.amount) - e.amount) / e.amount;
      if (off > (same ? .25 : .03) || (e.debt ? !same && (l.debt || !open.has(l.cat)) : l.cat === 'move')) continue;
      const score = off * 100 + Math.abs(between(l.date, e.date)) + (l.cat === 'move' ? 50 : 0);
      if (score < least) { best = l; least = score; }
    }
    if (!best) continue;
    best.logged = e; found.set(e.id, best);
    if (e.debt && !best.debt && best.cat !== 'move') { best.debt = e.debt; best.cat = e.borrowed ? 'borrow' : 'debt'; }
  }
  return found;
}

// What's owed on a debt today: the balance you gave, plus and minus the bank's lines for it since that day.
// A payment that was logged too has already lowered the balance, so only the difference counts.
const moves = e => (e.borrowed ? e.amount : -e.amount);
function owedToday(d) {
  if (d.owed == null || !d.asOf) return d;
  let n = 0, more = 0;
  for (const l of lines) if (l.debt === d.id && !l.entry && l.date > d.asOf && !(l.logged?.date <= d.asOf)) {
    const change = l.amount - (l.logged?.debt === d.id ? moves(l.logged) : 0);
    n += change; if (l.cat === 'borrow') more += change;
  }
  return Math.abs(n) < .005 ? d : { ...d, owed: Math.max(0, cents(d.owed + n)), start: cents((d.start || 0) + more) };
}
const paymentsOn = id => books().filter(l => l.debt === id && !l.back && !l.bounced); // newest first, with what was borrowed

// ---- what new bank lines change elsewhere ----
const newestStatement = account => statementList(inside.loaded).filter(s => s.account === account).sort((a, b) => (a.to < b.to ? 1 : -1))[0];
// A card's debt can follow its statements: the balance of the newest one, and what was logged after it
function follow(d, s) {
  const owed = Math.max(0, cents(s.closing / 100 + entries.filter(e => e.debt === d.id && e.date > s.to).reduce((n, e) => n + moves(e), 0)));
  return store.merge('debts', d.id, { follows: s.account, asOf: s.to, owed, start: Math.max(d.start || 0, owed) });
}

// Marks what was due and is in the bank now as paid, and moves a followed card to its newest statement.
// Gives {said, undo}: what to tell you, and how to put it back.
async function carryOver() {
  const paid = [], said = [], undo = [], taken = new Set();
  books();
  for (const { id } of coming.filter(d => isMoney(d) && d.date <= today)) for (let i = 0; i < 40; i++) {
    const all = books(), d = coming.find(x => x.id === id);
    if (!d || d.date > today) break;
    const due = stillDue(d), from = shift(d.date, -5), to = shift(d.date, 10);
    const l = all.find(l => !l.entry && !l.logged && !l.back && !l.bounced && !taken.has(l.month + l.i) && l.date >= from && l.date <= to && (l.amount > 0) === !!d.income
      && Math.abs(Math.abs(l.amount) - due) <= due * .03 && (d.debt ? l.debt === d.debt : !l.debt && l.cat !== 'move'));
    if (!l) break;
    taken.add(l.month + l.i);
    undo.unshift((await settle(store, d, due)).undo);
    if (!paid.includes(d.name)) paid.push(d.name);
  }
  if (paid.length) said.push(`${paid.join(', ')}: found in the bank, marked paid.`);
  for (const d of savedDebts.filter(d => d.follows)) {
    const s = newestStatement(d.follows), { id, ...before } = d;
    if (!s || s.to <= (d.asOf || '')) continue;
    await follow(d, s); undo.unshift(() => store.set('debts', id, before));
    said.push(`${d.name} is at ${money(savedDebts.find(x => x.id === id).owed)} now.`);
  }
  return { said: said.join(' '), undo: async () => { for (const back of undo) await back(); } };
}

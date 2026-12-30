// Reads RBC's PDF statements: bank accounts (chequing, savings) and cards (Visa, Mastercard).
//
// A PDF has no rows or columns, only bits of text with a place on the page. So the bits go back into lines, the
// headings show where each column is, and what was read is checked against the totals the statement prints itself.
// A statement that doesn't add up is never loaded. The PDF stays in your browser: only its lines are saved.
let reader = null; // the PDF library is big, so it's only fetched for the first PDF
const openReader = () => reader ||= import('../lib/pdf.js').then(lib => {
  lib.GlobalWorkerOptions.workerSrc = new URL('lib/pdf.worker.js?v=15', document.baseURI).href;
  return { lib, worker: new lib.PDFWorker() };
}).catch(e => { reader = null; throw e; });

async function readPdf(data) {
  const { lib, worker } = await openReader(), task = lib.getDocument({ data, worker, isEvalSupported: false, disableFontFace: true, verbosity: 0 }), doc = await task.promise, pages = [];
  try { for (let n = 1; n <= doc.numPages; n++) { const page = await doc.getPage(n); pages.push(toLines((await page.getTextContent()).items)); page.cleanup(); } }
  finally { await task.destroy(); }
  return pages;
}

// Bits of text into lines from top to bottom, each with its cells from left to right: {x, end, text}
function toLines(items) {
  const bits = [];
  for (const { str, width, transform: [a, b, c, d, x, y] } of items) {
    if (!str.trim() || Math.abs(b) > .01 * Math.abs(a) || a <= 0) continue; // the code printed up the side of the page is no use
    // Runs of spaces are gaps between columns, so they split a bit in two
    for (const m of str.matchAll(/\S+(?: {1,2}\S+)*/g)) bits.push({ x: x + width * m.index / str.length, end: x + width * (m.index + m[0].length) / str.length, y, size: Math.abs(d) || 8, text: m[0] });
  }
  bits.sort((p, q) => q.y - p.y || p.x - q.x);
  const lines = [];
  for (const b of bits) { const l = lines.at(-1); if (l && l.y - b.y <= 2.6) l.bits.push(b); else lines.push({ y: b.y, bits: [b] }); }
  return lines.map(l => {
    const cells = [];
    for (const b of l.bits.sort((p, q) => p.x - q.x)) {
      const c = cells.at(-1), gap = c ? b.x - c.end : 0;
      if (c && gap < b.size * 1.1) { c.text += (gap > b.size * .14 ? ' ' : '') + b.text; c.end = Math.max(c.end, b.end); }
      else cells.push({ x: b.x, end: b.end, text: b.text });
    }
    return { cells, text: cells.map(c => c.text.replace(/\s+/g, ' ')).join(' ') };
  });
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const monthNumber = name => MONTHS.indexOf(name.slice(0, 3).toLowerCase()) + 1;
const dayOn = (y, m, d) => m ? readDay(`${y}-${m}-${d}`) : null;
const MONEY = /^\(?-?\$?-?(\d[\d,]*)?\.\d\d-?\)?$/;
const centsOf = text => { const n = readAmount(text.replace(/[=+]/g, '')); return n == null ? null : Math.round(n * 100); };
// The first amount after some words, anywhere in the statement
const afterWords = (lines, words) => { for (const l of lines) { const m = new RegExp(words + '[^$\\d]*?([-−=+\\s]*\\$?\\s*-?(?:\\d[\\d,]*)?\\.\\d\\d)', 'i').exec(l.text); if (m) return centsOf(m[1]); } return null; };

const CARD_PERIOD = /STATEMENT FROM ([A-Z]{3,9})\.? (\d{1,2})(?:, ?(\d{4}))? TO ([A-Z]{3,9})\.? (\d{1,2}), ?(\d{4})/;

// One PDF can hold several statements. Gives a list of {account, last, from, to, opening, closing, lines, off},
// where off is by how many cents it doesn't add up, and usd is true for a US dollar account. Empty when there's no RBC statement in it.
function readStatements(pages) {
  const parts = [];
  for (const page of pages) {
    const starts = page.some(l => /your opening balance on/i.test(l.text)) || page.some(l => CARD_PERIOD.test(l.text)) && page.some(l => /PREVIOUS (STATEMENT|ACCOUNT) BALANCE/.test(l.text));
    if (starts || !parts.length) parts.push([]);
    parts.at(-1).push(page);
  }
  // A cover letter comes before the first page of a statement
  return parts.map(part => part.some(p => p.some(l => CARD_PERIOD.test(l.text))) ? readCard(part) : readAccount(part)).filter(Boolean);
}

// ---- chequing and savings ----
// "Visa Debit purchase - 3092 SOME SHOP" is a kind and a name
const KIND = new RegExp('^((?:(?:contactless |mobile )?interac (?:flash )?(?:purchase|refund|correction)|visa debit [a-z]+|online banking (?:payment|transfer)|online transfer (?:sent|received)|www (?:payment|transfer|pmt|tfr)' +
  '|e-?transfer(?: - autodeposit| -? ?request fulfilled| sent| received| from| cancel\\w*| reclaim\\w*)?|payroll deposit|direct deposit|(?:misc|bill|loan|auto|insurance|mortgage|telephone bill|utility bill|prov/local gvt|federal|business) payment' +
  '|insurance|investment|business pad|personal pad|rent ?/ ?leases?)(?: ?- ?[A-Z]{0,2}\\d{3,})?)\\s+(\\S.*)$', 'i');
function twoParts(said) {
  const all = said.join(' ').replace(/\s+/g, ' ').trim(), m = KIND.exec(all);
  return m && !/^- ?[A-Z]{0,2}\d+$|^ref\b/i.test(m[2]) ? [m[1], m[2]] : !m && said.length > 1 && HOW.test(said[0]) ? [said[0], said.slice(1).join(' ')] : ['', all];
}

function readAccount(pages) {
  const all = pages.flat(), period = all.map(l => /From ([A-Z][a-z]+)\.? (\d{1,2}), ?(\d{4}) to ([A-Z][a-z]+)\.? (\d{1,2}), ?(\d{4})/i.exec(l.text)).find(Boolean);
  if (!period) return null;
  const from = dayOn(period[3], monthNumber(period[1]), period[2]), to = dayOn(period[6], monthNumber(period[4]), period[5]);
  const opening = afterWords(all, 'opening balance on [a-z]+\\.? \\d{1,2}, ?\\d{4}'), closing = afterWords(all, 'closing balance on [a-z]+\\.? \\d{1,2}, ?\\d{4}');
  if (!from || !to || opening == null || closing == null) return null;
  const top = all.slice(0, 40).map(l => l.text).join(' '), account = /personal savings/i.test(top) ? 'Savings' : 'Chequing';
  if (/\bU\.?S\.? (dollar|personal|high interest|daily|premium)/i.test(top)) return { usd: true };

  const rows = [];
  let date = null, said = [], balance = opening, into = 0, out = 0, dayOff = false, done = false, headed = false;
  for (const page of pages) {
    let col = null;
    for (const line of page) {
      const cell = name => line.cells.find(c => name.test(c.text)), heads = [/^description/i, /withdrawals/i, /deposits/i, /balance \(/i].map(cell);
      if (heads.every(Boolean)) { col = { text: heads[0].x, first: heads[1].x, ends: heads.slice(1).map(c => c.end) }; headed = true; continue; }
      if (!col || done) continue;
      let words = '', day = null;
      const sums = [null, null, null]; // out, in, balance
      for (let { x, end, text } of line.cells) {
        // A long name can run right up to its amount
        const stuck = /^(.*\S) (-?\$?(?:\d[\d,]*)?\.\d\d)$/.exec(text);
        if (stuck && x < col.first && col.ends.some(e => Math.abs(e - end) < 7)) { words += ' ' + stuck[1]; text = stuck[2]; x = col.first; }
        if (x < col.text - 3) { if (/^\d{1,2} ?[A-Za-z]{3,}$/.test(text)) day = text; else if (/^\d{1,2} ?[A-Za-z]{3} /.test(text)) { day = /^\d{1,2} ?[A-Za-z]{3}/.exec(text)[0]; words += ' ' + text.slice(day.length); } }
        else if (MONEY.test(text) && x > col.first - 30) { const i = col.ends.map(e => Math.abs(e - end)); sums[i.indexOf(Math.min(...i))] = centsOf(text); }
        else if (x < col.first - 4) words += ' ' + text;
      }
      words = words.trim();
      if (/^closing balance/i.test(words)) { done = true; break; }
      if (/^opening balance/i.test(words)) continue;
      if (/^\d+ of \d+$/i.test(line.text) || /^(important information|please check this|stay connected)/i.test(line.text)) { said = []; col = null; continue; }
      if (day) { const [, d, m] = /^(\d{1,2}) ?([A-Za-z]{3})/.exec(day), n = monthNumber(m), y = +to.slice(0, 4); const on = dayOn(y, n, d); date = on && on <= shift(to, 3) ? on : dayOn(y - 1, n, d); said = []; }
      if (words) said.push(words);
      const change = sums[0] != null ? -sums[0] : sums[1];
      if (change != null && date) {
        const [how, text] = twoParts(said);
        rows.push([date, change / 100, tidy(text) || tidy(how) || 'No name', tidy(how).replace(/ ?- ?[A-Z]{0,2}\d+$/, ''), account]);
        said = []; balance += change; if (change < 0) out -= change; else into += change;
      }
      if (sums[2] != null && sums[2] !== balance) dayOff = true;
    }
  }
  const last = lastFour(all.map(l => /account number:\s*([\d*x -]{4,})/i.exec(l.text)?.[1]).find(Boolean));
  if (!headed && opening !== closing) return null;
  const said1 = afterWords(all, 'total deposits into your account'), said2 = afterWords(all, 'total withdrawals from your account');
  const off = closing - balance || (said1 != null && Math.abs(said1) - into) || (said2 != null && Math.abs(said2) - out) || (dayOff ? 1 : 0);
  return finish(account, last, from, to, opening, closing, rows, off);
}

// ---- Visa and Mastercard ----
function readCard(pages) {
  const all = pages.flat(), period = all.map(l => CARD_PERIOD.exec(l.text)).find(Boolean);
  if (!period) return null;
  const [, m1, d1, y1, m2, d2, y2] = period, to = dayOn(y2, monthNumber(m2), d2), from = dayOn(y1 || (monthNumber(m1) > monthNumber(m2) ? y2 - 1 : y2), monthNumber(m1), d1);
  const opening = afterWords(all, 'PREVIOUS (?:STATEMENT|ACCOUNT) BALANCE'), closing = afterWords(all, 'TOTAL ACCOUNT BALANCE') ?? afterWords(all, '(?:NEW|CREDIT) BALANCE');
  if (!from || !to || opening == null || closing == null) return null;
  const account = /mastercard/i.test(all.find(l => /visa|mastercard/i.test(l.text))?.text) ? 'Mastercard' : 'Visa';

  const rows = [];
  let owed = opening, open = null;
  const add = cents => { rows.push([open.date, -cents / 100, open.text, '', account]); owed += cents; open = null; };
  for (const page of pages) {
    let edge = null;
    for (const line of page) {
      const head = line.cells.find(c => /AMOUNT \(\$\)/.test(c.text));
      if (head && /ACTIVITY DESCRIPTION/.test(line.text)) { edge = head.end + 14; open = null; continue; } // right of it is another box
      if (edge == null) continue;
      let sum = null, text = '';
      for (const c of line.cells) {
        if (c.x > edge) break;
        const m = /^(.*?)\s*(-?\$-?(?:\d[\d,]*)?\.\d\d)$/.exec(c.text);
        if (m) { sum = centsOf(m[2]); text += ' ' + m[1]; } else text += ' ' + c.text;
      }
      text = text.replace(/\s+/g, ' ').trim();
      if (/^(TOTAL ACCOUNT BALANCE|NEW BALANCE|CREDIT BALANCE|TIME TO PAY|INTEREST RATE CHART|INSTALLMENT PLAN)/i.test(text)) { edge = null; open = null; continue; }
      const row = /^\^? ?([A-Z]{3}) (\d{1,2}) ([A-Z]{3}) (\d{1,2}) \^? ?(\S.*)$/.exec(text);
      if (row && monthNumber(row[1]) && monthNumber(row[3])) {
        const y = +to.slice(0, 4), on = dayOn(y, monthNumber(row[1]), row[2]);
        open = { date: on && on <= to ? on : dayOn(y - 1, monthNumber(row[1]), row[2]), text: tidy(row[5]) || 'No name' };
        if (!open.date) open = null; else if (sum != null) add(sum);
      } else if (open && sum != null && /^[\d ]*$/.test(text)) add(sum); // the amount came with the number under it
      else if (/^SUBTOTAL/.test(text)) open = null;
    }
  }
  // Interest and fees that are only in the summary box
  let off = closing - owed;
  if (off) {
    const said = name => centsOf(all.map(l => new RegExp(`(?:^| )${name} (-?\\$(?:\\d[\\d,]*)?\\.\\d\\d)`).exec(l.text)?.[1]).find(Boolean) || ''), box = [['Interest', said('Interest')], ['Fees', said('Fees')]].filter(([, n]) => n > 0);
    if (box.length && box.reduce((n, [, x]) => n + x, 0) === off) { for (const [name, n] of box) rows.push([to, -n / 100, name === 'Fees' ? 'Annual fee' : 'Purchase interest', '', account]); off = 0; }
  }
  return finish(account, lastFour(all.map(l => /\d{4} ?\d{0,2}\*+ ?\*+ ?(\d{4})/.exec(l.text)?.[1]).find(Boolean)), from, to, opening, closing, rows, off);
}

const lastFour = text => (text || '').replace(/\D/g, '').slice(-4);
const finish = (account, last, from, to, opening, closing, rows, off) => ({ account, last, from, to, opening, closing, off: Math.abs(off || 0),
  lines: rows.map(([date, amount, text, how, name]) => ({ month: date.slice(0, 7), item: [date.slice(8), amount, text, how, name, null, 'p'] })) });

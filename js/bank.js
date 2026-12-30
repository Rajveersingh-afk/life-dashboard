// Reads the CSV file your bank lets you download, and works out what each line was for. js/statement.js reads PDFs.
//
// Every month is one row in the list "spending": id '2026-12', {items: [[day, amount, text, how, account, category, from], ...]}.
//   day       '03'                          amount    minus when it went out
//   text      what the bank wrote           how       'Contactless Interac purchase', when the bank says
//   account   'Chequing', 'Chequing 2'      category  only when you picked one for this line alone
//   from      'p' for a line out of a PDF statement
// The row 'rules' holds what you picked for a whole place: {'TIM HORTONS': 'eat', 'SOME LENDER': 'debt:d1', 'SAMMY': '=SAM'}. That's a
// category, the debt it goes to, or the same person under another name. The row 'statements' says which
// PDF statements are in, with the balances in cents, how many lines and which account: {loaded: {'Visa|2026-10-06|2026-11-03|56809|33143':
// [24, 'Visa']}, accounts: {a mark made from the last four digits: 'Visa'}, names: {what you call an account: {'Visa': 'Travel card'}}}.
// Account and card numbers are thrown away before anything is saved.
const CATEGORIES = {
  home: 'Rent & home', debt: 'Debt paid', bills: 'Bills', food: 'Groceries', eat: 'Eating out', car: 'Car & transit', shop: 'Shopping', fun: 'Fun',
  subs: 'Subscriptions', body: 'Health & gym', study: 'Courses', send: 'Sent to people', cash: 'Cash', fees: 'Fees & interest', other: 'Unsorted',
  pay: 'Pay', in: 'Other money in', borrow: 'Borrowed', move: 'Between my accounts'
};
const BY_BANK = { move: 1, card: 1, fees: 1, pay: 1, debt: 1, send: 1, cash: 1 }; // told by how the bank words it, not by a shop's name
const COMES_IN = { pay: 1, in: 1, borrow: 1 }; // the rest is spending, except 'move', which isn't counted at all
const CARD = /visa|master|credit|amex|american express/i;
const accountName = t => /visa/i.test(t) ? 'Visa' : /master/i.test(t) ? 'Mastercard' : /chequ|check/i.test(t) ? 'Chequing' : /sav/i.test(t) ? 'Savings' : tidy(t) || 'Account';

// The first match wins, so the exact names come before the general words.
const words = list => new RegExp(`(^|[^A-Z0-9])(${list.replaceAll('~', '[A-Z]*')})(?![A-Z])`); // whole words; ~ lets a word go on
const SORTING = [
  ['move', words("(ONLINE|TELEPHONE|MOBILE) BANKING TRANSFER|ONLINE TRANSFER TO DEPOSIT|TFR~|WWW TR~|INTERNAL TRANSFER|TRANSFER (TO|FROM) (SAVINGS|CHEQUING|DEPOSIT)|FIND & SAVE")],
  ['card', words("VISA (ROYAL|RBC|TD|CIBC|SCOTIA~|DESJ~|BMO)|RBC (ROYAL BANK )?(VISA|MASTERCARD|MC|CREDIT)|MASTERCARD|MBNA|CAPITAL ONE|AMEX|AMERICAN EXPRESS|CREDIT CARD|TRIANGLE|CTFS|PC (FINANCIAL|MASTER~)|ROGERS BANK|NEO FINANCIAL")],
  ['fees', words("FEES?|SERVICE CHARGE|CREDIT ADJUSTMENT|OVERDRAFT|NSF|(PURCHASE|LOAN|CREDIT|ADVANCE|CASH ADVANCE)? ?INTEREST|OVERLIMIT")],
  ['pay', words("PAYROLL|PAY ROLL|SALARY|DIRECT DEP~")],
  ['debt', words("TD AUTO|AUTO FINANCE|TDAF|LOAN~|NSLSC|PAY2DAY|MONEY MART|NATIONAL MONEY|CASH MONEY|ICASH|CAPTAIN CASH|EASYFINANCIAL|EASYHOME|FAIRSTONE|SPRING FINANCIAL|MOGO|LENDDIRECT|COLLECTION~|RECOVER(Y|IES)|AFFIRM|KLARNA|AFTERPAY|SEZZLE|FLEXITI")],
  ['send', words("E-?TRANSFER|E-TRF|ONLINE TRANSFER SENT|EMAIL TRANSFER|WISE|REMIT~|WESTERN UNION|MONEYGRAM|INSTAREM|XOOM|WORLDREMIT|LEMFI|TAPTAP")],
  ['cash', words("ATM|ABM|PTB|CASH WITHDRAWAL|WITHDRAWAL")],
  ['eat', words("UBER ?\\*? ?EATS|DOORDASH~|SKIP ?THE ?DISHES|FANTUAN")],
  ['subs', words("NETFLIX|SPOTIFY~|DISNEY ?(\\+|PLUS)|PRIME VIDEO|(AMAZON|AMZN) PRIME|PRIME MEMBER|CRAVE|YOUTUBE|GOOGLE|APPLE\\.COM|ITUNES|ICLOUD|OPENAI|CHATGPT|CLAUDE|ANTHROPIC|MICROSOFT|XBOX|PLAYSTATION|NINTENDO|ADOBE|DROPBOX|PATREON|AUDIBLE|TWITCH|DISCORD|NORDVPN|EXPRESSVPN|GITHUB|CANVA|NOTION|LINKEDIN|DUOLINGO|HINGE|TINDER|BUMBLE")],
  ['body', words("SHOPPERS|SDM|REXALL|AQUATIC~|RECREATION|LEISURE|REC CENTRE|PHARM~|LONDON DRUGS PHARM~|CLINIC|DENTAL|DENTIST~|PHYSIO~|CHIRO~|MASSAGE|OPTIC~|OPTOM~|SPECSAVERS|MEDICAL|LIFELABS|GYM|FITNESS|GOODLIFE|CLUB ?16|PLANET FIT~|YMCA|CRUNCH|CROSSFIT|YOGA|BARBER~|HAIR~|SALON|POPEYE.?S SUPP~|SUPPLEMENT~|GNC|RUNNING ROOM|RACE ?ROSTER")],
  ['study', words("ALLIANCE FRAN~|UDEMY|COURSERA|COLLEGE|UNIVERSITY|TUITION|ITALKI|PREPLY|LINGODA|COMPTIA|PEARSON|SCHOOL")],
  ['car', words("COSTCO GAS|CENTEX|AIR-SERV|CANADIAN TIRE GAS|ESSO|SHELL|PETRO~|CHEVRON|HUSKY|MOBIL|CO-?OP GAS|GAS BAR|PARK(ING|ADE)|IMPARK|EASYPARK|PAYBYPHONE|INDIGO PARK|HONK|ICBC|BCAA|COMPASS|TRANSLINK|TRANSIT|UBER|LYFT|EVO CAR|MODO|TAXI|CAR WASH|AUTO ?(BODY|MOTIVE|REPAIR|PARTS|CARE)|MR\\.? LUBE|LUBE|LORDCO|KAL TIRE|TOYOTA|HONDA|BC FERRIES")],
  ['fun', words("CINEPLEX|LANDMARK CIN~|STEAM~|EPIC GAMES|TICKETMASTER|EVENTBRITE|ROGERS ARENA|BC PLACE|BCLC|PLAYNOW|LOTTO|CASINO|BET365|LIQU|LIQUO~|BCLS|BCS|BEER|WINE|BREW~|PUB|BAR|TAVERN|LOUNGE|CANNAB~|DISPENSARY|[A-Z]*VAPE~|SMOKE~|BOWLING|ARCADE|AIRBNB|BOOKING\\.COM|EXPEDIA|HOTEL|AIR CANADA|WESTJET|FLAIR|AIRLINES?")],
  ['home', words("RENT|PROPERT~|REALTY|STRATA|LANDLORD|BC HYDRO|HYDRO|FORTIS|ENBRIDGE|SQUARE ONE|IKEA|HOME DEPOT|RONA|LOWE.?S|WAYFAIR|STRUCTUBE|JYSK|LAUNDR~")],
  ['bills', words("ROGERS|FIDO|TELUS|KOODO|PUBLIC MOBILE|BELL|VIRGIN|FREEDOM|CHATR|LUCKY MOB~|SHAW|NOVUS|TEKSAVVY|OXIO|INSURANCE|MANULIFE|SUN ?LIFE|RECEIVER GENERAL")],
  ['shop', words("JD SPORTS|AMAZON|AMZN|BEST ?BUY|CANADIAN TIRE|DOLLARAMA|DOLLAR TREE|WINNERS|MARSHALLS|HOMESENSE|H ?& ?M|ZARA|UNIQLO|OLD NAVY|GAP|NIKE|ADIDAS|SPORT ?CHEK|LULULEMON|FOOT ?LOCKER|SIMONS|HUDSON.?S BAY|STAPLES|LONDON DRUGS|MEMORY EXPRESS|CANADA COMPUTERS|APPLE STORE|EBAY|ETSY|ALIEXPRESS|TEMU|SHEIN|INDIGO|CHAPTERS|SEPHORA|MUJI|VALUE VILLAGE|DECATHLON|MEC|ARITZIA")],
  ['food', words("SAFEWAY|SAVE ?-?ON|SUPERSTORE|NO ?FRILLS|LOBLAW~|SOBEYS|FRESHCO|IGA|BUY-?LOW|T ?& ?T|H ?MART|WHOLE FOODS|URBAN FARE|NESTERS|CHOICES|FRUITICANA|SABZI|PRICESMART|THRIFTY|QUALITY FOODS|COSTCO|WAL-?MART|INSTACART|GROCER~|SUPERMARK~|PRODUCE|BUTCHER~|MEATS?|7-ELEVEN|CIRCLE K")],
  ['eat', words("TIM HORTONS|STARBUCKS|MCDONALD~|SUBWAY|A ?& ?W|WENDY~|BURGER~|KFC|POPEYE~|TACO~|DOMINO~|PIZZA|PANAGO|FRESHSLICE|CHIPOTLE|FIVE GUYS|TRIPLE O~|WHITE SPOT|DENNY~|EARLS|CACTUS CLUB|JOEY|BROWNS SOCIAL|NANDO~|DAIRY QUEEN|CHATIME|BUBBLE|BOBA|GONG CHA|JJ BEAN|BLENZ|COFFEE|CAFE|CAFFE|ESPRESSO|BAKERY|DONUT~|RESTAUR~|RESTO|BISTRO|KITCHEN|EATERY|GRILL|DINER|SUSHI|RAMEN|PHO|NOODLE~|SHAWARMA|DONAIR|KEBAB|CURRY|TANDOOR~|BIRYANI|DHABA|SWEETS|CHAI|TEA|TAQUERIA|BURRITO~|QUESADA|WAFFLE~|NAYAX|VENDING|CUISINE|POKE|DELI|BBQ|WINGS|CHICKEN|FOODS?")],
  ['food', words("MARKET")]
];

// ---- reading the file ----
function readTable(text) {
  text = text.replace(/^\uFEFF/, '');
  const top = text.slice(0, text.search(/\r|\n|$/)), split = [',', ';', '\t'].sort((a, b) => top.split(b).length - top.split(a).length)[0];
  const rows = [];
  let row = [], cell = '', quoted = false;
  const next = () => { row.push(cell.trim()); cell = ''; }, end = () => { next(); if (row.some(Boolean)) rows.push(row); row = []; };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) { if (c !== '"') cell += c; else if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false; }
    else if (c === '"') quoted = true;
    else if (c === split) next();
    else if (c === '\n' || c === '\r') { if (cell || row.length) end(); }
    else cell += c;
  }
  if (cell || row.length) end();
  return rows;
}

// '12/3/2026' is 3 December, unless the file shows that it puts the day first
function readDay(text, dayFirst) {
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(text), y, mo, d;
  if (m) [, y, mo, d] = m;
  else if ((m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/.exec(text))) [, mo, d, y] = dayFirst ? [0, m[2], m[1], m[3]] : m;
  else { const at = /[a-z]{3}/i.test(text) ? new Date(text) : NaN; return isNaN(at) ? null : iso(at); }
  const date = `${y}-${mo.padStart(2, '0')}-${d.padStart(2, '0')}`;
  return iso(day(date)) === date ? date : null; // refuses 13/45
}
// '-1,204.50', '(1,204.50)', '$1,204.50' or '' (null)
function readAmount(text) {
  const t = (text || '').replace(/[$\s,]/g, '').replace('−', '-').replace(/^\((.*)\)$/, '-$1').replace(/^(.*)-$/, '-$1');
  return t && !isNaN(t) ? Math.round(t * 100) / 100 : null;
}

// Card numbers, account numbers and transfer codes go. The shop's name stays.
const tidy = text => text.replace(/^[- ]+/, '').replace(/[ -]*\b\d{4,5}-\d{5,}\b/g, '').replace(/[ -]*[*xX]{2,}\d{2,}/g, '').replace(/\d{7,}/g, '').replace(/\s+/g, ' ').trim();
const HOW = /purchase|refund|payment|deposit|transfer|withdrawal|\bfee\b|interest|insurance|cheque|reversal|debit|\bloan\b|\brent\b/i;

// Gives {lines, left}: the lines as they're saved, with their month, and how many couldn't be used.
function readBankFile(text) {
  const rows = readTable(text), find = (row, name) => row.findIndex(c => name.test(c));
  let head = rows.findIndex(r => find(r, /^(transaction |posted |posting )?date$/i) >= 0 && r.length > 2), at;
  if (head >= 0) {
    const r = rows[head], texts = r.flatMap((c, i) => /^(description( \d)?|details|merchant.*|payee|memo|name|transaction)$/i.test(c) ? [i] : []);
    at = { date: find(r, /^(transaction |posted |posting )?date$/i), texts, account: find(r, /^account( type)?$/i), number: find(r, /^account (number|no\.?)$/i), sum: find(r, /^(cad\$|amount.*|value)$/i), usd: find(r, /^usd\$$/i),
      out: find(r, /^(debit|withdrawal|money out|funds out|paid out)/i), in: find(r, /^(credit|deposit|money in|funds in|paid in)/i) };
  } else if (rows[0]?.length >= 4 && readDay(rows[0][0])) { head = -1; at = { date: 0, texts: [1], account: -1, sum: -1, usd: -1, out: 2, in: 3 }; } // no headings: date, text, out, in
  if (!at || !at.texts.length || (at.sum < 0 && at.out < 0)) return null;

  const body = rows.slice(head + 1), dayFirst = body.some(r => +(/^(\d{1,2})[-/.]\d/.exec(r[at.date] || '')?.[1]) > 12), lines = [];
  let left = 0;
  for (const r of body) {
    const date = readDay(r[at.date] || '', dayFirst), out = readAmount(r[at.out]), into = readAmount(r[at.in]);
    const sum = at.sum >= 0 ? readAmount(r[at.sum]) : out ? -Math.abs(out) : into && Math.abs(into);
    if (!date || !sum) { left++; continue; } // a total, a pending line, or US dollars
    let [text, more = ''] = at.texts.map(i => r[i] || '').filter(Boolean), how = '';
    if (more && HOW.test(text)) { how = text; text = more; }
    else if (!more && /^(contactless |visa )?(interac|debit) [a-z ]+- ?\d{3,4} \S/i.test(text)) [, how, text] = /^(.*?- ?\d{3,4}) (.*)$/.exec(text);
    how = tidy(how).replace(/ ?- ?[A-Z]{0,2}\d+$/, '');
    lines.push({ month: date.slice(0, 7), item: [date.slice(8), sum, tidy(text || '') || how || 'No name', how, accountName(r[at.account] || '')], last: (r[at.number] || '').replace(/\D/g, '').slice(-4) });
  }
  // Some card files count what you buy as plus. Buying happens far more often than paying it off, so turn those around.
  const card = lines.filter(l => CARD.test(l.item[4])), paid = card.filter(l => /payment|paiement/i.test(l.item[2]));
  if (paid.length ? paid.every(l => l.item[1] < 0) : card.length > 2 && card.every(l => l.item[1] > 0)) for (const l of card) l.item[1] = -l.item[1];
  return lines.length ? { lines, left } : null;
}

// ---- what a line was for ----
const TOWNS = 'VANCOUVER|SURREY|BURNABY|RICHMOND|ABBOTSFORD|LANGLEY|COQUITLAM|DELTA|NEW WESTMINSTER|MAPLE RIDGE|CHILLIWACK|MISSION|WHITE ROCK|SQUAMISH|WHISTLER|VICTORIA|KELOWNA|KAMLOOPS|TORONTO|MISSISSAUGA|BRAMPTON|OTTAWA|MONTREAL|CALGARY|EDMONTON|WINNIPEG|HALIFAX';
const TOWN = new RegExp(`(\\s*(NORTH |WEST |PORT |NOR|N\\.? |W\\.? )?(${TOWNS}))?\\s+(BC|AB|ON|QC|MB|SK|NS|NB|CA|CAN|WA|NY)$`);
const NAMES = [[/^FUNDS TRANSFER FEE/, 'WIRE FEE'], [/^NSF (ITEM )?FEE/, 'NSF FEE'], [/^(ONLINE|TELEPHONE|MOBILE) (BANKING )?TRANSFER/, 'TRANSFER'], [/^TD (AUTO|LOAN)/, 'TD AUTO FINANCE'], [/^AMZN|^AMAZON(?! PRIME)/, 'AMAZON'], [/^UBER.*EATS/, 'UBER EATS'], [/^UBER/, 'UBER'], [/^APPLE\.COM/, 'APPLE'], [/^MCDONALD/, "MCDONALD'S"], [/^TIM HORTON|^HOSPITALITY-TIM/, 'TIM HORTONS'], [/^STARBUCKS/, 'STARBUCKS'],
  [/^COSTCO GAS/, 'COSTCO GAS'], [/^COSTCO/, 'COSTCO'], [/^WAL-?MART/, 'WALMART'], [/^REAL (CDN|CANADIAN)|^SUPERSTORE/, 'SUPERSTORE'], [/^SAVE ?-?ON/, 'SAVE-ON-FOODS'], [/^LONDON DRUGS/, 'LONDON DRUGS'], [/^CANADIAN TIRE(?! GAS)/, 'CANADIAN TIRE'], [/^DOLLARAMA/, 'DOLLARAMA'],
  [/^NETFLIX/, 'NETFLIX'], [/^SPOTIFY/, 'SPOTIFY'], [/^STEAM/, 'STEAM'], [/^DOORDASH/, 'DOORDASH'], [/^SKIP ?THE/, 'SKIPTHEDISHES'], [/^CLAUDE|^ANTHROPIC/, 'CLAUDE'], [/^OPENAI|^CHATGPT/, 'CHATGPT'], [/^(AUTOMATIC )?PAYMENT ?- ?THANK/, 'CARD PAYMENT'], [/^CANVA/, 'CANVA'], [/^CINEPLEX/, 'CINEPLEX'], [/^REMITLY/, 'REMITLY'], [/^KLARNA/, 'KLARNA'], [/^SAFEWAY/, 'SAFEWAY'], [/^SHELL/, 'SHELL'], [/^ESSO/, 'ESSO'], [/^PETRO/, 'PETRO-CANADA'], [/^CHEVRON|^CHV\d/, 'CHEVRON'], [/^SHOPPERS|^SDM \d/, 'SHOPPERS'], [/^COMPASS/, 'COMPASS CARD']];
const known = new Map(); // names are worked out once
function placeOf(text, how = '') {
  // An e-Transfer has a person's name with a code after it
  const person = /e-?transfer/i.test(how), key = (person ? '@' : '') + text;
  if (known.has(key)) return known.get(key);
  let t = text.toUpperCase();
  if (person) t = t.replace(/^REQUEST FULFILLED /, '').replace(/ (CA)?[A-Z\d]{6}$/, '');
  t = t.replace(/^(BUSINESS|PERSONAL) PAD (?=\S)|^LOAN (?=TD )|^FUNDS TRANSFER CREDIT (TT )?(\d+\/)?(?=\S)|^EXPIRED ?- ?\d+ (?=\S)/, '');
  t = t.replace(/^(SQ|TST|SP|PY|PP|PAYPAL|IC|DD|CKE|LS|WWW)[ .]?\*\s*|^DD\/|^SP (?=\S)/, '').replace(TOWN, '').replace(/(\s*#|\s+NO\.?|\s+STORE) ?\d+.*$/, '').replace(/\*(?=\S*\d)\S*/, '').replace(/\b\d{3}-\d{3}-\d{4}\b.*$/, '').replace(/\s+(?=[A-Z]*\d)(?=\d*[A-Z])[A-Z\d]{6,}\b.*$/, '').replace(/\s+[A-Z]{0,3}\d{3,}[A-Z\d]*$/, '').replace(TOWN, '').replace(/[*\-/ ]+$/, '').trim();
  for (const [is, name] of NAMES) if (is.test(t)) { t = name; break; }
  known.set(key, t ||= text.toUpperCase());
  return t;
}
const showName = place => place.toLowerCase().replace(/(^|[\s\-&./(])([a-z])/g, (all, before, c) => before + c.toUpperCase())
  .replace(/\bMcd/g, 'McD').replace(/\b(Bc|Td|Rbc|Icbc|Iga|Kfc|Usa|Atm|Ikea|Mec|Bcaa|Nsf|Gst|Ymca)\b/g, w => w.toUpperCase());

// Gives a category, with the debt behind a colon when that's clear: 'eat' or 'debt:td'.
// covered: whether your RBC card's own lines for that time are loaded too. bills: what Dash already knows is due.
function sortOut(item, place, covered, bills) {
  const [, sum, text, how, account] = item, all = `${how} ${text}`.toUpperCase(), shop = `${place} ${text.toUpperCase()}`, onCard = CARD.test(account);
  if (onCard && sum > 0 && /PAYMENT|PAIEMENT/.test(all)) return 'move';
  let cat = (SORTING.find(([c, is]) => is.test(BY_BANK[c] ? all : shop)) || ['other'])[0];
  if (cat === 'card') return covered && /RBC|ROYAL/.test(all) ? 'move' : 'debt'; // what you bought is in the card's own lines
  if (sum > 0 && (onCard && cat !== 'pay' || /REFUND|CORRECTION|REVERS|CANCEL|RETURN/.test(how.toUpperCase()))) return cat; // money back, not money earned
  if (sum > 0) return cat === 'move' ? cat : cat === 'pay' || bills.some(b => b.income && cat !== 'send' && Math.abs(b.amount - sum) <= b.amount * .03) ? 'pay' : cat === 'debt' ? 'borrow' : ['send', 'other', 'cash', 'fees'].includes(cat) ? 'in' : cat; // money back from a shop counts against that shop
  if (cat === 'pay') cat = 'other';
  // Rent sent by e-Transfer, or a car payment with an odd name: the amount gives it away
  const near = (b, far) => !b.income && Math.abs(b.amount + sum) <= b.amount * far;
  if (cat === 'send' || cat === 'other') { const b = bills.find(b => near(b, 0)); if (b) return b.debt ? 'debt:' + b.debt : /rent/i.test(b.name) ? 'home' : 'bills'; }
  if (cat === 'debt') { const b = bills.find(b => b.debt && near(b, .02)); if (b) return 'debt:' + b.debt; }
  return cat;
}

// ---- putting lines in their months, each one once ----
const statementKey = s => [s.account, s.from, s.to, s.opening, s.closing].join('|');

// Pairs up two sorted lists of days, no more than far apart: as many pairs as there can be, then the closest ones.
// Gives the places in a that found a partner.
function pairUp(a, b, far) {
  if (!b.length) return [];
  const best = Array.from({ length: a.length + 1 }, () => new Float64Array(b.length + 1)), pair = (i, j) => Math.abs(a[i] - b[j]) <= far ? best[i + 1][j + 1] + 1e6 - Math.abs(a[i] - b[j]) : -1;
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) best[i][j] = Math.max(best[i + 1][j], best[i][j + 1], pair(i, j));
  const out = [];
  for (let i = 0, j = 0; i < a.length && j < b.length;) if (best[i][j] === pair(i, j)) { out.push(i++); j++; } else if (best[i][j] === best[i + 1][j]) i++; else j++;
  return out;
}

// Two accounts of the same kind are told apart by a mark made from the last four digits. The digits aren't kept.
const markOf = text => { let h = 2166136261; for (const c of text) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return (h >>> 0).toString(36); };
const squash = x => (x[3] + x[2]).toUpperCase().replace(/[^A-Z\d]/g, '');

// Gives {months, loaded, accounts, fresh, added, had, renamed} with everything new put in.
//   CSV files can overlap. If a file has a line three times and the month has it once, two are added.
//   A statement is in or it isn't: a purchase is only ever in one of them.
//   A CSV and a statement can hold the same purchase, worded differently, and on a card a few days apart.
function addFiles(months, inside, statements, files) {
  const out = { ...months }, touched = new Set(), now = { ...inside.loaded }, accounts = { ...inside.accounts };
  let added = 0, had = 0, renamed = 0;
  const open = m => { if (!touched.has(m)) { touched.add(m); out[m] = [...(out[m] || [])]; } return out[m]; };
  const put = l => { open(l.month).push(l.item); added++; };
  const nameFor = (kind, last) => {
    const mark = last ? markOf(kind + last) : null;
    if (!mark) return kind;
    if (!accounts[mark]) { let name = kind; for (let n = 2; Object.values(accounts).includes(name); n++) name = kind + ' ' + n; accounts[mark] = name; }
    return accounts[mark];
  };
  // Puts in the lines that have no twin in the other kind of file
  const putNew = (lines, other) => {
    const by = {}, slot = k => by[k] ||= { mine: [], theirs: [] }, number = date => Math.round(day(date) / 864e5);
    for (const l of lines) slot(l.item[1] + l.item[4]).mine.push({ l, at: number(l.month + '-' + l.item[0]) });
    for (const m in out) for (const x of out[m]) if (other(x) && by[x[1] + x[4]]) by[x[1] + x[4]].theirs.push(number(m + '-' + x[0]));
    const twins = new Set();
    for (const k in by) {
      const mine = by[k].mine.sort((a, b) => a.at - b.at), pairs = pairUp(mine.map(o => o.at), by[k].theirs.sort((a, b) => a - b), CARD.test(k) ? 5 : 3);
      for (const i of pairs) twins.add(mine[i].l);
    }
    had += twins.size;
    for (const l of lines) if (!twins.has(l)) put(l);
  };

  const fresh = [];
  // The account that goes back furthest is the first one. From the same day on, it's the one that's used the most.
  for (const s of [...statements].sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : b.lines.length - a.lines.length))) {
    const k = statementKey(s), name = nameFor(s.account, s.last), lines = s.lines.map(l => ({ month: l.month, item: [...l.item.slice(0, 4), name, null, 'p'] }));
    if (!(k in now)) { now[k] = [lines.length, name]; const { last, ...rest } = s; fresh.push({ ...rest, account: name, lines }); continue; }
    had += lines.length;
    if (Array.isArray(now[k])) continue;
    // Loaded before accounts were told apart: the lines stay, and get the right account
    now[k] = [lines.length, name]; renamed++;
    const done = new Set();
    let rest = lines;
    for (const alike of [(x, y) => squash(x) === squash(y), () => true]) rest = rest.filter(({ month, item }) => { // the same words first, then the same day and amount will do
      const list = open(month), i = list.findIndex(x => !done.has(x) && x[6] === 'p' && x[4] === s.account && x[0] === item[0] && x[1] === item[1] && alike(x, item));
      if (i >= 0) { const x = [...item]; x[5] = list[i][5]; list[i] = x; done.add(x); }
      return i < 0;
    });
  }
  putNew(fresh.flatMap(s => s.lines), x => x[6] !== 'p');

  const key = (m, x) => m + '|' + x.slice(0, 5).join('|');
  for (const file of files) {
    const have = {}, inFile = {}, lines = file.map(l => ({ month: l.month, item: [...l.item.slice(0, 4), nameFor(l.item[4], l.last)] }));
    for (const m in out) for (const x of out[m]) if (x[6] !== 'p') have[key(m, x)] = (have[key(m, x)] || 0) + 1;
    const unseen = lines.filter(l => { const k = key(l.month, l.item); inFile[k] = (inFile[k] || 0) + 1; return inFile[k] > (have[k] || 0); });
    had += lines.length - unseen.length;
    putNew(unseen, x => x[6] === 'p');
  }
  for (const m of touched) out[m].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  return { months: Object.fromEntries([...touched].map(m => [m, out[m]])), loaded: now, accounts, fresh, added, had, renamed };
}

// The statements that are in: [{account, from, to, closing}, ...]
const statementList = loaded => Object.entries(loaded || {}).map(([k, v]) => { const [kind, from, to, , closing] = k.split('|'); return { account: v[1] || kind, from, to, closing: +closing }; });

// Stretches with no statement between two that are there: [['Visa', from, to], ...]
function missingBetween(loaded) {
  const by = {}, out = [];
  for (const { account, from, to } of statementList(loaded)) (by[account] ||= []).push([from, to]);
  for (const account in by) {
    let end = null;
    for (const [from, to] of by[account].sort((a, b) => (a[0] < b[0] ? -1 : 1))) { if (end && between(end, from) > 4) out.push([account, shift(end, 1), shift(from, -1)]); if (!end || to > end) end = to; }
  }
  return out;
}

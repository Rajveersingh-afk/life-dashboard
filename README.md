# Dash

One page with four screens, written in plain HTML, CSS and JavaScript. There is nothing to install or build.

- **Today** (bolt): each daily task is a line that feeds the core. A day done is lit, a run of days gets thicker, a missed day leaves a gap. On the other side of the core is **Catch up**: calls, payments and anything else to do once. Type `Phone bill $45 friday` and press Enter. Each one done is a point. What's still open never costs one, and never breaks a streak. Under it: a square for every day of the year, what the next two pays have to cover, and the debt you're going after.
  Go to any day ahead with the arrows or by tapping its square, and what you type is planned for that day. Its payments and dates are listed there too. In the year, a red dot is something to do and an amber one is a bill.
- **Money** (dollar sign): a calendar with every amount in it, what each pay covers, six months as a graph, and what came and went. Solid has happened, outlined is still to come. *Everyday* is what you usually spend until the next pay, worked out from your bank files.
- **Spending** (a line that splits): where your money goes. Add your RBC statements (PDF) or the CSV your bank lets you download, and a month or a whole year becomes a beam that splits into everything it was spent on. It also shows the one before, your top places, and charges that keep coming back. The boxes at the top right show one account at a time. Tap a line to say what it was for. Money out can be **Debt paid** and money in can be **Borrowed**: pick the debt, and it goes down or up.
- **Debts** (crosshair): smallest first, each with a bar that shrinks as you pay and twelve months of payments. Tap one to pay, borrow, set the balance or see every payment. A credit card can follow its own statements. Tap a crosshair to pick your target.
- **+** adds anything from anywhere. The sliders open settings.
- **Attack mode**: tap the core, pick a task and 25, 50 or 90 minutes. When the time is up the task is marked done.

Keys on a PC: `T` `M` `S` `D` for the screens, `1` `2` `3` to mark a task, `C` to catch up on something, `A` for attack mode, `N` to add, arrows for days (ahead too) and months.

## What's in each folder

```
index.html        the page, with every icon in it
tracker.html      sends old links to the first screen
css/style.css     the look, colours at the top
js/config.js      which database the GitHub version uses (public values only)
js/store.js       saving, loading and signing in
js/ui.js          shared pieces: forms, the Undo message, moving data, the sign-in form
js/app.js         moving between screens, the + button, keys, loading
js/tasks.js       daily tasks: scores, streaks, marking and editing
js/today.js       draws the first screen: lines, core, year
js/catchup.js     things to do once, a point for each
js/attack.js      attack mode
js/pay.js         draws the money screen, and what each pay covers
js/debts.js       the debts screen
js/bank.js        reads the bank's CSV file, sorts each line and puts it in its month once
js/statement.js   reads RBC's PDF statements
js/spending.js    the spending screen
js/upcoming.js    upcoming payments, paydays and dates
js/money.js       logging money
js/books.js       one set of books for every screen: bank lines and logged money together, each payment once
manifest.webmanifest  the name and icon when it's added to a phone's home screen
img/              the focus lines behind the first screen, and icons
lib/              the Supabase library 2.120.0, for signing in, and Mozilla's pdf.js 6.5.438, for reading PDFs
database/setup.sql      the table, and the rule that only you can read your rows
database/automatic.sql  the daily job that logs repeating items by itself
```

## Where the data is

No balances, names or tasks are in this repo. They stay where you typed them:

- Opened in Claude, they are saved to your Claude account and show on every device.
- Opened from GitHub Pages, they are saved to your own Supabase database after you sign in, and show on
  every device. Until `js/config.js` is filled in, they are saved in that one browser instead.

To copy your data from one place to another, open settings and use **Move my data**.
Never commit that copied text: it holds your balances.

## Bank files

The Spending screen reads two kinds of files, as many at once as you like, or a whole folder:

- **PDF statements** from RBC: chequing, savings, Visa and Mastercard. Each one is checked against the totals it prints
  itself. One that doesn't add up is left out, and you're told which. You're also told when a statement in between is missing.
- **CSV files** that RBC gives you under Download, and most other banks' CSVs.

Files are read in your browser and never sent anywhere. Account and card numbers are thrown away, and the lines are saved
like everything else. Loading something twice, or a CSV and a statement of the same time, never counts a line twice.
The words that sort each line are at the top of `js/bank.js`. **Never commit a bank file to this repo.** `.gitignore`
leaves out PDFs and CSVs to be safe.

## How the screens are connected

Every screen reads the same books, put together in `js/books.js`:

- A payment that you logged and that's in your bank file too counts once: about the same amount, within four days.
- A bank line that goes to a debt changes that debt, if it's from after the day its balance was set.
- A bill that names someone you owe in its name or note isn't counted as paying them back.
- When new bank files come in, whatever was due and is in them gets marked paid.
- Something to catch up on with an amount and a day is a bill too. Ticking it logs the payment, on its debt if it has one.
- Moving money between your own accounts, and paying a card whose statements are loaded, isn't spending.

## The login

1. Make a free project on supabase.com and run `database/setup.sql` in its SQL editor.
2. Under Authentication, add yourself as a user with an email and password, and turn off new sign-ups.
3. Put the project's URL and publishable key in `js/config.js`. Never put a secret key there.

## How the data is stored

One table, `public.items`, with a row per thing: `owner`, `list`, `id` and `data` (JSON). To change something from
outside the site, change `data` in that row. The site picks it up when it's opened or within a minute.

| list | data |
| --- | --- |
| `debts` | `name`, `owed`, `start` (the balance progress is measured from), `group` (`mine` or `parents`), `order`, `note`, `target` (true for the one you're going after), `asOf` (the day that balance was set; bank lines after it change what's shown, the saved `owed` stays), `follows` (the card account whose statements set the balance) |
| `dates` | what's coming up: `name`, `date` (next time), `note`, `about` (roughly), and for money `amount`, `income` (true for money in), `debt` (a debt's id), `repeat` (`weeks`, `twice`, `month` or empty), `day` (day of the month), `left` (still due after a part payment), `auto` (logs itself) |
| `money` | the log: `date`, `kind` (`in`, `out` or `debt`), `amount`, `note`, `debt` and `name` for a debt payment. A debt payment also has to lower that debt's `owed`. `borrowed` is true for money in that raised it |
| `spending` | a row per month, id like `2026-12`: `items`, a list of `[day, amount, text, how, account, category, from]`. `category` is only there when you picked one for that line, and `from` is `p` for a line out of a PDF. The row `rules` holds what you picked for a whole place, by its name in capitals: a category, `debt:` and a debt's id, or `=` and another name for the same person. The row `statements` says which PDF statements are in (`loaded`), which account they belong to (`accounts`) and what you call it (`names`) |
| `activities` | daily tasks: `name`, `order`, `plan` (a list of `from` and `days`, 0 is Sunday). Add to `plan` to change the days, so old scores stay. A `from` that's still ahead means the task starts then. Things to catch up on are here too: `once` is true, with `name`, `order`, `from` (the day it was added), `won` (the day it was done, or null), and if they have them `day`, `amount` and `debt` |
| `days` | one row per day, id is the date: `date`, `done` (task id to true or false) |

## Putting it online

In the repo on GitHub: Settings, Pages, Deploy from a branch, `main`, `/ (root)`, Save.
On GitHub's free plan the repo has to be public for this to work.

## After changing a CSS, JS or image file

Browsers keep old copies for a while. Raise the `?v=17` number wherever it appears in `index.html`,
`css/style.css`, `js/store.js` and `js/statement.js`, so everyone gets the new version at once.

## Adding a screen

Add a `<section id="view-name">` and a link with `id="go-name"` in `index.html`, then its name in `VIEWS`
and its drawing function in `draw()`, both in `js/app.js`.

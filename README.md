# Dash

One page with four screens, written in plain HTML, CSS and JavaScript. There is nothing to install or build.

- **Today** (bolt): each daily task is a line that feeds the core. A day done is lit, a run of days gets thicker, a missed day leaves a gap. Under it: a square for every day of the year, what the next two pays have to cover, and the debt you're going after.
- **Money** (dollar sign): a calendar with every amount in it, what each pay covers, six months as a graph, and the log. Solid is logged, outlined is still to come.
- **Spending** (a line that splits): where your money goes. Add the CSV file your bank lets you download and the month becomes a beam that splits into everything it was spent on. It also shows the month before, your top places, and charges that keep coming back. Tap a line to say what it was for.
- **Debts** (crosshair): smallest first, each with a bar that shrinks as you pay. Tap a crosshair to pick your target.
- **+** adds anything from anywhere. The sliders open settings.
- **Attack mode**: tap the core, pick a task and 25, 50 or 90 minutes. When the time is up the task is marked done.

Keys on a PC: `T` `M` `S` `D` for the screens, `1` `2` `3` to mark a task, `A` for attack mode, `N` to add, arrows for days and months.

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
js/attack.js      attack mode
js/pay.js         draws the money screen, and what each pay covers
js/debts.js       the debts screen
js/bank.js        reads the bank's file and sorts each line
js/spending.js    the spending screen
js/upcoming.js    upcoming payments, paydays and dates
js/money.js       logging money
manifest.webmanifest  the name and icon when it's added to a phone's home screen
img/              the focus lines behind the first screen, and icons
lib/              the Supabase library, version 2.120.0, used for signing in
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

The Spending screen reads the CSV that RBC gives you under Download, for accounts and cards, and most other banks' CSVs too.
It's read in your browser. Account and card numbers are thrown away, and the rest is saved like everything else.
Loading the same file twice, or two that overlap, never counts a line twice. The words that sort each line are at the
top of `js/bank.js`. **Never commit a bank file to this repo.** `.gitignore` leaves out every `.csv` to be safe.

## The login

1. Make a free project on supabase.com and run `database/setup.sql` in its SQL editor.
2. Under Authentication, add yourself as a user with an email and password, and turn off new sign-ups.
3. Put the project's URL and publishable key in `js/config.js`. Never put a secret key there.

## How the data is stored

One table, `public.items`, with a row per thing: `owner`, `list`, `id` and `data` (JSON). To change something from
outside the site, change `data` in that row. The site picks it up when it's opened or within a minute.

| list | data |
| --- | --- |
| `debts` | `name`, `owed`, `start` (the balance progress is measured from), `group` (`mine` or `parents`), `order`, `note`, `target` (true for the one you're going after) |
| `dates` | what's coming up: `name`, `date` (next time), `note`, `about` (roughly), and for money `amount`, `income` (true for money in), `debt` (a debt's id), `repeat` (`weeks`, `twice`, `month` or empty), `day` (day of the month), `left` (still due after a part payment), `auto` (logs itself) |
| `money` | the log: `date`, `kind` (`in`, `out` or `debt`), `amount`, `note`, `debt` and `name` for a debt payment. A debt payment also has to lower that debt's `owed` |
| `spending` | a row per month, id like `2026-12`: `items`, a list of `[day, amount, text, how, account, category]`. `category` is only there when you picked one for that line. The row `rules` holds what you picked for a whole place: place name in capitals to category |
| `activities` | daily tasks: `name`, `order`, `plan` (a list of `from` and `days`, 0 is Sunday). Add to `plan` to change the days, so old scores stay |
| `days` | one row per day, id is the date: `date`, `done` (task id to true or false) |

## Putting it online

In the repo on GitHub: Settings, Pages, Deploy from a branch, `main`, `/ (root)`, Save.
On GitHub's free plan the repo has to be public for this to work.

## After changing a CSS, JS or image file

Browsers keep old copies for a while. Raise the `?v=13` number wherever it appears in `index.html`,
`css/style.css` and `js/store.js`, so everyone gets the new version at once.

## Adding a screen

Add a `<section id="view-name">` and a link with `id="go-name"` in `index.html`, then its name in `VIEWS`
and its drawing function in `draw()`, both in `js/app.js`.

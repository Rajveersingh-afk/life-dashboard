# Life dashboard

Two pages, written in plain HTML, CSS and JavaScript. There is nothing to install or build.

- **Debts** (`index.html`): the total, split into my debt and parents' debt, plus dates coming up.
- **Tracker** (`tracker.html`): daily tasks marked 1 or 0, a graph of your days, a graph of money in, money out and debt payments, a money log and a month view.

## What's in each folder

```
index.html        debts page
tracker.html      daily tasks and graphs
css/style.css     the look of both pages, colours at the top
js/config.js      which database the GitHub version uses (public values only)
js/store.js       saving, loading and signing in
js/ui.js          pieces both pages share: forms, the Undo message, moving data
js/debts.js       debts page
js/money.js       logging money, used by both pages
js/graphs.js      the two graphs
js/tracker.js     tracker page: tasks, streaks, month, money log
img/              panel border, grid floor and icons
lib/              the Supabase library, version 2.120.0, used for signing in
database/setup.sql  the table, and the rule that only you can read your rows
```

## Where the data is

No balances, names or tasks are in this repo. They stay where you typed them:

- Opened in Claude, they are saved to your Claude account and show on every device.
- Opened from GitHub Pages, they are saved to your own Supabase database after you sign in, and show on
  every device. Until `js/config.js` is filled in, they are saved in that one browser instead.

To copy your data from one place to another, use **Move my data** at the bottom of either page.
Never commit that copied text: it holds your balances.

## The login

1. Make a free project on supabase.com and run `database/setup.sql` in its SQL editor.
2. Under Authentication, add yourself as a user with an email and password, and turn off new sign-ups.
3. Put the project's URL and publishable key in `js/config.js`. Never put a secret key there.

## Putting it online

In the repo on GitHub: Settings, Pages, Deploy from a branch, `main`, `/ (root)`, Save.
On GitHub's free plan the repo has to be public for this to work.

## After changing a CSS, JS or image file

Browsers keep old copies for a while. Raise the `?v=5` number wherever it appears in both HTML files
and in `css/style.css`, so everyone gets the new version at once.

## Adding a page

Copy `tracker.html`, give it its own file in `js/`, and add a link to the `<nav>` of every page.

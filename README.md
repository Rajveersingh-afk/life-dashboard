# Life dashboard

Two pages, written in plain HTML, CSS and JavaScript. There is nothing to install or build.

- **Debts** (`index.html`): the total, split into my debt and parents' debt, plus dates coming up.
- **Tracker** (`tracker.html`): daily goals with points, a streak and a month view.

## What's in each folder

```
index.html        debts page
tracker.html      daily goals page
css/style.css     the look of both pages, colours at the top
js/store.js       saving and loading
js/ui.js          pieces both pages share: forms, the Undo message, moving data
js/debts.js       debts page
js/tracker.js     tracker page: goals, points, streaks, month
img/              panel border, grid floor and icons
```

## Where the data is

No balances, names or goals are in this repo. They stay where you typed them:

- Opened in Claude, they are saved to your Claude account and show on every device.
- Opened from GitHub Pages, they are saved in that one browser.

To copy your data from one place to another, use **Move my data** at the bottom of either page.
Never commit that copied text: it holds your balances.

## Putting it online

In the repo on GitHub: Settings, Pages, Deploy from a branch, `main`, `/ (root)`, Save.
On GitHub's free plan the repo has to be public for this to work.

## After changing a CSS, JS or image file

Browsers keep old copies for a while. Raise the `?v=3` number wherever it appears in both HTML files
and in `css/style.css`, so everyone gets the new version at once.

## Adding a page

Copy `tracker.html`, give it its own file in `js/`, and add a link to the `<nav>` of every page.

# Budget Tracker

**Budget Tracker helps you plan your money in envelopes and see what is left in each one.**

### [Open the live website](https://scarlet-rave.github.io/Budget-Tracker/)

No installation or account is required, and your budget stays in your browser.

Put your money into envelopes such as food, transport and savings, then spend from them during the month. When one envelope runs short, you can move money from another. The website opens with sample data, so you can try it immediately.

> Improved version, built in 2026. The original was an Undergraduate group project completed in March 2024.

## Screenshots

The screenshots use sample data.

![The envelopes page, showing what is left in each envelope](docs/screenshots/envelopes.png)

![The month review, showing spending by day, envelope and month](docs/screenshots/month-review.png)

## Main features

- Shows the money left in each envelope, with a warning when one is overspent
- Moves money between envelopes by dragging or with a form
- Plans a whole month at once, or repeats the plan from last month
- Allows users to search, filter, edit and delete entries, and to undo the last change
- Compares spending by day, by envelope and by month
- Exports the history as a CSV file

## How to use it

1. Open the website and try the sample budget.
2. Go to **My budget** and enter your name and starting amount (at least RM100).
3. Click **Fill the envelopes** and decide how much goes into each one.
4. Record your spending and any money you receive.

## What is new in this version

The first version was a Java program that ran in a text window. It offered registration, login, a balance, withdrawals and a dated history.

- **Added:** Income, envelopes, monthly plans, charts, search and CSV export.
- **Corrected:** Negative amounts are no longer accepted.
- **Removed:** Passwords, which the original saved as plain text. They are not needed, because the budget never leaves your browser.

## Important notes

- Your budget is saved in **one browser on one device**. Clearing the browser data removes it.
- The application does not connect to a bank or move real money.
- Dragging works with a mouse or pen. On a touch screen, please use **Move**.
- All names and amounts in the sample budget are invented.

## Project structure

| Section | File Location |
| --- | --- |
| Page layout and text | `index.html` |
| Colours and layout | `css/app.css` |
| Buttons, forms and pages | `js/app.js` |
| Budget rules and calculations | `js/budget.js` |
| Charts | `js/charts.js` |
| Sample data | `js/sample.js` |
| Saving in the browser | `js/store.js` |
| Tests | `tests/` |

## Run the project locally

**Requirements:** Node.js 22 or newer.

```bash
git clone https://github.com/Scarlet-Rave/Budget-Tracker.git
cd Budget-Tracker
npm start
```

Then open http://localhost:4720 in your browser. Run `npm test` to test the calculations.

To test the pages as well, run `npm install` and then `npm run test:browser`. This requires Google Chrome.

Any change on the `main` branch updates the live website automatically.

**Built with:** HTML, CSS and JavaScript. Playwright is used for testing.

**Credits and usage:** The [Albert Sans](fonts/AlbertSans-OFL.txt) font is used under the SIL Open Font License. This project does not have an open-source license yet.

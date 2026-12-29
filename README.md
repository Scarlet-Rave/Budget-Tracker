# Budget Tracker

An envelope budget that runs in your browser. Put your money into envelopes, spend from them, and move money across when one runs short.

> Improved version, built in 2026. The original was a university group project.

**[Open the live demo](https://scarlet-rave.github.io/Budget-Tracker/)**. It starts with sample data, so you can try it straight away.

![The envelopes page with sample data](docs/envelopes.png)

## Features

- **Envelopes:** each one shows what is left. Drag money from one to another, or use the form. Dragging onto an overspent envelope moves enough to cover it.
- **Monthly plans:** fill every envelope at once, or repeat last month.
- **History:** search, filter, edit, delete with undo, and save as a CSV file.
- **Months:** spending day by day, by envelope, and month by month.
- **Your own budget:** start with a name and at least RM100, as in the original. The sample stays separate.

## What changed from the original

The original was a Java console program with registration, login, a balance, withdrawals and a dated history. It only recorded withdrawals, accepted negative amounts, and saved passwords as plain text.

This version adds income, envelopes and plans, and checks every amount. It has no passwords, because the budget never leaves the browser.

## Run it

You need [Node.js](https://nodejs.org) 22 or newer.

```
npm start
```

Then open http://localhost:4720. There is nothing to install or build.

## Tests

```
npm test
npm install
npm run test:browser
```

The first command checks the calculations. The browser tests need Google Chrome, or Microsoft Edge with `CHANNEL=msedge`.

## Tools used

HTML, CSS and JavaScript, with no framework. Playwright is used only for testing.

## Data and licences

- All names, entries and amounts in the sample are invented.
- Fonts: [Gabarito](fonts/Gabarito-OFL.txt) and [Albert Sans](fonts/AlbertSans-OFL.txt), both under the SIL Open Font License.

## Known limits

- A budget is saved in one browser on one device. Clearing the browser's data removes it.
- It doesn't connect to a bank or move real money.
- Dragging works with a mouse or pen. On a touch screen, use **Move**.

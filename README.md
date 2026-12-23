# Deal Desk

A single-player real estate deal simulation set in Salt Lake City. Every property, person and company in it is fictional. It is a game, not an investment tool.

## Run it

You need [Node.js](https://nodejs.org) 22.12 or newer.

```
npm install
npm run dev
```

Then open the address it prints (usually http://localhost:5173).

### On Windows, without git

1. Install Node.js: go to https://nodejs.org, download the LTS installer, run it and accept the defaults.
2. Sign in to GitHub in your browser, open https://github.com/kalmyers1/deal-desk/tree/phase-2-one-deal, press the green **Code** button, then **Download ZIP**.
3. In File Explorer, right-click the ZIP, choose **Extract All**, and open the extracted `deal-desk-phase-2-one-deal` folder (the one that contains `package.json`).
4. Click the address bar of that folder, type `cmd` and press Enter. A black window opens in that folder.
5. Type `npm install` and press Enter. Wait until it finishes (a few minutes the first time).
6. Type `npm run dev` and press Enter. Leave the window open while you play.
7. Open http://localhost:5173 in Chrome or Edge.

To stop, close the black window. To play again later, repeat steps 4, 6 and 7. Your game is saved in the browser.

Play: start a new game, open the deal from the Neighborhood (click the marked building, or use the list under it), and work through the Deal Desk tabs. Time moves only when you press Next day, Next event or Next month. The game expects you to build your own model in Excel: export the workbook under Underwriting, fill in its Submission sheet, and import it.

## Check it

```
npm run check     # types, layer rules, 256 tests
npm run e2e       # plays the whole deal in Chrome (needs Chrome and LibreOffice)
```

`docs/SPOILERS_PHASE2.md` gives away the first deal. Play before you read it.

See `PROGRESS.md` for what is built, `DECISIONS.md` for why, and `docs/SPEC.md` for the full specification.

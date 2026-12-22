# Deal Desk

A single-player real estate deal simulation set in Salt Lake City. Every property, person and company in it is fictional. It is a game, not an investment tool.

## Run it

You need [Node.js](https://nodejs.org) 22.12 or newer.

```
npm install
npm run dev
```

Then open the address it prints (usually http://localhost:5173).

Play: start a new game, open the deal from the Map, and work through the Deal Desk tabs. Time moves only when you press Next day, Next event or Next month. The game expects you to build your own model in Excel: export the workbook under Underwriting, fill in its Submission sheet, and import it.

## Check it

```
npm run check     # types, layer rules, 245 tests
npm run e2e       # plays the whole deal in Chrome (needs Chrome and LibreOffice)
```

`docs/SPOILERS_PHASE2.md` gives away the first deal. Play before you read it.

See `PROGRESS.md` for what is built, `DECISIONS.md` for why, and `docs/SPEC.md` for the full specification.

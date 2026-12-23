# Phase 2: single-deal Stage 1 balance test

Written by `tests/balance.test.ts` on every test run. Do not edit by hand.

**Question (D-014):** does a player who puts most of his $750,000 into one typical deal, and loses $25,000 a year on dead deals, last about 3 years without a sale or refinance?

**How it was run.** The scripted player buys the Phase 2 building at $1,100,000 with a $560,000 bank loan, orders every report, wins the supported credit, and then never sells. 200 seeds, each a different market. The run stops at month 60, when the loan falls due. The sourced loan and market figures are approved (D-024); the operating costs per unit and closing costs are assumed figures, not yet approved.

| | |
|---|---|
| Cash invested by closing day, including reports, appraisal and two months of overhead | $568,750 |
| Cash left on closing day | $181,250 |
| Net cash burned in year 1 of ownership, with dead-deal costs (lowest, median, highest seed) | $54,783, $54,783, $54,783 |
| Months of cash remaining on closing day at the year 1 burn rate, with dead-deal costs (lowest, median, highest) | 39.7, 39.7, 39.7 |
| The same, without dead-deal costs | 73.0, 73.0, 73.0 |

## Months of ownership until cash runs out

| Case | Shortest | 10th percentile | Median | 90th percentile | Longest | Out before end of year 2 | Out before end of year 3 | Never out in 60 months |
|---|---|---|---|---|---|---|---|---|
| With $25,000 a year of dead-deal costs | 40 | 41 | 43 | 45 | 47 | 0.0% | 0.0% | 0.0% |
| Without dead-deal costs | more than 60 | more than 60 | more than 60 | more than 60 | more than 60 | 0.0% | 0.0% | 100.0% |

Cash at month 60 with dead-deal costs: lowest -$87,138, median -$66,162, highest -$39,975.

## What moves the answer

The seeds change only the market from year 2. The building is the same in every seed, so the spread above is NOT a range of outcomes and the share out of cash before year 2 says nothing about risk. These inputs matter far more. Each row changes one thing from the base case (median across the same 200 seeds).

| Case | Months of ownership until cash runs out (median) | Year 1 burn |
|---|---|---|
| Base case: $25,000 a year of dead-deal costs | 43 | $54,783 |
| Dead-deal costs $15,000 a year | 55 | $44,783 |
| Dead-deal costs $35,000 a year | 35 | $64,783 |
| No dead-deal costs (how the game plays today) | more than 60 | $29,783 |
| $600,000 invested, as D-014 words it ($31,250 more) | 35 | $54,783 |
| 2 more empty unit-months a year | 41 | $57,483 |
| 4 more empty unit-months a year | 38 | $60,183 |
| One $30,000 repair | 35 | $54,783 |
| $600,000 invested, 2 empty unit-months a year and one $30,000 repair | 26 | $57,483 |

An empty unit-month is one unit earning nothing for one month, on top of the market vacancy already in the numbers. The repair is paid in month 18.

## What to make of it

- The target is about 3 years (36 months). Read the median in the first row against that.
- This is ONE handcrafted deal, not a typical deal drawn from a generator, and the invested amount is what this deal needs, not exactly $600,000. The full test runs in Phase 3.
- Dead-deal costs are not yet a game mechanic. They are subtracted here as $25,000 a year, evenly.
- Without dead-deal costs, which is how the game plays today, the player does not meet cash pressure in Phase 2 unless he overpays. - WEAKNESS: the range across seeds is too narrow to trust. Year 1 is identical in every seed, because the stand-in market only moves from year 2, and a 7-unit building has no lumpy vacancy or surprise repairs here beyond the ones written into the deal. A real small building is far less smooth. Treat the shortest figure as optimistic until the Phase 3 market model and property generator exist.

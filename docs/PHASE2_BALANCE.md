# Phase 2: single-deal Stage 1 balance test

Written by `tests/balance.test.ts` on every test run. Do not edit by hand.

**Question (D-014):** does a player who puts most of his $750,000 into one typical deal, and loses $25,000 a year on dead deals, last about 3 years without a sale or refinance?

**How it was run.** The scripted player buys the Phase 2 building at $1,100,000 with a $560,000 bank loan, orders every report, wins the supported credit, and then never sells. 200 seeds, each a different market. The run stops at month 60, when the loan falls due. Every market and loan figure used is still marked not yet approved.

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
| With $25,000 a year of dead-deal costs | 40 | 41 | 42 | 44 | 46 | 0.0% | 0.0% | 0.0% |
| Without dead-deal costs | more than 60 | more than 60 | more than 60 | more than 60 | more than 60 | 0.0% | 0.0% | 100.0% |

Cash at month 60 with dead-deal costs: lowest -$93,748, median -$73,184, highest -$47,436.

## What to make of it

- The target is about 3 years (36 months). Read the median in the first row against that.
- This is ONE handcrafted deal, not a typical deal drawn from a generator, and the invested amount is what this deal needs, not exactly $600,000. The full test runs in Phase 3.
- Dead-deal costs are not yet a game mechanic. They are subtracted here as $25,000 a year, evenly.
- WEAKNESS: the range across seeds is too narrow to trust. Year 1 is identical in every seed, because the stand-in market only moves from year 2, and a 7-unit building has no lumpy vacancy or surprise repairs here beyond the ones written into the deal. A real small building is far less smooth. Treat the shortest figure as optimistic until the Phase 3 market model and property generator exist.

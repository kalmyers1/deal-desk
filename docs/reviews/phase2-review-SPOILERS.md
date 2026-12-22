# Phase 2 review (CONTAINS SPOILERS)

**Kal: do not read this before you have played the deal.** It discusses the deal's hidden facts. A spoiler-free summary is in the advisor thread.

Written by the advisor thread on December 22, 2026, against branch `phase-2-one-deal` (commit 0bc7de6). Nothing in the code was changed. I ran the scripted player through six play-throughs with a scratch test (deleted afterwards) and checked the numbers below by hand.

## What checks out

- **The bridge adds up.** In every play-through the three steps sum exactly to actual minus underwritten unlevered IRR (for example -0.836 + 1.168 - 2.219 = -1.887 points).
- **The market step is clean.** The ledger's monthly cash flows match the real property on the seeded market to the cent, so nothing but the market sits in that step. Year 1 actual equals the neutral case to 2 cents.
- **Year 1 cash flow, by hand.** Gross potential rent 113,400; loss to lease 3,180; vacancy 6,804; credit loss 1,134; other income 1,260; lost rent 3,750; operating expenses 25,690 plus 4,000 of one-time cost; tax 5,229; management 7,983. NOI 56,890. Less reserves 2,100 and debt service 48,573 leaves 6,217. Overhead 36,000 gives a burn of 29,783, or 54,783 with dead deals. This matches `PHASE2_BALANCE.md` to the dollar.
- **Earlier Phase 2 points were handled:** tax trap narrowed to an 80% assessment and true whether or not a sale resets value; non-paying unit is a one-time cost and is added back when buyers value the building; the T-12 has a management fee line; the quote says "the lesser of" and the bank builds its own NOI from the seller's statements; counters do not state the minimum; a price reduction needs a finding in a report the player holds; an offer that cannot close and running out of cash both have real consequences; Excel import reads by key.
- **Phase 1 points:** correctly logged as deferred for Kal (D-022). Making the bank loan 30/360 is a fair way to avoid the day-count mismatch for now.

## Finance problems, most important first

### 1. The post-mortem cannot tell an optimistic forecast from a property problem

D-008 promised to separate the player's market view (judgment) from the market's actual path (luck). The built bridge has one step, "Property and execution", that compares the player's whole set of assumptions with the real property in the neutral market. The player's rent growth, vacancy, expense growth and exit cap rate are all inside it.

Evidence from the scripted player:

- A player who assumes 4% rent growth and a 5.5% exit cap (research says 1% and 5.8%) sees "Property and execution: -5.53 points". The verdict reads "You found what there was to find. The result came in below your forecast. The market did roughly what was expected." The lesson shown is the negative-leverage one. Nothing names the real error, which is a forecast far above the evidence he held.
- The careful player, who used a 6.0% exit cap against a neutral 5.8%, sees "Property and execution: +0.77 points". That is conservatism on the exit cap, not the property doing well.

Fix: split the step in two, in this order. (a) The player's property with the neutral market in place of his own rent growth, vacancy, expense growth and exit cap: "your market view against the evidence", which is judgment. (b) The real property in the neutral market: missed clues and execution. Add a verdict and a lesson for the case where (a) is large.

### 2. The neutral forecast makes every price a losing price

The neutral path holds this year's figures flat for eight years: rent growth 1%, expense growth 4%, cap rate 5.8%. NOI then falls slightly every year, and the "fair value" earns about 3.4% unlevered over five years after costs. That is below the 4.92% five-year Treasury in the same data set and far below the 7.25% loan rate.

A market cannot price at a 5.8% cap while expecting NOI to shrink forever. Buyers accept that cap rate because they expect growth to recover. Extrapolating one weak year for eight years is not "what a careful person would have expected", and it has two effects:

- The honest answer to the first deal is always "pass", at any price the seller will take. The spoiler file already raises this as a design question. My view: a first deal whose only right answer is to walk away teaches discipline but gives Kal nothing to judge the game by, and Phase 2 exists to answer "is it interesting".
- It biases the judgment score. A player who assumes rent growth returning to a long-run rate is marked as optimistic.

Fix (needs Kal, because it is a market figure): add a sourced long-run rent growth and expense growth, and have the neutral path move from the current figure to the long-run figure over two or three years. Then recompute fair value, asking and the seller's minimum, which are all derived.

### 3. The appraisal fee is in the unlevered return

`ledgerDealFlows` puts the "Loan application" category (the $3,000 appraisal) into the unlevered time-0 outflow. It is a financing cost. Unlevered invested cash is 1,117,150 where it should be 1,114,150. The effect is about 0.05 points a year, but it is a wrong classification in the measure everything else is bridged on. Move it to the levered flow with the loan fee.

### 4. Smaller points

- "Priced" for the tax trap is `forecast >= 0.9 x actual`. A forecast three times too high also counts as priced. Use a band on both sides.
- The reserve is "treated as spent each month" and the water heaters are charged on top. A reserve exists to pay for items like that. Either draw the heaters from the accumulated reserve or say on screen that the $300 a unit covers routine replacements only.
- Loss to lease is a fixed 2.8% of market rent for ever in the truth. Acceptable for one deal; already on the Phase 3 list.
- Selling costs of 3% are assumed. For a $1.1M building a broker's fee alone is often more. Kal should see the range when he approves figures.
- The seller grants 100% of every supported finding. Real sellers split. Fine for now, worth a tuning value in Phase 3.

## The balance test

**The arithmetic is right. The evidence is weak, and the builder's own warning is correct.**

- I rebuilt year 1 by hand (above) and the path to month 42: 178,250 of cash after the gap month, burn of about 54,800, 51,000 and 48,000 in years 1 to 3, leaving about 24,000 at month 36, which lasts about six more months.
- The 40 to 46 month spread is not a range of outcomes. The only thing that varies by seed is the market from year 2. The building itself is the same in every seed, so the "0% out before year 2" figure says nothing about risk and should not be quoted against D-014.
- Two assumed inputs drive the answer far more than the seeds do:
  - Dead-deal costs of $25,000 a year are 46% of the burn and are not yet a game mechanic. At $15,000 the cash lasts roughly 52 months; at $35,000, roughly 34.
  - Cash invested is $568,750, not the $600,000 in D-014. At $600,000 the cash lasts roughly 34 to 35 months.
- On a 7-unit building one empty unit for one month costs about $1,150, and a $30,000 repair removes about seven months.
- Without dead-deal costs, which is how the game actually plays today, cash never runs out in 60 months. So Kal will not meet cash pressure in Phase 2 unless he overpays.

Fix: until Phase 3, replace the seed table with a sensitivity table (dead-deal cost, cash invested, empty unit-months a year, one large repair). Report the seed spread only once the property has its own randomness.

## Not checked

- I did not play the game in a browser or open the Excel workbook.
- I did not review the screens, the committee questions or the model checker's list of mistakes beyond reading their structure.
- Every market and loan figure is still unapproved and I did not verify any source.

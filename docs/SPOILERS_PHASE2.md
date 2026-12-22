# SPOILERS: the hidden facts of the Phase 2 deal

**Kal: do not read this before you have played the deal at least once.** It gives away what the game is asking you to find. It exists so that a reviewer can check the deal's design.

The same facts live in `data/deals/first-deal.json`, `src/sim/firstDeal.ts` and `src/sim/firstDealDocuments.ts`, and they appear in the tests and in the browser play-through. Reading those files spoils the deal too.

&nbsp;

&nbsp;

&nbsp;

&nbsp;

&nbsp;

&nbsp;

&nbsp;

&nbsp;

## The deal

Marlowe Court Apartments: 7 units (five 1BR, two 2BR), built 1964, Ballpark. Fictional.

| Fact | Value | Where it comes from |
|---|---|---|
| Asking price | $1,290,000 | Set about 17% above fair value |
| Fair value (true year 1 NOI on reassessed tax, at the 5.8% research cap rate) | about $1,102,500 | Derived in `loadFirstDeal()` |
| Seller's minimum | $1,085,000 | A ratio of fair value in the deal file |
| True trailing-year NOI | $65,820 | `trailingYear()` |
| Assessed value on the tax notice | $880,000 | About 80% of fair value |
| Current tax bill | $4,488 | 0.51% effective rate on the assessed value |

The seller accepts at or above an acceptance price that starts at the minimum and moves with terms (a larger deposit, a shorter due diligence, no financing condition and as-is each help; a credit hurts). Counters come down each round and stay above the minimum. Three rounds.

## Trap 1: property tax based on a value below the price

- Clue: the tax notice shows an assessed value of $880,000 against a $1,290,000 asking price.
- Clue: the broker's pro forma shows taxes "per the current bill".
- Confirmed by: the call to the county assessor, who explains that values are reset every year toward market value. No number is promised.
- Effect: tax rises from $4,488 to about $5,200 to $5,600 in the first year of ownership, then follows value.
- "Priced" in the post-mortem means the player's year 2 tax forecast is within tolerance of the actual.

## Trap 2: an "occupied" unit that is not paying

- Clue: the rent roll lists unit 4 as occupied, but its lease ended October 31, 2026.
- Clue: the trailing 12 months shows collected rent falling by one unit's rent for the last months of the year.
- Confirmed by: the lease audit and tenant estoppels ($900, 7 days).
- Effect: a one-time cost of about $7,750 (eviction, repairs, three months without rent). The seller will give a credit for it if the audit is cited.

## A second supported finding

The condition report finds the water heaters at the end of their life: $4,200, spent in month 20 of ownership. The seller will credit it if the report is cited. Total supported credit: $11,950.

## False alarm: the roof

The tour notes say the roof looks weathered. The condition report says the membrane was replaced in 2019 and needs nothing. A player who budgets a new roof without the report is told so.

## The main lesson: negative leverage

The bank lends at 7.25% on a 25-year schedule, which costs about 8.67% of the loan each year. The property yields under 6% on any price the seller will take. Every dollar borrowed lowers the cash return. The bank's quote, the results screen, the committee and the post-mortem all show it. The bank also sizes the loan on its own reading of the seller's statements, with its own vacancy floor and reserves, so its DSCR test limits the loan before its 70% loan-to-value does.

## What a good outcome looks like

At $1,100,000 with a $560,000 loan and a 5-year plan, a correct model forecasts about 3.4% unlevered and about -0.6% levered. The honest conclusions are to bid lower, borrow less, or pass. The game does not stop the player from buying.

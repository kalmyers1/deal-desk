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

On the approved research figures (rent growth 1.0%, 2.0%, then 2.5%; exit cap 5.8%; 5-year plan, annual timing):

| Price | Loan | Unlevered IRR | Levered IRR |
|---|---|---|---|
| $1,290,000 (asking) | $560,000 | 2.1% | -2.0% |
| $1,100,000 | $560,000 | 5.6% | 4.0% |
| $1,100,000 | none | 5.6% | n/a |
| $1,085,000 (the seller's limit) | $400,000 | 5.9% | 5.1% |

So near the seller's limit the building earns a little more than the 4.92% Treasury without debt, and every dollar borrowed at 7.25% still lowers the return. The honest conclusions are to bid well below asking and borrow little or nothing, or to pass. Before the approved rent path (D-024) the same deal showed about 3.4% unlevered, and "pass" was the only right answer. The game does not stop the player from buying.

## Design advice from the advisor thread (moved here from DECISIONS.md D-021)

- Negative leverage is the deal's main lesson, so the bank quote, the results screen, the committee and the post-mortem all show it.
- The tax trap is narrow: the assessed value sits well below the price, and a call to the assessor explains the method without promising a number.
- The non-paying unit is a one-time cost, not a permanent loss of income. The trailing 12 months shows a management fee line.
- The bank's quote says "the lesser of", and the bank sizes on its own reading of the seller's statements.
- Unverified note from the advisor's Phase 1 review: a Utah sale may not mechanically reset the assessment, since assessors revalue yearly at market value. The tax clue is written to be true either way.

## A design question for Kal, after he has played

At the asking price and the quoted loan, borrowing lowers the return, and at any price the seller will take the levered return is poor. That is intended. It means the first deal's honest answer may be "pass" or "buy with little or no debt". Is that the first lesson you want, or should the first deal be one where a careful player can make leverage work?

The advisor's Phase 2 review (`docs/reviews/phase2-review-SPOILERS.md`, section 2) argues the cause is the "expected" market: 1% rent growth and 4% expense growth held flat for eight years, so NOI shrinks every year and fair value earns about 3.4% unlevered, below the 5-year Treasury in the same data. Its view, which I share: a first deal whose only right answer is to walk away teaches discipline but gives you little to judge the game by. The fix needs a long-run growth figure you approve (D-023).


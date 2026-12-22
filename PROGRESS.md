# Progress

## Where things stand

**Phase 0 (Foundation): built, waiting for Kal's review.** Next is Phase 1 (financial engine), which does not start until Kal approves.

## Phase 0 acceptance

| Check | Result |
|---|---|
| App starts with one command | `npm run dev` serves the start screen |
| Tests run | `npm test`: 37 tests in 5 files pass |
| Type check, lint and layer rules | `npm run check` passes |
| Plan approved | Approved by Kal on December 22, 2026 ("proceed with your recommendations") |

## What Phase 0 contains

- Project skeleton with the folder layout in SPEC section 3, plus `src/schema`.
- `CLAUDE.md`, `DECISIONS.md` (D-001 to D-015), `IDEAS.md`, this file.
- Data formats in `src/schema` and data files in `data/`: the spec's 13 benchmarks, the six MU zone heights and two MU rules, the 45% residential exemption, 10 submarkets, 7 lender types, 5 investor types, and the tuning values including Stage 1 economics (D-014).
- Truth, claim and knowledge types; the one view builder; layer rules; the canary test.
- Seeded random streams and calendar dates, with tests.
- A start screen that labels every area "Not built yet".

There is **no financial calculation** in Phase 0.

## Open items

- **Before Phase 3:** Kal approves the required-return table (D-007).
- **Data:** nothing is `verified` yet. The 13 benchmark sources have not been opened. The Savills office link is on the firm's UK site and needs confirming. The MU zoning heights match the city's information sheet but have not been checked against the current code. Whether Utah's residential exemption needs a county application for rentals is not yet researched.
- **Still to research** (SPEC section 15): apartment rents by class and submarket, current retail rent, operating expenses, construction costs, land prices, tenant improvement and commission norms, insurance, index rates and lender spreads, impact fees, property tax rates by tax area.
- **Balance test (D-014):** first runs in Phase 3, when the property generator exists.

## Phase 1 plan (not started)

Golden tests G1 to G14 are written first and fail until the engine makes them pass.

1. Money, rounding and day-count rules
2. Loans: payment, balance, interest-only, 30/360 and actual/360 (G1)
3. Loan sizing and the refinance gap (G2, G10)
4. IRR and NPV, reporting no solution or more than one (G13)
5. Property cash flows, unlevered and levered, with the timing setting (G3, G4; D-002)
6. Equity waterfall as a list of tiers (G5; D-003)
7. Lease arithmetic: net effective rent, base-year stops, percentage rent (G6, G7, G8)
8. Property tax, the worked trap and the tax-consistent price (G9, G14; D-004)
9. Construction interest and residual land value (G11, G12)
10. Multifamily income model (D-001)
11. Underwriting-input schema, the outputs in SPEC section 10, two sensitivity tables (D-013)
12. Property tests in SPEC section 17
13. Plain test page and a report listing each expected and actual value

All 14 golden values were recomputed independently on December 22, 2026 and every one reproduces.

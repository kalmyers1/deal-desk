# Phase 1 review: test cases N1 to N10 and the D-017 conventions

Written by the advisor thread on December 22, 2026, against the `phase-1-engine` branch (commit b93ba00) and `PHASE1_REPORT.md`. This is a review. Nothing in the code or the build's files was changed.

## 1. Test cases N1 to N10

All 38 expected values were recomputed without the engine: separate Python for N1 to N8 (month-by-month loops, a bisection IRR), and by hand for N9 and N10. **Every value agrees. No expected value needs to change.**

| Case | Independent result | Agrees |
|---|---|---|
| N1 | Unpaid pref after month 59 $1,025,112.35; month 60 pref $1,096,048.25; remaining $3,953,951.75; promote $790,790.35; LP $12,833,288.68; GP $2,216,711.32; hurdle IRR 8.0000%; LP 12.8595%; GP 22.1869% | Yes |
| N2 | Price $17,774,413.32; tax $107,535.20; NOI $1,066,464.80 | Yes |
| N3 | Price $17,929,577.46 | Yes |
| N4 | Payment $35,973.03; balance $5,765,044.21 | Yes |
| N5 | Interest $51,666.67 and $46,627.99; balance $9,885,622.37; year interest $605,083.00 | Yes |
| N6 | Unlevered 8.1158%; levered 10.6327% | Yes |
| N7 | EGI $174,600; fee $6,984; NOI $113,616; year 2 NOI $116,690.80 | Yes |
| N8 | $115,500 and $115,762.50; absorbed $12,500 and $12,237.50 | Yes |
| N9 | $5,000; $100,000; $33,000 | Yes |
| N10 | $150,000; $250,000; $50,000 | Yes |

### Weak spots in the cases (none is a wrong number)

1. **N1 never returns capital mid-stream.** Every $50,000 is below that month's pref, so capital stays at $10M. Add a case where a distribution exceeds accrued pref, so later pref accrues on a smaller balance.
2. **N7 has no renovation.** Downtime, premium and cost timing are the most convention-heavy part of the multifamily model and have no hand-checked case.
3. **N10 remedy B cannot catch a bug in the total**, because it is $300,000 with or without the failure. It also has the tenant paying $150,000 in the failed months against $100,000 of base rent, so the "remedy" raises rent. Real clauses say the lesser of base rent or a share of sales. Add that cap as a lease field and rerun at $3,000,000 of sales: base line $90,000 + $100,000 = $190,000, percentage rent $0, against $200,000 with no failure.
4. **N10 remedy A** keeps the breakpoint at scheduled rent. The other real form lowers the breakpoint with the rent. Make it a lease field.
5. **N8 caps all recoverable expenses.** Real caps normally cover controllable expenses only; property tax and insurance pass through uncapped. A post-sale tax reassessment is the big jump and is usually outside the cap. The lease record needs "which expenses the cap covers" now, because D-016 says the lease design is settled in Phase 1.
6. **N5 uses the unrounded payment.** A real loan pays $59,955.05, giving $9,885,622.40 after 12 payments, 3 cents different. Within tolerance, but the cent ledger in Phase 2 should use the rounded payment.
7. **N2 and N3 reuse the same $90,000**, which implies prior assessments of about $5.1M (apartments) and $11.8M (commercial) on a $20M property. Fine as arithmetic. The tutorial should show a prior tax bill.

## 2. D-017 conventions

### Would change

1. **Underwriting rejects actual/360 loans** (`underwriting.ts` throws). Game loans accrue on actual days, so every post-mortem carries a financing variance of about 365/360 of the rate (roughly 8 basis points on a 6% loan) that the player had no way to model. That undercuts D-002's like-for-like comparison. Let underwriting use the day count stated on the loan quote, with an assumed closing date.
2. **Year 1 cash-on-cash.** Renovation cost is in the numerator, but the denominator is closing equity only. A value-add deal shows a deeply negative number that says nothing about yield. Better: cash flow after debt service and reserves, before renovation capital, divided by closing equity plus the renovation budget. Show the after-capital figure as a second line.
3. **Breakeven occupancy** divides by rent at full market. With 10% loss to lease that income cannot be collected, so breakeven looks safer than it is. Divide by gross potential rent less loss to lease, plus other income.
4. **Double count during renovations.** Vacancy, concessions and bad debt are taken on all units, including units already deducted as renovation downtime. Apply them to rent net of downtime.
5. **Price against interest rate table.** The loan stays at the same share of price even where the higher rate would fail the lender's DSCR test, and property tax and closing costs do not move with price. Size the loan as the lower of that share and the DSCR limit, or mark cells that fail. At least state that tax is held.
6. **DSCR and debt yield use NOI before reserves.** Lenders size on NOI after reserves (SPEC section 17). Label which one is shown, or show both.

### Would keep

- Deductions as shares of gross potential rent. It matches how T-12 statements and lenders present them. Cascading them changes NOI by about 0.3%.
- Year 1 rent with growth entry k from year k to k + 1; property tax entered year by year.
- Equity multiple as all cash received over all cash paid in.
- The 30/360 level payment on actual/360 loans. This is how those loans really work.
- Labelled IRRs. Yield on cost, with the label "trended", since it divides a future year's NOI by today's cost.
- Annual recoveries without reconciliations, for now. Phase 4 will need a reconciliation document for the expense-cap trap even if the cash is not modelled.

### For later phases

- A flat loss-to-lease share means market rent growth reaches every unit at the start of the year. Fine for the player's underwriting. The simulation's truth (Phase 3) needs in-place rents that roll over.
- Office base-year stops are normally grossed up to about 95% occupancy, and NNN administrative fees normally exclude tax and insurance (Phase 4).
- **Not verified:** D-006 says a sale resets a property's tax share. To my knowledge Utah does not require sale prices to be disclosed and assessors revalue every year at market value, so a sale does not mechanically reset the assessment. This belongs with D-006's pending check against the State Tax Commission. The engine's `assessedShareOfPrice` input already allows for it.

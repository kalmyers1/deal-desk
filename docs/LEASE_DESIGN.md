# How leases fit all four asset types

The lease model is designed once, in Phase 1, so that adding industrial, retail and office in Phase 4 means adding data and screens, not rebuilding the engine (DECISIONS D-016). The code is `src/engine/leaseModel.ts`. The arithmetic it uses is in `src/engine/lease.ts`.

## One lease, four parts

Every commercial lease is the same record with four parts. Each asset type uses different settings of them.

| Part | What it holds | Multifamily | Industrial | Retail | Office |
|---|---|---|---|---|---|
| Rent | Base rent per SF per year, term, annual increases, free rent | Unit mix instead (see below) | Yes | Yes | Yes |
| Expenses | Who pays operating expenses | Landlord, with utility reimbursement | NNN | NNN with CAM, tax and insurance, often capped | Base-year stop, or NNN |
| Percentage rent | A share of the tenant's sales above a breakpoint | No | No | Yes | No |
| Co-tenancy | A remedy while a named condition has failed | No | No | Yes | No |

## How each clause is calculated

**NNN.** The tenant pays its share of recoverable expenses, plus any administrative fee. Share is normally the tenant's SF over the building's SF. A cap on yearly increases can be attached, in either of two real-world forms: against last year's bill, or against the first year's amount compounded. Test N8 shows the two give different answers on the same expenses. Test N9(c) checks the basic recovery.

**Base-year stop.** The tenant pays its share of expenses above what they were in the base year, and nothing if they fall below. This is golden test G7. Test N9(a) proves the general lease model gives the same $5,000.

**Percentage rent.** The rate applied to sales above the breakpoint. The natural breakpoint is base rent divided by the rate. This is golden test G8. Test N9(b) proves the general model gives the same $100,000.

**Co-tenancy.** The lease names a condition, such as "Anchor A open and trading". While it has failed, a remedy applies. Two remedies are built: rent reduced to a share of the scheduled amount, or a share of sales in place of base rent. Test N10 works both through by hand.

Whether the condition has failed in a given month is an input to the engine. The simulation decides it, because it depends on what happens to the anchor. The engine only applies the remedy. This keeps the engine free of randomness and of other tenants' fates.

## Conventions to know

- Rents are per SF per **year** inside the engine. Salt Lake industrial rent is quoted per SF per **month**, so it is converted on the way in. Documents still show the market's own units, and the conversion is the player's job (SPEC section 7).
- Recoveries and percentage rent are annual calculations. They are worked out on each analysis year's totals and spread evenly over the months the lease is in place. Stops and breakpoints are prorated for a part year. The real-world pattern of monthly estimates and a year-end reconciliation is not modelled.
- A lease may have started before the analysis does.

## Why multifamily is different

An apartment building has many short, near-identical leases, so it is modelled as a unit mix with market rent, loss to lease, vacancy, concessions and bad debt (`src/engine/multifamily.ts`). Modelling each apartment lease would add detail without adding judgment.

Both models produce the same thing: income and expense lines by month. Those feed one deal projection (`src/engine/deal.ts`), so loans, returns, waterfalls and sensitivities do not know or care which model produced the NOI.

## What Phase 4 still has to add

- A property-level model for each commercial type that rolls a list of leases, vacant space and operating expenses into monthly NOI, in the way the multifamily model does for units.
- Renewal and re-leasing assumptions: downtime, tenant improvements and commissions on new leases.
- Clauses not yet modelled: termination options, exclusives, kick-out rights tied to sales, and expense reconciliations.
- The underwriting inputs and the Excel Submission sheet for each type. Lease-by-lease office deals need a richer sheet than multifamily.

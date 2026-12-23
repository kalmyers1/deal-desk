# Deal Desk: a real estate deal simulation

Master specification for Claude Code. Read all of it before writing code. Build only the phase you are asked for.

---

## 0. How to work

You are building this for one person: a finance and real estate student who has done some underwriting and tenant rep work and wants practice doing deals. He is the only player. He is not a professional developer, so explain decisions in plain English.

1. **Build one phase at a time** (section 18). At the end of a phase, run its acceptance checks, report results honestly, and stop. Wait for approval before the next phase.
2. **Financial correctness outranks everything else.** A wrong model teaches bad habits. Never change an expected test value to make a test pass. If you think an expected value is wrong, stop and show your math.
3. **Don't fake it.** No placeholder numbers that look real, no buttons that do nothing. If something isn't built, hide it or label it "Not built yet."
4. **Every market number, tax rate, loan term and zoning rule lives in a data file**, never in code. Each carries a source, date and status (section 15).
5. **Don't add features that aren't in this spec.** Put ideas in `IDEAS.md`.
6. **Ask only when an answer would change the architecture or the finance.** Otherwise choose, then record it in `DECISIONS.md`.
7. In Phase 0, create a short `CLAUDE.md` holding these rules, the commands to run and test the project, and a pointer to this file. Keep `PROGRESS.md` current so a new session can pick up the work.

---

## 1. What the game is

The player starts as a small sponsor in Salt Lake City with limited cash. He finds properties on a map, investigates them at a deal desk, underwrites them, negotiates, raises debt and equity, closes, operates, and exits. Then he sees how his assumptions compared with what happened.

**The core idea:** realism comes from making decisions with incomplete information and living with the consequences.

### Design pillars
1. **Judgment over arithmetic.** The hard part is deciding what to believe.
2. **No labels.** The game never says a deal is good or bad before the player commits. Price, financing and business plan decide that.
3. **The player commits first.** Assumptions are locked at offer and compared with reality later.
4. **Mistakes come from missed information.** When a deal goes wrong, the player should be able to find the clue he missed or the risk he accepted. Pure bad luck exists, but is identified as luck.
5. **Passing is a real move.** Most deals should be passed on.

### What it is not
- Not an idle or tycoon game. Money doesn't accumulate just because time passes.
- Not an investment tool. Properties, people and companies are fictional. Say so on the title screen.

### Core loop
Research market -> find deal -> read documents -> underwrite -> offer -> negotiate -> due diligence -> finance -> close or walk -> operate -> refinance, sell or hold -> post-mortem

---

## 2. First release scope

| In | Later |
|---|---|
| Salt Lake City and nearby submarkets | Other cities |
| Multifamily, industrial, office, retail | Hotel, self-storage, medical office, senior housing, data center, land banking, houses |
| Existing buildings and development sites | Portfolio and entity-level deals |
| Single player, runs locally | Multiplayer, accounts, cloud |
| Rule-based characters | Optional AI-generated dialogue |

All four asset types ship in the first release, but **build them one at a time: multifamily, then industrial, then retail, then office.** Multifamily has the simplest leases. Industrial introduces NNN leases. Retail adds percentage rent and co-tenancy. Office has the heaviest leasing costs and base-year stops.

Design so a new city is a new data folder and a new asset type is a new module. Neither should require editing the engine's core.

---

## 3. Technical approach

- **TypeScript in strict mode, React, Vite.** Runs in the browser from one local command. No backend.
- **Neighborhood:** a 3D model of the city drawn with three.js, which replaced the flat MapLibre map in Phase 2.5 (D-025). Streets and buildings are generated scenery until real street data is approved. If 3D cannot start, the deal list must still work. The scene never calculates: it draws what the game's view of the player's knowledge gives it.
- **Storage:** IndexedDB, with save export and import as a file. Version the save format and write migrations.
- **Excel:** a library that reads and writes `.xlsx` in the browser.
- **Tests:** Vitest for the engine and simulation, Playwright for a few complete play-throughs.
- Check current library versions and licenses before choosing. Record choices in `DECISIONS.md`.

### Structure
```
/src
  /engine      Pure finance functions. No React, no randomness, no dates from the system clock.
  /sim         World generation, market model, monthly tick, characters. Seeded randomness only.
  /game        Player state, actions, rules, ledger.
  /excel       Export and import.
  /ui          Screens and components.
/data
  /cities/slc  Submarkets, market data, zoning, taxes, name lists.
  /finance     Loan programs, investor types.
  /tuning      Game balance values.
/tests
```

### Hard rules
- `engine` imports nothing from `sim`, `game` or `ui`.
- **One engine.** In-game underwriting, Excel checking, actual results and post-mortems all call the same functions. Never write a second version of a calculation.
- **Deterministic.** The same seed and the same player actions produce the same world. Use separate random streams for the market, property generation, tenants and characters, so one player action doesn't reshuffle unrelated events.
- **Truth and belief are separate types.** `PropertyTruth` holds what is real. `PropertyKnowledge` holds what the player has been told, by whom and when. UI code can only receive `PropertyKnowledge`. Enforce this with types and a test. It is the most important architectural rule in the project.
- **Cash ledger.** Every dollar that moves is a dated ledger entry with a category and deal. Balances are computed from the ledger. Sources must equal uses at every closing.

---

## 4. Time and turns

- The game starts in January 2027. The simulation runs in **monthly ticks**.
- During a live deal, deadlines run in **days**: offer due dates, due diligence expiry, loan commitment, closing.
- Controls: advance one day, advance to next event, advance one month. Never auto-advance past a decision or deadline.
- The player has limited **attention**: a set number of work hours per week. Underwriting, tours, calls, research and asset management use it. Hiring adds capacity and overhead. This makes choosing which deals to pursue a real decision.

---

## 5. Career ladder and objective

| Stage | Roughly | Unlocks |
|---|---|---|
| 1. Scrapper | Own cash, small deals | Local banks, friends-and-family investors |
| 2. Syndicator | Completed deals, some trust | Accredited investors, agency and CMBS debt |
| 3. Sponsor | Several exits, good reporting | Institutional joint ventures, development, debt funds |
| 4. Fund manager | Strong risk-adjusted record | Discretionary fund, larger assets, other cities later |

**Starting position (tunable):** $750,000 cash, $3,000 monthly overhead, no track record, neutral reputation. With that little cash the first deals must be small or need partners, which is intentional. The generator must always offer enough small deals in every asset type (roughly $1M to $5M) to be playable.

**Stage 1 economics (decided December 22, 2026):**
- Overhead is $3,000 a month until the player chooses to hire. Hiring raises it to $6,000 a month and adds attention capacity. Hiring is not available before Phase 5.
- The player earns no fee on a deal funded only with his own cash. Fees exist only on deals with outside investors (section 13), starting in Phase 5.
- **Negative carry in Stage 1 is intentional.** A small deal bought with the player's own cash will usually not cover overhead. The way out is a sale, a refinance or outside investors.
- Monthly burn and months of cash remaining are shown at all times.
- **Balance test:** a player who invests $600,000 in one typical deal and loses $25,000 a year on dead deals should last about 3 years without a sale or refinance. Run it across many seeds and report the range, not only the average, including how often the player runs out of cash before the end of year 2. The test needs the property generator, so it first runs in Phase 3.

**Score**, shown as separate parts and never only as one number:
- Realized returns, net to investors and to the player
- Risk taken: leverage, coverage, concentration
- Underwriting accuracy
- Investor trust and lender standing
- Quality of passes

**Losing:** the player runs out of cash with obligations due, or loses the confidence of all capital sources. Before that, offer realistic ways out: sell an asset, bring in a partner, negotiate with the lender, or hand back the keys.

---

## 6. World generation

### Salt Lake City submarkets
Define about 10, each with its own rent, vacancy, supply, demand drivers and character. Start from: Downtown/CBD, Granary and Ballpark, Sugar House, University, Airport/Northwest Quadrant, West Valley City, Murray/Midvale, Sandy/South Jordan, Draper/Lehi (Silicon Slopes), North Temple corridor. Verify that market reports support the names, boundaries and character you give them.

**Cities have their own rules.** West Valley City, Murray, Sandy, Draper and Lehi have their own zoning. Do not apply Salt Lake City zoning to them. Until their codes are researched, limit development sites to Salt Lake City proper.

Use fictional property names and addresses on plausible locations. Never represent a real building as being for sale, distressed or contaminated.

### Class and strategy are different things
- **Class A, B, C** describes physical quality, age and location.
- **Core, core-plus, value-add, opportunistic** describes the risk of the business plan.
- They are generated independently, with realistic correlation. A Class A office at 50% occupancy is opportunistic. A fully leased Class C warehouse with a strong tenant may be close to core-plus.
- The game shows class as the broker's claim, which can be inflated. The player states the strategy himself.

### Property truth
Generate the full truth for each property:
- Site, size, year built, construction type, systems and remaining useful life
- Full rent roll or lease set, tenant credit and actual tenant intentions
- 24 months of real income and expenses
- Physical, legal, environmental and title conditions
- Seller type, reason for selling, true minimum price and time pressure

### Deal mix
After generation, compute each deal's return using the truth, a neutral market forecast, appropriate financing and a sensible business plan. Then check the pool:

| Share of pool | Description |
|---|---|
| About 15% | Meets a fair risk-adjusted return at asking price |
| About 35% | Works only at a lower price, or with the right plan or financing |
| About 50% | Should be passed on at any price the seller will accept |

Make this a tunable setting and an automated test across many seeds. **Never show the category.** Avoid giveaways: a bad deal must not be recognizable from its wording, photo, position in the list or broker.

---

## 7. Information and research

Nothing is free and complete. Every fact has a **source, date, cost and reliability**.

| Source | Cost | Reliability |
|---|---|---|
| Free public reports | Time | Broad, dated, metro level |
| Broker opinion | Time, relationship | Current but optimistic |
| Data subscription | Monthly fee | Good, with gaps in small deals |
| Property tour | Time | Reveals visible condition, noise, vacancy |
| Rent and lease comps | Time or fee | Good, but comparability is the player's judgment |
| Consultants | Fee and days | High within scope |
| Calling tenants, property managers, city staff | Time | Mixed, sometimes the most valuable |

- Sources sometimes disagree because of date, definition or bias. Example: vacancy and availability are different measures.
- **Units are real-world units.** Salt Lake industrial rent is usually quoted per SF per *month* NNN. Office is usually per SF per *year* full service. Retail is usually per SF per year NNN. Label units clearly on documents, and let the player make the conversion.
- **Utah does not require public disclosure of sale prices.** Sales comps come through brokers, subscriptions or relationships, and are often incomplete.
- The game must not tell the player which fact matters.

---

## 8. Finding deals

### Neighborhood (the map)
- A 3D neighborhood the player can fly around. A deal's building shows only what the player has learned about it, and scenery is never mistaken for information.
- Markers for listed deals, owned assets, comps and development sites, with filters for asset type, price, size and submarket
- Overlays: zoning, vacancy, rent, supply pipeline, transit, flood and seismic hazard. Overlays show only data the player has.
- A pin opens a one-page teaser. The full package requires a signed confidentiality agreement.

### Deal sources
- **Marketed:** visible to everyone, call for offers, more competition
- **Broker relationship:** early looks, which must be earned
- **Off-market:** direct contact with owners, low response rate, less information, occasional excellent terms
- **Distress:** lender sales, receiverships, maturing loans

Broker relationships change based on closing record, retrades, response speed and honesty.

### Rival buyers
Four to six recurring competitors, each with a cost of capital, target strategy, preferred assets and discipline level: for example, a 1031 buyer under time pressure, an institution seeking stable income, a value-add syndicator with aggressive rent growth, and a private family with low leverage. They bid using the same engine with their own assumptions. When the player loses a bid, he learns the price range after closing, and can later see how it worked out.

---

## 9. Deal desk

A desktop-style workspace for one deal, with documents, underwriting, email, tasks and a deadline bar.

### Documents
Offering memorandum, rent roll, trailing 12 months (T-12), leases or lease abstracts, tax bill, survey and title commitment, loan quotes, third-party reports, city correspondence. Documents are readable pages, not lists of statistics. Documents can contradict each other.

### Traps
Build a library of at least 25. Each needs a clue the player could find, the right due diligence item to confirm it, and a financial effect. Include:

| Trap | Clue |
|---|---|
| Property taxes based on an old value | Tax bill against purchase price |
| Management fee or reserves left out | Missing T-12 line |
| Pro forma NOI presented as current | OM against T-12 |
| Large tenant paying above market, expiring soon | Lease dates against rent comps |
| Free rent hidden behind face rent | Lease amendment |
| "Occupied" units not paying | Rent roll against collections |
| One-time income in the T-12 | Unusual month |
| Repairs classified as capital | Recurring "capital" items |
| Roof or HVAC near end of life | Age and condition report |
| Tenant with termination option | Lease clause |
| Co-tenancy clause tied to a weak anchor | Lease clause and anchor news |
| Tenant expense caps limiting recoveries | Lease against reconciliation |
| Former dry cleaner or fuel use | Phase I history |
| Easement cutting through buildable area | Survey and title |
| Legally nonconforming use | Zoning report |
| Low clear height or few dock doors | Building specs against tenant demand |
| Unreinforced masonry or seismic weakness | Age and structural review |
| New competing supply nearby | Permit pipeline |
| Estoppel contradicts the rent roll | Estoppel returns |

Some properties have no trap. Some look alarming and are fine. Otherwise the player learns to assume a trick.

### Worked trap for testing and the tutorial
Asking price $20,000,000. Broker NOI $1,200,000, so the cap rate appears to be 6.00%. After $90,000 of tax reassessment and a $57,000 management fee, NOI is $1,053,000 and the cap rate is 5.265%. At a 6.00% cap, the supportable price is $17,550,000.

---

## 10. Underwriting

### Two routes
1. **Excel:** export the deal, build a model, import the submission.
2. **In-game model:** a full underwriting screen.

**Rule:** the first three acquisitions or serious bids in each asset type require the Excel route. After that, the in-game model unlocks for that asset type. Provide a settings override that states what the player gives up.

### Player must enter
Purchase price, closing costs, market rent, rent growth by year, vacancy and credit loss, expense growth, reassessed taxes, capex, leasing assumptions, hold period, exit cap rate, selling costs, loan terms, equity structure, reasons for buying, and what would prove him wrong.

**Never pre-fill a judgment input with a good answer.** Pre-fill only facts from documents, and mark their source. If an input is far outside evidence the player has seen, ask him to justify it. Don't say what is right.

### Outputs
NOI by year, going-in cap rate, stabilized yield on cost, DSCR, debt yield, LTV, cash-on-cash, unlevered and levered IRR, equity multiple, breakeven occupancy, sources and uses, LP and GP returns, plus sensitivity tables (exit cap against rent growth, and price against interest rate).

### Excel export
A clean `.xlsx` workbook with:
1. `Read Me`: instructions, units and conventions
2. `Property Facts`
3. `Rent Roll`: realistic and slightly messy, as received
4. `T-12`: monthly, as received
5. `Market Research`: only what the player has obtained
6. `Loan Quotes`
7. `Submission`: labelled input cells for the assumptions and outputs above

**Do not include a finished model or hints.** Building it is the exercise.

### Excel import
- Read only the `Submission` sheet. Validate types, units, ranges and missing fields, with errors that name the cell. Never run macros.
- Rerun the player's assumptions through the engine and compare outputs. Report differences outside tolerance (default: 25 bps on IRR, 0.02x on multiple, 1% on NOI).
- Suggest a likely cause by testing common mistakes: exit value using the wrong year's NOI, annual against monthly debt service, missing selling costs, reserves treated differently, loan payoff error, wrong rent unit, or closing costs left out.
- The player can fix it, or explain why his approach differs and continue.
- **Separate modeling errors from judgment errors.** A correct model with an unrealistic exit cap is a judgment issue and should wait for the investment committee or the post-mortem.

### Investment committee
Before a binding offer, a skeptical character asks three to five questions drawn from the riskiest parts of the submission, based only on information the player had. It pushes on weak answers. It doesn't veto in Stage 1. In later stages, outside capital can refuse.

### Locked record
On submitting an offer, freeze the assumptions, evidence seen, written reasons and seed state. Later changes create a new version and never overwrite the old one.

---

## 11. Offers, contracts and due diligence

### Offer terms
Price, earnest money, due diligence days, financing contingency, closing days, extensions, seller credits, and as-is terms. Sellers weigh price, certainty and speed according to their situation, so the highest price does not always win.

### Under contract
- Order title and survey, Phase I, property condition report, zoning report, lease audit, estoppels, appraisal and insurance quotes. Each has a cost, lead time and scope limit.
- A Phase I can recommend a Phase II, which costs more and takes longer.
- The player can request an extension, renegotiate or walk away before the deadline.
- After the contingency expires, the deposit is at risk. Show this clearly before it happens.
- **Retrading** works when supported by a real finding. Unsupported or repeated retrades damage broker relationships.
- Dead-deal costs are real cash losses.

### Closing
Lender conditions, final sources and uses, prorations, reserves. If the appraisal or loan proceeds come in low, the player must fill the gap, renegotiate or lose the deposit.

---

## 12. Debt

### Sizing
Maximum loan is the lowest of the LTV, DSCR and debt yield limits, using **the lender's** underwritten NOI, not the player's. Show which test binds.

### Programs
Treat the terms below as **starting game assumptions to verify and update**, not quotes.

| Lender | Typical fit | Character |
|---|---|---|
| Local bank | Small deals, relationships | Often recourse, shorter terms, wants deposits |
| Life company | Low-risk stabilized assets | Low leverage, good rate, selective |
| CMBS | Stabilized, all four types | Usually non-recourse with carve-outs, rigid servicing, defeasance or yield maintenance |
| Agency | Stabilized multifamily only | Strong terms, reserves and occupancy tests |
| Debt fund | Transitional assets | Higher leverage and cost, floating rate, extension tests |
| Construction lender | Development | Draws, completion guaranty, interest reserve |
| Seller financing | Situational | Negotiable |

Model: index plus spread, fixed or floating, rate caps, amortization, interest-only periods, fees, reserves, recourse, prepayment costs, covenants, extensions and maturity.

The player builds a loan request and sends it to lenders. Quotes arrive over days and expire. Lenders respond to track record, liquidity, net worth and deal quality. Getting competing quotes can improve terms.

### Trouble
Covenant breach, cash sweep, failed extension test, payment default, maturity default. Responses: pay down, modify, extend, sell, bring in new equity, or give back the property. Each affects lender standing and, where recourse applies, personal cash.

---

## 13. Equity

Investor types: friends and family, accredited individuals, family office, institutional joint venture partner, and fund investors. Each has return targets, risk tolerance, hold preference, minimum check, governance demands and reporting expectations.

- Raising takes time and can fall short. The contract deadline doesn't move because the raise is slow.
- The player prepares a short pitch: plan, risks, returns, structure and fees. Investors ask questions. **Overpromising raises money faster and costs more trust later.**
- Structures: pari passu equity, preferred return, return of capital, promote tiers, GP co-invest, fees and capital calls.
- Quarterly reporting: the player chooses how to report bad news. Early honesty costs a little trust. Late discovery costs a lot.
- Include a plain note that real capital raising is governed by securities law and needs a lawyer.

### Sponsor fees
Fees apply only to deals with outside investors, starting in Phase 5. Both are tunable.
- **Acquisition fee:** 1.5% of purchase price, paid at closing and included in sources and uses.
- **Asset management fee:** 1.5% a year of invested equity, included in deal cash flow.
- Both are disclosed to investors in the pitch, paid before the waterfall, and reduce investor returns.
- **Never pay the player a fee on a deal funded only with his own cash.**
- Golden test G5 does not change: it tests the waterfall on cash that is already net of fees.

### Default waterfall
1. Preferred return: 8%, compounded annually, to all equity pro rata
2. Return of capital to all equity pro rata
3. Remaining cash: 20% promote to GP, 80% to all equity pro rata

Distributions pay accrued preferred return first, then capital. State the convention on screen, since real agreements differ.

---

## 14. Asset types and operations

Each asset type is a module with its own income model, expenses, capex, leasing, risks and specifications.

### Multifamily
Unit mix, loss to lease, concessions, bad debt, turnover, renovations by unit with downtime, utility reimbursement, other income. Renovation premiums are uncertain and tested on a few units first. Utah's primary residential exemption applies (section 15).

### Industrial
NNN leases, clear height, dock and drive-in doors, truck court depth, power, trailer parking, office share, bay size. Specifications determine which tenants can use the building. Single-tenant buildings have all-or-nothing vacancy.

### Retail
Anchors and small shops, NNN with CAM, tax and insurance recoveries, percentage rent, co-tenancy, exclusives, kick-out rights, parking, visibility, access and tenant sales. A lost anchor can trigger rent cuts elsewhere.

### Office
Full service with base-year stops or NNN, high tenant improvements and commissions, long downtime, free rent, floor plate, parking ratio, amenities, sublease competition. Conversion to housing is possible only when the building's shape, structure and zoning allow it, and it is often uneconomic.

### Leasing
Tenant prospects have a budget, credit, space needs and alternatives. Negotiate rent, term, escalations, free rent, improvements, options, guaranties and expense structure. Compare proposals by net effective rent. Renewals start before expiration.

### Asset management
Annual budget, property manager selection, rent setting, collections, capex timing, tax appeals, insurance renewal, unexpected repairs. Offer real decisions with tradeoffs, about one to three per asset per quarter. Allow standing instructions so a large portfolio isn't a chore.

### Exit
Sell, refinance, hold or 1031 exchange. The player prepares his own offering memo and faces buyers who investigate him. Include selling costs, prepayment costs and tax estimates labelled as simplified. For a 1031, enforce the 45-day identification and 180-day closing deadlines.

---

## 15. Market model and Salt Lake City data

### Model
Monthly, by submarket and asset type: jobs and population -> demand -> absorption -> vacancy -> rent growth -> construction starts -> supply after a delay. Interest rates and risk appetite move cap rates, with a lag. Include national and local shocks: rate jumps, employer moves, tenant failures, insurance spikes, supply waves.

- Forces must interact. Low vacancy encourages construction, which later raises vacancy.
- The player can see leading indicators but not the future.
- Check it over 200 seeds and 20 simulated years. Vacancy, rent growth and cap rates should stay within plausible limits, and both strong and weak periods should occur. Produce charts for review.

### Data record format
```
{ value, unit, geography, assetType, asOf, sourceName, sourceUrl,
  status: "verified" | "reported" | "assumed", notes }
```
- `reported`: found in a source, not cross-checked. `verified`: checked against the primary source. `assumed`: a game assumption.
- Include a **Data Sources** screen showing all of it.
- If you can't find a value, use a reasonable range marked `assumed`. **Never invent a source.**

### Starting benchmarks
Collected December 22, 2026, from search summaries, so load them as `reported`. Open each source to verify. They come from different firms with different definitions, so don't average them.

| Type | Measure | Value | Source |
|---|---|---|---|
| Multifamily | Vacancy, Q1 2026 | 7.3% | Northmarq |
| Multifamily | Average sale price, 2026 through midyear | $230,200 per unit | Northmarq |
| Multifamily | Cap rate, mid-2026 | 5.3% | Cushman & Wakefield |
| Industrial | Vacancy, Q3 2026 | 7.3% | CBRE |
| Industrial | Asking rent, Q3 2026 | $0.87/SF/month | CBRE |
| Industrial | Cap rate, mid-2026 | 5.9% | Cushman & Wakefield |
| Office | Availability (not vacancy), Q3 2026 | 18.6% | Savills |
| Office | Average asking rent, Q3 2026 | $27.14/SF/year | Savills |
| Office | Class A asking rent, Q3 2026 | $29.46/SF/year | Savills |
| Office | Cap rate, mid-2026 | 8.5% | Cushman & Wakefield |
| Retail | Vacancy, entering second half 2026 | 4.0% | Marcus & Millichap |
| Retail | Asking rent, Q1 2025 (old, replace) | $22.30/SF/year net | CBRE |
| Retail | Cap rate, mid-2026 | 6.3% | Cushman & Wakefield |

Sources:
- Northmarq: https://www.northmarq.com/sites/default/files/docs/NMMarketInsights-Q22026-Salt-Lake-City.pdf and https://www.northmarq.com/insights/insights/capital-returns-fundamentals-firm-salt-lake-citys-multifamily-market-q1-2026
- Cushman & Wakefield: https://www.cushmanwakefield.com/en/united-states/insights/us-marketbeats/salt-lake-city-marketbeats/investment
- CBRE industrial: https://www.cbre.com/insights/figures/salt-lake-city-industrial-figures
- CBRE retail: https://www.cbre.com/insights/figures/salt-lake-city-retail-figures-q1-2025
- Savills office: https://www.savills.co.uk/research_articles/229130/396163-0
- Marcus & Millichap retail: https://www.marcusmillichap.com/research/market-report/salt-lake-city/salt-lake-city-3q26-retail-market-report

**Still to research:** apartment rents by class and submarket, current retail rent, operating expenses per unit and per SF, construction costs, land prices, tenant improvement and commission norms, insurance, current index rates and lender spreads, impact fees, and property tax rates by tax area.

### Property tax
- Utah assesses at market value as of January 1.
- Primary residential property gets a 45% exemption, so 55% of value is taxable. **Rental homes and apartments qualify.** Source: https://tax.utah.gov/forms/forms-pubs/pub-27
- Office, industrial and retail are generally taxable at 100% of value.
- Residential land qualifies only up to one acre per residence. Vacant land and short-term rentals should not get the exemption by default. In mixed-use, apply it only to the residential part.
- Model reassessment risk as a range after a sale. Utah's nondisclosure of prices means the assessor may not immediately match the purchase price. Underwriting to the purchase price is the conservative approach, not a certainty.

---

## 16. Development, zoning and entitlements

### Highest and best use
Four tests, in this order: legally permissible, physically possible, financially feasible, maximally productive. The player compares at least two uses and records why he chose one. He decides, and the game doesn't rank the answers.

### Salt Lake City zoning
In 2025 the City Council approved consolidating about 26 commercial, form-based and mixed-use districts into six mixed-use districts. The heights below come from the city's information sheet, marked as reflecting adopted code (July 2025). They cover the vertical mixed-use, storefront and multifamily forms.

| Zone | Maximum height | Note |
|---|---|---|
| MU-2 | 30 ft | |
| MU-3 | 35 ft | Up to 40 ft with design review |
| MU-5 | 55 ft | |
| MU-6 | 65 ft | |
| MU-8 | 90 ft | Design review above 75 ft |
| MU-11 | 125 ft | Design review above 85 ft. 150 ft in listed areas |

The sheet also lists 10% minimum open space and active uses on 75% of the ground-floor facade, with exceptions. It is a condensed summary, so **verify every rule against the current city code** before marking it `verified`.

- Information sheet: https://www.slcdocs.com/Planning/Projects/MU%20Consolidation/Infosheets/MU_Information_Sheet_Jan2025.pdf
- Later amendments, including height transfer and planned development changes: https://www.slc.gov/planning/adopted-zoning-amendments/

Also research and encode the districts needed for the map: downtown (D-1 to D-4), Gateway mixed use (G-MU), light and heavy manufacturing (M-1, M-2, M-1A), and multifamily residential (RMF).

These districts regulate mainly by height, setbacks and form. Do not invent an FAR limit where the code has none. FAR should be a calculated result unless a district sets it.

### Zoning engine
Input: parcel, zone, overlays and proposed building. Output: a compliance list stating pass, fail or needs approval, with the rule and source. Cover use, height, setbacks, open space, stepbacks, ground-floor use, parking, historic and other overlays, and housing replacement rules.

### Approval routes
By right, design review, planned development, conditional use, variance, rezone. Each has a cost, duration range and chance of approval that depends on the project, plan consistency, neighborhood concerns and how the player handles outreach. A variance requires a hardship tied to the property. Wanting more profit isn't one.

Include staff comments, public hearings, conditions of approval, community benefits, appeals and carrying costs. Let the player buy with an entitlement contingency or option when the seller accepts it.

### Construction
Hard, soft, land and financing costs, contingency, contract type, contractor choice, monthly draws, interest reserve, retainage, change orders, delays, inspections and lease-up. Costs keep moving while the project waits.

Site conditions: soils, liquefaction and seismic risk, groundwater, contamination, utilities, access, easements, slope.

### Main measures
Yield on cost, development spread over market cap rate, profit margin on cost, residual land value and levered IRR.

---

## 17. Financial engine

### Conventions
- Monthly cash flows. Annual figures are sums of months.
- Reported IRR: solve the monthly rate, then annualize as `(1 + monthly)^12 - 1`. Annual test cases use annual cash flows directly.
- Exit value = NOI for the 12 months **after** the sale divided by exit cap rate.
- NOI excludes debt service, income tax, capital expenditure, tenant improvements and leasing commissions. Show reserves below NOI, and show the lender's NOI after reserves separately.
- Fixed-rate loans use a 30/360 basis by default. Support actual/360.
- Keep full precision in calculations and round only for display. Ledger entries are rounded to the cent.
- If IRR has no solution or more than one, say so. Don't return a misleading number.

### Golden tests
Write these first. Dollar tolerance is $1 unless noted. IRR tolerance is 0.01 percentage points.

**G1. Loan.** $10,000,000 at 6.00%, 30-year amortization, monthly.
Payment $59,955.05. Balance after 60 payments $9,305,435.68.

**G2. Loan sizing.** Lender NOI $1,000,000, value at 6.00% cap, 65% LTV, 1.25x DSCR at 6.25% with 30-year amortization, 9.0% debt yield.
LTV limit $10,833,333. DSCR limit $10,827,482. Debt yield limit $11,111,111. **DSCR binds.**

**G3. Unlevered returns, annual.** Price $10,000,000. Year 1 NOI $600,000, growing 3%. Sale at end of year 5 at a 6.25% cap on year 6 NOI. Selling costs 2%.
Gross sale $11,129,031. Net sale $10,906,450. IRR 7.891%. Multiple 1.409x.

**G4. Levered returns.** G3 with a $6,000,000 loan at 6.00%, 30-year amortization. Debt service is monthly, summed by year.
Annual debt service $431,676. Balance after year 5 $5,583,261. Year 1 DSCR 1.390x. Year 1 cash-on-cash 4.208%. IRR 10.416%. Multiple 1.588x.

**G5. Waterfall, annual.** Equity $10,000,000, 90% LP and 10% GP, using the default structure in section 13. Distributions in years 1 to 5: $500,000, $600,000, $700,000, $800,000, $16,000,000.
Year 5 split: preferred return $1,576,729, capital $10,000,000, remaining $4,423,271. Promote $884,654.
LP year 5 cash $13,603,811, IRR 13.229%, multiple 1.772x. GP year 5 cash $2,396,189, IRR 23.107%. Deal IRR 14.389%.

**G6. Net effective rent, undiscounted.** 60-month lease. $24.00/SF/year, 3% annual increases, first 6 months free, $40.00/SF improvements, commission 6% of rent paid.
Rent paid $115.42/SF. Commission $6.93/SF. Net effective rent $13.70/SF/year. Tolerance $0.01.

**G7. Base-year stop.** 10,000 SF. Base-year expenses $10.00/SF, current year $10.50/SF. Recovery $5,000. If expenses fall to $9.50/SF, recovery is $0.

**G8. Percentage rent.** Base rent $200,000, 6% rate, natural breakpoint, sales $5,000,000.
Breakpoint $3,333,333. Percentage rent $100,000. At sales of $3,000,000, percentage rent is $0.

**G9. Utah property tax.** Value $20,000,000 at an illustrative 1.10% rate. Qualifying apartments $121,000. Industrial $220,000.

**G10. Refinance gap.** NOI $1,400,000, 6.50% cap, 60% LTV, 1.30x DSCR at 7.00% with 30-year amortization, 10% debt yield. Maturing balance $14,200,000.
LTV limit $12,923,077. DSCR limit $13,489,141. Debt yield limit $14,000,000. **LTV binds.** Gap before costs $1,276,923.

**G11. Construction interest.** Twelve draws of $1,000,000 at the start of each month, 8.00% annual rate, interest capitalized monthly.
Ending balance $12,532,926. Interest $532,926.

**G12. Residual land value.** Stabilized NOI $3,000,000, required yield on cost 6.55%, all costs except land $41,000,000.
Maximum total cost $45,801,527. Residual land value $4,801,527.

**G13. IRR annualization.** Invest $1,000,000, receive $10,000 a month for 12 months, plus $1,000,000 in month 12. Monthly IRR 1.000%. Annualized 12.683%.

**G14. Offering memo.** The worked trap in section 9.

### Property tests
- Sources equal uses. LP plus GP cash equals total distributions.
- Loan balance never goes below zero, and reaches zero at full amortization.
- Raising the exit cap rate, all else equal, never raises value.
- Positive leverage raises IRR and negative leverage lowers it when the hold-period return and loan cost clearly differ.
- Loading a save and replaying the same actions gives identical results.

---

## 18. Build phases

Each phase ends with something the player can run. Stop after each one.

### Phase 0: Foundation
Project setup, documentation files, data schemas, truth and knowledge types, a one-page plan, and a list of risks or contradictions you found in this spec.
**Done when:** the app starts with one command, tests run, and the plan is approved.

### Phase 1: Financial engine
Everything in section 17, including lease cash flows for all four asset types. No game UI. Add a plain test page where the player can enter inputs and check results against Excel.
**Done when:** all golden and property tests pass, and a report lists each expected and actual value.

### Phase 2: One complete deal
One handcrafted small multifamily deal, from teaser to post-mortem. Map with one pin, documents, Excel export and import, offer, due diligence, one bank loan, closing, simple monthly operations, sale, post-mortem. Include two traps.
**Done when:** the player can finish it with the Excel route, both traps are discoverable, and the ledger reconciles. **This is the most important checkpoint. Ask whether it is interesting before building more.**

### Phase 2.5: The neighborhood
Added December 23, 2026 at Kal's request (D-025). The 3D neighborhood becomes the main screen of the one-deal game. No change to the finance. Four steps, with a stop for Kal's review after each:
1. The neighborhood is the main screen. The listed building is marked and opens the Deal Desk. The deal list works when 3D cannot start. A frame counter and a detail setting are built in.
2. The building shows what the player knows. A bar shows where the deal stands and a calendar counts down to the next deadline. The steps before an offer change the building. Documents look like paper, and the offering memorandum is laid out like a broker's package.
3. Offer to closing: the offer as a letter with what it commits, the seller's reply, deadlines on the calendar, findings marked on the building.
4. Hold, sale and ending: months pass in the scene, monthly statements drive the building and a chart of cash against underwriting, and the post-mortem is a replay.

Between steps 1 and 2, at Kal's request (D-026): the screens around the neighborhood were redrawn as one dark interface with fixed color meanings, a "Next step" line, a Deal Desk overview with a stage rail, the offer shown as a letter, and the offering memorandum in the standard structure with illustrative photos, opened as its own document. This covers the documents, stage bar and offer letter parts of steps 2 and 3. What is left in those steps is what happens in the 3D scene.

Also done ahead of the steps (D-027): the building's windows, board and vans show what the player has been told, short "moment" cards mark each step as it lands, and the Portfolio charts cash by month. Still to do from steps 2 to 4: months passing in the scene, a chart of cash against underwriting, and the post-mortem as a replay.

A fifth step, real Salt Lake City streets from open map data with generated buildings on them, needs Kal's separate approval and a recorded license check.
**Done when:** each step holds at least 30 frames a second in the widest view on Kal's PC (target 60), the whole deal still plays through in the browser test, and no truth data reaches the scene. Cranes, renovations and rival buildings are not drawn until the mechanics behind them exist.

### Phase 3: Living multifamily market
Property generator, market model, research system, brokers, rivals, several lenders, deadlines and attention, the locked record, investment committee, and the passed-deal tracker.
**Done when:** the deal mix and market checks pass, and no truth data reaches the UI.

### Phase 4: Industrial, then retail, then office
One module at a time, with its lease rules, traps, leasing and operations. Stop for review after each.
**Done when:** each asset type completes a full deal and has at least five specific traps.

### Phase 5: Capital and trouble
Investor raising, waterfalls, reporting, refinancing, covenants, workouts, capital calls, 1031 exchanges and career stages.
**Done when:** a scripted downturn can cause a covenant breach, and the player has at least three workable responses.

### Phase 6: Development
Zoning engine, highest and best use, approvals, construction and lease-up, in Salt Lake City only.
**Done when:** one site can be tested for multiple uses, taken through approvals, built and stabilized, with costs and draws reconciling.

### Phase 7: Learning and polish
Full post-mortems, scenario mode, mentor mode, replays with changed decisions, balance and usability.
**Done when:** a new player can finish the tutorial deal without outside help.

### Later
Debt broker, lender and LP roles; more cities; more asset types; houses; optional AI dialogue. **Keep the debt broker role in mind when designing the lender system. It is the first planned expansion.**

---

## 19. Learning layer

### Post-mortem
After every exit, and for major passed deals after 3 and 5 years:
1. **Underwritten against actual**, line by line, with the largest differences first
2. **What drove the result**, by rerunning the engine with one factor changed at a time:
   - *Leverage:* actual levered IRR minus actual unlevered IRR
   - *Market:* actual unlevered IRR minus the IRR under the neutral forecast made at purchase
   - *Property and execution:* what remains compared with the player's underwriting
   State that the order of comparison affects the split. It is an estimate.
3. **Clues missed**, with the document and page
4. **The player's written reasons**, shown back to him
5. **One lesson** and one suggested scenario to practice

A good result from bad underwriting must be called lucky. A bad result from sound underwriting must be called that too.

### Mentor mode
Explains terms and asks questions when a topic first appears, then fades with experience. It can explain **how to think about** an input, never the answer. Can be turned off.

### Scenario mode
Short standalone cases with fixed starting conditions. Start with these:
1. Loan matures in 9 months and value has fallen 25%
2. Largest tenant wants to give back half its space
3. Three loan quotes, one closing date
4. Phase I finds a former dry cleaner 10 days before the deposit is at risk
5. Highest bidder or most certain buyer
6. Equity raise is 30% short, 3 weeks before closing

### Glossary
Every term links to a plain definition, the formula and an example.

---

## 20. Interface

- It should feel like a well-made professional desk with a model city on it: readable first, with motion that means something. No coins or confetti. A model city is allowed (D-025) on two conditions: every mark on a deal's building is a fact the player holds, and scenery is never mistaken for information.
- Main areas: Neighborhood, Deal Desk, Portfolio, Capital, Research, Inbox, Journal.
- Always visible: date, available cash, committed cash, monthly burn, months of cash remaining, next deadline and attention remaining.
- Color has fixed meanings and is never the only signal: amber for the player's move, green for cash and done, red for a deadline or money at risk, blue for documents and information. No color, and no "Next step" wording, says whether a deal is good or bad (D-026).
- Numbers are right-aligned with units and consistent decimals. Assumed, reported and verified figures look different.
- Before any irreversible action, show what is being committed and what can be lost.
- Every calculated figure can be opened to show its formula and inputs.
- Designed for a laptop screen. Support keyboard use and don't rely on color alone.

### Characters
Brokers, lenders, investors, sellers, tenants, city staff and rivals have names, goals, memory and limits. Use well-written templates driven by simulation state. They may be biased or incomplete, but the reason must be consistent with their goals. The game must work fully without an AI service. If AI dialogue is added later, it may phrase messages but must never decide numbers, terms or outcomes.

---

## 21. Common failure modes to avoid

1. Broad but shallow: many screens with no real decisions
2. Showing the answer through colors, scores, tooltips or wording
3. A second calculation in the UI that drifts from the engine
4. Every deal having a trick
5. A market that always rises, so leverage always wins
6. Too much clicking to manage a portfolio
7. Invented facts presented as real Salt Lake City data
8. Rewriting old saves or locked underwriting
9. Declaring a phase finished without running its checks
10. A scene that shows something the player has not learned, or scenery that looks like information

---

## 22. First task

Do Phase 0 only. Before writing code, reply with:
1. A summary of the game in your own words, in five sentences or fewer
2. Any contradictions, risks or missing decisions in this spec
3. Your technical choices and why
4. The Phase 0 and Phase 1 plan

Then wait for approval.

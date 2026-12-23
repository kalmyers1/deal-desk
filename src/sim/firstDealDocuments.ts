/**
 * The documents the player can receive about the Phase 2 deal, and the facts
 * (claims) each one states.
 *
 * Documents are written from the truth but are NOT the truth: the broker's
 * memorandum is slanted, the rent roll is as the seller keeps it, and the
 * reports say only what their scope covers. Nothing here marks a clue as a
 * clue. The trap list at the bottom is used only by the post-mortem.
 */
import type { CalendarDate } from "../engine/calendarDate";
import { sum } from "../engine";
import type { DocSection, GameDocument } from "../schema/documents";
import { figureValue } from "../schema/figures";
import type { Claim, ClaimValue, SourceKind } from "./claims";
import { retradeSupport, trailingYear } from "./firstDeal";
import type { DealTruth } from "./firstDeal";
import type { PropertyId } from "./truth";

export interface DocumentBundle {
  readonly document: GameDocument;
  readonly claims: readonly Claim[];
  /** Findings this document supports in a price renegotiation. */
  readonly findings: readonly string[];
}

export type DocumentId =
  | "teaser"
  | "offering-memorandum"
  | "rent-roll"
  | "t12"
  | "tax-bill"
  | "tour-notes"
  | "assessor-call"
  | "title-survey"
  | "phase-1"
  | "condition-report"
  | "zoning-report"
  | "lease-audit"
  | "insurance-quote";

const money = (value: number) => `$${Math.round(value).toLocaleString("en-US")}`;
const pct = (value: number, decimals = 1) => `${(value * 100).toFixed(decimals)}%`;

function section(heading: string, paragraphs: string[], table: DocSection["table"] = null): DocSection {
  return { heading, paragraphs, table };
}

interface Maker {
  claim(subject: string, value: ClaimValue, unit: string | null): void;
  done(document: GameDocument, findings?: string[]): DocumentBundle;
}

function maker(truth: DealTruth, docId: DocumentId, kind: SourceKind, name: string, asOf: CalendarDate): Maker {
  const claims: Claim[] = [];
  return {
    claim(subject, value, unit) {
      claims.push({
        id: `${truth.file.id}:${docId}:${subject}`,
        propertyId: truth.file.id as PropertyId,
        subject,
        value,
        unit,
        source: { kind, name, documentId: docId },
        asOf,
      });
    },
    done: (document, findings = []) => ({ document, claims, findings }),
  };
}

/** The broker's year-1 pro forma: market rents on every unit, a thin vacancy allowance, today's tax bill. */
export function brokerProForma(truth: DealTruth) {
  const t12 = trailingYear(truth);
  const grossPotentialRent = truth.marketRentMonthly * 12;
  const vacancy = grossPotentialRent * truth.file.brokerProForma.vacancyRate;
  const otherIncome = truth.file.otherIncomePerUnitMonth * truth.unitCount * 12;
  const income = grossPotentialRent - vacancy + otherIncome;
  const lines = {
    propertyTax: truth.currentTaxBill,
    insurance: sum(t12.map((m) => m.insurance)),
    repairs: sum(t12.map((m) => m.repairs)),
    utilities: sum(t12.map((m) => m.utilities)),
    admin: sum(t12.map((m) => m.admin)),
    management: income * figureValue("slc.small-mf.management-fee"),
  };
  const expenses = sum(Object.values(lines));
  return { grossPotentialRent, vacancy, otherIncome, income, ...lines, expenses, noi: income - expenses };
}

export function buildDocument(truth: DealTruth, id: DocumentId, asOf: CalendarDate): DocumentBundle {
  const { file } = truth;
  const broker = file.brokerName;
  const n = truth.unitCount;
  const ones = file.units.filter((u) => u.type === "1BR").length;
  const twos = file.units.filter((u) => u.type === "2BR").length;
  const pf = brokerProForma(truth);
  const t12 = trailingYear(truth);

  switch (id) {
    case "teaser": {
      const m = maker(truth, id, "broker", broker, asOf);
      m.claim("facts.name", file.name, null);
      m.claim("facts.units", n, "units");
      m.claim("facts.yearBuilt", file.yearBuilt, null);
      m.claim("facts.askingPrice", truth.askingPrice, "USD");
      return m.done({
        id,
        title: `${file.name}: one-page teaser`,
        from: broker,
        kind: "teaser",
        sections: [
          section("Offering", [
            `${file.name} is a ${n}-unit apartment building in the Ballpark neighborhood of Salt Lake City, built in ${file.yearBuilt}. It is offered at ${money(truth.askingPrice)}, or ${money(truth.askingPrice / n)} a unit.`,
            `Unit mix: ${ones} one-bedroom and ${twos} two-bedroom apartments. The building is fully occupied.`,
            `Year 1 pro forma NOI of ${money(pf.noi)} gives a ${pct(pf.noi / truth.askingPrice, 2)} cap rate at the asking price.`,
            "Sign the confidentiality agreement to receive the offering memorandum, rent roll, trailing 12-month statement and tax bill.",
          ]),
        ],
      });
    }

    case "offering-memorandum": {
      const m = maker(truth, id, "broker", broker, asOf);
      m.claim("om.proFormaNoi", pf.noi, "USD/year");
      m.claim("om.proFormaVacancy", truth.file.brokerProForma.vacancyRate, "share of gross potential rent");
      m.claim("facts.buildingSf", file.buildingSf, "SF");
      m.claim("facts.landSf", file.landSf, "SF");
      m.claim("om.marketRent1BR", figureValue("slc.small-mf.rent-1br"), "USD/month");
      m.claim("om.marketRent2BR", figureValue("slc.small-mf.rent-2br"), "USD/month");
      return m.done({
        id,
        title: `${file.name}: offering memorandum`,
        from: broker,
        kind: "offering-memorandum",
        sections: [
          section("Confidentiality and disclaimer", [
            `This offering memorandum was prepared by ${broker} for ${file.sellerName} and is given to you under the confidentiality agreement you signed. Do not pass it on.`,
            "The information comes from the owner and from sources we believe are reliable, but we have not verified it and make no promise that it is accurate or complete. Projections are our opinions and estimates. Buyers must do their own inspection and analysis.",
            "Do not disturb the tenants or the manager. All tours are arranged through the listing broker.",
          ]),
          section(
            "1. Executive summary",
            [
              `${file.name} is offered for sale by ${file.sellerName}. ${file.seller.reasonForSelling}`,
              `Asking price ${money(truth.askingPrice)}. ${n} units, ${file.buildingSf.toLocaleString("en-US")} rentable square feet on a ${file.landSf.toLocaleString("en-US")} square foot lot. Built ${file.yearBuilt}.`,
              "A proven, fully occupied asset in one of the city's fastest-changing neighborhoods, with rents below market and immediate upside for a hands-on owner.",
            ],
            {
              caption: "Offering summary",
              columns: ["Item", "Detail"],
              rows: [
                ["Asking price", money(truth.askingPrice)],
                ["Price per unit", money(truth.askingPrice / n)],
                ["Price per rentable square foot", money(truth.askingPrice / file.buildingSf)],
                ["Units", `${n} (${ones} one-bedroom, ${twos} two-bedroom)`],
                ["Rentable area", `${file.buildingSf.toLocaleString("en-US")} SF`],
                ["Lot", `${file.landSf.toLocaleString("en-US")} SF`],
                ["Year built", String(file.yearBuilt)],
                ["Occupancy per the rent roll", `${n} of ${n} units`],
                ["Year 1 pro forma NOI (broker's estimate)", money(pf.noi)],
                ["Pro forma cap rate at asking price", pct(pf.noi / truth.askingPrice, 2)],
              ],
            },
          ),
          section("2. Investment highlights", [
            "Fully occupied today. The building has historically stayed full, with little time lost between tenants.",
            `Rents below market. In-place rents average ${money(truth.inPlaceRentMonthly / n)} a month, below what our survey of nearby buildings supports.`,
            "Solid brick construction, with windows replaced in 2015 and a roof the owner has serviced regularly.",
            "Tenants pay their own electricity. Each unit has its own meter.",
            "Extra income from an owned coin laundry.",
            "A building small enough for a hands-on private owner to run.",
          ]),
          section(
            "3. Property description",
            [
              "Two-story brick building with exterior stair access and seven surface parking stalls. Each unit has its own electric meter; the owner pays water, sewer, trash, gas for central hot water, and common-area electricity.",
              "The roof has been serviced regularly by the owner. Windows were replaced in 2015. Coin laundry in the basement is owned by the property.",
              "The building has been managed by a local third-party manager since 2019.",
            ],
            {
              caption: "Property details",
              columns: ["Item", "Detail"],
              rows: [
                ["Address", file.addressLine],
                ["Year built", String(file.yearBuilt)],
                ["Building", "Two stories, brick, exterior stairs"],
                ["Units", `${ones} one-bedroom, ${twos} two-bedroom`],
                ["Rentable area", `${file.buildingSf.toLocaleString("en-US")} SF`],
                ["Lot", `${file.landSf.toLocaleString("en-US")} SF`],
                ["Parking", "Seven surface stalls"],
                ["Laundry", "Coin laundry in the basement, owned by the property"],
                ["Paid by tenants", "Electricity in the unit"],
                ["Paid by the owner", "Water, sewer, trash, gas for central hot water, common-area electricity"],
                ["Windows", "Replaced in 2015"],
                ["Management", "Local third-party manager since 2019"],
              ],
            },
          ),
          section("4. Location", [
            "The property is in the Ballpark neighborhood, just south of downtown Salt Lake City. Light rail, bus lines and the freeway are close by, and downtown jobs are a short ride away.",
            "Ballpark is one of the city's fastest-changing neighborhoods.",
            "The location suits renters who want to live close to the center of the city.",
          ]),
          section(
            "5. Unit mix and rents",
            [
              `In-place rents average ${money(truth.inPlaceRentMonthly / n)} a month. Our survey of nearby buildings supports ${money(figureValue("slc.small-mf.rent-1br"))} for the one-bedroom units and ${money(figureValue("slc.small-mf.rent-2br"))} for the two-bedroom units.`,
              "The building has historically stayed full, with little time lost between tenants.",
            ],
            {
              caption: "Unit mix",
              columns: ["Type", "Units", "Average SF", "Average rent in place / month", "Broker's market rent / month"],
              rows: (["1BR", "2BR"] as const).map((type) => {
                const units = file.units.filter((u) => u.type === type);
                const count = Math.max(1, units.length);
                return [type === "1BR" ? "One-bedroom" : "Two-bedroom", units.length, Math.round(sum(units.map((u) => u.sf)) / count), Math.round(sum(units.map((u) => u.rent)) / count), figureValue(type === "1BR" ? "slc.small-mf.rent-1br" : "slc.small-mf.rent-2br")];
              }),
            },
          ),
          section("6. Rent roll", ["From the manager's rent roll, which is sent with this memorandum. Tenant names are left out here. \"MTM\" means month to month."], {
            caption: "Rent roll summary",
            columns: ["Unit", "Type", "SF", "Lease ends", "Rent / month", "Status"],
            rows: [
              ...file.units.map((u) => [u.unit, u.type, u.sf, u.leaseEnd ?? "MTM", u.rent, "Occupied"]),
              ["Total", `${n} units`, sum(file.units.map((u) => u.sf)), null, truth.inPlaceRentMonthly, `${n} of ${n} occupied`],
            ],
          }),
          section(
            "7. Year 1 pro forma",
            [
              "The pro forma below shows the first year of new ownership with every unit at market rent.",
              "Taxes are shown per the current bill. Other expenses follow the owner's trailing 12 months.",
            ],
            {
              caption: "Year 1 pro forma (broker's estimate)",
              columns: ["Line", "Amount"],
              rows: [
                ["Gross potential rent at market", pf.grossPotentialRent],
                [`Vacancy allowance (${pct(file.brokerProForma.vacancyRate, 0)})`, -pf.vacancy],
                ["Laundry income", pf.otherIncome],
                ["Effective gross income", pf.income],
                ["Property tax", -pf.propertyTax],
                ["Insurance", -pf.insurance],
                ["Repairs and maintenance", -pf.repairs],
                ["Utilities", -pf.utilities],
                ["Administrative", -pf.admin],
                ["Management fee", -pf.management],
                ["Net operating income", pf.noi],
                ["Cap rate at asking price", pct(pf.noi / truth.askingPrice, 2)],
              ],
            },
          ),
          section("8. Offer process", [
            "Offers are reviewed as received. State your price, earnest money, due diligence period, financing terms and closing date. The seller weighs certainty and speed as well as price.",
            "The property is sold as-is. Buyers should rely on their own inspections.",
          ]),
        ],
      });
    }

    case "rent-roll": {
      const m = maker(truth, id, "seller_document", `${file.sellerName}'s property manager`, asOf);
      m.claim("rentroll.monthlyRentTotal", truth.inPlaceRentMonthly, "USD/month");
      m.claim("rentroll.unitsOccupied", n, "units");
      for (const u of file.units) m.claim(`rentroll.unit.${u.unit}.rent`, u.rent, "USD/month");
      for (const type of ["1BR", "2BR"] as const) {
        const units = file.units.filter((u) => u.type === type);
        m.claim(`rentroll.count.${type}`, units.length, "units");
        m.claim(`rentroll.averageSf.${type}`, units.length ? sum(units.map((u) => u.sf)) / units.length : 0, "SF");
      }
      return m.done({
        id,
        title: "Rent roll as of December 31, 2026",
        from: `${file.sellerName}'s property manager`,
        kind: "rent-roll",
        sections: [
          section(
            "Rent roll",
            ["Printed from the manager's spreadsheet. \"MTM\" means month to month."],
            {
              caption: "Rent roll",
              columns: ["Unit", "Type", "SF", "Tenant", "Move-in", "Lease ends", "Rent / month", "Deposit held", "Status"],
              rows: [
                ...file.units.map((u) => [u.unit, u.type, u.sf, u.tenant, u.moveIn, u.leaseEnd ?? "MTM", u.rent, u.deposit, "Occupied"]),
                ["Total", `${n} units`, sum(file.units.map((u) => u.sf)), null, null, null, truth.inPlaceRentMonthly, sum(file.units.map((u) => u.deposit)), `${n} of ${n} occupied`],
              ],
            },
          ),
        ],
      });
    }

    case "t12": {
      const m = maker(truth, id, "seller_document", `${file.sellerName}'s property manager`, asOf);
      const total = (key: keyof (typeof t12)[number]) => sum(t12.map((month) => month[key] as number));
      const lines: [string, keyof (typeof t12)[number], string, number][] = [
        ["Rent collected", "rentCollected", "t12.income.rent", 1],
        ["Laundry income", "otherIncome", "t12.income.other", 1],
        ["Property tax", "propertyTax", "t12.expense.tax", -1],
        ["Insurance", "insurance", "t12.expense.insurance", -1],
        ["Repairs and maintenance", "repairs", "t12.expense.repairs", -1],
        ["Utilities", "utilities", "t12.expense.utilities", -1],
        ["Administrative", "admin", "t12.expense.admin", -1],
        ["Management fee", "management", "t12.expense.management", -1],
      ];
      for (const [, key, subject] of lines) m.claim(subject, total(key), "USD/year");
      const noiByMonth = t12.map((month) => month.rentCollected + month.otherIncome - month.propertyTax - month.insurance - month.repairs - month.utilities - month.admin - month.management);
      m.claim("t12.noi", sum(noiByMonth), "USD/year");
      return m.done({
        id,
        title: "Trailing 12 months: January to December 2026",
        from: `${file.sellerName}'s property manager`,
        kind: "t12",
        sections: [
          section(
            "Income and expenses by month",
            ["Cash basis, as kept by the manager. Income is rent actually received in the month. Property tax and insurance are paid once a year."],
            {
              caption: "Trailing 12 months",
              columns: ["Line", ...t12.map((month) => month.label), "Total"],
              rows: [
                ...lines.map(([label, key, , sign]) => [label, ...t12.map((month) => sign * (month[key] as number)), sign * total(key)]),
                ["Net operating income", ...noiByMonth, sum(noiByMonth)],
              ],
            },
          ),
        ],
      });
    }

    case "tax-bill": {
      const m = maker(truth, id, "public_record", "Salt Lake County Treasurer (fictional notice)", asOf);
      const exemption = figureValue("utah.tax.residential-exemption");
      const nominal = truth.effectiveTaxRate / (1 - exemption);
      m.claim("taxbill.assessedValue", truth.currentAssessedValue, "USD");
      m.claim("taxbill.amount", truth.currentTaxBill, "USD/year");
      m.claim("taxbill.effectiveRate", truth.effectiveTaxRate, "share of market value");
      return m.done({
        id,
        title: "2026 property tax notice",
        from: "Salt Lake County Treasurer (fictional notice)",
        kind: "tax-bill",
        sections: [
          section(
            "2026 tax notice",
            ["Residential rental property receives the 45% residential exemption. Tax is due November 30."],
            {
              caption: "2026 property tax",
              columns: ["Item", "Amount"],
              rows: [
                ["Market value set by the assessor", truth.currentAssessedValue],
                [`Residential exemption (${pct(exemption, 0)})`, -truth.currentAssessedValue * exemption],
                ["Taxable value", truth.currentAssessedValue * (1 - exemption)],
                ["Combined tax rate", pct(nominal, 4)],
                ["Tax due", truth.currentTaxBill],
              ],
            },
          ),
        ],
      });
    }

    case "tour-notes": {
      const m = maker(truth, id, "tour", "Your own notes", asOf);
      m.claim("tour.roofLooksOld", true, null);
      return m.done({
        id,
        title: "Your notes from the property tour",
        from: "Your own notes",
        kind: "tour-notes",
        sections: [
          section("Tour", [
            "Walked the building with the broker. Brick is in good shape. Stairs and railings are solid. Parking lot needs sealing.",
            "From the upper landing the roof looks weathered, with stains around the drains where water has stood.",
            `Saw units 1, 2, 6 and 7. Clean, dated kitchens, original bathrooms. The broker said the tenant in unit ${file.nonPaying.unit} was not available today.`,
            "Mechanical closet: two gas water heaters with 2011 date plates. Laundry room has two washers and two dryers.",
          ]),
        ],
      });
    }

    case "assessor-call": {
      const m = maker(truth, id, "phone_call", "Salt Lake County Assessor's office (fictional call)", asOf);
      m.claim("assessor.revaluesYearly", true, null);
      return m.done({
        id,
        title: "Notes from a call to the county assessor's office",
        from: "Salt Lake County Assessor's office (fictional call)",
        kind: "call-notes",
        sections: [
          section("Call notes", [
            "Asked how the value on the tax notice is set. The clerk said every property is revalued each year as of January 1, using recent sales of similar buildings and, for rentals, income information.",
            "A sale does not reset the value by itself, and Utah does not require the price to be reported. But the office does pick up sales, and values in this neighborhood are being reviewed for next year.",
            "She would not estimate next year's value for this building. She confirmed that the 45% residential exemption applies to apartments rented as full-time homes.",
          ]),
        ],
      });
    }

    case "title-survey": {
      const m = maker(truth, id, "consultant", "Title company and surveyor", asOf);
      m.claim("title.clean", true, null);
      return m.done({
        id,
        title: "Title commitment and survey",
        from: "Title company and surveyor",
        kind: "report",
        sections: [
          section("Title commitment", [
            `Title is vested in ${file.sellerName}. No liens other than current-year taxes, which are paid. No judgments found against the owner.`,
            "Exceptions: a recorded utility easement five feet wide along the rear lot line.",
          ]),
          section("Survey", [
            "The building and parking sit wholly inside the lot lines. The rear utility easement lies behind the parking stalls and does not touch the building. No encroachments found.",
          ]),
        ],
      });
    }

    case "phase-1": {
      const m = maker(truth, id, "consultant", "Environmental consultant", asOf);
      m.claim("environmental.recognizedConditions", false, null);
      return m.done({
        id,
        title: "Phase I environmental site assessment",
        from: "Environmental consultant",
        kind: "report",
        sections: [
          section("Findings", [
            `Historical maps and directories show the site as houses until the present building was built in ${file.yearBuilt}. No fuel, dry cleaning or industrial use was found on the site or next to it.`,
            "No recognized environmental conditions. No further investigation is recommended.",
            "Scope limit: a Phase I is a records review and a site visit. No soil or water was sampled, and no testing was done for asbestos or lead paint, which are possible in a building of this age.",
          ]),
        ],
      });
    }

    case "condition-report": {
      const m = maker(truth, id, "consultant", "Building engineer", asOf);
      const heaters = sum(file.capitalEvents.map((e) => e.amount));
      m.claim("condition.roofRemainingLifeYears", 12, "years");
      m.claim("condition.immediateRepairs", heaters, "USD");
      return m.done(
        {
          id,
          title: "Property condition report",
          from: "Building engineer",
          kind: "report",
          sections: [
            section("Roof", [
              "The roof membrane was replaced in 2019 under a permit on file with the city. The surface is dirty and shows staining at the drains, which is cosmetic. Drains were clear. Expected remaining life is 12 years or more with normal upkeep.",
            ]),
            section(
              "Building systems",
              [
                "Structure, stairs and electrical service are in fair to good condition for the age of the building.",
                "The two central gas water heaters date from 2011 and are at the end of their expected life. Budget to replace them within about two years.",
              ],
              {
                caption: "Costs expected in the next five years",
                columns: ["Item", "When", "Estimated cost"],
                rows: [
                  ["Replace two central water heaters", "Within about 2 years", heaters],
                  ["Roof", "No work expected", 0],
                ],
              },
            ),
            section("Scope limit", ["Visual inspection only. Units 1, 2, 3, 6 and 7 were entered. No walls or ceilings were opened."]),
          ],
        },
        ["water-heaters"],
      );
    }

    case "zoning-report": {
      const m = maker(truth, id, "consultant", "Zoning consultant", asOf);
      m.claim("zoning.usePermitted", true, null);
      return m.done({
        id,
        title: "Zoning report",
        from: "Zoning consultant",
        kind: "report",
        sections: [
          section("Findings", [
            "Apartments are a permitted use at this address. The city has no open code violations or enforcement cases on file for the property.",
            "Scope limit: this report covers the current use only. It does not study what could be built on the lot.",
          ]),
        ],
      });
    }

    case "lease-audit": {
      const m = maker(truth, id, "consultant", "Lease auditor", asOf);
      const np = file.nonPaying;
      const unit = file.units.find((u) => u.unit === np.unit)!;
      const support = retradeSupport(truth)["non-paying-unit"]!;
      m.claim("leaseAudit.unitsPaying", n - 1, "units");
      m.claim("leaseAudit.unpaidBalance", np.monthsUnpaid * unit.rent, "USD");
      // One fact per unit, as the report states it, so a screen can mark each apartment the way the report does.
      for (const u of file.units) m.claim(`leaseAudit.unit.${u.unit}.paying`, u.unit !== np.unit, null);
      return m.done(
        {
          id,
          title: "Lease audit and tenant estoppels",
          from: "Lease auditor",
          kind: "report",
          sections: [
            section("Leases against the rent roll", [
              `Six of the ${n} leases match the rent roll for rent, deposit and dates, and those six tenants signed estoppel letters confirming them.`,
              `Unit ${np.unit}: the lease ended on ${unit.leaseEnd}. The tenant did not return the estoppel letter. The manager's ledger shows no rent received for this unit in the last ${np.monthsUnpaid} months, an unpaid balance of ${money(np.monthsUnpaid * unit.rent)}. No eviction has been filed.`,
            ]),
            section(
              "What it is likely to cost",
              ["A new owner should expect to evict, repair the unit and find a new tenant. Past-due rent is rarely collected."],
              {
                caption: `Unit ${np.unit}: estimated one-time cost`,
                columns: ["Item", "Estimate"],
                rows: [
                  ["Legal cost of eviction", np.evictionCost],
                  ["Cleaning and repairs", np.turnCost],
                  [`${np.emptyMonthsAfterPurchase} months without rent`, np.emptyMonthsAfterPurchase * unit.rent],
                  ["Total", support.amount],
                ],
              },
            ),
          ],
        },
        ["non-paying-unit"],
      );
    }

    case "insurance-quote": {
      const m = maker(truth, id, "consultant", "Insurance agent", asOf);
      m.claim("insurance.quoteYearOne", file.insuranceQuotePerUnit * n, "USD/year");
      return m.done({
        id,
        title: "Insurance quote",
        from: "Insurance agent",
        kind: "letter",
        sections: [
          section("Quote", [
            `Property and liability cover for a new owner: ${money(file.insuranceQuotePerUnit * n)} for the first year (${money(file.insuranceQuotePerUnit)} a unit). The quote is good for 60 days.`,
          ]),
        ],
      });
    }
  }
}

/** Used only by the post-mortem, after the sale. Never shown before. */
export interface TrapRecord {
  readonly id: string;
  readonly name: string;
  readonly kind: "trap" | "false alarm";
  readonly clues: readonly { readonly documentId: DocumentId; readonly page: string; readonly what: string }[];
  readonly confirmedBy: DocumentId;
  readonly effect: string;
}

export function trapRecords(truth: DealTruth, taxYearOne: number): TrapRecord[] {
  const np = truth.file.nonPaying;
  const support = retradeSupport(truth)["non-paying-unit"]!;
  return [
    {
      id: "tax-reassessment",
      name: "Property tax based on a value below the price",
      kind: "trap",
      clues: [
        { documentId: "tax-bill", page: "2026 tax notice", what: `The assessor's value was ${money(truth.currentAssessedValue)}, well below the asking price of ${money(truth.askingPrice)}.` },
        { documentId: "offering-memorandum", page: "7. Year 1 pro forma", what: "The broker showed taxes \"per the current bill\"." },
      ],
      confirmedBy: "assessor-call",
      effect: `Tax rose from ${money(truth.currentTaxBill)} to ${money(taxYearOne)} in the first year of ownership as the assessment caught up with market value.`,
    },
    {
      id: "non-paying-unit",
      name: "An \"occupied\" unit that was not paying",
      kind: "trap",
      clues: [
        { documentId: "rent-roll", page: "Rent roll", what: `Every unit was listed as occupied, but the lease for unit ${np.unit} had already ended.` },
        { documentId: "t12", page: "Income and expenses by month", what: `Rent collected fell by one unit's rent for the last ${np.monthsUnpaid} months of the year.` },
      ],
      confirmedBy: "lease-audit",
      effect: `A one-time cost of about ${money(support.amount)}: eviction, repairs and ${np.emptyMonthsAfterPurchase} months without rent. It is a one-time cost, not a permanent drop in income.`,
    },
    {
      id: "roof",
      name: "A roof that looked worn",
      kind: "false alarm",
      clues: [{ documentId: "tour-notes", page: "Tour", what: "The roof looked weathered and stained from the landing." }],
      confirmedBy: "condition-report",
      effect: "Nothing. The membrane was replaced in 2019 and needed no work.",
    },
  ];
}

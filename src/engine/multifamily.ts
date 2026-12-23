/**
 * Multifamily income model (SPEC section 14, DECISIONS D-001).
 *
 * The statement, month by month:
 *
 *     Gross potential rent (every unit at market rent, plus renovation premiums)
 *   - Loss to lease            (in-place rents below market)
 *   - Vacancy
 *   - Renovation downtime      (units empty while being renovated)
 *   - Concessions
 *   - Bad debt
 *   + Other income
 *   + Utility reimbursement
 *   = Effective gross income (EGI)
 *   - Operating expenses       (each line, plus property tax, plus a management fee on EGI)
 *   = Net operating income (NOI)
 *   - Reserves and renovation cost   (capital items, shown below NOI)
 *
 * Conventions:
 *  - Loss to lease is a share of gross potential rent. Vacancy, concessions
 *    and bad debt are each a share of gross potential rent less renovation
 *    downtime, so an emptied unit is not counted twice (D-024). Real statements vary (bad debt is sometimes taken
 *    on billed rent), so the convention is stated on screen.
 *  - "By year" inputs take one value for every year, or a list. A list
 *    shorter than the projection repeats its last value.
 *  - Market rent given is the YEAR 1 rent. Growth entry k is the increase
 *    from year k to year k + 1, applied at the start of the year.
 *  - Property tax is entered year by year, because the reassessment after
 *    purchase is the player's judgment (SPEC section 15).
 *  - One-time capital items are entered in the dollars expected to be paid, in the month paid.
 *  - A renovated unit is empty for its downtime, then earns market rent plus
 *    a premium that grows with market rent. The cost falls in the month work starts.
 */

export type ByYear = number | readonly number[];

export function valueForYear(value: ByYear, yearIndex: number): number {
  if (typeof value === "number") return value;
  if (value.length === 0) throw new RangeError("A by-year list cannot be empty");
  return value[Math.min(yearIndex, value.length - 1)]!;
}

export interface UnitType {
  readonly name: string;
  readonly units: number;
  readonly averageSf: number;
  /** Market rent per unit per month in year 1. */
  readonly marketRentMonthly: number;
}

export interface ExpenseLine {
  readonly name: string;
  /** Year 1 amount, total dollars per year. */
  readonly yearOneAmount: number;
}

export interface RenovationProgram {
  /** Must match a unit type's name. */
  readonly unitType: string;
  readonly units: number;
  /** Month the first units start, counted from 0. */
  readonly startMonth: number;
  readonly unitsPerMonth: number;
  readonly costPerUnit: number;
  readonly downtimeMonths: number;
  /** Extra rent per renovated unit per month, in year 1 dollars. */
  readonly monthlyPremium: number;
}

export interface CapitalItem {
  /** Month the money is spent, counted from 0. Items after the projection ends are ignored. */
  readonly month: number;
  readonly amount: number;
  readonly label: string;
}
export interface MultifamilyInputs {
  readonly unitTypes: readonly UnitType[];
  readonly marketRentGrowth: ByYear;
  readonly lossToLeaseRate: ByYear;
  readonly vacancyRate: ByYear;
  readonly concessionsRate: ByYear;
  readonly badDebtRate: ByYear;
  /** Per unit per month, year 1. Grows with `otherIncomeGrowth`. */
  readonly otherIncomePerUnitMonth: number;
  readonly utilityReimbursementPerUnitMonth: number;
  readonly otherIncomeGrowth: ByYear;
  /** Operating expenses other than property tax and the management fee. */
  readonly expenseLines: readonly ExpenseLine[];
  readonly expenseGrowth: ByYear;
  /** Property tax, total dollars, year by year. */
  readonly propertyTaxByYear: ByYear;
  /** Share of effective gross income. */
  readonly managementFeeRate: number;
  /** Capital reserve per unit per year, below NOI. Grows with expense growth. */
  readonly reservesPerUnitYear: number;
  readonly renovations: readonly RenovationProgram[];
  /** One-time capital spending below NOI, such as a roof or water heaters. Not grown: enter the amount expected to be paid. */
  readonly capitalItems: readonly CapitalItem[];
}

export interface MultifamilyMonth {
  readonly month: number;
  readonly grossPotentialRent: number;
  readonly lossToLease: number;
  readonly vacancy: number;
  readonly renovationDowntime: number;
  readonly concessions: number;
  readonly badDebt: number;
  readonly otherIncome: number;
  readonly utilityReimbursement: number;
  readonly effectiveGrossIncome: number;
  readonly operatingExpenses: number;
  readonly propertyTax: number;
  readonly managementFee: number;
  readonly totalExpenses: number;
  readonly noi: number;
  readonly reserves: number;
  readonly renovationCost: number;
  readonly oneTimeCapital: number;
  /** Reserves plus renovation cost plus one-time capital items. */
  readonly capital: number;
}

export type MultifamilyYear = Omit<MultifamilyMonth, "month"> & { readonly year: number };

export interface MultifamilyProjection {
  readonly months: readonly MultifamilyMonth[];
  readonly years: readonly MultifamilyYear[];
  readonly totalUnits: number;
}

const LINE_KEYS = [
  "grossPotentialRent",
  "lossToLease",
  "vacancy",
  "renovationDowntime",
  "concessions",
  "badDebt",
  "otherIncome",
  "utilityReimbursement",
  "effectiveGrossIncome",
  "operatingExpenses",
  "propertyTax",
  "managementFee",
  "totalExpenses",
  "noi",
  "reserves",
  "renovationCost",
  "oneTimeCapital",
  "capital",
] as const;

function growthIndex(growth: ByYear, yearIndex: number): number {
  let index = 1;
  for (let k = 0; k < yearIndex; k++) index *= 1 + valueForYear(growth, k);
  return index;
}

export function projectMultifamily(inputs: MultifamilyInputs, monthCount: number): MultifamilyProjection {
  if (!Number.isInteger(monthCount) || monthCount <= 0) throw new RangeError("Months must be a whole number above zero");
  if (inputs.unitTypes.length === 0) throw new RangeError("At least one unit type is needed");
  const totalUnits = inputs.unitTypes.reduce((n, u) => n + u.units, 0);
  if (!(totalUnits > 0)) throw new RangeError("The property needs at least one unit");
  for (const rate of ["lossToLeaseRate", "vacancyRate", "concessionsRate", "badDebtRate"] as const) {
    for (let y = 0; y < Math.ceil(monthCount / 12); y++) {
      const value = valueForYear(inputs[rate], y);
      if (value < 0 || value > 1) throw new RangeError(`${rate} must be between 0 and 1`);
    }
  }
  for (const program of inputs.renovations) {
    const type = inputs.unitTypes.find((u) => u.name === program.unitType);
    if (!type) throw new RangeError(`Renovation refers to an unknown unit type "${program.unitType}"`);
    if (program.units > type.units) throw new RangeError(`Cannot renovate more "${program.unitType}" units than exist`);
    if (!(program.unitsPerMonth > 0)) throw new RangeError("Renovation pace must be above zero units a month");
  }

  // Renovation timing: how many units start, are down, and are finished in each month.
  const down = new Array<number>(monthCount).fill(0);
  const premiumBase = new Array<number>(monthCount).fill(0); // sum over finished units of their year-1 premium
  const downRentBase = new Array<number>(monthCount).fill(0); // sum over down units of their year-1 market rent
  const startCost = new Array<number>(monthCount).fill(0);
  for (const program of inputs.renovations) {
    const type = inputs.unitTypes.find((u) => u.name === program.unitType)!;
    let remaining = program.units;
    for (let m = program.startMonth; remaining > 0 && m < monthCount; m++) {
      const batch = Math.min(program.unitsPerMonth, remaining);
      remaining -= batch;
      if (m < 0) continue;
      startCost[m]! += batch * program.costPerUnit;
      for (let k = m; k < monthCount; k++) {
        if (k < m + program.downtimeMonths) {
          down[k]! += batch;
          downRentBase[k]! += batch * type.marketRentMonthly;
        } else {
          premiumBase[k]! += batch * program.monthlyPremium;
        }
      }
    }
  }

  const oneTime = new Array<number>(monthCount).fill(0);
  for (const item of inputs.capitalItems) {
    if (!Number.isInteger(item.month) || item.month < 0) throw new RangeError("A capital item needs a month of 0 or later");
    if (item.amount < 0) throw new RangeError("A capital item cannot be negative");
    if (item.month < monthCount) oneTime[item.month]! += item.amount;
  }
  const baseRent = inputs.unitTypes.reduce((total, u) => total + u.units * u.marketRentMonthly, 0);
  const baseExpenses = inputs.expenseLines.reduce((total, line) => total + line.yearOneAmount, 0);

  const months: MultifamilyMonth[] = [];
  for (let m = 0; m < monthCount; m++) {
    const y = Math.floor(m / 12);
    const rentIndex = growthIndex(inputs.marketRentGrowth, y);
    const expenseIndex = growthIndex(inputs.expenseGrowth, y);
    const otherIndex = growthIndex(inputs.otherIncomeGrowth, y);

    const grossPotentialRent = (baseRent + premiumBase[m]!) * rentIndex;
    const lossToLease = grossPotentialRent * valueForYear(inputs.lossToLeaseRate, y);
    const renovationDowntime = downRentBase[m]! * rentIndex;
    // Units empty for renovation cannot also be vacant, on concession or in arrears (D-024).
    const rentable = grossPotentialRent - renovationDowntime;
    const vacancy = rentable * valueForYear(inputs.vacancyRate, y);
    const concessions = rentable * valueForYear(inputs.concessionsRate, y);
    const badDebt = rentable * valueForYear(inputs.badDebtRate, y);
    const otherIncome = inputs.otherIncomePerUnitMonth * totalUnits * otherIndex;
    const utilityReimbursement = inputs.utilityReimbursementPerUnitMonth * totalUnits * otherIndex;
    const effectiveGrossIncome =
      grossPotentialRent - lossToLease - vacancy - renovationDowntime - concessions - badDebt + otherIncome + utilityReimbursement;

    const operatingExpenses = (baseExpenses * expenseIndex) / 12;
    const propertyTax = valueForYear(inputs.propertyTaxByYear, y) / 12;
    const managementFee = effectiveGrossIncome * inputs.managementFeeRate;
    const totalExpenses = operatingExpenses + propertyTax + managementFee;
    const noi = effectiveGrossIncome - totalExpenses;

    const reserves = (inputs.reservesPerUnitYear * totalUnits * expenseIndex) / 12;
    const renovationCost = startCost[m]!;
    months.push({
      month: m,
      grossPotentialRent,
      lossToLease,
      vacancy,
      renovationDowntime,
      concessions,
      badDebt,
      otherIncome,
      utilityReimbursement,
      effectiveGrossIncome,
      operatingExpenses,
      propertyTax,
      managementFee,
      totalExpenses,
      noi,
      reserves,
      renovationCost,
      oneTimeCapital: oneTime[m]!,
      capital: reserves + renovationCost + oneTime[m]!,
    });
  }

  const years: MultifamilyYear[] = [];
  for (let start = 0; start + 12 <= monthCount; start += 12) {
    const slice = months.slice(start, start + 12);
    const totals = Object.fromEntries(LINE_KEYS.map((key) => [key, slice.reduce((t, month) => t + month[key], 0)])) as Record<(typeof LINE_KEYS)[number], number>;
    years.push({ year: start / 12 + 1, ...totals });
  }
  return { months, years, totalUnits };
}

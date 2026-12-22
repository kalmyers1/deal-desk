/** Cap rates, direct capitalization and property tax. Rates come in as inputs; none are stored in code. */

export function capRate(noi: number, price: number): number {
  if (!(price > 0)) throw new RangeError("Price must be greater than zero");
  return noi / price;
}

export function valueAtCap(noi: number, capRateValue: number): number {
  if (!(capRateValue > 0)) throw new RangeError("Cap rate must be greater than zero");
  return noi / capRateValue;
}

export interface PropertyTaxInputs {
  readonly marketValue: number;
  /** Tax rate on taxable value, e.g. 0.011. */
  readonly taxRate: number;
  /** Share of market value exempt from tax. Utah primary residential: 0.45. Commercial: 0. */
  readonly exemptShare: number;
}

export function propertyTax({ marketValue, taxRate, exemptShare }: PropertyTaxInputs): number {
  if (exemptShare < 0 || exemptShare > 1) throw new RangeError("Exempt share must be between 0 and 1");
  return marketValue * (1 - exemptShare) * taxRate;
}

/** Tax as a share of market value, after any exemption. */
export function effectiveTaxRate(taxRate: number, exemptShare: number): number {
  return taxRate * (1 - exemptShare);
}

/**
 * The price at which a target cap rate holds when property tax is reassessed
 * to that same price (DECISIONS D-004).
 *
 * Ordinary cap-rate pricing takes NOI as fixed. But tax is part of NOI and,
 * after a sale, depends on the price. Solving both together:
 *     price = NOI before property tax / (cap rate + effective tax rate)
 *
 * `assessedShareOfPrice` allows for the assessor not reaching the full price
 * (Utah does not require sale prices to be disclosed). 1 means taxed at the
 * full purchase price, which is the conservative assumption.
 */
export function taxConsistentPrice(inputs: {
  readonly noiBeforePropertyTax: number;
  readonly capRate: number;
  readonly taxRate: number;
  readonly exemptShare: number;
  readonly assessedShareOfPrice?: number;
}): { price: number; propertyTax: number; noi: number } {
  const share = inputs.assessedShareOfPrice ?? 1;
  const t = effectiveTaxRate(inputs.taxRate, inputs.exemptShare) * share;
  if (!(inputs.capRate + t > 0)) throw new RangeError("Cap rate plus tax rate must be greater than zero");
  const price = inputs.noiBeforePropertyTax / (inputs.capRate + t);
  const tax = price * t;
  return { price, propertyTax: tax, noi: inputs.noiBeforePropertyTax - tax };
}

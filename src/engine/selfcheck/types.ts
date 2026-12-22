/** One expected value and how to compute the engine's answer for it. */
export type CheckFormat = "usd" | "usd2" | "percent3" | "multiple3" | "text";

export interface Check {
  readonly label: string;
  readonly expected: number | string;
  /** Largest allowed difference. Ignored for text. */
  readonly tolerance: number;
  readonly format: CheckFormat;
  readonly actual: () => number | string;
}

export interface CheckCase {
  readonly id: string;
  readonly title: string;
  /** The inputs in plain words, as given in the spec or the derivation. */
  readonly inputs: string;
  /** "spec": expected values come from SPEC section 17 and are never edited. "new": written during the build, awaiting Kal's check (D-009). */
  readonly origin: "spec" | "new";
  /** For new cases: the hand derivation. */
  readonly derivation?: string;
  readonly checks: readonly Check[];
}

export interface CheckResult {
  readonly caseId: string;
  readonly label: string;
  readonly expected: number | string;
  readonly actual: number | string;
  readonly difference: number | null;
  readonly tolerance: number;
  readonly format: CheckFormat;
  readonly pass: boolean;
  readonly error: string | null;
}

export function runCheck(caseId: string, check: Check): CheckResult {
  const base = { caseId, label: check.label, expected: check.expected, tolerance: check.tolerance, format: check.format };
  try {
    const actual = check.actual();
    if (typeof check.expected === "string" || typeof actual === "string") {
      return { ...base, actual, difference: null, pass: actual === check.expected, error: null };
    }
    const difference = actual - check.expected;
    const pass = Number.isFinite(actual) && Math.abs(difference) <= check.tolerance;
    return { ...base, actual, difference, pass, error: null };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { ...base, actual: "error", difference: null, pass: false, error: message };
  }
}

export function runCases(cases: readonly CheckCase[]): CheckResult[] {
  return cases.flatMap((c) => c.checks.map((check) => runCheck(c.id, check)));
}

export function formatValue(value: number | string, format: CheckFormat): string {
  if (typeof value === "string") return value;
  if (!Number.isFinite(value)) return String(value);
  switch (format) {
    case "usd":
      return `$${value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    case "usd2":
      return `$${value.toLocaleString("en-US", { minimumFractionDigits: 4, maximumFractionDigits: 4 })}`;
    case "percent3":
      return `${(value * 100).toFixed(4)}%`;
    case "multiple3":
      return `${value.toFixed(4)}x`;
    case "text":
      return String(value);
  }
}

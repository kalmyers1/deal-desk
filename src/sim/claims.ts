/**
 * CLAIMS: what someone has said about a property.
 *
 * A rent roll, a broker's email and a consultant's report are all claims.
 * A claim can be accurate, out of date, incomplete or slanted. It is neither
 * the truth nor yet anyone's knowledge: it becomes knowledge when the game
 * layer records that a particular actor has received it.
 *
 * The simulation writes claims (it is the only layer that can see the truth
 * they are derived from). A claim itself must never carry a truth-derived
 * accuracy score: SPEC section 7 gives every fact a reliability, and that is
 * expressed here only as the kind of source.
 */
import type { CalendarDate } from "../engine/calendarDate";
import type { PropertyId } from "./truth";

export type SourceKind =
  | "public_report"
  | "broker"
  | "data_subscription"
  | "tour"
  | "comp"
  | "consultant"
  | "phone_call"
  | "seller_document"
  | "public_record"
  | "lender";

export type ClaimValue = number | string | boolean | null;

export interface Claim {
  readonly id: string;
  readonly propertyId: PropertyId;
  /** What the claim is about, e.g. "income.noiTrailing12" or "roof.ageYears". */
  readonly subject: string;
  readonly value: ClaimValue;
  /** Real-world unit as stated by the source, e.g. "USD/SF/month NNN". Null if unitless. */
  readonly unit: string | null;
  readonly source: {
    readonly kind: SourceKind;
    /** Who said it: a character, firm or document name. */
    readonly name: string;
    readonly documentId: string | null;
  };
  /** The date the information describes. */
  readonly asOf: CalendarDate;
}

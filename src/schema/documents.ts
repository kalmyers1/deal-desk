/**
 * The shape of a document the player can read: an offering memorandum, a rent
 * roll, a report. Documents are pages of prose and tables, not lists of
 * statistics (SPEC section 9). The simulation writes them; screens and the
 * Excel export only ever receive copies of documents the player has been given.
 */
export type Cell = string | number | null;

export interface DocTable {
  readonly caption: string;
  readonly columns: readonly string[];
  readonly rows: readonly (readonly Cell[])[];
}

export interface DocSection {
  /** Used as the "page" when the post-mortem points back to a clue. */
  readonly heading: string;
  readonly paragraphs: readonly string[];
  readonly table: DocTable | null;
}

export type DocumentKind =
  | "teaser"
  | "offering-memorandum"
  | "rent-roll"
  | "t12"
  | "tax-bill"
  | "loan-quote"
  | "tour-notes"
  | "call-notes"
  | "report"
  | "letter"
  | "closing-statement";

export interface GameDocument {
  readonly id: string;
  readonly title: string;
  readonly from: string;
  readonly kind: DocumentKind;
  readonly sections: readonly DocSection[];
}

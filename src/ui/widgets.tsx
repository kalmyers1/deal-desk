/** Small shared pieces of the screens. */
import { useState } from "react";
import type { ReactNode } from "react";
import type { DocTable, GameDocument } from "../schema/documents";
import { figure } from "../schema/figures";

export function Panel({ title, children, note }: { title: string; children: ReactNode; note?: string }) {
  return (
    <section className="panel" aria-label={title}>
      <h3>{title}</h3>
      {note ? <p className="note">{note}</p> : null}
      {children}
    </section>
  );
}

/** A small status mark. The word carries the meaning; the color repeats it. */
export function Chip({ tone, children }: { tone: "done" | "open" | "locked" | "wait" | "risk" | "info"; children: ReactNode }) {
  return <span className={`chip chip-${tone}`}>{children}</span>;
}

/** A cell value from a document: numbers with separators and right-aligned, everything else as written. Amounts are dollars unless the column says otherwise. */
function cellText(cell: string | number | null): string {
  if (cell === null) return "";
  if (typeof cell === "string") return cell;
  return cell.toLocaleString("en-US", Number.isInteger(cell) ? {} : { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function TableView({ table }: { table: DocTable }) {
  return (
    <div className="scroll">
      <table>
        <caption>{table.caption}</caption>
        <thead>
          <tr>
            {table.columns.map((c, i) => (
              <th key={i} scope="col">
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {table.rows.map((row, r) => (
            <tr key={r}>
              {row.map((cell, i) =>
                i === 0 ? (
                  <th key={i} scope="row">
                    {cellText(cell)}
                  </th>
                ) : (
                  <td key={i} className={typeof cell === "number" ? "num" : undefined}>
                    {cellText(cell)}
                  </td>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function DocumentView({ document, receivedOn }: { document: GameDocument; receivedOn: string }) {
  return (
    <article className="document" aria-label={document.title}>
      <h3>{document.title}</h3>
      <p className="note">
        From: {document.from}. Received {receivedOn}.
      </p>
      {document.sections.map((section) => (
        <section key={section.heading}>
          <h4>{section.heading}</h4>
          {section.paragraphs.map((p, i) => (
            <p key={i}>{p}</p>
          ))}
          {section.table ? <TableView table={section.table} /> : null}
        </section>
      ))}
    </article>
  );
}

/**
 * A button for anything that cannot be undone. The first press shows what is
 * being committed and what can be lost; only the second press acts.
 */
export function ConfirmButton({ label, confirmLabel, children, onConfirm, disabled }: { label: string; confirmLabel?: string; children: ReactNode; onConfirm: () => void; disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  if (!open) {
    return (
      <button type="button" disabled={disabled} onClick={() => setOpen(true)}>
        {label}
      </button>
    );
  }
  return (
    <div className="confirm" role="group" aria-label={`Confirm: ${label}`}>
      <div>{children}</div>
      <button
        type="button"
        className="primary"
        onClick={() => {
          setOpen(false);
          onConfirm();
        }}
      >
        {confirmLabel ?? `Yes: ${label.toLowerCase()}`}
      </button>
      <button type="button" onClick={() => setOpen(false)}>
        Cancel
      </button>
    </div>
  );
}

/** Marks a market figure with its status and whether it has been approved. Words, not color alone. */
export function FigureTag({ id }: { id: string }) {
  const record = figure(id);
  return (
    <span className={`tag tag-${record.status}`} title={`${record.measure}: ${record.sourceName ?? "no source"}. ${record.notes}`}>
      {record.status}
      {record.approval === "approved" ? "" : ", not yet approved"}
    </span>
  );
}

export function Row({ label, children, detail }: { label: string; children: ReactNode; detail?: string }) {
  return (
    <tr>
      <th scope="row">
        {label}
        {detail ? <div className="detail">{detail}</div> : null}
      </th>
      <td className="num">{children}</td>
    </tr>
  );
}

export function download(filename: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

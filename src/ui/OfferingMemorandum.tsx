/**
 * The offering memorandum, opened as its own document over the game, the way
 * a broker's PDF opens on top of whatever else you were doing.
 *
 * Every word and number comes from the memorandum document the player holds.
 * This file only lays it out: a cover, a contents list, pages and pictures.
 */
import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import type { GameDocument } from "../schema/documents";
import { PHOTO_NOTE } from "./photos";
import type { Photo } from "./photos";
import { TableView } from "./widgets";

/** The pictures go after this page. */
const PHOTOS_AFTER = "3. Property description";

export function OfferingMemorandum({
  document: doc,
  receivedOn,
  propertyName,
  address,
  photos,
  onClose,
}: {
  document: GameDocument;
  receivedOn: string;
  propertyName: string;
  address: string;
  photos: readonly Photo[];
  onClose: () => void;
}) {
  const pages = useRef<HTMLDivElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    closeButton.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const jump = (id: string) => pages.current?.querySelector(`[data-page="${id}"]`)?.scrollIntoView({ behavior: "smooth", block: "start" });
  const hero = photos[0];
  const contents = [{ id: "cover", label: "Cover" }, ...doc.sections.flatMap((s, i) => [{ id: `s${i}`, label: s.heading }, ...(s.heading === PHOTOS_AFTER && photos.length ? [{ id: "photos", label: "Photographs" }] : [])])];
  const total = contents.length;
  const pageOf = (id: string) => contents.findIndex((c) => c.id === id) + 1;

  // Drawn on the page itself, not inside the Deal Desk, so it covers the whole window.
  return createPortal(
    <div className="om" role="dialog" aria-modal="true" aria-label={doc.title}>
      <header className="om-bar">
        <div>
          <strong>{doc.title}</strong>
          <span className="detail">
            From {doc.from}. Received {receivedOn}.
          </span>
        </div>
        <button type="button" ref={closeButton} className="primary" onClick={onClose}>
          Close the memorandum
        </button>
      </header>
      <div className="om-body">
        <nav className="om-contents" aria-label="Contents">
          <h4>Contents</h4>
          <ol>
            {contents.map((c) => (
              <li key={c.id}>
                <button type="button" className="link" onClick={() => jump(c.id)}>
                  {c.label}
                </button>
              </li>
            ))}
          </ol>
        </nav>
        <div className="om-pages" ref={pages}>
          <section className="om-page om-cover" data-page="cover">
            {hero ? <img src={hero.src} alt={`${propertyName}: ${hero.caption.toLowerCase()} (illustration)`} /> : null}
            <div className="om-cover-text">
              <p className="om-kicker">Offering memorandum</p>
              <h2>{propertyName}</h2>
              <p>{address}</p>
              <p className="om-broker">Offered by {doc.from}</p>
              <p className="om-stamp">Confidential</p>
            </div>
            <footer>
              <span>{PHOTO_NOTE}</span>
              <span>1 of {total}</span>
            </footer>
          </section>
          {doc.sections.map((section, i) => {
            const number = pageOf(`s${i}`);
            const withPhotos = section.heading === PHOTOS_AFTER && photos.length > 0;
            return (
              <div key={section.heading}>
                <section className="om-page" data-page={`s${i}`}>
                  <p className="om-running">{propertyName}</p>
                  <h3>{section.heading}</h3>
                  {section.paragraphs.map((p, k) => (
                    <p key={k}>{p}</p>
                  ))}
                  {section.table ? <TableView table={section.table} /> : null}
                  <footer>
                    <span>{doc.from}</span>
                    <span>
                      {number} of {total}
                    </span>
                  </footer>
                </section>
                {withPhotos ? (
                  <section className="om-page" data-page="photos">
                    <p className="om-running">{propertyName}</p>
                    <h3>Photographs</h3>
                    <div className="om-photos">
                      {photos.map((photo) => (
                        <figure key={photo.src}>
                          <img src={photo.src} alt={`${photo.caption} (illustration)`} loading="lazy" />
                          <figcaption>{photo.caption}</figcaption>
                        </figure>
                      ))}
                    </div>
                    <p className="om-fine">{PHOTO_NOTE}</p>
                    <footer>
                      <span>{doc.from}</span>
                      <span>
                        {number + 1} of {total}
                      </span>
                    </footer>
                  </section>
                ) : null}
              </div>
            );
          })}
        </div>
      </div>
    </div>,
    document.body,
  );
}

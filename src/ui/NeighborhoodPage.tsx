/**
 * The neighborhood: a 3D model you can fly around, with the listed building in it.
 *
 * The streets and buildings are generated scenery, not a map of Salt Lake
 * City, and the page says so. The listed building shows only what the game's
 * view says the player knows. In this step that is its name and its stage, so
 * the building is a plain shape.
 *
 * 3D can fail to start (an old browser, a blocked graphics driver), so the
 * list of deals below the scene always works and has everything the scene has.
 */
import { useEffect, useRef, useState } from "react";
import type { GameView } from "../game";
import { usd } from "./format";
import { buildLayout } from "./scene/layout";
import type { Quality, SceneHandle, ViewName } from "./scene/scene";

/** Fixes the scenery. It has nothing to do with the game's seed: the neighborhood is the same in every game. */
const SCENERY_SEED = 20270101;
const QUALITY_KEY = "deal-desk.scene-quality";
const VIEWS: readonly { name: ViewName; label: string }[] = [
  { name: "street", label: "Street" },
  { name: "block", label: "Block" },
  { name: "city", label: "City" },
];

function savedQuality(): Quality {
  try {
    return window.localStorage.getItem(QUALITY_KEY) === "light" ? "light" : "full";
  } catch {
    return "full";
  }
}

export function NeighborhoodPage({ view, onOpen }: { view: GameView; onOpen: () => void }) {
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const label = useRef<HTMLButtonElement | null>(null);
  const handle = useRef<SceneHandle | null>(null);
  const open = useRef(onOpen);
  const [status, setStatus] = useState<"loading" | "ready" | "failed">("loading");
  const [quality, setQuality] = useState<Quality>(savedQuality);
  const [speed, setSpeed] = useState<number | null>(null);
  const { name } = view.listing;

  useEffect(() => {
    open.current = onOpen;
  }, [onOpen]);

  useEffect(() => {
    let cancelled = false;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onCalm = () => handle.current?.setCalm(calm.matches);
    // The 3D code is large, so it is loaded only when this page is opened.
    void import("./scene/scene")
      .then(({ createScene }) => {
        if (cancelled || !canvas.current || !label.current) return;
        handle.current = createScene({
          canvas: canvas.current,
          label: label.current,
          layout: buildLayout(SCENERY_SEED),
          quality: savedQuality(),
          calm: calm.matches,
          onPick: () => open.current(),
          onFrameRate: (frames) => {
            if (!cancelled && frames !== null) setSpeed(frames);
          },
        });
        calm.addEventListener("change", onCalm);
        setStatus("ready");
      })
      .catch(() => {
        if (!cancelled) setStatus("failed");
      });
    return () => {
      cancelled = true;
      calm.removeEventListener("change", onCalm);
      handle.current?.dispose();
      handle.current = null;
    };
  }, []);

  const chooseQuality = (next: Quality) => {
    setQuality(next);
    setSpeed(null);
    handle.current?.setQuality(next);
    try {
      window.localStorage.setItem(QUALITY_KEY, next);
    } catch {
      // Storage can be blocked. The choice then lasts until the page is closed.
    }
  };

  return (
    <div className="neighborhood">
      <section aria-label="Neighborhood">
        <div className="scene" data-state={status}>
          <canvas ref={canvas} aria-label={`3D model of a generated neighborhood. ${name} is marked in it.`} />
          <button ref={label} type="button" className="scene-tag" hidden={status !== "ready"} onClick={onOpen}>
            <strong>{name}</strong>: {view.stage}
            <span className="detail">Open the deal</span>
          </button>
          {status === "ready" ? (
            <div className="scene-controls">
              <div role="group" aria-label="Camera">
                {VIEWS.map((v) => (
                  <button key={v.name} type="button" onClick={() => handle.current?.setView(v.name)}>
                    {v.label}
                  </button>
                ))}
              </div>
              <label>
                Detail{" "}
                <select name="sceneQuality" value={quality} onChange={(e) => chooseQuality(e.target.value === "light" ? "light" : "full")}>
                  <option value="full">Full: shadows and traffic</option>
                  <option value="light">Light: faster, nothing moves</option>
                </select>
              </label>
              <span className="scene-speed" data-testid="scene-speed">
                {speed === null ? "Speed: move the camera to measure" : `Speed: ${speed} frames a second`}
              </span>
            </div>
          ) : null}
        </div>
        <p className="note" role="status">
          {status === "loading"
            ? "Loading the neighborhood."
            : status === "ready"
              ? "Drag to turn, scroll to zoom, right-drag to slide. The streets and buildings are generated scenery, not a map of Salt Lake City, and the traffic means nothing. Only the marked building is part of the game, and it is fictional."
              : "3D could not start in this browser. Use the list: it has everything the neighborhood has."}
        </p>
      </section>
      <section aria-label="Listed deals">
        <h2>Listed deals</h2>
        <table>
          <thead>
            <tr>
              <th scope="col">Property</th>
              <th scope="col">Type</th>
              <th scope="col" className="num">
                Units
              </th>
              <th scope="col" className="num">
                Asking
              </th>
              <th scope="col">Stage</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row">
                <button type="button" className="link" onClick={onOpen}>
                  {name}
                </button>
                <div className="detail">{view.listing.address}</div>
              </th>
              <td>Apartments</td>
              <td className="num">{view.listing.units ?? ""}</td>
              <td className="num">{view.listing.askingPrice ? usd(view.listing.askingPrice) : ""}</td>
              <td>{view.stage}</td>
            </tr>
          </tbody>
        </table>
        <p className="note">One deal is listed in this phase. Comps, development sites, filters and overlays arrive with the living market in Phase 3.</p>
      </section>
    </div>
  );
}

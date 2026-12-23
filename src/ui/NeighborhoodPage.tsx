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
import { storyPoints } from "./scene/story";
import { subjectLegend, subjectState } from "./scene/subject";
import type { SubjectState } from "./scene/subject";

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

/** The slowest the scene may run before it gives up shadows and traffic by itself. */
const SPEED_FLOOR = 30;

export function NeighborhoodPage({ view, onOpen }: { view: GameView; onOpen: () => void }) {
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const label = useRef<HTMLButtonElement | null>(null);
  const handle = useRef<SceneHandle | null>(null);
  const open = useRef(onOpen);
  const [status, setStatus] = useState<"loading" | "ready" | "failed">("loading");
  const [quality, setQuality] = useState<Quality>(savedQuality);
  const [speed, setSpeed] = useState<number | null>(null);
  const [switched, setSwitched] = useState(false);
  const slowReadings = useRef(0);
  /** True once the player picks Full by hand: their choice then stands, however slow the scene runs. */
  const choseFull = useRef(false);
  const qualityNow = useRef<Quality>(savedQuality());
  const { name } = view.listing;
  // What the building may show, as text. It changes only when the player learns something or the deal moves.
  // The replay: null means today. Any other number is a stop on the way here.
  const story = storyPoints(view);
  const [at, setAt] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const lastStop = story.length - 1;
  const stopIndex = at === null || at > lastStop ? lastStop : at;
  const stopShown = story[stopIndex]!;
  const looking = at !== null && stopIndex < lastStop;
  const subjectKey = JSON.stringify(looking ? stopShown.state : subjectState(view));
  const subject = useRef(subjectKey);
  const legend = subjectLegend(JSON.parse(subjectKey) as SubjectState);

  useEffect(() => {
    subject.current = subjectKey;
    handle.current?.setSubject(JSON.parse(subjectKey) as SubjectState);
  }, [subjectKey]);

  useEffect(() => {
    if (!playing) return;
    const timer = window.setInterval(() => {
      setAt((now) => {
        const next = (now ?? 0) + 1;
        if (next >= lastStop) {
          setPlaying(false);
          return null;
        }
        return next;
      });
    }, 700);
    return () => window.clearInterval(timer);
  }, [playing, lastStop]);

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
          subject: JSON.parse(subject.current) as SubjectState,
          calm: calm.matches,
          onPick: () => open.current(),
          onFrameRate: (frames) => {
            if (cancelled || frames === null) return;
            setSpeed(frames);
            // Three slow readings in a row on Full: drop to Light without being asked. The choice is not saved, so Full is tried again next time.
            // A hidden window draws slowly whatever the PC can do, so those readings do not count.
            if (document.hidden) {
              slowReadings.current = 0;
              return;
            }
            slowReadings.current = frames < SPEED_FLOOR ? slowReadings.current + 1 : 0;
            if (slowReadings.current >= 3 && qualityNow.current === "full" && !choseFull.current) {
              slowReadings.current = 0;
              qualityNow.current = "light";
              handle.current?.setQuality("light");
              setQuality("light");
              setSpeed(null);
              setSwitched(true);
            }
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
    qualityNow.current = next;
    choseFull.current = next === "full";
    slowReadings.current = 0;
    setSwitched(false);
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
            <strong>{name}</strong>: {looking ? stopShown.label : view.stage}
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
                {speed !== null ? `Speed: ${speed} frames a second` : quality === "light" ? "Speed: drawn only when you move the camera" : "Speed: move the camera to measure"}
              </span>
            </div>
          ) : null}
        </div>
        {status === "ready" && story.length > 2 ? (
          <div className="replay" data-looking={looking}>
            <div className="replay-head">
              <span className="eyebrow">{looking ? "Looking back" : "The deal so far"}</span>
              <strong data-testid="replay-label">{stopShown.label}</strong>
              <span>{stopShown.date}</span>
              <span>
                Cash <strong>{usd(stopShown.cash)}</strong>
              </span>
              <span className="replay-buttons">
                <button
                  type="button"
                  onClick={() => {
                    setAt(0);
                    setPlaying(true);
                  }}
                  disabled={playing}
                >
                  Replay from the start
                </button>
                {playing ? (
                  <button type="button" onClick={() => setPlaying(false)}>
                    Pause
                  </button>
                ) : null}
                {looking ? (
                  <button
                    type="button"
                    className="primary"
                    onClick={() => {
                      setPlaying(false);
                      setAt(null);
                    }}
                  >
                    Back to today
                  </button>
                ) : null}
              </span>
            </div>
            <input
              type="range"
              name="replay"
              aria-label="Step through the deal, from the listing to today"
              aria-valuetext={`${stopShown.label}, ${stopShown.date}`}
              min={0}
              max={lastStop}
              step={1}
              value={stopIndex}
              onChange={(e) => {
                setPlaying(false);
                setAt(Number(e.target.value) >= lastStop ? null : Number(e.target.value));
              }}
            />
            <p className="replay-detail">
              {stopShown.detail} {looking ? "The building shows what you had been told by that day. Nothing in the game changes while you look back." : ""}
            </p>
          </div>
        ) : null}
        <p className="note" role="status">
          {status === "loading"
            ? "Loading the neighborhood."
            : status === "ready"
              ? "Drag to turn, scroll to zoom, right-drag to slide. The streets and buildings are generated scenery, not a map of Salt Lake City, and the traffic means nothing. Only the marked building is part of the game, and it is fictional."
              : "3D could not start in this browser. Use the list: it has everything the neighborhood has."}
        </p>
        {switched ? (
          <p className="notice" role="status">
            Switched to Light detail because the scene stayed under {SPEED_FLOOR} frames a second. You can choose Full again in the Detail menu.
          </p>
        ) : null}
        {status === "ready" ? (
          <ul className="legend" aria-label="What the marked building shows">
            <li>The board shows the stage of the deal. The building's shape is scenery.</li>
            {legend.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        ) : null}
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

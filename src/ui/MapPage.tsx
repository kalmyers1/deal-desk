/**
 * The map: one pin in Phase 2. Tiles come from OpenFreeMap, which needs no
 * key but promises no uptime, so the deal list beside the map always works
 * and the page says so plainly when the map cannot load.
 */
import { useEffect, useRef, useState } from "react";
import type { GameView } from "../game";
import { usd } from "./format";

const STYLE_URL = "https://tiles.openfreemap.org/styles/positron";

export function MapPage({ view, onOpen }: { view: GameView; onOpen: () => void }) {
  const container = useRef<HTMLDivElement | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "failed">("loading");
  // "ready" means the style arrived. "drawn" means the background has actually been painted, which is a separate step.
  const [drawn, setDrawn] = useState<"waiting" | "yes" | "slow">("waiting");
  const { lat, lng, name } = view.listing;

  useEffect(() => {
    let cancelled = false;
    let remove: (() => void) | null = null;
    const timeout = window.setTimeout(() => {
      if (!cancelled) setStatus((s) => (s === "loading" ? "failed" : s));
    }, 8000);
    // MapLibre draws tiles in a web worker, which it loads as a separate file. Under Vite it cannot find
    // that file by itself (the map then stays blank), so the address is handed to it here.
    void Promise.all([import("maplibre-gl"), import("maplibre-gl/dist/maplibre-gl-worker.mjs?url"), import("maplibre-gl/dist/maplibre-gl.css")])
      .then(([maplibre, worker]) => {
        if (cancelled || !container.current) return;
        maplibre.setWorkerUrl(worker.default);
        const map = new maplibre.Map({ container: container.current, style: STYLE_URL, center: [lng, lat], zoom: 13, attributionControl: { compact: true } });
        remove = () => map.remove();
        map.addControl(new maplibre.NavigationControl(), "top-right");
        map.on("load", () => {
          if (cancelled) return;
          new maplibre.Marker({ color: "#1c2126" }).setLngLat([lng, lat]).setPopup(new maplibre.Popup().setText(`${name} (fictional, location approximate)`)).addTo(map);
          setStatus("ready");
          window.setTimeout(() => {
            if (!cancelled) setDrawn((d) => (d === "waiting" ? "slow" : d));
          }, 10000);
        });
        map.once("idle", () => {
          if (!cancelled) setDrawn("yes");
        });
        map.on("error", () => {
          if (!cancelled) setStatus((s) => (s === "ready" ? s : "failed"));
        });
      })
      .catch(() => {
        if (!cancelled) setStatus("failed");
      });
    return () => {
      cancelled = true;
      window.clearTimeout(timeout);
      remove?.();
    };
  }, [lat, lng, name]);

  return (
    <div className="map-layout">
      <section aria-label="Listed deals">
        <h2>Listed deals</h2>
        <table>
          <thead>
            <tr>
              <th scope="col">Property</th>
              <th scope="col">Type</th>
              <th scope="col" className="num">Units</th>
              <th scope="col" className="num">Asking</th>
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
        <p className="note">One deal is listed in this phase. Comps, development sites, filters and overlays arrive with the living market in Phase 3. The building is fictional and the pin marks the neighborhood, not an address.</p>
      </section>
      <section aria-label="Map">
        <div ref={container} className="map" data-drawn={drawn} role="application" aria-label={`Map of Salt Lake City with a pin for ${name}`} />
        <p className="note" role="status">
          {status === "loading" ? "Loading the map." : status === "ready" ? `Map tiles: OpenFreeMap, OpenStreetMap contributors.${drawn === "slow" ? " The background has not finished drawing. The pin and the list still work." : ""}` : "The map could not be loaded (the tile service is unreachable). Use the list: it has everything the map has."}
        </p>
      </section>
    </div>
  );
}

"use client";
// A still map of a route: tiles as plain images, the line over them, the credit always readable.
import { useEffect, useState } from "react";
import { creditCorner, mapHeight, mapView, type Point } from "@/lib/routeMap";
import "./route_map.css";

export function RouteMap({ points, label }: { points: Point[]; label: string }) {
  const [box, setBox] = useState<HTMLDivElement | null>(null);
  const [width, setWidth] = useState(0);
  // Tiles that didn't come (offline, refused): hidden, leaving the plain ground and the line.
  const [failed, setFailed] = useState<ReadonlySet<string>>(new Set());
  useEffect(() => {
    if (!box) return;
    const measure = () => setWidth(box.clientWidth || 360);
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const watch = new ResizeObserver(measure);
    watch.observe(box);
    return () => watch.disconnect();
  }, [box]);

  const view = width ? mapView(points, width, mapHeight, window.devicePixelRatio > 1.25) : null;
  const d = view?.line.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join("");
  const [sx, sy] = view?.line[0] ?? [0, 0];
  const [fx, fy] = view?.line[view.line.length - 1] ?? [0, 0];
  return (
    <div className="route-map" ref={setBox}>
      <div className="route-picture" role="img" aria-label={label}>
        {view && (
          <>
            <div className="route-tiles">
              {view.tiles.map((t) => (
                // eslint-disable-next-line @next/next/no-img-element -- map tiles: not for the image optimiser.
                <img
                  key={t.key}
                  src={t.url}
                  alt=""
                  // OpenStreetMap asks for a Referer: the site's origin only, never the page's address.
                  referrerPolicy="strict-origin"
                  decoding="async"
                  draggable={false}
                  style={{ left: t.left, top: t.top, width: t.width, height: t.height, visibility: failed.has(t.key) ? "hidden" : undefined }}
                  onError={() => setFailed((f) => new Set(f).add(t.key))}
                />
              ))}
            </div>
            <svg width={width} height={mapHeight} aria-hidden="true">
              <path className="route-glow" d={d} />
              <path className="route-case" d={d} />
              <path className="route-line" d={d} />
              <circle className="route-start" cx={sx} cy={sy} r="8" />
              <circle className="route-finish" cx={fx} cy={fy} r="10" />
              {/* The 12 px flag, as the app draws it. */}
              <path className="route-flag" d="M14.4 6L14 4H5v17h2v-7h5.6l.4 2h7V6z" transform={`translate(${(fx - 6).toFixed(1)} ${(fy - 6).toFixed(1)}) scale(0.5)`} />
            </svg>
          </>
        )}
      </div>
      <a className={`route-credit ${view ? creditCorner(view.line, width, mapHeight) : "bottom-right"}`} href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">
        © OpenStreetMap contributors
      </a>
    </div>
  );
}

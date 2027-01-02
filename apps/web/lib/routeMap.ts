// A recorded workout's route as a still map (web mercator), and its numbers in the app's words
// (apps/mobile/lib/domain/models/workout_route.dart). Only the saved path is drawn: nothing is added to it
// or trimmed from it here, so ends the author hid stay hidden.
import { decodeRoutePath } from "@stall10/shared";

/** One place for the tile server: the public OpenStreetMap one, as the app uses. */
export const tileHost = "https://tile.openstreetmap.org";
export const mapHeight = 160;
/** The app's post map: 28 px round the route, never closer than zoom 17; OpenStreetMap stops at 19. */
const padding = 28;
const maxFitZoom = 17;
const maxTileZoom = 19;
const maxLat = 85.05112878;

export type Point = [lat: number, lng: number];

export interface RouteData {
  points: Point[];
  elevationGainM?: number;
}

/** The route on a post's document, read as untrusted; null when there is nothing to draw. */
export function routeOf(doc: unknown): RouteData | null {
  return storedRouteOf((doc as { workout?: { route?: unknown } } | undefined)?.workout?.route);
}

/** A stored route (the route document, or the one inside a post), read as untrusted. */
export function storedRouteOf(stored: unknown): RouteData | null {
  const route = stored as { path?: unknown; elevationGainM?: unknown } | null | undefined;
  if (typeof route?.path !== "string") return null;
  const points = decodeRoutePath(route.path);
  if (!points || points.length < 2) return null;
  const gain = route.elevationGainM;
  return { points, ...(typeof gain === "number" && Number.isFinite(gain) && { elevationGainM: gain }) };
}

export interface Tile {
  key: string;
  url: string;
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface MapView {
  zoom: number;
  tileZoom: number;
  tiles: Tile[];
  /** The route in the map's own pixels. */
  line: [number, number][];
}

/** A point on the world map, 0 to 1 each way. */
function project([lat, lng]: Point): [number, number] {
  const r = (Math.max(-maxLat, Math.min(maxLat, lat)) * Math.PI) / 180;
  return [(lng + 180) / 360, (1 - Math.asinh(Math.tan(r)) / Math.PI) / 2];
}

/** The whole route in a [width] by [height] box, with the tiles under it. [sharp]: a high-density screen. */
export function mapView(points: Point[], width: number, height: number, sharp: boolean): MapView {
  // Carry the longitude on past ±180, so a route over the date line stays one short line.
  let last = points[0]![1];
  const world = points.map(([lat, lng]) => {
    last = lng + Math.round((last - lng) / 360) * 360;
    return project([lat, last]);
  });
  const xs = world.map((p) => p[0]);
  const ys = world.map((p) => p[1]);
  const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const fit = Math.min((width - 2 * padding) / (256 * (maxX - minX)), (height - 2 * padding) / (256 * (maxY - minY)));
  const zoom = Math.max(0, Math.min(maxFitZoom, Math.log2(fit)));
  const size = 256 * 2 ** zoom;
  const left = ((minX + maxX) / 2) * size - width / 2;
  const top = ((minY + maxY) / 2) * size - height / 2;

  // Rounded up, so a tile is only ever shrunk: at most 256 px wide, or 128 on a high-density screen.
  const tileZoom = Math.max(0, Math.min(maxTileZoom, Math.ceil(zoom) + (sharp ? 1 : 0)));
  const count = 2 ** tileZoom;
  const side = size / count;
  const tiles: Tile[] = [];
  for (let tx = Math.floor(left / side); tx * side < left + width; tx++) {
    for (let ty = Math.max(0, Math.floor(top / side)); ty < count && ty * side < top + height; ty++) {
      // Whole-pixel edges shared with the neighbour, so no seams show.
      const x = Math.round(tx * side - left);
      const y = Math.round(ty * side - top);
      tiles.push({
        key: `${tileZoom}/${tx}/${ty}`,
        url: `${tileHost}/${tileZoom}/${((tx % count) + count) % count}/${ty}.png`,
        left: x,
        top: y,
        width: Math.round((tx + 1) * side - left) - x,
        height: Math.round((ty + 1) * side - top) - y,
      });
    }
  }
  return { zoom, tileZoom, tiles, line: world.map(([x, y]) => [x * size - left, y * size - top]) };
}

/** The credit's size and distance from the edges, and the reach of an end marker. */
const credit = { width: 196, height: 20, inset: 4 };
const marker = 12;
export type Corner = "bottom-right" | "top-right" | "bottom-left" | "top-left";

/** Bottom right, unless the start or finish would be under the credit there; then the first corner clear of both. */
export function creditCorner(line: [number, number][], width: number, height: number): Corner {
  const ends = [line[0]!, line[line.length - 1]!];
  const clear = (corner: Corner) => {
    const left = corner.endsWith("right") ? width - credit.inset - credit.width : credit.inset;
    const top = corner.startsWith("bottom") ? height - credit.inset - credit.height : credit.inset;
    return ends.every(([x, y]) => x + marker <= left || x - marker >= left + credit.width || y + marker <= top || y - marker >= top + credit.height);
  };
  return (["bottom-right", "top-right", "bottom-left", "top-left"] as const).find(clear) ?? "bottom-right";
}

export type DistanceUnit = "mi" | "km";
const metres: Record<DistanceUnit, number> = { mi: 1609.344, km: 1000 };

/** Miles where roads are measured in miles (US, UK, Liberia, Myanmar), as the app; kilometres elsewhere. */
export function unitFor(language: string | undefined): DistanceUnit {
  try {
    return ["US", "GB", "LR", "MM"].includes(new Intl.Locale(language ?? "").region ?? "") ? "mi" : "km";
  } catch {
    return "km";
  }
}

export function formatClock(seconds: number): string {
  const s = Math.floor(seconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const two = (n: number) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${two(m)}:${two(s % 60)}` : `${m}:${two(s % 60)}`;
}

export function formatDistance(meters: number, unit: DistanceUnit): string {
  const v = meters / metres[unit];
  const text = v >= 100 ? v.toFixed(0) : v.toFixed(2).replace(/\.?0+$/, "");
  return `${text} ${unit}`;
}

function formatPace(seconds: number, meters: number, unit: DistanceUnit): string | null {
  if (meters < 10 || seconds <= 0) return null;
  const per = Math.round((seconds * metres[unit]) / meters);
  return per >= 6000 ? null : `${formatClock(per)} /${unit}`;
}

function formatSpeed(seconds: number, meters: number, unit: DistanceUnit): string | null {
  if (meters < 10 || seconds <= 0) return null;
  return `${(meters / metres[unit] / (seconds / 3600)).toFixed(1)} ${unit === "mi" ? "mph" : "km/h"}`;
}

export interface RecordedNumbers {
  activity?: string;
  durationSeconds: number;
  distanceKm?: number;
  effort?: number;
}

/** What the app's post shows under a recorded workout, in its order and words. */
export function workoutStats(w: RecordedNumbers, unit: DistanceUnit, elevationGainM?: number): Array<[label: string, value: string]> {
  const meters = w.distanceKm === undefined ? undefined : w.distanceKm * 1000;
  const out: Array<[string, string]> = [];
  if (meters !== undefined) out.push(["Distance", formatDistance(meters, unit)]);
  out.push(["Time", formatClock(w.durationSeconds)]);
  const speed = meters !== undefined && w.activity === "ride" ? formatSpeed(w.durationSeconds, meters, unit) : null;
  if (speed) out.push(["Speed", speed]);
  const pace = meters !== undefined && ["run", "walk", "hike"].includes(w.activity ?? "") ? formatPace(w.durationSeconds, meters, unit) : null;
  if (pace) out.push(["Pace", pace]);
  if (elevationGainM !== undefined && elevationGainM >= 1) {
    out.push(["Elev gain", unit === "mi" ? `${Math.round(elevationGainM * 3.28084)} ft` : `${Math.round(elevationGainM)} m`]);
  }
  if (w.effort) out.push(["Effort", `${w.effort}/10`]);
  return out;
}

/** "Map of a 3.1 mi run": what it is, never where. */
export function mapLabel(w: RecordedNumbers, unit: DistanceUnit): string {
  const noun = ["run", "ride", "walk", "hike"].includes(w.activity ?? "") ? w.activity! : "workout";
  if (w.distanceKm === undefined) return `Map of a ${noun}`;
  const distance = formatDistance(w.distanceKm * 1000, unit);
  // "an 8 km run", "an 11 km run", "an 18.2 mi ride".
  return `Map of ${/^(8\d*|11|18)(\D|$)/.test(distance) ? "an" : "a"} ${distance} ${noun}`;
}

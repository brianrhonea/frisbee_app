import { describe, expect, it } from "vitest";
import { creditCorner, mapLabel, mapView, type Point, routeOf, unitFor, workoutStats } from "@/lib/routeMap";

const box = (points: Point[], w = 360, sharp = false) => mapView(points, w, 160, sharp);
const inside = (line: [number, number][], w = 360) =>
  line.forEach(([x, y]) => {
    expect(x).toBeGreaterThanOrEqual(27.9);
    expect(x).toBeLessThanOrEqual(w - 27.9);
    expect(y).toBeGreaterThanOrEqual(27.9);
    expect(y).toBeLessThanOrEqual(132.1);
  });

describe("the route on a post", () => {
  // Google's own example path.
  const path = "_p~iF~ps|U_ulLnnqC_mqNvxq`@";
  const doc = (route: unknown) => ({ workout: { route } });

  it("is the saved path, decoded with the shared code", () => {
    expect(routeOf(doc({ path, elevationGainM: 12 }))).toEqual({
      points: [
        [38.5, -120.2],
        [40.7, -120.95],
        [43.252, -126.453],
      ],
      elevationGainM: 12,
    });
  });

  it("is nothing when missing, broken, or a single point", () => {
    for (const bad of [undefined, {}, doc(undefined), doc({ path: "" }), doc({ path: 7 }), doc({ path: "~~~" }), doc({ path: "_p~iF~ps|U" }), doc({ path: "not a path \u0001" })]) {
      expect(routeOf(bad)).toBeNull();
    }
  });
});

describe("the still map", () => {
  it("holds the whole route, 28 px in", () => {
    const v = box([[39.69, -104.975], [39.71, -104.965]]);
    inside(v.line);
    expect(v.zoom).toBeGreaterThan(10);
    expect(v.zoom).toBeLessThanOrEqual(17);
  });

  it("stops at zoom 17 for a very short route", () => {
    const v = box([[39.7, -104.97], [39.700001, -104.970001]]);
    expect(v.zoom).toBe(17);
    inside(v.line);
    expect(box([[39.7, -104.97], [39.7, -104.97]]).zoom).toBe(17);
  });

  it("zooms out for a very long one, with tiles only where there is world", () => {
    const v = box([[-60, -170], [70, 170]], 1000);
    expect(v.zoom).toBeGreaterThanOrEqual(0);
    for (const t of v.tiles) {
      const [, z, x, y] = /(\d+)\/(\d+)\/(\d+)\.png$/.exec(t.url)!;
      expect(Number(x)).toBeLessThan(2 ** Number(z));
      expect(Number(y)).toBeLessThan(2 ** Number(z));
    }
  });

  it("keeps a route over the date line in one short piece, with tiles from both sides", () => {
    const v = box([[-16.8, 179.99], [-16.8, -179.99]]);
    inside(v.line);
    expect(v.zoom).toBeGreaterThan(10);
    const columns = v.tiles.map((t) => Number(t.url.split("/").at(-2)));
    expect(columns).toContain(0);
    expect(columns).toContain(2 ** v.tileZoom - 1);
  });

  it("never stretches a tile, on any screen", () => {
    for (const points of [[[39.69, -104.975], [39.71, -104.965]], [[39.7, -104.97], [39.703, -104.97]], [[-60, -170], [70, 170]]] as Point[][]) {
      for (const dpr of [1, 2, 3]) {
        for (const t of box(points, 800, dpr > 1.25).tiles) expect(t.width * Math.min(dpr, 2)).toBeLessThanOrEqual(257);
      }
    }
  });

  it("covers the box with tiles that meet exactly, one level deeper and half the size when sharp", () => {
    const points: Point[] = [[39.69, -104.975], [39.71, -104.965]];
    const plain = box(points);
    const sharp = box(points, 360, true);
    expect(sharp.tileZoom).toBe(plain.tileZoom + 1);
    expect(Math.abs(sharp.tiles[0]!.width * 2 - plain.tiles[0]!.width)).toBeLessThanOrEqual(2);
    for (const v of [plain, sharp]) {
      expect(Math.min(...v.tiles.map((t) => t.left))).toBeLessThanOrEqual(0);
      expect(Math.max(...v.tiles.map((t) => t.left + t.width))).toBeGreaterThanOrEqual(360);
      expect(Math.max(...v.tiles.map((t) => t.top + t.height))).toBeGreaterThanOrEqual(160);
      const edges = new Set(v.tiles.map((t) => t.left));
      for (const t of v.tiles) if (t.left + t.width < 360) expect(edges).toContain(t.left + t.width);
    }
    expect(plain.tiles[0]!.url).toMatch(/^https:\/\/tile\.openstreetmap\.org\/\d+\/\d+\/\d+\.png$/);
  });
});

describe("the credit", () => {
  it("sits bottom right, and moves only when it would cover an end", () => {
    expect(creditCorner([[40, 40], [100, 80]], 360, 160)).toBe("bottom-right");
    expect(creditCorner([[40, 40], [320, 132]], 360, 160)).toBe("top-right");
    expect(creditCorner([[330, 28], [320, 132]], 360, 160)).toBe("bottom-left");
  });
});

describe("the numbers, in the app's words", () => {
  const run = { activity: "run", durationSeconds: 1458, distanceKm: 3.56, effort: 7 };

  it("a run: distance, time, pace, climb, effort", () => {
    expect(workoutStats(run, "mi", 42)).toEqual([
      ["Distance", "2.21 mi"],
      ["Time", "24:18"],
      ["Pace", "10:59 /mi"],
      ["Elev gain", "138 ft"],
      ["Effort", "7/10"],
    ]);
  });

  it("a ride shows speed, not pace; no distance, no either; a small climb is left out", () => {
    expect(workoutStats({ activity: "ride", durationSeconds: 3723, distanceKm: 20 }, "km", 0.5)).toEqual([
      ["Distance", "20 km"],
      ["Time", "1:02:03"],
      ["Speed", "19.3 km/h"],
    ]);
    expect(workoutStats({ activity: "walk", durationSeconds: 65 }, "km")).toEqual([["Time", "1:05"]]);
    expect(workoutStats({ activity: "gym", durationSeconds: 600, distanceKm: 100.4 }, "km")).toEqual([["Distance", "100 km"], ["Time", "10:00"]]);
  });

  it("miles by region, as the app", () => {
    expect(["en-US", "en-GB", "my-MM", "en-LR"].map(unitFor)).toEqual(["mi", "mi", "mi", "mi"]);
    expect(["en", "de-DE", "en-CA", "", undefined].map(unitFor)).toEqual(["km", "km", "km", "km", "km"]);
  });

  it("the map's name says what, never where", () => {
    expect(mapLabel({ activity: "run", durationSeconds: 1, distanceKm: 4.98897 }, "mi")).toBe("Map of a 3.1 mi run");
    expect(mapLabel({ activity: "ride", durationSeconds: 1, distanceKm: 8 }, "km")).toBe("Map of an 8 km ride");
    expect(mapLabel({ activity: "hike", durationSeconds: 1, distanceKm: 11.5 }, "km")).toBe("Map of an 11.5 km hike");
    expect(mapLabel({ activity: "walk", durationSeconds: 1, distanceKm: 110 }, "km")).toBe("Map of a 110 km walk");
    expect(mapLabel({ activity: "other", durationSeconds: 1 }, "km")).toBe("Map of a workout");
  });
});

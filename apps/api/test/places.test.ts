// The place list behind "Near you": the lookups against a small made-up list (so each rule is pinned), then
// against the shipped GeoNames file (so the real names people write resolve as the contract says).
import { createHash } from "node:crypto";
import { readFileSync, statSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { placesMax } from "@stall10/shared";
import { describe, expect, it } from "vitest";
import { fold, milesBetween } from "../src/places/fold.js";
import { PlaceIndex, places, warmPlaces } from "../src/places/places.js";

describe("fold", () => {
  it("ignores accents, case and punctuation, and reads St. as Saint", () => {
    expect(fold("  MONTRÉAL ")).toBe("montreal");
    expect(fold("St. Louis")).toBe(fold("Saint Louis"));
    expect(fold("Washington, D.C.")).toBe("washington dc");
    expect(fold("Coeur d'Alene")).toBe("coeur dalene");
    expect(fold("Winston-Salem")).toBe("winston salem");
    expect(fold("Łódź")).toBe("lodz");
    // Half typed: still the start of "Stockton".
    expect(fold("st")).toBe("st");
    expect(fold("🥏🥏")).toBe("");
  });

  it("measures miles", () => {
    // Denver to Boulder is about 24 miles.
    expect(milesBetween(39.739, -104.985, 40.015, -105.271)).toBeGreaterThan(23);
    expect(milesBetween(39.739, -104.985, 40.015, -105.271)).toBeLessThan(26);
    expect(milesBetween(1, 2, 1, 2)).toBe(0);
  });
});

/** id, name, aliases, country, region, lat, lng, population, zips. */
const row = (...f: Array<string | number>) => f.join("\t");
const small = new PlaceIndex(
  [
    row("#C", "US", "USA", "United States"),
    row("#C", "CA", "CAN", "Canada"),
    row("#C", "CO", "COL", "Colombia"),
    row("#C", "GE", "GEO", "Georgia"),
    row("#A", "US.CO", "Colorado"),
    row("#A", "US.GA", "Georgia"),
    row("#A", "US.NY", "New York"),
    row("#A", "US.PA", "Pennsylvania"),
    row("#A", "CA.08", "Ontario"),
    row("1", "New York City", "New York", "US", "NY", 40.71, -74.01, 8000000, "10001"),
    row("2", "Aurora", "", "US", "CO", 39.73, -104.83, 380000, ""),
    row("3", "Aurora", "", "CA", "08", 44.0, -79.47, 60000, ""),
    row("4", "Franklin", "", "US", "GA", 33.28, -85.1, 50000, ""),
    row("5", "Franklin", "", "US", "PA", 41.4, -79.83, 10001, ""),
    row("6", "Athens", "", "US", "GA", 33.96, -83.38, 120000, ""),
    row("7", "Athens", "", "GE", "01", 41.0, 44.0, 20000, ""),
    row("8", "Denver", "", "US", "CO", 39.739, -104.985, 700000, "80205"),
    // Known only from ZIP codes: no population.
    row("taaa", "Denver", "", "US", "PA", 40.23, -76.14, "", "17517"),
    row("9", "Salem", "", "US", "PA", 40.0, -79.0, 24000, ""),
    row("tbbb", "Salem", "", "US", "NY", 43.17, -73.33, "", "12865"),
    row("tccc", "Mars", "", "US", "PA", 40.7, -80.01, "", "16046"),
    row("10", "Twin", "", "US", "CO", 39.0, -105.0, 9000, ""),
    row("11", "Twin", "", "US", "CO", 38.0, -105.0, 8000, ""),
    // Neighbours (about 14 miles apart) with another far off.
    row("12", "Border", "", "US", "CO", 37.0, -104.0, 100000, ""),
    row("13", "Border", "", "US", "GA", 37.2, -104.0, 90000, ""),
    row("14", "Border", "", "US", "PA", 41.0, -79.0, 15000, ""),
    // A neighbour, and a far one that is too big to pass over.
    row("15", "Pair", "", "US", "CO", 37.0, -103.0, 100000, ""),
    row("16", "Pair", "", "US", "GA", 37.2, -103.0, 90000, ""),
    row("17", "Pair", "", "US", "PA", 41.0, -78.0, 30000, ""),
    // Two of one label, far apart.
    row("18", "Echo", "", "US", "PA", 40.0, -75.0, 20000, "19001"),
    row("19", "Echo", "", "US", "PA", 41.0, -80.0, 6000, "19002"),
  ].join("\n"),
);
const label = (text: string) => small.resolve(text)?.label ?? null;

describe("resolving free text (made-up list)", () => {
  it("takes a state or country in any of the ways people write it", () => {
    for (const text of ["Aurora, CO", "Aurora, Colorado", "Aurora CO", "aurora co usa", "Aurora, CO, USA", "Aurora, CO USA", "AURORA, United States"]) {
      expect(label(text), text).toBe("Aurora, CO");
    }
    for (const text of ["Aurora, Canada", "Aurora, ON", "Aurora, Ontario, Canada", "Aurora ON"]) expect(label(text), text).toBe("Aurora, Canada");
  });

  it("reads two letters as a US state before a country, and leaves a two-way full name alone", () => {
    expect(label("Aurora, CO")).toBe("Aurora, CO");
    // "Georgia" is a state and a country, each with an Athens.
    expect(label("Athens, Georgia")).toBeNull();
    expect(label("Athens, GA")).toBe("Athens, GA");
    expect(label("Athens, GE")).toBe("Athens, Georgia");
  });

  it("without a state, resolves only a clear largest: five times the next", () => {
    expect(label("Aurora")).toBe("Aurora, CO");
    // 50,000 is under five times 10,001.
    expect(label("Franklin")).toBeNull();
    expect(label("Franklin, PA")).toBe("Franklin, PA");
  });

  it("never counts an unknown population as nobody", () => {
    expect(label("Denver")).toBe("Denver, CO");
    // 24,000 is under five times the 5,000 a ZIP code town may have.
    expect(label("Salem")).toBeNull();
    expect(label("Salem, NY")).toBe("Salem, NY");
  });

  it("leaves two of a name in one state alone", () => {
    expect(label("Twin, CO")).toBeNull();
  });

  it("compares with the next of the name more than 50 miles away, not a neighbour", () => {
    expect(label("Border")).toBe("Border, CO");
    expect(label("Pair")).toBeNull();
    expect(label("Pair, GA")).toBe("Pair, GA");
  });

  it("never repeats a label in a search, keeping the larger; the other still resolves and is found", () => {
    expect(small.search("echo")).toEqual([{ id: "18", label: "Echo, PA", detail: "United States" }]);
    expect(small.search("1900")).toEqual([{ id: "18", label: "Echo, PA", detail: "ZIP code 19001" }]);
    expect(small.search("19002")).toEqual([{ id: "19", label: "Echo, PA", detail: "ZIP code 19002" }]);
    expect(small.resolve("19002")?.id).toBe("19");
    expect(small.nearest(41.0, -80.0)?.id).toBe("19");
    expect(small.get("19")?.label).toBe("Echo, PA");
  });

  it("takes a ZIP code, alone or after the city", () => {
    expect(label("80205")).toBe("Denver, CO");
    expect(label("80205-1234")).toBe("Denver, CO");
    expect(label("Denver, CO 80205")).toBe("Denver, CO");
    expect(label("99999")).toBeNull();
    expect(label("8020")).toBeNull();
  });

  it("knows a state alone isn't a city", () => {
    expect(label("New York")).toBe("New York City, NY");
    expect(label("New York, NY")).toBe("New York City, NY");
    expect(label("Colorado")).toBeNull();
    expect(label("Georgia")).toBeNull();
  });

  it("guesses nothing from anything unclear", () => {
    for (const text of [
      "", "   ", ",", ", CO", "Aurora, Mordor", "Aurora, CO, USA, Earth, Sun", "Aurora, PA", "Nowhere", "🥏🥏", "Denver 🥏 Club",
      "123 Main St, Denver, CO", "x".repeat(101), `Aurora, ${"a".repeat(5000)}`, "co co co co co co co co co co co co co co co co co co co co",
      "__proto__", "constructor", "toString, CO",
    ]) {
      expect(label(text), JSON.stringify(text.slice(0, 40))).toBeNull();
    }
    for (const value of [undefined, null, 80205, {}, ["Denver"]]) expect(small.resolve(value)).toBeNull();
  });

  it("stays quick on words that read several ways", () => {
    const start = Date.now();
    for (const word of ["co ", "new york ", "colorado "]) expect(small.resolve(word.repeat(40).slice(0, 100))).toBeNull();
    expect(Date.now() - start).toBeLessThan(500);
  });
});

describe("the nearest city (made-up list)", () => {
  it("answers the city around a position, and null past 60 miles", () => {
    expect(small.nearest(39.74, -104.98)?.id).toBe("8");
    expect(small.nearest(0, -140)).toBeNull();
    // 70 miles north of the Denver in Pennsylvania.
    expect(small.nearest(42.0, -76.14)).toBeNull();
  });

  it("uses a ZIP code town only where no city is close", () => {
    expect(small.nearest(40.23, -76.14)?.id).toBe("taaa");
  });
});

describe("loading ahead", () => {
  const log = () => {
    const lines: Array<[string, string]> = [];
    return { lines, info: (_o: object, m: string) => void lines.push(["info", m]), error: (_o: object, m: string) => void lines.push(["error", m]) };
  };

  it("loads after the caller has carried on, and only logs a failure", async () => {
    const ok = log();
    warmPlaces(ok, () => small);
    expect(ok.lines).toEqual([]);
    const bad = log();
    warmPlaces(bad, () => {
      throw new Error("no file");
    });
    await new Promise((done) => setImmediate(done));
    expect(ok.lines).toEqual([["info", "place list loaded"]]);
    expect(bad.lines).toEqual([["error", "place list failed to load"]]);
  });
});

describe("the data file", () => {
  const file = readFileSync(new URL("../data/places.tsv.gz", import.meta.url));

  it("is the one ATTRIBUTION.txt records", () => {
    const attribution = readFileSync(new URL("../data/ATTRIBUTION.txt", import.meta.url), "utf8");
    expect(attribution).toContain(`${createHash("sha256").update(file).digest("hex")}  places.tsv.gz`);
    for (const input of ["cities5000.txt", "admin1CodesASCII.txt", "countryInfo.txt", "US.txt"]) {
      expect(attribution).toMatch(new RegExp(`[0-9a-f]{64}  ${input.replace(".", "\\.")}`));
    }
  });

  it("holds only well-formed rows", () => {
    const text = gunzipSync(file, { maxOutputLength: 16 * 1024 * 1024 }).toString("utf8");
    const name = /^[^\t\n|#]{1,80}$/;
    const bad = text
      .slice(0, -1)
      .split("\n")
      .filter((line) => {
        const f = line.split("\t");
        if (f[0] === "#C") return !(f.length === 4 && /^[A-Z]{2}$/.test(f[1]!) && /^[A-Z]{3}$/.test(f[2]!) && name.test(f[3]!));
        if (f[0] === "#A") return !(f.length === 3 && /^[A-Z]{2}\.[A-Za-z0-9]{1,8}$/.test(f[1]!) && name.test(f[2]!));
        const [id, label, aliases, cc, region, lat, lng, population, zips] = f;
        return !(
          f.length === 9 &&
          /^(\d{1,12}|t[0-9a-f]{12})$/.test(id!) &&
          name.test(label!) &&
          (aliases === "" || aliases!.split("|").every((a) => name.test(a))) &&
          /^[A-Z]{2}$/.test(cc!) &&
          /^[A-Za-z0-9]{0,8}$/.test(region!) &&
          Math.abs(Number(lat)) <= 90 &&
          Math.abs(Number(lng)) <= 180 &&
          /^\d{0,9}$/.test(population!) &&
          /^(\d{5}( \d{5})*)?$/.test(zips!)
        );
      });
    expect(bad.slice(0, 5)).toEqual([]);
    expect(/[\u0000-\u0008\u000b-\u001f\u007f]/.test(text)).toBe(false);
  });
});

describe("the shipped list", () => {
  const list = places();
  const of = (text: string) => list.resolve(text)?.label ?? null;

  it("is one small file of many places, with ids a request can carry", () => {
    expect(statSync(new URL("../data/places.tsv.gz", import.meta.url)).size).toBeLessThan(3 * 1024 * 1024);
    expect(list.size).toBeGreaterThan(80_000);
    for (const text of ["Denver, CO", "80302", "Nederland, CO", "Toronto, Canada"]) {
      const found = list.resolve(text)!;
      expect(found.id).toMatch(/^(\d+|t[0-9a-f]{12})$/);
      expect(list.get(found.id)).toEqual(found);
    }
    expect(list.get("nope")).toBeNull();
    expect(list.get("__proto__")).toBeNull();
  });

  it.each([
    ["Denver, CO", "Denver, CO"],
    ["Denver, Colorado", "Denver, CO"],
    ["Denver CO", "Denver, CO"],
    ["Denver, CO, USA", "Denver, CO"],
    ["Denver", "Denver, CO"],
    ["80205", "Denver, CO"],
    ["80302", "Boulder, CO"],
    ["Toronto, Canada", "Toronto, Canada"],
    ["Montreal", "Montréal, Canada"],
    ["New York, NY", "New York City, NY"],
    ["Washington, D.C.", "Washington, DC"],
    ["Saint Louis, MO", "St. Louis, MO"],
    ["Portland", "Portland, OR"],
    ["Portland, ME", "Portland, ME"],
    ["Springfield, IL", "Springfield, IL"],
    ["London, England", "London, United Kingdom"],
    ["Vancouver, BC", "Vancouver, Canada"],
    // Missouri's and Kansas's are one area.
    ["Kansas City", "Kansas City, MO"],
  ])("%s is %s", (text, expected) => {
    expect(of(text)).toBe(expected);
  });

  it.each(["Springfield", "Columbus", "Colorado", "Georgia", "Washington", "Ultimate", "Denver, Ontario"])("%s is left out", (text) => {
    expect(of(text)).toBeNull();
  });

  it("searches by the start of a name, biggest first, at most placesMax", () => {
    const den = list.search("den");
    expect(den).toHaveLength(placesMax);
    expect(den[0]).toEqual({ id: expect.any(String), label: "Denver, CO", detail: "United States" });
    const springfields = list.search("SPRINGF");
    expect(springfields.slice(0, 3).map((p) => p.label)).toEqual(["Springfield, MO", "Springfield, MA", "Springfield, IL"]);
    expect(list.search("montré")[0]!.label).toBe("Montréal, Canada");
    expect(list.search("st lou")[0]!.label).toBe("St. Louis, MO");
  });

  it.each(["spring", "springfield, pa", "dengz", "san", "1906"])("never repeats a label for %s", (q) => {
    const labels = list.search(q).map((p) => p.label);
    expect(labels.length).toBeGreaterThan(0);
    expect(new Set(labels).size).toBe(labels.length);
  });

  it("narrows a search by a state or country, half typed or not", () => {
    expect(list.search("Portland, ME")[0]!.label).toBe("Portland, ME");
    // Written out, a city is the one answer: clients place a profile's Location only then.
    expect(list.search("New York, NY").map((p) => p.label)).toEqual(["New York City, NY"]);
    expect(list.search("Washington, DC").map((p) => p.label)).toEqual(["Washington, DC"]);
    expect(list.search("Springfield, M").length).toBeGreaterThan(1);
    expect(list.search("portland, ma")[0]!.label).toBe("Portland, ME");
    expect(list.search("boulder co")[0]!.label).toBe("Boulder, CO");
    expect(list.search("london, canada")[0]!.label).toBe("London, Canada");
  });

  it("searches ZIP codes, whole or started", () => {
    const [boulder] = list.search("80302");
    expect(boulder).toEqual({ id: list.resolve("Boulder, CO")!.id, label: "Boulder, CO", detail: "ZIP code 80302" });
    expect(list.search("80302-12")).toEqual([boulder]);
    expect(list.search("803").some((p) => p.label === "Boulder, CO")).toBe(true);
    const ids = list.search("80").map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(list.search("00000")).toEqual([]);
  });

  it.each(["s,zz", "a zz", "s,u,u,zz", "sa,u,u,zz", "sa u u zz", "sa,s,s,s", "san a a a", `${"sa ".repeat(19)}zz`, `sa,${"s,".repeat(28)}`])(
    "answers %s quickly",
    (q) => {
      expect(q.length).toBeLessThanOrEqual(60);
      list.search("warm up");
      // The best of three, so a busy machine doesn't fail it: a scan of the list is a few milliseconds.
      const took = Math.min(
        ...[0, 1, 2].map(() => {
          const start = performance.now();
          list.search(q);
          return performance.now() - start;
        }),
      );
      expect(took).toBeLessThan(75);
    },
  );

  it("needs two letters or digits of a name", () => {
    for (const q of ["s,zz", "s,co", "a zz", "a,united states", "s,u,u,zz"]) expect(list.search(q), q).toEqual([]);
    expect(list.search("st, mo").length).toBeGreaterThan(0);
  });

  it("answers nothing to junk", () => {
    for (const q of ["🥏🥏", "!!!!", "zzzzzzzz", "x".repeat(10_000), "123456789", "..", ", CO"]) expect(list.search(q), q.slice(0, 20)).toEqual([]);
  });

  it("finds the city around a position", () => {
    expect(list.nearest(39.74, -104.99)?.label).toBe("Denver, CO");
    expect(list.nearest(40.01, -105.27)?.label).toBe("Boulder, CO");
    expect(list.nearest(43.65, -79.38)?.label).toBe("Toronto, Canada");
    // The middle of the Pacific.
    expect(list.nearest(0, -140)).toBeNull();
    expect(list.nearest(90, 180)).toBeNull();
  });
});

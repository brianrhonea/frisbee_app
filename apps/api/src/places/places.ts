// The place list behind "Near you" (docs/specifications/contracts/near-you.md): cities worldwide and US
// ZIP codes from GeoNames (data/places.tsv.gz, built by scripts/build-places.ts). Pure lookups: search as
// the member types, resolve the free text teams and profiles already hold, and the city around a position.
// Nothing here logs, stores or caches what it is asked.
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { type Place, placesMax, type PlacesPage } from "@stall10/shared";
import { fold, milesBetween } from "./fold.js";

/** Free text longer than this is never a place. */
const textMax = 100;
/** The name in a search needs this many letters or digits: one letter would match thousands of places. */
const searchNameMin = 2;
/** The data file unpacks to about 4.5 MB; anything far larger isn't it. */
const dataMax = 16 * 1024 * 1024;
/** A city this far from a position isn't "around" it. */
export const nearestMaxMiles = 60;
/** A town known only from ZIP codes is used for a position when no city is this close. */
const cityPreferredMiles = 10;
/**
 * What a place with no population counts as when two share a name: cities5000 holds towns of 5,000 and up,
 * so one outside it (a ZIP code town) is taken to be no bigger, never as nobody at all.
 */
const unknownPopulation = 5000;
/** The largest of a name must have this many times the people of the next one that isn't its neighbour. */
const dominance = 5;
/** Places of one name this close are one area ("Kansas City" in Missouri and Kansas): the largest stands for both. */
const neighbourMiles = 50;

/** Names people write for countries, beside GeoNames' own. */
const countryNames: Record<string, string> = {
  usa: "US", "united states of america": "US", america: "US", uk: "GB", "great britain": "GB", "czech republic": "CZ", holland: "NL",
};
/** Province and state abbreviations GeoNames doesn't carry (its region codes are numbers there). */
const regionShort: Record<string, [string, string]> = {
  ab: ["CA", "alberta"], bc: ["CA", "british columbia"], mb: ["CA", "manitoba"], nb: ["CA", "new brunswick"], nl: ["CA", "newfoundland and labrador"],
  ns: ["CA", "nova scotia"], nt: ["CA", "northwest territories"], nu: ["CA", "nunavut"], on: ["CA", "ontario"], pe: ["CA", "prince edward island"],
  qc: ["CA", "quebec"], sk: ["CA", "saskatchewan"], yt: ["CA", "yukon"],
  nsw: ["AU", "new south wales"], vic: ["AU", "state of victoria"], qld: ["AU", "queensland"], tas: ["AU", "tasmania"], act: ["AU", "australian capital territory"],
};

/** A place as the list holds it: [index] into the arrays. */
export interface Located extends Place {
  index: number;
  lat: number;
  lng: number;
}

/** What a qualifier ("co", "ontario", "canada") can stand for: a US state, or a region or country elsewhere. */
interface Reading {
  cc: string;
  region?: string;
}

export class PlaceIndex {
  private readonly ids: string[] = [];
  private readonly names: string[] = [];
  private readonly cc: string[] = [];
  private readonly region: string[] = [];
  /** "cc.region" of each place, one string for each pair, and the pairs there are. */
  private readonly code: string[] = [];
  private readonly codes = new Set<string>();
  private readonly lat: Float32Array;
  private readonly lng: Float32Array;
  private readonly population: Uint32Array;
  /** Each place's folded name, and its aliases when it has any (one string, not a list, for the many without). */
  private readonly keys: Array<string | string[]> = [];
  private readonly byId = new Map<string, number>();
  /** Exact folded name or alias: the place, or places, biggest first. */
  private readonly byKey = new Map<string, number | number[]>();
  private readonly byZip = new Map<string, number>();
  private readonly zips: string[];
  private readonly countryNames = new Map<string, string>();
  private readonly usStates = new Map<string, Reading>();
  private readonly regions = new Map<string, Reading[]>();
  /** Folded, for searches: each country's code and name, and each region's name (a US state's code too). */
  private readonly countryWords = new Map<string, string[]>();
  private readonly regionWords = new Map<string, string[]>();
  private readonly countries = new Map<string, Reading>();

  /** [text] is the unpacked data file (its format is in scripts/build-places.ts). */
  constructor(text: string) {
    const rows = text.split("\n").filter((l) => l && !l.startsWith("#")).length;
    this.lat = new Float32Array(rows);
    this.lng = new Float32Array(rows);
    this.population = new Uint32Array(rows);
    const shared = new Map<string, string>();
    /** One string for each country and region code. */
    const one = (s: string) => shared.get(s) ?? (shared.set(s, s), s);
    const regionsRead: Array<[string, string]> = [];
    for (const line of text.split("\n")) {
      if (!line) continue;
      const f = line.split("\t");
      if (f[0] === "#C") {
        const [, cc, iso3, name] = f as [string, string, string, string];
        this.countryNames.set(cc, name);
        this.countryWords.set(cc, [fold(cc), fold(name)]);
        for (const k of [fold(cc), fold(iso3), fold(name)]) this.countries.set(k, { cc });
      } else if (f[0] === "#A") {
        regionsRead.push([f[1]!, f[2]!]);
      } else {
        const [id, name, aliases, cc, region, lat, lng, population, zips] = f as [string, string, string, string, string, string, string, string, string];
        const i = this.ids.push(id) - 1;
        this.names.push(name);
        this.cc.push(one(cc));
        this.region.push(one(region));
        const code = one(`${cc}.${region}`);
        this.code.push(code);
        this.codes.add(code);
        this.lat[i] = Number(lat);
        this.lng[i] = Number(lng);
        this.population[i] = Number(population);
        const keys = [...new Set([name, ...(aliases ? aliases.split("|") : [])].map(fold))].filter(Boolean);
        this.keys.push(keys.length === 1 ? keys[0]! : keys);
        this.byId.set(id, i);
        for (const k of keys) {
          const at = this.byKey.get(k);
          if (at === undefined) this.byKey.set(k, i);
          else if (typeof at === "number") this.byKey.set(k, [at, i]);
          else at.push(i);
        }
        if (zips) for (const z of zips.split(" ")) this.byZip.set(z, i);
      }
    }
    this.zips = [...this.byZip.keys()].sort();
    for (const [name, cc] of Object.entries(countryNames)) this.countries.set(name, { cc });
    const addRegion = (key: string, r: Reading) => {
      const list = this.regions.get(key);
      if (list) list.push(r);
      else this.regions.set(key, [r]);
    };
    for (const [code, name] of regionsRead) {
      const [cc, region] = code.split(".") as [string, string];
      this.regionWords.set(code, cc === "US" ? [fold(name), fold(region)] : [fold(name)]);
      if (cc === "US") {
        this.usStates.set(fold(region), { cc, region });
        this.usStates.set(fold(name), { cc, region });
      } else {
        addRegion(fold(name), { cc, region });
      }
    }
    // "Washington, DC" and "District of Columbia".
    for (const [abbreviation, [cc, name]] of Object.entries(regionShort)) for (const r of this.regions.get(name) ?? []) if (r.cc === cc) addRegion(abbreviation, r);
  }

  get size(): number {
    return this.ids.length;
  }

  private label(i: number): string {
    const cc = this.cc[i]!;
    return `${this.names[i]}, ${cc === "US" && this.region[i] ? this.region[i] : this.countryNames.get(cc)}`;
  }

  private at(i: number): Located {
    return { index: i, id: this.ids[i]!, label: this.label(i), lat: this.lat[i]!, lng: this.lng[i]! };
  }

  get(id: string): Located | null {
    const i = this.byId.get(id);
    return i === undefined ? null : this.at(i);
  }

  private people(i: number): number {
    return this.population[i] || unknownPopulation;
  }

  private matches(i: number, r: Reading): boolean {
    return this.cc[i] === r.cc && (r.region === undefined || this.region[i] === r.region);
  }

  /**
   * Of [candidates], those [qualifier] names; empty when it names none of them, or when it can be read more
   * than one way and both readings match (never guessed). A two-letter US state code means the state first.
   */
  private qualify(candidates: number[], qualifier: string): number[] {
    const state = this.usStates.get(qualifier);
    const inState = state ? candidates.filter((i) => this.matches(i, state)) : [];
    if (inState.length > 0 && qualifier.length === 2) return inState;
    const readings = [inState];
    const country = this.countries.get(qualifier);
    if (country) readings.push(candidates.filter((i) => this.matches(i, country)));
    const regions = this.regions.get(qualifier);
    if (regions) readings.push(candidates.filter((i) => regions.some((r) => this.matches(i, r))));
    const found = readings.filter((r) => r.length > 0);
    // "Singapore" as region and as country are the same places: one reading.
    const first = found[0] ?? [];
    return found.every((r) => r.every((i) => first.includes(i)) || first.every((i) => r.includes(i))) ? [...new Set(found.flat())] : [];
  }

  private isQualifier(word: string): boolean {
    return this.usStates.has(word) || this.countries.has(word) || this.regions.has(word);
  }

  /** The one place [candidates] mean, or null when it's anyone's guess. */
  private one(candidates: number[]): number | null {
    const [first, ...others] = [...candidates].sort((a, b) => this.people(b) - this.people(a));
    if (first === undefined) return null;
    const next = others.find((i) => milesBetween(this.lat[first]!, this.lng[first]!, this.lat[i]!, this.lng[i]!) > neighbourMiles);
    return next === undefined || this.people(first) >= dominance * this.people(next) ? first : null;
  }

  /**
   * [name] with [qualifiers], or when no place is called the whole of it, with its last words read as more
   * qualifiers ("denver co usa"). Null when a qualifier fits nothing.
   */
  private named(name: string, qualifiers: string[]): number[] | null {
    const apply = (list: number[]) => qualifiers.reduce((c, q) => this.qualify(c, q), list);
    const whole = this.byKey.get(name);
    if (whole !== undefined) return apply(typeof whole === "number" ? [whole] : whole);
    const words = name.split(" ");
    // No place name is this long, and peeling a long one apart costs more each word.
    if (words.length > 12) return null;
    for (let take = Math.min(5, words.length - 1); take > 0; take--) {
      const tail = words.slice(-take).join(" ");
      if (!this.isQualifier(tail)) continue;
      const found = this.named(words.slice(0, -take).join(" "), [tail, ...qualifiers]);
      if (found?.length) return found;
    }
    return null;
  }

  private zip(code: string): number | null {
    return this.byZip.get(code) ?? null;
  }

  /**
   * The city a team's or profile's free text means: "Denver, CO", "Denver, Colorado", "Denver CO",
   * "Denver, CO, USA", "80205", "Toronto, Canada". Null when it isn't clear.
   */
  resolve(text: unknown): Located | null {
    if (typeof text !== "string" || text.length > textMax) return null;
    let s = text.trim();
    const zip = /^(\d{5})(-\d{4})?$/.exec(s);
    if (zip) {
      const i = this.zip(zip[1]!);
      return i === null ? null : this.at(i);
    }
    // "Denver, CO 80205": the words are what count.
    s = s.replace(/[\s,]+\d{5}(-\d{4})?(?=\s*(,|$))/, "");
    const [name, ...others] = s.split(",").map(fold);
    const rest = others.filter(Boolean);
    if (!name || rest.length > 3) return null;
    // A part may hold two ("CO USA").
    const qualifiers: string[] = [];
    for (const part of rest) {
      if (this.isQualifier(part)) {
        qualifiers.push(part);
        continue;
      }
      const words = part.split(" ");
      if (words.length < 2 || words.length > 4 || !words.every((w) => this.isQualifier(w))) return null;
      qualifiers.push(...words);
    }
    let candidates = this.named(name, qualifiers);
    // A state or country on its own names a city only inside itself ("New York"; never a "Colorado" abroad).
    if (qualifiers.length === 0 && candidates && this.byKey.has(name)) {
      const own = [this.usStates.get(name), this.countries.get(name)].filter((r): r is Reading => !!r);
      if (own.length > 0) candidates = candidates.filter((i) => own.some((r) => this.matches(i, r)));
    }
    const found = candidates ? this.one(candidates) : null;
    return found === null ? null : this.at(found);
  }

  /** The city around a position: null when none is within [nearestMaxMiles]. */
  nearest(lat: number, lng: number): Located | null {
    let city = -1;
    let town = -1;
    let cityMiles = nearestMaxMiles;
    let townMiles = nearestMaxMiles;
    const window = nearestMaxMiles / 68;
    for (let i = 0; i < this.ids.length; i++) {
      if (Math.abs(this.lat[i]! - lat) > window) continue;
      const miles = milesBetween(lat, lng, this.lat[i]!, this.lng[i]!);
      if (this.ids[i]!.startsWith("t")) {
        if (miles <= townMiles) [town, townMiles] = [i, miles];
      } else if (miles <= cityMiles) [city, cityMiles] = [i, miles];
    }
    const best = city >= 0 && (cityMiles <= cityPreferredMiles || town < 0 || cityMiles <= townMiles) ? city : town;
    return best < 0 ? null : this.at(best);
  }

  private detail(i: number): string {
    return this.countryNames.get(this.cc[i]!)!;
  }

  /** Places whose name starts with what was typed, biggest first; or whose ZIP code does. */
  search(query: string): PlacesPage["places"] {
    const typed = query.slice(0, textMax).trim();
    const digits = /^(\d{2,5})(-\d{0,4})?$/.exec(typed)?.[1];
    if (digits) return this.searchZip(digits);
    const [name, ...others] = typed.split(",").map(fold);
    const rest = others.filter(Boolean);
    const enough = (s: string) => [...s.replaceAll(" ", "")].length >= searchNameMin;
    if (!name || !enough(name)) return [];
    if (rest.length > 0) {
      // "New York, NY" written out is that city alone, not also New York Mills: a profile's Location is looked
      // up here and used only when one place answers.
      const meant = this.resolve(typed);
      if (meant) return [{ id: meant.id, label: meant.label, detail: this.detail(meant.index) }];
      const within = this.within(rest.slice(0, 3));
      return within?.size === 0 ? [] : this.scan([{ prefix: name, within }]);
    }
    // "boulder co": when nothing is called that, the last word (or two) narrows it.
    const words = name.split(" ");
    const readings: Array<{ prefix: string; within?: Set<string> }> = [];
    for (let take = 0; take < Math.min(3, words.length); take++) {
      const prefix = words.slice(0, words.length - take).join(" ");
      const within = this.within(words.slice(words.length - take, words.length));
      if (enough(prefix) && within?.size !== 0) readings.push({ prefix, within });
    }
    return this.scan(readings);
  }

  /**
   * The "cc.region" codes that every one of [qualifiers], perhaps half typed, fits: a country's code or
   * name, a region's name or a US state's code. Worked out once for a search, never per place; undefined
   * without qualifiers.
   */
  private within(qualifiers: string[]): Set<string> | undefined {
    let out: Set<string> | undefined;
    for (const q of qualifiers) {
      const countries = new Set<string>();
      for (const [cc, words] of this.countryWords) if (words.some((w) => w.startsWith(q))) countries.add(cc);
      const full = this.countries.get(q);
      if (full) countries.add(full.cc);
      const regions = new Set<string>(this.regions.get(q)?.map((r) => `${r.cc}.${r.region}`));
      for (const [code, words] of this.regionWords) if (words.some((w) => w.startsWith(q))) regions.add(code);
      const fits = new Set<string>();
      for (const code of out ?? this.codes) if (countries.has(code.slice(0, 2)) || regions.has(code)) fits.add(code);
      out = fits;
    }
    return out;
  }

  /**
   * One pass over the list for every way of reading a search, answering the first that finds anything. The
   * readings' prefixes each start with the last one's, which is all most places are compared with.
   */
  private scan(readings: Array<{ prefix: string; within?: Set<string> }>): PlacesPage["places"] {
    const shortest = readings[readings.length - 1]?.prefix;
    if (shortest === undefined) return [];
    // By label, which an answer never repeats: the list is biggest first, so the larger place is the one kept.
    const found = readings.map(() => new Map<string, PlacesPage["places"][number]>());
    for (let i = 0; i < this.ids.length && found[0]!.size < placesMax; i++) {
      const keys = this.keys[i]!;
      const starts = (prefix: string) => (typeof keys === "string" ? keys.startsWith(prefix) : keys.some((k) => k.startsWith(prefix)));
      if (!starts(shortest)) continue;
      for (let n = 0; n < readings.length; n++) {
        const { prefix, within } = readings[n]!;
        const list = found[n]!;
        if (list.size >= placesMax || (within && !within.has(this.code[i]!)) || !starts(prefix)) continue;
        const label = this.label(i);
        if (!list.has(label)) list.set(label, { id: this.ids[i]!, label, detail: this.detail(i) });
      }
    }
    return [...(found.find((list) => list.size > 0)?.values() ?? [])];
  }

  private searchZip(digits: string): PlacesPage["places"] {
    // The first ZIP code at or after what was typed.
    let low = 0;
    let high = this.zips.length;
    while (low < high) {
      const mid = (low + high) >> 1;
      if (this.zips[mid]! < digits) low = mid + 1;
      else high = mid;
    }
    const found = new Map<number, string>();
    for (let n = low; n < this.zips.length && found.size < 200 && this.zips[n]!.startsWith(digits); n++) {
      const i = this.byZip.get(this.zips[n]!)!;
      if (!found.has(i)) found.set(i, this.zips[n]!);
    }
    const byLabel = new Map<string, PlacesPage["places"][number]>();
    for (const [i, zip] of [...found].sort(([a], [b]) => a - b)) {
      const label = this.label(i);
      if (byLabel.size < placesMax && !byLabel.has(label)) byLabel.set(label, { id: this.ids[i]!, label, detail: `ZIP code ${zip}` });
    }
    return [...byLabel.values()];
  }
}

/** The data file, two folders up from src/places (tsx, tests) and from dist/places (the container) alike. */
const dataFile = new URL("../../data/places.tsv.gz", import.meta.url);

let loaded: PlaceIndex | undefined;

/** The shipped list, read and unpacked the first time it is asked for. */
export function places(): PlaceIndex {
  return (loaded ??= new PlaceIndex(gunzipSync(readFileSync(dataFile), { maxOutputLength: dataMax }).toString("utf8")));
}

/**
 * Loads the list ahead of the first request that needs it: server.ts calls this once it is listening.
 * A failure is logged and left for that request to meet again.
 */
export function warmPlaces(log: { info(o: object, m: string): void; error(o: object, m: string): void }, load: () => PlaceIndex = places): void {
  setImmediate(() => {
    const start = Date.now();
    try {
      log.info({ places: load().size, ms: Date.now() - start }, "place list loaded");
    } catch (err) {
      log.error({ err }, "place list failed to load");
    }
  });
}

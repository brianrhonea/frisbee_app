// Builds apps/api/data/places.tsv.gz, the place list behind "Near you" (src/places/places.ts), from
// GeoNames (CC BY 4.0, see data/ATTRIBUTION.txt). Run by hand when the list is refreshed:
//
//   1. Download into a new, empty folder outside the repo:
//        https://download.geonames.org/export/dump/cities5000.zip
//        https://download.geonames.org/export/dump/admin1CodesASCII.txt
//        https://download.geonames.org/export/dump/countryInfo.txt
//        https://download.geonames.org/export/zip/US.zip
//      and unzip both archives (cities5000.txt, US.txt).
//   2. pnpm --filter @stall10/api build:places <cities5000.txt> <admin1CodesASCII.txt> <countryInfo.txt> <US.txt> <published, YYYY-MM-DD>
// It writes data/places.tsv.gz and data/ATTRIBUTION.txt, which records the SHA-256 of what went in and came
// out (a test checks the output's).
//
// The inputs are untrusted: every row is checked, and a row that doesn't pass is dropped and counted.
//
// The file is gzipped text:
//   #C  cc  iso3  name                     one per country
//   #A  cc.code  name                      one per region (US states among them)
//   id  name  aliases(|)  cc  region  lat  lng  population  zips(space)    one per place, biggest first
//
// Ids are stable across rebuilds: a city's GeoNames id; for a US town known only from its ZIP codes,
// "t" and a hash of its state and name.
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename } from "node:path";
import { gzipSync } from "node:zlib";
import { fold, milesBetween } from "../src/places/fold.js";

const [citiesFile, admin1File, countryFile, zipFile, published] = process.argv.slice(2);
if (!citiesFile || !admin1File || !countryFile || !zipFile || !/^\d{4}-\d{2}-\d{2}$/.test(published ?? "")) {
  console.error("Usage: build-places <cities5000.txt> <admin1CodesASCII.txt> <countryInfo.txt> <US.txt> <published, YYYY-MM-DD>");
  process.exit(1);
}

/** Feature codes that aren't a city of their own: parts of one, and places that are gone. */
const skipped = new Set(["PPLX", "PPLH", "PPLQ", "PPLW", "PPLCH"]);
const dropped = { cities: 0, zips: 0 };

const rows = (file: string) => readFileSync(file, "utf8").split("\n").map((l) => l.replace(/\r$/, "")).filter(Boolean);
/** A name fit to show and to keep in a tab-separated file. */
const clean = (s: string | undefined): s is string => !!s && s.length <= 80 && !/[\p{Cc}\p{Cf}|#\t]/u.test(s.replace(/[\u200c\u200d]/g, ""));
const coordinate = (s: string | undefined, max: number) => (s && /^-?\d{1,3}(\.\d+)?$/.test(s) && Math.abs(Number(s)) <= max ? Number(s) : null);

interface Place {
  id: string;
  name: string;
  aliases: Set<string>;
  cc: string;
  region: string;
  lat: number;
  lng: number;
  population: number;
  zips: string[];
}

const countries: string[] = [];
const knownCountries = new Set<string>();
for (const line of rows(countryFile)) {
  if (line.startsWith("#")) continue;
  const [cc, iso3, , , name] = line.split("\t");
  if (!/^[A-Z]{2}$/.test(cc ?? "") || !/^[A-Z]{3}$/.test(iso3 ?? "") || !clean(name)) continue;
  countries.push(["#C", cc, iso3, name].join("\t"));
  knownCountries.add(cc!);
}

const regions = new Map<string, string>();
for (const line of rows(admin1File)) {
  const [code, name] = line.split("\t");
  if (/^[A-Z]{2}\.[A-Za-z0-9]{1,8}$/.test(code ?? "") && clean(name)) regions.set(code!, name);
}

const places: Place[] = [];
/** US cities by "state|folded name": what a ZIP code's town is matched to. */
const byName = new Map<string, Place[]>();
/** The same over GeoNames' alternate names ("New York" for New York City). */
const byAlternate = new Map<string, Place[]>();
const add = (map: Map<string, Place[]>, key: string, place: Place) => {
  const list = map.get(key);
  if (!list) map.set(key, [place]);
  else if (!list.includes(place)) list.push(place);
};

for (const line of rows(citiesFile)) {
  const f = line.split("\t");
  const [id, name, ascii, alternates] = f;
  const lat = coordinate(f[4], 90);
  const lng = coordinate(f[5], 180);
  const code = f[7] ?? "";
  const cc = f[8] ?? "";
  const region = /^[A-Za-z0-9]{1,8}$/.test(f[10] ?? "") ? f[10]! : "";
  const population = /^\d{1,9}$/.test(f[14] ?? "") ? Number(f[14]) : 0;
  if (f.length !== 19 || !/^\d{1,12}$/.test(id ?? "") || !clean(name) || lat === null || lng === null || !knownCountries.has(cc)) {
    dropped.cities++;
    continue;
  }
  if (skipped.has(code)) continue;
  const place: Place = { id: id!, name, aliases: new Set(), cc, region, lat, lng, population, zips: [] };
  if (clean(ascii) && fold(ascii) !== fold(name)) place.aliases.add(ascii);
  places.push(place);
  if (cc === "US") {
    for (const n of [name, ascii ?? ""]) add(byName, `${region}|${fold(n)}`, place);
    for (const n of (alternates ?? "").split(",")) add(byAlternate, `${region}|${fold(n)}`, place);
  }
}

// US towns from the ZIP code file: one per state and name.
const towns = new Map<string, { name: string; state: string; zips: string[]; lats: number[]; lngs: number[] }>();
for (const line of rows(zipFile)) {
  const f = line.split("\t");
  const [country, zip, name] = f;
  const state = f[4] ?? "";
  const lat = coordinate(f[9], 90);
  const lng = coordinate(f[10], 180);
  // Military addresses have no state.
  if (country !== "US" || !/^\d{5}$/.test(zip ?? "") || !clean(name) || !/^[A-Z]{2}$/.test(state) || !regions.has(`US.${state}`) || lat === null || lng === null) {
    dropped.zips++;
    continue;
  }
  const key = `${state}|${fold(name)}`;
  const town = towns.get(key) ?? { name, state, zips: [], lats: [], lngs: [] };
  town.zips.push(zip!);
  town.lats.push(lat);
  town.lngs.push(lng);
  towns.set(key, town);
}

const median = (v: number[]) => [...v].sort((a, b) => a - b)[Math.floor(v.length / 2)]!;
/** The city of [candidates] within [max] miles of a point, the nearest one. */
function near(candidates: Place[] | undefined, lat: number, lng: number, max: number): Place | undefined {
  let best: Place | undefined;
  let bestMiles = max;
  for (const c of candidates ?? []) {
    const miles = milesBetween(lat, lng, c.lat, c.lng);
    if (miles <= bestMiles) [best, bestMiles] = [c, miles];
  }
  return best;
}

for (const [key, town] of [...towns].sort(([a], [b]) => a.localeCompare(b))) {
  const lat = median(town.lats);
  const lng = median(town.lngs);
  let city = near(byName.get(key), lat, lng, 60);
  if (!city) {
    city = near(byAlternate.get(key), lat, lng, 25);
    city?.aliases.add(town.name);
  }
  if (city) {
    city.zips.push(...town.zips);
    continue;
  }
  const id = `t${createHash("sha256").update(key).digest("hex").slice(0, 12)}`;
  places.push({ id, name: town.name, aliases: new Set(), cc: "US", region: town.state, lat, lng, population: 0, zips: town.zips });
}

const ids = new Set(places.map((p) => p.id));
if (ids.size !== places.length) throw new Error("Two places share an id.");

places.sort((a, b) => b.population - a.population || a.name.localeCompare(b.name, "en") || a.id.localeCompare(b.id));
const used = new Set(places.map((p) => `${p.cc}.${p.region}`));
const regionLines = [...regions].filter(([code]) => used.has(code)).map(([code, name]) => `#A\t${code}\t${name}`);
const placeLines = places.map((p) =>
  [p.id, p.name, [...p.aliases].join("|"), p.cc, p.region, p.lat.toFixed(3), p.lng.toFixed(3), p.population || "", p.zips.sort().join(" ")].join("\t"),
);
const text = [...countries.sort(), ...regionLines.sort(), ...placeLines].join("\n") + "\n";
const packed = gzipSync(text, { level: 9 });
const out = new URL("../data/places.tsv.gz", import.meta.url);
mkdirSync(new URL("./", out), { recursive: true });
writeFileSync(out, packed);
const sha256 = (data: Buffer) => createHash("sha256").update(data).digest("hex");
writeFileSync(
  new URL("../data/ATTRIBUTION.txt", import.meta.url),
  `places.tsv.gz is built from GeoNames (https://www.geonames.org) by apps/api/scripts/build-places.ts:
cities5000, admin1CodesASCII, countryInfo and the US postal code file.

Place data from GeoNames, licensed under Creative Commons Attribution 4.0
(https://creativecommons.org/licenses/by/4.0/). It has been filtered, merged and shortened.

Built from the files published on ${published}.

SHA-256 of the inputs (unzipped):
${[citiesFile, admin1File, countryFile, zipFile].map((f) => `${sha256(readFileSync(f))}  ${basename(f)}`).join("\n")}

SHA-256 of the output:
${sha256(packed)}  places.tsv.gz
`,
);
console.log(JSON.stringify({ places: places.length, zipOnlyTowns: places.filter((p) => p.id.startsWith("t")).length, bytes: packed.length, textBytes: Buffer.byteLength(text), dropped }));

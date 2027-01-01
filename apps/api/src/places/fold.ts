// How place names are compared, by the place list's build script (scripts/build-places.ts) and the
// API alike: no accents, no case, no punctuation, and "St." the same as "Saint".

const letters: Record<string, string> = { ß: "ss", ø: "o", æ: "ae", œ: "oe", đ: "d", ł: "l", ı: "i", þ: "th", ð: "d" };
const short: Record<string, string> = { st: "saint", ste: "sainte", ft: "fort", mt: "mount" };

/** [text] as it is searched and matched. */
export function fold(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/\p{M}+/gu, "")
    .toLowerCase()
    .replace(/[ßøæœđłıþð]/g, (c) => letters[c]!)
    .replace(/['’‘ʻʼ`´.]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    // Only before another word, so a half-typed "st" still finds "Stockton".
    .replace(/(^| )(st|ste|ft|mt) (?=.)/g, (_m, space: string, w: string) => `${space}${short[w]!} `);
}

const radians = Math.PI / 180;

/** Great-circle miles between two points. */
export function milesBetween(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const a =
    Math.sin(((lat2 - lat1) * radians) / 2) ** 2 +
    Math.cos(lat1 * radians) * Math.cos(lat2 * radians) * Math.sin(((lng2 - lng1) * radians) / 2) ** 2;
  return 2 * 3958.8 * Math.asin(Math.min(1, Math.sqrt(a)));
}

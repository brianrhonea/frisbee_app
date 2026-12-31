// Image compression to mediaStandard.image (packages/shared/src/media.ts):
// upright, metadata (GPS) stripped, longest edge ≤ 1920 px, JPEG q80, or
// PNG when the image really has transparency; a GIF keeps its first frame;
// plus a 480 px JPEG thumbnail.
//
// HEIC: sharp's prebuilt binaries read HEIF only when it holds AVIF, not
// the HEVC that iPhones write, so HEIC (and HEIF that sharp can't read)
// goes through a HeicDecoder first: ffmpegHeicDecoder (ffmpeg on PATH, as
// in the API's container; 7.1+ for the tiled images iPhones make).
import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type AcceptedImageType, mediaStandard } from "@stall10/shared";
import sharp from "sharp";

/** Turns HEIC/HEIF bytes into something sharp reads (PNG). */
export interface HeicDecoder {
  toPng(input: Buffer): Promise<Buffer>;
}

/** Thrown when an image can't be decoded at all. */
export class UnreadableImage extends Error {}

/** Thrown, before any decoding, for an image with too many pixels (a decompression bomb). */
export class ImageTooLarge extends UnreadableImage {
  constructor() {
    super(imageTooLargeMessage);
  }
}

/**
 * Thrown when the photo could not be processed for a reason that is not its fault (no ffmpeg, no memory
 * or disk, a timeout): the upload stays pending and the caller answers 503 so the user can retry.
 */
export class ImageUnavailable extends Error {}

/** Thrown when too many photos are waiting for a decode slot on this instance. */
export class ImageBusy extends ImageUnavailable {
  constructor() {
    super(imageBusyMessage);
  }
}

/**
 * Decoded size limits (P1-1): a small file can hold a huge picture, and decoding costs memory per pixel.
 * 26 MP (the default iPhone photo, 5712 x 4284, is 24.5 MP) is 104 MB as 8-bit RGBA; with one decode
 * at a time that fits a 512 MiB instance.
 */
export const maxImagePixels = 26_000_000;
export const maxImageSide = 10_000;
export const imageTooLargeMessage = "That photo is too large to use. Try one under 26 megapixels (about 5000 x 5000).";
export const imageBusyMessage = "Photos are busy right now. Try again in a moment.";

/** A process that ran and exited non-zero: its input was bad (as opposed to not running at all). */
export class ProcessExitError extends Error {}

/** A process killed after its time limit. */
export class ProcessTimeoutError extends Error {}

/** Default ceiling on one ffmpeg run. */
export const ffmpegTimeoutMs = 20_000;

/**
 * Runs [cmd] with [args]; rejects with its stderr on failure. A hard timer kills it and rejects after
 * [timeoutMs] without waiting for its pipes to close; it also rejects as soon as the process exits.
 */
export function run(cmd: string, args: string[], timeoutMs = ffmpegTimeoutMs): Promise<void> {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { stdio: ["ignore", "ignore", "pipe"] });
    let err = "";
    let done = false;
    const settle = (fn: () => void) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      fn();
    };
    const timer = setTimeout(() => {
      p.kill("SIGKILL");
      settle(() => reject(new ProcessTimeoutError(`${cmd} timed out after ${timeoutMs} ms`)));
    }, timeoutMs);
    p.stderr.on("data", (d) => (err += d));
    p.on("error", (e) => settle(() => reject(e)));
    p.on("exit", (code) => {
      settle(() => (code === 0 ? resolve() : reject(new ProcessExitError(`${cmd} exited ${code}: ${err.slice(-500)}`))));
    });
  });
}

// One libvips thread, and ONE decode at a time in this instance (512 MiB containers, 80 requests
// each): the rest wait their turn, at most [maxWaiting] of them; beyond that they are refused (ImageBusy).
sharp.concurrency(1);
const maxConcurrentDecodes = 1;
export const maxWaiting = 8;
let active = 0;
const waiting: Array<() => void> = [];

/** Runs [fn] holding the instance's one decode slot; rejects with ImageBusy when the queue is full. */
export async function withDecodeSlot<T>(fn: () => Promise<T>): Promise<T> {
  if (active >= maxConcurrentDecodes) {
    if (waiting.length >= maxWaiting) throw new ImageBusy();
    await new Promise<void>((resolve) => waiting.push(resolve));
  } else active++;
  try {
    return await fn();
  } finally {
    // Hand the slot straight to the next waiter, else free it.
    const next = waiting.shift();
    if (next) next();
    else active--;
  }
}

/** sharp's `format` for each sniffed type (AVIF-coded HEIF reads as "heif"). */
const formatOf: Record<AcceptedImageType, string> = {
  "image/jpeg": "jpeg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/heic": "heif",
  "image/heif": "heif",
};

/** Refuses [input] over the pixel or side limits, or not in the [format] its bytes were sniffed as, reading only its header. */
async function checkSize(input: Buffer, format: string): Promise<void> {
  const m = await sharp(input, { pages: 1, limitInputPixels: false }).metadata();
  if (m.format !== format) throw new UnreadableImage(`Expected ${format}, found ${m.format}.`);
  const w = m.width ?? 0;
  const h = m.pageHeight ?? m.height ?? 0;
  if (w <= 0 || h <= 0) throw new UnreadableImage("No dimensions.");
  if (w > maxImageSide || h > maxImageSide || w * h > maxImagePixels) throw new ImageTooLarge();
}

/**
 * What a failed HEIC decode means. Only a decoder that ran and rejected the file (non-zero exit) makes the
 * photo unreadable; not running (spawn or temp-file errors such as ENOENT, EAGAIN, EMFILE, ENOSPC, ENOMEM) or
 * timing out is the server's problem, so it is retryable (ImageUnavailable).
 */
function decoderFailure(e: unknown): UnreadableImage | ImageUnavailable {
  if (e instanceof UnreadableImage || e instanceof ImageUnavailable) return e;
  if (e instanceof ProcessExitError) return new UnreadableImage(String(e));
  const code = (e as { code?: unknown } | null)?.code;
  if (e instanceof ProcessTimeoutError || typeof code === "string") return new ImageUnavailable(String(e));
  return new UnreadableImage(String(e));
}

/** HEIC through ffmpeg (needs a seekable file, so via a temp dir). */
export function ffmpegHeicDecoder(ffmpeg = process.env.FFMPEG_PATH ?? "ffmpeg", timeoutMs = ffmpegTimeoutMs): HeicDecoder {
  return {
    async toPng(input) {
      try {
        return await decode(input);
      } catch (e) {
        throw decoderFailure(e);
      }
    },
  };
  async function decode(input: Buffer): Promise<Buffer> {
    const dir = await mkdtemp(join(tmpdir(), "heic-"));
    try {
      const src = join(dir, "in.heic");
      const out = join(dir, "out.png");
      await writeFile(src, input);
      // -max_pixels caps the decoder's picture; -protocol_whitelist file keeps the input to a plain file;
      // one thread, and no audio, subtitle or data streams.
      const args = ["-hide_banner", "-loglevel", "error", "-y", "-protocol_whitelist", "file", "-max_pixels", String(maxImagePixels), "-threads", "1", "-an", "-sn", "-dn", "-i", src, "-frames:v", "1", out];
      await run(ffmpeg, args, timeoutMs);
      return await readFile(out);
    } finally {
      await rm(dir, { recursive: true, force: true }).catch(() => undefined);
    }
  }
}

export interface ImageOut {
  data: Buffer;
  contentType: "image/jpeg" | "image/png";
  width: number;
  height: number;
}

const std = mediaStandard.image;

/** [input] as sharp can read it: HEIC/HEIF decoded first if need be. */
async function readable(input: Buffer, type: AcceptedImageType, heic?: HeicDecoder): Promise<Buffer> {
  if (type !== "image/heic" && type !== "image/heif") return input;
  // The header must read as heif and be within the limits before anything is spawned (ImageTooLarge and
  // UnreadableImage from here refuse the photo; the decoder is never called for them).
  await checkSize(input, formatOf[type]);
  try {
    // AVIF-coded HEIF, which sharp reads itself.
    await sharp(input, { limitInputPixels: maxImagePixels }).stats();
    return input;
  } catch {
    // sharp can't decode it (HEVC): the decoder's turn.
    if (!heic) throw new UnreadableImage("HEIC images can't be read here yet.");
    try {
      return await heic.toPng(input);
    } catch (e) {
      throw decoderFailure(e);
    }
  }
}

/**
 * Compresses [input] (sniffed as [type]) to the standard image and thumbnail, holding the decode slot.
 * [input] may be a loader, called once the slot is held, so the raw file is not in memory while waiting.
 */
export function compressImage(
  input: Buffer | (() => Promise<Buffer>),
  type: AcceptedImageType,
  opts: { heic?: HeicDecoder; loaderTimeoutMs?: number } = {},
): Promise<{ image: ImageOut; thumb: ImageOut }> {
  return withDecodeSlot(async () => compress(typeof input === "function" ? await loadWithin(input, opts.loaderTimeoutMs ?? loaderTimeoutMs) : input, type, opts));
}

/** Ceiling on the loader (claim transaction plus the storage download), which runs while the decode slot is held. */
export const loaderTimeoutMs = 30_000;

/** Runs [load], giving up with ImageUnavailable after [ms] so a stuck read frees the slot (the upload stays pending). */
async function loadWithin(load: () => Promise<Buffer>, ms: number): Promise<Buffer> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new ImageUnavailable("Loading the photo timed out.")), ms);
  });
  const loading = load();
  loading.catch(() => undefined); // a read that fails after the timeout is not an unhandled rejection
  try {
    return await Promise.race([loading, late]);
  } finally {
    clearTimeout(timer);
  }
}

async function compress(
  input: Buffer,
  type: AcceptedImageType,
  opts: { heic?: HeicDecoder },
): Promise<{ image: ImageOut; thumb: ImageOut }> {
  try {
    // The header says how big the picture is before anything is decoded.
    if (type !== "image/heic" && type !== "image/heif") await checkSize(input, formatOf[type]);
    const source = await readable(input, type, opts.heic);
    // A HEIC's decoded PNG is checked too (ffmpeg's output isn't ours to trust).
    if (source !== input) await checkSize(source, "png");
    return await encode(source);
  } catch (e) {
    throw e instanceof UnreadableImage || e instanceof ImageUnavailable ? e : new UnreadableImage(String(e));
  }
}

/** One decode: [source] upright and scaled to the standard size as raw RGBA, then the image and the thumbnail from that. */
async function encode(source: Buffer): Promise<{ image: ImageOut; thumb: ImageOut }> {
  const fit = (n: number) => ({ width: n, height: n, fit: "inside" as const, withoutEnlargement: true });
  // pages: 1 keeps a GIF's (or WebP's) first frame.
  // toColourspace("srgb") first: greyscale, CMYK and 16-bit input become 8-bit sRGB, so ensureAlpha gives
  // exactly 4 channels (raw() would keep greyscale as 1 or 2).
  const { data: raw, info } = await sharp(source, { pages: 1, limitInputPixels: maxImagePixels })
    .rotate()
    .resize(fit(std.maxDimension))
    .toColourspace("srgb")
    .ensureAlpha()
    .raw({ depth: "uchar" })
    .toBuffer({ resolveWithObject: true });
  if (info.channels !== 4) throw new UnreadableImage(`Expected 4 channels, got ${info.channels}.`);
  let opaque = true;
  for (let i = 3; i < raw.length; i += 4) {
    if (raw[i] !== 255) {
      opaque = false;
      break;
    }
  }
  const again = () => sharp(raw, { raw: { width: info.width, height: info.height, channels: info.channels } });
  const main = again();
  const encoded = opaque ? main.removeAlpha().jpeg({ quality: std.jpegQuality, mozjpeg: true }) : main.png({ compressionLevel: 9 });
  const { data, info: out } = await encoded.toBuffer({ resolveWithObject: true });
  const t = await again()
    .resize(fit(std.thumbnail.maxDimension))
    .flatten({ background: "#ffffff" })
    .jpeg({ quality: std.thumbnail.jpegQuality, mozjpeg: true })
    .toBuffer({ resolveWithObject: true });
  return {
    image: { data, contentType: opaque ? "image/jpeg" : "image/png", width: out.width, height: out.height },
    thumb: { data: t.data, contentType: "image/jpeg", width: t.info.width, height: t.info.height },
  };
}

// Media: type sniffing, image compression (sharp), the transcode module
// (ffmpeg arguments, the status machine, the job runner with a fake
// ffmpeg), and the upload endpoints against fakes.
import { randomBytes } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { acceptedImageTypes, acceptedVideoTypes, isUnsafeImage, mediaStandard, type SafeSearch, unsafeImageMessage } from "@stall10/shared";
import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildApp } from "../src/app.js";
import { compressImage, ImageBusy, ImageTooLarge, imageTooLargeMessage, ImageUnavailable, loaderTimeoutMs, maxWaiting, run, UnreadableImage, withDecodeSlot } from "../src/media/image.js";
import { mediaFolder } from "../src/media/service.js";
import { sniffMediaType } from "../src/media/sniff.js";
import { nextStatus, posterArgs, runTranscodeJob, transcodeArgs } from "../src/media/transcode.js";
import { FakeMediaStorage, FakeStore, FakeTeamRepository, FakeUsers, FakeVerifier } from "./fakes.js";

const bytes = (...parts: Array<string | number[]>) =>
  Buffer.concat(parts.map((p) => (typeof p === "string" ? Buffer.from(p, "latin1") : Buffer.from(p))));
/** An ISO-BMFF ftyp box with [major] and [compatible] brands. */
const ftyp = (major: string, ...compatible: string[]) => {
  const body = bytes("ftyp", major.padEnd(4), [0, 0, 0, 0], ...compatible.map((c) => c.padEnd(4)));
  return Buffer.concat([Buffer.from([0, 0, 0, body.length + 4]), body, Buffer.alloc(32)]);
};

/**
 * A HEIF whose header sharp reads (format "heif", real dimensions) but whose pixels it can't decode:
 * stands in for an iPhone HEVC photo, which only the HEIC decoder can read.
 */
const undecodableHeif = async (width = 64, height = 48) => {
  const a = await sharp({ create: { width, height, channels: 3, background: "#3366cc" } }).heif({ compression: "av1" }).toBuffer();
  a.write("heic", a.indexOf("avif"), "latin1"); // the major brand, so it sniffs as image/heic
  for (let i = a.length - 40; i < a.length; i++) a[i] ^= 0xff;
  return a;
};

const samples: Record<string, Buffer> = {
  "image/jpeg": bytes([0xff, 0xd8, 0xff, 0xe0], "\0\x10JFIF"),
  "image/png": bytes([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  "image/heic": ftyp("heic", "mif1", "heic"),
  "image/heif": ftyp("mif1", "mif1", "avif"),
  "image/webp": bytes("RIFF", [0, 0, 0, 0], "WEBPVP8 "),
  "image/gif": bytes("GIF89a"),
  "video/mp4": ftyp("isom", "isom", "avc1"),
  "video/quicktime": ftyp("qt", "qt"),
  "video/x-m4v": ftyp("M4V", "M4V", "mp42"),
  "video/x-matroska": bytes([0x1a, 0x45, 0xdf, 0xa3], "\x9fB\x82\x88matroska"),
  "video/webm": bytes([0x1a, 0x45, 0xdf, 0xa3], "\x9fB\x82\x84webm"),
  "video/3gpp": ftyp("3gp4", "3gp4", "isom"),
};

describe("sniffMediaType", () => {
  it("covers every accepted type", () => {
    expect(Object.keys(samples).sort()).toEqual([...acceptedImageTypes, ...acceptedVideoTypes].sort());
  });

  it.each(Object.entries(samples))("knows %s by its bytes", (type, data) => {
    expect(sniffMediaType(data)).toBe(type);
  });

  it("knows an iPhone HEIC whose major brand is mif1", () => {
    expect(sniffMediaType(ftyp("mif1", "mif1", "heic"))).toBe("image/heic");
  });

  it.each([
    ["text", bytes("hello world, not media")],
    ["a PDF", bytes("%PDF-1.7")],
    ["an M4A (audio only)", ftyp("M4A", "M4A", "mp42")],
    ["nothing", Buffer.alloc(0)],
  ])("refuses %s", (_, data) => {
    expect(sniffMediaType(data)).toBeNull();
  });
});

describe("compressImage", () => {
  const solid = (w: number, h: number) => sharp({ create: { width: w, height: h, channels: 3, background: "#3366cc" } });

  it("shrinks to 1920 px as JPEG, with a 480 px thumbnail, and drops metadata", async () => {
    const input = await solid(4000, 3000).jpeg().withMetadata({ exif: { IFD0: { Copyright: "secret" } } }).toBuffer();
    expect((await sharp(input).metadata()).exif).toBeDefined();
    const { image, thumb } = await compressImage(input, "image/jpeg");
    expect(image).toMatchObject({ contentType: "image/jpeg", width: 1920, height: 1440 });
    const meta = await sharp(image.data).metadata();
    expect(meta.format).toBe("jpeg");
    expect(meta.exif).toBeUndefined();
    expect(thumb).toMatchObject({ contentType: "image/jpeg", width: 480, height: 360 });
  });

  it("turns it upright from EXIF orientation", async () => {
    // 200×100 stored, orientation 6 (rotate 90°): shows as 100×200.
    const input = await solid(200, 100).jpeg().withMetadata({ orientation: 6 }).toBuffer();
    const { image } = await compressImage(input, "image/jpeg");
    expect([image.width, image.height]).toEqual([100, 200]);
  });

  it("never enlarges a small image", async () => {
    const { image } = await compressImage(await solid(300, 200).png().toBuffer(), "image/png");
    expect([image.width, image.height]).toEqual([300, 200]);
  });

  it("keeps real transparency as PNG; an opaque PNG becomes JPEG", async () => {
    const clear = await sharp({ create: { width: 50, height: 50, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
      .png()
      .toBuffer();
    expect((await compressImage(clear, "image/png")).image.contentType).toBe("image/png");
    const opaqueWithAlpha = await sharp({ create: { width: 50, height: 50, channels: 4, background: { r: 9, g: 9, b: 9, alpha: 1 } } })
      .png()
      .toBuffer();
    expect((await compressImage(opaqueWithAlpha, "image/png")).image.contentType).toBe("image/jpeg");
  });

  it("reads WebP and GIF", async () => {
    expect((await compressImage(await solid(64, 64).webp().toBuffer(), "image/webp")).image.contentType).toBe("image/jpeg");
    const gif = await compressImage(await solid(64, 32).gif().toBuffer(), "image/gif");
    expect([gif.image.width, gif.image.height]).toEqual([64, 32]);
  });

  it("needs a decoder for HEIC that sharp can't read, and uses it", async () => {
    const heic = await undecodableHeif();
    await expect(compressImage(heic, "image/heic")).rejects.toBeInstanceOf(UnreadableImage);
    const png = await solid(100, 80).png().toBuffer();
    const { image } = await compressImage(heic, "image/heic", { heic: { toPng: async () => png } });
    expect([image.contentType, image.width, image.height]).toEqual(["image/jpeg", 100, 80]);
  });

  it("never calls the HEIC decoder for garbage that only looks like a HEIC (P2-A)", async () => {
    const calls: number[] = [];
    const heic = { toPng: async () => (calls.push(1), solid(10, 10).png().toBuffer()) };
    await expect(compressImage(samples["image/heic"], "image/heic", { heic })).rejects.toBeInstanceOf(UnreadableImage);
    await expect(compressImage(samples["image/heif"], "image/heif", { heic })).rejects.toBeInstanceOf(UnreadableImage);
    expect(calls).toEqual([]);
  });

  it("never calls the HEIC decoder when the bytes are another format (P2-A)", async () => {
    const calls: number[] = [];
    const heic = { toPng: async () => (calls.push(1), solid(10, 10).png().toBuffer()) };
    await expect(compressImage(await solid(20, 20).png().toBuffer(), "image/heic", { heic })).rejects.toBeInstanceOf(UnreadableImage);
    expect(calls).toEqual([]);
  });

  it("never calls the HEIC decoder for an oversized HEIC header (P2-A)", async () => {
    const calls: number[] = [];
    const heic = { toPng: async () => (calls.push(1), solid(10, 10).png().toBuffer()) };
    await expect(compressImage(await undecodableHeif(10_001, 16), "image/heic", { heic })).rejects.toBeInstanceOf(ImageTooLarge);
    expect(calls).toEqual([]);
  });

  describe("HEIC decoder failures (P2-C)", () => {
    const heic = () => undecodableHeif();
    const errno = (code: string) => Object.assign(new Error(`spawn ffmpeg ${code}`), { code });

    it.each(["ENOENT", "EAGAIN", "EMFILE", "ENOSPC", "ENOMEM"])("%s is retryable, not a rejected photo", async (code) => {
      const err = compressImage(await heic(), "image/heic", { heic: { toPng: async () => Promise.reject(errno(code)) } });
      await expect(err).rejects.toBeInstanceOf(ImageUnavailable);
      await expect(err).rejects.not.toBeInstanceOf(UnreadableImage);
    });

    it("a decoder timeout is retryable", async () => {
      const hung = { toPng: () => run(process.execPath, ["-e", "setTimeout(() => {}, 30000)"], 200).then(() => Buffer.alloc(0)) };
      await expect(compressImage(await heic(), "image/heic", { heic: hung })).rejects.toBeInstanceOf(ImageUnavailable);
    });

    it("a decoder exiting non-zero rejects the photo", async () => {
      const bad = { toPng: () => run(process.execPath, ["-e", "process.exit(1)"], 5000).then(() => Buffer.alloc(0)) };
      await expect(compressImage(await heic(), "image/heic", { heic: bad })).rejects.toBeInstanceOf(UnreadableImage);
    });

    it("the ffmpeg decoder maps a missing binary to retryable and a bad exit to unreadable", async () => {
      const { ffmpegHeicDecoder } = await import("../src/media/image.js");
      await expect(ffmpegHeicDecoder("definitely-not-a-binary-xyz").toPng(Buffer.from("x"))).rejects.toBeInstanceOf(ImageUnavailable);
      await expect(ffmpegHeicDecoder(process.execPath).toPng(Buffer.from("x"))).rejects.toBeInstanceOf(UnreadableImage);
    });
  });

  describe("colour spaces and bit depths (P1-A)", () => {
    const accepted = async (input: Buffer, type: "image/jpeg" | "image/png") => compressImage(input, type);

    it("accepts a 1-channel greyscale PNG and JPEG", async () => {
      const grey = (w: number, h: number) => sharp(Buffer.alloc(w * h, 128), { raw: { width: w, height: h, channels: 1 } }).toColourspace("b-w");
      const png = await grey(64, 48).png().toBuffer();
      expect((await sharp(png).metadata()).channels).toBe(1);
      const a = await accepted(png, "image/png");
      expect([a.image.contentType, a.image.width, a.image.height]).toEqual(["image/jpeg", 64, 48]);
      const jpg = await grey(64, 48).jpeg().toBuffer();
      expect((await sharp(jpg).metadata()).space).toBe("b-w");
      expect((await accepted(jpg, "image/jpeg")).image.width).toBe(64);
    });

    it("keeps a grey+alpha PNG with transparency as PNG", async () => {
      const raw = Buffer.alloc(32 * 32 * 2);
      for (let i = 0; i < raw.length; i += 2) {
        raw[i] = 100;
        raw[i + 1] = i < raw.length / 2 ? 0 : 255;
      }
      const png = await sharp(raw, { raw: { width: 32, height: 32, channels: 2 } }).toColourspace("b-w").png().toBuffer();
      expect((await sharp(png).metadata()).channels).toBe(2);
      const a = await accepted(png, "image/png");
      expect([a.image.contentType, a.image.width, a.image.height]).toEqual(["image/png", 32, 32]);
      const out = await sharp(a.image.data).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
      expect(out.info.channels).toBe(4);
      expect(out.data[3]).toBe(0);
      expect(out.data[out.data.length - 1]).toBe(255);
    });

    it("accepts a 16-bit RGBA PNG with its dimensions and alpha", async () => {
      const w = 40;
      const h = 30;
      const raw = Buffer.alloc(w * h * 4);
      for (let p = 0; p < w * h; p++) raw.set([200, 100, 50, p < (w * h) / 2 ? 0 : 255], p * 4);
      const png = await sharp(raw, { raw: { width: w, height: h, channels: 4 } }).toColourspace("rgb16").png().toBuffer();
      expect((await sharp(png).metadata()).depth).toBe("ushort");
      const a = await accepted(png, "image/png");
      expect([a.image.contentType, a.image.width, a.image.height]).toEqual(["image/png", w, h]);
      expect((await sharp(a.image.data).metadata()).depth).toBe("uchar");
      const out = await sharp(a.image.data).ensureAlpha().raw().toBuffer();
      expect(out[3]).toBe(0);
      expect(out[out.length - 1]).toBe(255);
    });

    it("accepts a CMYK JPEG", async () => {
      const jpg = await sharp({ create: { width: 48, height: 32, channels: 3, background: "#cc6633" } })
        .toColourspace("cmyk")
        .jpeg()
        .toBuffer();
      expect((await sharp(jpg).metadata()).space).toBe("cmyk");
      const a = await accepted(jpg, "image/jpeg");
      expect([a.image.contentType, a.image.width, a.image.height]).toEqual(["image/jpeg", 48, 32]);
    });

    it("accepts a palette PNG with transparency", async () => {
      const png = await sharp({ create: { width: 30, height: 30, channels: 4, background: { r: 200, g: 10, b: 10, alpha: 0.5 } } })
        .png({ palette: true })
        .toBuffer();
      expect((await sharp(png).metadata()).isPalette).toBe(true);
      const a = await accepted(png, "image/png");
      expect([a.image.contentType, a.image.width, a.image.height]).toEqual(["image/png", 30, 30]);
    });
  });

  it("treats a failing HEIC decoder as an unreadable photo", async () => {
    const broken = { toPng: async () => Promise.reject(new Error("ffmpeg exited 1")) };
    await expect(compressImage(await undecodableHeif(), "image/heic", { heic: broken })).rejects.toBeInstanceOf(UnreadableImage);
  });

  describe("size limits (P1-1: decompression bombs)", () => {
    it("refuses a side over 10000 px from the header, before decoding", async () => {
      const wide = await solid(10_001, 10).png().toBuffer();
      expect(wide.length).toBeLessThan(100_000);
      await expect(compressImage(wide, "image/png")).rejects.toBeInstanceOf(ImageTooLarge);
      await expect(compressImage(await solid(10, 10_001).png().toBuffer(), "image/png")).rejects.toBeInstanceOf(ImageTooLarge);
    });

    it("refuses over 26 megapixels even with both sides under 10000 px", async () => {
      const big = await solid(6500, 6500).png().toBuffer();
      expect(big.length).toBeLessThan(1_000_000);
      await expect(compressImage(big, "image/png")).rejects.toBeInstanceOf(ImageTooLarge);
    });

    it("takes the default iPhone photo (5712x4284, 24.5 MP) and exactly 26 MP (5200x5000), as JPEG and PNG", async () => {
      const iphone = await solid(5712, 4284).jpeg().toBuffer();
      expect((await compressImage(iphone, "image/jpeg")).image.width).toBe(1920);
      expect((await compressImage(await solid(5712, 4284).png().toBuffer(), "image/png")).image.width).toBe(1920);
      expect((await compressImage(await solid(5200, 5000).png().toBuffer(), "image/png")).image.width).toBe(1920);
    });

    it("takes a 5712x4284 HEIC decoded to PNG by the decoder", async () => {
      const png = await solid(5712, 4284).png().toBuffer();
      const { image } = await compressImage(await undecodableHeif(), "image/heic", { heic: { toPng: async () => png } });
      expect(image.width).toBe(1920);
    });

    it("refuses just over 26 MP (5100x5100), as JPEG and PNG", async () => {
      await expect(compressImage(await solid(5100, 5100).png().toBuffer(), "image/png")).rejects.toBeInstanceOf(ImageTooLarge);
      await expect(compressImage(await solid(5100, 5100).jpeg().toBuffer(), "image/jpeg")).rejects.toBeInstanceOf(ImageTooLarge);
    });

    it("refuses a HEIC that decodes to just over 26 MP", async () => {
      const png = await solid(5100, 5100).png().toBuffer();
      await expect(compressImage(await undecodableHeif(), "image/heic", { heic: { toPng: async () => png } })).rejects.toBeInstanceOf(ImageTooLarge);
    });

    it("an oversized image is an UnreadableImage too, so callers refuse it as a 4xx", async () => {
      await expect(compressImage(await solid(10_001, 10).png().toBuffer(), "image/png")).rejects.toBeInstanceOf(UnreadableImage);
    });

    it("still takes a large normal photo and a wide panorama under the limits", async () => {
      expect((await compressImage(await solid(6000, 4000).jpeg().toBuffer(), "image/jpeg")).image.width).toBe(1920);
      expect((await compressImage(await solid(9_000, 1000).jpeg().toBuffer(), "image/jpeg")).image.width).toBe(1920);
    });

    it("refuses a HEIC that decodes to an oversized picture", async () => {
      const png = await solid(10_001, 10).png().toBuffer();
      await expect(compressImage(await undecodableHeif(), "image/heic", { heic: { toPng: async () => png } })).rejects.toBeInstanceOf(ImageTooLarge);
    });
  });

  it("the too-large message is plain, valid UTF-8 text", async () => {
    expect(imageTooLargeMessage).toBe("That photo is too large to use. Try one under 26 megapixels (about 5000 x 5000).");
    expect(imageTooLargeMessage).not.toContain("\ufffd");
    expect(imageTooLargeMessage).toMatch(/^[\x20-\x7e]+$/);
    const read = (await import("node:fs")).readFileSync(new URL("../src/media/image.ts", import.meta.url));
    expect(() => new TextDecoder("utf-8", { fatal: true }).decode(read)).not.toThrow();
  });

  it("refuses bytes whose header isn't the sniffed type", async () => {
    await expect(compressImage(await solid(20, 20).png().toBuffer(), "image/jpeg")).rejects.toBeInstanceOf(UnreadableImage);
    await expect(compressImage(await solid(20, 20).jpeg().toBuffer(), "image/png")).rejects.toBeInstanceOf(UnreadableImage);
  });

  it("an encoding failure is an UnreadableImage, so the upload is refused for good (M-5)", async () => {
    // A truncated PNG passes the header check and fails while its pixels are read.
    const full = await sharp(randomBytes(400 * 400 * 3), { raw: { width: 400, height: 400, channels: 3 } }).png().toBuffer();
    await expect(compressImage(full.subarray(0, Math.floor(full.length / 2)), "image/png")).rejects.toBeInstanceOf(UnreadableImage);
  });

  describe("the decode slot (M-2/M-3)", () => {
    const hold = () => {
      let open!: () => void;
      const gate = new Promise<void>((r) => (open = r));
      return { gate, open };
    };

    it("runs one decode at a time and reads inside the slot, not while waiting", async () => {
      const first = hold();
      const events: string[] = [];
      const a = withDecodeSlot(async () => {
        events.push("a start");
        await first.gate;
        events.push("a end");
      });
      const png = await solid(40, 40).png().toBuffer();
      const b = compressImage(async () => {
        events.push("b load");
        return png;
      }, "image/png");
      await new Promise((r) => setTimeout(r, 50));
      expect(events).toEqual(["a start"]);
      first.open();
      await a;
      expect((await b).image.width).toBe(40);
      expect(events).toEqual(["a start", "a end", "b load"]);
    });

    it("refuses with ImageBusy once 8 are waiting, and recovers", async () => {
      const g = hold();
      const slots = Array.from({ length: 1 + maxWaiting }, () => withDecodeSlot(() => g.gate));
      expect(maxWaiting).toBe(8);
      await expect(withDecodeSlot(async () => 1)).rejects.toBeInstanceOf(ImageBusy);
      await expect(withDecodeSlot(async () => 1)).rejects.toThrow("Photos are busy right now. Try again in a moment.");
      g.open();
      await Promise.all(slots);
      await expect(withDecodeSlot(async () => 2)).resolves.toBe(2);
    });

    describe("a loader that never resolves (P2-B)", () => {
      afterEach(() => vi.useRealTimers());

      it("times out after 30 s with ImageUnavailable, freeing the slot for the next decode", async () => {
        vi.useFakeTimers();
        expect(loaderTimeoutMs).toBe(30_000);
        const stuck = compressImage(() => new Promise<Buffer>(() => undefined), "image/png");
        const stuckResult = expect(stuck).rejects.toBeInstanceOf(ImageUnavailable);
        const png = await solid(40, 40).png().toBuffer();
        const next = compressImage(async () => png, "image/png");
        await vi.advanceTimersByTimeAsync(29_999);
        let settled = false;
        void next.then(() => (settled = true));
        await vi.advanceTimersByTimeAsync(0);
        expect(settled).toBe(false);
        await vi.advanceTimersByTimeAsync(1);
        await stuckResult;
        vi.useRealTimers();
        expect((await next).image.width).toBe(40);
        await expect(withDecodeSlot(async () => 4)).resolves.toBe(4);
      });
    });

    it("a failing loader frees the slot", async () => {
      await expect(compressImage(async () => Promise.reject(new Error("x")), "image/png")).rejects.toThrow("x");
      await expect(withDecodeSlot(async () => 3)).resolves.toBe(3);
    });
  });

  it("run() rejects as soon as the process exits, with its stderr", async () => {
    await expect(run(process.execPath, ["-e", "console.error('boom');process.exit(3)"], 5000)).rejects.toThrow(/exited 3/);
  });

  it("run() kills a process that outlives its timeout", async () => {
    const started = Date.now();
    await expect(run(process.execPath, ["-e", "setTimeout(() => {}, 30000)"], 300)).rejects.toThrow(/timed out/);
    expect(Date.now() - started).toBeLessThan(10_000);
    await expect(run(process.execPath, ["-e", "0"], 5000)).resolves.toBeUndefined();
  });

  it("refuses bytes that aren't an image", async () => {
    await expect(compressImage(Buffer.from("nope"), "image/jpeg")).rejects.toBeInstanceOf(UnreadableImage);
  });
});

describe("transcode module", () => {
  it("builds ffmpeg arguments for the standard MP4", () => {
    const args = transcodeArgs("in.mov", "out.mp4");
    const after = (flag: string) => args[args.indexOf(flag) + 1];
    expect(args.slice(-1)).toEqual(["out.mp4"]);
    expect(after("-i")).toBe("in.mov");
    expect(after("-c:v")).toBe("libx264");
    expect(after("-profile:v")).toBe("high");
    expect(after("-crf")).toBe("23");
    expect(after("-maxrate")).toBe("5000k");
    expect(after("-fpsmax")).toBe("30");
    expect(after("-c:a")).toBe("aac");
    expect(after("-b:a")).toBe("128k");
    expect(after("-movflags")).toBe("+faststart");
    expect(after("-map_metadata")).toBe("-1");
    expect(after("-vf")).toContain("min(1920,iw)");
    expect(after("-vf")).toContain("force_divisible_by=2");
    expect(after("-vf")).toContain("format=yuv420p");
    // Silent videos stay valid: the audio stream is optional.
    expect(args).toContain("0:a:0?");
    expect(mediaStandard.video).toMatchObject({ crf: 23, maxFps: 30, maxVideoBitrateKbps: 5000 });
  });

  it("builds the poster's arguments", () => {
    const args = posterArgs("in.mp4", "p.jpg");
    expect(args).toEqual(expect.arrayContaining(["-frames:v", "1", "p.jpg"]));
    expect(args[args.indexOf("-vf") + 1]).toContain("min(480,iw)");
  });

  it("moves through the upload statuses", () => {
    expect(nextStatus("pending", "image_saved")).toBe("ready");
    expect(nextStatus("pending", "video_queued")).toBe("processing");
    expect(nextStatus("pending", "rejected")).toBe("failed");
    expect(nextStatus("processing", "transcoded")).toBe("ready");
    expect(nextStatus("processing", "failed")).toBe("failed");
    expect(() => nextStatus("ready", "transcoded")).toThrow();
    expect(() => nextStatus("pending", "transcoded")).toThrow();
    expect(() => nextStatus("failed", "image_saved")).toThrow();
  });

  describe("runTranscodeJob", () => {
    const job = { uploadId: "up1", input: "uploads/raw/u1/up1", output: "media/u1/up1.mp4", poster: "media/u1/up1_poster.jpg" };
    let store: FakeStore;
    let storage: FakeMediaStorage;
    beforeEach(() => {
      store = new FakeStore();
      storage = new FakeMediaStorage();
      store.put("uploads/up1", { uid: "u1", status: "processing" });
      store.put("transcodeJobs/up1", { status: "queued" });
      storage.files.set(job.input, { data: Buffer.from("raw video") });
    });
    /** Writes each command's output file, like ffmpeg would. */
    const fakeFfmpeg = async (args: string[]) => writeFile(args[args.length - 1], `made from ${args[args.indexOf("-i") + 1]}`);

    it("saves the video and poster, deletes the raw file, marks it ready", async () => {
      expect(await runTranscodeJob(job, { store, storage, ffmpeg: fakeFfmpeg })).toBe("ready");
      expect(storage.files.get(job.output)?.contentType).toBe("video/mp4");
      expect(storage.files.get(job.poster)?.contentType).toBe("image/jpeg");
      expect(storage.files.has(job.input)).toBe(false);
      expect(store.doc("uploads/up1")).toMatchObject({ status: "ready", path: job.output, thumbPath: job.poster });
      expect(store.doc("transcodeJobs/up1")).toMatchObject({ status: "done" });
    });

    it("marks it failed with the reason when ffmpeg fails, keeping the raw file", async () => {
      const broken = async () => {
        throw new Error("Invalid data found when processing input");
      };
      expect(await runTranscodeJob(job, { store, storage, ffmpeg: broken })).toBe("failed");
      expect(store.doc("uploads/up1")).toMatchObject({ status: "failed", error: "Invalid data found when processing input" });
      expect(store.doc("transcodeJobs/up1")).toMatchObject({ status: "failed" });
    });

    it("leaves an upload that isn't processing alone (runs twice safely)", async () => {
      store.put("uploads/up1", { uid: "u1", status: "ready" });
      let ran = false;
      expect(await runTranscodeJob(job, { store, storage, ffmpeg: async () => void (ran = true) })).toBe("ready");
      expect(ran).toBe(false);
    });
  });
});

describe("uploads API", () => {
  const now = Date.UTC(2026, 10, 11, 12);
  let store: FakeStore;
  let storage: FakeMediaStorage;
  let queued: string[];
  let app: ReturnType<typeof buildApp>;
  const call = (url: string, body: object = {}, uid = "u1") =>
    app.inject({ method: "POST", url, payload: body, headers: { authorization: `Bearer token:${uid}` } });
  const jpeg = () => sharp({ create: { width: 2400, height: 1200, channels: 3, background: "#123456" } }).jpeg().toBuffer();

  beforeEach(() => {
    store = new FakeStore(() => now);
    storage = new FakeMediaStorage();
    queued = [];
    app = buildApp({
      verifier: new FakeVerifier(),
      users: new FakeUsers(),
      teams: new FakeTeamRepository(),
      store,
      media: storage,
      transcodeQueue: { enqueue: async (id) => void queued.push(id) },
      now: () => now,
    });
    store.put("teams/t1", {
      ownerId: "owner",
      members: { owner: "owner", p1: "player", mgr: "player" },
      memberIds: ["owner", "p1", "mgr"],
      memberPerms: { mgr: ["manageTeam"] },
      memberRoles: { p1: ["chatter"] },
    });
    store.put("teams/t1/chats/c1", { writeRoles: ["chatter"], writeUsers: [] });
    store.put("profiles/u2", { name: "U2", adult: true });
    store.put("conversations/u1_u2", { participants: ["u1", "u2"], status: "accepted" });
    // Native video upload is open (meta/flags; the flag-off cases set their own).
    store.put("meta/flags", { videoUploads: true });
  });

  async function upload(body: object, data: Buffer | null, uid = "u1") {
    const res = await call("/v1/uploads", body, uid);
    if (res.statusCode !== 201) return { res, done: null };
    const { id } = res.json();
    if (data) storage.files.set(`uploads/raw/${uid}/${id}`, { data });
    return { res, id: id as string, done: await call(`/v1/uploads/${id}/complete`, {}, uid) };
  }

  it("signs a URL for the caller's raw path and records the upload", async () => {
    const res = await call("/v1/uploads", { purpose: "avatar", contentType: "image/heic", size: 2_000_000 });
    expect(res.statusCode).toBe(201);
    const { id, uploadUrl, headers, expiresAt } = res.json();
    expect(uploadUrl).toBe(`signed:uploads/raw/u1/${id}`);
    expect(headers).toEqual({ "content-type": "image/heic", "x-goog-content-length-range": "0,10485760" });
    expect(expiresAt).toBe(new Date(now + 15 * 60_000).toISOString());
    expect(store.doc(`uploads/${id}`)).toMatchObject({ uid: "u1", purpose: "avatar", status: "pending", rawPath: `uploads/raw/u1/${id}` });
  });

  it("checks size limits and types up front", async () => {
    expect((await call("/v1/uploads", { purpose: "avatar", contentType: "image/jpeg", size: 11 * 1024 * 1024 })).statusCode).toBe(400);
    expect((await call("/v1/uploads", { purpose: "avatar", contentType: "video/mp4", size: 1000 })).statusCode).toBe(400);
    expect((await call("/v1/uploads", { purpose: "post", itemId: "i1", contentType: "application/pdf", size: 1000 })).statusCode).toBe(400);
  });

  it("team photos and film need manageTeam (storage.rules)", async () => {
    const body = { purpose: "teamVideo", itemId: "i1", contentType: "video/quicktime", size: 1000, targetId: "t1" };
    expect((await call("/v1/uploads", body, "p1")).statusCode).toBe(403);
    expect((await call("/v1/uploads", body, "mgr")).statusCode).toBe(201);
    expect((await call("/v1/uploads", { ...body, targetId: "nope" }, "owner")).statusCode).toBe(404);
  });

  it("chat files need write access to the room, or a place in the conversation", async () => {
    const room = { purpose: "chat", itemId: "i1", contentType: "image/jpeg", size: 1000, targetId: "teams/t1/chats/c1" };
    expect((await call("/v1/uploads", room, "p1")).statusCode).toBe(201);
    expect((await call("/v1/uploads", room, "mgr")).statusCode).toBe(403);
    expect((await call("/v1/uploads", room, "owner")).statusCode).toBe(201);
    expect((await call("/v1/uploads", room, "stranger")).statusCode).toBe(403);
    const dm = { purpose: "chat", itemId: "i1", contentType: "image/jpeg", size: 1000, targetId: "conversations/u1_u2" };
    expect((await call("/v1/uploads", dm, "u1")).statusCode).toBe(201);
    expect((await call("/v1/uploads", dm, "u3")).statusCode).toBe(403);
    store.put("conversations/g-abc", { participants: ["u1", "u5"] });
    const group = { ...dm, targetId: "conversations/g-abc" };
    expect((await call("/v1/uploads", group, "u5")).statusCode).toBe(201);
    expect((await call("/v1/uploads", group, "u3")).statusCode).toBe(403);
    expect((await call("/v1/uploads", { ...dm, targetId: undefined }, "u1")).statusCode).toBe(400);
    // Every purpose but avatar names the post, video or message.
    const noItem = await call("/v1/uploads", { purpose: "post", contentType: "image/jpeg", size: 1000 }, "u1");
    expect(noItem.statusCode).toBe(400);
    expect(noItem.json().error.fields).toHaveProperty("itemId");
    expect((await call("/v1/uploads", { purpose: "post", itemId: "a/b", contentType: "image/jpeg", size: 1000 }, "u1")).statusCode).toBe(400);
  });

  it("compresses a photo on complete and deletes the raw file", async () => {
    const data = await jpeg();
    const { id, done } = await upload({ purpose: "post", itemId: "i1", contentType: "image/jpeg", size: data.length }, data);
    expect(done!.statusCode).toBe(200);
    expect(done!.json()).toEqual({
      id,
      status: "ready",
      path: `users/u1/posts/i1/${id}/${id}.jpg`,
      thumbPath: `users/u1/posts/i1/${id}/${id}_thumb.jpg`,
      contentType: "image/jpeg",
      width: 1920,
      height: 960,
    });
    expect(storage.files.has(`uploads/raw/u1/${id}`)).toBe(false);
    expect(storage.files.get(`users/u1/posts/i1/${id}/${id}.jpg`)?.contentType).toBe("image/jpeg");
    expect(store.doc(`uploads/${id}`)).toMatchObject({ status: "ready", sniffedType: "image/jpeg" });
    // Completing again just answers.
    expect((await call(`/v1/uploads/${id}/complete`)).json().status).toBe("ready");
  });

  it("goes by the bytes, not the declared type", async () => {
    // Declared a photo, actually a video: an avatar can't be a video.
    const { done, id } = await upload({ purpose: "avatar", contentType: "image/jpeg", size: 100 }, samples["video/mp4"]);
    expect(done!.statusCode).toBe(400);
    expect(done!.json().error.message).toBe("Videos can't be uploaded here.");
    expect(store.doc(`uploads/${id}`)).toMatchObject({ status: "failed" });
    expect(storage.files.has(`uploads/raw/u1/${id}`)).toBe(false);
  });

  it("refuses files that aren't media, and checks the real size", async () => {
    const junk = await upload({ purpose: "post", itemId: "i1", contentType: "image/png", size: 10 }, Buffer.from("MZ executable"));
    expect(junk.done!.json().error.message).toBe("That file isn't a photo or video we can use.");
    const big = Buffer.concat([await jpeg(), Buffer.alloc(10 * 1024 * 1024)]);
    const tooBig = await upload({ purpose: "post", itemId: "i1", contentType: "image/jpeg", size: 1000 }, big);
    expect(tooBig.done!.json().error.message).toBe("That file is too big. The most is 10 MB.");
  });

  describe("video uploads flag (meta/flags.videoUploads)", () => {
    const videoBodies = [
      { purpose: "post", itemId: "i1", contentType: "video/mp4", size: 1000 },
      { purpose: "teamVideo", itemId: "i1", contentType: "video/quicktime", size: 1000, targetId: "t1" },
      { purpose: "chat", itemId: "i1", contentType: "video/mp4", size: 1000, targetId: "conversations/u1_u2" },
      // Sent as a file, named like a video.
      { purpose: "chat", itemId: "i1", contentType: "application/octet-stream", size: 1000, name: "clip.MOV", targetId: "conversations/u1_u2" },
    ];
    const off: Array<[string, () => void]> = [
      ["false", () => store.put("meta/flags", { videoUploads: false })],
      ["a non-boolean", () => store.put("meta/flags", { videoUploads: "true" })],
      ["missing", () => store.docs.delete("meta/flags")],
    ];

    it.each(off)("refuses every kind of video up front when the flag is %s", async (_, set) => {
      set();
      for (const body of videoBodies) {
        const res = await call("/v1/uploads", body, body.targetId === "t1" ? "mgr" : "u1");
        expect(res.statusCode).toBe(412);
        expect(res.json().error.message).toBe("Video uploads aren't available right now.");
      }
      expect([...store.docs.keys()].filter((k) => k.startsWith("uploads/"))).toEqual([]);
    });

    it("fails closed when the flag can't be read", async () => {
      const get = store.get.bind(store);
      store.get = async (path: string) => {
        if (path === "meta/flags") throw new Error("unavailable");
        return get(path);
      };
      const res = await call("/v1/uploads", videoBodies[2]);
      expect(res.statusCode).toBe(412);
    });

    it("still takes photos and documents", async () => {
      store.put("meta/flags", { videoUploads: false });
      expect((await call("/v1/uploads", { purpose: "post", itemId: "i1", contentType: "image/jpeg", size: 1000 })).statusCode).toBe(201);
      const doc = { purpose: "chat", itemId: "i2", contentType: "application/pdf", size: 1000, name: "plan.pdf", targetId: "conversations/u1_u2" };
      expect((await call("/v1/uploads", doc)).statusCode).toBe(201);
    });

    it("refuses on complete a video whose flag was turned off after the URL was signed, and deletes it", async () => {
      const res = await call("/v1/uploads", videoBodies[2]);
      expect(res.statusCode).toBe(201);
      const { id } = res.json();
      storage.files.set(`uploads/raw/u1/${id}`, { data: samples["video/mp4"] });
      store.put("meta/flags", { videoUploads: false });
      const done = await call(`/v1/uploads/${id}/complete`);
      expect(done.statusCode).toBe(412);
      expect(storage.files.has(`uploads/raw/u1/${id}`)).toBe(false);
      expect(store.doc(`uploads/${id}`)).toMatchObject({ status: "failed" });
    });

    it("refuses a video sent as a document, by its bytes, on complete", async () => {
      store.put("meta/flags", { videoUploads: true });
      const res = await call("/v1/uploads", { purpose: "chat", itemId: "i1", contentType: "application/pdf", size: 1000, name: "plan.pdf", targetId: "conversations/u1_u2" });
      const { id } = res.json();
      storage.files.set(`uploads/raw/u1/${id}`, { data: samples["video/mp4"] });
      store.put("meta/flags", { videoUploads: false });
      expect((await call(`/v1/uploads/${id}/complete`)).statusCode).toBe(412);
    });
  });

  it("queues a video for transcoding", async () => {
    const { id, done } = await upload({ purpose: "post", itemId: "i1", contentType: "video/quicktime", size: 1000 }, samples["video/quicktime"]);
    expect(done!.json()).toEqual({ id, status: "processing" });
    expect(store.doc(`uploads/${id}`)).toMatchObject({ status: "processing", sniffedType: "video/quicktime" });
    expect(store.doc(`transcodeJobs/${id}`)).toMatchObject({
      input: `uploads/raw/u1/${id}`,
      output: `users/u1/posts/i1/${id}/${id}.mp4`,
      poster: `users/u1/posts/i1/${id}/${id}_poster.jpg`,
      status: "queued",
    });
    expect(queued).toEqual([id]);
  });

  it("refuses videos outside chat while there's no transcode job, up front and by their bytes", async () => {
    const bare = buildApp({ verifier: new FakeVerifier(), users: new FakeUsers(), teams: new FakeTeamRepository(), store, media: storage, now: () => now });
    const post = (url: string, body: object = {}) => bare.inject({ method: "POST", url, payload: body, headers: { authorization: "Bearer token:u1" } });
    const asked = await post("/v1/uploads", { purpose: "post", itemId: "i1", contentType: "video/mp4", size: 1000 });
    expect(asked.statusCode).toBe(412);
    expect(asked.json().error.message).toBe("Video uploads aren't available here yet.");
    // Who may upload is checked first.
    const film = { purpose: "teamVideo", itemId: "i1", contentType: "video/mp4", size: 1000, targetId: "t1" };
    expect((await bare.inject({ method: "POST", url: "/v1/uploads", payload: film, headers: { authorization: "Bearer token:p1" } })).statusCode).toBe(403);
    // Declared a photo, actually a video.
    const res = await post("/v1/uploads", { purpose: "post", itemId: "i1", contentType: "image/jpeg", size: 1000 });
    const { id } = res.json();
    storage.files.set(`uploads/raw/u1/${id}`, { data: samples["video/mp4"] });
    expect((await post(`/v1/uploads/${id}/complete`)).statusCode).toBe(412);
    expect(store.doc(`uploads/${id}`)).toMatchObject({ status: "failed" });
    expect(store.doc(`transcodeJobs/${id}`)).toBeUndefined();
    expect(storage.files.has(`uploads/raw/u1/${id}`)).toBe(false);
    // Chat videos are stored as sent, so they still work.
    const chat = await post("/v1/uploads", { purpose: "chat", targetId: "conversations/u1_u2", itemId: "m1", contentType: "video/mp4", name: "c.mp4", size: 1000 });
    expect(chat.statusCode).toBe(201);
  });

  describe("chat files and videos, stored as sent like the app's (storage.rules attachmentSizeOk)", () => {
    const MB = 1024 * 1024;
    const dm = { purpose: "chat", targetId: "conversations/u1_u2", itemId: "m1" };
    const pdf = Buffer.from("%PDF-1.7 a small document");

    it("keeps any file in the message's folder, with its name and declared document type", async () => {
      const { res, id, done } = await upload({ ...dm, contentType: "application/pdf", name: "Line calls.pdf", size: pdf.length }, pdf);
      expect(res.statusCode).toBe(201);
      expect(storage.signed.at(-1)!.maxBytes).toBe(10 * MB);
      expect(done!.json()).toEqual({ id, status: "ready", path: `conversations/u1_u2/u1/m1/${id}-Line calls.pdf`, contentType: "application/pdf" });
      expect(storage.files.get(`conversations/u1_u2/u1/m1/${id}-Line calls.pdf`)).toMatchObject({ data: pdf, contentType: "application/pdf" });
      expect(storage.files.has(`uploads/raw/u1/${id}`)).toBe(false);
      expect(store.doc(`uploads/${id}`)).toMatchObject({ status: "ready", name: "Line calls.pdf", actualSize: pdf.length });
      expect(queued).toEqual([]);
    });

    it("never lets a name add a path segment", async () => {
      const { id, done } = await upload({ ...dm, contentType: "application/octet-stream", name: "../../users/u2/x.bin", size: 4 }, Buffer.from("data"));
      expect(done!.json().path).toBe(`conversations/u1_u2/u1/m1/${id}-.._.._users_u2_x.bin`);
    });

    it("refuses types that could run in a browser, and documents outside chat", async () => {
      for (const contentType of ["text/html", "image/svg+xml", "application/javascript"]) {
        expect((await call("/v1/uploads", { ...dm, contentType, size: 10 })).statusCode).toBe(400);
      }
      expect((await call("/v1/uploads", { purpose: "avatar", contentType: "application/pdf", size: 1000 })).statusCode).toBe(400);
      expect((await call("/v1/uploads", { purpose: "post", itemId: "i1", contentType: "application/pdf", size: 1000 })).statusCode).toBe(400);
      expect((await call("/v1/uploads", { purpose: "teamImage", targetId: "t1", itemId: "i1", contentType: "application/zip", size: 1000 }, "owner")).statusCode).toBe(400);
    });

    it("stores what isn't a confirmed photo or video as application/octet-stream", async () => {
      const { done } = await upload({ ...dm, contentType: "image/jpeg", name: "fake.jpg", size: 9 }, Buffer.from("not a jpg"));
      expect(done!.json()).toMatchObject({ status: "ready", contentType: "application/octet-stream" });
      const video = await upload({ ...dm, contentType: "video/mp4", name: "fake.mp4", size: 9 }, Buffer.from("not a mp4"));
      expect(video.done!.json()).toMatchObject({ status: "ready", contentType: "application/octet-stream" });
    });

    it("still compresses photos", async () => {
      const data = await jpeg();
      const { id, done } = await upload({ ...dm, contentType: "image/jpeg", name: "photo.jpg", size: data.length }, data);
      expect(done!.json()).toMatchObject({ status: "ready", path: `conversations/u1_u2/u1/m1/${id}.jpg`, width: 1920 });
    });

    it("stores a video as sent, typed by its bytes, without transcoding", async () => {
      const { id, done } = await upload({ ...dm, contentType: "video/quicktime", name: "huck.mov", size: 1000 }, samples["video/quicktime"]);
      expect(storage.signed.at(-1)!.maxBytes).toBe(100 * MB);
      expect(done!.json()).toEqual({ id, status: "ready", path: `conversations/u1_u2/u1/m1/${id}-huck.mov`, contentType: "video/quicktime" });
      expect(store.doc(`transcodeJobs/${id}`)).toBeUndefined();
      expect(queued).toEqual([]);
      const room = await upload({ purpose: "chat", targetId: "teams/t1/chats/c1", itemId: "m2", contentType: "video/webm", size: 1000 }, samples["video/webm"], "p1");
      expect(room.done!.json()).toMatchObject({ status: "ready", path: `teams/t1/chats/c1/p1/m2/${room.id}-${room.id}.webm`, contentType: "video/webm" });
    });

    // attachmentSizeOk: size <= 10 MB || (size <= 100 MB && a video's name && a video/* or unknown type).
    it("takes 10 MB of anything", async () => {
      expect((await call("/v1/uploads", { ...dm, contentType: "application/zip", name: "a.zip", size: 10 * MB })).statusCode).toBe(201);
      expect((await call("/v1/uploads", { ...dm, contentType: "application/zip", name: "a.zip", size: 10 * MB + 1 })).statusCode).toBe(400);
      const big = Buffer.concat([pdf, Buffer.alloc(10 * MB)]);
      const tooBig = await upload({ ...dm, contentType: "application/pdf", name: "a.pdf", size: 1000 }, big);
      expect(tooBig.done!.json().error.message).toBe("That file is too big. The most is 10 MB.");
      expect(storage.files.has(`uploads/raw/u1/${tooBig.id}`)).toBe(false);
    });

    it("takes up to 100 MB only of a video named like one", async () => {
      const ok = { ...dm, contentType: "video/mp4", name: "game.mp4", size: 100 * MB };
      expect((await call("/v1/uploads", ok)).statusCode).toBe(201);
      expect((await call("/v1/uploads", { ...ok, size: 100 * MB + 1 })).statusCode).toBe(400);
      // Not named like a video.
      expect((await call("/v1/uploads", { ...ok, contentType: "video/x-matroska", name: "game.mkv" })).statusCode).toBe(400);
      expect((await call("/v1/uploads", { ...ok, name: "game.bin" })).statusCode).toBe(400);
      // Not a video type (an unknown one may be).
      expect((await call("/v1/uploads", { ...ok, contentType: "application/zip" })).statusCode).toBe(400);
      expect((await call("/v1/uploads", { ...ok, contentType: "application/octet-stream" })).statusCode).toBe(201);
      // Unknown bytes over 10 MB aren't a video, whatever the name says.
      const big = Buffer.concat([pdf, Buffer.alloc(10 * MB)]);
      const fake = await upload({ ...dm, contentType: "application/octet-stream", name: "game.mp4", size: 1000 }, big);
      expect(fake.done!.json().error.message).toBe("That file is too big. The most is 10 MB.");
      const mkv = await upload(
        { ...dm, contentType: "video/x-matroska", name: "game.mkv", size: 1000 },
        Buffer.concat([samples["video/x-matroska"], Buffer.alloc(10 * MB)]),
      );
      expect(mkv.done!.json().error.message).toBe("That file is too big. The most is 10 MB.");
    });

    it("leaves other purposes' videos to the transcoder", async () => {
      const { done } = await upload({ purpose: "post", itemId: "i1", contentType: "video/mp4", size: 1000 }, samples["video/mp4"]);
      expect(done!.json().status).toBe("processing");
    });
  });

  describe("chat files: conversation, daily quota, generations, removing", () => {
    const MB = 1024 * 1024;
    const dm = { purpose: "chat", targetId: "conversations/u1_u2", itemId: "m1" };
    const pdf = Buffer.from("%PDF-1.7 a small document");
    const del = (id: string | undefined, uid = "u1") => app.inject({ method: "DELETE", url: `/v1/uploads/${id}`, headers: { authorization: `Bearer token:${uid}` } });
    const today = new Date(now).toISOString().slice(0, 10);

    it("needs a direct conversation that exists and has the caller", async () => {
      const body = { ...dm, targetId: "conversations/u1_u9", contentType: "application/pdf", size: 10 };
      expect((await call("/v1/uploads", body)).statusCode).toBe(403);
      store.put("conversations/u1_u9", { participants: ["u9"] });
      expect((await call("/v1/uploads", body)).statusCode).toBe(403);
      store.put("conversations/u1_u9", { participants: ["u1", "u9"] });
      expect((await call("/v1/uploads", body)).statusCode).toBe(201);
    });

    it("counts files asked for each day, and stops at the quota", async () => {
      const body = { ...dm, contentType: "application/pdf", size: 10 };
      expect((await call("/v1/uploads", body)).statusCode).toBe(201);
      expect(store.doc("uploadQuotas/u1")).toMatchObject({ day: today, files: 1, bytes: 0 });
      store.put("uploadQuotas/u1", { day: today, files: 200, bytes: 0 });
      const over = await call("/v1/uploads", body);
      expect(over.statusCode).toBe(429);
      expect(over.json().error.message).toContain("200 files or 2 GB a day");
      // Yesterday's count doesn't carry over, and other purposes don't count.
      store.put("uploadQuotas/u1", { day: "2026-11-10", files: 200, bytes: 2048 * MB });
      expect((await call("/v1/uploads", body)).statusCode).toBe(201);
      expect(store.doc("uploadQuotas/u1")).toMatchObject({ day: today, files: 1, bytes: 0 });
      store.put("uploadQuotas/u1", { day: today, files: 200, bytes: 0 });
      expect((await call("/v1/uploads", { purpose: "post", itemId: "i1", contentType: "image/jpeg", size: 10 })).statusCode).toBe(201);
    });

    it("counts the bytes received, refusing a file past the day's 2 GB", async () => {
      store.put("uploadQuotas/u1", { day: today, files: 3, bytes: 2048 * MB - 100 });
      // Declared too big for what's left.
      expect((await call("/v1/uploads", { ...dm, contentType: "application/pdf", size: 101 })).statusCode).toBe(429);
      // Declared small, sent bigger.
      const sent = Buffer.concat([pdf, Buffer.alloc(200)]);
      const { id, done } = await upload({ ...dm, contentType: "application/pdf", size: 10 }, sent);
      expect(done!.statusCode).toBe(429);
      expect(store.doc(`uploads/${id}`)).toMatchObject({ status: "failed" });
      expect(storage.files.has(`uploads/raw/u1/${id}`)).toBe(false);
      expect(store.doc("uploadQuotas/u1")).toMatchObject({ files: 4, bytes: 2048 * MB - 100 });
      const fits = await upload({ ...dm, contentType: "application/pdf", size: pdf.length }, pdf);
      expect(fits.done!.statusCode).toBe(200);
      expect(store.doc("uploadQuotas/u1")).toMatchObject({ files: 5, bytes: 2048 * MB - 100 + pdf.length });
    });

    it("copies only the generation it checked (a second PUT can't swap the bytes)", async () => {
      const res = await call("/v1/uploads", { ...dm, contentType: "application/pdf", name: "a.pdf", size: pdf.length });
      const { id } = res.json();
      const raw = `uploads/raw/u1/${id}`;
      storage.files.set(raw, { data: pdf });
      storage.beforeCopy = () => storage.files.set(raw, { data: Buffer.from("<html>swapped</html>") });
      const done = await call(`/v1/uploads/${id}/complete`);
      expect(done.statusCode).toBe(412);
      expect(storage.files.has(`conversations/u1_u2/u1/m1/${id}-a.pdf`)).toBe(false);
      expect(store.doc(`uploads/${id}`)).toMatchObject({ status: "failed" });
    });

    it("refuses a copy that isn't the size it checked", async () => {
      storage.copy = async (_from, to, contentType) => void storage.files.set(to, { data: Buffer.from("x"), contentType });
      const { id, done } = await upload({ ...dm, contentType: "application/pdf", name: "a.pdf", size: pdf.length }, pdf);
      expect(done!.statusCode).toBe(412);
      expect(storage.files.has(`conversations/u1_u2/u1/m1/${id}-a.pdf`)).toBe(false);
    });

    it("removes an unsent file for its owner, deleting what was stored", async () => {
      const { id, done } = await upload({ ...dm, contentType: "application/pdf", name: "a.pdf", size: pdf.length }, pdf);
      const path = done!.json().path as string;
      expect(storage.files.has(path)).toBe(true);
      expect((await del(id, "u2")).statusCode).toBe(404);
      expect((await del(id)).statusCode).toBe(204);
      expect(storage.files.has(path)).toBe(false);
      expect(store.doc(`uploads/${id}`)).toMatchObject({ status: "removed" });
      expect((await del(id)).statusCode).toBe(204);
      // It can't be sent after that.
      const send = await call("/v1/conversations/u1_u2/messages", { id: "m1", text: "", uploadIds: [id] });
      expect(send.statusCode).toBe(400);
      expect(send.json().error.message).toBe("A file was removed. Attach it again.");
    });

    it("removes a compressed photo and its thumbnail", async () => {
      const data = await jpeg();
      const { id, done } = await upload({ ...dm, contentType: "image/jpeg", name: "p.jpg", size: data.length }, data);
      const { path, thumbPath } = done!.json();
      expect((await del(id)).statusCode).toBe(204);
      expect(storage.files.has(path)).toBe(false);
      expect(storage.files.has(thumbPath)).toBe(false);
    });

    it("leaves a sent file, and anything that isn't a chat file", async () => {
      const { id, done } = await upload({ ...dm, contentType: "application/pdf", name: "a.pdf", size: pdf.length }, pdf);
      store.put("conversations/u1_u2/messages/m1", { authorId: "u1", attachments: [{ path: done!.json().path }] });
      expect((await del(id)).statusCode).toBe(412);
      expect(storage.files.has(done!.json().path)).toBe(true);
      const post = await upload({ purpose: "post", itemId: "i1", contentType: "image/jpeg", size: 10 }, await jpeg());
      expect((await del(post.id)).statusCode).toBe(412);
    });

    it("removes a file whose message was sent without it (removed while uploading)", async () => {
      store.put("conversations/u1_u2/messages/m1", { authorId: "u1", text: "sent first", attachments: [] });
      const { id, done } = await upload({ ...dm, contentType: "application/pdf", name: "late.pdf", size: pdf.length }, pdf);
      expect((await del(id)).statusCode).toBe(204);
      expect(storage.files.has(done!.json().path)).toBe(false);
      // A room message names its files the same way.
      store.put("teams/t1/chats/c1/messages/m3", { authorId: "p1", attachments: [] });
      const room = await upload({ purpose: "chat", targetId: "teams/t1/chats/c1", itemId: "m3", contentType: "application/pdf", size: pdf.length }, pdf, "p1");
      expect((await del(room.id, "p1")).statusCode).toBe(204);
      expect(storage.files.has(room.done!.json().path)).toBe(false);
    });

    it("charges a retried complete once", async () => {
      const res = await call("/v1/uploads", { ...dm, contentType: "application/pdf", size: pdf.length });
      const { id } = res.json();
      storage.files.set(`uploads/raw/u1/${id}`, { data: pdf });
      // A first attempt that failed after charging (the copy, say) leaves it pending.
      const copy = storage.copy.bind(storage);
      storage.copy = async () => {
        throw new Error("network");
      };
      expect((await call(`/v1/uploads/${id}/complete`)).statusCode).toBe(500);
      storage.copy = copy;
      expect((await call(`/v1/uploads/${id}/complete`)).statusCode).toBe(200);
      expect(store.doc("uploadQuotas/u1")).toMatchObject({ files: 1, bytes: pdf.length });
    });

    it("a file removed while its complete is saving it stays removed, and what was saved is deleted", async () => {
      const res = await call("/v1/uploads", { ...dm, contentType: "application/pdf", name: "race.pdf", size: pdf.length });
      const { id } = res.json();
      storage.files.set(`uploads/raw/u1/${id}`, { data: pdf });
      const copy = storage.copy.bind(storage);
      storage.copy = async (...args: Parameters<typeof copy>) => {
        await copy(...args);
        expect((await del(id)).statusCode).toBe(204);
      };
      const done = await call(`/v1/uploads/${id}/complete`);
      expect(done.json()).toMatchObject({ id, status: "removed" });
      expect(done.json().path).toBeUndefined();
      expect(store.doc(`uploads/${id}`)).toMatchObject({ status: "removed" });
      expect([...storage.files.keys()].filter((k) => k.includes(id))).toEqual([]);
    });

    it("a photo removed while it's being compressed leaves no files behind", async () => {
      const data = await jpeg();
      const res = await call("/v1/uploads", { ...dm, contentType: "image/jpeg", name: "p.jpg", size: data.length });
      const { id } = res.json();
      storage.files.set(`uploads/raw/u1/${id}`, { data });
      const write = storage.write.bind(storage);
      let removed = false;
      storage.write = async (...args: Parameters<typeof write>) => {
        await write(...args);
        if (!removed) {
          removed = true;
          expect((await del(id)).statusCode).toBe(204);
        }
      };
      expect((await call(`/v1/uploads/${id}/complete`)).json().status).toBe("removed");
      expect(store.doc(`uploads/${id}`)).toMatchObject({ status: "removed" });
      expect([...storage.files.keys()].filter((k) => k.includes(id))).toEqual([]);
    });

    it("two completes at once: the second answers what the first saved and keeps its files", async () => {
      const res = await call("/v1/uploads", { ...dm, contentType: "application/pdf", name: "twice.pdf", size: pdf.length });
      const { id } = res.json();
      storage.files.set(`uploads/raw/u1/${id}`, { data: pdf });
      const copy = storage.copy.bind(storage);
      let first: Awaited<ReturnType<typeof call>> | null = null;
      storage.copy = async (...args: Parameters<typeof copy>) => {
        await copy(...args);
        if (!first) {
          storage.copy = copy;
          first = await call(`/v1/uploads/${id}/complete`);
        }
      };
      const second = await call(`/v1/uploads/${id}/complete`);
      expect(first!.json()).toMatchObject({ status: "ready" });
      expect(second.json()).toEqual(first!.json());
      expect(storage.files.has(second.json().path)).toBe(true);
    });

    it("takes an MP4 or MOV with an unlisted brand as a video in chat, as the app does by its name", async () => {
      const xavc = Buffer.concat([ftyp("XAVC", "XAVC", "mp42"), Buffer.alloc(11 * MB)]);
      const byType = await upload({ ...dm, contentType: "video/mp4", name: "clip.mp4", size: 1000 }, xavc);
      expect(byType.done!.json()).toMatchObject({ status: "ready", contentType: "video/mp4" });
      const byName = await upload({ ...dm, contentType: "application/octet-stream", name: "clip.MOV", size: 1000 }, xavc);
      expect(byName.done!.json()).toMatchObject({ status: "ready", contentType: "video/quicktime" });
      // Not named or declared as a video: a file, so 10 MB at most.
      const neither = await upload({ ...dm, contentType: "application/octet-stream", name: "clip.bin", size: 1000 }, xavc);
      expect(neither.done!.statusCode).toBe(400);
      // Posts stay strict: no transcode of an unknown container.
      const post = await upload({ purpose: "post", itemId: "i1", contentType: "video/mp4", size: 1000 }, ftyp("XAVC", "XAVC"));
      expect(post.done!.json().error.message).toBe("That file isn't a photo or video we can use.");
    });
  });

  it("refuses ids that aren't one document id", async () => {
    const body = { purpose: "teamImage", itemId: "i1", contentType: "image/jpeg", size: 10, targetId: "t1/chats/c1" };
    expect((await call("/v1/uploads", body, "owner")).statusCode).toBe(400);
  });

  it("only the uploader completes it, and only once it's there", async () => {
    const res = await call("/v1/uploads", { purpose: "post", itemId: "i1", contentType: "image/jpeg", size: 10 });
    const { id } = res.json();
    expect((await call(`/v1/uploads/${id}/complete`, {}, "u2")).statusCode).toBe(404);
    expect((await call(`/v1/uploads/${id}/complete`)).statusCode).toBe(412);
  });
});

describe("mediaFolder: the app's Storage layout, so storage.rules apply", () => {
  it("puts each purpose's files where the app does", () => {
    expect(mediaFolder("u1", "avatar", undefined, undefined, "up")).toBe("users/u1/profile");
    expect(mediaFolder("u1", "post", undefined, "p1", "up")).toBe("users/u1/posts/p1/up");
    expect(mediaFolder("u1", "teamImage", "t1", "tp1", "up")).toBe("teams/t1/posts/tp1/up");
    expect(mediaFolder("u1", "teamVideo", "t1", "v1", "up")).toBe("teams/t1/videos/v1");
    expect(mediaFolder("u1", "chat", "teams/t1/chats/r1", "m1", "up")).toBe("teams/t1/chats/r1/u1/m1");
    expect(mediaFolder("u1", "chat", "conversations/u1_u2", "m1", "up")).toBe("conversations/u1_u2/u1/m1");
  });

  it("never lets an id reach another folder", () => {
    expect(() => mediaFolder("u1", "post", undefined, "..", "up")).toThrow("Invalid id.");
    expect(() => mediaFolder("u1", "post", undefined, undefined, "up")).toThrow("Invalid id.");
    expect(() => mediaFolder("u1", "teamVideo", "t1/x", "v1", "up")).toThrow("Invalid id.");
    expect(() => mediaFolder("u1", "chat", "teams/../chats/r1", "m1", "up")).toThrow("Invalid id.");
    expect(() => mediaFolder("u1", "chat", "users/u2", "m1", "up")).toThrow("Say which chat this is for.");
  });
});

describe("complete: oversized images and parallel completes (P1-1)", () => {
  const now = Date.UTC(2026, 10, 20, 12);
  let storage: FakeMediaStorage;
  let store: FakeStore;
  let checks: number;
  let gate: Promise<void>;
  let fail: boolean;
  const app = () =>
    buildApp({
      verifier: new FakeVerifier(),
      users: new FakeUsers(),
      teams: new FakeTeamRepository(),
      store,
      media: storage,
      images: {
        safeSearch: async () => {
          checks++;
          await gate;
          if (fail) throw new Error("vision down");
          return { adult: "VERY_UNLIKELY", racy: "UNLIKELY", violence: "UNLIKELY" };
        },
      },
      now: () => now,
    });
  const make = async (a: ReturnType<typeof app>, data: Buffer) => {
    const call = (url: string) => a.inject({ method: "POST", url, payload: {}, headers: { authorization: "Bearer token:u1" } });
    const res = await a.inject({
      method: "POST",
      url: "/v1/uploads",
      payload: { purpose: "post", itemId: "i1", contentType: "image/png", size: data.length },
      headers: { authorization: "Bearer token:u1" },
    });
    const { id } = res.json();
    storage.files.set(`uploads/raw/u1/${id}`, { data });
    return { id: id as string, complete: () => call(`/v1/uploads/${id}/complete`) };
  };

  beforeEach(() => {
    store = new FakeStore(() => now);
    storage = new FakeMediaStorage();
    checks = 0;
    gate = Promise.resolve();
    fail = false;
  });

  it("refuses an oversized image with a 400, marks it failed and deletes the raw file", async () => {
    const a = app();
    const data = await sharp({ create: { width: 13_000, height: 20, channels: 3, background: "#123456" } }).png().toBuffer();
    const { id, complete } = await make(a, data);
    const res = await complete();
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe("invalid_argument");
    expect(res.json().error.message).toMatch(/too large/);
    expect(checks).toBe(0);
    expect(store.doc(`uploads/${id}`)).toMatchObject({ status: "failed" });
    expect(storage.files.has(`uploads/raw/u1/${id}`)).toBe(false);
  });

  it("accepts a normal photo", async () => {
    const a = app();
    const data = await sharp({ create: { width: 3000, height: 2000, channels: 3, background: "#123456" } }).png().toBuffer();
    const { id, complete } = await make(a, data);
    const res = await complete();
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ id, status: "ready" });
  });

  it("parallel completes decode once: the others get a 409", async () => {
    const a = app();
    const data = await sharp({ create: { width: 800, height: 600, channels: 3, background: "#123456" } }).png().toBuffer();
    const { complete } = await make(a, data);
    let open!: () => void;
    gate = new Promise<void>((r) => (open = r));
    const all = Array.from({ length: 6 }, () => complete());
    await new Promise((r) => setTimeout(r, 400));
    open();
    const codes = (await Promise.all(all)).map((r) => r.statusCode).sort();
    expect(checks).toBe(1);
    expect(codes).toEqual([200, 409, 409, 409, 409, 409]);
    // After it is done, completing again answers the saved result.
    expect((await complete()).json().status).toBe("ready");
    expect(checks).toBe(1);
  });

  it("a release clears only the claim its own request holds (M-4)", async () => {
    const a = app();
    const data = await sharp({ create: { width: 800, height: 600, channels: 3, background: "#123456" } }).png().toBuffer();
    const { id, complete } = await make(a, data);
    let open!: () => void;
    gate = new Promise<void>((r) => (open = r));
    fail = true;
    const first = complete();
    await new Promise((r) => setTimeout(r, 400));
    const mine = store.doc(`uploads/${id}`)?.decodeClaim as { until: Date; id: string };
    expect(typeof mine.id).toBe("string");
    expect(mine.until.getTime()).toBeGreaterThan(now);
    // The claim is taken over by another request (this one's lapsed).
    const theirs = { until: new Date(now + 60_000), id: "another-request" };
    store.put(`uploads/${id}`, { ...store.doc(`uploads/${id}`)!, decodeClaim: theirs });
    open();
    expect((await first).statusCode).toBe(503);
    expect(store.doc(`uploads/${id}`)?.decodeClaim).toEqual(theirs);
    // And a new complete is refused while that claim stands.
    gate = Promise.resolve();
    expect((await complete()).statusCode).toBe(409);
    expect(store.doc(`uploads/${id}`)?.decodeClaim).toEqual(theirs);
  });

  it("takes over an expired claim, and a held claim by the same owner is renewed", async () => {
    const a = app();
    const data = await sharp({ create: { width: 800, height: 600, channels: 3, background: "#123456" } }).png().toBuffer();
    const { id, complete } = await make(a, data);
    store.put(`uploads/${id}`, { ...store.doc(`uploads/${id}`)!, decodeClaim: { until: new Date(now - 1), id: "crashed" } });
    expect((await complete()).statusCode).toBe(200);
    expect(store.doc(`uploads/${id}`)?.decodeClaim).toBeUndefined();
  });

  it("a full decode queue answers 503 unavailable, leaves the upload pending, and reads nothing", async () => {
    const a = app();
    const data = await sharp({ create: { width: 800, height: 600, channels: 3, background: "#123456" } }).png().toBuffer();
    const { id, complete } = await make(a, data);
    let open!: () => void;
    const g = new Promise<void>((r) => (open = r));
    const slots = Array.from({ length: 1 + maxWaiting }, () => withDecodeSlot(() => g));
    const reads: string[] = [];
    const read = storage.read.bind(storage);
    storage.read = async (path, bytes, generation) => {
      if (bytes == null) reads.push(path);
      return read(path, bytes, generation);
    };
    const res = await complete();
    expect(res.statusCode).toBe(503);
    expect(res.json().error?.message ?? res.json().message).toContain("Photos are busy right now. Try again in a moment.");
    expect(reads).toEqual([]);
    expect(store.doc(`uploads/${id}`)).toMatchObject({ status: "pending" });
    expect(store.doc(`uploads/${id}`)?.decodeClaim).toBeUndefined();
    open();
    await Promise.all(slots);
  });

  it("the raw file is read inside the decode slot: a waiting complete has read nothing", async () => {
    const a = app();
    const data = await sharp({ create: { width: 800, height: 600, channels: 3, background: "#123456" } }).png().toBuffer();
    const { id, complete } = await make(a, data);
    let open!: () => void;
    const g = new Promise<void>((r) => (open = r));
    const holder = withDecodeSlot(() => g);
    const reads: string[] = [];
    const read = storage.read.bind(storage);
    storage.read = async (path, bytes, generation) => {
      if (bytes == null) reads.push(path);
      return read(path, bytes, generation);
    };
    const waiting = complete();
    await new Promise((r) => setTimeout(r, 150));
    expect(reads).toEqual([]);
    expect(store.doc(`uploads/${id}`)?.decodeClaim).toBeUndefined();
    open();
    await holder;
    expect((await waiting).statusCode).toBe(200);
    expect(reads).toEqual([`uploads/raw/u1/${id}`]);
  });

  describe("infrastructure failures leave the upload pending (P2-B, P2-C)", () => {
    const heicApp = (toPng: () => Promise<Buffer>) =>
      buildApp({
        verifier: new FakeVerifier(),
        users: new FakeUsers(),
        teams: new FakeTeamRepository(),
        store,
        media: storage,
        heic: { toPng },
        now: () => now,
      });
    const makeHeic = async (a: ReturnType<typeof heicApp>) => {
      const data = await undecodableHeif();
      const res = await a.inject({
        method: "POST",
        url: "/v1/uploads",
        payload: { purpose: "post", itemId: "i1", contentType: "image/heic", size: data.length },
        headers: { authorization: "Bearer token:u1" },
      });
      const { id } = res.json();
      storage.files.set(`uploads/raw/u1/${id}`, { data });
      return { id: id as string, complete: () => a.inject({ method: "POST", url: `/v1/uploads/${id}/complete`, payload: {}, headers: { authorization: "Bearer token:u1" } }) };
    };

    it("a decoder that can't run (ENOENT) answers 503 and leaves the upload pending", async () => {
      const a = heicApp(async () => Promise.reject(Object.assign(new Error("spawn ffmpeg ENOENT"), { code: "ENOENT" })));
      const { id, complete } = await makeHeic(a);
      const res = await complete();
      expect(res.statusCode).toBe(503);
      expect(store.doc(`uploads/${id}`)).toMatchObject({ status: "pending" });
      expect(store.doc(`uploads/${id}`)?.decodeClaim).toBeUndefined();
      expect(storage.files.has(`uploads/raw/u1/${id}`)).toBe(true);
    });

    it("a decoder timeout answers 503 and leaves the upload pending", async () => {
      const a = heicApp(() => run(process.execPath, ["-e", "setTimeout(() => {}, 30000)"], 200).then(() => Buffer.alloc(0)));
      const { id, complete } = await makeHeic(a);
      expect((await complete()).statusCode).toBe(503);
      expect(store.doc(`uploads/${id}`)).toMatchObject({ status: "pending" });
    });

    it("a decoder exiting 1 rejects the upload for good", async () => {
      const a = heicApp(() => run(process.execPath, ["-e", "process.exit(1)"], 5000).then(() => Buffer.alloc(0)));
      const { id, complete } = await makeHeic(a);
      expect((await complete()).statusCode).toBe(400);
      expect(store.doc(`uploads/${id}`)).toMatchObject({ status: "failed" });
      expect(storage.files.has(`uploads/raw/u1/${id}`)).toBe(false);
    });

    it("a raw read that never returns answers 503 after 30 s, leaves the upload pending, and frees the slot", async () => {
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
      try {
        const a = app();
        const data = await sharp({ create: { width: 800, height: 600, channels: 3, background: "#123456" } }).png().toBuffer();
        const { id, complete } = await make(a, data);
        const read = storage.read.bind(storage);
        let hang = true;
        let started = false;
        storage.read = async (path, bytes, generation) => {
          if (hang && bytes == null) {
            started = true;
            return new Promise<Buffer>(() => undefined);
          }
          return read(path, bytes, generation);
        };
        const first = complete();
        // Until the loader is running (slot held, 30 s timer set), advancing the clock would fire nothing.
        for (let i = 0; i < 200 && !started; i++) await new Promise((r) => setImmediate(r));
        expect(started).toBe(true);
        await vi.advanceTimersByTimeAsync(30_001);
        const res = await first;
        expect(res.statusCode).toBe(503);
        expect(store.doc(`uploads/${id}`)).toMatchObject({ status: "pending" });
        expect(store.doc(`uploads/${id}`)?.decodeClaim).toBeUndefined();
        hang = false;
        expect((await complete()).statusCode).toBe(200);
      } finally {
        vi.useRealTimers();
      }
    });
  });

  it("releases the claim when processing fails after it, so the user can retry", async () => {
    const a = app();
    const data = await sharp({ create: { width: 800, height: 600, channels: 3, background: "#123456" } }).png().toBuffer();
    const { id, complete } = await make(a, data);
    fail = true;
    expect((await complete()).statusCode).toBe(503);
    expect(store.doc(`uploads/${id}`)?.decodeClaim).toBeUndefined();
    fail = false;
    expect((await complete()).statusCode).toBe(200);
    expect(checks).toBe(2);
  });
});

describe("photo checks (SafeSearch)", () => {
  const now = Date.UTC(2026, 10, 20, 12);
  let storage: FakeMediaStorage;
  let store: FakeStore;
  let answer: SafeSearch | null | Error;
  const setupApp = () =>
    buildApp({
      verifier: new FakeVerifier(),
      users: new FakeUsers(),
      teams: new FakeTeamRepository(),
      store,
      media: storage,
      images: {
        safeSearch: async () => {
          if (answer instanceof Error) throw answer;
          return answer;
        },
      },
      now: () => now,
    });

  async function uploadPhoto() {
    const app = setupApp();
    const call = (url: string, body: object = {}) =>
      app.inject({ method: "POST", url, payload: body, headers: { authorization: "Bearer token:u1" } });
    const data = await sharp({ create: { width: 64, height: 64, channels: 3, background: "#123456" } }).jpeg().toBuffer();
    const { id } = (await call("/v1/uploads", { purpose: "post", itemId: "i1", contentType: "image/jpeg", size: data.length })).json();
    storage.files.set(`uploads/raw/u1/${id}`, { data });
    return { id: id as string, done: await call(`/v1/uploads/${id}/complete`) };
  }

  beforeEach(() => {
    store = new FakeStore(() => now);
    storage = new FakeMediaStorage();
  });

  it("lets a safe photo through", async () => {
    answer = { adult: "VERY_UNLIKELY", racy: "POSSIBLE", violence: "UNLIKELY" };
    expect((await uploadPhoto()).done.statusCode).toBe(200);
  });

  it("refuses a nude photo, saves nothing and says why", async () => {
    answer = { adult: "LIKELY", racy: "VERY_LIKELY" };
    const { id, done } = await uploadPhoto();
    expect(done.statusCode).toBe(400);
    expect(JSON.stringify(done.json())).toContain(unsafeImageMessage);
    expect(store.doc(`uploads/${id}`)).toMatchObject({ status: "failed", error: unsafeImageMessage });
    expect([...storage.files.keys()].filter((k) => k.includes(id))).toEqual([]);
  });

  it("fails closed when Vision fails: nothing saved, 503, the upload stays pending to retry", async () => {
    answer = new Error("Vision 503");
    const { id, done } = await uploadPhoto();
    expect(done.statusCode).toBe(503);
    expect(done.json().error.code).toBe("unavailable");
    expect(store.doc(`uploads/${id}`)).toMatchObject({ status: "pending" });
    expect([...storage.files.keys()].filter((k) => k.includes(id) && !k.startsWith("uploads/raw/"))).toEqual([]);
  });

  it("fails closed when Vision gives no answer", async () => {
    answer = null;
    expect((await uploadPhoto()).done.statusCode).toBe(503);
  });
});

describe("isUnsafeImage", () => {
  it.each([
    [{ adult: "POSSIBLE" }, false],
    [{ adult: "LIKELY" }, true],
    [{ racy: "LIKELY" }, false],
    [{ racy: "VERY_LIKELY" }, true],
    [{ violence: "VERY_LIKELY" }, true],
    [{ medical: "VERY_LIKELY", spoof: "VERY_LIKELY" }, false],
    [null, false],
  ] as Array<[SafeSearch | null, boolean]>)("%j → %s", (s, unsafe) => {
    expect(isUnsafeImage(s)).toBe(unsafe);
  });
});

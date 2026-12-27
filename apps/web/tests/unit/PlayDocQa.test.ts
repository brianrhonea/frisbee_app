import { describe, expect, it } from "vitest";
import { cleanPlay } from "@/lib/playDoc";

const pt = (x: number, y: number) => ({ x, y });
const line = (n: number) => Array.from({ length: n }, (_, i) => pt(Math.round((i / Math.max(n - 1, 1)) * 1e4) / 1e4, 0.5));

describe("QA: cleanPlay on valid data", () => {
  it("is a round-trip no-op for a realistic, valid play", () => {
    const play = {
      id: "p1",
      name: "Horizontal stack",
      category: "offense",
      notes: "Cutters clear, handler resets.",
      kind: "play",
      updatedAt: "2026-12-20T10:00:00.000Z",
      updatedBy: "uid1",
      elements: [
        { id: "o1", kind: "offense", position: pt(0.3, 0.5), label: "1" },
        { id: "o2", kind: "offense", position: pt(0.7, 0.5), label: "2" },
        { id: "d1", kind: "defense", position: pt(0.3, 0.45), label: "1" },
        { id: "disc", kind: "disc", position: pt(0.3, 0.55), label: "" },
        { id: "c1", kind: "cone", position: pt(0.9, 0.9), label: "" },
      ],
      arrows: [
        { id: "a1", kind: "cut", points: line(30) },
        { id: "a2", kind: "throw_", points: [pt(0.3, 0.5), pt(0.7, 0.2)] },
      ],
      drawings: [{ id: "w1", color: "white", points: line(200) }],
      steps: [
        { id: "s1", note: "Go", paths: { o1: line(48), o2: [pt(0.7, 0.5), pt(0.6, 0.4)] } },
        { id: "s2", note: "", paths: {} },
      ],
    };
    expect(cleanPlay(structuredClone(play))).toEqual(play);
  });

  it("keeps endpoints and 200 points for 201 points, and does not touch exactly 200", () => {
    const a = cleanPlay({ id: "p", arrows: [{ id: "a", kind: "cut", points: line(201) }], drawings: [{ id: "d", color: "ink", points: line(200) }] })!;
    expect(a.arrows![0]!.points).toHaveLength(200);
    expect(a.arrows![0]!.points[0]).toEqual(line(201)[0]);
    expect(a.arrows![0]!.points[199]).toEqual(line(201)[200]);
    expect(a.drawings![0]!.points).toEqual(line(200));
  });

  it("drops duplicate ids and ids that the API would reject", () => {
    const p = cleanPlay({ id: "p", drawings: [{ id: "d", color: "ink", points: line(3) }, { id: "d", color: "ink", points: line(3) }, { id: "bad id!", color: "ink", points: line(3) }] })!;
    expect(p.drawings).toHaveLength(1);
  });

  it("drops a non-object doc, an array, and a doc with no string id", () => {
    expect(cleanPlay([])).toBeNull();
    expect(cleanPlay({ name: "x" })).toBeNull();
    expect(cleanPlay(3)).toBeNull();
  });

  it("whiteboard docs keep their kind and have no steps invented", () => {
    const p = cleanPlay({ id: "w", kind: "whiteboard", drawings: [] })!;
    expect((p as { kind?: string }).kind).toBe("whiteboard");
    expect(p.steps).toEqual([]);
  });
});

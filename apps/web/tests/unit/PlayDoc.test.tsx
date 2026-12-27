import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

let rows: unknown[] | undefined = [];
let liveDoc: { data?: unknown; error: string | null } = { data: undefined, error: null };
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), usePathname: () => "/", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/lib/live", () => ({ useLiveQuery: () => ({ data: rows, error: null }), useLiveDoc: () => liveDoc }));
vi.mock("@/components/AuthProvider", () => ({ useAuth: () => ({ user: { uid: "me" } }) }));
vi.mock("@/components/team/TeamContext", () => ({ useTeamHub: () => ({ teamId: "t1", kind: "team", viewer: { state: "member", can: () => true } }) }));
vi.mock("@/components/team/playbook/PlayEditor", () => ({
  PlayEditor: (p: { initial?: { drawings?: unknown[]; steps?: unknown[]; elements?: unknown[] } }) => (
    <div data-testid="editor" data-strokes={p.initial?.drawings?.length} data-steps={p.initial?.steps?.length} data-pieces={p.initial?.elements?.length} />
  ),
}));

import { Playbook } from "@/components/team/playbook/Playbook";
import { PlayPage } from "@/components/team/playbook/PlayPage";
import { cleanPlay, cleanPlays } from "@/lib/playDoc";

afterEach(cleanup);

const pt = (x: number, y: number) => ({ x, y });
const goodStroke = { id: "d1", color: "white", points: [pt(0.1, 0.1), pt(0.4, 0.4)] };
const goodPiece = { id: "e1", kind: "offense", position: pt(0.5, 0.5), label: "1" };
const goodArrow = { id: "a1", kind: "cut", points: [pt(0.1, 0.1), pt(0.4, 0.4)] };

describe("reading a stored play defensively (L4)", () => {
  it("skips malformed drawings, pieces, arrows and steps and keeps the good ones", () => {
    const p = cleanPlay<{ id: string }>({
      id: "p1",
      name: "Vert",
      category: "offense",
      elements: [goodPiece, null, { id: "e2" }, { ...goodPiece, id: "e3", position: pt(2, 0) }, "x"],
      arrows: [goodArrow, { id: "a2", kind: "cut", points: "nope" }, { id: "a3", kind: "cut", points: [pt(0, 0)] }],
      drawings: [goodStroke, { id: "d2", color: "white" }, { id: "d3", color: "pink", points: [pt(0, 0), pt(1, 1)] }, 5],
      steps: [{ id: "s1", note: "go", paths: { e1: [pt(0.2, 0.2)], ghost: [pt(0, 0)], e9: "bad" } }, "junk", { note: "no id", paths: {} }],
    })!;
    // e3's position is out of range, which is repaired (clamped); e2 has no kind or position, so it goes.
    expect(p.elements!.map((e) => e.id)).toEqual(["e1", "e3"]);
    expect(p.arrows).toHaveLength(1);
    expect(p.drawings).toHaveLength(1);
    expect(p.steps).toHaveLength(1);
    expect(p.steps![0]!.paths).toEqual({ e1: [pt(0.2, 0.2)] });
  });

  it("repairs what it can instead of dropping it", () => {
    const long = Array.from({ length: 300 }, (_, i) => pt(i / 300, 0.5));
    const p = cleanPlay<{ id: string }>({
      id: "p1",
      elements: [{ ...goodPiece, label: "L".repeat(40), position: pt(-0.2, 1.4), extra: "x" }],
      arrows: [{ id: "a1", kind: "cut", points: long, extra: 1 }, { id: "a2", kind: "cut", points: [pt(-1, 0.5), pt(2, 0.5), { x: "bad", y: 1 }] }],
      drawings: [{ id: "d1", color: "white", points: long }],
      steps: [{ id: "s1", note: "n".repeat(300), paths: { e1: long.slice(0, 100) } }],
    })!;
    const a = p.arrows![0]!;
    expect(a.points).toHaveLength(200);
    expect(a.points[0]).toEqual(long[0]);
    expect(a.points[199]).toEqual(long[299]);
    expect(p.drawings![0]!.points).toHaveLength(200);
    expect(p.arrows![1]!.points).toEqual([pt(0, 0.5), pt(1, 0.5)]);
    expect(p.elements![0]).toEqual({ id: "e1", kind: "offense", position: pt(0, 1), label: "L".repeat(20) });
    expect(Object.keys(a)).toEqual(["id", "kind", "points"]);
    expect(p.steps![0]!.note).toHaveLength(200);
    expect(p.steps![0]!.paths.e1).toHaveLength(48);
  });

  it("treats non-list fields as empty and drops a doc that is not an object", () => {
    const p = cleanPlay<{ id: string }>({ id: "p1", elements: "x", arrows: { a: 1 }, drawings: null, steps: 3, name: 7, category: "bogus" })!;
    expect(p.elements).toEqual([]);
    expect(p.drawings).toEqual([]);
    expect(p.name).toBeUndefined();
    expect(p.category).toBeUndefined();
    expect(cleanPlay("junk")).toBeNull();
    expect(cleanPlay(null)).toBeNull();
    expect(cleanPlays<{ id: string }>([null, { id: "p1" }, 4])).toHaveLength(1);
    expect(cleanPlays(undefined)).toBeUndefined();
  });

  it("the playbook list renders the valid plays when another has bad entries or is not a play", () => {
    rows = [
      { id: "bad", name: "Broken", category: "offense", elements: [goodPiece], arrows: [], drawings: [{ id: "d9", color: "white", points: null }, goodStroke], steps: [] },
      null,
      { id: "ok", name: "Fine", category: "offense", elements: [], arrows: [], drawings: [], steps: [] },
    ];
    render(<Playbook teamId="t1" editor />);
    expect(screen.getByText("Broken")).toBeInTheDocument();
    expect(screen.getByText("Fine")).toBeInTheDocument();
  });

  it("opens a play with a bad step and drawing, minus the bad entries", () => {
    liveDoc = { data: { id: "p1", name: "Vert", elements: [goodPiece], drawings: [goodStroke, { id: "x" }], steps: ["junk"] }, error: null };
    render(<PlayPage playId="p1" />);
    const ed = screen.getByTestId("editor");
    expect(ed).toHaveAttribute("data-strokes", "1");
    expect(ed).toHaveAttribute("data-steps", "0");
    expect(ed).toHaveAttribute("data-pieces", "1");
  });
});

describe("caps on read (L6, QA)", () => {
  const many = <T,>(n: number, make: (i: number) => T) => Array.from({ length: n }, (_, i) => make(i));
  const raw = {
    id: "p1",
    elements: many(150, (i) => ({ ...goodPiece, id: `e${i}` })),
    arrows: many(150, (i) => ({ ...goodArrow, id: `a${i}` })),
    drawings: many(150, (i) => ({ ...goodStroke, id: `d${i}` })),
    steps: many(40, (i) => ({ id: `s${i}`, note: "", paths: { e0: [pt(0.1, 0.1), pt(0.2, 0.2)], e149: [pt(0.1, 0.1)] } })),
  };

  it("keeps the first 100 pieces, arrows and strokes and the first 30 steps", () => {
    const p = cleanPlay<{ id: string }>(raw)!;
    expect(p.elements).toHaveLength(100);
    expect(p.elements![0]!.id).toBe("e0");
    expect(p.elements![99]!.id).toBe("e99");
    expect(p.arrows).toHaveLength(100);
    expect(p.drawings).toHaveLength(100);
    expect(p.drawings![99]!.id).toBe("d99");
    expect(p.steps).toHaveLength(30);
    expect(p.steps![29]!.id).toBe("s29");
    // A path for a piece cut by the cap goes too.
    expect(Object.keys(p.steps![0]!.paths)).toEqual(["e0"]);
  });

  it("leaves lists at the limit alone", () => {
    expect(cleanPlay<{ id: string }>({ ...raw, elements: raw.elements.slice(0, 100) })!.elements).toHaveLength(100);
  });

  it("cuts a long name to 100 and notes to 5000", () => {
    const p = cleanPlay<{ id: string }>({ id: "p1", name: "n".repeat(150), notes: "x".repeat(6000) })!;
    expect(p.name).toHaveLength(100);
    expect(p.notes).toHaveLength(5000);
    expect(cleanPlay<{ id: string }>({ id: "p1", name: "Vert", notes: "ok" })).toMatchObject({ name: "Vert", notes: "ok" });
  });
});

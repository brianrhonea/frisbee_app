import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Host an event, Option A: three equal type cards as one radio group, one "Host as" row that opens a picker,
// Continue to /tournaments/new. The app mirrors the copy, the default-host rule and the picker's groups.

const auth = { user: { uid: "u1" } as { uid: string } | null };
const mine = { data: undefined as unknown, error: null as string | null };
vi.mock("@/components/AuthProvider", () => ({ useAuth: () => auth }));
vi.mock("@/components/useMyTeams", () => ({ useMyTeams: () => mine }));
vi.mock("next/link", () => ({ default: ({ href, children, ...r }: { href: string; children: React.ReactNode }) => <a href={href} {...r}>{children}</a> }));

import { HostEvent, HostPicker, type HostOption, defaultHost, hostSubtitle } from "@/components/tournaments/HostEvent";

const h = (id: string, name: string, kind: HostOption["kind"] = "team", official = false): HostOption => ({ id, name, kind, official, subtitle: official ? "Official event" : kind === "team" ? "Club team · Open" : kind === "organization" ? "School or club" : "Pickup community" });
const team = (id: string, name: string, extra: Record<string, unknown> = {}) => ({ id, name, kind: "team", ownerId: "u1", members: { u1: "owner" }, memberIds: ["u1"], ...extra });

beforeEach(() => {
  localStorage.clear();
  auth.user = { uid: "u1" };
  mine.data = undefined;
  mine.error = null;
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
    this.removeAttribute("open");
  };
});

const hosts = [h("hy", "Hylite Events", "organization", true), h("a", "Atlas"), h("b", "Brick"), h("s", "Lincoln High", "organization"), h("c", "Sunday Pickup", "community")];
const href = () => screen.getByRole("link", { name: "Continue" }).getAttribute("href");

describe("type cards", () => {
  it("shows the title question, three cards with a one-line description each", () => {
    render(<HostPicker hosts={hosts} />);
    const group = screen.getByRole("group", { name: "What are you hosting?" });
    expect(group.tagName).toBe("FIELDSET");
    const radios = within(group).getAllByRole("radio");
    expect(radios.map((r) => (r as HTMLInputElement).value)).toEqual(["tournament", "league", "hat"]);
    expect(screen.getByText("One or two days. Teams apply, you seed pools and brackets.")).toBeInTheDocument();
    expect(screen.getByText("A weekly season with standings and optional playoffs.")).toBeInTheDocument();
    expect(screen.getByText("Players sign up alone and you draft balanced teams.")).toBeInTheDocument();
  });
  it("keeps every card the same kind of box (one class, one grid) so they stretch to one height", () => {
    const { container } = render(<HostPicker hosts={hosts} />);
    const cards = container.querySelectorAll(".host-types > label.host-type");
    expect(cards).toHaveLength(3);
    expect(container.querySelectorAll(".host-types > *")).toHaveLength(3);
  });
  it("defaults to League and marks the selected card", () => {
    const { container } = render(<HostPicker hosts={hosts} />);
    expect(screen.getByRole("radio", { name: /League/ })).toBeChecked();
    expect(container.querySelectorAll(".host-type.on")).toHaveLength(1);
  });
  it("opens on the type in ?type=", () => {
    render(<HostPicker hosts={hosts} initialType="hat" />);
    expect(screen.getByRole("radio", { name: /Hat tournament/ })).toBeChecked();
  });
  it("ignores an unknown ?type=", () => {
    render(<HostPicker hosts={hosts} initialType="nonsense" />);
    expect(screen.getByRole("radio", { name: /League/ })).toBeChecked();
  });
  it("selecting a card changes the choice (one radio group, name shared, so arrow keys move through it)", () => {
    render(<HostPicker hosts={hosts} />);
    const radios = screen.getAllByRole("radio") as HTMLInputElement[];
    expect(new Set(radios.slice(0, 3).map((r) => r.name)).size).toBe(1);
    fireEvent.click(screen.getByRole("radio", { name: /Tournament/ }));
    expect(screen.getByRole("radio", { name: /Tournament/ })).toBeChecked();
    expect(screen.getByRole("radio", { name: /League/ })).not.toBeChecked();
  });
});

describe("default host", () => {
  it("prefers the first official host", () => {
    render(<HostPicker hosts={hosts} />);
    expect(screen.getByRole("button", { name: /Hylite Events/ })).toBeInTheDocument();
  });
  it("else the first team alphabetically", () => {
    render(<HostPicker hosts={hosts.filter((x) => !x.official)} />);
    expect(screen.getByRole("button", { name: /Atlas/ })).toBeInTheDocument();
  });
  it("else the first host when there is no team", () => {
    expect(defaultHost([h("s", "Lincoln", "organization"), h("c", "Pickup", "community")])?.id).toBe("s");
    expect(defaultHost([])).toBeUndefined();
  });
  it("uses the remembered host when it is still valid", () => {
    localStorage.setItem("stall10.hostAs", "b");
    render(<HostPicker hosts={hosts} />);
    expect(screen.getByRole("button", { name: /Brick/ })).toBeInTheDocument();
    expect(href()).toContain("host=b");
  });
  it("ignores a remembered host that is no longer there", () => {
    localStorage.setItem("stall10.hostAs", "gone");
    render(<HostPicker hosts={hosts} />);
    expect(screen.getByRole("button", { name: /Hylite Events/ })).toBeInTheDocument();
  });
  it("shows the row's name, subtitle, Change and the muted hint", () => {
    render(<HostPicker hosts={hosts.filter((x) => !x.official)} />);
    const row = screen.getByRole("button", { name: /Atlas/ });
    expect(row).toHaveTextContent("Club team · Open");
    expect(row).toHaveTextContent("Change");
    expect(screen.getByText("You can host as any team, school, club or community where you manage events.")).toBeInTheDocument();
  });
});

describe("the Host as picker", () => {
  const open = () => fireEvent.click(screen.getByRole("button", { name: /Change/ }));
  it("opens a dialog with the groups, official hosts first in the staff box", () => {
    render(<HostPicker hosts={hosts} />);
    open();
    const dialog = screen.getByRole("dialog", { name: "Host as" });
    expect(within(dialog).getByRole("button", { name: "Close" })).toBeInTheDocument();
    const heads = Array.from(dialog.querySelectorAll(".host-staff-head b, .host-group-title")).map((n) => n.textContent);
    expect(heads).toEqual(["HYLITE STAFF", "Teams", "Schools and clubs", "Communities"]);
    expect(within(dialog).getByText("Official event · verified badge")).toBeInTheDocument();
    expect(within(dialog).getByText("Verified")).toBeInTheDocument();
    expect(within(dialog).getAllByRole("radio")).toHaveLength(5);
    expect(within(dialog).getByRole("radio", { name: /Hylite Events/ })).toBeChecked();
  });
  it("has no staff group without an official host, and hides empty groups", () => {
    render(<HostPicker hosts={[h("a", "Atlas"), h("c", "Pickup", "community")]} />);
    open();
    const dialog = screen.getByRole("dialog", { name: "Host as" });
    expect(dialog.querySelector(".host-staff")).toBeNull();
    expect(screen.queryByText("HYLITE STAFF")).toBeNull();
    expect(Array.from(dialog.querySelectorAll(".host-group-title")).map((n) => n.textContent)).toEqual(["Teams", "Communities"]);
  });
  it("picking a host updates the row, closes the dialog and is remembered", () => {
    render(<HostPicker hosts={hosts} />);
    open();
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("radio", { name: /Sunday Pickup/ }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("button", { name: /Sunday Pickup/ })).toHaveTextContent("Pickup community");
    expect(localStorage.getItem("stall10.hostAs")).toBe("c");
    expect(href()).toContain("host=c");
  });
  it("an arrow key moves the choice without picking; Enter picks", () => {
    render(<HostPicker hosts={hosts} />);
    open();
    const dialog = screen.getByRole("dialog");
    const hy = within(dialog).getByRole("radio", { name: /Hylite Events/ });
    fireEvent.keyDown(hy, { key: "ArrowDown" });
    fireEvent.click(within(dialog).getByRole("radio", { name: /Atlas/ })); // the browser's click after the arrow
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    fireEvent.keyDown(within(dialog).getByRole("radio", { name: /Atlas/ }), { key: "Enter" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("button", { name: /Atlas/ })).toBeInTheDocument();
  });
  it("closes with the close button and with Escape", () => {
    render(<HostPicker hosts={hosts} />);
    open();
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    open();
    fireEvent(screen.getByRole("dialog"), new Event("cancel", { cancelable: true }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("Continue", () => {
  it("builds the form's URL for each type", () => {
    render(<HostPicker hosts={hosts.filter((x) => !x.official)} />);
    expect(href()).toBe("/tournaments/new?host=a&type=league");
    fireEvent.click(screen.getByRole("radio", { name: /Tournament/ }));
    expect(href()).toBe("/tournaments/new?host=a&type=tournament");
    fireEvent.click(screen.getByRole("radio", { name: /Hat tournament/ }));
    expect(href()).toBe("/tournaments/new?host=a&type=hat");
  });
  it("encodes the host id", () => {
    render(<HostPicker hosts={[h("a b/c", "Odd")]} />);
    expect(href()).toBe("/tournaments/new?host=a%20b%2Fc&type=league");
  });
});

describe("HostEvent (the live page)", () => {
  it("shows Loading, then errors", () => {
    const { rerender } = render(<HostEvent />);
    expect(screen.getByText("Loading…")).toBeInTheDocument();
    mine.error = "Could not load";
    rerender(<HostEvent />);
    expect(screen.getByText("Could not load")).toBeInTheDocument();
  });
  it("lists only where the viewer can manage events, official first, sorted", () => {
    mine.data = [
      team("t2", "Zed"),
      team("t1", "Atlas", { level: "club", division: "open" }),
      team("no", "Not mine", { ownerId: "x", members: { u1: "player" }, memberPerms: {} }),
      team("off", "Hylite Events", { kind: "organization", official: true }),
    ];
    render(<HostEvent />);
    expect(screen.getByRole("button", { name: /Hylite Events/ })).toHaveTextContent("Official event");
    fireEvent.click(screen.getByRole("button", { name: /Change/ }));
    expect(screen.queryByRole("radio", { name: /Not mine/ })).toBeNull();
    expect(screen.getByRole("radio", { name: /Atlas/ })).toBeInTheDocument();
    expect(screen.getByText("Club team · Open")).toBeInTheDocument();
  });
  it("a manageEvents permission counts", () => {
    mine.data = [team("p", "Perm", { ownerId: "x", members: { u1: "player" }, memberPerms: { u1: ["manageEvents"] } })];
    render(<HostEvent />);
    expect(screen.getByRole("button", { name: /Perm/ })).toBeInTheDocument();
  });
  it("with nowhere to host shows the empty state and the cards", () => {
    mine.data = [team("no", "Not mine", { ownerId: "x", members: { u1: "player" } })];
    render(<HostEvent />);
    expect(screen.getByRole("link", { name: "Start a team or group" })).toHaveAttribute("href", "/teams/new");
    expect(screen.queryByRole("link", { name: "Continue" })).toBeNull();
    expect(screen.getAllByRole("radio")).toHaveLength(3);
  });
});

describe("hostSubtitle", () => {
  it("says what each host is", () => {
    expect(hostSubtitle({ kind: "team", level: "club", division: "open" })).toBe("Club team · Open");
    expect(hostSubtitle({ kind: "team" })).toBe("Team");
    expect(hostSubtitle({ kind: "organization" })).toBe("School or club");
    expect(hostSubtitle({ kind: "community" })).toBe("Pickup community");
    expect(hostSubtitle({ kind: "organization", official: true })).toBe("Official event");
  });
});

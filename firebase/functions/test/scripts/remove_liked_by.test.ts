// The guard of scripts/remove-liked-by.ts: only the dev project or an emulator (the run itself is test/server/remove_liked_by.server.test.ts).
import { describe, expect, it } from "vitest";

import { assertAllowedProject, devProject } from "../../scripts/backfill-fid-owners";

describe("remove-liked-by project guard", () => {
  it("allows the dev project and an emulator's demo project", () => {
    expect(() => assertAllowedProject(devProject, undefined)).not.toThrow();
    expect(devProject).toBe("frisbee-app-brianrhonea-dev");
    expect(() => assertAllowedProject("demo-frisbee", "127.0.0.1:8080")).not.toThrow();
  });
  it("refuses everything else, including a demo project without an emulator, prod and no project", () => {
    expect(() => assertAllowedProject("demo-frisbee", undefined)).toThrow(/Refusing/);
    expect(() => assertAllowedProject("frisbee-app-prod", undefined)).toThrow(/Refusing/);
    expect(() => assertAllowedProject("frisbee-app-prod", "127.0.0.1:8080")).toThrow(/Refusing/);
    expect(() => assertAllowedProject(undefined, undefined)).toThrow(/Refusing/);
  });
});

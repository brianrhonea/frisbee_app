import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const script = join(__dirname, "..", "deploy", "check-prod-render.sh");

function yaml(gate: string | null, appcheck: string | null): string {
  const entry = (n: string, v: string | null) =>
    v === null ? "" : `            - name: ${n}\n              value: "${v}"\n`;
  return (
    "spec:\n  template:\n    spec:\n      containers:\n        - env:\n" +
    entry("ENFORCE_APP_CHECK", appcheck) +
    "            # a comment between name and value is skipped\n" +
    entry("ACCOUNT_GATE_MODE", gate) +
    entry("CORS_ORIGINS", "https://x")
  );
}

function run(env: string, gate: string | null, appcheck: string | null) {
  const dir = mkdtempSync(join(tmpdir(), "render-"));
  const f = join(dir, "service.yaml");
  writeFileSync(f, yaml(gate, appcheck));
  return spawnSync("bash", [script, env, f], { encoding: "utf8" });
}

describe("check-prod-render.sh", () => {
  it("fails prod when the rendered file hard-codes report (old commit)", () => {
    const r = run("prod", "report", "true");
    expect(r.status).toBe(1);
    expect(r.stdout + r.stderr).toContain("ACCOUNT_GATE_MODE");
  });
  it("fails prod when App Check is not enforced", () => {
    expect(run("prod", "enforce", "false").status).toBe(1);
  });
  it("fails prod when the gate entry is missing", () => {
    expect(run("prod", null, "true").status).toBe(1);
  });
  it("passes prod with enforce and true", () => {
    expect(run("prod", "enforce", "true").status).toBe(0);
  });
  it("does not check dev", () => {
    expect(run("dev", "report", "false").status).toBe(0);
  });
});

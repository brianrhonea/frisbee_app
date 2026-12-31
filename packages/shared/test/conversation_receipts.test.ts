import { describe, expect, it } from "vitest";
import { conversationReadReceiptsRequestSchema } from "../src/messages.js";

describe("conversationReadReceiptsRequestSchema", () => {
  it("takes exactly { on: boolean }", () => {
    expect(conversationReadReceiptsRequestSchema.safeParse({ on: true }).success).toBe(true);
    expect(conversationReadReceiptsRequestSchema.safeParse({ on: false }).success).toBe(true);
    for (const bad of [{}, { on: "false" }, { on: null }, { on: true, uid: "x" }, null]) {
      expect(conversationReadReceiptsRequestSchema.safeParse(bad).success).toBe(false);
    }
  });
});

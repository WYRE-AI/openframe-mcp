import { describe, expect, it } from "vitest";
import { TOOL_TIERS } from "../tool-tiers.js";
import { openframeSpecs } from "../domains/openframe.js";

describe("OpenFrame tool tier metadata", () => {
  it("keeps generated tools aligned with TOOL_TIERS", () => {
    const generatedNames = new Set(openframeSpecs.map((spec) => spec.tool.name));
    const configuredNames = new Set(Object.keys(TOOL_TIERS));

    expect([...configuredNames].sort()).toEqual([...generatedNames].sort());

    for (const spec of openframeSpecs) {
      const info = TOOL_TIERS[spec.tool.name];
      expect(info).toBeDefined();
      expect(info?.tier).toBeDefined();
      expect(spec.tool.annotations?.readOnlyHint).toBe(info?.tier === "read");
      expect(spec.tool.annotations?.destructiveHint).toBe(
        info?.tier === "admin" || (info?.tier === "write" && /delete|remove|archive|unarchive|transition/i.test(spec.tool.name)),
      );
    }
  });
});

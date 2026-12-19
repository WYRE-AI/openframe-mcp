import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { verifyS2sHeader } from "../s2s-verify.js";
import type { S2SSignatureContext } from "../s2s-verify.js";

describe("OpenFrame gateway service-to-service verification", () => {
  it("accepts a valid signed header", () => {
    const timestamp = Math.floor(Date.now() / 1000);
    const signature = createHmac("sha256", "test-secret").update(`t=${timestamp}`).digest("hex");
    expect(verifyS2sHeader(`t=${timestamp},v1=${signature}`, "test-secret")).toBe(true);
  });

  it("rejects invalid or stale signatures", () => {
    const timestamp = Math.floor(Date.now() / 1000);
    expect(verifyS2sHeader(`t=${timestamp},v1=${"0".repeat(64)}`, "test-secret")).toBe(false);
    expect(verifyS2sHeader("invalid", "test-secret")).toBe(false);
    const staleTimestamp = timestamp - 10000;
    const staleSignature = createHmac("sha256", "test-secret").update(`t=${staleTimestamp}`).digest("hex");
    expect(verifyS2sHeader(`t=${staleTimestamp},v1=${staleSignature}`, "test-secret")).toBe(false);
  });

  it("accepts context-bound signatures and rejects replayed signatures", () => {
    const timestamp = Math.floor(Date.now() / 1000);
    const context: S2SSignatureContext = { method: "POST", path: "/mcp", apiKey: "openframe-test-key" };
    const contextParts = [
      `t=${timestamp}`,
      context.method,
      context.path,
      context.bodyHash,
      context.apiKey,
      context.nonce,
    ].filter((part) => part !== undefined);
    const signature = createHmac("sha256", "test-secret").update(contextParts.join("|")).digest("hex");
    const headerValue = `t=${timestamp},v1=${signature}`;

    expect(verifyS2sHeader(headerValue, "test-secret", 300, context)).toBe(true);
    expect(verifyS2sHeader(headerValue, "test-secret", 300, context)).toBe(false);
  });
});

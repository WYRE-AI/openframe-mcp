import { createHmac, timingSafeEqual } from "node:crypto";

export const S2S_HEADER = "x-openframe-s2s";
const HEADER_VALUE_RE = /^t=(\d{1,15}),v1=([0-9a-f]{64})$/;
export interface S2SSignatureContext {
  method?: string;
  path?: string;
  bodyHash?: string;
  apiKey?: string;
  nonce?: string;
}

const usedSignatures = new Map<string, number>();

export function verifyS2sHeader(
  headerValue: string | undefined,
  secret: string,
  maxSkewSeconds = 300,
  context?: S2SSignatureContext,
): boolean {
  if (!secret || !headerValue) return false;
  const match = HEADER_VALUE_RE.exec(headerValue);
  if (!match) return false;
  const timestamp = Number(match[1]);
  if (!Number.isSafeInteger(timestamp)) return false;
  if (Math.abs(Math.floor(Date.now() / 1000) - timestamp) > maxSkewSeconds) return false;
  const contextParts = [
    `t=${timestamp}`,
    context?.method,
    context?.path,
    context?.bodyHash,
    context?.apiKey,
    context?.nonce,
  ].filter((part) => part !== undefined);
  const signedPayload = context ? contextParts.join("|") : contextParts[0];
  const expected = createHmac("sha256", secret).update(signedPayload).digest();
  const provided = Buffer.from(match[2], "hex");
  if (provided.length !== expected.length) return false;
  const signature = provided.toString("hex");
  const signatureKey = `${timestamp}:${signature}`;
  const now = Math.floor(Date.now() / 1000);
  const lastUsedAt = usedSignatures.get(signatureKey);
  if (lastUsedAt !== undefined && now - lastUsedAt <= maxSkewSeconds) return false;
  usedSignatures.set(signatureKey, now);
  return timingSafeEqual(provided, expected);
}

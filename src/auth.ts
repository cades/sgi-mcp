import { createHash, timingSafeEqual } from "node:crypto";

const sha256 = (text: string) => createHash("sha256").update(text).digest();

export function matchesKey(candidate: string, key: string | undefined): boolean {
  if (!key) return false;
  return timingSafeEqual(sha256(candidate), sha256(key));
}

/**
 * Stored with each OAuth grant, so changing MCP_KEY ends every grant made with the old key.
 * Changing the "sgi-mcp oauth grant:" prefix would end every grant too.
 */
export const keyFingerprint = (key: string) => sha256(`sgi-mcp oauth grant:${key}`).toString("hex");

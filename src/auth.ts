import { createHash, timingSafeEqual } from "node:crypto";

const sha256 = (text: string) => createHash("sha256").update(text).digest();

export function matchesKey(candidate: string, key: string | undefined): boolean {
  if (!key) return false;
  return timingSafeEqual(sha256(candidate), sha256(key));
}

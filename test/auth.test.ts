import assert from "node:assert/strict";
import { test } from "node:test";
import { isAuthorized } from "../src/auth.ts";

const requestWith = (authorization?: string) =>
  new Request("https://example.com/mcp", { headers: authorization ? { authorization } : {} });

test("正確密碼可以通過", () => {
  assert.equal(isAuthorized(requestWith("Bearer s3cret"), "s3cret"), true);
});

test("沒帶、帶錯、少了 Bearer 都擋掉", () => {
  for (const header of [undefined, "Bearer wrong", "s3cret", "Bearer ", "Bearer s3cret-and-more"]) {
    assert.equal(isAuthorized(requestWith(header), "s3cret"), false, String(header));
  }
});

test("Worker 沒設密碼時全部擋掉", () => {
  for (const key of [undefined, ""]) {
    assert.equal(isAuthorized(requestWith("Bearer "), key), false);
    assert.equal(isAuthorized(requestWith("Bearer undefined"), key), false);
  }
});

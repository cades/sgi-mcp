import assert from "node:assert/strict";
import { test } from "node:test";
import { matchesKey } from "../src/auth.ts";

test("正確密碼可以通過", () => {
  assert.equal(matchesKey("s3cret", "s3cret"), true);
});

test("帶錯、多了、少了都擋掉", () => {
  for (const candidate of ["wrong", "", "s3cre", "s3cret-and-more", "Bearer s3cret"]) {
    assert.equal(matchesKey(candidate, "s3cret"), false, candidate);
  }
});

test("Worker 沒設密碼時全部擋掉", () => {
  for (const key of [undefined, ""]) {
    assert.equal(matchesKey("", key), false);
    assert.equal(matchesKey("undefined", key), false);
  }
});

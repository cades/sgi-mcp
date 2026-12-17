import assert from "node:assert/strict";
import { test } from "node:test";
import { ensureSchema, indexStatus } from "../src/db.ts";
import { sqliteDb } from "./sqlite-db.ts";

test("同時跑兩個 batch（例如兩個網站一起查索引狀態）不會互相卡進對方的交易", async () => {
  const db = sqliteDb();
  await ensureSchema(db);
  const [a, b] = await Promise.all([indexStatus(db, "sokaglobal", 0), indexStatus(db, "daisakuikeda", 0)]);
  assert.deepEqual([a, b], [{ checked: false, pending: 0 }, { checked: false, pending: 0 }]);
});

test("batch 裡有一句失敗：整批復原，之後還能繼續用", async () => {
  const db = sqliteDb();
  db.raw.exec("CREATE TABLE t (n INTEGER PRIMARY KEY)");
  await assert.rejects(db.batch([db.prepare("INSERT INTO t VALUES (1)"), db.prepare("INSERT INTO nope VALUES (2)")]));
  assert.equal((await db.prepare("SELECT count(*) AS n FROM t").first<{ n: number }>())?.n, 0);
  await db.batch([db.prepare("INSERT INTO t VALUES (3)")]);
  assert.equal((await db.prepare("SELECT count(*) AS n FROM t").first<{ n: number }>())?.n, 1);
});

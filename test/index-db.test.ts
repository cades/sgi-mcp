import assert from "node:assert/strict";
import { test } from "node:test";
import { type Db, ensureSchema, indexStatus, replacePageDocs, searchIndex, type StoredDoc } from "../src/db.ts";
import { sqliteDb } from "./sqlite-db.ts";

const doc = (key: string, title: string, body: string, extra: Partial<StoredDoc> = {}): StoredDoc => ({
  key: `daisakuikeda/${key}`,
  url: `https://www.daisakuikeda.org/cht/${key}`,
  title,
  section: null,
  date: null,
  source: null,
  body,
  ...extra,
});

async function store(db: Db, pageUrl: string, tier: number, docs: StoredDoc[], site = "daisakuikeda") {
  await db.batch(await replacePageDocs(db, site, pageUrl, tier, docs));
}

async function seeded() {
  const db = sqliteDb();
  await ensureSchema(db);
  await store(db, "p/a", 1, [doc("a.html", "論人間革命", "人間革命是一個人的內在變革。信心是根本。")]);
  await store(db, "p/b", 3, [doc("b.html", "活動新聞", "會員談人間革命，人間革命，人間革命。")]);
  await store(db, "p/c", 1, [doc("c.html", "一念三千", "一念三千是天台的法門，與信心有關。", { date: "2001-01-01" })]);
  await store(db, "p/d", 2, [doc("d.html", "概述", "這篇說明御書與人間革命的關係。")]);
  await store(db, "p/e", 1, [doc("e.html", "別的網站的文章", "人間革命", { key: "sokaglobal/e.html" })], "sokaglobal");
  return db;
}

const keys = (result: { hits: { key: string }[] }) => result.hits.map((hit) => hit.key.replace(/^\w+\//, ""));

test("三個字以上走 trigram 索引；標題有關鍵字的排前面，再來是價值高的類別、出現次數多的", async () => {
  const db = await seeded();
  const result = await searchIndex(db, "daisakuikeda", "人間革命", 1, 10);
  assert.deepEqual(keys(result), ["a.html", "d.html", "b.html"]);
  assert.equal(result.hasMore, false);
});

test("兩個字的詞 trigram 比對不了，改成逐列比對；分數一樣時新的在前", async () => {
  const db = await seeded();
  assert.deepEqual(keys(await searchIndex(db, "daisakuikeda", "信心", 1, 10)), ["c.html", "a.html"]);
});

test("多個關鍵字要全部出現（可以一個在標題、一個在內文）", async () => {
  const db = await seeded();
  assert.deepEqual(keys(await searchIndex(db, "daisakuikeda", "信心 人間革命", 1, 10)), ["a.html"]);
  assert.deepEqual(keys(await searchIndex(db, "daisakuikeda", "一念三千 天台", 1, 10)), ["c.html"]);
  assert.deepEqual(keys(await searchIndex(db, "daisakuikeda", "一念三千 牧口", 1, 10)), []);
});

test("只查指定的網站", async () => {
  const db = await seeded();
  const result = await searchIndex(db, "sokaglobal", "人間革命", 1, 10);
  assert.deepEqual(result.hits.map((hit) => hit.key), ["sokaglobal/e.html"]);
});

test("摘要從關鍵字前面一點開始，不回整篇內文", async () => {
  const db = sqliteDb();
  await ensureSchema(db);
  await store(db, "p/long", 1, [doc("long.html", "長文", `${"前".repeat(500)}關鍵句在這裡${"後".repeat(500)}`)]);
  const [hit] = (await searchIndex(db, "daisakuikeda", "關鍵句", 1, 10)).hits;
  assert.equal(hit.excerpt.length, 160);
  assert.ok(hit.excerpt.startsWith("前".repeat(40) + "關鍵句"));
  assert.equal("body" in hit, false);
});

test("內文一模一樣的兩頁只算一筆", async () => {
  const db = sqliteDb();
  await ensureSchema(db);
  await store(db, "p/main", 1, [doc("main/x.html", "我的釋尊觀", "同一篇散文的內文")]);
  await store(db, "p/sub", 1, [doc("sub/x.html", "我的釋尊觀", "同一篇散文的內文")]);
  assert.deepEqual(keys(await searchIndex(db, "daisakuikeda", "散文", 1, 10)), ["main/x.html"]);
});

test("翻頁：多抓一筆判斷還有沒有下一頁", async () => {
  const db = sqliteDb();
  await ensureSchema(db);
  for (let i = 1; i <= 5; i++) await store(db, `p/${i}`, 1, [doc(`${i}.html`, `第${i}篇`, `箴言${"。".repeat(i)}`)]);
  const first = await searchIndex(db, "daisakuikeda", "箴言", 1, 2);
  const last = await searchIndex(db, "daisakuikeda", "箴言", 3, 2);
  assert.deepEqual([first.hits.length, first.hasMore, last.hits.length, last.hasMore], [2, true, 1, false]);
});

test("關鍵字裡的雙引號不會弄壞全文檢索語法", async () => {
  const db = await seeded();
  assert.deepEqual(keys(await searchIndex(db, "daisakuikeda", '"人間革命', 1, 10)), []);
});

test("同一頁重新寫入：舊文章刪掉、改過的更新，索引跟著變", async () => {
  const db = sqliteDb();
  await ensureSchema(db);
  await store(db, "feed", 1, [doc("q/1", "箴言一", "舊的內文"), doc("q/2", "箴言二", "要刪掉的內文")]);
  await store(db, "feed", 1, [doc("q/1", "箴言一", "新的內文")]);
  assert.deepEqual(keys(await searchIndex(db, "daisakuikeda", "內文", 1, 10)), ["q/1"]);
  assert.deepEqual(keys(await searchIndex(db, "daisakuikeda", "舊的內文", 1, 10)), []);
  assert.deepEqual(keys(await searchIndex(db, "daisakuikeda", "要刪掉", 1, 10)), []);
  const count = db.raw.prepare("SELECT count(*) AS n FROM docs_fts").get() as { n: number };
  assert.equal(count.n, 1);
});

test("索引狀態：還沒看過 sitemap、還有幾頁到期沒抓", async () => {
  const db = sqliteDb();
  await ensureSchema(db);
  assert.deepEqual(await indexStatus(db, "daisakuikeda", 1000), { checked: false, pending: 0 });
  db.raw.exec("INSERT INTO sites (id, checked_at) VALUES ('daisakuikeda', 500)");
  db.raw.exec(`INSERT INTO pages (url, site, origin, priority, tier, due_at) VALUES
    ('a', 'daisakuikeda', 'sitemap', 1, 1, 0), ('b', 'daisakuikeda', 'sitemap', 1, 1, NULL), ('c', 'daisakuikeda', 'extra', 1, 1, 9000)`);
  assert.deepEqual(await indexStatus(db, "daisakuikeda", 1000), { checked: true, pending: 1 });
});

test("全文索引用大頁（少寫很多列），而且只設定一次", async () => {
  const db = sqliteDb();
  await ensureSchema(db);
  await ensureSchema(db);
  assert.deepEqual(db.raw.prepare("SELECT k, v FROM docs_fts_config WHERE k = 'pgsz'").all().map((row) => ({ ...row })), [{ k: "pgsz", v: 32000 }]);
});

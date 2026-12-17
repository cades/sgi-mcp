import assert from "node:assert/strict";
import { test } from "node:test";
import { memorySkillFiles, SkillsExtension } from "@modelcontextprotocol/server/ext/skills";
import { section, skillCatalog, skillFiles, skillMarkdown, SKILLS } from "../src/skills.ts";

const NAMES = ["verify-quote", "gosho-study", "explain-term", "ikeda-guidance"];

test("section cuts one heading up to the next", () => {
  const markdown = "# T\n\n## A\nx\n\n## B\ny";
  assert.equal(section(markdown, "A"), "## A\nx");
  assert.equal(section(markdown, "B"), "## B\ny");
  assert.throws(() => section("## A\nx", "C"), /C/);
});

test("every skill finds its workflow section", () => {
  const files = skillFiles();
  assert.deepEqual(Object.keys(files), NAMES.map((name) => `${name}/SKILL.md`));
  for (const skill of SKILLS) {
    const text = files[`${skill.name}/SKILL.md`]!;
    assert.ok(text.includes("## 哪個來源查什麼"), skill.name);
    assert.ok(text.includes(`## ${skill.heading}`), skill.name);
    for (const other of SKILLS.filter((s) => s !== skill)) {
      assert.ok(!text.includes(`## ${other.heading}`), `${skill.name} also has ${other.heading}`);
    }
  }
});

test("catalog serves the four skills", async () => {
  const names = (await skillCatalog()).entries.map((entry) => entry.frontmatter.name);
  assert.deepEqual(names.toSorted(), NAMES.toSorted());
});

test("descriptions with quotes still parse", async () => {
  const description = '含 "引號"、\\ 和 a: b';
  const skill = { name: "quoted", heading: "A", description };
  const catalog = await SkillsExtension.load(memorySkillFiles({ "quoted/SKILL.md": skillMarkdown(skill, "## 哪個來源查什麼\nt\n\n## A\nx") }), { strict: true });
  assert.equal(catalog.entries[0]!.frontmatter.description, description);
});

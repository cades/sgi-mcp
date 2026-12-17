import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const skillDir = join(root, "skill", "sgi");

test("skill/sgi 裡打包好的 sgi.mjs 和規則檔，跟 src/、guide/ 一致（不一致就跑 npm run build:skill）", () => {
  const outDir = mkdtempSync(join(tmpdir(), "sgi-skill-"));
  try {
    execFileSync(join(root, "node_modules", ".bin", "vite"), ["build", "--config", "vite.skill.config.ts", "--outDir", outDir, "--logLevel", "error"], {
      cwd: root,
      stdio: ["ignore", "ignore", "inherit"],
    });
    const built = readdirSync(outDir).sort();
    assert.deepEqual(built, ["rules.md", "sgi.mjs", "workflows.md"]);
    for (const file of built) {
      assert.ok(readFileSync(join(skillDir, file), "utf8") === readFileSync(join(outDir, file), "utf8"), `skill/sgi/${file} 過期了，請跑 npm run build:skill`);
    }
  } finally {
    rmSync(outDir, { recursive: true, force: true });
  }
});

import { readFileSync } from "node:fs";
import { defineConfig, type Plugin } from "vite";

/** The skill folder has to work on its own once copied, so it carries copies of the shared guide. */
const GUIDE_FILES = ["rules.md", "workflows.md"];

const copyGuide = (): Plugin => ({
  name: "copy-guide",
  generateBundle() {
    for (const fileName of GUIDE_FILES) {
      this.emitFile({ type: "asset", fileName, source: readFileSync(new URL(`./guide/${fileName}`, import.meta.url), "utf8") });
    }
  },
});

// One file that runs with plain `node`, so people who copy the skill never run npm install.
export default defineConfig({
  plugins: [copyGuide()],
  build: {
    ssr: "src/cli-main.ts",
    outDir: "skill/sgi",
    emptyOutDir: false,
    copyPublicDir: false,
    target: "node22",
    minify: false,
    rollupOptions: {
      output: {
        entryFileNames: "sgi.mjs",
        banner: "// Built from src/ by `npm run build:skill`. Edit src/ and rebuild instead of editing this file.",
      },
    },
  },
  ssr: { noExternal: true, target: "node" },
});

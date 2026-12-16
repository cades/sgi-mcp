import { bindings, defineConfig } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

export default defineConfig({
  worker: {
    name: "sgi-mcp",
    entrypoint,
    compatibilityDate: "2026-12-08",
    compatibilityFlags: ["nodejs_compat"],
    workersDev: true,
    previewUrls: false,
    env: {
      MCP_KEY: bindings.secret(),
    },
  },
});

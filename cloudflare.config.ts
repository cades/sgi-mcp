import { bindings, defineConfig, triggers } from "cf/config";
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
      DB: bindings.d1(),
    },
    triggers: [triggers.scheduled({ schedule: "* * * * *" })],
  },
});

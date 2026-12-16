import { bindings, defineConfig, triggers } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

// Declaring MCP_KEY as a secret makes `cf deploy` refuse a new Worker until it is set,
// which breaks the Deploy to Cloudflare button. Deployed Workers get the key from the
// dashboard or `cf workers secrets update`; local dev reads it from .dev.vars.
export default defineConfig(({ mode }) => ({
  worker: {
    name: "sgi-mcp",
    entrypoint,
    compatibilityDate: "2026-12-08",
    compatibilityFlags: ["nodejs_compat", "global_fetch_strictly_public"],
    workersDev: true,
    previewUrls: false,
    env: {
      ...(mode === "development" ? { MCP_KEY: bindings.secret() } : {}),
      DB: bindings.d1(),
      OAUTH_KV: bindings.kv(),
    },
    triggers: [triggers.scheduled({ schedule: "* * * * *" })],
  },
}));

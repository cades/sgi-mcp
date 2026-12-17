import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";

// Lets `node --test` load what the Workers runtime and Vite provide when the code is built.
registerHooks({
  resolve(specifier, context, nextResolve) {
    // @cloudflare/workers-oauth-provider imports WorkerEntrypoint from the Workers runtime.
    if (specifier === "cloudflare:workers") {
      return { url: "data:text/javascript,export class WorkerEntrypoint {}", shortCircuit: true };
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    // Vite's `?raw` imports give a file's text as the default export.
    const file = new URL(url);
    if (file.protocol === "file:" && file.search === "?raw") {
      file.search = "";
      return { format: "module", source: `export default ${JSON.stringify(readFileSync(file, "utf8"))};`, shortCircuit: true };
    }
    return nextLoad(url, context);
  },
});

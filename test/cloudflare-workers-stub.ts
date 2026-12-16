import { registerHooks } from "node:module";

// @cloudflare/workers-oauth-provider imports WorkerEntrypoint from the Workers runtime.
// Node has no `cloudflare:workers` module, so tests get an empty class in its place.
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "cloudflare:workers") {
      return { url: "data:text/javascript,export class WorkerEntrypoint {}", shortCircuit: true };
    }
    return nextResolve(specifier, context);
  },
});

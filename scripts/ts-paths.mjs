// Lets Node run the test scripts in this folder without extra tools: node --import ./scripts/ts-paths.mjs scripts/<name>.mts
// It finds "@/..." and relative imports without an extension the way the app's own build does.
import { existsSync } from "node:fs";
import { registerHooks } from "node:module";
import { fileURLToPath } from "node:url";

const src = new URL("../src/", import.meta.url);
registerHooks({
  resolve(spec, ctx, next) {
    if (spec === "next/server") return next("next/server.js", ctx);
    if (spec.startsWith("@/") || /^\.\.?\//.test(spec)) {
      const url = spec.startsWith("@/") ? new URL(spec.slice(2), src) : new URL(spec, ctx.parentURL);
      if (url.protocol === "file:" && !existsSync(fileURLToPath(url)) && existsSync(fileURLToPath(url) + ".ts")) return next(url.href + ".ts", ctx);
    }
    return next(spec, ctx);
  },
});

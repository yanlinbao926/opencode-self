// Smoke test: proves the polyfill is installed before opencode-agy loads,
// that the plugin registers its tool on Node, and (unless --offline) that a
// real agy call completes through the polyfilled Bun.spawn.
//
//   node scripts/smoke.mjs --offline   # no quota spent, checks wiring only
//   node scripts/smoke.mjs             # one tiny agy call

import path from "node:path";
import { fileURLToPath } from "node:url";

const offline = process.argv.includes("--offline");
const repo = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

const plugin = (await import("../index.mjs")).default;

if (typeof plugin !== "function" && typeof plugin?.setup !== "function") {
  throw new Error("plugin default export has an unexpected shape");
}

const hooks = typeof plugin === "function" ? await plugin({}) : {};
const agy = hooks?.tool?.agy;
if (!agy || typeof agy.execute !== "function") {
  throw new Error("agy tool was not registered; the Bun polyfill probably did not run first");
}
console.log("ok: agy tool registered on Node");

if (offline) {
  const proc = globalThis.Bun.spawn(["agy", "--version"], {});
  const [out, code] = await Promise.all([
    new Response(proc.stdout).text(),
    proc.exited,
  ]);
  console.log(`ok: agy --version -> ${out.trim()} (exit ${code})`);
  process.exit(0);
}

const started = Date.now();
const result = await agy.execute(
  {
    prompt: "Reply with exactly the two characters: OK",
    dir: repo,
    timeout: "2m",
  },
  {}
);
console.log(`ok: agy call finished in ${Date.now() - started} ms`);
console.log("--- title ---");
console.log(result?.title ?? "(none)");
console.log("--- output (first 1200 chars) ---");
console.log(String(result?.output ?? "").slice(0, 1200));

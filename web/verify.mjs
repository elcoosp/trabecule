import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { runSearchWasm, decodeBase64 } = require("./glue.js");

const bytes = readFileSync(new URL("./search.wasm", import.meta.url));
const result = await runSearchWasm(bytes);
process.stdout.write(result.stdout);
console.log("exit code:", result.exitCode);

const html = readFileSync(new URL("./index.html", import.meta.url), "utf8");
const match = html.match(/const WASM_BASE64 = "([A-Za-z0-9+/=\s]+)";/);
if (!match) throw new Error("index.html has no embedded WASM_BASE64");
const embedded = decodeBase64(match[1]);
if (embedded.length !== bytes.length || embedded.some((b, i) => b !== bytes[i])) {
  throw new Error("index.html embedded wasm differs from web/search.wasm");
}
console.log("embedded wasm matches web/search.wasm:", embedded.length, "bytes");

const checks = [
  ["meta", result.meta && result.meta.n === 24 && result.meta.dim === 8 && result.meta.k === 5],
  ["exit", result.exitCode === 0],
  ["q0 nearest is 16", result.queries[0].hits[0].id === 16 && result.queries[0].hits[0].score === 0],
  ["q1 has 5 hits", result.queries[1].hits.length === 5],
  ["q2 nearest is 4", result.queries[2].hits[0].id === 4 && result.queries[2].hits[0].score === 0],
];
for (const [name, ok] of checks) {
  console.log(ok ? "ok:" : "FAIL:", name);
  if (!ok) process.exitCode = 1;
}

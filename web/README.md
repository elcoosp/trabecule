# trabecule browser wasm demo

Dependency-free, single-page HNSW demo. No CDN, no network, no build tooling: open
`index.html` (or serve `web/` with any static server) and the Blood-compiled WebAssembly
index runs in the page.

## Files

- `index.html` — self-contained page: CSS + JS + the `search.wasm` bytes embedded as base64.
  Builds nothing at load time; pressing **Run search** (also runs on load) instantiates the
  module, captures its WASI stdout and renders the hits per query.
- `glue.js` — the shared JS glue: a minimal WASI preview1 shim (`fd_write`, `proc_exit`) that
  instantiates `search.wasm`, collects stdout JSON lines and parses them. Works unchanged in
  the browser (`window.TrabeculeDemo`) and under Node (`require("./glue.js")`).
- `search.wasm` — the committed wasm32-wasip1 binary (59,553 bytes, BLOOD 0.0.23) built from
  `wasm/search_demo.blood.example`.
- `verify.mjs` — Node verification using the same `glue.js` against `search.wasm`, plus a
  byte check that the base64 embedded in `index.html` is identical to `search.wasm`.

## What the wasm does

`wasm/search_demo.blood.example` builds a 24-node, 8-dimension HNSW index (L2, m=4,
ef_construction=32) over deterministic SplitMix64-seeded vectors, runs 3 queries (k=5, ef=32)
and prints one JSON line per query to WASI stdout:

```json
{"dim":8,"n":24,"k":5,"ef":32}
{"query":0,"hits":[{"id":16,"score":0.0},{"id":10,"score":0.48988682}, ...]}
```

Query 0 is the exact vector of node 16 and query 2 the exact vector of node 4, so both return
that node with score `0.0` (L2²).

## Rebuild

The package now has `bench/run.blood`'s `main`, so the wasm entry cannot live inside the package
(it would be a duplicate `trabecule.main`). Build it as a standalone package that copies only
the modules the probe needs:

```sh
B=$(mktemp -d)
cp package.blood package.lock hnsw.blood metric.blood "$B/"
cp wasm/search_demo.blood.example "$B/main.blood"
(cd "$B" && blood pkg fetch && blood build trabecule.main --target wasm32-wasip1 -o search.wasm)
cp "$B/search.wasm" web/search.wasm
```

Then regenerate the base64 blob in `index.html` (it is a single `const WASM_BASE64 = "...";`
line) or rerun the embedding step your editor used. `node web/verify.mjs` fails loudly if the
embedded blob drifts from `web/search.wasm`.

## Verify

Node (same glue as the page):

```sh
node web/verify.mjs
```

Observed output:

```text
{"dim":8,"n":24,"k":5,"ef":32}
{"query":0,"hits":[{"id":16,"score":0.0},{"id":10,"score":0.48988682},{"id":2,"score":0.763715},{"id":19,"score":1.0133996},{"id":8,"score":1.0279086}]}
{"query":1,"hits":[{"id":2,"score":0.42553148},{"id":10,"score":0.73166513},{"id":0,"score":0.8885902},{"id":14,"score":0.91591686},{"id":3,"score":0.9807555}]}
{"query":2,"hits":[{"id":4,"score":0.0},{"id":7,"score":0.51260555},{"id":14,"score":0.52817},{"id":3,"score":0.66128904},{"id":19,"score":0.75261205}]}
exit code: 0
embedded wasm matches web/search.wasm: 59553 bytes
ok: meta
ok: exit
ok: q0 nearest is 16
ok: q1 has 5 hits
ok: q2 nearest is 4
```

Headless Chromium (Playwright's `chrome-headless-shell`, `--dump-dom` on `file://.../web/index.html`):
the DOM after load shows `id="status" class="badge ok">done`, all three query tables, and the
first query rows `16 | 0.0000`, `10 | 0.4899`, `2 | 0.7637`, `19 | 1.0134`, `8 | 1.0279`.

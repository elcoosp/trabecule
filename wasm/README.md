# trabecule wasm probe

Two entries live here as `.example` files (not `.blood`, so package-level `blood lint .`
reachability and the package's single `main` are unaffected):

- `search.blood.example` — the original probe: builds a 2-node HNSW index (dim 4, m 4, ef 16),
  searches, returns `0` when the top hit is id `1`.
- `search_demo.blood.example` — the browser demo entry used by `web/`: builds a 24-node,
  8-dim HNSW index, runs 3 queries and prints JSON hit lines to WASI stdout. See
  [`web/README.md`](../web/README.md).

## Build (standalone build dir)

`bench/run.blood` declares the package's `main`, so copying an entry into the package as
`wasm/search.blood` or `wasm/search_demo.blood` is rejected with
`rejected duplicate_definition: trabecule.main is declared in bench/run.blood and ...`.
Build in an isolated directory that holds only the modules the entry reaches
(`hnsw.blood` + `metric.blood` and the manifest/lock):

```sh
B=$(mktemp -d)
cp package.blood package.lock hnsw.blood metric.blood "$B/"
cp wasm/search.blood.example "$B/main.blood"
(cd "$B" && blood pkg fetch && blood build trabecule.main --target wasm32-wasip1 -o search.wasm)
```

Observed: `ok: built trabecule.main -> search.wasm` (30,091 bytes).

The original probe also builds for `wasm32-unknown-unknown`:

```sh
(cd "$B" && blood build trabecule.main --target wasm32-unknown-unknown -o search_unknown.wasm)
```

Observed: `ok: built trabecule.main -> search_unknown.wasm` (27,962 bytes); imports none,
exports `memory`, `__wasm_call_ctors`, `main`.

## Run the probe with Node's WASI

```sh
node -e '
const {WASI} = require("node:wasi");
const fs = require("node:fs");
const wasi = new WASI({ version: "preview1", args: ["search"], env: {} });
const wasm = fs.readFileSync("search.wasm");
WebAssembly.instantiate(wasm, { wasi_snapshot_preview1: wasi.wasiImport }).then(({instance}) => {
  console.log("exit code:", wasi.start(instance));
});
'
```

Observed output: `exit code: 0`.

## Browser demo entry

```sh
B=$(mktemp -d)
cp package.blood package.lock hnsw.blood metric.blood "$B/"
cp wasm/search_demo.blood.example "$B/main.blood"
(cd "$B" && blood pkg fetch && blood build trabecule.main --target wasm32-wasip1 -o search.wasm)
cp "$B/search.wasm" web/search.wasm
```

Observed: `ok: built trabecule.main -> search.wasm` (59,553 bytes); imports
`wasi_snapshot_preview1.{fd_write, proc_exit}`, exports `memory`, `__wasm_call_ctors`, `_start`.

## Notes

- `main` must be the only zero-argument top-level entry function, return `u8` (or `()`), and
  is what the build emits as `_start`/`main`.
- Effects (`needs { std.sys.Stdio }`) work on `main`, but a `try/catch` inside a non-`main`
  exported wasm function is rejected with `[solve] unsupported generics`.
- `blood build wasm/<file>.blood --target ...` does not accept a file entry when the package has
  another `main`; build by entry symbol (`trabecule.main`) from the standalone dir.
- Built artifacts are throwaway except `web/search.wasm`, which the browser demo commits.

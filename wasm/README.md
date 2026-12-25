# trabecule wasm probe

`search.blood.example` is a tiny entry that builds a 2-node HNSW index (dim 4, m 4, ef 16),
searches for a query and returns `0` when the top hit has id `1`.

It is committed as `.example` rather than `.blood`: a package-level `main` changes
`blood lint .` reachability and flags unrelated public exports (`recall_at`, `rerank_l2`) as
unwired. Copy it to `wasm/search.blood` to reproduce the probe, and delete the copy afterwards.

```sh
cp wasm/search.blood.example wasm/search.blood
```

## Build (WASI)

```sh
~/.blood/default/blood build wasm/search.blood --target wasm32-wasip1 -o wasm/search.wasm
```

Observed output:

```text
ok: built trabecule.main -> wasm/search.wasm
```

Run with Node's WASI (`node v26.15.0`, preview1):

```sh
node -e '
const {WASI} = require("node:wasi");
const fs = require("node:fs");
const wasi = new WASI({ version: "preview1", args: ["search"], env: {} });
const wasm = fs.readFileSync("wasm/search.wasm");
WebAssembly.instantiate(wasm, { wasi_snapshot_preview1: wasi.wasiImport }).then(({instance}) => {
  console.log("exit code:", wasi.start(instance));
});
'
```

Observed output:

```text
exit code: 0
```

Exports: `memory`, `__wasm_call_ctors`, `_start`.

## Build (wasm32-unknown-unknown)

```sh
~/.blood/default/blood build wasm/search.blood --target wasm32-unknown-unknown -o wasm/search_unknown.wasm
```

Observed output:

```text
ok: built trabecule.main -> wasm/search_unknown.wasm
```

Exports: `memory`, `__wasm_call_ctors`, `main`. Called from Node after
`__wasm_call_ctors()`, `main()` returns `0`.

A cdylib variant also builds when the entry is named by symbol:

```sh
~/.blood/default/blood build trabecule.main --target wasm32-unknown-unknown --emit cdylib -o wasm/search_unknown_cd.wasm
```

Observed output:

```text
ok: built trabecule.main -> wasm/search_unknown_cd.wasm
```

Note: passing the file path together with `--emit cdylib`
(`blood build wasm/search.blood --target wasm32-unknown-unknown --emit cdylib`) fails resolution
with `error: not found: definition 'wasm/search.blood'`; naming the entry `trabecule.main`
works.

## Recipe

```sh
cp wasm/search.blood.example wasm/search.blood
~/.blood/default/blood check wasm/search.blood
~/.blood/default/blood build wasm/search.blood --target wasm32-wasip1 -o wasm/search.wasm
~/.blood/default/blood build wasm/search.blood --target wasm32-unknown-unknown -o wasm/search_unknown.wasm
rm -f wasm/search.blood wasm/search.wasm wasm/search_unknown.wasm
```

The built `.wasm` files are throwaway artifacts and are not committed.

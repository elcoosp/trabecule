<div align="center">
  <img src="https://cdn.jsdelivr.net/gh/elcoosp/trabecule@main/docs/logo.png" alt="trabecule logo" width="300"/>
  <p>
    <strong>An approximate nearest neighbour index in pure Blood: HNSW over BLAS distances, graph invariants proved in-language, no GC and no <code>unsafe</code>.</strong><br/>
    trabecule implements HNSW (the hnswlib algorithm) on flat SoA buffers, IVF and product quantization on <code>pkg/kmeans</code>, and filtered search with ColBERT MaxSim rerank. Distances go through the real <code>blas.Blas</code> contract, SIMD kernels use <code>std.simd</code>, and the HNSW link-degree invariant is proved exhaustively with <code>pkg/verify</code> — with a mutation gate that catches a removed guard. It targets Blood developers who need vectors searchable on a laptop, a server or a browser tab: a warm search allocates zero heap bytes and a 59 KB wasm build runs in one HTML page.
  </p>
  <p>
    <a href="https://github.com/elcoosp/trabecule/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/elcoosp/trabecule/ci.yml?style=flat-square&label=ci" alt="CI status"/></a>
    <a href="https://github.com/elcoosp/trabecule/releases/latest"><img src="https://img.shields.io/github/v/release/elcoosp/trabecule?style=flat-square" alt="Latest release"/></a>
    <a href="LICENSE-MIT"><img src="https://img.shields.io/badge/license-MIT%20OR%20Apache--2.0-blue?style=flat-square" alt="License: MIT OR Apache-2.0"/></a>
    <a href="package.blood"><img src="https://img.shields.io/badge/blood-0.0.28-B3122E?style=flat-square" alt="Blood toolchain 0.0.28"/></a>
    <a href="docs/STATUS.md"><img src="https://img.shields.io/badge/tests-159%20passing-brightgreen?style=flat-square" alt="159 tests passing"/></a>
    <a href="docs/CLAIMS.md"><img src="https://img.shields.io/badge/unsafe-0-brightgreen?style=flat-square" alt="Zero unsafe"/></a>
    <a href="docs/CLAIMS.md"><img src="https://img.shields.io/badge/proof-Proof.Proved-B3122E?style=flat-square" alt="Proof.Proved"/></a>
  </p>
  <p>
    <a href="#quickstart">Quickstart</a> •
    <a href="#usage">Usage</a> •
    <a href="#benchmarks">Benchmarks</a> •
    <a href="#status">Status</a> •
    <a href="docs/ARCHITECTURE.md">Architecture</a> •
    <a href="docs/CLAIMS.md">Claims</a>
  </p>
</div>

## Quickstart

Requires Blood 0.0.28 and Clang 16+. Add the package to `package.blood`:

```blood
Package {
    name: "app"
    entry: "app.main"
    deps: [Dep { name: "trabecule", source: .Git { url: "https://github.com/elcoosp/trabecule", tag: "v0.7.5" } }]
    grants: [Grant { via: ["trabecule", "kmeans"], caps: [.Scheduler] }]
}
```

Then index three vectors and search:

```blood
namespace app

pub fn main() needs { std.sys.Stdio } fails { std.sys.IoError, trabecule.HnswError } {
    let idx = trabecule.Hnsw.new(dim: 4u64, metric: .L2, m: 4u64, ef_construction: 32u64)?
    idx.insert(1u64, [0.0, 0.0, 0.0, 0.0])?
    idx.insert(2u64, [1.0, 0.0, 0.0, 0.0])?
    idx.insert(3u64, [0.0, 1.0, 0.0, 0.0])?
    let hits = idx.search([0.9, 0.1, 0.0, 0.0], 2u64, 8u64)?
    for h in hits { std.sys.Stdio.write_out("${h.id} ${h.score}\n")? }
    std.sys.Stdio.write_out("unreachable=${idx.validate().unreachable}\n")?
}
```

Run it with `blood run app.main`. Expected output:

```text
2 0.020000005
1 0.81999993
unreachable=0
```

`Hnsw.new` takes named arguments that fill the `Config` struct (`dim`, `metric`, `m`, `ef_construction`, `seed`). The index provides `blas.Ref` internally, so no effect wiring is needed.

## Features

- **Allocation-free warm search.** `Hnsw.search_into` reuses one stamp array, both heaps, and the neighbour and ordering scratch; a test wraps it in `@budget(max_heap_allocs: 0)`.
- **Invariants you can check and prove.** `Hnsw.validate()` checks degree bounds (`2M` on layer 0, `M` above), level consistency, the entry point at `max_level` and reachability of every live node. `tests/verify_model_tests.blood` proves the link-degree rule exhaustively with `pkg/verify` on the 3-node and 4-node models (`Proof.Proved`, 64 states at cap 3) and uses `verify.breaks` to prove the test catches three mutants (dropped guard, half guard, self-loop). `slo.toml` records the measured SLO gates and `tests/slo_tests.blood` checks them.
- **Comptime distance kernel on both seams.** `Config.kernel` defaults to `.Simd`, which dispatches every comparison to `std.simd.f32x8` kernels (four accumulators, single-pass cosine); `.Blas` keeps the `blas.Blas` contract (`sdot`, `snrm2` via `blas.Ref`) live and tested. The BLAS reference and the SIMD kernels are checked against each other in `tests/metric_tests.blood`.
- **Compression that is measured.** SQ8 stores one byte per dimension (4x smaller than `f32`); product quantization stores 8 bytes for a 32-dim vector with ADC recall@10 0.86 and 1.00 after reranking the top 50; IVFPQ keeps residual codes in flat inverted lists; alternating OPQ (orthogonal Procrustes refinement) lifts ADC recall from 0.42 to 0.52 on non-isotropic data.
- **Parallel shards when you need scale.** `Sharded.build` splits the corpus across HNSW shards built and queried through `std.tasks.Tasks`: a 4-shard build ran 4.2x faster than a single index on 10 cores, with the recall trade-off measured in [bench/shard.md](bench/shard.md).
- **Filtered search and late interaction.** Allow-list predicates with tag filters (`Allow.from_tags`), `Hnsw.search_filtered` traversal, RRF fusion of dense and sparse lists, and ColBERT MaxSim reranking.
- **Persistence and ingest.** `TRAB v1` snapshots carry a BLAKE3 digest and rebuild to byte-identical bytes; `gguf_matrix` and `arrow_vectors` read f32 tensors and float columns through `pkg/gguf` / `pkg/arrow`; `map_bytes` / `load_mapped` use `std.ReadMap`; `.fvecs` / `.ivecs` readers handle SIFT-format datasets.
- **Runs in a browser tab.** [web/index.html](web/index.html) embeds a 59,553-byte `wasm32-wasip1` binary and a minimal WASI shim; the HNSW search executes on-device and was verified under Node and headless Chrome.

## How it works

```mermaid
flowchart LR
    data[fvecs / f32 rows] --> hnsw[trabecule.hnsw]
    data --> ivf[trabecule.ivf]
    data --> pq[trabecule.pq]
    hnsw --> metric[trabecule.metric]
    ivf --> metric
    metric --> blas[blas.Blas · blas.Ref]
    metric --> simd[std.simd f32x8]
    hnsw --> filter[trabecule.filter]
    ivf --> kmeans[pkg.kmeans]
    pq --> kmeans
    hnsw --> store[trabecule.store]
    store --> blake3[std.hash.blake3]
    hnsw --> verify[pkg.verify model]
```

The HNSW graph keeps vectors in one row-major `Vec<f32>`, levels in a `Vec<u8>`, and every node-layer adjacency list as a singly linked list in a recycled slot arena (`slot_to`, `slot_next`, `slot_free`). Insertion draws geometric levels from a seeded SplitMix64 stream, descends greedily, runs a beam of `ef_construction` at each layer, selects neighbours with hnswlib's heuristic plus backfill, and prunes back-links to `2M` / `M`. Deletion sets tombstones; searches skip them and the graph stays navigable. Details, the snapshot byte layout and the module map are in [ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Repository layout

```text
package.blood          manifest: deps blas, kmeans, gguf, arrow; test dep verify
src/                   the library (one package, namespace trabecule)
  metric.blood         Metric, blas.Blas and std.simd distance kernels, Kernel selection
  hnsw.blood           Hnsw graph, config, search, validate, brute_force, recall_at
  shard.blood          Sharded parallel build and query
  batch.blood          Hnsw.search_batch parallel query
  ivf.blood            Ivf on pkg.kmeans
  quant.blood          Scalar8 SQ8 codec and rerank_l2
  pq.blood             Pq, IvfPq, Opq (OPQ-pca and alternating Procrustes refinement)
  filter.blood         Allow predicates, filtered search, RRF, ColBERT MaxSim
  store.blood          TRAB v1 snapshot, BLAKE3 content address, save/load
  loaders.blood        gguf_matrix, arrow_vectors, mmap snapshot loading
  datasets.blood       fvecs / ivecs readers
  obs.blood            BuildRow / SearchRow ledger rows, SLO helpers
tests/                 unit, integration, budget, golden, model-proof and SLO tests
bench/                 measured ledgers (sift, sift1m, differential, qps, perf, shard, opq, ci), run.blood
docs/                  ARCHITECTURE, ROADMAP, STATUS, CLAIMS, SLO, logo
goldens/               cross-host golden digests
web/                   self-contained browser wasm demo
wasm/                  wasm build recipes
slo.toml               measured SLO gates
```

## Usage

### Filtered search

```blood
let allow = trabecule.Allow.from_tags(idx, tags, 0b100u64)
let mut out = Vec.with_capacity(10u64)
idx.search_filtered(query, 10u64, 64u64, allow, mut out)?
```

`Hnsw.search_filtered_scan` is the exact filtered oracle for recall measurements. For hybrid retrieval, `rrf_fuse(dense_hits, sparse_ids, sparse_scores, k, rrf_k)` blends a dense ranking with a sparse one by reciprocal rank; `maxsim` and `rerank_maxsim` implement ColBERT late interaction.

### Quantization, IVF, persistence

```blood
let codec = trabecule.Scalar8.fit(data, rows, dim)?
let pq = trabecule.Pq.fit(data, rows, dim, 8u64, 8u64)          // 8 subspaces, 8-bit codes
let ivf = trabecule.Ivf.build(data, ids, trabecule.IvfConfig { dim: dim, nlist: 16u64, nprobe: 4u64 })?
let snap = idx.to_bytes()
let back = trabecule.Hnsw.from_bytes(snap.view_of())?
```

`Ivf.build`, `Pq.fit` and `IvfPq.build` come from `pkg/kmeans` and run on `std.tasks.Tasks`; provide `std.tasks.PoolTasks` and give the caller the `.Scheduler` capability.

### Collaborative text (fibrine)

`src/collab.blood` bridges [fibrine](https://github.com/elcoosp/fibrine) CRDT text to `Hnsw`:
`embed_text(text, dim)` hashes characters and adjacent pairs into a unit-norm vector (default
`TEXT_DIM = 32`), `index_texts(ids, texts, dim)` builds a cosine index, and
`search_texts(idx, query, k, ef)` queries it. `tests/fibrine_tests.blood` merges concurrent
Fugue and RGA replica edits, then indexes the converged text and queries it; fibrine is pinned
from GitHub at `9eb3018` (`fibrine.text`).

```blood
let idx = trabecule.index_texts([1u64, 2u64], ["nearest neighbour graph", "crdt merge laws"], trabecule.TEXT_DIM)?
let hits = trabecule.search_texts(mut idx, "crdt merge", 2u64, 32u64)?
```

`glotte` (pinned `v0.4.0`) provides locale collation: `TextIndex` breaks equal-score search
ties by CLDR collation for its locale, and `sort_localized(locale, words)` sorts strings with
the same collator (`tests/glotte_tests.blood`: Swedish `ä` after `z`, English `Ä` with `A`).

`HnswError` derives the shared `thrombin` adapter (pinned at `e6aa580`) so callers can erase it
into `thrombin.Report.from<HnswError>(err)` and render it with the standard handlers;
`tests/thrombin_tests.blood` covers both Compact and Json rendering.

### Datasets and benchmarks

```sh
blood test                              # 159 tests
blood run main                          # bench/run.blood: writes bench/ledger.jsonl
TRABECULE_SIFT_DIR=/tmp/siftsmall blood test bench/sift_tests.blood -k sift --show-output
```

`src/datasets.blood` reads SIFT-format `.fvecs` and `.ivecs` files (`read_fvecs`, `read_ivecs_table`, `read_ivecs`).

## Benchmarks

Measured on a Mac mini (macOS arm64), Blood 0.0.28, native engine, `blas.Ref` distances. Every number below comes from a file in [`bench/`](bench/) with its commands and parameters.

Real **siftsmall** (10,000 x 128, L2, `M=16`, `efConstruction=200`, 100 queries, `k=10`) — [bench/sift.md](bench/sift.md):

| ef | recall@10 | QPS |
| ---: | ---: | ---: |
| 16 | 0.987 | 947 |
| 32 | 1.000 | 300 |
| 64 | 1.000 | 195 |
| 128 | 1.000 | 120 |

Build: 500.9 s for 10,000 vectors, `unreachable = 0`.

SIFT1M prefix, first 100,000 base vectors, 200 queries, recall vs exact prefix brute force, default `.Simd` kernel — [bench/sift1m.md](bench/sift1m.md): recall@10 0.917 at ef 16, 0.973 at ef 32, 0.996 at ef 64, 0.998 at ef 128; build 656.5 s (6.57 ms/insert, which extrapolates to ~1.8 h for the full 1M single-threaded; SIFT1M itself is not claimed as measured). A 20,000-vector prefix with the earlier `.Blas` kernel reached 0.9925 at ef 32.

Differential at recall@10 ~0.99 on 2,000 x 32 vectors, 100 queries, single thread:

| library | ef | recall@10 | QPS |
| --- | ---: | ---: | ---: |
| trabecule (`.Simd` kernel, `M=16`, efConstruction 100) | 40 | 0.991 | 6,581 |
| hnswlib 0.8.0 | 64 | 0.994 | 48,034 |
| usearch 2.23.0 | 64 | 0.994 | 46,860 |

The `.Simd` kernel is 2.3x to 6.5x faster than the `.Blas` kernel at equal recall and builds 3.3x faster ([bench/qps.md](bench/qps.md)); a second round of search-loop work added another 1.20x-1.28x ([bench/qps.md](bench/qps.md) Round 2), and `Hnsw.search_batch` spreads queries over `std.tasks.Tasks` (29,249 QPS at ef 40 on 10 workers, byte-identical results). The earlier scalar `blas.Ref` tables are kept in [bench/differential.md](bench/differential.md). The remaining single-thread gap to the C++ libraries is about 7x; the measurement host was shared, so absolute QPS are order-of-magnitude. The insert path was tightened separately: 54.3k -> 895 allocations and 8.3 MiB -> 915 KiB of heap for the same byte-identical graph ([bench/perf.md](bench/perf.md)).

## Fuzzing

`trabecule` dogfoods [`coag`](https://github.com/elcoosp/coag), pinned in `package.blood` / `package.lock`
at tag `v0.1.0` (`e28edde`). The targets live in `src/coag_targets.blood`:

- `HnswIndexTarget` — random metric/kernel/`m`/`ef_construction`/`k`/`ef`, insertion order (forward or
  reversed), byte-range ids, `Remove`, and snapshot round-trip; asserts graph invariants, hit ordering,
  id stability, exact top-k when `ef >= n`, and identical search results after `to_bytes` / `from_bytes`.
- `Scalar8Target` — random matrix with scale sweeps: fit, encode, `Option` accessor bounds, distance
  finiteness/non-negativity, out-of-range row/query-shape refusals.
- `DecodeTarget` — arbitrary tape bytes through `Hnsw.from_bytes`, `read_fvecs`, `read_ivecs_table`,
  `gguf_matrix` and `arrow_vectors`; typed error or a self-consistent decoded value, never a trap.

The CI gate runs three 512-execution campaigns (4 workers) and a `coag.report.ratchet` against the
committed ledgers `ledger/trabecule-{hnsw,scalar8,decode}.jsonl`:

```sh
blood test tests/coag_tests.blood -k coag
```

Longer campaigns are env-driven (not part of `blood test`):

```sh
TRABECULE_COAG_TARGET=hnsw TRABECULE_COAG_SEED=42 TRABECULE_COAG_EXECS=20000 \
TRABECULE_COAG_WORKERS=4 blood test bench/coag_long_tests.blood -k 'coag long' --show-output
```

Coverage is the `(edges, edge_buckets)` pair in the ledger, ratcheted with `coag.report.ratchet`
(zero-regression gate). PQ/IVF *fit* paths need `std.tasks.Tasks`; `Target::run` is strictly pure
in coag v0.1.0 so those paths cannot be campaign targets yet (finding reported to coag); they stay
covered by `tests/pq_tests.blood` and `tests/ivf_tests.blood`.

Last runs (2026-12-27, Blood 0.0.28): CI gate 3 x 512 execs, 0 failures, ratchet `Pass`;
20,000-exec swarm campaigns on `hnsw` (seeds 1001, 2002, 5005), `scalar8` (seed 3003) and
`decode` (seed 4004), 0 failures after fixes. Findings from the campaigns (details in
`docs/HARDENING.md`): the snapshot now persists `Config.kernel` (reserved header byte,
`StoreError.BadKernel`), and HNSW layer-0 reachability is guaranteed by protected parent edges
with sibling reparenting when a prune overflows the degree cap; the pre-fix seed 2002 campaign
recorded 1,298 invariant failures, and the same seed is clean after the fix.

## Compared to alternatives

| | trabecule | hnswlib | usearch |
| --- | --- | --- | --- |
| Language | pure Blood, no FFI, no `unsafe` | C++ | C++ |
| HNSW | yes | yes | yes |
| IVF / PQ / IVFPQ | yes, via `pkg/kmeans` | FAISS territory, not hnswlib | yes |
| Filtered search, ColBERT MaxSim | yes | no | limited |
| Model-checked invariants | yes, `pkg/verify` | no | no |
| WASM | 59 KB `wasm32-wasip1` demo | buildable | buildable |
| QPS at recall 0.99 (2k x 32) | 6,581 | 48,034 | 46,860 |

Choose hnswlib or usearch if throughput is the only axis today. Choose trabecule if you are writing Blood, need `pkg/verify`-backed guarantees, or want the same index in a browser tab.

## Status

> [!IMPORTANT]
> Pre-alpha (`0.7.14`). The API has not stabilised before 1.0; no back-compat layers are kept. Not production-ready.

- Tests: 159 passing (`blood test`), `blood check` clean, `blood lint .` 0 findings.
- Measured on macOS arm64 (Mac mini) with Blood 0.0.28 and re-verified on 0.0.25. CI runs on macOS 15 and Ubuntu 24.04 (`.github/workflows/ci.yml`); the latest `main` run is green on both legs, and `tests/goldens_tests.blood` produces identical digests on Linux x86_64 under Docker ([bench/ci.md](bench/ci.md), [goldens/README.md](goldens/README.md)).
- Not measured yet: full SIFT1M (prefixes are), QPS parity with C++ single-thread libraries (about 7x away), and parallel build inside a single index (sharding is measured instead). Each is listed as open in [CLAIMS.md](docs/CLAIMS.md), never claimed.
- `pkg/verify` proofs cover the 3-node link-rule model; full-size graphs are gated by `Hnsw.validate()` plus recall measurements.

Questions and bug reports: open an issue on [GitHub](https://github.com/elcoosp/trabecule/issues).

## Learn more

- [ARCHITECTURE.md](docs/ARCHITECTURE.md) — module map, HNSW internals, snapshot format, verification strategy.
- [CLAIMS.md](docs/CLAIMS.md) — every claim with its evidence, and the open list.
- [SPEC.md](SPEC.md) · [inv.toml](inv.toml) · [PROOF_HOLES.md](PROOF_HOLES.md) — frozen semantics and the tiered invariant registry.
- [STATUS.md](docs/STATUS.md) — milestone ratchet and gate evidence.
- [ROADMAP.md](docs/ROADMAP.md) — W0..W7 with gates.
- [bench/](bench/) — ledgers for siftsmall, the SIFT1M prefix, the hnswlib/USearch differential, the SIMD kernel and QPS round 2, insert performance, sharding, OPQ and the JSONL recall ledger.
- [SLO.md](docs/SLO.md) — each `slo.toml` gate mapped to its evidence file.
- [HARDENING.md](docs/HARDENING.md) — bug hunt and security fixes, with their regression tests.
- [THREAT_MODEL.md](docs/THREAT_MODEL.md) — trust boundaries, hostile-input controls and limits.
- [CHANGELOG.md](CHANGELOG.md) — release history.
- [goldens/README.md](goldens/README.md) — cross-host golden digests (distances, snapshot fixture, SQ8/PQ codes, BLAKE3).
- [web/README.md](web/README.md) · [wasm/README.md](wasm/README.md) — the browser demo and wasm build recipe.

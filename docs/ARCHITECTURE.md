# trabecule — Architecture

> The reference ANN index for Blood: HNSW over a SIMD distance service on `blas.Blas`,
> graph invariants model-checked in-language with `pkg/verify`, IVF on `pkg/kmeans`,
> SQ8 scalar quantization with exact rerank, deterministic content-addressed snapshots.
> No GC, no `unsafe`, no FFI, no simulation.

## 1. What this is

`trabecule` is a ANN (approximate nearest neighbour) library written in pure Blood. It owns
the index algorithms and *borrows* every systems primitive from Blood's own substrate:

| Need | Substrate (not reimplemented) | Where trabecule calls it |
| --- | --- | --- |
| L2 / inner-product / cosine distance | `pkg/blas` — `blas.Blas` (`sdot`, `snrm2`) via `blas.Ref` | `metric.blood` (`l2_sq`, `dot`, `cosine_dist`, `distance`) |
| SIMD inner loops | `std.simd` (`f32x8`, `i8x32` for quantized kernels) | `metric.blood` (`l2_sq_simd`, `dot_simd`), `quant.blood` |
| IVF clustering | `pkg/kmeans` (`fit_f32`, `Options`) | `ivf.blood` (`Ivf.build`) |
| Parallel build | `std.tasks.Tasks` (`PoolTasks`) | through `pkg/kmeans` (`caps: [.Scheduler]`) |
| Graph invariants proof + mutation gate | `pkg/verify` (`Model`, `spec`, `try_explore`, `Proof`, `breaks`) | `verify_model_tests.blood` |
| Content addressing | `std.hash` (`blake3`) | `store.blood` (`to_bytes` digest, `content_hash`) |
| Persistence bytes | `std.bytes.Bytes` | `store.blood` |
| Allocation budget proof | `@budget(max_heap_allocs: 0)` | `hnsw_tests.blood` (`budget_search_step`) |

No reimplementation of blas, kmeans, simd, arena, soa, gguf, arrow, sketch or verify lives here.

## 2. Module map

```
package trabecule  (one package, one namespace; files are the conceptual modules)

src/metric.blood  Metric {L2, Ip, Cosine}, distance() on blas.Blas, f32x8 SIMD kernels
src/hnsw.blood   Hnsw: flat SoA graph, slot arena for links, greedy + beam search,
                 heuristic neighbour selection, tombstones, validate(), brute_force(), recall_at()
src/quant.blood  Scalar8: per-dimension affine SQ8 codec + full-precision rerank_l2()
src/ivf.blood    Ivf: pkg/kmeans centroids, flat inverted lists, nprobe search
src/store.blood  to_bytes / from_bytes / content_hash / save / load (magic TRAB v1, BLAKE3 trailer)
src/pq.blood     Pq: product quantization on pkg/kmeans, ADC tables, rerank search; Opq (OPQ-pca); IvfPq
src/shard.blood  Sharded: parallel build/query across HNSW shards over std.tasks.Tasks
src/batch.blood  Hnsw.search_batch: parallel batch query with one SearchScratch per worker
slo.toml         measured SLO gates (parsed by slo_tests.blood, mapped in SLO.md)
src/filter.blood Allow predicate bitset, filtered HNSW traversal, RRF fusion, ColBERT MaxSim
src/loaders.blood gguf_matrix (pkg/gguf), arrow_vectors (pkg/arrow), map_bytes/load_mapped (std.ReadMap)
src/datasets.blood fvecs / ivecs readers for SIFT-format corpora (Dataset, IdTable, read_fvecs, read_ivecs)
src/obs.blood    BuildRow/SearchRow ledger rows (JSON lines), percentile, recall_mean, SLO
bench/run.blood  seeded bench entry that prints and writes bench/ledger.jsonl
bench/export/    standalone nested package that writes the differential corpus as fvecs
bench/*.md       measured ledgers: perf.md, differential.md, sift.md
wasm/            wasm32-wasip1 probes + build/run recipe
web/             self-contained browser demo (index.html + embedded 59.5 KB wasm32-wasip1 binary)
*_tests.blood    unit + integration + budget + model gates (sibling naming convention)
ledger_tests.blood  measured recall@k / QPS ledger (prints JSON lines)
```

The design vocabulary from the mission maps 1:1 onto these files: `trabecule.metric`,
`trabecule.hnsw`, `trabecule.ivf`, `trabecule.quant` (+ `pq.blood`), `trabecule.filter`,
`trabecule.store` (+ `loaders.blood`), `trabecule.obs` (`obs.blood`), `trabecule.wasm`
(`wasm/`), plus the verification model (`verify_model_tests.blood`) and the ledger
(`ledger_tests.blood`, `bench/run.blood`).

## 3. HNSW design (hnsw.blood)

Port of the canonical `hnswlib` algorithm onto flat buffers:

```
Config { dim, metric = .L2, m = 16, ef_construction = 200, seed = 0 }
Hnsw.new(dim: 384, metric: .Cosine, m: 16, ef_construction: 200)
```

- **Vectors.** `vectors: Vec<f32>` row-major `n * dim` (SoA-friendly, cache-linear per node).
- **Levels.** `levels: Vec<u8>`; the draw is geometric, `floor(-ln(u) * 1/ln(M))`, capped at
  `LEVEL_CAP = 16`, from a SplitMix64 stream seeded by `Config.seed` (deterministic builds).
- **Adjacency = slot arena.** Every node-layer list is a singly linked list in two flat arrays
  (`slot_to`, `slot_next`), with a free list (`slot_free`) recycling pruned slots. Heads:
  `head0` (layer 0, dense) and `up_heads` (layers >= 1, allocated per node via `up_base`).
  `NONE = 0xFFFF_FFFF`. No per-node `Vec`, no GC, one arena.
- **Insert.** Greedy descent (`greedy`) from `max_level` down to `level + 1`; for each layer
  from `min(level, max_level)` down to 0: `search_layer(ef_construction)` (binary heaps over
  reused scratch), `select_heuristic` (hnswlib's heuristic: keep `e` only if no already-selected
  neighbour is closer to `e` than the base is, then backfill rejected candidates), `link_set`
  on the new node, mutual links back with pruning to `2M` (layer 0) / `M` (upper layers).
- **Search.** Greedy descent to layer 1, then `search_layer(ef)` on layer 0; results are sorted
  ascending and tombstoned nodes are skipped. `ef` is clamped to at least `k`.
- **Visited pool.** `visits: Vec<u32>` holds one stamp per node; `stamp` increments per call
  (reset at `u32.MAX`). No per-query visited allocation.
- **Zero-alloc search.** `Hnsw.search_into(query, k, ef, out)` reuses the candidate min-heap
  (`ch_*`), result max-heap (`rh_*`), neighbour scratch (`sc_*`), ordering scratch (`ord`) and
  `visits`; after one warm-up call with the same `ef`, a search allocates **0 bytes**
  (proved by `@budget(max_heap_allocs: 0)` in `hnsw_tests.blood`).
- **Updates / deletes.** `insert` appends a node; `remove(id)` sets tombstone flags per matching
  node (searches skip tombstones, the graph stays navigable). `live_len()` counts live nodes.
- **Invariants (`Hnsw.validate`)** — degree `<= 2M` on layer 0, `<= M` above, `level < LEVEL_CAP`,
  upper-heads present for `level >= 1`, entry point sits at `max_level`, and **every live node
  reachable from the entry point along layer-0 links**. Link symmetry is reported
  (`asymmetric_links`) but not required: pruning may drop a backlink, exactly as in hnswlib.

## 4. Distance service (metric.blood)

- `distance(metric, x, y)` runs on `blas.Blas`: `l2_sq` folds the difference through a 256-float
  stack chunk and calls `sdot`; `dot` calls `sdot`; `cosine_dist` calls `sdot` + `snrm2`.
  A caller-provided `blas.cblas.Live` would slot in unchanged (`needs { blas.Blas }` is a seam,
  not a hard dependency).
- `l2_sq_simd` / `dot_simd` use `std.simd.f32x8` eight lanes at a time with a scalar tail.
  `distance_simd` picks the SIMD kernel per metric.
- All entry points of the index `provide { blas.Ref }` today, so `idx.search(...)` needs no
  effect wiring for the caller.

## 5. Quantization (quant.blood)

`Scalar8.fit(data, rows, dim)` learns per-dimension `[min, max]` ranges (shared by the index,
not per vector), encodes every row to `i8` (1 byte/dimension → 4x smaller than `f32`),
`approx_l2` dequantizes the component difference with the shared scale (f32x8 kernel), and
`rerank_l2` reorders candidate rows with exact full-precision L2.

## 6. IVF (ivf.blood)

`Ivf.build(data, ids, IvfConfig)` calls `kmeans.fit_f32` (k-means++, Lloyd, deterministic from
`seed`, parallel via `std.tasks.Tasks`) and links rows into inverted lists with a flat
`head`/`next` array. `Ivf.search(query, k, nprobe)` ranks centroids with `distance`, scans the
`nprobe` closest lists and returns top-k. With `nprobe == nlist` the result equals brute force.

## 7. Store format (store.blood)

```
offset  size            field
0       4               magic "TRAB"
4       1               format version (1)
5       1               Metric code (0 L2, 1 Ip, 2 Cosine)
6       2               reserved (0)
8       8               dim            (u64 LE)
16      8               m              (u64 LE)
24      8               ef_construction(u64 LE)
32      8               seed           (u64 LE)
40      8               n              (u64 LE)
48      n * (9 + 4*dim) id u64 LE | deleted u8 | dim * f32 LE (bit pattern)
end-32  32              BLAKE3 of the payload
```

`from_bytes` verifies the digest before reading, then re-inserts rows in order under the same
seed, so the rebuilt graph is the same graph: `from_bytes(to_bytes(idx)).to_bytes() == to_bytes(idx)`
byte-for-byte (`store_tests.blood`), and `content_hash` is the address of that payload.

## 8. Verification strategy

- **Model proof (hook).** `verify_model_tests.blood` models the HNSW mutual-link rule over the
  three pair edges of a 3-node graph (state `u8`, 8 reachable states) with the degree guard
  `deg <= cap`. `verify.spec.try_explore` is exhaustive, so `Proof.Proved` is a proof.
  The cap was checked at `2` (the real layer-0 bound for 3 nodes) and `0` (edge-free).
- **Mutation gate.** The same model with the degree guard removed (`bug: true`, cap `1`) is
  `Proof.Violated` and `verify.breaks("drop_degree_guard", ...)` must answer `Caught`.
- **Runtime invariants.** `Hnsw.validate()` runs on every built index in tests: degree bounds,
  level consistency, entry point, reachability.
- **Recall gates.** rec against `brute_force` over the same index (tests) and the measured
  ledger ([bench/ledger.jsonl](../bench/ledger.jsonl), [CLAIMS.md](CLAIMS.md)).
- **Allocation gates.** `@budget(max_heap_allocs: 0)` over a warm `search_into`.
- **Format gates.** Digest refusal on a flipped byte, byte-identity round-trip, disk round-trip
  through `TempDir`.

## 9. Filtering, PQ, loaders, wasm, obs (v0.2.0)

- **filter.blood** — `Allow` bitset over node indices (`all`, `none`, `set`, `has`, `count`,
  `from_tags`). `Hnsw.search_filtered` descends greedily to layer 1, then runs a layer-0 beam
  that expands disallowed nodes for connectivity while only allowed live nodes enter the result
  heap. `search_filtered_scan` is the exact oracle. `rrf_fuse` blends a dense `[Hit]` list with
  a sparse `(ids, scores)` list by reciprocal rank (`1/(rrf_k + rank)`, higher = better).
  `maxsim` / `rerank_maxsim` implement ColBERT late interaction (sum over query tokens of the
  max dot over doc tokens, `dot_simd`).
- **pq.blood** — `Pq.fit`/`fit_seeded` runs `kmeans.fit_f32` per subspace (Lloyd, PlusPlus,
  seed), stores codebooks and one `u8` code per subspace, builds a per-query ADC squared-L2
  distance table (`l2_sq_simd`) and searches with `search` or `search_rerank` (exact rerank via
  `rerank_l2`). OPQ is absent because `pkg/kmeans` has no orthogonal-transform optimizer.
- **loaders.blood** — `gguf_matrix` (f32 tensor via `pkg/gguf`), `arrow_vectors` (FixedSizeList,
  List, LargeList of Float32 via `pkg/arrow`), `map_bytes` / `load_mapped` (mmap through
  `std.ReadMap`; the mapping is closed after the rebuild).
- **wasm/** — `search.blood.example` builds a tiny index and searches it;
  `blood build --target wasm32-wasip1` yields a 30091-byte binary that exits 0 under Node WASI;
  `wasm32-unknown-unknown` also builds. The probe is `.example` so a package-level `main` does
  not disturb lint reachability.
- **obs.blood / bench/run.blood** — typed `BuildRow` / `SearchRow` JSON lines, `percentile`,
  `recall_mean`, `Slo.meets`; the bench entry runs a seeded corpus sweep and writes
  `bench/ledger.jsonl`.

## 10. v0.3.0 additions

- **Insert path is allocation-free** (`bench/perf.md`): `select_heuristic` works on node indices
  through reusable scratch (`sel_c`, `sel_d`, `sel_u`, `sel_dis`, `chosen`, `kept`), the prune
  path reuses `load_list`/`sc_id`, and the beam's `rh_d` is reused as the candidate distance
  vector. Allocations 54.3k → 895 (60.7x), heap 8.3 MiB → 915 KiB, graph byte-identical.
- **IVFPQ** (`pq.blood`): coarse k-means on ids, residual PQ per subspace, flat inverted lists,
  per-probed-list ADC table, `search` / `search_rerank`. OPQ is documented as not implemented
  (no SVD/Procrustes optimizer in `pkg/kmeans` or `std`).
- **Datasets** (`datasets.blood`): `read_fvecs` / `read_ivecs` for SIFT-format corpora with
  truncation and shape refusals; `bench/sift.md` records a measured siftsmall ledger.
- **Differential** (`bench/differential.md`): same corpus and parameters against hnswlib 0.8.0
  and usearch 2.23.0; the measured gap is the scalar `blas.Ref` distance kernel.
- **Browser demo** (`web/index.html`): one HTML page with the wasm32-wasip1 binary embedded
  base64, a minimal WASI shim (`web/glue.js`), verified under Node and headless Chrome.
- **CI** (`.github/workflows/ci.yml`): installs Blood 0.0.25, `blood pkg fetch`, then check,
  lint, test on macOS 15 and Ubuntu 24.04. Runs stayed queued upstream; no completed run has
  been observed yet.

## 11. v0.4.0 additions

- **Comptime kernel choice** (`metric.blood`, `hnsw.blood`): `Kernel { Blas, Simd }`, default
  `.Simd`. The SIMD kernels use four independent `f32x8` accumulators (32 floats per step) and
  a single-pass cosine; `.Blas` keeps `distance()` on `blas.Blas`. Measured 3.3x build and
  2.3x-6.5x QPS at equal recall (`bench/qps.md`).
- **Sharding** (`shard.blood`): `Sharded.build` splits rows across shards built with
  `std.tasks.par_map`; `Sharded.search` searches them with `par_for_chunks_mut` and merges
  top-k. 4 shards built 4.2x faster than one index on 10 cores (`bench/shard.md`).
- **OPQ-pca** (`Opq` in `pq.blood`): mean-centering, covariance, cyclic Jacobi eigen-solver,
  rotation `R = V^T`, then `Pq`; orthogonality checked to 1.2e-7; ADC recall 0.840 vs Pq 0.860
  on i.i.d. uniform data (`bench/opq.md`). Not the full alternating OPQ.
- **SIFT1M prefix ledger** (`bench/sift1m.md`): first 20k base vectors, 200 queries,
  exact prefix truth: recall@10 0.9925 at ef 32, 1.000 at ef 128.
- **Cross-host goldens** (`goldens_tests.blood`, `goldens/README.md`): distance bit patterns,
  a TRAB snapshot fixture, SQ8/PQ codes and BLAKE3 digests, identical on macOS arm64 and
  Linux x86_64 (Docker). CI (`bench/ci.md`) is green on `main` for both matrix legs.

## 12. v0.5.0 additions

- **Search loop round 2** (`hnsw.blood`, `bench/qps.md` Round 2): direct slot-list scan,
  hoisted metric/dim/kernel state and cached slice views, one combined heap (`HeapNode`),
  `SearchScratch` split so a read-only `search_core` writes only scratch. +20-28% QPS at
  equal recall over v0.4.0; warm `search_into` still allocates 0 bytes.
- **Parallel batch query** (`batch.blood`): `Hnsw.search_batch(h, queries, nq, k, ef)` splits
  queries over `std.tasks.Tasks`, one reusable `SearchScratch` per worker, `nq * k` slots
  (pad sentinel `u64.MAX`). Byte-identical to sequential for both kernels.
- **Alternating OPQ** (`Opq` in `pq.blood`): PCA rotation then 8 alternating iterations of
  PQ assignment and orthogonal Procrustes (Jacobi SVD of A = sum y t^T, Q = V D U^T, det +1),
  R <- Q R. Non-isotropic corpus ADC recall 0.520 vs 0.4225 (Pq) and 0.4275 (Opq-pca).
- **4-node verify model** (`verify_model_tests.blood`): 6 pair bits, cap 2 reaches 41 states
  and cap 3 all 64, both `Proved`; three mutants (dropped guard, half guard, self-loop) are
  `Caught` with pinned FailureIds.
- **SLO gates** (`slo.toml`, `slo_tests.blood`, `SLO.md`): flat `key = value` gates matching
  recorded evidence; parsed with a tiny hand parser because `package.blood` has no `toml`
  test dependency.

## 13. What is NOT here yet (honest gaps)

- SIFT1M recall@10 (siftsmall is measured; ~50 ms/insert here makes 1M a ~14 h build).
- QPS parity with hnswlib / USearch at equal recall (~21x gap at recall 0.99).
- OPQ; IVF-PQ at scale.
- Parallel HNSW build inside the index (deferred, reason in `bench/perf.md`).
- Cross-host (Linux x86_64) golden byte-identity and the CI workflow's first observed run.

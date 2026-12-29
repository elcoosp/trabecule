# CLAIMS — what is proven, measured, or still open

Every claim names its evidence. Anything without a measured evidence line is listed under
**Open** and is never repeated as a fact in the README.

## Measured / proven

| Claim | Evidence | Host / engine |
| --- | --- | --- |
| HNSW returns the exact brute-force top-10 on the 800x16 seeded corpus at `ef` 16, 32, 64 | `ledger_tests.blood` ledger: recall@10 = 1.0 | native, macOS arm64, `blas.Ref` |
| Search throughput 3.0k QPS at `ef=16`, 2.2k at `ef=32`, 1.4k at `ef=64` on 800x16 | same ledger, per-query `std.time.Timer` | native, macOS arm64 |
| HNSW graph invariants hold after a 200-node build: degree bounds, levels, entry point, full reachability | `hnsw_tests.blood` (`idx.validate().ok()`) | native |
| The HNSW mutual-link degree rule is exhaustively proved on the 3-node model | `verify_model_tests.blood`: `Proof.Proved` | native, `pkg/verify` |
| Dropping the degree guard is caught by the mutation gate | `verify_model_tests.blood`: `verify.breaks(...).assert_caught()` | native, `pkg/verify` |
| A warm `search_into` allocates 0 heap bytes | `hnsw_tests.blood`: `@budget(max_heap_allocs: 0)` | native |
| `trabecule` distances run on the real `blas.Blas` contract (`blas.Ref` provider) | `metric_tests.blood` under `provide { blas.Ref }` | native |
| L2 / IP / cosine agree with hand calculations | `metric_tests.blood` | native |
| SIMD f32x8 kernels match the BLAS reference within 1e-3 on a 37-dim tail case | `metric_tests.blood` | native |
| SQ8 uses 1 byte/dimension (4x smaller than f32) and rerank recovers the exact top-10 on 200x16 | `quant_tests.blood` | native |
| IVF built on `pkg/kmeans` equals brute force at `nprobe == nlist`; deterministic per seed | `ivf_tests.blood` | native, `PoolTasks` |
| Snapshot round-trips byte-identically, digest refuses a flipped byte, disk round-trip works | `store_tests.blood` | native |
| PQ on `pkg/kmeans` compresses to 8 B/vector (dim 32) with ADC recall@10 0.86 and rerank top-50 recall@10 1.00 | `pq_tests.blood` (400 SplitMix64 vectors, 8 subspaces, 256 centroids, 20 queries) | native, `PoolTasks` |
| PQ codes are seed-deterministic | `pq_tests.blood` | native |
| Filtered HNSW returns only allowed ids and recall@5 1.0 vs the exact filtered scan (120-node dim-8, 25% allow-list, ef 64) | `filter_tests.blood` | native |
| RRF fusion and ColBERT MaxSim match hand-worked values | `filter_tests.blood` | native |
| `gguf_matrix` reads f32 tensors via `pkg/gguf`; `arrow_vectors` reads FixedSizeList/List/LargeList Float32 columns via `pkg/arrow`; non-f32 / malformed inputs refused | `loaders_tests.blood` (6 tests) | native |
| mmap snapshot path (`map_bytes` + `load_mapped` over `std.ReadMap`) rebuilds an index | `loaders_tests.blood` | native |
| wasm32-wasip1 build of the HNSW search probe is 30091 bytes and exits 0 under Node WASI | `wasm/README.md` (commands + observed output) | wasm32-wasip1, Node v26.15.0 |
| wasm32-unknown-unknown build of the same probe succeeds | `wasm/README.md` | wasm32-unknown-unknown |
| obs ledger rows format as JSON lines; percentile / recall_mean / SLO behave on known inputs | `obs_tests.blood` (6 tests) | native |
| `bench/run.blood` runs a seeded corpus through HNSW and prints/writes ledger lines | `bench/run.blood` run output (W7 report) | native |
| Real siftsmall (10k x 128, sha256 recorded) recall@10 = 1.000 at ef >= 32, 0.987 at ef 16; build 500.9 s, unreachable 0 | `bench/sift.md`, `bench/sift_tests.blood` (a real dataset, gt verified against brute force) | native, `blas.Ref` |
| Differential at recall@10 ~0.99 (2000 x 32, nq 100): trabecule 0.991 @ 2,244 QPS, hnswlib 0.994 @ 48,034 QPS, usearch 0.994 @ 46,860 QPS; build 9,749 ms vs 63.9 / 61.7 ms | `bench/differential.md` (versions + commands + full ef sweeps) | native, macOS arm64 |
| IVFPQ (residual PQ on inverted lists) recall track: 9/9 pq tests incl. nprobe monotonicity, rerank recovery and determinism | `pq_tests.blood` | native, `PoolTasks` |
| Insert-path allocations dropped 60.7x (54.3k -> 895) and heap 9.1x (8.3 MiB -> 915 KiB) with a byte-identical graph (`content_hash` unchanged) | `bench/perf.md`, `blood profile trabecule.main --alloc` | native |
| Browser demo: 59,553-byte wasm32-wasip1 binary embedded in one HTML page; Node glue and headless Chrome both run the HNSW search and render the hits | `web/README.md`, `web/verify.mjs` output, Playwright chrome-headless-shell DOM dump | wasm32-wasip1 |
| fvecs / ivecs loaders validate headers and refuse truncated or ragged records | `datasets_tests.blood` (3 tests) | native |
| Comptime SIMD kernel (default) vs the `.Blas` kernel on the differential corpus: build 34,530 -> 10,465 ms (3.3x), QPS 2.3x-6.5x at equal recall (0.991 @ 2,597 QPS at ef 40) | `bench/qps.md` (paired, same tree and load) | native, macOS arm64 |
| Sharded parallel build: 800 x 16 on 10 cores, 4 shards 2,084 ms vs 1 shard 8,773 ms (4.2x) | `bench/shard.md` | native, `PoolTasks` |
| SIFT1M prefix (first 20,000 base vectors, 200 queries vs exact prefix brute force): recall@10 0.965 / 0.9925 / 0.9985 / 1.000 at ef 16/32/64/128; build 869.9 s | `bench/sift1m.md` (SIFT1M from ftp.irisa.fr, sha256 recorded) | native, macOS arm64 |
| SIFT1M 100k prefix with the `.Simd` kernel: recall@10 0.917 / 0.973 / 0.996 / 0.998 at ef 16/32/64/128; build 656.5 s (6.57 ms/insert, ~1.8 h per 1M extrapolated) | `bench/sift1m.md` Round 2 | native, macOS arm64 |
| OPQ-pca: Jacobi eigendecomposition, rotation orthogonality <= 1.2e-7; ADC recall@10 0.840 vs Pq 0.860 on i.i.d. uniform 400 x 32 (no gain claimed on isotropic data) | `bench/opq.md`, `pq_tests.blood` (13 tests) | native |
| Cross-host goldens (distances bits, TRAB snapshot fixture, SQ8/PQ codes, BLAKE3) identical on macOS arm64 and Linux x86_64 (Ubuntu 24.04, Docker, Blood 0.0.25) | `goldens_tests.blood`, `bench/ci.md` | macOS arm64 + Linux x86_64 |
| CI green on `main` for ubuntu-24.04 and macos-15 | `bench/ci.md` (run 51877375234 success) | GitHub Actions |
| Search-loop round 2: +1.20x to +1.28x sequential QPS at equal recall (0.991 @ 6,581 QPS at ef 40 on 2k x 32); batch query 29,249 QPS at ef 40 with 10 workers, byte-identical results | `bench/qps.md` Round 2, `batch_tests.blood` | native, macOS arm64 |
| Alternating OPQ (orthogonal Procrustes refinement, 8 iterations): ADC recall@10 0.520 vs Pq 0.4225 and Opq-pca 0.4275 on a non-isotropic 400 x 32 corpus; 0.875 vs 0.860 on i.i.d. uniform | `bench/opq.md`, `pq_tests.blood` | native, `PoolTasks` |
| 4-node link-rule model proved exhaustively (cap 2: 41 states; cap 3: 64 states) and 3 mutants caught (dropped guard, half guard, self-loop) | `verify_model_tests.blood` | native, `pkg/verify` |
| SLO gates recorded in slo.toml and checked by tests | `slo.toml`, `slo_tests.blood`, `SLO.md` | native |
| Tombstoned ids never reappear and the graph stays navigable | `hnsw_tests.blood` | native |
| The README five-line DX compiles and runs | `hnsw_tests.blood` `dx:` test | native |
| glotte collation tie-breaks: `TextIndex.search` orders equal-score text hits by CLDR collation (sv-SE puts `Äpple` after `zebra`, en-US sorts it with `apple`); `sort_localized` orders strings per locale | `tests/glotte_tests.blood`, `src/collab.blood` | native, `glotte` v0.4.0 (GitHub) |
| thrombin adapter: `HnswError` derives `thrombin.Error` + `std.Json`, erased with `thrombin.Report.from<HnswError>` and rendered Compact and Json | `tests/thrombin_tests.blood` | native, `thrombin` (GitHub `e6aa580`) |
| fibrine CRDT text bridge: concurrent Fugue and RGA replica merges converge, their text is hashed (`TEXT_DIM=32`, unit norm) and indexed/queried through cosine `Hnsw`; top hit correct in both replica tests | `tests/fibrine_tests.blood`, `src/collab.blood` | native, `fibrine.text` (GitHub `9eb3018`) |
| coag dogfood gate: three 512-exec campaigns (HNSW index/order/Remove/snapshot, Scalar8 bounds, hostile-byte decoders) on 4 workers, 0 failures, ledger ratchet `Pass`; 20k-exec swarm campaigns on hnsw seeds 1001/2002/5005 (plus seeds 6006 and 9109 on Blood 0.0.26 / coag v0.1.1: 20,000 execs each, 0 failures), scalar8 seed 3003 and decode seed 4004 (plus scalar8 seed 8008 on 0.0.26: 20,000 execs, 0 failures) (plus decode seed 7007 on 0.0.26: 20,000 execs, 0 failures), 0 failures after fixes | `tests/coag_tests.blood`, `bench/coag_long_tests.blood`, `ledger/trabecule-*.jsonl`, `ledger/long-*.jsonl` | native, `coag` v0.1.0 (GitHub) |
| Competitor review (BloodDB, sic, gyrase): BloodDB exact SIMD cosine scan reports 1.38 ms p50 kernel (10k×768) and 13.89 ms p50 end-to-end; sic/gyrase are not comparable ANN indices. Stole BloodDB's inverse-norm caching into HNSW cosine search (one SIMD dot pass instead of three); targeted suites pass; no timing claim due to host load 49–120 | `bench/competitors.md`, `src/hnsw.blood` (`inv_norms`, `cos_cached`), `bench/compete_tests.blood` | native, macOS arm64 |

## Open (not measured, not claimed)

- recall@10 on SIFT1M itself (siftsmall 10k, a SIFT1M 20k prefix and a 100k prefix are
  measured; 1M at 6.57 ms/insert is ~1.8 h single-threaded here and was not run). On the 100k
  prefix the 0.99 gate is not reached at ef <= 128 (0.998 at ef 128).
- QPS parity with hnswlib / USearch at equal recall, single thread: gap ~7x at 0.99 after the
  SIMD kernel and search-loop round 2 (6,581 vs 48,034 QPS); a native distance provider or
  deeper kernel work is the next lever. `Hnsw.search_batch` closes the gap with 10 workers
  (29,249 QPS) but that is multi-threaded and not an equal comparison.
- IVF-PQ rerank at scale.
- Parallel build inside one index (sharded build is measured: 4.2x on 4 shards).
- `pkg/verify` proof on a full-size HNSW graph (the model covers the 3-node link rule; the
  full graph is gated by runtime `validate()` plus recall measurements).

## Measured environment

- Machine: Mac mini, macOS arm64, Blood 0.0.25 (`#d1b78d0b, store vintage #ce5d0f30`).
- Corpus: seeded SplitMix64 uniform vectors, 800 x 16, 20 queries, k=10.
- Distance provider: `blas.Ref` (pure Blood, scalar).

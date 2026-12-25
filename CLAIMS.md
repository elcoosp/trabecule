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
| Tombstoned ids never reappear and the graph stays navigable | `hnsw_tests.blood` | native |
| The README five-line DX compiles and runs | `hnsw_tests.blood` `dx:` test | native |

## Open (not measured, not claimed)

- recall@10 >= 0.99 on SIFT1M / GloVe (dataset not present; needs a loader and the W7 ledger).
- QPS parity with hnswlib / USearch at equal recall (no differential benchmark yet).
- WASM on-device search and wasm size budget (not built).
- Filtered ANN with predicate pushdown / ACORN traversal, hybrid sparse+dense, ColBERT MaxSim.
- PQ / OPQ and IVF-PQ rerank pipeline.
- Parallel HNSW build scaling.
- Cross-host (Linux x86_64, wasm) golden byte-identity.
- `pkg/verify` proof on a full-size HNSW graph (the model covers the 3-node link rule; the
  full graph is gated by runtime `validate()` plus recall measurements).

## Measured environment

- Machine: Mac mini, macOS arm64, Blood 0.0.23 (`#d1b78d0b, store vintage #ce5d0f30`).
- Corpus: seeded SplitMix64 uniform vectors, 800 x 16, 20 queries, k=10.
- Distance provider: `blas.Ref` (pure Blood, scalar).

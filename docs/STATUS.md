---
project: trabecule
version: 0.7.5
updated: 2026-12-28
toolchain: 0.0.25
overall: partial
milestones:
  - id: W0
    status: done
    gate: "check + lint + test green; DX test compiles"
    evidence: "all files present; dx test passes"
    agent_days: 2
  - id: W1
    status: done
    gate: "recall@10 >= 0.95 (small); invariants valid; verify.Proved"
    evidence: "hnsw_tests 7 pass; verify_model_tests 3 pass"
    agent_days: 5
  - id: W2
    status: done
    gate: "blas.Blas distances; SIMD parity; @budget0 warm search"
    evidence: "metric_tests 5 pass; budget test passes"
    agent_days: 3
  - id: W3
    status: done
    gate: "IVF full-probe exact; seed deterministic"
    evidence: "ivf_tests 3 pass"
    agent_days: 3
  - id: W4
    status: done
    gate: "SQ8 1 B/dim; PQ 8 B/vector; IVFPQ residual codes; rerank recall@10 >= 0.9"
    evidence: "quant_tests 2 pass; pq_tests 9 pass (ADC 0.86, rerank 1.00, IVFPQ recall + nprobe monotonicity); OPQ open (no optimizer in pkg/kmeans)"
    agent_days: 4
  - id: W5
    status: done
    gate: "filtered recall >= 0.8; RRF and MaxSim hand-checked"
    evidence: "filter_tests 6 pass; filtered recall@5 1.0"
    agent_days: 2
  - id: W6
    status: done
    gate: "snapshot byte-identity; gguf/arrow/mmap loaders; wasm browser demo runs"
    evidence: "store_tests 4 pass; loaders_tests 6 pass; web demo 59553 B embedded wasm, Node + headless Chrome verified"
    agent_days: 4
  - id: W7
    status: partial
    gate: "siftsmall recall@10 >= 0.99; differential published; alloc-free insert; full SIFT1M + QPS parity open"
    evidence: "siftsmall 10k x 128: 1.000 @ ef 32; SIFT1M 20k prefix: 0.9925 @ ef 32; differential published; insert allocs 60.7x fewer; CI green on main (macOS + Ubuntu)"
    agent_days: 3
  - id: W10
    status: done
    gate: "hostile-input fuzz, numeric policy, HNSW invariants, secondary indexes, alloc gates; toolchain 0.0.25"
    evidence: "tests/harden_format_tests.blood, harden_numeric_tests, hardening_hnsw_tests, harden_search_tests, harden_alloc_tests, coag_tests, fibrine_tests, thrombin_tests, glotte_tests; 152/152 tests on 0.0.25; docs/HARDENING.md"
    agent_days: 3
  - id: W9
    status: done
    gate: "search loop round 2; batch query; alternating OPQ; 4-node verify proof; slo.toml"
    evidence: "bench/qps.md Round 2 (+20-28% seq, 29,249 QPS batch ef40 on 10 workers); bench/opq.md (0.52 vs 0.42); verify 4-node 64 states Proved + 3 mutants caught; slo_tests + SLO.md"
    agent_days: 4
  - id: W8
    status: done
    gate: "SIMD kernel default; sharded parallel build; OPQ-pca; cross-host goldens; CI observed"
    evidence: "bench/qps.md (build 3.3x, QPS 2.3-6.5x at equal recall); bench/shard.md (4.2x build on 4 shards); bench/opq.md; goldens 4/4 on macOS + Linux Docker; bench/ci.md (run 51877375234 success)"
    agent_days: 4
---

# STATUS — ratchet

Each milestone can only move forward: a gate that is met is never silently reverted, and a
milestone is `done` only with a recorded evidence command. Run the gates yourself with:

```sh
blood check && blood lint . && blood test
blood test ledger_tests.blood -k ledger --show-output     # measured ledger
blood run main                                             # bench/run.blood, writes bench/ledger.jsonl
```

## Gate evidence (this tree)

| Gate | Command | Result |
| --- | --- | --- |
| type + ownership | `blood check` | ok |
| lint | `blood lint .` | `ok: 0 lint findings` (`blood-lint.json` allows `unwired_export` for library API) |
| unit/integration | `blood test` (0.0.25) | `passed=152 failed=0 refused=0` |
| measured ledger | `blood test ledger_tests.blood -k ledger --show-output` | recall@10 1.0 at ef=16/32/64 on 800x16; 1.4k-3.1k QPS native |
| warm zero-alloc | `blood test hnsw.blood -k budget` | pass (`@budget(max_heap_allocs: 0)`) |
| model proof | `blood test verify_model_tests.blood` | 3 pass (Proved, Caught, Proved) |
| snapshot byte-identity | `blood test store.blood` | 4 pass |
| PQ recall | `blood test pq.blood` | 4 pass (ADC 0.86, rerank 1.00 on 400x32) |
| filtered recall | `blood test filter.blood` | 6 pass (filtered recall@5 1.0) |
| loaders + mmap | `blood test loaders.blood` | 6 pass |
| ledger/obs | `blood test obs.blood` | 6 pass |
| wasm | `blood build wasm/... --target wasm32-wasip1` | probe 30091 B; browser demo `web/search.wasm` 59553 B, headless Chrome renders hits |
| sift | `TRABECULE_SIFT_DIR=/tmp/siftsmall-dl/siftsmall blood test bench/sift_tests.blood --show-output` | recall@10 1.000 at ef 32, 0.987 at ef 16 (siftsmall 10k x 128) |
| differential | see bench/differential.md | 0.99 target: trabecule 0.991 @ 2,244 QPS; hnswlib 0.994 @ 48,034; usearch 0.994 @ 46,860 |
| insert allocs | `blood profile trabecule.main --alloc` (bench/perf.md) | 54.3k → 895 allocs, 8.3 MiB → 915 KiB |
| SIMD kernel | `bench/qps.md` (2000 x 32, paired .Blas vs .Simd) | build 3.3x faster; QPS 2.3x-6.5x at equal recall |
| sharding | `bench/shard.md` (800 x 16, 10 cores) | build 4.2x faster with 4 shards |
| SIFT1M prefix | `bench/sift1m.md` (20k x 128, 200 queries) | recall@10 0.9925 at ef 32, 0.9985 at ef 64, 1.000 at ef 128 |
| SIFT1M 100k prefix | `bench/sift1m.md` Round 2 (.Simd, 200 queries) | recall@10 0.973 at ef 32, 0.996 at ef 64, 0.998 at ef 128; build 656.5 s (6.57 ms/insert) |
| cross-host goldens | `goldens_tests.blood` (macOS arm64 + Linux x86_64 Docker) | 4/4 on both, identical digests |
| CI | `gh run list -R elcoosp/trabecule` (bench/ci.md) | run 51877375234 success on ubuntu-24.04 and macos-15 |
| QPS round 2 | `bench/qps.md` Round 2 | +1.20x-1.28x sequential, batch 29,249 QPS at ef 40 (10 workers) |
| verify 4-node | `blood test verify_model_tests.blood` | Proved on 41 / 64 states, 3 mutants Caught |
| SLO | `blood test slo_tests.blood` | gates in slo.toml parse and evaluate |
| competitor brief | `bench/competitors.md` | BloodDB exact scan 1.38 ms p50 10k×768; sic/gyrase not comparable; inverse-norm caching added to HNSW cosine |

## Handoff log

- **2026-12-25 — v0.1.0.** Package created from scratch on toolchain 0.0.25 with real `blas`,
  `kmeans` and `verify` dependency seams (`blood pkg lock` verified). HNSW ported to flat SoA +
  slot arena; neighbour heuristic, mutual links and pruning match hnswlib semantics. SQ8 and
  snapshot shipped.
- **2026-12-28 — v0.7.4 (glotte v0.4.0).** Repinned `glotte` to `v0.4.0` (lock `f583b6e495ca`):
  15 locales, HTML-safe MF2 + message parts, catalogue JSON/audit, currency/units, RTL/RFC 4647.
  Collation tie-break tests green; check ok, lint 0.

- **2026-12-28 — v0.7.3 (glotte v0.3.0).** Repinned `glotte` to `v0.3.0` (compact/unit styles,
  zone names, collation perf pass); collation tie-break tests still green. 151/151 tests, lint 0,
  check ok.

- **2026-12-27 — v0.7.2 (glotte collation).** `glotte` pinned `v0.2.1` (after reporting the
  v0.2.0 `bench.blood` cap blocker); `TextIndex` breaks equal-score ties by CLDR collation and
  `sort_localized` sorts strings for a locale; `tests/glotte_tests.blood` covers sv-SE vs en-US.
  151/151 tests, lint 0, check ok.

- **2026-12-27 — v0.7.1 (fibrine bridge).** `fibrine.text` pinned from GitHub at `9eb3018`;
  `src/collab.blood` embeds CRDT text (`embed_text`, `index_texts`, `search_texts`) and
  `tests/fibrine_tests.blood` merges concurrent Fugue and RGA edits, indexes the converged text
  and queries it. `thrombin` pinned at `e6aa580`; `HnswError` derives `thrombin.Error` and
  `tests/thrombin_tests.blood` renders it Compact and Json. 149/149 tests, lint 0, check ok.

- **2026-12-27 — v0.7.0 (coag dogfood).** `coag` pinned from GitHub at v0.1.0; targets
  (`src/coag_targets.blood`) for HNSW index/order/recall/Remove/snapshot, Scalar8 bounds and
  hostile-byte decoding; 512-exec CI gate with ledger ratchet (`tests/coag_tests.blood`,
  `ledger/trabecule-*.jsonl`); env-driven long campaign runner (`bench/coag_long_tests.blood`).
  Found and fixed: snapshot kernel loss (reserved header byte 7, `BadKernel`) and layer-0
  reachability at m=2 (protected `parent0` edges + reparenting via `adopt_child`). A 4-subagent
  20k-exec swarm ran seeds 1001/2002/3003/4004: hnsw 1001, scalar8 3003 and decode 4004 were
  clean; hnsw 2002 found 1,298 failures (741 invariant + 557 target exact-recall property, the
  latter corrected) and is clean at 20k after the fix, along with hnsw 5005. Long ledgers
  committed under `ledger/long-*.jsonl`. 145/145 tests, lint 0, check ok.

- **2026-12-27 — v0.6.1 (residuals closed).** Accessors return `Option` instead of trapping
  (`Scalar8.code`, `Pq.code`/`codebook`, `Ivf.row`/`centroid`, `IvfPq.centroid`/`code`/
  `assigned`, `Opq.code`); `fits_u32_index` predicate + boundary test for the node/slot
  ceiling; `arrow_vectors` checks `batch.num_columns()` and hostile GGUF/Arrow fixtures pin
  each `LoaderError` variant. 141/141 tests, lint 0, check ok.

- **2026-12-27 — v0.6.0 (hardening swarm + Blood 0.0.25).** Five worktrees merged:
  decoder fuzzing (`tests/harden_format_tests.blood`), numeric NaN total-order policy, HNSW
  boundary + connectivity fix (`tests/hardening_hnsw_tests.blood`), secondary-index edge cases
  (`tests/harden_search_tests.blood`), allocation/ footprint gates
  (`tests/harden_alloc_tests.blood`, `bench/alloc_gate.md`). Toolchain pin moved to 0.0.25
  (`blood pkg update`, no rewrite needed). 140/140 tests, lint 0, check ok. Bug list:
  docs/HARDENING.md.

- **2026-12-26 — v0.5.0.** Search-loop round 2 (direct slot scan, hoisted state, combined
  heap, `SearchScratch`) + `Hnsw.search_batch` parallel query; alternating OPQ with Procrustes
  refinement; 4-node `pkg/verify` proof (cap 2: 41 states, cap 3: 64 states) with three caught
  mutants; `slo.toml` + SLO gate tests. 86/86 tests, lint 0, check ok. The fifth subagent
  (SIFT 100k) was stopped and the measurement run by hand.

- **2026-12-26 — v0.4.0 (swarm 3).** Five more worktrees merged: comptime SIMD kernel
  (`Config.kernel`, default `.Simd`, 3.3x build / 2.3-6.5x QPS at equal recall, `.Blas` kept),
  `shard.blood` (parallel sharded build/search, 4.2x on 4 shards), `Opq` (OPQ-pca via Jacobi
  eigendecomposition), SIFT1M 20k-prefix ledger (`bench/sift1m.md`), cross-host goldens
  (`goldens_tests.blood`, Linux x86_64 under Docker identical) and CI evidence
  (`bench/ci.md`, main run green). 74/74 tests, lint 0, check ok. Open: full SIFT1M, QPS
  parity with C++ SIMD, full alternating OPQ, in-index parallel build.

- **2026-12-26 — v0.3.0 (swarm 2).** Five more worktrees merged: `datasets.blood` (fvecs/ivecs) +
  real siftsmall ledger, `bench/differential.md` vs hnswlib/USearch, IVFPQ on `pq.blood`,
  alloc-free insert path in `hnsw.blood` (`bench/perf.md`), browser wasm demo in `web/`.
  57/57 tests, lint 0, check ok. CI runs remain queued on GitHub Actions (not observed).
  Open: SIFT1M, QPS parity with C++ SIMD libraries, OPQ, parallel build.

- **2026-12-25 — v0.2.0 (swarm).** Four parallel worktrees merged: `pq.blood` (PQ on
  `pkg/kmeans`), `filter.blood` (allow-list traversal, RRF, ColBERT MaxSim), `loaders.blood`
  (`pkg/gguf`, `pkg/arrow`, mmap) + wasm probe, `obs.blood` + `bench/run.blood` + CI workflow.
  Full suite 47/47, lint 0 findings, check ok. Dependencies added: `gguf`, `arrow`.
  Known gaps: SIFT1M ledger, differential vs hnswlib/USearch, OPQ, IVF-PQ, parallel build.
  Insert throughput is still the next bottleneck (≈13 ms/insert at 800x16, native,
  `blas.Ref` scalar path): profile the allocation sites in `select_heuristic` and the
  mutual-link loop first.

- **2026-12-28 — v0.7.5.** Competitor brief (BloodDB, sic, gyrase) in `bench/competitors.md`;
  BloodDB's inverse-norm caching adopted for HNSW SIMD cosine (one dot pass instead of three).
  Non-blocking `halyard plan` CI job added. 152/152 tests, lint 0.

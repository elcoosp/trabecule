---
project: trabecule
roadmap_version: 1.0.0
toolchain: 0.0.25
status: in-progress
updated: 2026-12-25
agent_days_total: 28
milestones:
  - id: W0
    title: skeleton, ratchet, goldens, ledger schema, blood-resource.json
    status: done
    gate: "blood check + blood lint + blood test green; README 5-line DX compiles as a test"
    evidence: "package.blood, ARCHITECTURE.md, ROADMAP.md, STATUS.md, CLAIMS.md, bench/ledger.jsonl, blood-resource.json; dx test passes"
    agent_days: 2
  - id: W1
    title: trabecule.hnsw (SoA graph, params, searchBaseLayer, heuristic, visited pool)
    status: done
    gate: "recall@10 >= 0.95 on 200x16; graph invariants valid; verify.Proved on the small link model"
    evidence: "hnsw_tests.blood 7/7 pass (recall 1.0 at ef=64 on 800x16 ledger; validate().ok(); verify Proved)"
    agent_days: 5
  - id: W2
    title: trabecule.metric (f32 on blas.Blas, SIMD f32x8, comptime dispatch)
    status: done
    gate: "distance on real blas.Ref; SIMD/scalar parity within 1e-3; @budget0 search"
    evidence: "metric_tests.blood 5/5 pass; hnsw budget test passes"
    agent_days: 3
  - id: W3
    title: trabecule.ivf (pkg/kmeans nlist/nprobe, deterministic clustering)
    status: done
    gate: "nprobe == nlist equals brute force; deterministic rebuild for fixed seed"
    evidence: "ivf_tests.blood 3/3 pass"
    agent_days: 3
  - id: W4
    title: trabecule.quant (SQ8 + PQ + IVFPQ on pkg/kmeans + rerank)
    status: done
    gate: "SQ8 1 byte/dim; PQ 8 B/vector at dim 32; rerank recall@10 >= 0.9; IVFPQ recall matches brute force"
    evidence: "quant_tests 2 pass; pq_tests 9 pass (ADC 0.86, rerank 1.00, IVFPQ residual codes + nprobe monotonicity); OPQ documented as absent from pkg/kmeans"
    agent_days: 4
  - id: W5
    title: trabecule.filter (allow-list pushdown traversal, RRF hybrid fusion, ColBERT MaxSim)
    status: done
    gate: "filtered recall@5 vs scan >= 0.8; RRF + MaxSim hand-worked"
    evidence: "filter_tests 6 pass; filtered recall@5 = 1.0 (120-node dim-8, 25% allow, ef 64)"
    agent_days: 2
  - id: W6
    title: trabecule.store + loaders + wasm (content-addressed snapshot, gguf/arrow, mmap, on-device wasm)
    status: done
    gate: "snapshot byte-identity; loaders wired to pkg/gguf + pkg/arrow; wasm search runs"
    evidence: "store_tests 4 pass; loaders_tests 6 pass; wasm32-wasip1 binary 30091 bytes, Node WASI exit 0 (wasm/README.md)"
    agent_days: 4
  - id: W7
    title: parallel build + SIFT1M ledger + differential vs hnswlib/USearch
    status: partial
    gate: "obs ledger + bench entry + CI matrix done; SIFT1M and differential open"
    evidence: "obs_tests 6 pass; bench/run.blood produces ledger lines; .github/workflows/ci.yml added (first run not yet observed); SIFT1M not measured"
    agent_days: 3
  - id: W8
    title: SIMD kernel, sharding, OPQ-pca, SIFT1M prefix, cross-host goldens, CI observed
    status: done
    gate: "SIMD default kernel faster at equal recall; sharded build; goldens identical on Linux; CI green"
    evidence: "bench/qps.md (3.3x build, 2.3-6.5x QPS); bench/shard.md (4.2x); bench/opq.md; goldens 4/4 macOS + Linux; bench/ci.md run 51877375234 success"
    agent_days: 4
  - id: W9
    title: search-loop round 2, parallel batch query, alternating OPQ, 4-node verify proof, SLO gates
    status: done
    gate: "QPS +20% at equal recall; OPQ refinement beats PQ on non-isotropic data; 4-node proof; slo.toml"
    evidence: "bench/qps.md Round 2; bench/opq.md; verify_model_tests 9 tests; slo_tests + SLO.md"
    agent_days: 4
---

# trabecule — Roadmap v1.0.0

The DAG is `W0 -> {W1, W2}`, `{W1, W2} -> W3 -> W4`, `W1 -> W5`, all `-> W6 -> W7`.
Territory is tri-state: **done** (gate measured and recorded), **partial** (slice shipped, gate
not met yet), **todo** (not started). Nothing is marked done without evidence in [STATUS.md](STATUS.md).

## Gates (measured at the ledger)

| Gate | Target | State |
| --- | --- | --- |
| G0 | `blood check` + `blood lint` + `blood test` green; DX test compiles | met |
| G1 | recall@10 >= 0.95 (small space); graph invariants valid; `verify.Proved` | met (recall 1.0 at ef=64, 800x16) |
| G2 | distance on `blas.Blas`; SIMD parity; `@budget(max_heap_allocs: 0)` search | met (warm `search_into`) |
| G3 | IVF full-probe exact; seed-deterministic | met |
| G4 | memory/vector /4 at recall >= 0.98; PQ; IVFPQ | met (SQ8 4x; PQ 8 B/vector; IVFPQ 9/9 pq tests; OPQ open) |
| G5 | filtered recall, ColBERT MaxSim | met (filtered recall@5 1.0, MaxSim hand-checked) |
| G6 | snapshot byte-identity; wasm search <= size budget | met (30 KB probe; 59.5 KB browser demo; headless Chrome renders hits) |
| G7 | recall@10 >= 0.99 SIFT; differential vs hnswlib/USearch; QPS>=target | partial: siftsmall 1.000 at ef 32; SIFT1M prefix 0.9925 at ef 32; differential published (0.991 @ 2.6k vs 48k QPS); full SIFT1M + QPS parity open |
| G8 | SIMD kernel default, sharded build, OPQ-pca, cross-host goldens, CI green | met |
| G9 | search-loop round 2, batch query, alternating OPQ, 4-node proof, SLO gates | met |
| G10 | hardening: fuzz decoders, numeric policy, HNSW invariants, alloc gates, Blood 0.0.25 | met (149/149 tests) |

## W0 — Skeleton and ratchet (2 agent-days) — done

Package manifest, dependency seams (`blas`, `kmeans`, `verify`), docs (`ARCHITECTURE.md`,
`ROADMAP.md`, `STATUS.md`, `CLAIMS.md`), ledger schema (`bench/ledger.jsonl`), distribution
manifest (`blood-resource.json`), README 5-line DX compiled as a test (`hnsw_tests.blood` `dx:`).

## W1 — trabecule.hnsw (5 agent-days) — done

Flat SoA vectors, geometric level draw (SplitMix64), slot-pool adjacency with recycling,
greedy descent, `search_layer` with min/max heaps, hnswlib heuristic neighbour selection with
backfill, mutual links + prune to `2M`/`M`, tombstones, `validate()`, `brute_force()`,
`recall_at()`. Gates: `hnsw_tests.blood` (7 tests) + `verify_model_tests.blood` (3 tests,
`Proof.Proved` + caught mutant).

## W2 — trabecule.metric (3 agent-days) — done

`distance` on `blas.Blas` (`sdot` / `snrm2`), 256-float stack chunk for L2, `f32x8` SIMD
kernels with tail, `Metric` codes. `@budget(0)` measured on a warm `search_into`.

## W3 — trabecule.ivf (3 agent-days) — done

`kmeans.fit_f32` (plus-plus, Lloyd, seed), flat inverted lists, `nprobe` search. Determinism
test rebuilds the same lists and results.

## W4 — trabecule.quant (4 agent-days) — done

SQ8 per-dimension affine codec, SIMD `approx_l2`, `rerank_l2` exact rerank. `pq.blood` adds
product quantization on `pkg/kmeans` (`Pq.fit`/`fit_seeded` per subspace, distance table,
ADC `approx_l2`, `search`/`search_rerank`). Measured: 400x32, 8 subspaces, 256 centroids —
ADC recall@10 0.86, rerank on top-50 1.00, 8 B/vector. OPQ is not implemented because
`pkg/kmeans` has no orthogonal-transform optimizer (documented in `pq.blood`); IVF-PQ is open.

## W5 — trabecule.filter (2 agent-days) — done

`Allow` bitset predicate + tag filter, `Hnsw.search_filtered` (predicate traversal that expands
disallowed nodes for connectivity, only allowed live nodes enter the results) with
`search_filtered_scan` as the exact oracle; `rrf_fuse` hybrid sparse+dense fusion; `maxsim`
and `rerank_maxsim` for ColBERT late interaction. Measured filtered recall@5 = 1.0.

## W6 — trabecule.store + loaders + wasm (4 agent-days) — done

Snapshot `TRAB v1` with BLAKE3 trailer, deterministic rebuild, byte-identity round-trip.
`loaders.blood`: `gguf_matrix` (f32 tensors via `pkg/gguf`), `arrow_vectors` (fixed-size / list /
large-list Float32 via `pkg/arrow`), `map_bytes` + `load_mapped` through `std.ReadMap` mmap.
wasm: `wasm32-wasip1` binary (30091 bytes) runs the HNSW search probe under Node WASI
(exit 0); `wasm32-unknown-unknown` also builds (`wasm/README.md`).

## W7 — scale and differential (3 agent-days) — partial

Done: `obs.blood` (BuildRow/SearchRow JSON lines, percentile, recall_mean, SLO), `bench/run.blood`
(seeded corpus, ef sweep, writes `bench/ledger.jsonl`), thin `.github/workflows/ci.yml`
(macOS 15 + Ubuntu 24.04, installs Blood 0.0.25, runs check/lint/test).
Open: parallel HNSW build, SIFT1M ledger (recall@10 >= 0.99), differential vs hnswlib/USearch,
`--engine vm|native`, `--release --guard`, `--asan/--tsan`. The CI workflow has not had its
first observed run yet.

## Swarm protocol

Each unit of work is one vertical slice: recon (exact files) -> contiguous edits -> numeric
gate -> ratchet in `STATUS.md` (front matter: `id`, `status`, `gate`, `evidence`, `agent_days`)
-> handoff log entry. No deferred implementation, no deleted CI, no simulation standing in for
a seam: every distance comes from `blas.Blas`, every centroid from `pkg/kmeans`, every proof
from `pkg/verify`.

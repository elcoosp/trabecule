---
project: trabecule
roadmap_version: 1.0.0
toolchain: 0.0.23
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
    title: trabecule.quant (SQ8 + rerank; PQ/OPQ pending)
    status: partial
    gate: "1 byte/dim; rerank recovers exact top-10 (>= 0.9 on 200x16); PQ/OPQ not shipped"
    evidence: "quant_tests.blood 2/2 pass; SQ8 shipped, PQ/OPQ open"
    agent_days: 4
  - id: W5
    title: trabecule.filter (predicate pushdown, ACORN traversal, ColBERT MaxSim)
    status: todo
    gate: "filtered recall vs brute force; MaxSim parity"
    evidence: none
    agent_days: 2
  - id: W6
    title: trabecule.store + trabecule.wasm (content-addressed mmap snapshot, on-device wasm)
    status: partial
    gate: "snapshot round-trip byte-identity done; wasm build + size budget open"
    evidence: "store_tests.blood 4/4 pass; wasm not built"
    agent_days: 4
  - id: W7
    title: parallel build + SIFT1M ledger + differential vs hnswlib/USearch
    status: todo
    gate: "recall@10 >= 0.99 SIFT1M; QPS ledger; mutation gate; CLAIMS.md validated"
    evidence: "small-corpus ledger only (800x16, recall@10 1.0, 1.4k-3.1k QPS native)"
    agent_days: 3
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
| G4 | memory/vector /4 at recall >= 0.98; PQ/OPQ | partial (SQ8 /4, rerank top-10 >= 0.9 on 200x16; PQ/OPQ open) |
| G5 | filtered recall, ColBERT MaxSim | open |
| G6 | snapshot byte-identity; wasm search <= size budget | partial (snapshot done; wasm open) |
| G7 | recall@10 >= 0.99 SIFT1M; QPS >= target; differential vs hnswlib/USearch | open |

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

## W4 — trabecule.quant (4 agent-days) — partial

SQ8 per-dimension affine codec, SIMD `approx_l2`, `rerank_l2` exact rerank. Next: PQ/OPQ
(product quantization via `pkg/kmeans`), IVF-PQ, Rerank pipeline.

## W5 — trabecule.filter (2 agent-days) — todo

Predicate pushdown into `search_layer`, ACORN-like traversal for filtered ANN, hybrid
sparse+dense fusion, multi-vector ColBERT late interaction (MaxSim).

## W6 — trabecule.store + trabecule.wasm (4 agent-days) — partial

Snapshot format `TRAB v1` with BLAKE3 trailer, deterministic rebuild, byte-identity round-trip.
Next: mmap loading (`std.mem`), `pkg/gguf` / `pkg/arrow` zero-copy vector intake, wasm build
and size budget, on-device search in the browser.

## W7 — scale and differential (3 agent-days) — todo

Parallel HNSW build over `std.tasks.Tasks`, SIFT1M ledger (recall@10 >= 0.99), QPS vs
hnswlib/USearch at equal recall, `observe` ledger module, CI matrix macOS arm64 + Linux x86_64
+ wasm, `--engine vm|native`, `--release --guard`, `--asan/--tsan`.

## Swarm protocol

Each unit of work is one vertical slice: recon (exact files) -> contiguous edits -> numeric
gate -> ratchet in `STATUS.md` (front matter: `id`, `status`, `gate`, `evidence`, `agent_days`)
-> handoff log entry. No deferred implementation, no deleted CI, no simulation standing in for
a seam: every distance comes from `blas.Blas`, every centroid from `pkg/kmeans`, every proof
from `pkg/verify`.

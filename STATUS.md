---
project: trabecule
version: 0.2.0
updated: 2026-12-25
toolchain: 0.0.23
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
    gate: "SQ8 1 B/dim; PQ 8 B/vector; rerank recall@10 >= 0.9"
    evidence: "quant_tests 2 pass; pq_tests 4 pass (ADC 0.86, rerank 1.00); OPQ open (no optimizer in pkg/kmeans)"
    agent_days: 4
  - id: W5
    status: done
    gate: "filtered recall >= 0.8; RRF and MaxSim hand-checked"
    evidence: "filter_tests 6 pass; filtered recall@5 1.0"
    agent_days: 2
  - id: W6
    status: done
    gate: "snapshot byte-identity; gguf/arrow/mmap loaders; wasm search runs"
    evidence: "store_tests 4 pass; loaders_tests 6 pass; wasm32-wasip1 30091 B, Node WASI exit 0"
    agent_days: 4
  - id: W7
    status: partial
    gate: "obs + bench + CI done; SIFT1M + differential open"
    evidence: "obs_tests 6 pass; bench/run.blood ledger lines; ci.yml queued on GitHub Actions (no runner picked up yet)"
    agent_days: 3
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
| unit/integration | `blood test` | `passed=47 failed=0 refused=0` |
| measured ledger | `blood test ledger_tests.blood -k ledger --show-output` | recall@10 1.0 at ef=16/32/64 on 800x16; 1.4k-3.1k QPS native |
| warm zero-alloc | `blood test hnsw.blood -k budget` | pass (`@budget(max_heap_allocs: 0)`) |
| model proof | `blood test verify_model_tests.blood` | 3 pass (Proved, Caught, Proved) |
| snapshot byte-identity | `blood test store.blood` | 4 pass |
| PQ recall | `blood test pq.blood` | 4 pass (ADC 0.86, rerank 1.00 on 400x32) |
| filtered recall | `blood test filter.blood` | 6 pass (filtered recall@5 1.0) |
| loaders + mmap | `blood test loaders.blood` | 6 pass |
| ledger/obs | `blood test obs.blood` | 6 pass |
| wasm | `blood build wasm/search.blood --target wasm32-wasip1` | 30091 B, Node WASI exit 0 (see wasm/README.md) |

## Handoff log

- **2026-12-25 — v0.1.0.** Package created from scratch on toolchain 0.0.23 with real `blas`,
  `kmeans` and `verify` dependency seams (`blood pkg lock` verified). HNSW ported to flat SoA +
  slot arena; neighbour heuristic, mutual links and pruning match hnswlib semantics. SQ8 and
  snapshot shipped.
- **2026-12-25 — v0.2.0 (swarm).** Four parallel worktrees merged: `pq.blood` (PQ on
  `pkg/kmeans`), `filter.blood` (allow-list traversal, RRF, ColBERT MaxSim), `loaders.blood`
  (`pkg/gguf`, `pkg/arrow`, mmap) + wasm probe, `obs.blood` + `bench/run.blood` + CI workflow.
  Full suite 47/47, lint 0 findings, check ok. Dependencies added: `gguf`, `arrow`.
  Known gaps: SIFT1M ledger, differential vs hnswlib/USearch, OPQ, IVF-PQ, parallel build.
  Insert throughput is still the next bottleneck (≈13 ms/insert at 800x16, native,
  `blas.Ref` scalar path): profile the allocation sites in `select_heuristic` and the
  mutual-link loop first.

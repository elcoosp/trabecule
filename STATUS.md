---
project: trabecule
version: 0.1.0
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
    status: partial
    gate: "SQ8 4x smaller + rerank; PQ/OPQ open"
    evidence: "quant_tests 2 pass"
    agent_days: 4
  - id: W5
    status: todo
    gate: "filtered ANN + ColBERT MaxSim"
    evidence: none
    agent_days: 2
  - id: W6
    status: partial
    gate: "snapshot byte-identity done; wasm open"
    evidence: "store_tests 4 pass"
    agent_days: 4
  - id: W7
    status: todo
    gate: "SIFT1M recall 0.99; QPS ledger; differential"
    evidence: "small ledger only"
    agent_days: 3
---

# STATUS — ratchet

Each milestone can only move forward: a gate that is met is never silently reverted, and a
milestone is `done` only with a recorded evidence command. Run the gates yourself with:

```sh
blood check && blood lint . && blood test . 
blood test ledger_tests.blood -k ledger --show-output     # measured ledger
```

## Gate evidence (this tree)

| Gate | Command | Result |
| --- | --- | --- |
| type + ownership | `blood check` | ok |
| lint | `blood lint .` | `ok: 0 lint findings` |
| unit/integration | `blood test .` | `passed=25 failed=0 refused=0` (23 executed + 2 cached) |
| measured ledger | `blood test ledger_tests.blood -k ledger --show-output` | recall@10 1.0 at ef=16/32/64 on 800x16; 1.4k-3.1k QPS native |
| warm zero-alloc | `blood test hnsw.blood -k budget` | pass (`@budget(max_heap_allocs: 0)`) |
| model proof | `blood test verify_model_tests.blood` | 3 pass (Proved, Caught, Proved) |
| snapshot byte-identity | `blood test store.blood` | 4 pass |

## Handoff log

- **2026-12-25 — W0/W1/W2/W3 done, W4/W6 partial.** Package created from scratch on toolchain
  0.0.23 with real `blas`, `kmeans` and `verify` dependency seams (`blood pkg lock` verified).
  HNSW ported to flat SoA + slot arena; neighbour heuristic, mutual links and pruning match
  hnswlib semantics. SQ8 and snapshot shipped. Known gaps: `filter`, `wasm`, PQ/OPQ, parallel
  build, SIFT1M ledger, differential vs hnswlib/USearch. Insert throughput is the next
  bottleneck (13 ms/insert at 800x16, native, `blas.Ref` scalar path): profile the allocation
  sites in `select_heuristic` and the mutual-link loop first.

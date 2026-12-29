# Competitor brief — trabecule vs BloodDB / sic / gyrase

> INTERNAL: not published in the docs site. Kept under `docs/internal/` so the docs generator skips it.

Scope: read the three competitor repos from temporary clones under `/tmp/comp` (never copied
into this repo), reproduce what could be reproduced locally, and adopt the parts that genuinely
improve trabecule. Host: macOS arm64 (Apple Silicon). Measurements on this shared host were
taken while the machine load average was 49–120 (other agents building), so absolute QPS figures
below are recorded only where they come from a paired, quiet run; noisy timings are not claimed.

| Project | What it is | Vector search model | Reported / measured | Adopted in trabecule |
| --- | --- | --- | --- | --- |
| **trabecule** | HNSW ANN library in Blood | Graph HNSW, SIMD cosine / L2 / IP, `M=16`, ef sweep | Prior clean run (`bench/qps.md`, 2k×32, nq 100, single thread): recall@10 0.991 @ 6,581 QPS at ef 40. Cosine path now caches per-row inverse norms and computes the query inverse norm once per descent/beam, so one SIMD dot pass replaces three (dot + x·x + y·y). | — |
| **BloodDB** (`0xkernveil/BloodDB`) | Branchable key/value store with an opt-in vector module | **Exact** SIMD cosine scan (no ANN index) over stored rows; ranked top-K | Author-reported (`research/vector-readiness.md`): 10,000 × 768 scan kernel p50 1.38 ms (sum of cosines, no file access or ranking); end-to-end CLI p50 13.89 ms, p95 14.25 ms, 31 warm processes. | **Stolen: inverse-norm caching.** The engine precomputes the query norm once and reuses stored row norms, exactly the optimization now applied to `src/hnsw.blood` (`inv_norms`, `cos_cached`). `src/metric.blood` golden distance kernels are untouched. |
| **sic** (`sickerine/sic`) | Meilisearch-like text + vector server in Blood | Exact vector search up to its exact-path bound, approximate (inverted lists) above; HTTP server | Not run locally: benchmarking needs a release server build plus its Python benchmark harness and a Meilisearch baseline; scope is server-grade text search, not an embeddable ANN index. | Reviewed for ideas; no directly portable ANN-index optimization. |
| **gyrase** (`zaydiscold/gyrase`) | Protein similarity (k-mer pruning + alignment, Metal GPU) | Not an ANN vector index (biological sequence search) | Author-reported (`docs/benchmarks.md`): Swiss-Prot 576,073 proteins, top-10 in 0.031 s on 14 threads (12 rounds, prepared library). | Not comparable to HNSW; no code adopted. |

## What changed in trabecule

- `src/hnsw.blood`: new `inv_norms` array maintained on insert; `Cos`+`.Simd` HNSW distances use
  `cos_cached` (one `dot_simd` pass + cached inverse norms) in greedy descent, layer beam search,
  pair selection and brute-force rerank. Zero-norm and NaN handling matches `cosine_simd`.
- Correctness: `blood check`; targeted suites pass (`hnsw`, `metric`, `goldens`, `harden_search`,
  `hardening_hnsw`, `harden_numeric`, `store`, `coag`, `filter`, `batch`).
- The competitor corpus benchmark is `bench/compete_tests.blood` (2,000 × 32 cosine, k=10, ef
  16/32/64, truth precomputed outside the timer). Run it on a quiet machine:
  `blood test bench/compete_tests.blood -k compete --timeout=600 --show-output`.

## Honest limits

- BloodDB is exact, so its 10k×768 kernel time is not an ANN-vs-ANN comparison; it is a useful
  lower bound on vector-scan cost and the source of the norm-caching idea.
- sic and gyrase do not expose a comparable in-process ANN index benchmark, so no head-to-head
  numbers are claimed.
- Local absolute QPS for trabecule during this brief were not trusted because of host load
  (39–67 after the reboot; 49–120 during the first pass); the measurement is recorded as
  blocked in `bench/qps.md` and the prior quiet-run numbers remain the recorded baseline.
- The harness now takes 5 samples per ef and reports the median plus min/max; publish only
  when the ef sweep is monotonic (recall up, QPS down).

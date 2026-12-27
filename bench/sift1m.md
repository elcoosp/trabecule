# SIFT1M prefix recall@10 ledger

Measured on real TEXMEX `sift` (ANN_SIFT1M): a **prefix** of the first 20,000 base vectors and
the first 200 queries, 128 dimensions, with recall@10 against the exact brute-force top-10 over
that same prefix. Run on macOS arm64 (native engine, `blas.Ref` distance path), 2026-12-26.
SIFT1M itself (all 1,000,000 base vectors) was **not** indexed; see the extrapolation below.

## Dataset provenance

| Item | Value |
| --- | --- |
| URL | `ftp://ftp.irisa.fr/local/texmex/corpus/sift.tar.gz` |
| Archive bytes | 168,280,445 |
| Archive sha256 | `92f1270c5e3a0cb46b89983e72b0511e4df065c31a9fa0276d8c9b1fca5bc81a` |
| `sift/sift_base.fvecs` | 516,000,000 bytes, sha256 `21f66e2975057b5728ba56de1c825bac4f4d89d596609ae985741c6242631816` |
| `sift/sift_query.fvecs` | 5,160,000 bytes, sha256 `f7fc9be140accdfd64116c2fa2365ecdb69b8f084970c6b0532db5ff79ac8fdc` |
| `sift/sift_groundtruth.ivecs` | 4,040,000 bytes, sha256 `2b71de0a8d5a83e6a84eec3e23fb8b611d8801dd9b3a6cd62f070ab65ea65f4f` |
| `sift/sift_learn.fvecs` | 51,600,000 bytes, sha256 `331bc82b6a0e89465776a3ba0c2113e0bd0cceaa014ec3ed639bc8b981af72ea` |

Shapes decoded from the file sizes/headers: base 1,000,000 x 128, queries 10,000 x 128, ground
truth 10,000 rows x 100 ids (100 nearest neighbours per query row, one row per query).
`vecdata/sift1m` does not exist on Hugging Face (401); the canonical IRISA FTP mirror serves the
archive.

Ground-truth convention check: exact brute-force L2 over the full 1,000,000 base vectors for
queries 0, 1 and 7 reproduces ground-truth rows 0, 1 and 7's first 10 ids in the same order
(e.g. query 0: `[932085, 934876, 561813, 708177, 706771, 695756, 435345, 701258, 455537, 872728]`).
Rows are ranked by distance, not sorted by id.

Files live in `/tmp/sift1m-dl/sift` and are not committed.

## Prefix definition

- Base: the first `N = 20,000` rows of `sift_base.fvecs` (ids are row indices `0..19999`).
- Queries: the first `Q = 200` rows of `sift_query.fvecs`.
- Truth: the exact top-10 over the same 20,000-row prefix, computed in-process by brute force
  (`l2_sq_simd`; SIFT distances are integer-valued so the order matches the index's `l2_sq` on
  `blas.Ref`). The 1M `sift_groundtruth.ivecs` rows are **not** valid for the prefix and are not
  used for recall.

## Commands

```sh
mkdir -p /tmp/sift1m-dl && cd /tmp/sift1m-dl
curl -sL -o sift.tar.gz "ftp://ftp.irisa.fr/local/texmex/corpus/sift.tar.gz"
shasum -a 256 sift.tar.gz   # 92f1270c5e3a0cb46b89983e72b0511e4df065c31a9fa0276d8c9b1fca5bc81a
tar -xzf sift.tar.gz

export PATH="$HOME/.blood/default:$PATH"
blood check bench/sift1m_tests.blood
TRABECULE_SIFT1M_DIR=/tmp/sift1m-dl/sift TRABECULE_SIFT1M_N=20000 TRABECULE_SIFT1M_Q=200 \
  blood test bench/sift1m_tests.blood -k sift1m --show-output --timeout 3600
```

The bench test is skipped when `TRABECULE_SIFT1M_DIR` is unset (default `blood test` passes).
`TRABECULE_SIFT1M_N`, `_Q`, `_M`, `_EF_CONSTRUCTION` override the prefix size, query count and
build knobs; all defaults (`N=20000`, `Q=200`, `M=16`, `efConstruction=200`, seed `42`) were
used for the recorded run.

## Parameters

- Metric: L2 (squared Euclidean via `metric.l2_sq` on `blas.Ref`)
- `M = 16`, `efConstruction = 200`, seed `42`
- n = 20,000 base vectors, dim = 128; 200 queries, k = 10
- `ef` in {16, 32, 64, 128}; one warm-up search per `ef` before timing
- QPS = 200 * 1e9 / total timed search ns (per-query `Timer`, includes result `Vec` allocation)
- Index invariant check: `unreachable = 0`

## Measured results

```
{"kind":"build","n":20000,"dim":128,"m":16,"ef_construction":200,"build_ms":869852,"unreachable":0}
{"kind":"search","n":20000,"dim":128,"k":10,"ef":16,"recall_at_k":0.9650000000000007,"qps":1006.9587343426916}
{"kind":"search","n":20000,"dim":128,"k":10,"ef":32,"recall_at_k":0.9925000000000002,"qps":732.0904333888612}
{"kind":"search","n":20000,"dim":128,"k":10,"ef":64,"recall_at_k":0.9985,"qps":346.4536808941878}
{"kind":"search","n":20000,"dim":128,"k":10,"ef":128,"recall_at_k":1.0,"qps":137.22482753887286}
{"kind":"verdict","gate":0.99,"met":false}
```

| ef | recall@10 (prefix exact) | QPS |
| --- | --- | --- |
| 16 | 0.965 | 1007.0 |
| 32 | 0.9925 | 732.1 |
| 64 | 0.9985 | 346.5 |
| 128 | 1.000 | 137.2 |

Build: 869,852 ms for 20,000 x 128 vectors (`M=16`, `efConstruction=200`), 0 unreachable nodes.
Measured build cost: **43.49 ms/insert** (869,852 ms / 20,000).

Timing caveat: the run shared the machine with other compiles (load average ~24-34 on 10 cores
during the window), so `build_ms` and QPS are noisy and likely pessimistic; recall is
deterministic for a given graph.

The harness's trailing `verdict` line reports `met: false` because it requires all four `ef`
points to clear 0.99 at once, and `ef=16` measured 0.965.

## Scaling extrapolation to SIFT1M

On this machine, single-threaded sequential insertion costs 43.49 ms/insert at N=20k, so a full
1,000,000-vector build extrapolates (build time = 1M * ms/insert) to:

- 43,492 s = **~12.1 h** at the measured 43.49 ms/insert;
- ~13.9 h at the siftsmall rate of 50.09 ms/insert ([bench/sift.md](sift.md)).

This is a linear extrapolation of build cost only; it does not account for HNSW build cost
growing with `log(N)` or for memory (1M x 128 f32 = 512 MB raw vectors plus the graph).

## Verdict

**Prefix measured, full SIFT1M not measured.** On the first 20,000 SIFT1M base vectors (200
queries, exact prefix top-10), recall@10 is 0.965 at `ef=16`, 0.9925 at `ef=32`, 0.9985 at
`ef=64` and 1.000 at `ef=128`, with 0 unreachable nodes. Recall against the full 1M SIFT1M
ground truth and a full 1M build remain unmeasured; no SIFT1M recall claim is made.

## Round 2 — default `.Simd` kernel, 100,000-vector prefix

Measured 2026-12-26 on the same machine (Mac mini, macOS arm64, Blood 0.0.23 (re-verified on 0.0.25)), default
`Config.kernel = .Simd` (four `f32x8` accumulators), `M=16`, `efConstruction=200`, seed 42,
first 100,000 base vectors of the same SIFT1M archive, 200 queries, recall@10 against the exact
in-process brute-force top-10 over the same 100k prefix.

```sh
TRABECULE_SIFT1M_DIR=/tmp/sift1m-dl/sift TRABECULE_SIFT1M_N=100000 TRABECULE_SIFT1M_Q=200 \
  ~/.blood/default/blood test bench/sift1m_tests.blood -k sift1m --show-output --timeout 7200
```

```text
{"kind":"build","n":100000,"dim":128,"m":16,"ef_construction":200,"build_ms":656543,"unreachable":0}
{"kind":"search","n":100000,"dim":128,"k":10,"ef":16,"recall_at_k":0.917,"qps":3236.26}
{"kind":"search","n":100000,"dim":128,"k":10,"ef":32,"recall_at_k":0.973,"qps":2740.75}
{"kind":"search","n":100000,"dim":128,"k":10,"ef":64,"recall_at_k":0.996,"qps":1539.51}
{"kind":"search","n":100000,"dim":128,"k":10,"ef":128,"recall_at_k":0.998,"qps":931.96}
{"kind":"verdict","gate":0.99,"met":false}
```

| ef | recall@10 | QPS |
| ---: | ---: | ---: |
| 16 | 0.917 | 3,236 |
| 32 | 0.973 | 2,741 |
| 64 | 0.996 | 1,540 |
| 128 | 0.998 | 932 |

Build: 656,543 ms for 100,000 x 128 vectors = **6.57 ms/insert** (6.6x faster than the 43.49
ms/insert of the 20k scalar run above), `unreachable = 0`. At that rate a full 1M build
extrapolates to 1M x 6.57 ms = 6,566 s = **~1.8 h** single-threaded (sharded builds measured
4.2x faster on 4 shards in [bench/shard.md](shard.md), so ~26 min on 4 shards — extrapolation
only, not measured).

`met: false` because the harness gate demands recall >= 0.99 at every `ef`, and `ef=16/32` are
below it on 100k vectors; at `ef=64` recall is 0.996 and at `ef=128` 0.998. The 0.99 gate on
this 100k prefix is not reached at the tested `ef` values — a larger `ef` or `efConstruction`
would be needed and is not claimed.

**Verdict (round 2):** 100k prefix measured, 1M still not measured.

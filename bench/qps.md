# QPS: comptime SIMD distance kernel in the HNSW hot path

Measured on 2026-12-26 on the same Mac mini (macOS 26.6.2 arm64) as
[bench/differential.md](differential.md), with the same corpus and build knobs
(`M = 16`, `ef_construction = 100`, L2 distance, `k = 10`).

`Config` now carries a comptime kernel choice:

```blood
pub enum Kernel { Blas, Simd }        // metric.blood
pub struct Config { ..., pub kernel: Kernel = .Simd }   // hnsw.blood
```

`.Simd` (the default) dispatches `dist_node`/`dist_pair` to the `metric.blood`
`std.simd.f32x8` kernels (`l2_sq_simd`, `dot_simd`, `cosine_simd`), each using four
independent `f32x8` accumulators (32 floats per step, 8-lane block, scalar tail) and
FMA where available; cosine accumulates `x·y`, `x·x` and `y·y` in one pass. `.Blas`
keeps calling `metric.distance` on the `blas.Blas` contract (`sdot`, `snrm2`), so the
BLAS seam stays intact and tested.

## Methodology

Both kernels were measured on the same worktree (only the kernel changed) against the
exact differential corpus: `n = 2000`, `dim = 32`, `nq = 100`, SplitMix64 seeds as in
`bench/export/main.blood`; recall@10 is the mean overlap with the index's `brute_force`
top-10 (same definition as `bench/differential.md`). Each `ef` point does one warm-up
search and then best-of-5 timed passes of the 100-query batch (a single timer per pass);
QPS = `100 * 1e9 / best_ns`. Build time is one `Timer` around the 2000 inserts.

The harness files (`bench/qps_scratch_tests.blood`, `bench/sift_scratch_tests.blood`)
were temporary scratch (not committed); both accept `QPS_N`, `QPS_DIM`, `QPS_NQ`,
`QPS_EFC`, `QPS_M`, `QPS_KERNEL=simd|blas` and print one JSON line per build/search
point, shaped like `obs.BuildRow`/`obs.SearchRow`. The exact invocations were:

```sh
~/.blood/default/blood check

# synthetic differential corpus, .Blas vs .Simd
QPS_KERNEL=blas QPS_N=2000 QPS_DIM=32 QPS_NQ=100 QPS_EFC=100 \
  ~/.blood/default/blood test bench/qps_scratch_tests.blood -k qps --show-output --timeout 900
QPS_KERNEL=simd QPS_N=2000 QPS_DIM=32 QPS_NQ=100 QPS_EFC=100 \
  ~/.blood/default/blood test bench/qps_scratch_tests.blood -k qps --show-output --timeout 900

# siftsmall subset (first 2000 rows of the 10k x 128 corpus) with the sift harness
TRABECULE_SIFT_DIR=/tmp/siftsmall-dl/siftsmall QPS_N=2000 QPS_EFC=100 QPS_KERNEL=simd \
  ~/.blood/default/blood test bench/sift_scratch_tests.blood -k siftq --show-output --timeout 900
TRABECULE_SIFT_DIR=/tmp/siftsmall-dl/siftsmall QPS_N=2000 QPS_EFC=100 QPS_KERNEL=blas \
  ~/.blood/default/blood test bench/sift_scratch_tests.blood -k siftq --show-output --timeout 900
```

### Measurement noise

The Mac mini was shared while measuring (`load average ~31`), so absolute QPS is
depressed relative to the earlier `bench/differential.md` run and swings between
passes. The `.Blas` and `.Simd` rows above were taken back-to-back on the same tree
and load, so the paired speed-up is the meaningful number; absolute QPS should be read
as order-of-magnitude.

## Differential corpus: .Blas vs .Simd (same tree)

Build (`n = 2000`, `dim = 32`, `M = 16`, `ef_construction = 100`, `unreachable = 0`):

| kernel | build_ms |
| --- | ---: |
| `.Blas` | 34,530 |
| `.Simd` (default) | 10,465 |

Build speed-up: **3.3x**.

| ef | recall@10 | QPS `.Blas` | QPS `.Simd` | speed-up |
| ---: | ---: | ---: | ---: | ---: |
| 16 | 0.901 | 1,128 | 5,199 | 4.6x |
| 20 | 0.941 | 1,064 | 6,903 | 6.5x |
| 24 | 0.957 | 1,157 | 2,864 | 2.5x |
| 32 | 0.983 | 1,281 | 2,891 | 2.3x |
| 40 | 0.991 | 444 | 2,597 | 5.9x |
| 48 | 0.996 | 518 | 2,699 | 5.2x |
| 64 | 0.998 | 410 | 1,991 | 4.9x |
| 96 | 1.000 | 323 | 1,194 | 3.7x |

Recall@10 is identical to the last printed digit at every `ef` for both kernels
(`0.901 / 0.941 / 0.957 / 0.983 / 0.991 / 0.996 / 0.998 / 1.000`), i.e. the SIMD change
does not alter graph quality or the operating points.

The pre-change reference run in `bench/differential.md` recorded `build_ms = 9,749`
and `2,244 QPS` at `ef = 40` (`recall 0.991`, `.Blas` only, quieter machine). On the
same corpus and loaded machine the `.Blas` path measures 34,530 ms / 444 QPS, which
confirms the absolute drop is machine load, not the kernel dispatch. Paired against
`.Blas` on the same tree, the median search speed-up is ~4.6x and the build is 3.3x
faster.

## Ratio to hnswlib / USearch

`bench/differential.md` (blas path, same corpus, less loaded machine) measured
hnswlib `48,034 QPS` and USearch `46,860 QPS` at recall@10 `0.994` (`ef = 64`).
Using the best measured `.Simd` point at recall `>= 0.99` from this run
(`ef = 40`, `2,597 QPS`), the raw gap on this loaded machine is **18.5x to hnswlib**
and **18.0x to USearch**. Applying the paired `.Blas` -> `.Simd` speed-up (~4.6x)
to the earlier `bench/differential.md` operating point (2,244 QPS) puts the same-tree
SIMD path at roughly **4-5x** the BLAS QPS and narrows the gap to hnswlib/USearch from
~21x to ~4-5x at equal recall. The hnswlib/USearch numbers were not re-run here.

## siftsmall subset (dim 128)

First 2000 rows of `/tmp/siftsmall-dl/siftsmall` (10k x 128) indexed, all 100 queries,
`M = 16`, `ef_construction = 100`. Recall printed as `0.159` is constant across kernels
and `ef` because ground truth is the full 10k list while only the first 2000 ids are
indexed; it is reported only to confirm both kernels return the same neighbours.

Build: `.Blas` `35,737 ms`, `.Simd` `16,664 ms` (**2.1x**).

| ef | QPS `.Blas` | QPS `.Simd` | speed-up |
| ---: | ---: | ---: | ---: |
| 16 | 836 | 2,382 | 2.8x |
| 32 | 1,200 | 1,846 | 1.5x |
| 64 | 443 | 1,980 | 4.5x |

(Noisy under shared load; the `.Blas` and `.Simd` runs were sequential on the same
machine.)

## Round 2 — search-loop optimizations and parallel batch query

Measured on 2026-12-26 on the same Mac mini, same differential corpus and build knobs as
round 1 (`n = 2000`, `dim = 32`, `nq = 100`, `M = 16`, `ef_construction = 100`, L2, `k = 10`,
SplitMix64 seeds from `bench/export/main.blood`). Baseline is `origin/main` (`aee30bf`,
v0.4.0); "after" is the same worktree with the search-loop changes below. Both were run
back-to-back, three alternated rounds each, best-of-7 timed passes per `ef`, so the paired
ratio is comparable even though the machine was shared (`load average 4-7`).

### What changed (no behaviour change)

- **Direct slot-list scan** in `search_layer` and `greedy`: the inner neighbour loop walks
  `head0`/`slot_to`/`slot_next` in place instead of copying ids into `sc_id` first.
- **Hoisted query state and cached slice views**: `metric`, `dim`, `kernel`, vector rows,
  slot arrays and the visited slice are loaded once per beam call; the `.Simd` kernel calls
  `distance_simd` directly without constructing the `Result` the `.Blas` path carries.
- **Combined heap entries**: candidate min-heap and result max-heap store one `Vec<HeapNode>`
  (`{ id, d }`) instead of two parallel vectors.
- **`SearchScratch` split**: the visited stamps, heaps and ordering scratch moved into a
  reusable `SearchScratch` owned by `Hnsw`, read-only `search_core` reads the graph and
  writes only that scratch. Sequential `search_into` still allocates 0 bytes warm
  (`@budget(max_heap_allocs: 0)` passes).
- **Parallel batch API** (`batch.blood`): `Hnsw.search_batch(h, queries, nq, k, ef)` splits
  `nq` queries into chunks over `std.tasks.Tasks`; each worker owns one `SearchScratch` and
  reuses it across its chunk. It returns `nq * k` slots in query order (pad sentinel
  `Hit { id: u64.MAX, score: 0.0 }` when fewer than `k` live nodes exist). Results are
  byte-identical to the sequential API (`batch_tests.blood`), for `.Simd` and `.Blas`.

### Exact commands

```sh
# baseline worktree at origin/main; same scratch harness in both trees
QPS_N=2000 QPS_DIM=32 QPS_NQ=100 QPS_EFC=100 QPS_PASSES=7 \
  ~/.blood/default/blood test bench/qps_scratch_tests.blood -k qps --show-output --timeout 900
# run 3x alternating baseline / after, take best QPS per ef
```

The harness (uncommitted scratch, as in round 1) precomputes the 100 queries, warms up each
`ef`, measures the whole 100-query batch with one `Timer`, and prints one JSON line per
`ef` for sequential `search_into` (`kind: search`) and `search_batch`
(`kind: batch`, with the pool width).

### Paired result (same tree, same load, recall@10 identical)

| ef | recall@10 | QPS before | QPS after | sequential speed-up |
| ---: | ---: | ---: | ---: | ---: |
| 16 | 0.901 | 9,811 | 11,805 | 1.20x |
| 24 | 0.957 | 7,373 | 9,310 | 1.26x |
| 32 | 0.983 | 5,938 | 7,540 | 1.27x |
| 40 | 0.991 | 5,124 | 6,581 | 1.28x |
| 64 | 0.998 | 3,746 | 4,761 | 1.27x |

Recall was identical to the last printed digit at every `ef` before and after, and every
sequential test/budget/model gate stayed green.

### Parallel batch (`Hnsw.search_batch`, 10 workers)

`sysctl -n hw.ncpu` = 10; `std.tasks.Tasks.width()` reported 10 in the harness.

| ef | recall@10 | QPS sequential (1 thread) | QPS batch (10 workers) | batch vs sequential |
| ---: | ---: | ---: | ---: | ---: |
| 16 | 0.901 | 11,805 | 56,620 | 4.8x |
| 24 | 0.957 | 9,310 | 43,602 | 4.7x |
| 32 | 0.983 | 7,540 | 35,690 | 4.7x |
| 40 | 0.991 | 6,581 | 29,249 | 4.4x |
| 64 | 0.998 | 4,761 | 22,204 | 4.7x |

Batch recall@10 matched the sequential numbers exactly. The ~4.7x on 10 cores is sub-linear
because of the shared output assembly and per-chunk scratch setup, and because 100 queries
only make 40 coarse chunks (`qchunk = 3`).

### Remaining ratio to hnswlib / USearch (honest)

`bench/differential.md` measured hnswlib `48,034 QPS` and USearch `46,860 QPS` at recall@10
`0.994` (`ef = 64`), **single-threaded**, on this corpus. Round 1's `bench/qps.md` already
noted the BLAS->SIMD kernel change closed the gap from ~21x to roughly 4-5x; round 2's
measured same-load single-thread points are:

- At recall >= 0.99 (`ef = 40`, recall 0.991): **6,581 QPS** after (was 5,124) — about
  **7.3x below hnswlib** and **7.1x below USearch** on those earlier, differently-loaded
  single-thread reference numbers. The remaining gap is the search loop's per-node overhead
  and the distance-kernel call cost in Blood, not an algorithm difference.
- The 10-worker `search_batch` point at `ef = 40` is **29,249 QPS**, about 1.6x below
  hnswlib's single-threaded 48,034. This is a **multi-threaded** number measured against
  single-threaded hnswlib/USearch figures; hnswlib and USearch multi-threaded search was not
  re-run here, so it is not an equal-thread comparison and should not be cited as parity.
- Build time is unchanged in this round (`~4.1-4.6 s` on the loaded machine), still far
  slower than hnswlib/USearch (~64 ms); parallel batch query does not address build time.


## Blocked measurement — 2026-12-28 (post-restart, norm caching)

The cosine inverse-norm caching change (`src/hnsw.blood`, v0.7.5) could not be timed on this
shared Mac mini: `uptime` recorded load averages between 39 and 67 (other local agents
building), and the ef sweep was non-monotonic. Per the measurement policy no QPS is claimed
for that change; the previous Round 2 table above remains the recorded claim.

Rerun when the host is quiet (load average under ~4), median of at least 5 runs, and record
the command and `uptime` in the results:

```sh
uptime
blood test bench/compete_tests.blood -k compete --timeout=600 --show-output
```

A valid run must show recall@10 increasing with ef and QPS decreasing with ef; reject the
run if either monotonicity check fails.

## Quiet-host window — armed harness (2026-12-29 03:00 Europe/Paris)

Command to run in the 2-minute slot, from the repo root:

```sh
load1=$(sysctl -n vm.loadavg | awk '{print $2}'); echo "load1=${load1}"; \
  [ "${load1%.*}" -lt 8 ] && \
  blood test bench/compete_tests.blood -k compete --timeout=600 --show-output
```

The harness builds 2,000 × 32 cosine HNSW once, precomputes brute-force truth outside the
timer, and reports **median of 5 runs** plus min/max for ef 16/32/64. Publish only when
recall@10 increases and median QPS decreases with ef; record the observed `load1` with the
result. If the guard refuses (load >= 8), write the slot down as blocked and keep the prior
clean numbers as the claim.

### 03:14 quiet-window slot — blocked

Observed `load1 = 17.98` (`uptime`: 17.98 17.13 16.13) at slot time, above the <8 rule.
No timing was published; the harness command was not trusted under this load. The slot is
recorded as blocked and the prior clean Round 2 numbers remain the claim.

## ABBA microbenchmark — cosine norm cache (2026-12-29)

Command (host loaded; ratio survives load):
`blood test bench/abba_tests.blood -k abba --timeout=600 --show-output`

ABBA pairs: A = `distance_simd(.Cosine, q, row)` (three passes), B = one `dot_simd` pass with
precomputed inverse norms. 5 pairs (A,B,B,A), 2,000 × 32 vectors, 400 repetitions per sample.

Observed `load1`: **46.28 before**, **56.83 after** (shared host, absolute timings not claimed).
Per-pair speedups: 2.31, 2.61, 2.21, 1.84, 2.45 → aggregate **2.29x** (raw A/B ns samples are
in the test output; paired ABBA cancels drift).

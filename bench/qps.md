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

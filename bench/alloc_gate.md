# trabecule alloc — enforced allocation, footprint and batch gates

Scope: turn the promises in `bench/perf.md` and `docs/ARCHITECTURE.md` (zero-alloc warm
search, bounded insert allocations, 4x SQ8 / 16x PQ footprint, safe batch shapes) into
tests that fail when a regression lands. Measured on macOS arm64 (Mac mini), 2026-12-27.

Toolchain: the package pins `0.0.23` (`blood-resource.json`, `package.lock` refs
`refs/tags/v0.0.23`). `~/.blood/default` had auto-updated to `blood 0.0.25`, which refuses
the `0.0.23` lock (`package.lock: arrow exceeds its package.blood edge ... run blood pkg
update`), so every command below ran with the pinned binary:

```sh
B=~/.blood/toolchains/v0.0.23/blood
$B --version          # blood 0.0.23 (#d1b78d0b, store vintage #ce5d0f30)
```

## Commands and observed results

```sh
B=~/.blood/toolchains/v0.0.23/blood
$B check                                           # ok: check
$B lint .                                          # ok: 0 lint findings
$B test                                            # ok listed=0 picked=94 executed=94 passed=94 failed=0 skipped=0 refused=0
$B test tests/harden_alloc_tests.blood             # ok picked=5 executed=5 passed=5
$B test tests/harden_alloc_tests.blood -k budget   # ok picked=2 executed=2 passed=2 (the two @budget(0) tests)
$B test tests/batch_tests.blood                    # ok picked=5 executed=5 passed=5
$B test tests/hnsw_tests.blood -k budget           # ok picked=1 executed=0 passed=1 (existing warm search_into gate, cached)
```

## What `tests/harden_alloc_tests.blood` gates

### 1. Warm `search_into` is zero-alloc on both kernels and all metrics

`@budget(max_heap_allocs: 0)` wrapper `budget_search_into` around `Hnsw.search_into`.
For each `kernel` in `.Simd`, `.Blas` and each `metric` in `.L2`, `.Ip`, `.Cosine`:
build 60 × 16-dim vectors, one warm-up `search_into(k=10, ef=64)`, then within one
`@budget(0)` window three searches: ef 64, ef 8, ef 64 (also exercises scratch reuse after
an `ef` shrink). The test additionally asserts `std.perf.heap_allocs()` is unchanged across
the window (`c1 == c0`).

### 2. Warm `search_with_scratch` is zero-alloc and keeps capacity across `ef` changes

Fresh `SearchScratch` + `Vec<Hit>` with capacity 10. One warm-up at `ef 128` (grows heaps,
visited stamps and ordering scratch), then three `@budget(0)` calls at `ef 128`, `ef 4`,
`ef 128`. A scratch that dropped capacity on the `ef 4` call would allocate on the second
`ef 128` call and fail the budget (and the `heap_allocs` delta assertion).

### 3. Search stays zero-alloc after inserts and `Remove`

Build 40 nodes, warm, insert 20 more (index grows → visited table grows once during the
next warm-up), `remove` ids 0..10, warm again, then two `@budget(0)` `search_into` calls
(ef 64 and ef 32). The `heap_allocs` delta across the budget window is also 0.

### 4. Insert allocation ceiling (in-language counter)

`std.perf.heap_allocs()` / `std.perf.heap_bytes()` are cumulative per-thread counters
(`std/perf.blood`), so the test snapshots them around the insert loop and compares deltas
on a prebuilt flat corpus (input vectors are not allocated inside the window):

| corpus (dim 16, m 8, ef_construction 64, seed 11) | heap allocs | heap bytes |
| --- | --- | --- |
| n = 60 | 98 | 49,288 B |
| n = 120 | 110 | 94,376 B |
| n = 240 | 120 | 182,264 B |

Growth is logarithmic (graph-array doubling + one-off scratch growth), not per-insert:
120 inserts from 54.3k-style allocation-per-insert code would be thousands of allocations.
The gate asserts, for n = 120, `allocs <= 160` and `bytes <= 131,072` (128 KiB), ~1.45x
and ~1.39x headroom over the measured 110 allocs / 92.2 KiB. This complements the ledger
baseline in `bench/perf.md` (n = 300: 54,300 → 895 total allocs for the whole bench run,
including `brute_force` result vectors).

### 5. Per-vector memory footprint ratios

On a built 64 × 32-dim index (f32 HNSW, SQ8, PQ with 8 subspaces):

| representation | bytes per vector | gate |
| --- | --- | --- |
| Hnsw f32 (`dim * 4`, vectors are `len * dim` f32) | 128 | `hnsw == dim * 4` |
| Scalar8 (`bytes_per_vector`) | 32 | `== dim`, `hnsw == 4 * sq8` (4x smaller) |
| Pq (`bytes_per_vector`, `subspaces = 8`) | 8 | `== subspaces`, `hnsw == 16 * pq` (16x smaller), `codes().len() == n * subspaces` |

### 6. Batch shape hardening (`tests/batch_tests.blood`)

- `k = 0` with `nq > 0` returns an empty vector; `nq = 0` with an empty slice returns empty;
  `nq = 0` with a non-empty slice is refused with `DimMismatch`.
- `ef = 0` clamps to `k` and matches sequential `Hnsw.search`.
- `k > live` (empty index, and after tombstoning 28 of 30 ids) returns `nq * k` slots: real
  hits first, then `Hit { id: BATCH_PAD_ID (u64.MAX), score: 0.0 }` pads — asserted against
  the documented sentinel.
- Uneven chunks: `nq = width * 4 + 1` forces `qchunk = 2` with a partial final chunk; every
  query's hits and scores match sequential `Hnsw.search` in order.
- Oversized `nq` (`nq * dim` overflow) and oversized `k` (`nq * k` overflow) now fail with a
  typed `HnswError` instead of trapping (`integer_overflow` was reproduced before the fix).

## `blood profile ... --alloc` recipe

The repo bench entry is `trabecule.main` in `bench/run.blood` (`TRABECULE_BENCH_N` overrides
the corpus size, default 300); it writes `bench/ledger.jsonl` (restore with `git checkout --
bench/ledger.jsonl` after profiling if you do not want that diff):

```sh
B=~/.blood/toolchains/v0.0.23/blood
$B profile trabecule.main --alloc
```

Observed tail for the default n = 300 run on 2026-12-27:

```text
ALLOC: allocs 882  bytes 914.9KiB (1062.1 B/alloc)  buf-copies 0  runtime-sites=15  static-relocs=15
RUNTIME ALLOC SITES (15):
  375.6KiB  80x  elem=16B  trabecule:trabecule.Hnsw.brute_force (src/hnsw.blood:821)
  128.1KiB  13x  elem=4B  trabecule:trabecule.link_push (src/hnsw.blood:216)
  128.1KiB  13x  elem=4B  trabecule:trabecule.link_push (src/hnsw.blood:217)
  120.6KiB  80x  elem=4B  trabecule:trabecule.Hnsw.brute_force (src/hnsw.blood:831)
  ...
```

The 882 total is the `bench/perf.md` 895 baseline re-measured (the bulk is `brute_force`
result vectors in the ledger, `link_push`'s first arena growth and `Hnsw.insert`'s one-time
array growth); no per-insert hot site reappeared. `blood profile` reports static LoopTrap
findings after the allocation summary and exits 3 for that reason; the `ALLOC:` line is the
allocation figure to track. The profile run needs no `pkg update`; only the `blood` binary
must match the lockfile toolchain.

## Files

- `tests/harden_alloc_tests.blood` (new)
- `tests/batch_tests.blood` (added edge-case, uneven-chunk, pad-sentinel and overflow tests)
- `src/batch.blood` (`BATCH_PAD_ID`, overflow-safe shape/total checks, overflow-safe chunk math)

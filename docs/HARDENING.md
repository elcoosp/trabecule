# HARDENING — bug hunt, security and allocation gates

Round run on 2026-12-27 against the untrusted-input surfaces and boundary parameters. Every
fix has a regression test; the full suite is 141 tests, `blood lint .` 0 findings, `blood check`
clean on Blood 0.0.25. Nothing here is claimed beyond what its test proves.

## Decoders vs hostile bytes (`src/store.blood`, `src/loaders.blood`, `src/datasets.blood`)

- `Hnsw.from_bytes`: minimum valid snapshot is now 80 bytes (was 68); `dim` and `n` are bounded
  and the row-size equality `n * (9 + 4*dim) == body.len() - 48` is checked before any
  allocation, so a tiny body declaring `dim = 2^40` or `n = u64::MAX` is refused without
  allocating; `m = u64::MAX` and `ef_construction = u64::MAX` are refused before `Hnsw.new`
  (where `m * 2` used to trap); tombstone bytes must be 0 or 1 (`BadFlags`); duplicate ids are
  refused (`DuplicateId`); trailing bytes are refused (`Trailing`); offset reads use
  `at > len || len - at < N` instead of `at + N` (no overflow).
- `gguf_matrix` / `arrow_vectors`: the tensor / column byte span is checked against the actual
  buffer before `Vec::with_capacity`, and FixedSizeList / List offset arithmetic is overflow
  checked.
- `read_fvecs` / `read_ivecs`: record count is bounded by the buffer length before the stride is
  computed.
- `tests/harden_format_tests.blood`: 2000 deterministic pseudo-random byte buffers (lengths
  0..1024) across `Hnsw.from_bytes`, `read_fvecs`, `read_ivecs_table`, `gguf_matrix` and
  `arrow_vectors` must return `Ok` or their typed error — never trap — plus targeted malicious
  fixtures.

## Numeric core (`src/metric.blood`, `src/quant.blood`)

- NaN policy is now a total order: NaN distances map to `+infinity` in both the BLAS and the
  SIMD paths, so heaps and greedy descent stay consistent.
- Empty-vector guards on every distance kernel; the SIMD kernels keep their common-prefix
  semantics and it is documented that callers pass equal lengths.
- SQ8: shape/overflow guards on `fit`, NaN/Inf refusals, candidate-row bounds in `rerank_l2`.
- `tests/harden_numeric_tests.blood`: 13 tests, including a seeded fuzz loop over raw f32 bit
  patterns (NaN, ±Inf, subnormals).

## HNSW state machine (`src/hnsw.blood`)

- Config bounds: `MAX_DIM = 1_048_576`, `MAX_M = 4096`, `MAX_EF_CONSTRUCTION = 1_000_000`;
  `m = u64::MAX` no longer overflows `2M`, `ef_construction = u64::MAX` is refused.
- `Hnsw.search` now propagates the original `HnswError` (a dimension mismatch used to come back
  as `Blas`); `brute_force` validates the query dimension.
- Huge `k` no longer tries to allocate `u64::MAX` capacity (capacity is min(k, live nodes));
  `ef` is clamped to the node count.
- Connectivity bug: pruning a neighbour list at layer 0 could remove a node's last incoming
  link (`m = 2`, 40 insertions left 2 unreachable nodes). Pruning now tracks layer-0 incoming
  counts and keeps candidates that would become unreachable; `validate()` stays clean.
- Node/slot ceilings (`>= 4_294_967_295`) are refused before the `u32` cast.
- NaN/Inf vectors and queries are handled by the total-order distance (`total_d`), no hang.
- `tests/hardening_hnsw_tests.blood`: 8 tests (bounds matrix, error propagation, duplicates,
  remove-all/reinsert, NaN, validate after pruning and entry removal, seeded fuzz).

## Secondary indexes (`src/pq.blood`, `src/ivf.blood`, `src/filter.blood`, `src/shard.blood`)

- `rows * dim` shape checks use division (no overflow trap); `1 << nbits` shift guarded.
- `maxsim` / `rerank_maxsim`: token counts clamp to the available slice, offsets are bounded
  before multiplication (no overflow), empty inputs return 0.
- `rrf_fuse`: denominator computed in f64 (`rrf_k + rank` no longer overflows); duplicates are
  not emitted twice.
- `Allow` stores its logical length: `set`/`has` ignore indices past `n`, `all`/`none` do not
  overflow `n + 7`.
- Search capacity hints are clamped (`k`, `ef`, `nshards * k`) in PQ, IVF, OPQ, filtered search
  and sharding; `list_len` returns 0 on out-of-range centroids.
- `Pq.approx_l2` / `Opq.approx_l2` return a documented `f32::MAX` sentinel for an out-of-range
  row or short table instead of trapping.
- `tests/harden_search_tests.blood`: 13 tests plus a seeded config sweep that must return typed
  errors.

## Allocation, memory and batch gates (`src/batch.blood`)

- `search_batch`: `nq * dim` and `nq * k` overflow traps fixed (typed `BadConfig`); chunk math
  rewritten overflow-safe; the pad sentinel is now `pub const BATCH_PAD_ID`.
- `tests/harden_alloc_tests.blood`: `@budget(max_heap_allocs: 0)` warm `search_into` on
  `.Simd` and `.Blas` across `L2`, `Ip`, `Cosine`; warm `search_with_scratch` with scratch reuse
  across different `ef`; warm search after extra inserts and `Remove`; in-language insert
  allocation ceiling; SQ8 / PQ bytes-per-vector footprint assertions.
- `bench/alloc_gate.md` records the commands and observed results.

## Residuals resolved (v0.6.1)

- **Trapping accessors are now checked**: `Scalar8.code`, `Pq.code` / `codebook`, `Ivf.row` /
  `centroid`, `IvfPq.centroid` / `code` / `assigned` and `Opq.code` return `Option` (`None` on
  an out-of-range row, component, subspace or centroid) instead of indexing a slice.
  `tests/goldens_tests.blood`, `tests/pq_tests.blood` and `tests/harden_numeric_tests.blood`
  assert `None` past the bounds; the OPQ refinement loop unwraps its own in-range lookups.
- **`u32` ceiling has a boundary test**: `fits_u32_index(n)` (`src/hnsw.blood`) is the single
  predicate used by the node and slot guards (`n < NONE`, i.e. `4_294_967_294` usable,
  `NONE = 4_294_967_295` reserved). `tests/hardening_hnsw_tests.blood` checks `0`, `1`,
  `4_294_967_294`, `4_294_967_295`, `4_294_967_296` and `u64::MAX`.
- **Loader errors are typed for hostile-but-well-formed inputs**: `arrow_vectors` bounds the
  requested column against `batch.num_columns()` before `batch.column` (`BadArrow`), and
  `tests/harden_format_tests.blood` pins the exact variant for each hostile fixture —
  `n_dims = 0` / `5` → `BadGguf`, `u64::MAX` dims and `2^32 x 2^32` dims → `BadGguf`, a wrong
  dtype → `BadGguf`, short tensor data → `BadGguf`, a missing tensor → `TensorNotFound`, an
  empty or truncated Arrow buffer → `BadArrow`, a missing column → `ColumnNotFound`. The
  2000-buffer fuzz loop still passes, so any random byte string returns `Ok` or a
  `LoaderError`. A trap internal to `pkg/gguf` / `pkg/arrow` cannot be caught in Blood (no
  trap handler); the fixtures cover every header field this loader reads.

## coag dogfood campaigns (v0.7.0)

`src/coag_targets.blood` defines three pure `coag.campaign.Target`s (`HnswIndexTarget`,
`Scalar8Target`, `DecodeTarget`); `tests/coag_tests.blood` runs three 512-exec campaigns plus a
`coag.report.ratchet` against `ledger/trabecule-{hnsw,scalar8,decode}.jsonl`;
`bench/coag_long_tests.blood` runs env-driven long campaigns. `coag` is pinned from GitHub at
tag `v0.1.0` (`e28edde`), with capabilities declared per subpackage dependency. Findings:

- **Snapshot lost `Config.kernel`.** Rebuilding a `.Blas` index from bytes produced a `.Simd`
  index, so the same query returned scores differing by 1 ULP (found by `HnswIndexTarget`,
  token `bt1_14_trabecule-hnsw_...`). Fixed by writing the kernel code in the reserved header
  byte 7 (`0 = Simd`, `1 = Blas`, `StoreError.BadKernel` for anything else); v1 snapshots
  written by earlier releases carry `0` there and decode as `.Simd`, unchanged.
- **Layer-0 reachability broke at `m = 2`.** `validate().unreachable` became 1–2 for small
  `ef_construction` (1–22) and reversed insertion order: (a) pruning skipped the current entry
  from the `in0 <= 1` protection, so once a new higher-level node became entry the old entry had
  no incoming edge; (b) a node with more protected children than the degree cap lost one when
  the prune kept list was full and the new node was also at cap. Fixed with a protected
  `parent0` spanning edge per node (entry changes and insertions both record it), the guard
  protecting `parent0[x] == nb` in addition to `in0 <= 1`, and reparenting to the new node (with
  a non-child eviction via `link_remove0`) when the kept list has no evictable neighbour.
- **Second reachability hole at `ef_construction = 1`.** The 20k-exec swarm campaign on seed
  2002 found 741 invariant failures (unreachable 1–2, `m = 2`, `efc = 1`, reversed insertion):
  the new node was itself the protected child and the prune kept list had no evictable neighbour
  (all kept nodes were protected children of the pruning node), so the fallback `new -> x` was
  skipped because `x == new`. Fixed by `adopt_child`, which reparents a sibling to the new node
  when the new node is the child (and evicts a non-child when the parent is at its degree cap).
  After this fix the same seed runs 20,000 executions with 0 failures.
  The campaign's other 557 failures were the target asserting exact top-k at `ef >= n`; HNSW is
  approximate even with a large beam, so the property now checks `hits.len() == min(k, n)`.
- **coag packaging / ergonomics findings** (reported): the v0.1.0 `caps: []` subpackage
  manifests blocked external consumers until elcoosp/coag#2 and #3 (fixed at tag `v0.1.0`), and
  `Target::run` is strictly pure in v0.1.0, so capability-bearing APIs (`Pq.fit_seeded`,
  `Ivf.build`) cannot run inside a target yet; PQ/IVF stay covered by their normal tests.

Campaign gate evidence: three 512-exec campaigns on 4 workers, 0 failures, edges/buckets
`hnsw 8/3`, `scalar8 3/3`, `decode 6/2`, ratchet `Pass` against the committed ledgers.

Long-campaign swarm evidence (20,000 execs each, 4 workers):
- `hnsw` seeds 1001 and 5005: 0 failures, edges 8, buckets 3 / 4 (`ledger/long-hnsw.jsonl`).
- `hnsw` seed 2002: 1,298 failures on the pre-fix commit; after `adopt_child` 0 failures
  (20,000 execs, 572 exec/s), edges 8, buckets 3.
- `scalar8` seed 3003: 0 failures, edges 4, buckets 4 (`ledger/long-scalar8.jsonl`).
- `decode` seed 4004: 0 failures, edges 6, buckets 2 (`ledger/long-decode.jsonl`).

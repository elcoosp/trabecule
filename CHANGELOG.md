# Changelog

All notable changes to trabecule are documented here. Versions follow tags on `main`;
the package is pre-1.0 and keeps no back-compat layers.

## [0.7.18] — 2027-01-01

### Added
- Registry presence gate for SPEC.md, inv.toml and PROOF_HOLES.md; 162/162 tests.

## [0.7.17] — 2027-01-01

### Added
- Randomized 48-node maintenance validation across all metrics and both kernels; 161/161 tests.

## [0.7.16] — 2026-12-31

### Changed
- Migrated to Blood 0.0.29; glotte repinned to v0.9.1 (checked_mul migration), arrow Array
  constructors moved to `from_slice<T>`. Gate 160/160, lint 0.

## [0.7.15] — 2026-12-31

### Added
- PQ ADC reference check against codebook-decoded squared L2 across small dims/subspaces; 160/160 tests.

## [0.7.14] — 2026-12-31

### Changed
- Closed the batch/shard equivalence proof sheet: batch slots are disjoint by construction; nshards==1 uses the plain build path.

## [0.7.13] — 2026-12-31

### Added
- SQ8 scalar dequantization reference check over dimensions 1..16 and extreme codes; 159/159 tests.

## [0.7.12] — 2026-12-31

### Changed
- Closed the snapshot crash-prefix proof sheet for the single-write save path; PROOF_HOLES updated.

## [0.7.11] — 2026-12-31

### Added
- Exhaustive small-domain SIMD≡BLAS test across dimensions 1..64 and all metrics (TRAB-12). 158/158 tests.

## [0.7.10] — 2026-12-31

### Added
- Exhaustive byte-prefix refusal test for `Hnsw.from_bytes` (crash-prefix proof sheet), plus
  `inv.toml` / `PROOF_HOLES.md` registry. 157/157 tests.

## [0.7.9] — 2026-12-30

### Changed
- Upgraded to Blood 0.0.28; coag repinned to v0.2.5 (0.0.28-compatible, cov Fs cap, runtime
  shift trap fixed). Gate 156/156, lint 0.

## [0.7.8] — 2026-12-29

### Added
- Filtered cosine SIMD search now uses the cached inverse-norm path; regression tests for
  filtered-cosine exact parity and non-finite/overflow norm fallback.

### Fixed
- `cos_cached` falls back to `distance_simd(.Cosine, ...)` when a norm is non-finite or a dot
  overflows, restoring the `+inf` total-order contract for infinite/overflowing vectors
  (defect caught by blind review).

## [0.7.7] — 2026-12-29

### Added
- Regression test for SIMD cosine inverse-norm caching on zero-norm and NaN queries.
- 20k-exec coag campaigns on scalar8 seed 8008 and decode/scalar8/HNSW ledgers updated.

## [0.7.6] — 2026-12-28

### Changed
- Upgraded to Blood 0.0.26: `std.bytes.Writer` → `Vec<u8>`, `arrow.PrimitiveBuilder<f32>`,
  shard result draining, `verify` moved to deps; coag repinned to v0.1.1 (`de60d4c`).
- README/status toolchain pins updated to 0.0.26.

## [0.7.5] — 2026-12-28

### Added
- HNSW SIMD cosine search caches per-row inverse norms and computes the query inverse norm once
  per descent/beam, replacing three SIMD passes with one dot pass.
- Local `bench/compete_tests.blood` benchmark harness.
- `docs/THREAT_MODEL.md` and this changelog.
- Non-blocking `halyard plan` CI job scaffold (currently gated off pending prebuilt binary).

### Changed
- README/badges standardized; docs and status refreshed for 152 tests.

## [0.7.4] — 2026-12-28

### Changed
- Repinned `glotte` to v0.4.0 (15 locales, HTML-safe MF2, catalogue JSON, currency/units).

## [0.7.3] — 2026-12-28

### Changed
- Repinned `glotte` to v0.3.0 (compact/unit styles, zone names, collation performance).

## [0.7.2] — 2026-12-27

### Added
- `TextIndex` breaks equal-score hits by CLDR collation and `sort_localized` locale sorting;
  `tests/glotte_tests.blood`.

## [0.7.1] — 2026-12-27

### Added
- `src/collab.blood` fibrine CRDT text bridge: `embed_text`, `index_texts`, `search_texts`,
  `TextHit`, `TextIndex`; `tests/fibrine_tests.blood`.

## [0.7.0] — 2026-12-27

### Added
- `coag` dogfood targets (`HnswIndexTarget`, `Scalar8Target`, `DecodeTarget`), 512-exec CI gate
  with ledger ratchet, long 20k-exec campaigns and fixes for snapshot kernel persistence
  (`StoreError.BadKernel`) and layer-0 reachability under pruning.

## [0.6.1] — 2026-12-27

### Changed
- Checked accessors (`Option`) replace trapping getters across codecs; hardening residuals closed.

## [0.6.0] — 2026-12-27

### Added
- Hardening swarm on Blood 0.0.25: hostile-byte decoders, numeric total-order, HNSW reachability
  and capacity guards, search/batch/shape overflow fixes, regression tests.

## [0.5.0] — 2026-12-26

### Changed
- Search-loop round 2: direct slot scan, hoisted state and combined updates (+1.20x–1.28x QPS).

## [0.4.0] — 2026-12-26

### Added
- Comptime SIMD kernel default, datasets loaders, filtered search and batch query paths.

## [0.3.0] — 2026-12-26

### Added
- `datasets.blood` fvecs/ivecs readers and cross-host goldens.

## [0.2.0] — 2026-12-25

### Added
- `pq.blood` product quantization on `pkg/kmeans`, IVF and OPQ codecs.

## [0.1.0] — 2026-12-25

### Added
- Initial HNSW implementation over `blas.Blas`/`pkg/verify`/`pkg/kmeans` on flat SoA buffers,
  SQ8 and `TRAB v1` snapshots.

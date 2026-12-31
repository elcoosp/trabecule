# SPEC — trabecule frozen semantics

This file names the observable properties of the `trabecule` library. Implementation code is
free to change; these properties are the contract and are tracked by `inv.toml`.

## Distance service

For vectors `x`, `y` of the same dimension, `L2` distance is squared Euclidean, `Ip` is
`1 - x·y`, and `Cosine` is `1 - x·y / (‖x‖‖y‖)` with a zero-norm denominator mapped to `1`.
Any NaN distance is canonicalised to `+inf` so every comparison has a total order
(`total_d`), matching `blas.Blas` and `std.simd.f32x8` kernels.

## HNSW index

- `Hnsw.insert` assigns a fresh internal node per caller id; duplicate ids are refused.
- Each node's layer-0 neighbour list has at most `2M` entries, upper layers at most `M`.
- The entry point sits at `max_level`; every live node is reachable from it.
- `search(query, k, ef)` returns at most `k` live hits sorted by non-decreasing distance;
  `ef >= n` with a complete graph returns the exact brute-force top-k.
- `Remove(id)` tombstones the id; removed ids never reappear in results and the graph stays
  navigable and `validate().ok()`.
- A warm `search_into` / `search_with_scratch` allocates zero heap bytes.

## Snapshots and decoders

`to_bytes` / `from_bytes` round-trip byte-identically; a flipped byte, bad magic/version/hash,
bad metric/kernel/flags, duplicate ids or trailing bytes are refused with typed errors before
any untrusted size drives an allocation. Dataset, GGUF and Arrow readers are total: hostile
bytes return a typed error or a self-consistent decoded value, never a trap.

## Quantization and secondary indexes

SQ8 uses one byte per dimension and exposes checked accessors; `Pq` / `Opq` / `Ivf` / `IvfPq`
fit deterministically per seed, and `nprobe == nlist` reproduces the exact unfiltered ranking.
Filtered search returns only allowed live ids; RRF and MaxSim follow their documented formulas.

## Equivalence obligations for optimizations

Any fast path must match its reference semantics: cached cosine inverse norms must match
`distance_simd(.Cosine, ...)` for finite, zero-norm, infinite and overflowing inputs; the
SIMD kernels must match the BLAS reference within 1e-3 on the documented corpus.

# THREAT MODEL — trabecule

Scope: the `trabecule` library as consumed by a Blood process. There is no network service,
no FFI and no `unsafe` in the library; the hostile inputs are bytes, vectors, ids, shapes and
configuration values supplied by an embedding application or read from disk.

## Assets

- Process availability: decoders and search loops must return typed errors, never trap or hang.
- Memory bounds: attacker-controlled lengths must not drive huge allocations or overflow math.
- Result integrity: returned top-k lists must contain live ids, be ordered and stay reachable.
- Index state: a valid snapshot must round-trip byte-identically; a corrupted snapshot must be
  refused by digest/magic/checks rather than silently accepted.

## Trust boundaries

| Boundary | Untrusted input | Controls |
| --- | --- | --- |
| Snapshot decode (`Hnsw.from_bytes`, `StoreError`) | arbitrary bytes | minimum 80-byte length, `TRAB` magic, BLAKE3 digest, reserved byte 7 kernel tag (bad value → `BadKernel`), `dim`/`n` range checks, `n * (9 + 4*dim) == body.len() - 48` before allocation, tombstone bytes 0/1 (`BadFlags`), duplicate ids (`DuplicateId`), trailing bytes (`Trailing`), offset reads guarded by `at > len || len - at < N` |
| Dataset loaders (`read_fvecs`, `read_ivecs_table`) | arbitrary files | record count bounded by buffer length before stride math; ragged/misaligned records refused (`Truncated` / `Shape`) |
| Tensor loaders (`gguf_matrix`, `arrow_vectors`) | arbitrary `.gguf` / Arrow IPC | tensor/column span checked against buffer before `Vec::with_capacity`; FixedSizeList/List offset arithmetic is overflow-checked; non-f32 types refused |
| Numeric codecs (`Scalar8`, `Pq`, `Opq`, `Ivf`) | hostile vectors, shapes, raw f32 bit patterns | shape/overflow guards, NaN/Inf refusals, candidate-row bounds before indexing, `Option` accessors instead of trapping getters, `1 << nbits` guarded, `f32::MAX` sentinel for out-of-range approximated distances |
| HNSW state machine | hostile ids, queries, `k`, `ef`, config | `MAX_DIM = 1_048_576`, `MAX_M = 4096`, `MAX_EF_CONSTRUCTION = 1_000_000`; u32 node/slot ceiling checked before cast; capacity clamped to live nodes; NaN distances total-ordered to `+inf`; dimension mismatch propagates as `HnswError` |
| Secondary index APIs (`search_filtered`, `rrf_fuse`, `maxsim`, sharding, batch) | hostile allow masks, token counts, batch sizes | logical length stored for `Allow`; offsets bounded before multiplication; f64 RRF denominator; `nq * dim` / `nq * k` overflow checked; shard capacity hints clamped |
| Collaborative text helpers (`collab.blood`) | arbitrary UTF-8 text | dimension fixed at `TEXT_DIM`; embeddings are computed by the library; collation comes from the pinned `glotte` dependency |

## Size and resource limits

| Limit | Value | Enforced at |
| --- | --- | --- |
| `Config.dim` | `1..=1_048_576` | `Hnsw.new` |
| `Config.m` | `2..=4096` | `Hnsw.new` |
| `Config.ef_construction` | `1..=1_000_000` | `Hnsw.new` |
| Node / slot index | `< 4_294_967_295` | insert before `u32` cast |
| Snapshot header | at least 80 bytes | `Hnsw.from_bytes` |
| Snapshot body | exact row-size equality | `Hnsw.from_bytes` |
| `k` / `ef` capacities | clamped to node count | `search`, `search_io`, filtered / PQ / IVF / shard paths |

## Adversarial evidence

- `tests/harden_format_tests.blood`: 2,000 seeded pseudo-random buffers (0..1024 bytes) through
  `Hnsw.from_bytes`, `read_fvecs`, `read_ivecs_table`, `gguf_matrix`, `arrow_vectors`, plus
  targeted malicious fixtures (huge `dim`/`n`, `m = u64::MAX`, bad kernel byte, bad flags,
  duplicates, trailing bytes) — every input returns a typed error or a valid value.
- `tests/harden_numeric_tests.blood`: NaN, ±Inf, subnormal and rounding fuzz patterns through
  distance kernels and SQ8.
- `tests/hardening_hnsw_tests.blood` / `harden_search_tests.blood`: bound matrices, config
  sweeps, remove-all/reinsert, entry removal, capacity clamps.
- `tests/coag_tests.blood` + `src/coag_targets.blood`: property campaigns for HNSW
  index/order/Remove/snapshot, Scalar8 bounds, and hostile-byte decoders, with ledgers under
  `ledger/trabecule-*.jsonl`; long 20k-exec campaigns recorded in `bench/coag_long_tests.blood`.
- `tests/goldens_tests.blood`: cross-host digests for distances, snapshots, SQ8/PQ codes and
  BLAKE3 on macOS arm64 and Linux x86_64.

## Assumptions and out of scope

- The Blood toolchain, standard library and pinned dependencies (`blas`, `kmeans`, `gguf`,
  `arrow`, `coag`, `fibrine`, `thrombin`, `glotte`) are trusted; pins are recorded in
  `package.lock`. A compromised dependency is a supply-chain incident outside this model.
- No secrets are stored or processed by the library; snapshots are plain binary index data.
- Timing side channels, hardware faults, malicious OS/hardware, and denial of service through
  the embedding application's own resource limits are out of scope.
- `pkg/verify` proves the 3-node/4-node link-degree rule model, not arbitrary code; hostile
  inputs are handled by the runtime checks above.

## Reporting

Open an issue at https://github.com/elcoosp/trabecule/issues with the input bytes, the entry
point called, and the Blood toolchain version. Never attach secrets or machine-specific data.

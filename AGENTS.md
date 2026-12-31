# AGENTS.md — trabecule

## Quick map

- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) — module map, HNSW port details, store format, verification strategy.
- [`docs/ROADMAP.md`](docs/ROADMAP.md) — milestones W0..W7 with machine-readable front matter and gates.
- [`docs/STATUS.md`](docs/STATUS.md) — ratchet: what is done/partial/todo with recorded evidence.
- [`docs/CLAIMS.md`](docs/CLAIMS.md) — every claim with its evidence; open items are listed, never claimed.
- [`SPEC.md`](SPEC.md) — frozen observable semantics.
- [`inv.toml`](inv.toml) — invariant registry with tiers and gate evidence.
- [`PROOF_HOLES.md`](PROOF_HOLES.md) — open proof obligations (the honest boundary).

## The 5 useful commands

```sh
export PATH="$HOME/.blood/bin:$PATH"
blood check                                         # type + ownership, whole package
blood lint .                                        # 0 findings expected
blood test                                          # full suite
blood test tests/ledger_tests.blood -k ledger --show-output   # measured recall/QPS ledger
blood test tests/hnsw_tests.blood -k budget                     # @budget(max_heap_allocs: 0) warm search
```

## Rules

- Pure Blood (no `.sh`/`.py`/heavy `.yml`), `pub`/`priv` explicit on new items, zero `unsafe`,
  zero FFI, no back-compat layers before 1.0.
- Real seams only: distances on `blas.Blas`, clustering on `pkg/kmeans`, proofs on `pkg/verify`,
  SIMD on `std.simd`. Never simulate a seam.
- Do not reimplement blas/kmeans/simd/verify/arena: extend the owner or call it.
- `blood test` is the inner loop; `blood check` + `blood lint` once at the finish gate.
- Every milestone claim needs a measured evidence line in `docs/STATUS.md` and `docs/CLAIMS.md`.

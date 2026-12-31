# Proof holes — trabecule

Known obligations not yet discharged at the target tier. This file is the honest boundary of
the registry in `inv.toml`; it is updated whenever a hole is closed or a new one is found.

| Sheet | Invariant | Current | Target | Why open |
| --- | --- | --- | --- | --- |
| PQ/SQ8 codec equivalence | TRAB-08 | T4 tests + coag campaigns + SQ8 dims 1..16 reference + PQ ADC dims 2..8 reference | T2 exhaustive small-domain / bitvector | ADC table/codebook dequantization now has small-domain reference checks; k-means centroid optimality and full bitvector coverage remain open. |
| Cross-host float goldens | TRAB-10 | T4 golden digests | T2 translation validation | Identity depends on the host toolchain; goldens catch drift but do not prove the kernel. |
| Full-size graph invariants | TRAB-01 | T2 runtime `validate()` + 3/4-node `pkg/verify` model + randomized 48-node cross-metric/kernel maintenance test | T3 full graph lemma | Runtime validation and randomized maintenance cover all metrics/kernels; the formal link-rule proof still covers only the abstract 3/4-node model. |

No unsafe, FFI or secret handling exists in this library, so those sheets are not applicable.

Snapshot persistence is a single `std.sys.Fs.write(path, to_bytes())` in `Hnsw.save`, so a crash
can only leave a byte prefix or an invalid file; every byte prefix is enumerated as refused
(`tests/store_tests.blood`), closing the snapshot crash-prefix sheet for the single-file path.

Batch query is race-free by construction: each worker receives a disjoint mutable slot slice
and writes only `qi*k + j` for its own queries, then results are projected in query order
(`src/batch.blood`); interleavings cannot change the output. `Sharded` with `nshards == 1`
reuses the plain build path and is covered by the existing equality test.

# OPQ-pca recall@10 ledger

Measured on a seeded synthetic corpus produced by the test helpers in `pq_tests.blood`
(`pq_matrix(n=400, dim=32, seed=1)` base rows, `pq_vec(9000 + qi, 32)` queries for `qi in 0..20`,
exact truth = `rerank_l2` top-10 over all 400 rows). Run on macOS arm64, 2026-12-26.

## What is measured

`OPQ-pca` (in `pq.blood`, `Opq`) learns the per-dimension mean and the covariance of the
centered rows, diagonalizes the covariance with a cyclic Jacobi eigen-solver, and rotates rows
by `R = V^T` (eigenvectors ordered by descending eigenvalue) before fitting the same `Pq`
codebooks. It is the PCA-rotation variant of OPQ, **not** the full alternating assignment /
orthogonal-Procrustes optimization.

- n = 400 base vectors, dim = 32, subspaces = 8 (4-dim each), nbits = 8 (256 centroids)
- k = 10, ADC (no rerank), seed = 7 for both `Pq.fit_seeded` and `Opq.fit_seeded`
- 20 queries, recall@10 averaged over queries

## Commands

```sh
export PATH="$HOME/.blood/default:$PATH"
blood check pq.blood
blood lint .
blood test pq_tests.blood --show-output
blood test pq.blood
```

The measured lines are printed by the `opq recall@10 vs pq on 400 32-dim vectors` test
(`dbg` of the Pq recall first, then the Opq recall).

## Measured results

```
pq_tests.blood:371: 0.8600000000000001
pq_tests.blood:372: 0.8400000000000001
```

| Quantizer | recall@10 (ADC) |
| --- | --- |
| `Pq` (no rotation) | 0.860 |
| `OPQ-pca` (learned PCA rotation) | 0.840 |

Rotation orthogonality (`max |R R^T - I|`): 5.96e-8 on dim 8, 1.19e-7 on dim 16 (test
`opq rotation is orthogonal on dim 8 and 16`).

## Verdict

On this synthetic i.i.d. uniform corpus the covariance is close to a multiple of the identity,
so the learned PCA rotation has no exploitable structure to align PQ subspaces with and the
measured ADC recall is slightly lower (0.84 vs 0.86, within the test's 0.02 tolerance). The
rotation is genuine and orthogonal, and the API/round-trip/refusal/determinism behavior is
covered by tests; a recall **improvement** is not claimed on this data. Real correlated
embeddings (e.g. SIFT) remain to be measured; the full alternating OPQ optimization is not
implemented.

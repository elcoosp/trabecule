# OPQ recall@10 ledger

Measured on seeded synthetic corpora produced by the test helpers in `pq_tests.blood`.
Run on macOS arm64, 2026-12-26.

## Method

- `OPQ-pca` (`Opq.fit_pca_seeded`): learns the per-dimension mean and the covariance of the
  centered rows, diagonalizes the covariance with the cyclic Jacobi eigen-solver, and rotates
  rows by `R = V^T` (eigenvectors ordered by descending eigenvalue) before fitting the same
  `Pq` codebooks.
- `OPQ-refined` (`Opq.fit_seeded`): starts from the `OPQ-pca` rotation and runs
  `OPQ_REFINE_ITERS = 8` alternating passes. Each pass (a) rotates the centered rows by the
  current `R` and fits `Pq` with `pkg/kmeans` (`fit_f32`, per-subspace k-means++/Lloyd),
  (b) rebuilds each row's target `t_i` by concatenating the codebook centroids selected by
  its sub-codes (the PQ reconstruction in rotated space), (c) accumulates
  `A = sum_i y_i t_i^T` (`dim x dim`), and (d) updates `R <- Q R`, where `Q` is the orthogonal
  Procrustes solution maximizing `tr(Q A)` (equivalently minimizing
  `sum_i ||Q y_i - t_i||^2`).
- The `dim x dim` SVD of `A` is computed in pure Blood from the existing cyclic Jacobi
  eigen-solver: `A^T A = V diag(s^2) V^T`, `U = A V S^{-1}` (near-zero singular columns are
  filled by Gram-Schmidt orthonormal completion), and `Q = V D U^T` with
  `D = diag(1, ..., 1, sign(det(U V^T)))` so `det(Q) = +1`. The final `Pq` is fitted on the
  final rotated rows; queries use the same `R (q - mean)` transform, so ADC is exact under
  the orthogonal map.

## Commands

```sh
export PATH="$HOME/.blood/default:$PATH"
blood check pq.blood
blood lint .
blood test pq_tests.blood --show-output
blood test pq.blood
```

Measured lines are printed by the `opq recall@10 vs pq on 400 32-dim vectors` and
`opq refined beats pq on a non-isotropic split corpus` tests (`dbg` of Pq, Opq-pca, Opq-refined
ADC recall, then the three rerank recalls).

## Corpus 1 — i.i.d. uniform

`pq_matrix(n=400, dim=32, seed=1)` base rows, `pq_vec(9000 + qi, 32)` queries for `qi in 0..20`,
exact truth = `rerank_l2` top-10 over all 400 rows. Subspaces = 8 (4-dim each), nbits = 8
(256 centroids), k = 10, seed = 7.

| Quantizer | recall@10 (ADC) |
| --- | --- |
| `Pq` (no rotation) | 0.860 |
| `OPQ-pca` (PCA rotation) | 0.840 |
| `OPQ-refined` (8 Procrustes passes) | 0.875 |

## Corpus 2 — non-isotropic split clusters

`pq_split_matrix(n=400, dim=32, seed=1)` base rows, `pq_split_vec(9000 + qi, 32)` queries for
`qi in 0..40`, exact truth = `rerank_l2` top-10 over all 400 rows. The generator draws uniform
`z` and sets `x[d] = z[d] + 2 * s * (+1 for even d, -1 for odd d)` with `s = +1` if
`z[0] > 0.5` else `-1`: the dominant covariance direction alternates sign in every dimension
and therefore crosses every PQ subspace boundary, and the per-dimension variances are far
from isotropic. Subspaces = 8 (4-dim each), nbits = 4 (16 centroids), k = 10, seed = 7,
refinement iterations = 8.

| Quantizer | recall@10 (ADC) | recall@10 (rerank, 100 candidates) |
| --- | --- | --- |
| `Pq` (no rotation) | 0.4225 | 0.9950 |
| `OPQ-pca` (PCA rotation) | 0.4275 | 0.9950 |
| `OPQ-refined` (8 Procrustes passes) | 0.5200 | 0.9950 |

Measured margin: `OPQ-refined` is +0.0975 over `Pq` and +0.0925 over `OPQ-pca`. Rerank is
already saturated at 0.995 for all three at 100 candidates, so the rotation gain shows in ADC
only.

Rotation orthogonality (`max |R R^T - I|`): 1.19e-7 on dim 8 and 16, and `< 1e-4` asserted on
the split corpus final rotation (test `opq refined beats pq on a non-isotropic split corpus`).
The Procrustes solver itself is checked directly by `opq procrustes solver is orthogonal and
maximizes trace` (known `3 x 3` SVD case, `tr(Q A) = 14 = 8 + 4 + 2`, `Q^T Q = I`).

## Verdict

On the isotropic uniform corpus the rotation has little exploitable structure and the
refinement adds only +0.015 ADC recall over plain `Pq` (0.875 vs 0.860), recovering the
0.840 -> 0.875 gap left by the PCA-only rotation. On the non-isotropic split-cluster corpus,
where the covariance structure crosses every subspace boundary, the PCA rotation alone gives a
small +0.005 gain, and the alternating Procrustes refinement adds +0.0925 over PCA (0.5200 vs
0.4275) and +0.0975 over unrotated `Pq` (0.4225). The gain is a genuine measured improvement
on data where rotation matters; on the original i.i.d. corpus it remains a small improvement,
not a large one. Note that rotating raw variance-sorted (axis-aligned anisotropic) data can
hurt PQ because descending-eigenvalue ordering concentrates variance in the first subspaces;
the split corpus avoids that and exercises the cross-subspace blocking the Procrustes step
corrects. Determinism for a fixed seed, orthogonality, API round-trips and refusals are covered
by the `opq` tests in `pq_tests.blood`.

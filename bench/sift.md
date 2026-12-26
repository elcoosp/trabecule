# SIFT recall@10 ledger (W7)

Measured on real TEXMEX `siftsmall` (ANN_SIFT10K): 10,000 base vectors, 100 queries,
128 dimensions, ground truth = 100 nearest neighbours per query. Run on macOS arm64 (native
engine, `blas.Ref` distance path), 2026-12-26.

## Dataset provenance

| Item | Value |
| --- | --- |
| URL | `https://huggingface.co/datasets/vecdata/siftsmall/resolve/main/siftsmall.tar.gz` |
| Archive bytes | 5,304,531 |
| Archive sha256 | `987b526d24e749082ba27ee8068003836eb17a61b34f09b4db865750f8a43487` |
| `siftsmall/siftsmall_base.fvecs` | 5,160,000 bytes, sha256 `1e90414a3254361aba48a0d58e461f7661fb135dabb3da985290e94de8f60fe0` |
| `siftsmall/siftsmall_query.fvecs` | 51,600 bytes, sha256 `095af38bda2741be721447ba97e9286fa918ece946be92a9ae133276eddc1a10` |
| `siftsmall/siftsmall_groundtruth.ivecs` | 40,400 bytes, sha256 `b0717bf276111a166f14dcc2653fd04465b2afd6d34c72be641b622cf99f95ae` |

Shapes decoded by `read_fvecs` / `read_ivecs_table`: base 10000 x 128, queries 100 x 128,
ground truth 100 x 100. Authenticity spot check: brute-force squared-L2 top-10 of query 0 over
the base equals ground-truth row 0 in the same order
(`[2176, 3752, 882, 4009, 2837, 190, 3615, 816, 1045, 1884]`).

Files live in `/tmp/siftsmall-dl/siftsmall` and are not committed.

## Commands

```sh
mkdir -p /tmp/siftsmall-dl && cd /tmp/siftsmall-dl
curl -sL -o siftsmall.tar.gz "https://huggingface.co/datasets/vecdata/siftsmall/resolve/main/siftsmall.tar.gz"
shasum -a 256 siftsmall.tar.gz   # 987b526d24e749082ba27ee8068003836eb17a61b34f09b4db865750f8a43487
tar -xzf siftsmall.tar.gz

export PATH="$HOME/.blood/default:$PATH"
blood check datasets.blood
blood lint .
blood test datasets_tests.blood
TRABECULE_SIFT_DIR=/tmp/siftsmall-dl/siftsmall blood test bench/sift_tests.blood -k sift --show-output --timeout 900
```

The bench test is skipped when `TRABECULE_SIFT_DIR` is unset. `TRABECULE_SIFT_N`, `_M`,
`_EF_CONSTRUCTION` override the count of indexed base vectors (prefix by row index) and the
build knobs; all defaults below were used for the recorded run.

## Parameters

- Metric: L2 (squared Euclidean via `metric.l2_sq` on `blas.Ref`)
- `M = 16`, `efConstruction = 200`, seed `42`
- n = 10,000 base vectors, dim = 128; 100 queries, k = 10
- `ef` in {16, 32, 64, 128}; one warm-up search per `ef` before timing
- QPS = 100 * 1e9 / total timed search ns (per-query `Timer`, includes result `Vec` allocation)
- Index invariant check: `unreachable = 0`

## Measured results

```
{"kind":"build","n":10000,"dim":128,"m":16,"ef_construction":200,"build_ms":500888,"unreachable":0}
{"kind":"search","n":10000,"dim":128,"k":10,"ef":16,"recall_at_k":0.9870000000000003,"qps":946.8042393424922}
{"kind":"search","n":10000,"dim":128,"k":10,"ef":32,"recall_at_k":1.0,"qps":300.31416435329913}
{"kind":"search","n":10000,"dim":128,"k":10,"ef":64,"recall_at_k":1.0,"qps":194.8945281291448}
{"kind":"search","n":10000,"dim":128,"k":10,"ef":128,"recall_at_k":1.0,"qps":120.27864954740647}
{"kind":"verdict","gate":0.99,"met":false}
```

| ef | recall@10 | QPS |
| --- | --- | --- |
| 16 | 0.987 | 946.8 |
| 32 | 1.000 | 300.3 |
| 64 | 1.000 | 194.9 |
| 128 | 1.000 | 120.3 |

Build: 500,888 ms for 10,000 x 128 vectors (`M=16`, `efConstruction=200`), 0 unreachable nodes.

The harness's trailing `verdict` line reports `met: false` because it requires all four `ef`
points to clear 0.99 at once, and the smallest (`ef=16`) measured 0.987.

## Verdict

**MET at `ef >= 32`**: recall@10 = 1.000 (>= 0.99 gate) on authentic siftsmall (10k x 128) at
`M=16`, `efConstruction=200`. At `ef=16` recall@10 = 0.987, below the gate. This is siftsmall
(10k), not SIFT1M; SIFT1M remains unmeasured here — see [bench/sift1m.md](sift1m.md) for the
measured SIFT1M prefix ledger and scaling extrapolation.

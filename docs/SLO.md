# SLO gates

`slo.toml` holds the service-level gates for the measured claims. It is a flat `key = value`
data file: `package.blood` test deps only include `verify` and dependencies are not edited here,
so `slo_tests.blood` parses the file with `std.sys.Fs.read_text` and a small flat subset parser
(`#` comments, blank lines, `key = value`, numeric/string values) instead of `pkg/toml`.

| Gate in `slo.toml` | Value | Evidence | Recorded measurement |
| --- | --- | --- | --- |
| `min_recall_siftsmall_ef32` | `0.99` | [bench/sift.md](../bench/sift.md) | real siftsmall 10k x 128, recall@10 = 1.000 at `ef=32` (the harness gate is 0.99; `ef=16` is 0.987, below it) |
| `min_recall_sift1m_prefix_ef32` | `0.99` | [bench/sift1m.md](../bench/sift1m.md) | SIFT1M prefix 20k base / 200 queries, recall@10 = 0.9925 at `ef=32` (harness gate 0.99) |
| `max_insert_allocations` | `1000` | [bench/perf.md](../bench/perf.md) | `blood profile --alloc` after the insert-path fix: 895 total heap allocs (was 54,300), so 1000 is a ceiling just above the measured count |
| `min_verify_model` | `proved` | [verify_model_tests.blood](../tests/verify_model_tests.blood) | exhaustive `Proof.Proved` on the HNSW link rule: 3-node model (8 states) and 4-node model (41 states at cap 2, all 64 raw link sets at cap 3), with mutants caught by `verify.breaks` |

## Wiring

- `slo_tests.blood` parses `slo.toml`, asserts the parsed gates equal the table above, and
  rejects malformed text (missing `=`, non-numeric value, negative allocation, unknown key,
  missing gate).
- The same file builds a seeded 200 x 16 HNSW index, measures recall@10 and QPS with
  `SearchRow`, and checks `SearchRow.meets(Slo { min_recall: 0.9, min_qps: 0.0 })` passes plus a
  failure case.
- `obs.Slo` / `SearchRow.meets` are the runtime SLO evaluator; `slo.toml` is the documented
  gate ledger, matched to the evidence above.
- Cross-host determinism of the numerics (distances, snapshot/PQ/SQ8 digests) is pinned in
  [goldens/README.md](../goldens/README.md) and `bench/ci.md`, so the recorded measurements are
  comparable across the macOS arm64 and Linux x86_64 hosts.

The gates are not stricter than what was measured: `ef=16` recall is explicitly below 0.99 on
both SIFT ledgers, and full SIFT1M remains unmeasured in [CLAIMS.md](CLAIMS.md). The
`min_recall_sift1m_prefix_ef32` gate covers the 20k prefix (0.9925); on the larger 100k prefix
recall@10 at `ef=32` is 0.973 and 0.996 at `ef=64` ([bench/sift1m.md](../bench/sift1m.md) Round 2),
which is recorded there as `met: false`.

# trabecule bench

`run.blood` builds a seeded synthetic SplitMix64 corpus, measures the HNSW build and a
recall@10 / QPS sweep over `ef` {8, 16, 32, 64}, prints one `obs.BuildRow` / `obs.SearchRow`
JSON line per measurement, and writes `bench/ledger.jsonl`.

Run it from the package root:

```sh
blood run main                  # or: blood run trabecule.main
TRABECULE_BENCH_N=800 blood run main
```

`TRABECULE_BENCH_N` overrides the corpus size (default 300, dim 16, 20 queries, `m` 16,
`ef_construction` 100). A single-file invocation (`blood run bench/run.blood`) does not load
the package's sibling modules; use the entry name above.

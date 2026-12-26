# trabecule shard — parallel build + query

Scope: new `shard.blood` only (`Sharded` over `n` disjoint `Hnsw` shards, built and queried
through `std.tasks.Tasks`). Measured on macOS arm64 (Mac mini), `~/.blood/default/blood`
(0.0.23), 2026-12-26.

- CPU count: `sysctl -n hw.ncpu` → **10** (`Tasks.width()` = 10 in the run).
- Corpus: 800 × 16 seeded LCG vectors, `m=16`, `ef_construction=100`, `k=10`, `ef=64`,
  128 queries, `Config { seed: 42 }`.
- Provider: `provide { std.tasks.PoolTasks, std.sys.Clock.Live }` (thread pool; `nshards=1`
  takes the explicit sequential branch).

## Commands

```sh
~/.blood/default/blood test shard.blood
~/.blood/default/blood test shard_tests.blood -k "shard bench" --show-output
sysctl -n hw.ncpu
```

The benchmark is the `shard bench build and query QPS for nshards 1 2 4` test in
`shard_tests.blood`; each run prints one JSON line per shard count (build time via
`std.time.Timer`, query QPS over the timed search loop, recall@10 against exact L2 top-10).
The test binary is unoptimised, so absolute build times are ~10× the release `bench/perf.md`
numbers; only the ratios across `nshards` are meaningful. The device was under shared load,
so runs vary substantially (same caveat as `bench/perf.md`).

## Results (three consecutive runs; medians in bold)

| nshards | build ms (runs) | median build ms | build speedup |
| --- | --- | --- | --- |
| 1 | 8773 / 6765 / 8990 | **8773** | 1.00× |
| 2 | 4580 / 3348 / 2015 | **3348** | **2.62×** |
| 4 | 2583 / 1419 / 2084 | **2084** | **4.21×** |

| nshards | QPS (runs) | median QPS | QPS ratio |
| --- | --- | --- | --- |
| 1 | 1562 / 431 / 946 | **946** | 1.00× |
| 2 | 892 / 2178 / 1151 | **1151** | 1.22× |
| 4 | 913 / 1462 / 1925 | **1462** | 1.55× |

Recall@10 vs exact L2 (same corpus, `ef=64`, 128 queries): **1.0** for every `nshards`
in these runs. The recall gate in `shard_tests.blood` checks 4 shards on 300 × 16 with
`m=8, ef_construction=64`: recall@10 ≥ 0.9 (measured above the threshold).

### Honest reading

- **Build** scales well: each shard is built by its own `PoolTasks` worker from a disjoint
  contiguous row range, and 4 shards use multiple cores for ~4.2× median speedup (2
  shards ~2.6×). A single shard uses the explicit sequential branch.
- **Query** parallel gain is modest and noisy. With only 800 nodes and per-shard work of
  ~200 nodes, the `par_for_chunks_mut` dispatch and merge overhead are comparable to the
  search itself; one run even had `nshards=1` faster than `nshards=4` (1562 vs 913 QPS).
  The medians suggest ~1.2–1.5× but should not be read as a reliable speedup at this size.
  At larger corpora per-shard search work grows while dispatch cost stays fixed, so the
  parallel search should pay off more there.
- **Recall tradeoff:** `nshards` splits the graph into independent coarser graphs with no
  cross-shard links, so a query must search every shard and merge its top-`k`. At fixed
  `m`/`ef_construction` each shard is smaller and can be less navigable at the boundaries
  between row ranges; recall is expected to degrade as `nshards` grows relative to `n`,
  and it costs `nshards` searches per query (parallelised, so latency is ~max shard time
  plus merge). At 800 × 16 with `ef=64` the measured recall stayed 1.0 because `ef=64`
  is close to a shard's whole node count.
- **Memory:** the row split is across shards, so vectors are stored **once** (not
  duplicated per shard): each shard stores only its own `n/nshards` rows plus its
  own graph (`levels`, head/slot arrays) and fixed search scratch (`visits`, two heaps,
  neighbour/ordering scratch). The extra cost is `nshards` copies of that fixed scratch
  and per-shard graph arrays (plus one 16-slot `Hit` buffer per shard), not `nshards`
  copies of the corpus vectors.

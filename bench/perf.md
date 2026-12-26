# trabecule perf — HNSW insert throughput

Work item W7. Scope: allocation-free insert path in `hnsw.blood`; no behaviour change
(same graph for the same seed, same recall). Measured on macOS arm64 (Mac mini),
`~/.blood/default/blood` (0.0.23), 2026-12-26.

## Commands

```sh
# baseline tree (origin/main) and after tree, both at the package root
blood build main -o /tmp/trab-base-bin       # on origin/main checkout
blood build main -o /tmp/trab-after-bin      # on this branch
TRABECULE_BENCH_N=800 /tmp/trab-after-bin    # release; writes bench/ledger.jsonl
TRABECULE_BENCH_N=300 /tmp/trab-after-bin

# allocation profile (instrumented)
blood profile trabecule.main --alloc

# gates
blood check hnsw.blood
blood lint .
blood test hnsw_tests.blood
blood test hnsw_tests.blood -k budget
blood test ledger_tests.blood -k ledger --show-output
```

Note: `blood run main` builds a dev binary and is ~10–20x slower than the release binary from
`blood build main`; the numbers below are from the release binaries.

## Results (release bench binary, interleaved A/A/B runs, 11 pairs per size)

The device was under heavy shared load during measurement, so single runs vary by up to ~2x
(noise). Values are medians of the 11 interleaved runs; `paired` is the median per-pair ratio
`after / base`.

| corpus | metric | baseline | after | delta |
| --- | --- | --- | --- | --- |
| n=300, dim=16, m=16, ef_construction=100 | build_ms (median) | 91 | 85 | paired 0.83 (within noise, ~17% better) |
| same | build_ms (min) | 57 | 55 | −3.5% |
| n=800, dim=16, m=16, ef_construction=100 | build_ms (median) | 796 | 753 | paired 1.05 (within noise) |
| same | build_ms (min) | 546 | 445 | −18% |
| n=300 | recall@10 ef 8/16/32/64 | 0.985 / 0.995 / 1.0 / 1.0 | identical | none |
| n=800 | recall@10 ef 8/16/32/64 | 0.99 / 1.0 / 1.0 / 1.0 | identical | none |

Search QPS is dominated by the same machine noise and the search path was not modified, so
search numbers are not a meaningful before/after delta here; representative interleaved medians
at n=800 (baseline vs after): ef 8 52k vs 56k, ef 16 43k vs 44k (after samples noisy),
ef 32 43k vs 42k, ef 64 25k vs 25k QPS. Recall values are bit-identical across all runs.

Single-run `blood run main` (dev) baseline was 19953 / 18206 ms at n=800 and 4739 / 3715 ms
at n=300; the same command after the change gave 13075 ms at n=800 and 3259 / 3430 ms at
n=300. Again load-dominated; the release binary is the meaningful comparison.

### Allocation evidence (deterministic, not load-sensitive)

`blood profile trabecule.main --alloc` (n=300 default corpus):

| | baseline | after | delta |
| --- | --- | --- | --- |
| total heap allocs | 54300 | 895 | 60.7x fewer |
| total heap bytes | 8.3 MiB | 915.0 KiB | 9.1x fewer |

Baseline per-insert hot sites that are now gone: `select_heuristic` `ds`/`used`/`discard`
(8962 allocs each), `Hnsw.insert` `cands`/`chosen`/`list`/`kept` (8640 allocs each) and the
per-prune `base_buf` vector copy (f32-by-f32 copy of a whole vector). The remaining 895 allocs
are the one-time growth of the graph arrays (`vectors`, `ids`, `levels`, `head0`, slots), the
`brute_force` result vectors in the search ledger and per-query `Hit` buffers.

### Behaviour identity

A probe test (deleted, not committed) built a 300-node index (dim 16, m 16,
ef_construction 100, seed 42) over the ledger's LCG corpus on both trees and printed
`Hnsw.content_hash()`: identical 32-byte digest on baseline and after
(`227,82,151,119,241,223,226,132,53,157,251,42,160,26,166,198,118,233,37,97,229,246,61,122,99,138,44,83,87,77,228,53`).
Graph structure, tie-breaking and recall are unchanged.

## What changed (`hnsw.blood`)

- New reusable scratch fields on `Hnsw`: `sel_c` (candidates), `sel_d` (base→candidate
  distances), `sel_u` (used flags), `sel_dis` (rejected tail), `chosen` (insert layer's chosen
  ids) and `kept` (prune output). They use `clear()` + retained capacity, like the existing
  search scratch; the search path does not touch them, so the `@budget(max_heap_allocs: 0)`
  warm-search test stays green.
- `select_heuristic` is now a method on `Hnsw` that works on node indexes
  (`dist_pair(h, base_node, cand)`) instead of a copied `base_buf` vector, and writes into
  `kept`; no `Vec` allocations per call.
- `link_set` (which took a slice) is split into `link_clear` + `link_set_chosen` /
  `link_set_kept`, reading the scratch buffer directly; the prune path loads the neighbour list
  into `sc_id` via the existing `load_list` instead of allocating `list`.
- Insert-path `select_heuristic` reuses the beam's cached base→candidate distances from
  `rh_d` (the insert query *is* the new node's vector) instead of recomputing them; this is
  bit-identical because `rh_d` was computed by the same `dist_node(v, candidate)` call.
- `Hnsw.insert` keeps the same public signature and algorithm; only the scratch plumbing
  changed.

## Parallel build — deferred

`Hnsw.insert` mutates shared graph state (slot arena, heads, entry point, RNG, scratch
fields) and needs the graph as it exists after every previous insert, so a `std.tasks.Tasks`
batch of independent inserts is not safe. A correct parallel build requires either sharded
sub-indexes with a graph merge (changes the resulting graph and recall, and is a larger design
change than this task's no-behaviour-change scope) or parallel distance evaluation inside
`search_layer` (each distance is a tiny 16-dim `blas.Ref` call, so the fork/join overhead was
judged not worth it without measurement). Deferred rather than faked; `pkg/kmeans`
parallelism in IVF/PQ is unaffected.

## What is left

- The dominant remaining cost is the scalar `blas.Ref` distance itself: `metric.l2_sq`
  allocates and zeroes a 256-float (`1 KiB`) stack chunk per call even for dim 16 before
  calling `blas.Blas.sdot`. Fixing that (persistent scratch chunk or picking the existing
  `distance_simd` kernel) is in `metric.blood`, outside this task's file scope; the SIMD path
  would also change f32 summation order and thus the graph.
- The heuristic's inner `d(c, chosen)` loop remains lazy and uncached by design (matching
  hnswlib); caching a full pairwise matrix would compute more distances than the early-exit
  loop.
- SIFT1M / GloVe benchmarks and a differential benchmark vs hnswlib / USearch are still open.

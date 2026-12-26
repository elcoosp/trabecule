# trabecule

**The first ANN index whose graph invariants are model-checked in-language** (`pkg/verify`),
**no GC, no `unsafe`, distances on BLAS (`blas.Blas`), SIMD on `std.simd`, IVF on `pkg/kmeans`.**

```blood
let idx = trabecule.Hnsw.new(dim: 384, metric: .Cosine, m: 16, ef_construction: 200)
for v in embeddings { idx.insert(v.id, v.vec)? }
let hits = idx.search(query, k: 10, ef: 64)?   // Vec<Hit { id, score }>
```

That is the whole quick-start: five lines, no effect wiring (the index provides `blas.Ref`
itself), no `unsafe`, no FFI, no garbage collector. The `dx:` test in
[hnsw_tests.blood](hnsw_tests.blood) keeps this snippet compiling.

## What ships today (v0.1.0)

| Piece | File | What it is |
| --- | --- | --- |
| HNSW | [hnsw.blood](hnsw.blood) | hnswlib algorithm on flat SoA buffers + slot arena: geometric levels, greedy descent, `ef` beam, heuristic neighbour selection with backfill, mutual links + pruning, tombstones, zero-alloc warm search, `validate()` |
| Distance | [metric.blood](metric.blood) | L2 / inner product / cosine over `blas.Blas` (`sdot`, `snrm2`) + `std.simd.f32x8` kernels |
| SQ8 | [quant.blood](quant.blood) | per-dimension affine `i8` codec (1 byte/dim, 4x smaller) + exact rerank |
| IVF | [ivf.blood](ivf.blood) | `pkg/kmeans` centroids, flat inverted lists, `nprobe` search |
| Store | [store.blood](store.blood) | `TRAB v1` snapshot, BLAKE3 content address, deterministic rebuild |
| Proofs | [verify_model_tests.blood](verify_model_tests.blood) | `pkg/verify` exhaustive proof of the link-degree invariant + caught mutant |
| PQ | [pq.blood](pq.blood) | product quantization on `pkg/kmeans`, ADC distance tables, rerank |
| Filter | [filter.blood](filter.blood) | allow-list filtered traversal, tag filter, RRF hybrid fusion, ColBERT MaxSim |
| Loaders | [loaders.blood](loaders.blood) | `pkg/gguf` f32 tensors, `pkg/arrow` float columns, mmap snapshots |
| WASM | [wasm/README.md](wasm/README.md) | 30 KB wasm32-wasip1 search probe (Node WASI exit 0) |
| Ledger | [obs.blood](obs.blood), [bench/run.blood](bench/run.blood) | typed ledger rows, percentile/recall/SLO, bench entry writing `bench/ledger.jsonl` |
| Datasets | [datasets.blood](datasets.blood) | `.fvecs` / `.ivecs` loaders for SIFT-format corpora |
| Browser demo | [web/index.html](web/index.html) | self-contained page with an embedded 59.5 KB wasm32-wasip1 HNSW search binary |

Not shipped yet, and never claimed: SIFT1M numbers, QPS parity with C++ SIMD libraries, OPQ,
parallel build. See [ROADMAP.md](ROADMAP.md) and [STATUS.md](STATUS.md).

## Use it

```sh
export PATH="$HOME/.blood/bin:$PATH"
blood pkg add github:elcoosp/trabecule@v0.1.0   # or clone and depend by path
blood test      # full suite, ~1 min native
blood check && blood lint .     # finish gate
blood test ledger_tests.blood -k ledger --show-output   # measured recall/QPS ledger
```

Manifest: `Dep { name: "trabecule", source: .Git { url: "https://github.com/elcoosp/trabecule", tag: "v0.1.0" } }`.
Requires Blood `0.0.23` and Clang 16+.

## Measured (not aspirational)

On a Mac mini (macOS arm64), 800 x 16 seeded vectors, 20 queries, k=10, `blas.Ref`:

| ef | recall@10 | QPS |
| --- | --- | --- |
| 16 | 1.000 | 3064 |
| 32 | 1.000 | 2250 |
| 64 | 1.000 | 1399 |

Raw lines: [bench/ledger.jsonl](bench/ledger.jsonl). Every claim and its evidence:
[CLAIMS.md](CLAIMS.md).

Real **siftsmall** (10k x 128, L2, M=16, efConstruction=200, 100 queries): recall@10 **1.000**
at ef 32 and above (0.987 at ef 16), build 500.9 s, `unreachable=0`
([bench/sift.md](bench/sift.md)).

Differential at recall@10 ~0.99 (2000 x 32, 100 queries, single thread): trabecule 0.991 @
2,244 QPS, hnswlib 0.994 @ 48,034 QPS, usearch 0.994 @ 46,860 QPS — the gap is the scalar
`blas.Ref` distance kernel ([bench/differential.md](bench/differential.md)).

## Design in one screen

- `vectors: Vec<f32>` row-major; `levels: Vec<u8>`; adjacency is one slot arena
  (`slot_to`, `slot_next`, `slot_free`) so pruning recycles memory instead of churning the GC.
- The visited set is a stamp array (`visits`, one `u32` per node) reused across queries.
- Heaps, neighbour scratch and ordering scratch live on the index and are cleared, not freed:
  a warm `search_into` passes `@budget(max_heap_allocs: 0)`.
- Invariants: degree `<= 2M` layer 0 / `<= M` above, level consistency, entry point at
  `max_level`, every live node reachable from the entry point. `Hnsw.validate()` checks them;
  `pkg/verify` proves the small link model and catches a mutated guard.

Full details: [ARCHITECTURE.md](ARCHITECTURE.md).

## License

MIT OR Apache-2.0. See [LICENSE-MIT](LICENSE-MIT) and [LICENSE-APACHE](LICENSE-APACHE).

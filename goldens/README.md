# Cross-host goldens

`goldens_tests.blood` pins host-independent literals so a Linux x86_64 run and this macOS arm64
run must agree bit-for-bit. It uses no clock, no filesystem and no threads for its own state
(the PQ fit uses `PoolTasks` only as the k-means provider). The HNSW graph is never compared: the
snapshot fixture stores only ids, tombstones and vectors, so an HNSW kernel change cannot move it.

Run it anywhere Blood 0.0.25 is installed:

```sh
blood pkg fetch
blood test goldens_tests.blood --show-output
```

## What is pinned

| Golden | Pinned value |
| --- | --- |
| `l2_sq` v0,v0 / v0,v1 / v0,v2 / v1,v3 | `00000000` / `00001542` / `00002941` / `00a88042` |
| `dot` v0,v0 / v0,v1 / v0,v2 / v1,v3 | `0000f041` / `0000d841` / `00009841` / `00002040` |
| `cosine_dist` v0,v0 / v0,v1 / v0,v2 / v1,v3 | `00008033` / `d881bd3e` / `c487473e` / `583a633f` |
| TRAB snapshot bytes | 155 bytes, hex in `SNAPSHOT_HEX` |
| TRAB snapshot BLAKE3 payload digest | `f551992f286caaeef56717f7e1bb475cce20eeef5230f3614a157fc70b5fa5d6` |
| `std.hash.blake3("trabecule")` | `5e6b4755814648c3dcd4cb7f8afc49baa875162bce557353d6d76d8ae74aed50` |
| `std.hash.blake3([])` | `af1349b9f5f9a1a6a0404dea36dcc9499bcb25c9adc112b7cc9a93cae41f3262` |
| Scalar8 codes (16x8, seed 5), rows 0/5/15 | see `goldens_tests.blood` |
| Pq codes (16x8, 2 subspaces, 2 bits, seed 7) | `Pq codes digest=6629194174a63d65dbb737cc42cf99578c4a854ad3a73a149e287345065b0d18` |

Distance inputs (all bit-pattern hex outputs are little-endian `f32::to_bits()`):

```
v0 = [ 1.0,  2.0,  3.0,  4.0]
v1 = [ 4.0,  6.0,  3.0,  0.5]
v2 = [-1.5,  0.25, 2.0,  3.5]
v3 = [ 0.125,-0.5, 1.25, 2.5]
```

Distances run under `provide { blas.Ref }` through `l2_sq`, `dot` and `cosine_dist`.

## Snapshot fixture

Built from `Config { dim: 4, metric: .Cosine, m: 4, ef_construction: 16, seed: 77 }`, three
inserts (`id 1 [1,2,3,4]`, `id 2 [-0.5,0.25,0,1.5]`, `id 9 [0.75,-1.25,2.5,0]`) and `remove(2)`.
`Hnsw.from_bytes(fixture).to_bytes()` must equal `fixture` and `content_hash()` must equal the
pinned digest. The fresh-build path is also asserted to serialize to the same fixture.

## Regenerating

Print the actual values with `blood test goldens_tests.blood --show-output` (the test prints the
snapshot digest, Pq codes digest and BLAKE3 digests on every run). Regenerate the fixture hex
only when the serialization format itself changes; never from a graph or a host-specific source.

## Host-2 check

See [../bench/ci.md](../bench/ci.md) for the Linux x86_64 container run of this file.

# CI and cross-host status

Recorded 2026-12-26 from `gh run list -R elcoosp/trabecule --limit 10` and
`gh run view <id> -R elcoosp/trabecule`.

## GitHub Actions runs

| Run | Branch / event | Conclusion | Notes |
| --- | --- | --- | --- |
| 51877375234 | `main` push, head `85d0ef7` | **success** | `blood (ubuntu-24.04)` success, `blood (macos-15)` success |
| 51877377612 | `v0.3.0` tag push, head `85d0ef7` | failure | `blood (ubuntu-24.04)` success; `blood (macos-15)` **cancelled** before running (no step logs) |
| 51867863352 | `main` push | success | first green after the `pkg fetch` fix |
| 51865440371 | `main` push | failure | `error: package.lock: official dependency arrow path cannot be verified against repository workspace.blood; run blood pkg fetch` |
| 51861866986 | `renovate/configure` PR | failure | same `pkg fetch` error |
| 51861854420 | `renovate/configure` push | failure | same `pkg fetch` error |
| 51861788761 | `v0.2.0` tag push | failure | same `pkg fetch` error |
| 51861788401 | `main` push | failure | same `pkg fetch` error |

No run is queued or waiting for a runner: the latest `main` run (51877375234) completed green on
both legs. The only non-success since the `pkg fetch` fix is the `v0.3.0` tag run, whose macOS
job was cancelled at 02:38 UTC while its Ubuntu job passed; that is a cancellation, not a test
failure. `ci.yml` was not changed by this work: it still installs Blood 0.0.23 (re-verified on 0.0.25), runs
`blood pkg fetch`, then `check`, `lint .`, and `test` (which picks up `goldens_tests.blood`).

## Cross-host golden run (Linux x86_64, container)

Host-1 is the macOS arm64 machine (`blood 0.0.23 (#d1b78d0b)`); host-2 is a Docker
`linux/amd64` container on the same machine:

- Base image: `ubuntu:24.04`, `--platform linux/amd64`, OrbStack `x86_64` kernel
  (`uname -a`: `Linux abfb920d85fe 7.2.12-orbstack-00394-gbecdd6130068 ... x86_64`).
- `clang` 18.1.3 (Ubuntu), `git`, and Blood installed with upstream `install.sh --version 0.0.23`
  (`blood 0.0.23 (#304e45c1, store vintage #ce5d0f30)`).
- Repo copied into the container without `.git`; commands run in `/src`:

```sh
blood pkg fetch                 # pkg: 6 verified dependencies
blood check goldens_tests.blood # ok: check
blood test goldens_tests.blood --show-output
```

Result: **pass** — `listed=0 picked=4 executed=4 passed=4 failed=0 skipped=0 refused=0`, with
the same digests as macOS arm64:

```
Scalar8 row0 col0 code=-29
Pq codes digest=6629194174a63d65dbb737cc42cf99578c4a854ad3a73a149e287345065b0d18
snapshot fixture bytes=155 digest=f551992f286caaeef56717f7e1bb475cce20eeef5230f3614a157fc70b5fa5d6
snapshot rebuilt digest=f551992f286caaeef56717f7e1bb475cce20eeef5230f3614a157fc70b5fa5d6
blake3 empty=af1349b9f5f9a1a6a0404dea36dcc9499bcb25c9adc112b7cc9a93cae41f3262 trabecule=5e6b4755814648c3dcd4cb7f8afc49baa875162bce557353d6d76d8ae74aed50
```

This closes the cross-host (Linux x86_64) golden byte-identity gap for distances, the TRAB
snapshot, Scalar8/Pq codes and the BLAKE3 seam. Native Linux x86_64 CI (run 51877375234,
`blood (ubuntu-24.04)` success) agrees with it.

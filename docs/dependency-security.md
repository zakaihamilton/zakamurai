# Transitive dependency security fixes

The production audit findings were resolved with scoped pnpm overrides. Remove each override once its parent resolves a patched version independently, and rerun the production audit and preview tests.

| Dependency      | Override                                | Advisories                                                                                                                                         |
| --------------- | --------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| minimatch       | `just-bash>minimatch` to `11.0.25`      | [GHSA-g3hv-75wg-m249](https://github.com/advisories/GHSA-g3hv-75wg-m249), [GHSA-c859-jr93-m5j4](https://github.com/advisories/GHSA-c859-jr93-m5j4) |
| fast-xml-parser | `just-bash>fast-xml-parser` to `5.12.1` | [GHSA-474x-hrwr-fgx4](https://github.com/advisories/GHSA-474x-hrwr-fgx4), [GHSA-7cfw-w2rf-f3jc](https://github.com/advisories/GHSA-7cfw-w2rf-f3jc) |
| protobufjs      | `onnxruntime-web>protobufjs` to `7.6.6` | [GHSA-vr58-973w-rrxh](https://github.com/advisories/GHSA-vr58-973w-rrxh), [GHSA-85hq-9rm8-3w8q](https://github.com/advisories/GHSA-85hq-9rm8-3w8q) |
| semver          | `7.8.5` to `7.8.6`                      | [GHSA-rfgr-cjwv-66j6](https://github.com/advisories/GHSA-rfgr-cjwv-66j6)                                                                           |

The minimatch override crosses a major version because the original release line has no patched version for the reported findings. The newer line also had subsequent advisories, so the override uses `11.0.25`. Verify shell glob behavior and browser preview builds when changing or removing it. The production audit covers the installed dependency tree and does not establish whether every advisory is reachable in the application.

# Engine documentation

[All documentation](../README.md) · [Mechanics by subsystem](mechanics/index.md#engine-law-by-subsystem)

Start with the [engine specification](mechanics/index.md), [reconstruction plan](plans/specification-plan.md) and [proposed rules](mechanics/proposals.md).

| Question                                         | Open                                                                                                                                                                                                                        |
| ------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| What is done, pending, and prioritized?          | [Port status](port-status.md)                                                                                                                                                                                               |
| How much of a specific GemRB file is ported?     | [GemRB file index](port-files.md)                                                                                                                                                                                           |
| Why do we port in this order?                    | [Roadmap](archive/full-port-roadmap.md) and [port conventions](plans/full-port-plan.md)                                                                                                                                     |
| Which remaining methods should I port next?      | [Remaining port plan](archive/remaining-port-plan.md)                                                                                                                                                                       |
| What is still missing, and in what order?        | [Remaining parts plan](remaining-parts-plan.md)                                                                                                                                                                             |
| How does a subsystem behave?                     | [Engine overview and spec index](overview.md#spec-index) and [BG2 mechanics](mechanics/index.md)                                                                                                                            |
| Where do host responsibilities begin?            | [Platform interface](platform-interface.md)                                                                                                                                                                                 |
| How do I verify a rule or cite?                  | [Reference sources](reference-sources.md) and [parity audit method](parity-recheck-plan.md)                                                                                                                                 |
| How much does the oracle's own test suite cover? | [GemRB test-suite audit](archive/audits/gemrb-test-suite-audit.md) — opt-in, 233 cases, parsers + pathfinding only                                                                                                          |
| Why was a decision made?                         | [Decision log](decisions.md) and [archive](archive/README.md)                                                                                                                                                               |
| Is this console warning already known?           | [Known & accepted issues](verification/known-issues.md) — audited boot log lines, check before re-digging                                                                                                                   |
| What did the last whole-engine audits find?      | [Round 20 quality review](archive/audits/audit-review-2026-12-08.md) and [parity wave 19](archive/audits/audit-parity-wave19-2026-12-08.md); every audit report is an `audit-*.md` file in [archive/audits](archive/audits) |
| Which verification findings are open?            | [Found issues](found-issues.md) (fixed rows move to the [archive](found-issues-archive.md))                                                                                                                                 |
| What mistakes keep recurring?                    | [Lessons learned](verification/lessons-learned.md) — check before porting or UI work                                                                                                                                        |
| Which area should I boot for a live probe?       | [Test zones](verification/test-zones.md)                                                                                                                                                                                    |
| How do I see what a CHU window draws?            | [CHU window audit harness](verification/chu-window-audit-harness.md) — renders every window record to PNG                                                                                                                   |

## JavaScript counterparts

`packages/engine/src` mirrors the oracle's `core/`, `plugins/`, and
`includes/` directories. A C++ implementation such as `core/Game.cpp`
maps to `core/Game.js`, and its header `core/Game.h` shares that same
module — JS has no separate declaration files. Both sources retain their
own ledger entry. Standalone headers map to a plain `.js` of the same
name; parser implementations and shared or split JS modules keep their
existing paths. The index links them.

Each source counterpart has a short generated header. It gives the file path relative to the pinned
GemRB checkout and shows the file's purpose, readiness, and priority wave.
Lower waves represent earlier dependencies. Named queue items have their
own P1–P3 priority in [port status](port-status.md).

Update `port-manifest.json` to change readiness, wave, or a purpose summary.
Use `portPercent` for a reviewed estimate from 1 to 99 on a partial file.
Zero and 100 follow the file status. `null` identifies a partial whose
percentage has yet to be assessed. A comment-only placeholder provides a
navigation point. Read the linked implementation when the ledger maps the
source to an existing parser or split module.

Run `npm run port:report` to refresh the report, file index, and headers.
Use `npm run port:files -- --seed` when the oracle gains a source file and
`npm run port:files -- --check` to check that the index and headers are current.

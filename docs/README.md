# GemRB.js documentation

[Project home](../README.md) · [Play locally](playing.md) · [Contributing](../CONTRIBUTING.md) · [Engine reference](engine/mechanics/index.md)

## Start here

- **Run a game.** [Open an installation](playing.md#open-an-installation), [back up a save](playing.md#keep-a-save) or [troubleshoot startup](playing.md#troubleshooting).
- **Explore the formats.** [Inspect the bundled fixture](../README.md#try-it-without-a-game), then follow a resource through [KEY and BIF archives](engine/mechanics/resources/resource-archives.md).
- **Understand the runtime.** Start with the [engine overview](engine/overview.md) and [platform boundaries](engine/platform-interface.md). Use the [engineering guide](engine/README.md) for implementation and verification.
- **Test a change.** Follow the [contributor setup](../CONTRIBUTING.md#verify-a-fresh-checkout) and the [executable examples](tests/README.md).

## Find an answer

| Question                                         | Start here                                                                                                                                                                         |
| ------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| How do I build a compatible engine from scratch? | [Reconstruction plan](engine/plans/specification-plan.md) and [subsystem index](engine/mechanics/index.md#engine-law-by-subsystem)                                                 |
| What happens during a game?                      | [Campaign walkthrough](engine/mechanics/index.md#gameplay-order) and [worked examples](engine/mechanics/verification/worked-examples.md)                                           |
| Which behavior is confirmed or proposed?         | [Evidence policy](engine/reference-sources.md), [proposal register](engine/mechanics/proposals.md) and [migration map](engine/mechanics/verification/migration-map.md)             |
| What runs today?                                 | [Generated status](engine/port-status.md), [file inventory](engine/port-files.md), [differences from GemRB](engine/beyond-gemrb.md) and [open findings](engine/found-issues.md)    |
| How do I run the specification examples?         | [Executable tests and coverage inventory](tests/README.md)                                                                                                                         |
| Where do I test a change?                        | [Verification checklist](engine/mechanics/verification/checklist.md), [test areas](engine/verification/test-zones.md) and [known diagnostics](engine/verification/known-issues.md) |
| Why was a choice made?                           | [Decision log](engine/decisions.md), [closed findings](engine/found-issues-archive.md) and [historical records](engine/archive/README.md)                                          |

## Where to put new material

- **Engine behavior** belongs in [mechanics](engine/mechanics/index.md). Choose the subsystem that owns the state change. Link to it from other chapters and add it to the subsystem index. Keep one definition of each rule.
- **Port architecture** belongs in the [overview](engine/overview.md) and [platform interface](engine/platform-interface.md). Keep generated reports and live ledgers at their established paths.
- **Implementation plans** belong in [plans](engine/plans/). Keep implementation sequencing separate from behavior. The [remaining work queue](engine/remaining-parts-plan.md) is linked by the report generator.
- **Verification tools and observations** belong in [verification](engine/verification/). Portable examples and acceptance cases belong with the [specification checks](engine/mechanics/index.md#examples-and-verification).
- **Historical material** belongs in [archive](engine/archive/README.md). Audit reports go under `docs/engine/archive/audits/` while they have open findings and rotated decision logs under [decisions](engine/archive/decisions/).

Use lowercase names separated by hyphens. Name a chapter for the subject a reader will search for, such as [attack resolution](engine/mechanics/combat/attack-resolution.md). Reserve dates and round numbers for historical records. Link to the exact section when it answers a narrower question.

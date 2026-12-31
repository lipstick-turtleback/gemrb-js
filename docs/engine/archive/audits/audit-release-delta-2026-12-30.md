# GemRB 0.9.5 to 0.9.6 review, 2026-12-30

[Release comparison](https://github.com/gemrb/gemrb/compare/v0.9.5...v0.9.6) from
b33f0e7 to bc21e5c. The previous reference cf82209 was already inside
this range. The current reference 874bf8d also includes post-release work.
Use the tags to attribute changes and the bundled source for line numbers.

## Scope

Grouped every path in `git diff --numstat v0.9.5 v0.9.6` and every non-merge
commit by paths in `git log --no-merges --name-only v0.9.5..v0.9.6`.
Of 1,136 commits, 98 were merges. A commit can touch several groups.
The path inventory is exhaustive. Behavioral comparisons below are selective.
A ledger match alone cannot establish that a recent change is present.

| Group                                | Changed paths | Non-merge commits |
| ------------------------------------ | ------------: | ----------------: |
| core                                 |           309 |               511 |
| plugins                              |           194 |               320 |
| GUIScripts                           |           212 |               207 |
| includes                             |            36 |                19 |
| unhardcoded                          |           431 |               102 |
| override                             |             1 |                 5 |
| moves between those data directories |             2 |                 — |
| tests                                |            42 |                80 |
| docs                                 |            47 |                22 |
| other, including build and packaging |           121 |                84 |

## Decisions before implementation

| Change                           | Evidence in the port                                                                       | Decision                                                                                      |
| -------------------------------- | ------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------- |
| 64a2c34                          | move-nearer.test.js explicitly expects 16 at the exit for a range of 10                    | Reset distance on redirection, retain same-area calculations.                                 |
| 8231cf7                          | ActionLinks passes the entire point to the timer                                           | Mask both axes only on the point branch.                                                      |
| 742b91d                          | Game lifts the cap, PartyReform closes without resetting it                                | Restore the configured limit on both completion paths. Keep the stale-slot check.             |
| 2a67e03                          | SpatialMonitor interprets missing control as off screen                                    | Preserve the previous occlusion state across quickload.                                       |
| 5127daa                          | SNAPLOW-1 already bounds the full portrait window                                          | Keep the local bound including footer controls.                                               |
| 577bd6f                          | Map already excludes petrification from the no-save mask                                   | Keep existing handling.                                                                       |
| 4cf52e1                          | DialogHandler lacks spoken choice tracking                                                 | Separate feature requiring session lifetime, reply styling and the optional settings control. |
| Pathfinding, drawing and effects | Existing scheduler, movement and light changes in 69b9d3e65, stacking guard in EffectQueue | Retain these implementations. Check the projectile picture against the current flight depth.  |

Native threading, build changes and the Python extension environment have no direct
drop-in equivalent in the shared JS runtime. Resource updates need per-game checks.
This review makes no blanket data replacement or claim of parity for untouched routines.

# Movement collision review · 2026-12-09

The open MV-1 finding in the [verification ledger](../../found-issues.md) covers
four remaining diagnostics in `Movable.doStep`. Comparing the collision
branch with `Movable.cpp:421–527` gives the following checklist.

| Oracle                | Finding                                                                                                                                                                                 |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Movable.cpp:421–439` | The collision helper computes the final-leg clamp and returns only the blocker. Upstream retains the clamped probe count for the near-goal trace.                                       |
| `Movable.cpp:447–479` | The one-node near-goal branches already abandon only within the requested range. Both the out-of-range and abandon traces are missing.                                                  |
| `Movable.cpp:480–497` | The mover already backs off when the bump check fails. The trace lacks the post-backoff wait and the two bump eligibility results.                                                      |
| `Movable.cpp:498–527` | The four-pixel wall check already requires a search-blocking mover outside cutscene mode to abandon. Its trace is missing the floor-position probe, radius flags and current action ID. |

Verified against the oracle: the final-leg clamp, one-node abandon predicate,
bump-to-move fall-through and wall action release agree. The earlier MV-1
write-up described the port's four-corner wall check as a different mechanic.
GemRB uses the same four samples. The floor-position radius read is diagnostic
only and belongs behind the pathfinder debug flag (`PathFinder.h:33–39`).

MV-2 surfaced when reviewing the neighboring recovery branch. The port logs
`BUMP-BACK ABANDON` after giving up on the old spot even when the actor's current
destination lies outside the cutoff and its path is kept. GemRB emits the
message only when the destination is inside the cutoff, immediately before
clearing the path (`Movable.cpp:297–306`).

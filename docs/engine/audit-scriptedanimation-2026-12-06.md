# ScriptedAnimation.js — first read (plan §7.2 item 5), 2026-12-06, r1867

`ScriptedAnimation.js` (711 lines) is the one core file **no verification wave has read**: it carries no
marker of any kind, so it was invisible to both the three-tier tracker and the prose bucket the r1858
sweep added. This is the first slice: the two methods that a symbol scan found no test naming.

| Method             | Oracle                        | Verdict                                                                                                                                                                                                                                                                                                                                                                  |
| ------------------ | ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `PrepareAnimation` | `ScriptedAnimation.cpp:54–76` | clean — the 16-orientation/`IE_VVC_FACE_FIXED` case takes the frame index as the cycle when `GetCycleCount() > i`; 5 and 9 orientations fold through `SixteenToFive`/`SixteenToNine` plus `n * (i / 16)`; anything else keeps the caller's cycle. A found cycle is rewound to frame 0, marked `gameAnimation` (paused), gets `FrameRate`, mirrors by `BlitFlags::MIRRORX | MIRRORY`from`Transparency`, and is `S_ANI_PLAYONCE`unless`loop` |
| `IncrementPhase`   | `:553–560`                    | clean — a looping sequence's sound is stopped **only** on the `P_HOLD → P_RELEASE` step, and `Phase` always advances                                                                                                                                                                                                                                                     |

Both doc-blocks now carry `verified, unit-tested
(r1867-scriptedanimation-unmentioned.test.js)` and 8 tests pin them.

## One port addition, now documented in place

`PrepareAnimation` assigns `anim.getMilliseconds = this.getMilliseconds`. Upstream's `Animation` owns no
clock; the JS `Animation` asks its owning VVC for the time, so the callback is bound where the anim is
built. It now carries a `// port addition:` comment (rule 1) at the assignment.

## Two report defects found on the way

1. **A wrapped marker did not count.** Writing the pin as
   `/** … — verified, unit-tested\n * (r1867-….test.js). */` made the tracker report _two unsupported
   markers_: the grammar allowed a wrap between the marker's words but not between `unit-tested` and the
   open paren. Fixed in `verify-status-core.mjs` (`OPEN` allows `*`-prefixed continuation) and pinned in
   `verify-status-core.test.js`. The one-line form had been used everywhere so far by luck.
2. **Files with no marker at all are outside every population.** `ScriptedAnimation.js` contributes 0 to
   the 868 mechanical ports. `unchecked 0 / reviewed 1 / verified 867` therefore says nothing about it —
   the same class of invisibility the prose bucket fixed, one level further out. Recording the scope
   honestly: the report's population is _marked_ doc-blocks, not methods. Item 5's remaining work is to
   read the file and decide, method by method, what it needs.

## Next in item 5

`updatePhase` (`:464–520`, the `goto retry` state machine), `updateDrawingState`, `draw`'s tint chain and
`loadAnimationFactory`'s cycle-type switch — each read against the file and pinned, then the whole file's
marker question settled.

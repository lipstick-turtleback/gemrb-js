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

## Second slice (r1868) — the three bodies

| Method               | Oracle     | Verdict                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| -------------------- | ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `UpdatePhase`        | `:434–505` | clean — the `P_NOTINITED` log-and-expire; the frame accumulator (`inc` only when `time - starttime >= 1000/FrameRate`, `starttime += inc*1000/FrameRate`); **`Delay` is counted in FRAMES** (`Delay -= inc`, `:456` — an easy thing to read as milliseconds); the `Duration += GameTime` shift unless `0xffffffff`; and the whole `goto retry` machine: `Phase > P_RELEASE` expire, missing entry advance, timestop freeze, explicit HOLD duration, `IE_VVC_FREEZE`, the ice-dagger fade on HOLD, live frame → false |
| `UpdateDrawingState` | `:550–568` | clean — re-orient unless `IE_VVC_FACE_FIXED` (0x8), twin recursion, `UpdatePhase` first, delayed VVC skips `UpdateSound`                                                                                                                                                                                                                                                                                                                                                                                             |
| `Draw`               | `:586–649` | clean — the `Transparency` → `BlitFlags` chain (with `NO_TIMESTOP` beating `GREYSCALE` and `NO_SEPIA` clearing `SEPIA`), the `ShaderTint` multiply done on a **copy** (C++ takes `Color tint` by value; the caller's object is untouched, `Pixels.h:120–125` leaves alpha alone), the `Pos - vp + offsets` position with `ZOffset` and the `IE_VVC_HEIGHT` lift, `NOCOVER`'s stencil clear, and the two mirror windows (`MIRRORX` needs `Orientation >= N`, `MIRRORY` the `[WNW, E)` range)                          |

20 tests (`r1868-scriptedanimation-bodies.test.js`). One test-side trap worth keeping: the same
`Animation` object serves all three phases in a fixture, so `endReached` has to be a **getter keyed on the
current phase** — a plain boolean makes onset-→hold look like a triple expiry.

## Next in item 5

`loadAnimationFactory`'s cycle-type switch (`:69–171`), `loadVVC`'s parser, `updateSound`/`stopSound`, and
the palette helpers (`getPaletteCopy`, `setFullPalette*`, `setPalette`, `alterPalette`) — then the file is
read end to end and its marker question settled for good.

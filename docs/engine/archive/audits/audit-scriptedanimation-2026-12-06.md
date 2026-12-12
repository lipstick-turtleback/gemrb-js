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

## Third slice (r1869) — LoadAnimationFactory

`:80–180`, the BAM cycle-type switch. Clean, and now pinned by 11 tests
(`r1869-scriptedanimation-factory.test.js`). The laws worth naming:

- the cycle count stops at the **first empty cycle** (`:85–88`), and `cCount >= cTypes.size()` collapses
  to 1 — which is how IWD's `FIREL.BAM` (empty cycles) does not mis-type the whole VEF;
- `gettwin` 2 rewrites a `Two` type to `One|Double` and resets itself, `gettwin` 1 forces `One|Double`;
- `Illegal` degrades to a single cycle; `Double` halves the count and strides cycles by 2 (`c <<= 1`,
  `+1` for the twin), placing by **phase** (`p *= MAX_ORIENT`);
- `Five`/`Nine` set `NumOrientations` and take `MAX_ORIENT * (type & 3)` cycles, folding through
  `SixteenToFive`/`SixteenToNine` and mirroring on X from index 5 / 9 respectively;
- the post-pass moves a missing HOLD entry from the ONSET slot, **and only then** sets `Once` on the
  onset/release slots — so an entry that was just moved into HOLD escapes `Once`. That is upstream's
  order (`:141–149`) and the reason a one-cycle VEF loops forever in the hold phase;
- `SequenceFlags = IE_VVC_BAM | IE_VVC_LOOP`; a twin call returns before spawning another twin and
  before `SetPhase(P_ONSET)`.

A port addition found and documented in place: the anims built here get `getMilliseconds` bound to the
VVC (`upstream`'s Animation has no clock) — same binding `prepareAnimation` already carried.

## Fourth slice (r1870) — the VVC parser and the seams: item 5 closed

`loadVVC` (`:191–307`), `updateSound`/`stopSound` (`:518–551`) and `getPaletteCopy`/`setFullPalette*`/
`setPalette`/`alterPalette` (`:349–383`, `:704–731`) read against the oracle. **The file is now read end to
end** (every method body), and pinned by 23 tests (`r1870-scriptedanimation-vvc.test.js`) on top of the
batch15/batch16 happy paths.

The parser laws the pins now hold:

- the `:262–266` fallback — when both `m_nLoopSequence` and `m_nEndSequence` are `<= 0` the single sequence
  becomes HOLD (`seq2 = max(seq1, 0)`, `seq1 = -1`);
- the `:267–274` 0-indexed fix-up (`SPBLDTOP.VVC`), **bounded**: `seq1`/`seq2` move together and `seq3 >= 0`
  means at most `-min(seq1, seq2)` passes. Pinned with a two-pass case (slots 0/2/4) so the loop cannot be
  "simplified" into an infinite one;
- the `:275–279` sound shuffle only fires for a LOOP VVC with **both** hold and release sounds empty, and it
  resets the onset slot;
- a failed `GetFactoryResourceAs` returns **without** `SetPhase` — the object stays `P_NOTINITED` (`:283`);
- `TranslucentShadows` is a **file-static**, set last from the dictionary (`:304`), and observable only
  through `GetPaletteCopy` → `Palette::TranslucentShadowColor` (index 1 alpha 128).

And the seam laws:

- `updateSound`'s walk (`:534–546`) skips empty sounds and terminates at `P_RELEASE`; the hold sound loops
  only when `SoundPhase == P_HOLD` **and** the VVC loops, on `SFXChannel::Hits` (18);
- a **playing** handle is re-positioned only when `Pos + offsets` actually moved (`:547–551`), and the
  spatial monitor is told in the same breath;
- `StopSound` (`:518–524`) stops and releases the handle but leaves `SoundPhase` alone;
- `SetPhase` sets `SoundPhase` only for a phase in `[P_ONSET, P_RELEASE]`, always stops the sound, and
  passes the _current_ `Phase` (not the argument) to the twin;
- the palette copy takes the **first** phase frame that has a palette and `break`s; `setFullPalette(int)`
  formats `{:.7}{}` (own name truncated to 7 chars + index); `setPalette` defaults `start` to 4 and copies
  exactly 12 `PAL16` entries.

Two findings (SA-3, SA-4) and eight stale cites are logged in
[`found-issues.md`](../../found-issues.md). With this slice §7.2 item 5 is **DONE**: every method of
`ScriptedAnimation.js` has been read against the oracle and every one carries a pin.

## Next in §7.2

Item 6 — `Projectile.js` past its entry points.

# Round r2091 — six un-swept areas: formation/follow, triggers, music, movies, animation, modal states

**Why these areas.** The integer-law sweeps (r2085–r2088) and the flow sweeps (r2089–r2090) had
covered rendering, audio channels, game/party state, magic, animation timing, text, GUI dispatch,
host adapters, pathfinding, the save round trip, dialog/journal, chargen, stores/trade, world time,
info points, keys and PST saves. `docs/engine/archive/audits/` had **no** file for party
formation/follow, script triggers, music state, movies+VVC/particles, animation stance/avatar/
paperdoll or modal states/conditions. Six read-only readers took one area each, read the mechanics
page first, then the port, then the oracle declaration **and its callers**, and proved every
candidate with a headless probe. Reports and re-runnable probes:
`grb-tmp/round5/<area>/` (gitignored, rule 16).

**Method counts.** 34 000+ driven cases across the six probes (formation 16 164, animation 7 200 +
1 824 + 28 PLT decodes, triggers 66-case perception matrix + 421-row name/flag census, VVC 248
files + ARE 3 443 records, ambient 40 ticks on a real 32-ambient area, modal 72 assertions). Real
BG2:EE data everywhere it matters; the ORACLE feature tables were loaded to settle TRG-1.

## Findings

| ID           | P   | Subsystem              | Port location                                                    | Oracle cite                                    | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| ------------ | --- | ---------------------- | ---------------------------------------------------------------- | ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| PF-1         | P2  | formation / follow     | `core/GUI/GameControl.js:1070`                                   | `GameControl.cpp:131–135`, `Actor.h:502`       | `getFormationOffset` handed out the **cached table's `Point` objects** where C++ returns `Point` by value, so `FollowObjectFormation` (`Actions.cpp:7152`) stored a table slot in `Actor::FollowOffset`; the next `FollowOffset.invalidate()` / `.x=/.y=` write (`Actions.cpp:7157,7179,7219–7220`) rewrote the engine-wide `formatio` row permanently. On the shipped formation (`BALDUR.gam formations=[6,8,1,9,5]`) member 2 then lands 20.1 px off its slot for the rest of the session. Reachable via `followobjectformation` (215), `movetoobjectfollow` (180), `protectobject` (87). |
| TRG-1        | P2  | script triggers        | `core/GameScript/StatTriggerLinks.js:763,225–238`                | `Triggers.cpp:326–329`, `globals.h:109`        | `inparty` hard-codes `InParty(…, false)`; upstream passes `core->HasFeature(GFFlags::IN_PARTY_ALLOWS_DEAD)`, which is **1 for how/iwd/iwd2/pst/bg1/pstee** (6 of 10 game types, incl. two stated targets) — a dead party member fails `InParty(Myself)` where upstream keeps it true, so their AI/dialog blocks stop. PST:EE ships 106 `inparty` rows in 34 scripts, BG:EE 3 340 rows in 90.                                                                                                                                                                                                |
| M1           | P2  | music/ambient teardown | `boot.js:8300–8309`, `core/Interface.js:1461–1467`               | `Interface.cpp:2482–2491`                      | `QuitGame` needs `music`, `ambientManager`, `musicLoop`, `gameReset` seams; boot supplies none, so quitting runs **no** audio teardown: the area track is never `HardEnd`ed, the ambient gate never closes, the abandoned area's 32 ambient sources stay allocated and keep being scheduled (audible over the main menu), and `game.reset()` never runs.                                                                                                                                                                                                                                    |
| MOVIE-1      | P3  | MVE codec              | `plugins/MVEPlayer/MVEPlayer.js:426` (`:377–384`)                | `MVEPlayer.cpp:187`, swap at `:419`            | `CopyFrame` always presents the **first half** of the two-frame back buffer while `RenderFrame` alternates halves: every frame decoded into half B is shown as half A's older content (half-rate, ghosted deltas) in both the RGB555 and RGBPAL8 paths. Classic BG2/BG1/IWD/PST and mods only — no EE install ships a `.mve` (0 of 62 574 BG2:EE resources).                                                                                                                                                                                                                                |
| PF-2         | P3  | actor command law      | `core/Scriptable/Actor.js:5903`                                  | `Actor.h:729`, `Actor.cpp:3808–3812`           | `commandActor(action, clearPath)` lost its `clearPath = true` default, so the five one-argument callers (action-bar cast/use/talk, `TriggerWalkTo`, `ConsolidatedLoot`) skip `ClearPath(true)`: a cast or talk issued mid-walk leaves the character sliding to the old destination instead of stopping where it stands.                                                                                                                                                                                                                                                                     |
| PF-3         | P4  | formation precision    | `core/GUI/GameControl.js:1087,1114,1121`                         | `GameControl.cpp:153,213`                      | The formation angle is a C `float_t` and reaches `RotatePoint` as a float sum; the port kept it in double, so `cos/sin` saw a differently rounded angle and slots moved by ±1 px (518 of 16 164 cases vs a faithful transcription; 442 of 4 464 with float32 input angles and 0 of 4 464 for a double-angle variant — the missing float step is the whole cause).                                                                                                                                                                                                                           |
| PF-4         | P4  | parameter widths       | `core/GUI/GameControl.js:1071–1073,1077`                         | `GameControl.cpp:131–134`, `GameControl.h:111` | `GetFormationOffset` takes `uint8_t pos`, so the ieDword action field narrows **before** the clamp (`260 → 4 → slot 4`, `-1 → 255 → slot 9`); the port clamped the raw number (slot 9 / `(0,0)`). `GetFormationPoint`'s `exclude` also lost its `= FormationPoints()` default. Latent: no shipped script passes >255 or omits `exclude`.                                                                                                                                                                                                                                                    |
| MOVIE-2      | P4  | movie binding          | `boot.js:6614,6319`, `plugins/GUIScript/GUIScript.js:4748`       | `GUIScript.cpp:4216–4220`                      | `GemRB.PlayMovie(resref[, flag])` lost the played-once gate **and** the `flag`: `Interface.playMovie` writes the dictionary marker, nothing reads it, so `GUIOPT`'s `GemRB.PlayMovie("CREDITS")` replays every click where upstream plays it once and answers 1.                                                                                                                                                                                                                                                                                                                            |
| MOVIE-3      | P4  | movie → window manager | `core/MoviePlayer.js:122`                                        | `MoviePlayer.cpp:100`                          | `Stop()`'s "a skipped movie must not leave a black screen" reset is dead: it reads `services.windowManager`, which no engine or host site populates, and writes `.FadeColor` where the port field is `fadeColor` — so even with the seam injected it throws instead of clearing the fade.                                                                                                                                                                                                                                                                                                   |
| M2           | P4  | GUIScript music        | `plugins/GUIScript/GUIScript.js:3632–3637`, `:4700–4770`         | `GUIScript.cpp:3841–3846`                      | `GemRB.SoftEndPL` is a silent no-op ("music is a no-op seam", stale — its siblings `HardEndPL`/`LoadMusicPL`/`UpdateVolume` are wired) and is missing from `PY_BINDINGS`, where upstream fades the track out through its exit segment (`MUSImporter.cpp:161–173`).                                                                                                                                                                                                                                                                                                                          |
| M3           | P4  | ambient reset on load  | `boot.js:8156–8296`                                              | `Interface.cpp:2604–2605`                      | Upstream stops every ambient before a load ("rarely caused crashes while loading"); the port's load body has no ambient step — the previous game's bed keeps playing under the loading screen and survives a failed load. Source-confirmed missing, audible window unproven (headless load could not complete) → recorded **open**.                                                                                                                                                                                                                                                         |
| ACTION-REG-1 | P4  | action registration    | `core/GameScript/ActionLinks.js:3693`                            | `GameScript.cpp:922`, `Actions.cpp:7163`       | `runfollow` is bound to `RunFollow`; the oracle binds it to `RunAwayFrom` (its own `RunFollow` is registered nowhere). Inert — no classic action list carries the token — so this is a **recorded deviation**, not a fix.                                                                                                                                                                                                                                                                                                                                                                   |
| AS-1         | P4  | avatar docs            | `docs/engine/mechanics/presentation/avatar-selection.md:313–319` | `CharAnimations.cpp:535–548`                   | The page calls the special-gradient-palette arm "**not ported** … unreachable"; both claims are false — `core/CharAnimations.js:1014–1029` ports all three name forms and 32 of 341 vendored `bg2ee` avatar rows carry a non-0/1 PALETTE (the six dragon palettes ship: `MDR1_GR1.BMP`…`MDR1_PU1.BMP`).                                                                                                                                                                                                                                                                                     |
| AS-2         | P4  | avatar comment         | `core/Avatars.js:61–63`                                          | `CharAnimations.cpp:2330–2352`                 | A stale "not ported … `Prefixes[0]` only" comment above `GetLREquipmentRef`, which _is_ ported and used for every equipment part — exactly the comment that invites a forked second implementation.                                                                                                                                                                                                                                                                                                                                                                                         |
| AS-3         | P4  | `GetSize()` type       | `core/CharAnimations.js:565–567,813`                             | `CharAnimations.cpp:254–258,936`               | The 2da `SIZE` is a char and `if (GetSize() == 0) continue;` skips equipment parts for a `*` row; the port stores `""` and tests `=== 0`, which never fires. 250 of 341 rows are `*`, 48 of them equipment-capable — but neither the port's nor upstream's resulting resref exists, so no visible difference was measured.                                                                                                                                                                                                                                                                  |
| PST-SAVE-5   | P3  | PST load path          | `plugins/GAMImporter/GAMImporter.js` (party loop)                | `GAMImporter.cpp:184–188`                      | The PST "weird visual range" arm was missing: the protagonist (`IE_SPECIFIC == 2`) must reset the **global** scan range to `(14 + LEVELFIGHTER) * 2` on load, or it stays at the boot default 34.                                                                                                                                                                                                                                                                                                                                                                                           |
| PST-SAVE-6   | P4  | PST envelope size      | `plugins/GAMImporter/GAMImporter.js:1471–1478`                   | `GAMImporter.cpp:645–654,1164–1171`            | The familiar block was accounted as `400 + 260` for PST where PST writes only the 260-byte bestiary. No play-visible effect (PST addresses no section after it) — the arithmetic now matches the oracle and the invariant is pinned.                                                                                                                                                                                                                                                                                                                                                        |

Dispositions in [`found-issues.md`](../../found-issues.md); the fixed rows move to
[`found-issues-archive.md`](../../found-issues-archive.md) with this round.

## Disproven candidates (evidence, so no later round re-dig them)

- **PF:** `Game.everyoneNearPoint` "dead NaN distance" (it dispatches on `.Pos`; 5 000 px actor →
  false); `formatio.2da` content (240/240 cells vs the vendored text); party order/slot assignment
  (== `GameControl.cpp:2405–2452`, dead member keeps its index — upstream has no alive filter);
  `Map.resolveEntrance` facing spread (63 real entrances, 0 mismatches); follow re-path jitter (0
  WalkTo in 10 ticks while walking); `LeaderOf`; `Actor::Stop` on group move; the fresh-game
  formation seed (documented).
- **TRG:** `Game::GetPC(slot, onlyAlive)` (the C++ `size_t --slot` walk never re-enters, so
  `PCs[slot]`-if-alive == the port); the `numinparty*`/`calendarday*` alias closures (identical
  bodies); trigger-name coverage (421 rows, 0 missing); TF flags (421/421); `TRIGGER` enum 68/68;
  `XP/XPGT/XPLT` signedness (`(unsigned)` on both sides); `NumCreaturesInArea`/`ObjectCount`
  (they exist only as `NumCreature*` → `GetObjectCount`, verified identical).
- **MUSIC:** ambient retriggering per tick (1 enqueue / 1 load over 40 ticks); MUS→ACM/OGG index
  (723 entries, 0 missing); ACM decode (byte-identical to ffmpeg on 4/6 tracks, identical output on
  the other two); volume applied twice; `StopMusic` leaving the channel busy; combat music not
  restoring the area track; malformed MUS looping. Two **upstream quirks** are preserved on purpose
  and are not findings: case-sensitive `IsCurrentPlayList` and `OGGReader`'s frame/sample cap.
- **MOVIE:** `AreaAnimation.Draw` mutating the caller's tint (the only caller builds a fresh
  `Color`); `NoShadow` taking the lightmap (upstream does the same); VVC/ARE sequence selection
  (248/250 VVCs, 3 443 ARE records); `PrepareAnimation` stealing factory frames; `updateSound`;
  MVE/BIK/VLC chunk and pitch arithmetic.
- **ANIM:** stance/facing suffix laws (1 824 comparisons, 0 mismatches); the `Anims` fill/MIRRORX
  table (7 200 checks); the paperdoll palette law; the PLT decoder (2 293 760 bytes, 0 diffs);
  `SIZE *` paperdoll fallback; cycle bounds; polymorph restore.
- **MODAL:** the whole area. 104/104 state constants, 6/6 `modal.2da` packs (32 rows), 51 oracle
  state-writing effect functions → 59/59 registered handlers, 27/27 `SetModal` call sites, 44 + 28
  behavioural assertions, and every clearing event (death, leave, rest, ClearActions,
  Talk/Defend/Pick/Disarm, doors, containers, unhide, ResetState) — no divergence.

## Verified clean, do not re-audit

- **Party formation/follow:** `GetFormationPoint` structure, `DrawFormation`/`DrawTargetReticles`,
  `InitFormation`, `MakeSelection`/`SelectionRect`, the `0 - = 7 8 9` selection keys,
  `Game.selectActor`/`Map.selectActors`/`swapPCs`/`reversePCs`, `Movable.stop/clearPath/addWayPoint`,
  `Actor.setLeader`, `moveNearerTo`.
- **Triggers:** all 34 in-scope rows without a pin marker read against their bodies, plus every
  helper: `See/Detect/LOS/InView`, `Range`, `Heard/Detected/HitBy` (both event sides), `Dead/Die`,
  `StateCheck`, `CheckStat*`, `HP*`, `Alignment/Class/Kit/Race/…`, `Reaction*`, `Global*`,
  `Time*`/`Schedule`, `AreaCheck*`, `HasItem*`, `NearLocation*`, and the getter seams
  (`ValidTarget`, `IsInvisibleTo`, `GetVisualRange`, `GetActiveClass`).
- **Music:** `MusicMgr`, `MUSImporter` (13 methods), `MusicLoop`, `Ambient`/`AmbientMgr` (20 methods),
  `SoundMgr.GetLengthMs`, `AudioSettings`, `PlaybackConfig`, `BufferCache`, `ACMReader`, and every
  music caller (`Map.playAreaSong`, `Game.changeSong`, the four `StartSong`-family actions, the
  GUIScript bindings).
- **Movies/particles:** the VVC corpus (248 accepted, 243 advance), the ARE animation corpus
  (3 443 records, 0 draw throws), particle bounds (5 paths × 200 ticks; `addParticles(1e9)` stops at
  the first full slot in 0.17 ms), `VEFObject`, `MoviePlayer`'s play loop/overlay/timer.
- **Animation:** all 19 `Add*Suffix` laws, the avatar census (7 040 stance×facing requests, every
  miss upstream's own law), PLT decode, paperdoll palette.
- **Modal states/conditions:** as above — treat as settled.

## The law this round adds

Two P2s are **shape** bugs, not arithmetic: a C++ function that returns a value type (`Point`,
`Color`) hands the caller its **own** copy, and the callee may mutate what it is handed. Returning a
cached object from a JS accessor silently makes every caller share engine state. This is the same
class as RND-1 (`Color Map::GetLighting` by value) and is now stated on
[`mechanics/world/movement-and-pathfinding.md`](../../mechanics/world/movement-and-pathfinding.md).

The third P2 is the other recurring class: a **feature flag replaced by a constant** — `inparty`
called with `false` where upstream passes `HasFeature(IN_PARTY_ALLOWS_DEAD)`.

# Code review wave 15 — the port after the wave-14 fix wave (2026-12-06)

A fresh review round on the current tree (`85294108`, r1758b), run the day after the wave-14
parity ledger was drained. Its centre of gravity is different from waves 13/14: those asked
"what is missing?" against the oracle; this round asks **"is what we just wrote correct?"** — a
5 336-line fix diff landed across 75 files in r1749–r1758 and nothing has re-read it.

Per AGENTS.md rule 20 the report exists before any fix: §5 is filled from the six slice reports
under [`audit-code-review-wave15-2026-12-06/`](audit-code-review-wave15-2026-12-06), and fixes
start only after the rows are written down.

## 1. Verdict

**39 rows: 0 P0 · 0 P1 · 8 P2 · 31 P3.** The wave-14 fixes held up — every ARE-writer, V9.1,
`AdjustPSTFlags`, shift-cast, `PerformSelectedAction`, `Font` metrics and `hasFeat`-split hunk the
self-review re-read is correct — but the round found **three live laws that are dead on a string
argument** (`EffectQueue`'s two feat arms and its signed accumulator), **two silent resource paths**
(the log sink reports success over a refusal, speech swallows a rejection), **one unbounded retry
buffer** (the sink it just fixed), **one counter that survives `clear()`** (the cache budget after a
reboot), and **four host stand-ins** in `apps/game` that act before the engine sees the event.

Wave-14's `performAttack` blind spot (its §9 item 1) is now **read**: 340 lines limb-for-limb
against `Actor.cpp:7353–7668` — clean. The wave-13/14 pins also got a mechanical check they never
had: replayed against the pre-fix tree (`7abb769a`, `grb-tmp/w15-pre`), 8 of the 12 wave-14 test
files hard-fail there; the other four (`r1754-wave14-b6`) are _record_ pins for a documented
deviation, and a mutation of the law they name turns them red (see §5.2).

Nothing here is a shipping blocker (0 P0/P1): the P2s are wrong in IWD2/PST rules, a refused log
write, a reboot-only cache bug and four host-input leaks.

## 2. Method

Six parallel reviewers on disjoint scopes, each reading the port against the cited GemRB C++
(oracle `_blobs_/gemrb-master/gemrb/` @ `cf82209`, read-only). Every reviewer was told to:

- read `AGENTS.md`, [`lessons-learned.md`](../../verification/lessons-learned.md) and
  [`known-issues.md`](../../verification/known-issues.md) first (accepted log lines are not findings);
- work from wave-14's own blind-spot list (§9 of
  [`audit-parity-wave14-2026-12-05.md`](audit-parity-wave14-2026-12-05.md)), not from §6's
  verified-clean list;
- open the exact oracle lines a comment cites and compare field offsets, signedness, defaults,
  branch order, loop bounds and failure paths;
- not edit anything: one report file per slice, no source changes in this phase.

## 3. Slices

| Slice | Scope                                                                                                                                                                             | Report                                                                               |
| ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| 1     | **Diff self-review** — the whole wave-14 fix diff (`git diff 7abb769a..HEAD`): did the fixes break anything, and does each new test actually fail on the pre-fix code?            | [01-diff-self-review.md](audit-code-review-wave15-2026-12-06/01-diff-self-review.md) |
| 2     | **Actor / effects / opcodes** — `Actor.js` (starting with `performAttack`, wave-14 §9 item 1), `EffectQueue.js`, `Spellbook.js`, `PCStatStruct.js`, the FX/IWD/PST opcode plugins | [02-actor-effects.md](audit-code-review-wave15-2026-12-06/02-actor-effects.md)       |
| 3     | **Map / render / importers** — `Map.js`, `TileMap.js`, `Video/AreaView.js`, the ARE/WED/TIS/BAM/CRE plugins, draw order                                                           | [03-map-render.md](audit-code-review-wave15-2026-12-06/03-map-render.md)             |
| 4     | **GUI / input / host** — `core/GUI/**`, `plugins/GUIScript`, `GUIScripts/*.js`, `apps/game`                                                                                       | [04-gui-input.md](audit-code-review-wave15-2026-12-06/04-gui-input.md)               |
| 5     | **Script layer** — `core/GameScript/**` (actions, triggers, objects, links, GSUtils), `Scriptable` dispatch, `DialogHandler`                                                      | [05-script-layer.md](audit-code-review-wave15-2026-12-06/05-script-layer.md)         |
| 6     | **Boot / I/O / media** — `boot.js`, `Interface.js`, streams, VFS, `memory-fs`, `MoviePlayer`, audio + `WAVReader`/`NullSound`, `platform-node`/`platform-web`                     | [06-boot-io.md](audit-code-review-wave15-2026-12-06/06-boot-io.md)                   |

## 4. Gate baseline (before any fix)

| Gate                                     | Result                                                              |
| ---------------------------------------- | ------------------------------------------------------------------- |
| `npm test` (rule-22 guard, `--limit 4G`) | 6 055 passed / 0 failed / 211 skipped; peak tree RSS 2.37 GiB       |
| `npm run check`                          | exit 0 — purity 0/0, 17 500 cites, no stale cites, literals matched |
| `npm run build:web`                      | exit 0 (403 MiB peak)                                               |

## 5. Findings

Batch order is the fix order. `Slice` points at the per-slice report that carries the long evidence;
`✓` marks rows I re-verified myself against the oracle or by probe before recording them.

### B1 — laws that are dead on a string/unsigned argument (P2)

| #        | Sev | Kind | Port                       | What (oracle)                                                                                                                                                                                                                                                | Pin                                                               | Slice |
| -------- | --- | ---- | -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------- | ----- |
| W15-01 ✓ | P2  | BUG  | `core/EffectQueue.js:1516` | IWD2 improved evasion asks `hasFeat("ImprovedEvasion")` — a string where `HasFeat(Feat::ImprovedEvasion)` takes enum 31, so the half-damage arm never runs (`EffectQueue.cpp:1071`)                                                                          | `checkSaves` with feat bit 31 set + `iwd2fx`, `Parameter1` halved | 02    |
| W15-02 ✓ | P2  | BUG  | `core/EffectQueue.js:1397` | the 3ed magic-resistance arm asks `getFeat("SpellPenetration")`; `getFeat` answers 0 for a string, so spell penetration never raises the caster check (`EffectQueue.cpp:973`)                                                                                | caster with feat 64 → `check === level + roll + 2`                | 02    |
| W15-03 ✓ | P2  | BUG  | `core/EffectQueue.js:1532` | `bonusForParam2` sums the unsigned `Parameter1` into an `int` (`sum += fx.Parameter1`), where upstream's `int sum += ieDword` wraps; a −10 modifier contributes +4294967286 (`EffectQueue.cpp:1942–1952`); the sibling `maxParam1:1549` already sign-extends | `Parameter1=0xfffffff6` sums to −10                               | 02    |

### B2 — silent failures and a cache budget that never resets (P2/P3)

| #        | Sev | Kind           | Port                                                                                                  | What (oracle)                                                                                                                                                                                                                                                                                                 | Pin                                                            | Slice |
| -------- | --- | -------------- | ----------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- | ----- |
| W15-04 ✓ | P2  | SILENT-FAILURE | `core/System/VFS.js:381–390`                                                                          | `appendFileSync` calls the adapter and `return true` regardless, so a refusal that returns `false` (the platform contract) tells the log sink the chunk landed and the session's `GemRB.log` is dropped with no line (`Logging.cpp:98–118`)                                                                   | refusing adapter → chunk stays pending + one WARNING           | 01    |
| W15-05 ✓ | P2  | SILENT-FAILURE | `boot.js:2749–2750`                                                                                   | `resolveSpeech` turns a rejected `getBytes` into `null` and returns with no line, indistinguishable from "no speech sound" (`ResourceManager.cpp:176–182` logs the refusal)                                                                                                                                   | rejecting scheduler → one WARNING naming the ref               | 06    |
| W15-06 ✓ | P2  | BUG            | `core/Streams/FileCache.js:39,47–50,149–155`                                                          | `cacheBytes` (the 1 GiB budget) is never reset when `cacheDirectory.clear()` empties the map (`boot.js:2111` on every reboot, ~14 test sites), so a stale total evicts every other file and `openCacheFile` starts answering `null` (`FileCache.cpp:24–43`)                                                   | two boots through `clear()` keep the budget honest             | 06    |
| W15-07   | P3  | SILENT-FAILURE | `plugins/GUIScript/GUIScript.js:4306–4314`                                                            | the alias wrapper is `svc[impl]?.(...)`: an unresolved seam turns a Python entry point into a no-op returning `undefined` with no line — now multiplied by the 67 new aliases                                                                                                                                 | `installPythonBindings` logs each unresolved `impl`            | 01    |
| W15-08   | P3  | SILENT-FAILURE | `packages/platform-node/src/filesystem.js:220–226` (+ `platform-web/src/cache-filesystem.js:217–219`) | `isDirectorySync`'s bare `catch { return false; }` hides `EACCES`/`EIO` while every sibling seam logs through the injected hook (rule 12)                                                                                                                                                                     | log unless `ENOENT`                                            | 06    |
| W15-09   | P3  | SILENT-FAILURE | `core/Map.js:2337`                                                                                    | the fog block early-returns with no line when a bitmap or the renderer is missing, though the size guard two lines below logs (`Map.cpp:1159–1170`, `:193–194`)                                                                                                                                               | one warning naming the missing bitmap                          | 03    |
| W15-10   | P3  | SILENT-FAILURE | `core/Map.js:2332,2188,2244` + `core/TileOverlay.js:57`                                               | engine-owned collaborators are called optionally (`game.drawWeather?.()`, `applyGlobalTint?.()`, `game?.getGlobalTint?.()`), where upstream calls them unconditionally (`Map.cpp:1153`, `:1004`, `:1064`; `TileOverlay.cpp:29–34`): all resolve today, so latent, but a missing seam becomes a silent no-draw | call them directly (a stub that lacks them throws in the test) | 03    |

### B3 — host stand-ins and a second clock in `apps/game` (P2/P3)

| #        | Sev | Kind      | Port                                           | What (oracle)                                                                                                                                                                                                                                                        | Pin                                      | Slice |
| -------- | --- | --------- | ---------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- | ----- |
| W15-11 ✓ | P2  | HOST-LEAK | `apps/game/main.js:2148–2152`                  | the host eats plain `l` for its own log console and returns before `dispatchEngine`, so the authored `Quick Load=L` → `GUILOAD/QuickLoadPressed` never fires on the canvas/pixi hosts; it is the only branch there without the `hudCanvas` gate its comment promises | router test: engine receives `0x6c`      | 04    |
| W15-12   | P3  | HOST-LEAK | `apps/game/main.js:1042`                       | edge scroll is disabled by writing `gc.edgeScrollOffset = -1e7` into the engine control instead of the config value upstream reads (`GameControl.cpp:1683`, default 5 at `InterfaceConfig.h:79`)                                                                     | set the config, not the control          | 04    |
| W15-13   | P3  | HOST-LEAK | `apps/game/main.js:2115–2119`                  | the host invents F1–F12 → action-bar buttons and consumes them before the engine; `KeyMap.cpp:30` keeps f1–f12 reserved/unmappable, so no upstream path owns them                                                                                                    | record as a declared convenience or drop | 04    |
| W15-14   | P3  | BUG       | `apps/game/main.js:1887` + `Interface.js:4465` | the host frame advances the global colour cycle from `Date.now()` on top of the engine tick's `getMilliseconds()` advance — the two-clock/two-writer recurrence lessons-learned §3 warns about (`Interface.cpp:1052,1058`)                                           | frozen clock → the cycle advances once   | 06    |

### B4 — writer, render mask and a duplicated removal law (P3)

| #        | Sev | Kind            | Port                                         | What (oracle)                                                                                                                                                                                                                                                                         | Pin                                      | Slice |
| -------- | --- | --------------- | -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- | ----- |
| W15-15 ✓ | P3  | BUG             | `plugins/AREImporter/AREFormat.js:1090`      | wave-14's S3-04 made `EntrancesOffset` unconditionally live, but the _value_ is `EntrancesCount ? headersize : 0` (`AREImporter.cpp:1786–1788`); the new pin asserts the divergence                                                                                                   | empty area → `entrancesOffset === 0`     | 03    |
| W15-16 ✓ | P3  | BUG             | `core/Video/AreaView.js:363,368,422`         | the S5-11 feature gate reached the blend only: the animated-water contract still hard-codes `cell.secondary` (the pre-fix law for BG1/IWD/PST, `TileOverlay.cpp:88–92`) and carries no `:75` half-trans alpha                                                                         | `layeredWater=false` → mask `indices[0]` | 03    |
| W15-17   | P3  | MISSING-FEATURE | `plugins/AREImporter/AREFormat.js:1064,1389` | the PST `AUTOMAP_INI` map-note record is 532 B (`AREImporter.cpp:1796`, `:2376–2399`) but read and written as the 52-byte BG2 record, so a PST area with notes cannot round-trip                                                                                                      | PST-only: stride from the flag           | 03    |
| W15-18 ✓ | P3  | BUG             | `core/EffectQueue.js:977`                    | wave-14 added `removeAllEffectsOfSpell`, a second first-half-only port of `RemoveAllEffects(const ResRef&)`; the complete one is `removeAllEffectsBySource` (`:903`), and the new comment calls the undo walk "NOT ported yet" (`EffectQueue.cpp:1421–1471`) — rule 11 + a false cite | one implementation; PST soak calls it    | 02    |

### B5 — contracts, deviations and the movie stop signal (P3)

| #      | Sev | Kind                   | Port                                       | What (oracle)                                                                                                                                                                                                                 | Pin                                      | Slice  |
| ------ | --- | ---------------------- | ------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- | ------ |
| W15-19 | P3  | DEVIATION-UNDOCUMENTED | `core/MoviePlayer.js:242–256`              | `swapMovieBuffer` stops only on `false`, where upstream stops on `SwapBuffers(0) != GEM_OK` (`MoviePlayer.cpp:91`, `Video.cpp:145`), so a `-1`/`undefined` driver answer keeps the movie looping                              | seam returning `-1` stops the loop       | 01, 06 |
| W15-20 | P3  | DEVIATION-UNDOCUMENTED | `core/Interface.js:2509–2510`              | the `CustomFonts` mount omits `addSource`'s `isPlainDirectory` flag, so upstream's "Empty directory given" refusal (`ResourceManager.cpp:80–92`) never runs; the r1757 recorder drops the 5th argument so its pin cannot fail | pass `true`; recorder asserts it         | 06     |
| W15-21 | P3  | DEVIATION-UNDOCUMENTED | `boot.js:2749,2352,2369,2732`              | every sound-by-resref seam asks for `.wav` only, where `GetResourceHolder<SoundMgr>` walks the ACM/OGG/WAV descriptors (`Playback.cpp:195`), so `.acm`/`.ogg`-only sounds read as missing                                     | try the registered extensions            | 06     |
| W15-22 | P3  | DEVIATION-UNDOCUMENTED | `core/GUI/TextSystem/Font.js:51–55`        | the r1755 note records the pitch deviation but not `srcSize.h -= -blitPoint.y * glyph.size.w` (pixels) vs the port's `srcH -= srcRow` (rows), so a negative origin with w>1 draws where upstream skips (`Font.cpp:31–42`)     | name both limbs; pin the clip            | 01, 04 |
| W15-23 | P3  | BUG                    | `core/GameScript/ActionLinks.js:6819–6825` | `takeitemlistpartynum`'s fallback clones the caller's object where upstream builds a blank `Action` carrying only the table default (`Actions.cpp:4850–4857`)                                                                 | emptied party takes the default item     | 05     |
| W15-24 | P3  | GAP                    | `core/GameScript/GameScript.js:442–462`    | `evaluateTrigger` omits `Trigger::Evaluate`'s per-trigger trace and the name lookup it does unconditionally (`GameScript.cpp:2088`), so `TRIGGERS` debug output is unportable                                                 | capture trace under `DebugMode.TRIGGERS` | 05     |

### B6 — stale cites, false comments and a ledger that names deleted packages (P2/P3)

| #        | Sev | Kind  | Port                                                                              | What (oracle)                                                                                                                                                                                                                                     | Pin                                                    | Slice |
| -------- | --- | ----- | --------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ | ----- |
| W15-33 ✓ | P2  | STALE | `port-manifest.json`, `port-manifest.unverified.json`                             | 93 `target` mentions name `packages/sim`/`packages/core` — `_archive_/sim` and a deleted package — across 89 entries still marked `in-progress`/`ported`, so the active queue and the generated report describe work that cannot be done (rule 7) | a gate: every manifest `target` path exists            | own   |
| W15-25 ✓ | P3  | STALE | `boot.js:3953`, `core/GUI/GameControl.js:227`, `test/r1755-wave14-b6b.test.js:89` | three cites say `InterfaceConfig.h:81` for `EdgeScrollOffset = 5`; `:79` is that field, `:81` is `Width = 640`                                                                                                                                    | fix the three cites + add the anchor to the cite table | 01    |
| W15-26 ✓ | P3  | STALE | `core/GUI/WindowManager.js:628` (+ `:316`, `:593`)                                | `DrawTooltip` cited `531–585` ends at `:586`; `DrawWindowFrame` `588–618` ends at `:617` — the S5-10 class, invisible to the range-fits checker                                                                                                   | assert the cited end is the closing brace              | 04    |
| W15-27   | P3  | STALE | `core/Scriptable/Actor.js:7911`                                                   | `performAttack`'s doc cites `Actor.cpp:7353–7550` while the body runs to `:7668`, hiding the last 120 oracle lines                                                                                                                                | cite `7353–7668`                                       | 02    |
| W15-28 ✓ | P3  | STALE | `GUIScripts/GUISTORE.js:133–137`                                                  | the wave-14 comment says "Exported as `openStoreInfoWindow`"; the function is `infoWindow` and no such symbol exists                                                                                                                              | rename the sentence                                    | 04    |
| W15-29   | P3  | STALE | `core/GameScript/{Actions,Triggers,Objects}.js:5–6` + manifest                    | the redirect stubs and their manifest targets say the behaviour moved to `ScriptLinks.js`, while the action table is `ActionLinks.js` and the trigger table `StatTriggerLinks.js`                                                                 | fix the generator/targets                              | 05    |
| W15-30   | P3  | STALE | `core/GameScript/GameScript.js:193`                                               | the wave-14 hunk inserted `fillCoreSeams`'s doc block after the pre-existing class comment, orphaning it so line 193 documents nothing                                                                                                            | move it above `ScriptRuntime`                          | 05    |
| W15-31   | P3  | STALE | `plugins/AREImporter/AREFormat.js:67–76`                                          | the six `Door.h` flag constants are re-declared locally though `core/Scriptable/Door.js:38–45` owns them, and the neighbouring comment still names the archived `sim/doors.js` and a wrong line (`:827`→`:845`)                                   | import from `Door.js`                                  | 03    |
| W15-32   | P3  | STALE | `core/Interface.js:749`                                                           | `setIniResdata` lost its caller when boot switched to `initAudioResdata`, yet its comment presents it as the canonical writer (`Interface.cpp:1130`)                                                                                              | amend or delete                                        | 01    |
| W15-34 ✓ | P3  | STALE | `core/TileMap.js:113`                                                             | `addInfoPoint`'s third parameter is the _outline_ (`ip->BBox = outline->BBox`, `TileMap.cpp:265`) but is named `services`                                                                                                                         | rename                                                 | own   |

### B7 — pins that cannot fail (P3)

| #        | Sev | Kind     | Port                                             | What                                                                                                                                                                          | Pin                               | Slice |
| -------- | --- | -------- | ------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------- | ----- |
| W15-35 ✓ | P3  | TEST-GAP | `test/r1750-wave14-b3.test.js:124–133`           | the case titled "… **logs** the unreachable controls" never captures a log; the body passes on the pre-fix player (my pre-fix run: this file's only passing case is that one) | capture and assert the warning    | 01    |
| W15-36   | P3  | TEST-GAP | `test/r1575-actor-updanimationid.test.js:73–120` | the diff deletes the only successful `derived=true` case, leaving `derived ? GetSafeStat : GetBase` and its guard unpinned (`Actor.cpp:11531`)                                | restore it                        | 01    |
| W15-37   | P3  | TEST-GAP | `test/r1749-wave14-b2-bindings.test.js:56–66`    | the alias test greps all of `boot.js`, so a seam that exists only in an unrelated literal passes; the real check is EE-gated and skipped by default                           | scope-aware scan as the fast half | 04    |
| W15-38   | P3  | TEST-GAP | `core/EffectQueue.js:1397,1516`                  | neither feat arm is reachable through any test: `iwd2fx` is not in `EffectQueue.svc()`'s defaults — which is why W15-01/02 survived                                           | add both with W15-01/02           | 02    |

### B8 — rule-21 bound (P3)

| #        | Sev | Kind     | Port                | What                                                                                                                                                                                                    | Pin                                               | Slice |
| -------- | --- | -------- | ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- | ----- |
| W15-39 ✓ | P3  | LOOP-OOM | `boot.js:1987–2018` | the log sink's retry buffer has no cap: on a host that never appends, every flush re-queues the whole session and logs a WARNING per call — the row that replaced a growing string with a growing array | two 200×8 KiB floods stay at the cap, one warning | 01    |

### 5.1 What the six reviewers read clean (do not re-dig)

`Actor.performAttack` whole (340 lines, `Actor.cpp:7353–7668`); the wave-14 ARE-writer/V9.1/
`AdjustPSTFlags`/`FixIWD2DoorFlags` hunks; `PROImporter` field for field; the `BAMImporter`/
`CREImporter`/`CYCL` decode; `Map::Draw` order and `TileOverlay`'s blend law (**applied** by
`overlayCellBlend`, but see W15-16); `WindowManager`'s `DrawWindows`/`DrawMouse`/`DrawCursor`/
`DrawTooltip`/`DrawWindowFrame` bodies and focus/keyboard routing; `GameControl`'s input law and the
S5-01/S5-07/S5-08/S5-09 fixes; `Font`'s atlas/segment/kerning law; all 70 `PY_BINDINGS` aliases;
`bg2/Start2.py` line by line; `GUISTORE.InfoWindow`; the shift-cast index; `hasFeat`/`getFeat` split
(other than W15-01/02); the `Rest` bound; `FXOpcodes`' logged fallbacks; every renumbered
`Spellbook.h`/`PCStatStruct.cpp` cite; the r1757 `lastGameUpdate` hand-off (correct and pinned);
and the ACS/BCS link tables.

### 5.2 Method caveat and the pin replay

Replaying the twelve wave-14 test files against the pre-fix tree (`grb-tmp/w15-pre`, `7abb769a`):
**11 of 12 fail there, one passes 4/4.** Four fail at _import_ because the fix introduced the very
export under test (`fillCoreSeams`, `openLogFileSink`, `infoWindow`, `overlayCellBlend`) — honest,
but an import failure is not a behavioural proof, so those rows lean on the assertions the file
also carries. The seven that run and fail: b2-bindings 0/1, b3 1 pass/3 fail, s6-01 0/1, are-writer
0/6, b6b 1/7, b8b 4/2, cite-pins 2/2. The one that passes everywhere is `r1754-wave14-b6` (4/4):
its rows were **records** of already-correct behaviour (a documented zero-fill deviation, a search
state that was already reused, a table size that was already right), so it is a _record pin, not a
regression pin_ — mutating the law it names still turns it red. That distinction is now stated in
the archive instead of being implied. W15-35 is the one case the replay caught as a real gap: b3's
only pre-fix-green case is the one titled "… logs …", whose body never captures a log.

I also re-ran two mechanical sweeps over `packages/engine/src` that the slices could not cover by
reading: **0 silent `catch` blocks** (all 31 catch sites log through `Log`/`logTo`/`logger`), and
**17 unbounded loop constructs, all with a progress argument** (parser EOF breaks, `getNextTrap`'s
`i++`, `TextSpan`'s shrink/jump, `PVRZ`'s one-shot inflate). Both are recorded as clean.

## 6. What this round verified clean

See §5.1 (subsystem level) and §5.2 (the two mechanical sweeps). Nothing in §6 needs a re-read in
wave 16; the entries are there so the next round spends its budget where the risk is.

## 7. Fix order

| Batch                | Rows                                                   | Why here                                                                                                   |
| -------------------- | ------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------- |
| **B1 live laws**     | W15-01, W15-02, W15-03                                 | three one-line fixes that make IWD2/PST rules fire; each gets its missing test (W15-38) and an oracle cite |
| **B2 silent/limits** | W15-04, W15-05, W15-06, W15-07, W15-08, W15-09, W15-39 | rule 12 and rule 21; the log sink and the cache budget are the two that persist state across a run         |
| **B3 host leaks**    | W15-11, W15-12, W15-13, W15-14                         | the engine must own the law (rules 13/14); the `l` leak is player-visible on the primary host              |
| **B4 writer/render** | W15-15, W15-16, W15-18, W15-17                         | byte-level and draw-level parity, then the PST-only record size                                            |
| **B5 contracts**     | W15-19, W15-20, W15-21, W15-22, W15-23, W15-24         | close the remaining silent/short-cut paths                                                                 |
| **B6 records**       | W15-25 … W15-34 (incl. the manifest sweep W15-33)      | rule 1/7 truthfulness; W15-33 adds a gate so a deleted package cannot linger again                         |
| **B7 pins**          | W15-35, W15-36, W15-37 (+ W15-38 in B1)                | make B1/B3 stay fixed                                                                                      |

## 8. Artifacts

- Per-slice reports: [`audit-code-review-wave15-2026-12-06/`](audit-code-review-wave15-2026-12-06)
  (`01` diff self-review, `02` actor/effects, `03` map/render, `04` GUI/input, `05` script layer,
  `06` boot/IO/media).
- Pre-fix replay tree: `grb-tmp/w15-pre` (detached at `7abb769a`, gitignored).
- Parked subagent patch: `grb-tmp/w15-agent-patch.diff` (the one reviewer that edited source
  despite the read-only brief; its VFS fix is reviewed and re-implemented deliberately in B2).
- Ledger: `docs/engine/found-issues.md` wave-15 section (rows W15-01 … W15-39).

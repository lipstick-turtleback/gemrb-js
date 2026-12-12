# Whole-engine validation pass (2026-12-04, wave 12)

Owner goal: validate the whole ported engine, write the report, fix what it finds,
implement what is missing and polish 1:1 parity. This file is the rule-20 record: it was
written **before** any fix landed. Fix status is appended in § "Outcome" at the end of the
round; the per-row ledger lives in [`found-issues.md`](../../found-issues.md) /
[`found-issues-archive.md`](../../found-issues-archive.md).

Cites are relative to `_blobs_/gemrb-master/gemrb/`.

## Scope and method

The engine (`packages/engine/src`, 438 files) has been audited eleven times before (waves
4–11, the 2026-12-02 truthfulness sweep, the 2026-12-03 quality and gap sweeps). Re-reading
those modules line by line would mostly re-confirm verified code. This pass therefore has
three parts:

1. **Coverage gap.** Every engine file was cross-referenced against every audit report,
   ledger and archive. Files over 150 lines that **no** audit names were read
   function-by-function against the oracle. A sample of the least-audited large files was
   also re-read.
2. **Whole-engine mechanical checks.** Scripted censuses that cover all 438 files at once,
   aimed at the failure classes recorded in [`lessons-learned.md`](../../verification/lessons-learned.md):
   unwired DI stubs, silent `catch` blocks, unbounded loops, RNG/clock bypasses, host
   vocabulary, stale cites and missing upstream method names.
3. **Gate truth.** A full `npm test` baseline (memory-guarded, BG2:EE data) before any
   change, plus a re-check of every row still open in the found-issues ledger.

## Baseline

`npm test` (BG2:EE real data, 4 GiB tree guard): **5798 passed, 1 failed, 212 skipped**;
peak tree RSS 1.75 GiB. The failure is V12-1 below. It is a stale test, not an engine
regression.

## Part 1 — files no audit had named

| File                                         | Oracle                                                                                                     | Result                                                                                                                                                                                                                   |
| -------------------------------------------- | ---------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `core/GameScript/Targets.js` (183)           | `GameScript/Targets.cpp` (140)                                                                             | clean: cursor box reproduces `erase` iterator semantics; sorted insert, GLOBAL/ANY refusal, `FilterObjectRect` empty-rect early-out all match                                                                            |
| `core/GameScript/Matching.js` (512, re-read) | `GameScript/Matching.cpp` (772)                                                                            | clean: `EvaluateObject`, `DoObjectFiltering`, `DoObjectChecks` (incl. Protection:Creature with `GetActiveClass`), `GetScriptableFromObject`, `MatchActor`, all Xth*/Closest* filters, IWD2 MC_SEENPARTY NAND; V12-4 only |
| `core/GameScript/DialogLinks.js` (190)       | `Actions.cpp:2045–2340,3661,6705`; `Triggers.cpp:259–298,1347–1388,3191–3346`; `GameScript.cpp` flag table | clean: every BD_* flag set and every AF_* action flag matches; trigger fall-backs (`scr ?: Sender`) match                                                                                                                |
| `core/BucketPriorityQueue.js` (244)          | `BucketPriorityQueue.h`                                                                                    | clean: bucket shift/count, chunk pool, generation stamps, Detach's move-last-into-hole, Pop's copy-before-detach                                                                                                         |
| `includes/opcode_params.js` (283)            | `includes/opcode_params.h`                                                                                 | clean, **mechanically**: all 174 `#define`s compared by script, 0 mismatches, 0 extras                                                                                                                                   |
| `core/ScriptEngine.js` (185)                 | `ScriptEngine.{h,cpp}`                                                                                     | registry clean; V12-3 (silent unwired host seams)                                                                                                                                                                        |
| `GUIScripts/GUICG2.js` (233)                 | `GUIScripts/bg2/GUICG2.py`                                                                                 | clean: EE button shift/creation, MULTI skip, clsrcreq gate, MAGESCHOOL=5, SetClass XP ladder (TOB/BGT/CA), per-class levels                                                                                              |
| `GUIScripts/GUICG22.js` (285)                | `GUIScripts/bg2/GUICG22.py`                                                                                | clean: 11th button + scrollbar thresholds, RaceAllowsKit fallback, mage-school `-21` hack, EE `KITIDS` vs `UNUSABLE`                                                                                                     |
| `GUIScripts/GUICG4.js` (343)                 | `GUIScripts/GUICG4.py`                                                                                     | clean for BG2: CalcLimits, the 75-point reroll, Ctrl+8, store/recall, +/− bounds. BG1/IWD1 branches are logged refusals (later targets). The inner reroll has no bound, exactly as upstream (note N-2)                   |
| `plugins/SDLAudio/SDLAudio.js` (526)         | `plugins/SDLAudio/SDLAudio.cpp` (437)                                                                      | clean: channel request/reserve, volume math, spatial angle/distance, Feed's convert + ring fill, StreamCallback, LoadSound CVT. Upstream's inverted-looking `Disposable()` return is kept verbatim on purpose            |

## Part 2 — whole-engine mechanical checks

| Check                                                                                                            | Result                                                                                                                                                                                                                                                                                                                                      |
| ---------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run check:purity` (rule 14)                                                                                 | 0 errors, 0 host-vocabulary warnings in 438 files                                                                                                                                                                                                                                                                                           |
| `npm run check:cites`                                                                                            | 16 237 cites, none stale                                                                                                                                                                                                                                                                                                                    |
| `npm run port:methods`                                                                                           | 1073/1073 upstream method names present in the 22 class-based partial files                                                                                                                                                                                                                                                                 |
| **Stub census** (the INV-1/INV-2 class): every `key: () => 0/null/false/{}/…` default, checked against `boot.js` | 61 distinct stub keys; 15 never named in `boot.js`. Each one was traced. On the BG2 path every consumed one is either wired by another route (`fxctx.*` assignments, a direct method on the actor) or redundant behind a real check (`hasEffectWithParamPair` after `hasOpcodeWithParamPair`). The unwired remainder is PST/IWD-only (N-1). |
| **Silent-`catch` census** (rule 12)                                                                              | 18 `catch` bodies without an obvious log keyword; 17 log through `logTo`/`logger.*`. One really swallows: V12-2                                                                                                                                                                                                                             |
| **Unbounded-loop census** (rule 21)                                                                              | 17 `while (true)`/`for (;;)`. Each one has a progress argument: stream EOF, counter to a `% 1000` boundary (terminates for negatives too, at −1000), the `MAX_ACTIONS_PER_TICK` cap, packet `streamPos` advance, one-shot decompression guard, the deliberate unsigned wrap of `fx_generate_wish`                                           |
| RNG / clock bypass                                                                                               | no `Math.random`; every `Date.now()` is an injectable default for the time seam (boot installs the host clock)                                                                                                                                                                                                                              |

## Findings

**Totals: 5 new rows (0 P0, 0 P1, 1 P2, 4 P3) + 4 re-checked open rows.**

### V12-1 (P2, gate truthfulness) — a stale HUD test made `npm test` red

- **Test:** `apps/game/hud-entergame.test.js:433–448`.
- **Oracle:** `GUIScripts/GUIRECCommon.py:236–258`. The script list loop calls
  `GemRB.SetToken("script", name)` on each row it scans, so the matched row name is the
  token when `GetString(desc)` resolves `<script>`.
- **Divergence:** the port does exactly that (`GUIRECCommon.js:360`), so the aGen row
  reads "… enemies. (aGen).". The test computed its expectation with the token unset
  ("… ()."), so it pinned the wrong text.
- **Direction:** set the token in the test before computing the expected description.

### V12-2 (P3, rule 12) — `ov_open` swallows the decoder's exception

- **Port:** `plugins/OGGReader/vorbisfile.js:52–58`.
- **Divergence:** a throw from `stbVorbisOpenMemory` becomes `OV_ENOTVORBIS` with the
  message discarded. `OggReader` then raises "Couldn't initialize vorbis!" with no cause.
- **Direction:** log the caught error (resource bytes length + message) before returning
  the OV code. Upstream's libvorbisfile has no exception path, so this is a marked
  port addition.

### V12-3 (P3, rule 12) — `ScriptEngine` host seams answer silently when unwired

- **Port:** `core/ScriptEngine.js` `init` / `loadScript` / `execString` / `runFunction`.
- **Divergence:** with no host scripting service each returns `false` / an empty
  `Parameter` and logs nothing. That is the stub shape the 2026-12-03 sweep called a
  silently skipped law.
- **Direction:** log once per missing seam (`ScriptEngine`, which call, which
  module/function), and keep the return value.

### V12-4 (P3, rule 12) — `Matching.getAllActors` returns an empty list silently for a map-less sender

- **Port:** `core/GameScript/Matching.js:291–296`.
- **Oracle:** `Matching.cpp:261–278` dereferences `Sender->GetCurrentArea()` without a
  check. A global ActionOverride sender has no map (the oracle's own comment at :145–147).
- **Divergence:** the port's empty list is the right non-crashing answer, but it is silent.
- **Direction:** log a warning naming the sender, as a marked port addition.

### V12-5 (P3, = ledger row 12) — BG1 load slots lack the chapter-title prefix

- **Port:** `GUIScripts/GUILOAD.js:190`.
- **Oracle:** `GUILOAD.py:75–78` (`IsBG1`: `GetString(16202 + CHAPTER0) + ". " + date`).
- **Direction:** thread a date formatter through `bindLoadWindow`, using the same law
  `GUISAVE.saveTime` already has for BG1, and pin it. BG2:EE output is unchanged.

### Re-checked open ledger rows

- **Row 7 (Font kerning):** the row's premise is wrong. The in-word kerning is a
  **deliberate, recorded deviation** (decisions.md 2026-12-02, "StringSize kerning
  matches RenderLine"). It fixed a measured BG2:EE TTF tooltip mis-wrap ("Circus
  Worker"), and "inert" is false because EE uses kerned TTF fonts. Close the row as an
  accepted deviation. Rule 13 prefers upstream's law even where upstream mis-wraps, so
  the owner may still choose to revert it; that is flagged as decision D-1 below.
- **Row 8 (drawWindows per-frame work, O(n²) dirty walk):** disproven as a defect. The
  walk is `View.cpp:106–119,162–185` verbatim (upstream's own FIXME included), nothing is
  retained across frames, and re-deriving the screen is the recorded host-resize seam.
- **Row 11 (MWinBG GUIW08 fallback):** re-read against `MessageWindow.py:85–122`. The
  port's retry, the `tries` reset and the second-miss refusal mirror upstream, where
  upstream raises `RuntimeError` and the port logs. The residual symptom is the classic
  demo lacking the art, which is data. It needs a demo-data probe to settle, so it
  stays open with that note.
- **Row 13 (Window dispatch):** the deviation was removed and pinned
  (`gui-control-window.test.js`), and the symptom is disproven. This is a fixed row
  still sitting in the open file, so archive it.

### V12-6 (P3, ledger truthfulness) — `port:report` rewrote six hand-corrected port headers

Found while regenerating the report in this round (after the findings above were
written), and recorded here before any change.

- **Where:** `scripts/port-files.mjs` regenerates every `// GemRB port metadata` header
  from the ledger. Earlier rounds corrected six headers by hand without updating the
  ledger, so the generator undid them: CharAnimations, DataFileMgr, DialogFlags,
  ResourceMgr, PNGImporter and WAVReader.
- **Per file:**
  - **DataFileMgr / ResourceMgr:** the manifest `purpose` strings still named the deleted
    `@grb/core` package. Fix them in the manifest, so the generated header is correct.
  - **CharAnimations:** the ledger still books `CharAnimations.cpp` at 97% partial, and
    nothing records the last 3% closed. The generated "97% (partial) / 100% (verified)"
    is the ledger truth (rule 7), so accept it.
  - **PNGImporter / WAVReader:** the hand-added readiness prose duplicates the ledger
    notes, so accept the generated line.
  - **DialogFlags:** **open.** r1674 corrected the header to "GameControlDefs.h:9–17,
    100% (verified)". The ledger has no home for that: the split target cites
    `GameControl.h` (60% partial), and `GameControlDefs.h` is booked as a bodyless
    `seam` targeting an 8-line stub. Either source gives a false header. This needs a
    ledger-structure decision: give `GameControlDefs.h` the DialogFlags target, or
    allow a split target to own a readiness. The committed header is kept.

### Notes (no defect)

- **N-1:** PST/IWD-only seams are unwired on purpose until those games are targets:
  `PSTOpcodes` fade colours / `randWord` / `playScreenAction`, and `IniSpawn` (Map
  already logs "no host spawn.ini seam"). They belong to the P2/P3 queue items for
  IWD2/PST, not to the BG2:EE gate.
- **N-2:** `GUICG4` RollPress's inner `while (v < Minimum || v > Maximum)` has no bound
  when a table pushes `Minimum` above `18 + Add`. Upstream has the same loop with no
  bound, and rule 21 says not to invent one. Shipped BG2/EE tables never hit it.

### Decision for the owner

- **D-1:** keep the 2026-12-02 StringSize kerning deviation (correct EE tooltip wraps),
  or restore `Font.cpp:589`'s `lineW > 0` law and accept upstream's own mis-wrap
  (strict rule 13)? This pass keeps the recorded decision.

## Outcome

- **V12-1 … V12-5 fixed (r1708).** Pins: `packages/engine/test/r1708-validation-pins.test.js`
  (V12-2…V12-5) and `apps/game/hud-entergame.test.js` (V12-1). Archive rows 91–95.
- **V12-6:** DataFileMgr/ResourceMgr purposes fixed in the manifest. `CharAnimations.cpp`
  is re-booked as 100% verified, which r1674's W10-SCR-7 audit established and pinned;
  the 97% booking was the stale side, and the first full run caught it through that pin.
  The report moves to 299 faithful files and 95.6% realistic coverage. PNGImporter /
  WAVReader take the generated readiness line. **DialogFlags stays open as row 96**:
  its committed header is restored after each report run until the ledger gets a home
  for the `GameControlDefs.h` block.
- Rows 7, 8, 12 and 13 are closed and archived; row 11 stays open (classic-demo probe).
- `decisions.md` is back under the rule-7 size: 13 845 lines moved verbatim into three
  dated archives, with links re-pointed.
- **Gate:** `npm test` (BG2:EE) 5803 passed / 0 failed / 212 skipped, peak tree RSS
  1.75 GiB. The first final run also failed `mem-guard.test.js` "worker-shaped
  grandchildren" once under full-suite load; it passed alone and on the clean rerun.
  `npm run check` and `npm run build:web` are green.

## Second pass (same round, after the first outcome)

The first outcome left rows 11, 15 and 96 open, a recorded deviation (D-1) and the
PST/IWD seams as notes. This pass worked those down and widened the whole-engine checks.
Each finding below was recorded here before it landed; all are pinned in
`r1708-validation-pins.test.js`, `fxopcodes.test.js` or `font-render.test.js`.

### New whole-engine checks

| Check                                                                                                                                        | Result                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| -------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Every numeric `#define` in the oracle** (1 896 names across `core/`, `includes/`, `plugins/`) vs the same name defined in the port         | 1 104 port definitions compared, **0 real mismatches**. The two remaining hits are a qualified-name ternary and FXOpcodes' file-local `STONE_GRADIENT 14` (Actor.cpp's own is 93, as the port has). One name collision found: PLTImporter's private PAL-overlay `OVERLAY_COUNT = 5` (port-only format) is renamed `PAL_OVERLAY_COUNT`                                                                                                                                                                                                  |
| **Optional calls to a name defined nowhere** (`obj.name?.(…)` whose method exists in no engine/host module, so the call always does nothing) | 46 found and every one triaged. The defects are V12-10…V12-17 below. The rest are classified: logged legacy fallbacks (Container/Door/Highlightable `displayMsg`), C++-cased aliases with camelCase fallbacks (Spell.js), documented headless fallbacks (`pickpocketBase`, `getSelectedPC`, `createActor`), unused full-init factories in Interface.js that throw upstream-style when absent, debug flags, and PST/IWD-only seams (`openIni`, `listSoundFolder` for SoundFolders=1 games, `addBonusSpellsIWD2`, PST rest-error window) |

### Findings and fixes

- **V12-6 closed (row 96):** `GameControlDefs.h` now has one home,
  `core/GUI/GameControlDefs.js`, holding all four blocks: DF_* `:9–17`, SK `:20–23`,
  ScreenFlags `:27–33` and TargetMode `:37–44`. The scattered `core/DialogFlags.js`
  is deleted (20 importers repointed), GameControl.js's second, partial DF object is
  folded in (GameControl re-exports), and the ledger books the header as a verified
  port. `port-files --check` now reports 0 headers to resynchronize.
- **Row 11 closed (pinned):** on the classic demo's measured MOS inventory (it ships
  `guwbtp28/38` and `guiwdmb8`, no GUIW10 art) a GUIW10 pane falls back and is backed
  by the GUIW08 backgrounds. The quoted "no message window" line no longer exists.
- **Row 15 (P1):** the "extra 640×480 window id 0 at (192,144)" is `guils:0`/`LOADWIN`,
  the authored loading screen that `LoadScreen.py` shows centred during the load, so it
  is upstream behaviour. Live stack after boot: OPTWIN @0, PORTWIN @944, ACTWIN, MSGWIN
  and the console, each exactly once. See the round's outcome for the in-play check.
- **V12-7 (P2):** `IWDOpcodes` and `PSTOpcodes` copy `fxctx` at registration, and 15
  IWD + 16 PST seams were missing from it. r1456 had put the IWD ones on `fxServices`
  (the per-queue services), which the handlers never see. So every IWD/PST
  summon/unsummon, IWD targeting check, dictionary toggle, PST tint/flash, overlay,
  random placement and Speak-with-Dead ran on a `() => 0/null/{}` stub. Fix:
  `fxServices`' canonical implementations are handed over key by key; the PST-only
  seams (WindowManager FadeColor, GlobalTimer fades, RAND<ieWord>, ScreenAction audio,
  GetScriptedAnimation/VEFObject, SetVariable, hour_sec) are wired to their engine
  homes.
- **V12-8 (P2):** `EffectQueue.createEffect` resolved only object refs, so a name string
  became the opcode (`fx.Opcode = "Curse"`). IWD and PST both pass names. A string is now
  the EffectRef overload, as in `createEffectCopy`.
- **D-1 resolved toward 1:1 (rule 13):** `Font.stringSize` again kerns only once
  `lineW > 0`, against `string[i-1]` whatever it is, with `ieWord` wraps
  (`Font.cpp:590–601`). The 2026-12-02 in-word deviation is retired; GemRB shows the same
  EE tooltip wrap. A crisper wrap can return later as an override at a seam.
- **V12-10 (P2, BG2-live):** stoneskin (opcodes 0xDA and 0x13A) passed the _string_
  `"fullstone"` to `setLockedPalette` and skipped SetGradient's `IE_COLORS` writes.
  Upstream calls FXOpcodes' own `SetGradient(target, fullstone)` with gradient **14**
  (`FXOpcodes.cpp:860–874`). Sanctuary passed `"fullwhite"` where upstream passes 7×71
  (`:4993–5007`). And `Actor.setLockedPalette` called `anims.LockPalette?.()`, a method
  that does not exist, so **no palette ever locked**: petrified and frozen actors never
  turned to stone or ice, despite a "verified r1332" marker.
- **V12-11 (P3):** IniSpawn read the detail level through `Map.Get?.()`, which is always
  undefined, so the level was always 0. Now `Map.get`.
- **V12-12 (P2, BG2-live):** `Actor.learnSpell` called a `displayLearnSpell` seam defined
  nowhere, so "gained spell / ability / song" (`HCStrings::GotSpell/GotAbility/GotSong`
  with the `SPECIALABILITYNAME` token, `Actor.cpp:6448–6468`) never showed. It also read
  the book mask from a nonexistent svc seam instead of the actor's own GetBookMask.
- **V12-13 (P2, BG2-live):** MenuWindow shaded the mage/priest buttons through an
  unsupplied `svc.cantUseSpellbook`, so they were never shaded for classes without a
  book. It now calls `GUICommon.cantUseSpellbookWindow` (`MenuWindow.py:240,248`).
- **V12-14 (P2, BG2-live):** the right-hand store (a bag opened inside a shop) lived as a
  local of the shopping pane. GetPC's shopper reset (`GUISTORE.py:1003`) and
  CloseStoreWindow (`:117–121`) could not close it, so a bag stayed open across a change
  of shopper and was never saved when the shop closed. Now it is the module-level
  `rhstore` with `loadRighthandStore` / `closeRighthandStore` (`GUIScript.cpp:100,
6677–6710`).
- **V12-15 (P3):** WorldMapControl's area alias read a `getGameData` seam nothing
  supplies. It now uses the control's GameData (`WorldMapControl.cpp:35`).
- **V12-16 (P3, rule 12):** ParseBCS and CHUImporter error lines called `stream.tell?.()`;
  the DataStream accessor is `getPos()`, so the offset always printed "?".
- **V12-17 (P3, rule 13):** four level-up/dual-class scripts called `svc.repaint?.()`, a
  host redraw hook from the archived DOM harness with no upstream counterpart. Removed;
  the controls mark themselves dirty.

### Second-pass outcome

- **Fixed and pinned:** rows 96, 11 and 97–106 (V12-6…V12-17); D-1 resolved toward 1:1.
- **Still open:** row 15 (P1). The extra window is explained (authored loading screen) and
  the pane stack is single, but the in-play visual check after the AR0602 opening could not
  finish: in the background preview pane the cutscene ran at about 1 fps.
- **Gate:** `npm test` (BG2:EE) **5813 passed / 0 failed / 212 skipped**, peak tree RSS
  1.99 GiB; `npm run check` and `npm run build:web` green. `npm run test:data` (classic
  demo): 6013 passed, 7 failed. All seven were re-run against a clean `HEAD` (work set aside
  with a tagged stash, restored by SHA and verified byte-identical) and fail the same way
  there, so they **predate this round**: boot-scripts PickPockets gold, fx-message-seam
  StateHeld markup, gui-options autopause, r1462 teardown timeout, r1476 FloatText
  registry, tlk-override save strings, and the mem-guard "worker-shaped grandchildren"
  timing flake.
- **Tooling note:** `port-files --check` always reports "file index is stale" after
  `port:report`, because prettier reformats the generated `port-files.md`. Header checks
  pass.

## Third pass — the classic-demo suite

`npm run test:data` (rule 8, before a final commit) reported 7 failures. Re-run on a clean
`HEAD` they fail identically, so they predate this round, but they are this goal's issues
too. Each was diagnosed against the oracle before it was changed:

| Test                                                             | Root cause                                                                                                                                                                                                                                                                                                                                                                                                                            | Side that was wrong                                                                                                                             |
| ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `r1462-handleflags-teardown` (file killed at 2.7 GiB)            | **Engine.** With BG2's always-present Game, `QF_ENTERGAME` takes `:858–884`. The port's `runEnterGame` _returned early_ when the host had no `enterGame` hook, skipping the unconditional gamewin attach (`:877–881`), so the control was registered but detached and the window hidden. The resulting failing `assert.equal(getGameControl(), null)` made node render the whole engine graph: the OOM was Lesson 43, hiding the bug. | engine (fixed) + test (scalars; QUITGAME and ENTERGAME pinned separately; `gc.window` containment, since `Window.subViews` never lists content) |
| `boot-scripts` Thieving/PickPockets (cursor 164 = GRAY\|STEALTH) | The headless control was never attached to a window, so `OnGlobalMouseMove`'s `!window` gate (`GameControl.cpp:1672`, faithful since r1694e) dropped every mouse position; the viewport was boot's unsized 0x7fff default.                                                                                                                                                                                                            | test harness (attach + size, as a host does)                                                                                                    |
| `r1476-display-limbs` FloatText (`null.fn`)                      | FloatText is a ToB/EE opcode; the SoA demo's `effects.ids` has no such name.                                                                                                                                                                                                                                                                                                                                                          | test data choice (moved to BG2:EE)                                                                                                              |
| `fx-message-seam` StateHeld                                      | Upstream prints `DisplayConstantStringName` through `DisplayFormatName` (`DisplayMessage.cpp:23`): `NAME - text` markup, never the bare text.                                                                                                                                                                                                                                                                                         | test (pins the format)                                                                                                                          |
| `tlk-override` broken TOH                                        | `OpenAux` closes the previous table first and a failed `Init` leaves none (`TLKImporter.cpp:62–70`); the test pinned the pre-r1705 contract.                                                                                                                                                                                                                                                                                          | test                                                                                                                                            |
| `gui-options` damage line                                        | Classic BG2 has no `DamageDetail1` and this hit has no damager, so `Actor.cpp:4642–4648` prints via `DisplayStringName`; EE takes the detailed branch.                                                                                                                                                                                                                                                                                | test (branch-aware)                                                                                                                             |
| `scripts/mem-guard.test.js` "worker-shaped grandchildren"        | Timing flake under full-suite load; passes alone and on rerun.                                                                                                                                                                                                                                                                                                                                                                        | none (noted)                                                                                                                                    |

## Final gate (end of round r1708)

- `npm test` (BG2:EE, memory-guarded): **5814 passed / 0 failed / 211 skipped**, peak tree RSS
  2.16 GiB.
- `npm run test:data` (classic demo + EE): **6025 passed / 0 failed**, peak 3.71 GiB.
- `npm run check` (biome, prettier, engine purity, annotated literals, oracle cites) and
  `npm run build:web`: green.
- Open after this round: **row 15** (P1). The extra window is explained as the authored
  loading screen and the pane stack is single, but the in-play visual check after the
  AR0602 opening still needs a foreground browser run.

## Fourth pass — the remaining open items

- **Row 15 verified in play and closed.** In an unthrottled headless Chromium, 121 s past
  the AR0602 opening, the HUD shows exactly one PORTWIN (944,0, 80×768), one OPTWIN, the
  message window, the action bar and the dialogue continue window. The extra 640×480 window
  was the authored loading screen (`guils:0`).
- **IWD2 AddBonusSpells** (`Actor.cpp:2721–2733`) is ported in place of a seam defined
  nowhere: each levelled class adds bonus spells to its book from its classskills `CASTING`
  stat. Pinned.
- **SetSoundFolder** (`Actor.cpp:9190–9214`) runs on the ported `DirectoryIterator`,
  `EndsWithFilter("01")` (extension ignored, `FileFilters.h:29–50`) and the Directories flag.
  It used an unsupplied `listSoundFolder` seam with a raw `endsWith("01")` that no
  extension-bearing name could match. GemRB's own law lists directories only; the port keeps
  it.
- **IniSpawn is wired.** `Map.loadIniSpawn` is engine code again (`Map.cpp:2809–2817`: script
  name under RESDATA_INI, else the WED ref), and boot supplies the IniSpawn services (INI
  read, variables, object count, creatures, MoveBetweenAreasCore, ChangeMap, RunFunction).
  `InitialSpawn()` now runs unconditionally at the end of a successful load (`:119`); it had
  sat behind an opt-in nothing set.
- **PST rest-error window** (`MenuWindow.py:321–329`): window 25 of the window pack, message
  label, button 1403 to close, gray modal.
- **1:1 cleanups from the dead-call scan.** Spell.js and AREImporter called C++-cased
  aliases with camelCase fallbacks; they now call the port's methods, and the test fakes use
  the real names. The legacy `displayMsg`/`displayRoll` host fallbacks in
  Container/Door/Highlightable are removed (rule 13); a missing `displaymsg` is an ERROR
  log.
- **Dead-call scan after the pass:** 46 → 30. The remainder is classified: unused
  full-init factories in Interface.js that throw upstream-style, documented headless
  fallbacks (`getSelectedPC`, `pickpocketBase`, `createActor`), debug flags, and
  WorldMapControl's `getGameData` with its GameData fallback.

### Fourth-pass gate

- `npm test` (BG2:EE): **5817 passed / 0 failed / 211 skipped**, peak 2.19 GiB.
- `npm run test:data`: killed by the 4 GiB guard at concurrency 4 (peak 4.05 GiB), and the
  previous commit `d9f2e761` is killed the same way today. The same command at
  `--test-concurrency=3` under the same 4 GiB guard: **6028 passed / 0 failed**, peak
  3.51 GiB. The headroom is open as row 114 (retention in the demo boot tests).
- `npm run check` and `npm run build:web`: green.

## Fifth pass — memory headroom (row 114) and whole-engine coverage

### Row 114: the previous boot's graph stayed alive

A heap snapshot after a dropped demo boot (`grb-tmp/probe-snap.mjs`, aggregated by
constructor) showed the whole area graph still alive: 1.18 M `Color` objects (66 MB), Sprite2D,
Palette, Tile and Animation objects, plus 108 MB of native pixel buffers. Retainer paths:

1. `Interface.js` `gameHolder` (core->game) → Game → area → TileMap → overlays → tiles.
2. `Interface.js` `textCursorSource`, a boot closure capturing the old `game`.
3. `boot.js` `activeResourceCache`: the previous boot's cache, whose closures reach its Game.
   It was released only midway through the next boot.

GemRB deletes the old `core` before constructing a new one, and `~Interface`
(`Interface.cpp:676–699`) frees every member. The port now has `destroyInterface()`, which
returns all ~60 Interface module stores to their constructed state and runs the audio
driver's destructor (`~SDLAudioBackend`, which shuts down ChannelManager's process statics).
`bootEngine` calls it, and releases the old resource cache, as its first statements. A first
version reset stores _after_ boot had installed its config and plugins, and dropped the
audio driver without its destructor; both were caught by `r1464-cheat-keys` and
`ee-real-data` and fixed. The probe's heap snapshot needed a 2.5 GB parse heap (rule 19,
one-off audit, recorded in decisions.md).

Result: `npm run test:data` at the default **4 workers** passes, **6029/0**, peak 3.92 GiB.
It was killed at 4.05 GiB before. The margin is still thin. The largest remaining retained
cost is structural: palettes hold one JS `Color` object per entry (56 bytes) where upstream
packs 4-byte values. That is noted as a follow-up, not changed here.

### Whole-engine evidence table

Every one of the 437 engine files was classified by evidence: named in an audit, ledger or spec
document, and/or imported by a test. Before this pass: 278 audited and tested, 12 tested only,
69 audited only, **78 with neither**. Of the 78, 55 are 9-line header-only modules for
replaced or host-seam upstream files (BIK/MVE players, fmt, Python glue, OpenAL, SDL1.2/GL
paths, NullSound): nothing to validate. The other **23 were read against the oracle in this
pass**:

| Module                                                            | Oracle                        | Verdict                                                                               |
| ----------------------------------------------------------------- | ----------------------------- | ------------------------------------------------------------------------------------- |
| `core/CircularBuffer.js`                                          | `includes/CircularBuffer.h`   | faithful; pinned                                                                      |
| `core/OccupancyBitmap.js`                                         | `core/OccupancyBitmap.h`      | faithful (ClearRange's documented l3 drop kept); pinned                               |
| `core/System/swab.js`                                             | `core/System/swab.cpp`        | faithful; pinned                                                                      |
| `core/Strings/UTF8Comparison.js`                                  | `UTF8Comparison.cpp`          | faithful (upstream's `\|` masks kept); pinned                                         |
| `core/EnumIndex.js`                                               | `core/EnumIndex.h`            | clamp/iterator law kept; pinned                                                       |
| `core/Strings/StringMap.js`, `StringView.js`                      | `StringMap.h`, `StringView.h` | faithful; pinned                                                                      |
| `core/TypeID.js`, `ResourceDesc.js`, `ImageFactory.js`            | headers                       | faithful; pinned                                                                      |
| `core/ArchiveImporter.js`, `Compressor.js`, `PalettedImageMgr.js` | pure-virtual interfaces       | refuse unimplemented calls; pinned                                                    |
| `core/Resource.js`                                                | `core/Resource.h`             | one-line re-export of ImporterBase                                                    |
| `GUIScripts/CharGen6.js`                                          | `bg2/CharGen6.py`             | faithful (priest learn loop uses bonus=0 like upstream)                               |
| `GUIScripts/CharGen7.js`, `CharGen8.js`, `CharGen9.js`            | `bg2/CharGen7–9.py`           | faithful (DisplayOverview)                                                            |
| `GUIScripts/GUICG7.js`                                            | `bg2/GUICG7.py`               | **fixed**: a KITIDS value of 0 was replaced by 0x4000; upstream substitutes only `-1` |
| `GUIScripts/GUICG10.js`                                           | `bg2/GUICG10.py`              | faithful                                                                              |
| `GUIScripts/GUICG15.js`                                           | `bg2/GUICG15.py`              | faithful                                                                              |
| `GUIScripts/GUICG23.js`                                           | `bg2/GUICG23.py`              | faithful                                                                              |
| `GUIScripts/GUICG24.js`                                           | `bg2/GUICG24.py`              | faithful                                                                              |
| `GUIScripts/ExportFile.js`                                        | `GUIScripts/ExportFile.py`    | faithful; BG1 path a logged refusal (later target)                                    |

After this pass every engine file with code has audit or test evidence. Together with the
mechanical whole-engine checks (purity, stale cites, method census, stub census, silent
catch, unbounded loops, RNG/clock, numeric `#define`s, optional calls to undefined names),
the validation covers the whole engine. What it does not claim is a fresh line-by-line
re-read of the 278 files earlier audit waves already read and tested.

## Sixth pass — fresh re-read of previously audited code, starting with the effect gate

A fresh read, independent of earlier waves' verdicts, starting with the code every spell, item
and opcode goes through:

- **`EffectQueue::ApplyEffect`** (`EffectQueue.cpp:1127–1284`), branch by branch: timing
  preparation (pst ticks, `SF_SIMPLIFIED_DURATION` 0x40), delay types, the targetless
  guard, tobex `SF_LIMIT_EFFECT_STACKING` 0x800000, and the result switch all match.
  **One defect:** the first-apply opcode text went out through a host string seam as bare
  text. Upstream calls `displaymsg->DisplayStringName(ed.Strref, GUIColors::WHITE, target,
STRING_FLAGS::SOUND)` (`:1243`), the speaker-prefixed white line with the string's sound.
  Fixed: EffectQueue calls `displayStringName` with upstream's arguments and boot routes it to
  `displaymsg.displayStringNameRef`. Pinned.
- **`CheckResistances`** (`:1078–1115`): probability, level, pst antimagic (`STATE_ANTIMAGIC`
  0x10000000), `SS_ANTIMAGIC`, opcode immunity, magic resistance with the
  `Sequencer:Activate` exemption, then saves. Clean.

The rest of the 278 already-audited files is not re-read yet. This pass shows the method
still turns up real defects in audited code, so the remaining subsystems are worth the same
treatment (see the closing note in the round summary).

- **`Actor::Damage`** (`Actor.cpp:4296–4569`), branch by branch: REALLYDIED / avatar-removal /
  DNJ_BIRD guards, the modtype switch with its 32-bit wraps, Eye of the Mage, Mirror Image,
  the difficulty modifier keyed on the hitter's EA, Tortoise Shell, resistances and feedback,
  chunking limits, the stunning-damage sleep (`State:Helpless`, 2 rounds + 15 s per hp below
  1), the EE cap/drain flags, innocent reputation (`CLASS_INNOCENT` 155), the trigger pair,
  morale thresholds (including upstream's `chp + damage` ratio), drains, the HP write, the
  `SS_AWAKE` stun cure (`State:Stun`), cleave and the damage-animation levels. **Clean.**
  A suspicion that the actor's cached services froze the CFGCache difficulty modifiers was
  **disproven**: `Actor.svc()` refreshes those four fields from CFGCache on every call
  (`Actor.js:3016–3019`). The trial getter change was reverted; nothing changed.
- **`GameScript::ExecuteAction`** (`GameScript.cpp:2234–2316`) with `CheckSleepException` /
  `CheckDeadException` (`:2208–2232`): override routing, the Player2–6 error exemption, the
  unknown-action NoAction fallback, the `AF_ALIVE` + `IF_STOPATTACK` abort and the
  blocking/immediate release. **Clean.** The port's `ACTION_DEFERRED` return is the
  documented host wait for uncached destinations.

# Review round 20 — slice 04: progression (chargen · XP/level-up · dual-class · dialogue · journal · reputation)

Auditor: progression slice. Tree: `truthfulness-sweep` @ `6fd42a80` (r2207, clean). Oracle:
`_blobs_/gemrb-master/gemrb/` (read-only). Real data: `_blobs_/Baldur's Gate II Enhanced Edition`.
Review only: no engine/test/doc source was changed; the probes below live in `grb-tmp/review20/progression/`.

## Verdict (5 lines)

1. The slice holds up under execution: the authored Imoen10 dialogue, its journal writes, the journal
   **window** projection, XP sharing, a real party member's level-up, the proficiency save law, the
   paladin fall and reputation's GAM round trip all produced the expected observable deltas on the
   BG2:EE disc (probes A–F).
2. The chargen flow **is** reachable through the real screens, not only through direct API calls: the
   campaign chooser → `Start2` → `CharGen` handoff and the step screens → `CharGenEnd` → `QF_ENTERGAME`
   chain are click-driven in `gui-start.test.js` / `gui-chargen-dispatch.test.js`, and the journal key
   path (`J` → `GUIJRNL`)
   resolves end-to-end on real data (probe C). The gap is that no single test spans chooser→enterGame and
   the host wrapper that owns that seam (`apps/game/chargen-screen.js`) has no test at all.
3. No P0 and no P1 in this slice. The one behaviour a player will notice is the **default-config HP roll**:
   with GemRB's vendored `defaults.ini` (`Difficulty Level = 3`, `Maximum HP` unset) `SetupHP` takes the
   roll branch, so a new or levelling character gets random HP — measured 24 vs 35 max HP for a
   FIGHTER_MAGE 5/5 — while `character-creation.md` promises "defaults to maximum HP".
4. Two long-lived structural debts: a **second, dead proficiency allocator** whose save law omits the
   BG2/EE `Proficiency` effect (`LUProfsSelection.js:412`), and the **four Setup\* stat laws existing
   twice** (`core/CharGen.js` vs `GUIScripts/LUCommon.js`) with the tests pinning the copy the GUI does
   not run.
5. `docs/engine/mechanics/characters/progression.md` is written against the archived `@grb/sim` port ("The sim
   starts at 100 … persistence of the live reputation value are still open") and is now false in three
   places; `character-creation.md` contradicts itself about whether the creation screens exist.

## Rows

```
Id:      R20-PROG-01
UTC:     2026-12-08T21:40Z
Severity: P2
Kind:    QUIRK
Subsystem: progression/HP (chargen + level-up)
Port:    packages/engine/src/GUIScripts/LUCommon.js:272–402 (setupHP); core/CharGen.js:872–1000 (twin);
         packages/engine/src/GUIScripts/GUIOPT.js:308 ("Maximum HP" option)
Oracle:  GUIScripts/LUCommon.py:331–457, the gate at :434–436;
         unhardcoded/shared/defaults.ini `Difficulty Level = 3`; core/Scriptable/Actor.cpp:1580–1602
Finding: The port ships GemRB's own `defaults.ini`, whose `Difficulty Level = 3`, and BG2/EE leaves
         `Maximum HP` unset, so `SetupHP`'s roll branch — `Difficulty Level >= 3 and not Maximum HP and
         not (IsBG1 and LowLevel == 0) and MinRoll < sides` — is TRUE on a fresh boot. Every character
         created or levelled therefore gets ROLLED hit points, not the maximum, until the player ticks
         the GUIOPT "Maximum HP" box. A player sees a level-5 fighter/mage with 24 max HP where the
         maximum branch gives 35, and permanently lower totals thereafter. The law is faithful to the
         oracle and to GemRB's defaults; what is wrong is the documentation (see R20-PROG-05) and the
         `core/CharGen.js` header comment ("HP uses the BG2 default \"Maximum HP\" rolls").
Evidence: probe B6 (real boot): `getVar("Difficulty Level") = 3`, `getVar("Maximum HP") = 0`.
         probe B2: FIGHTER_MAGE 5/5 → 24 max HP through the facade's own getVar vs 35 with the gates
         pinned to the max branch; FIGHTER_THIEF 5/5 → 21 vs 40; CLERIC_MAGE 5/5 → 20 vs 30;
         with BOTH copies given `getVar=()=>0` (probe B5) they agree exactly (35/35, 40/40, 50/50,
         20/20), so the difference is the gate, not the port.
Status:  open
```

```
Id:      R20-PROG-02
UTC:     2026-12-08T21:40Z
Severity: P3
Kind:    DEAD
Subsystem: chargen+level-up/proficiencies
Port:    packages/engine/src/GUIScripts/LUProfsSelection.js:412–453 (setupProfsSelection, save at :443)
Oracle:  GUIScripts/LUProfsSelection.py:429–451 (ProfsSave: chargen dispel → SetPlayerStat →
         ApplyEffect("Proficiency"); dual-class keeps the back bits)
Finding: A second proficiency allocator is exported and tested but has no engine caller:
         `LevelUp.js:264` uses `setupProfsWindow` (the faithful `ProfsSave`), `index.js:1313` only
         re-exports `setupProfsSelection`, and the sole consumer is `gui-profs.test.js:34`. Its `save()`
         writes `actor.setBase(profID, (stat & 0x38) | current)` and applies NO `Proficiency` effect and
         no chargen dispel, i.e. it implements a non-BG2 law; its comment ("kept for the LevelUp window
         until it moves onto setupProfsWindow") is already stale. Any future caller that reaches for the
         convenient export silently loses the effect half of the law — the 0xe9 handler only raises
         (`FXOpcodes.cpp:6707`), so a lowered proficiency could never be written back.
Evidence: read + grep (`grep -rn setupProfsSelection` → index.js re-export + the one test); the live
         window path is pinned by r1908/r1917, and its call site is `GUIScripts/LevelUp.js:264`.
Status:  open
```

```
Id:      R20-PROG-03
UTC:     2026-12-08T21:40Z
Severity: P3
Kind:    TEST-GAP
Subsystem: progression/derived stats (duplicate law)
Port:    packages/engine/src/core/CharGen.js:718 (setupSavingThrows), :793 (setupThaco), :813 (setupLore),
         :872 (setupHP); packages/engine/src/GUIScripts/LUCommon.js:174, :227, :251, :272 (the copies the
         GUI actually runs; CharGenEnd.js:75–78, LevelUp.js / GUIRec call these)
Oracle:  GUIScripts/LUCommon.py:192–248 (saves), :262–295 (THAC0), :297–329 (lore), :331–457 (HP);
         GUIScripts/LUCommon.py:155–190 (_SetupLevels: a dual-class actor contributes ONLY the new class)
Finding: One upstream law set, two JS homes, and the pins point at the wrong one. The authored path
         (CharGenEnd, the Level Up window) imports `GUIScripts/LUCommon.js`; `boot.js:7259`
         (`createPartyMember` → `finishChargen`) and every `boot-chargen.test.js` "rule-derived
         THAC0/saves/HP/lore" assertion use `core/CharGen.js`. They have already drifted: core's
         `actorClasses()` (CharGen.js:673) returns BOTH classes of a dual-classed actor and its
         setup\* functions pick the best of them, while the oracle's `_SetupLevels` returns only the
         active class; the GUIScripts copy reproduces a second upstream quirk the core copy does not
         (the leaked loop index, `LUCommon.js:213–215` reads `IE_SAVEVSDEATH + i` with
         `i = numClasses − 1`). With the roll gates pinned the two agree on every single- and
         multi-class input I measured, so the drift is latent today — but a rule-level fix applied to
         one copy is invisible to the other, and the suite would stay green.
Evidence: probe B5 (identical outputs 35/35, 40/40, 50/50, 20/20 for F/M 5/5, F/T 5/5, F 5, M 5 with
         `getVar=()=>0` on both) + probe B2 (gate difference). Cite list above from both files.
Status:  open
```

```
Id:      R20-PROG-04
UTC:     2026-12-08T21:40Z
Severity: P3
Kind:    TEST-GAP
Subsystem: UI/chargen reachability
Port:    apps/game/chargen-screen.js:24–147 (runCharGenScreen: input mapping, pregame loop, enterGame);
         apps/game/main.js:908–935 (the `?chargen` branch)
Oracle:  Interface.cpp:1029–1100 (the pre-game HandleFlags/DrawWindows loop), :852–884 (QF_ENTERGAME)
Finding: The host wrapper that turns "campaign menus + chargen windows" into a playable session is the
         only untested link in an otherwise click-driven chain. `runCharGenScreen` is referenced by
         nothing but `apps/game/main.js` (grep: no test), so the DOM→EventMgr mapping, the
         `pregameLoop` pump and the `enterGame` promise resolution are unverified while
         `gui-start.test.js` (chooser → Start2 → NewSingle → `CharGen`, GUICG:0 open, `findPC(1)`
         created) and `gui-chargen-dispatch.test.js` (`CharGen` → every step → `CharGenEnd` →
         `QF_ENTERGAME`, GUICG:0 closed) each stop at the other's boundary. A regression in the seam
         between them (or in the host wrapper) would not fail any test.
Evidence: `grep -rln runCharGenScreen` → apps/game/chargen-screen.js, apps/game/main.js (+dist);
         gui-start.test.js:149–160 and gui-chargen-dispatch.test.js:355–408 read in full.
Status:  open
```

```
Id:      R20-PROG-05
UTC:     2026-12-08T21:40Z
Severity: P3
Kind:    STALE
Subsystem: docs/mechanics (character creation, HP)
Port:    docs/engine/mechanics/characters/character-creation.md:169 (HP row: "…divides and rounds for multiclass,
         and defaults to maximum HP"); packages/engine/src/core/CharGen.js:29–31 (header comment)
Oracle:  GUIScripts/LUCommon.py:434–436; unhardcoded/shared/defaults.ini `Difficulty Level = 3`
Finding: "defaults to maximum HP" is false in the shipped configuration: the roll branch runs whenever
         `Difficulty Level >= 3` and `Maximum HP` is unset, which is exactly a fresh boot (probe B6).
         The same claim repeated in the `core/CharGen.js` header ("HP uses the BG2 default \"Maximum HP\"
         rolls") misleads the next auditor into thinking the roll path is dormant. The law itself is
         correct; the record is not.
Evidence: probe B6 (`getVar("Difficulty Level") = 3`, `getVar("Maximum HP") = 0`); probe B2/B5 numbers.
Status:  open
```

```
Id:      R20-PROG-06
UTC:     2026-12-08T21:40Z
Severity: P3
Kind:    STALE
Subsystem: docs/mechanics (character creation, self-contradiction)
Port:    docs/engine/mechanics/characters/character-creation.md:122–126 vs :78–90
Oracle:  GUIScripts/GUICG4.py:239–340 (store/recall), plugins/GUIScript/GUIScript.cpp:8547–8558
Finding: The Ability-scores paragraph still says "the creation screens, store/recall controls, and
         replacement of the explicitly provisional host protagonist remain unfinished", while the
         earlier paragraph in the same file says the `?chargen=1` host runs every screen and that
         "Gender, class/multiclass/kit, alignment, abilities, name, appearance, import, biography and
         CharGenEnd are implemented". The screens and the GUICG4 store/recall pair are in fact ported
         and click-pinned (`GUICG4.js:97–173`; `gui-chargen-dispatch.test.js:297–302` clicks
         controls 37/38 and asserts the restore). Only the "explicitly provisional protagonist" half is
         still true (the debug path in `apps/game/main.js:955–975`).
Evidence: file read + the dispatch test's store/recall assertions (real data, both editions).
Status:  open
```

```
Id:      R20-PROG-07
UTC:     2026-12-08T21:40Z
Severity: P3
Kind:    STALE
Subsystem: docs/mechanics (New Game handoff)
Port:    docs/engine/mechanics/characters/character-creation.md:87–89 ("The remaining integration work is the
         composed New Game handoff and the post-chargen loading-screen seam")
Oracle:  GUIScripts/bg2/Start2.py:124–131 (NewSingle), GUIScripts/bg2/CharGen.py:10–24
Finding: The composed New Game handoff exists and is pinned: `gui-start.test.js` clicks the EE campaign
         chooser, Start2's Single Player, then New Game, waits for `{"CharGen"}` and asserts GUICG:0 is
         open with `PlayMode = 2`, `Slot = 1` and a created PC. My own probe reached the same state and
         then drove the journal key path. What remains host-side is the loading-screen *presentation*,
         not the handoff.
Evidence: gui-start.test.js:109–160 (EE branch); probe C (real EE boot, keymap row Journal → window).
Status:  open
```

```
Id:      R20-PROG-08
UTC:     2026-12-08T21:40Z
Severity: P3
Kind:    STALE
Subsystem: docs/mechanics (reputation)
Port:    docs/engine/mechanics/characters/progression.md:108–115
Oracle:  core/Game.cpp:1391–1407 (SetReputation), :471 (join picks the party reputation),
         core/Scriptable/Actor.cpp:870–931 (UpdateHappiness/pcf_reputation),
         plugins/GAMImporter/GAMImporter.cpp:811–825 (Reputation in the GAM),
         GUIScripts/GUISTORE.py:1795–1796 (prices)
Finding: The paragraph describes the archived sim ("The sim starts at 100, accepts scripted Set/Inc …
         Automatic crime consequences, full reaction and companion responses, and persistence of the
         live reputation value are still open"). Three of those four are implemented in `packages/engine`:
         the paladin/ranger fall is wired through the stat PCF, the party reputation is written into
         every PC and into the GAM, and prices read `repmodst` at `reputation/10 − 1`. A reader planning
         work from this page would re-port what already exists (the found-issues ledger's own
         "verified clean" convention exists to prevent that).
Evidence: probe D — `setReputation(0)` clamped to 10, a level-7 paladin's MC_FLAGS 0x800→0xa00
         (MC_FALLEN_PALADIN), pc/member `IE_REPUTATION = 60` after `setReputation(60)`, and
         `exportGame → serializeGam → parseGam` returning `reputation = 35` for a live 35.
Status:  open
```

```
Id:      R20-PROG-09
UTC:     2026-12-08T21:40Z
Severity: P3
Kind:    STALE
Subsystem: docs/mechanics (journal)
Port:    docs/engine/mechanics/characters/progression.md:19–25 ("The sim deduplicates journal entries by string
         reference and section… The browser projects the journal, a current objective, and a completion
         cue.")
Oracle:  core/Game.cpp:1009–1127 (journal), GUIScripts/bg2/GUIJRNL.py:179–251 (the window)
Finding: Again the archived sim. The engine now has the real law in `core/Journal.js` (dedup by StrRef,
         section retarget, the solved-group delete, the `\n[color=bcefbc]` feedback markup) and the
         authored window in `GUIScripts/GUIJRNL.js`, and the projection works: probe A rendered the
         quest entry plus its date in the real GUIJRNL:2 window, probe C opened it from the keymap.
         The page also omits that the user-notes page renders through a TextArea selector
         (R20-PROG-10), which is the one place the window does not follow upstream.
Evidence: probes A and C (output quoted below).
Status:  open
```

```
Id:      R20-PROG-10
UTC:     2026-12-08T21:40Z
Severity: P3
Kind:    DEVIATION-UNDOCUMENTED
Subsystem: UI/journal
Port:    packages/engine/src/GUIScripts/GUIJRNL.js:249–267 (the `section === 0 && entryList.length`
         branch: setSelectOptions + CustomAction + `return`)
Oracle:  GUIScripts/bg2/GUIJRNL.py:220–247 (Section == 0 appends each note as
         `"\n[color=003d00]" + entryTime + "[/color]\n" + text`; the "clicking on an entry allows
         editing" NOTE at :210–212 is explicitly *not* implemented upstream)
Finding: The User page does not render the way upstream does. Upstream appends the note into the text
         area with its date as a green `003d00` title; the port installs a TextArea option list and
         returns before any append, so the page's text content is empty and the notes exist only as
         selector spans. It is a deliberate, commented port addition (the "click a note to edit it"
         feature upstream declines to build), but it changes what a player sees on that page and no
         document or test states it: `queryText()` on that page is empty while a note is present.
Evidence: probe A — a note created through the authored editor (`strRef 450000`, chapter 1, "A note from
         the review") while `updateLogWindow` left the page's text area empty (`userSectionText1: ""`).
Status:  open
```

```
Id:      R20-PROG-11
UTC:     2026-12-08T21:40Z
Severity: P3
Kind:    STALE
Subsystem: docs (brink link to the deleted package)
Port:    docs/engine/mechanics/characters/character-creation.md:249
         ("Default hero implementation (`_archive_/sim/src/chargen.js`)")
Oracle:  n/a (repo structure; AGENTS.md: `@grb/sim` was archived to `_archive_/sim` and `@grb/core` deleted)
Finding: `packages/sim` does not exist, so the link is dead and the sentence it supports ("The
         provisional host still generates its hero separately") points at a file nobody can open. The
         live implementation is `packages/engine/src/boot.js:7215–7300` (createPartyMember).
Evidence: `ls packages/sim` → No such file or directory; `ls _archive_/sim` exists.
Status:  open
```

## Verified clean (with the evidence that shows it)

- **verified clean: chargen derived-stat law** — saves/THAC0/lore/HP agree between `core/CharGen.js` and
  `GUIScripts/LUCommon.js` for FIGHTER_MAGE 5/5 and 1/1, FIGHTER_THIEF 5/5, FIGHTER 5, MAGE 5 with the
  roll gates pinned (`getVar=()=>0`): 35/35, 7/7, 40/40, 50/50, 20/20 (probe B5); the GUI path's
  level-1 saves equal the save table's first column (`gui-chargen-dispatch.test.js:392–396`).
- **verified clean: XP sharing and the XP cap** — `Game.shareXP(1001, SX_DIVIDE)` gave +333 to each of
  three living members (probe B, `deltas [333,333,333]`), matching `Game.cpp:1236–1244`;
  `Actor.addExperience`'s cap from `xpcap.2da` held a fighter and a mage at 8,000,000 after 12M/12M XP
  (probe E), matching `Actor.cpp:8172–8207` and `boot.js:4289`'s `xpCap` fill.
- **verified clean: the authored Imoen10 dialogue (BG2:EE)** — opens with state line strRef 19752, three
  trigger-filtered replies (19753/19754/19756), 11 transitions to a natural end, `DF_IN_DIALOG` set then
  cleared, `JoinParty` executed (InParty 2, party 2), and two journal entries written into chapter 1
  (probe A). This reproduces `r1343-dialog-ee.test.js`'s pins independently in a probe.
- **verified clean: journal state → the journal window** — the keymap row `Journal`
  (`keymap.2da` → `GUIJRNL/ToggleJournalWindow`) resolved through `KeyMap.resolveKey('J',0)`, the
  authored `GUIJRNL:2` window opened and showed the quest entry plus `Day 0, Hour 7 (14 Flamerule, 1369)`
  under the label "Chapter 1"; `GetJournalSize/GetJournalEntry` resolve on the real facade through
  `installPythonBindings` (`PY_BINDINGS`, GUIScript.js:3274–3290) — the PascalCase names the scripts call
  are not missing from the bag (probe C). All 16 keymap rows the engine parsed resolve to a ported
  function (probe C census).
- **verified clean: a player note through the authored editor** — `AddUserEntry` loaded GUIJRNL:9, Done
  committed the text as a new StrRef (450000) in chapter 1, section 0 (probe A);
  `SetJournalEntry`'s allocator is the facade's TLK-override table (GUIScript.js:2206–2248).
- **verified clean: journal entry law** — `core/Journal.js:70–113` matches `Game.cpp:1029–1098` including
  the (ieByte)CHAPTER write; in an arena that never ran the prologue, entries landed in chapter 255
  (= `CreateIfNew("CHAPTER", -1)`, GAMImporter.cpp:239) exactly as upstream would (probe A, first run).
- **verified clean: proficiency save law (r1311)** — `LUProfsSelection.js:377–395` matches
  `LUProfsSelection.py:429–451`: chargen dispels then `SetPlayerStat` + one instant-permanent
  `Proficiency` effect, dual-class keeps the back bits with no effect; `fx_proficiency` only raises
  (`handlers.js:4426`, `FXOpcodes.cpp:6707`). Probe B: a level-up save took prof 0x5b 0→1 with a live
  `Proficiency` effect count of 11 (5 from Imoen's CRE + one per nonzero row — upstream re-applies on
  every level-up the same way).
- **verified clean: multiclass/dual detection on real data** — the AR0602 Imoen CRE carries
  `MC_FLAGS = 0x400040` (one `MC_WAS` bit, `MC_WAS_THIEF`), so `IsDualClassed` is true in GemRB and in
  the port alike (`Actor.cpp:10655–10662` / `Actor.js:1915–1919`); her level-up therefore advances only
  MAGE with the whole XP: `canLevelUp` → `{MAGE 8→10, dual {old THIEF, new MAGE, newIdx 0}}`, committed
  level 8→10, max HP 41→48, lore 18→24, saves [12,9,11,13,10]→[13,9,11,13,10] (probe B). The
  death-save becoming worse is upstream's own `i == 0` overwrite (LUCommon.py:236–241), not a port bug.
- **verified clean: reputation → paladin fall, stat sync, and persistence** — `setReputation(0)` clamped
  to the 10 minimum (`Game.cpp:1393`), a level-7 paladin's `MC_FLAGS` went 0x800→0xa00
  (`MC_FALLEN_PALADIN`) through the stat PCF (`Actor.js:11237–11259` vs `Actor.cpp:904–931`); every
  party member's `IE_REPUTATION` followed the party value; a live 35 survived
  `exportGame → serializeGam → parseGam` (probe D). The 1-digit reputation → price chain
  (`StoreSession.js:229` → `boot.js:8151–8160`, `repmodst` column `rep/10 − 1`) matches
  GUISTORE.py:1795–1796.
- **verified clean: the happiness/breaking-point path is faithfully dead** — `pcf_reputation`'s
  `if (match === 0) return;` sits _inside_ the low-reputation block, so `UpdateHappiness` never runs
  while reputation ≤ the fall cutoff (upstream `Actor.cpp:917–930` has the same shape). Imoen at
  reputation 10 kept happiness 0 and stayed in the party in both engines' terms (probe D2: happy.2da
  gives −300 at reputation ≤ 2 for a good NPC, but the early return precedes it).
- **verified clean: InitActorPos** — `Game.js:1910–1949` matches `Game.cpp:393–431` line for line,
  including the `InParty − 1` column and the `CurrentArea` fallback, so the chargen → AR0602 placement
  reads STARTPOS/XPOS/YPOS/ROT correctly.
- **verified clean: banter timer wiring** — `GlobalTimer.js:242–243` runs
  `checkPartyBanter → checkAreaComment → checkBored` in the oracle's order (`GlobalTimer.cpp`), and the
  four checks are ported and unit-pinned (`game-banter.test.js`, `r1569`). Not exercised on real banter
  data here (see below).

## Probes written (all run through the memory guard, rule 22)

- `grb-tmp/review20/progression/probe-a-dialog-journal.mjs` — Imoen10 dialogue, journal entries, the
  GUIJRNL:2 projection, a player note through GUIJRNL:9, reputation sync.
- `grb-tmp/review20/progression/probe-b-levelup.mjs` — XP sharing, a real Imoen level-up
  (prepare/commit), the authored profs save, and the core-vs-GUIScripts stat comparison.
- `grb-tmp/review20/progression/probe-b2-hp-duality.mjs`, `probe-b3-hp-trace.mjs`,
  `probe-b5-hp-seam.mjs`, `probe-b6-dict.mjs` — the HP law under the real vs pinned gates, and the
  GUI dictionary's difficulty/Maximum-HP values.
- `grb-tmp/review20/progression/probe-b4-mcflags.mjs`, `probe-f-imoen-flags.mjs` — CHARBASE and the
  AR0602 actors' MC_FLAGS.
- `grb-tmp/review20/progression/probe-c-keys.mjs` — keymap census + `J` → journal window on real data.
- `grb-tmp/review20/progression/probe-d-reputation.mjs`, `probe-d2-happy.mjs` — paladin fall, stat sync,
  GAM round trip, happy.2da/happiness gate.
- `grb-tmp/review20/progression/probe-e-cap-hla.mjs` — xpcap.2da cap on real data (HLA inconclusive, see
  below).
- Outputs kept: `b.json`, `b.err`, `b5.json` in the same directory.

## Not verified / needs data

- **HLA budget on real ToB data**: `getHLACount` returned 0 in probe E because the expansion gate
  (`worldm25` presence) was not satisfied by my scheduler query (`hasSync("worldm25", 14)` → false), and
  the install reports `game.expansion = 3`. The HLA law is pinned synthetically
  (`gui-levelup.test.js:32–54`, `r1894`), but I did not establish it end-to-end on the disc. **unverified**.
- **Real party banter**: BG2:EE has `interact.2da`/`banter.2da`, but no probe I ran reached an authored
  banter exchange (needs two joined NPCs, the banter timers and a specific area pair). The port's
  `GetPartyComment`/`CheckInteract` are read and test-pinned (`r1582`); **not exercised on real data here**.
- **Dual-class _creation_ through the GUI** (`DualClass.js` / `DCMain`): the level-up reactivation is
  pinned by `r1895`/`r1917` and I read the law (`LevelUp.js` reactivateBaseClass vs `LevelUp.py:515–610`),
  but I did not drive a dual through the authored DualClass windows on real data. **unverified**.
- **Save/load of _level_ and _proficiency effects_**: I round-tripped reputation (GAM only); the
  CRE-side persistence of the level stats and the `Proficiency` effects was not probed.
- **Store price deltas at two reputations**: the chain (`StoreSession.price` → `repmodst`) is read and
  matches GUISTORE.py, but I did not stand up a real merchant (no store in AR0602) to quote two prices.

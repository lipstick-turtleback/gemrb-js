# Round 18 audit — dialog and journal state, containers and piles, BCS triggers

Branch `truthfulness-sweep`, UTC 2026-12-16 (r2108). Port = `packages/engine/src`, oracle =
`_refs_/gemrb-master/gemrb` (GemRB wins every behaviour dispute — AGENTS.md rules 1/11).
Three read-only audits ran in parallel; this page is their consolidated report. Probe
sources and the raw lane reports live under `grb-tmp/round18/{laneA-dialog-journal,laneB,trig18}/`
(rule 16: never committed).

Round 18 changed lanes: round 17 censused _declarations_ and swept two subsystems whole, so this
round asked three questions a player can see — can a conversation be started, ended and resumed
correctly; does a container keep its contents and its loot window honest; does a script act on the
actor it names. Two of the three lanes were dominated by **disproving** candidates, and both the
disproofs and the two fixes are recorded here so a later round does not re-open them.

## Totals

| lane                                   | assertions | matched             | mismatched             | findings                                         |
| -------------------------------------- | ---------- | ------------------- | ---------------------- | ------------------------------------------------ |
| `dlg18` — dialog + journal             | 152        | 152 (0 unexplained) | 4 measured divergences | 1 × P3, 3 × P4                                   |
| `pile18` — containers + piles          | 131        | 131                 | 2                      | 2 × P4                                           |
| `trig18` — triggers + object selectors | **2663**   | 2663                | 0                      | 0 confirmed (73 candidates raised, 73 disproven) |
| **total**                              | **2946**   | 2946                | 6                      | 1 P3, 5 P4                                       |

## Lane A — `dlg18`: the dialog and journal state machine

Scope: `plugins/DLGImporter/*` whole, `core/DialogHandler.js` against `core/DialogHandler.cpp`,
the `StartDialog`/`DialogInteract`/`EndDialog`/`SetDialogue` actions, `Game`'s journal API
(`Game.cpp:1009–1127`), `GUIScripts/GUIJRNL.js` against `bg2/GUIJRNL.py`, and `GUIWORLD.py:22–105`
for the dialog window. The lane's first finding is about the brief: four of the six files it named
do not exist upstream (there is no `GUIDLG.py`, no `core/Journal`, `DialogueHandler.cpp` is
`DialogHandler.cpp`, and `GUIREC.py` reads no journal state), so the real counterparts were read.

| id       | prio   | port location                                         | oracle cite                                                                                               | finding                                                                                                                                                                                                                                                           | disposition                                                                                                         |
| -------- | ------ | ----------------------------------------------------- | --------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| LANEA-F1 | **P3** | `boot.js` dialog `loadDialog` (the `initDialog` seam) | `DialogHandler.cpp:55–66` — a failed `Open` leaves `GetDialog()` null; InitDialog logs and returns false  | A corrupt or 0-byte DLG **threw `BinaryFormatError`** out of the `StartDialog` action: the throw skipped `releaseCurrentAction()` (`GSUtils.js:2531`), so the speaker's blocking dialog action stayed queued. Measured for a bad signature and a truncated table. | **fixed** — the loader catches, logs, answers null                                                                  |
| LANEA-F2 | P4     | `GUIScripts/GUIJRNL.js` delete-confirmation           | `GUIJRNL.py:128–131` — the `SetJournalEntry(Text, -1, Chapter, 25301)` call is **commented out** upstream | The port really deletes every record with that strref; upstream's confirmation is a TODO. Latent (the port's own wiring passes `entry = null`), so no player sees it today.                                                                                       | **open** — decide with the owner whether to keep the working delete as a marked deviation or match upstream's no-op |
| LANEA-F3 | P4     | `GUIScripts/GUIJRNL.js` second open                   | `GUIJRNL.py` opens on section 1 every time                                                                | The port restores the remembered section instead (measured 4 vs 1). This is the measurement open row `DLG-2` asked for.                                                                                                                                           | **open** — the row now names the measurement; the fix is one line once the behaviour is chosen                      |
| LANEA-F4 | P4     | `GUIScripts/GUIJRNL.js` sort caption                  | `GUIJRNL.py` geometry on the shipped CHU                                                                  | The caption is set then hidden on the shipped geometry — a re-confirmation of `JRNL-SORTCAP-1`.                                                                                                                                                                   | already open (no new row)                                                                                           |

Disproved and worth not re-opening: `GUIWORLD.CloseContinueWindow`'s `svc.dictionary` is not dead
(`guiScriptSvc()` spreads `dialogGuiSvc()`, `boot.js:6118`, and End round-trips to
`DialogChoose(1)`), and the scripts' Python-capitalised `SetToken`/`GetJournalSize`/`GetGameVar`
resolve because `installPythonBindings` copies every `PY_BINDINGS` name onto the facade.

## Lane B — `pile18`: containers, ground piles and the loot window

Scope read whole on both sides: `core/Scriptable/Container.{cpp,h}` ↔ `Container.js`,
`GUIScripts/Container.py` ↔ `Container.js` window by window, the pile block of
`Map.cpp:3141–3275` (+ `PurgeArea`, `GetNextPile`) ↔ `Map.js`, `Inventory.cpp` container paths ↔
`Inventory.js`, `AREImporter.cpp:703–800`/`:2035–2109` ↔ `AREImporter.js`/`AREFormat.js`.

Probes: `probe-01-core` 62/62 (container law, pile create/merge/sort/cleanup, heap
`RemoveItem`/`MergeItems`, with the merge compared slot-by-slot against a transcription of
`Map::MergePiles`), `probe-02-gui` 32/32 (the loot window with a recording fake: bindings,
scrollbar ranges, "inventory full" shading, take/drop, gold, full backpack, close/reopen),
`probe-05-are` 21/21 (locked/trapped/detected flags, difficulties, key, bbox through
`putArea` → `parseAre` → `importArea`, twice, byte-idempotent), `probe-06-loot` 16/16 (the real
loot path: pile items keep `MOVABLE`, 20+15→35 with quantity conservation, the emptied pile
vanishes). Everything the lane was aimed at — lost or duplicated items on close/reopen, pile
merging and ordering, capacity and weight, take-all, flag survival — matched with no observable
difference.

| id   | prio | port location                                                                     | oracle cite                                                                                                         | finding                                                                                                                                                                                                                                                                    | disposition                                                                                                                                           |
| ---- | ---- | --------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| B-F1 | P4   | `GUIScripts/Container.js:343` and `:390` — `gameData.loadTable("containr", true)` | `Container.py:198` `LoadTable("containr", False, True)`, `:236` `LoadTable("containr")` (+ `GUIScript.cpp:572–589`) | The port's `loadTable(ref, silent)` has no `noerror` arm, so a missing `containr.2da` logs and continues where upstream raises: at open the raise aborts the rest of `OpenContainerWindow` (no Done button, no redraw). Unreachable on a retail install (the table ships). | **open** — the fix is the `loadTable` signature (a `LoadTable(resref, noerror, silent)` law that other callers share), not a patch at these two sites |
| B-F2 | P4   | `plugins/GUIScript/GUIScript.js` `consolidateLoot`                                | `GUIScript.cpp:8000–8012` — Merge → GetPile → SetCurrentContainer → GenerateAction → CommandActor                   | The port generated the `UseContainer()` action **first** and returned early when it failed, so a host that could not resolve it left every visible pile unmerged. The shipped action table always resolves it.                                                             | **fixed** — upstream's order, pinned by `r2108-round18-pins.test.js`                                                                                  |

## Lane C — `trig18`: triggers and object selectors

`Objects.js`/`Triggers.js` are 13-line redirect stubs; the bodies live in `ScriptLinks.js`
(object selectors) and `StatTriggerLinks.js` (trigger bodies), so the lane audited those against
`Objects.cpp` (1388 lines, read whole), `Matching.cpp` (772, whole), `Triggers.cpp` (4907, as
matched families) and the `Scriptable` trigger/tick slice.

**2663 assertions, 0 mismatched, 73 candidates raised and all 73 disproven** — the largest clean
claim in the project so far, with a denominator:

- all 139 oracle `objectnames[]` rows present, 0 extra, handler partitions agree (including two
  upstream copy-paste rows where `fourth/fifth/eighthnearestmygroupoftype` map to
  `*NearestEnemyOfType` and the `eigth*` rows reuse one function pointer);
- all 426 trigger rows present, the `TF_MERGESTRINGS` column 426/426 identical, 421 object-vs-sender
  reads agree, and the 73 `TRIGGER` constants identical to `Scriptable.h:116–186` down to the
  deliberate `entered == gender == 0x4c` collision;
- 8-actor behavioural probes against hand-transliterated oracle loops for `XthNearestEnemyOf`,
  `XthNearestEnemyOfType`, `XthNearestMyGroupOfType`, `NearestPC`, `SelectedCharacter`,
  `DoObjectChecks`/`DoObjectFiltering`, `SeeCore`/`CanSee` (69 assertions, 0 mismatches), with
  range/see/detect checked _not_ to always pass (`see(hidden)`=0 vs `detect(hidden)`=1,
  `range(far)`=0) and a 49-family × 5-probe × 3-operator trichotomy sweep (735 checks) finding no
  EQ/GT/LT inconsistency.

One note is recorded rather than filed: `NumTimesInteracted*` reads `npcid` signed where the
oracle uses `ieDword`; the JS index yields `undefined` and every comparator answers false, exactly
matching the oracle's `>= MAX_INTERACT` guard, so it is unobservable.

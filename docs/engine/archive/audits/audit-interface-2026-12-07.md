# Interface.cpp depth audit — plan §4 item 1.2 (r1816)

Oracle: `_blobs_/gemrb-master/gemrb/core/Interface.cpp` (+ `.h` for the getters)
Port: `packages/engine/src/core/Interface.js` (with `boot.js` owning the boot sequence)

Method is the plan's: the depth census ranks, every flagged row is read branch-by-branch against the
oracle, real gaps are fixed and pinned, artifacts are recorded as such.

## 1. Census

Before this round (`node scripts/port-depth.mjs core/Interface.cpp`): upstream 4,292 LOC · 166 functions ·
**depth 46 %** · 27 flagged · 3 unresolved · 4 folded.

After: **12 flagged · 0 unresolved · 6 folded · depth 46.1 %**, and both bare-cite defect classes below fixed.

## 2. The rule of this file: the ctor is the boot sequence

`Interface::Interface(CoreSettings&&)` (`:281–674`, 296 LOC / 54 branches) reads as the largest gap against
`Interface.js` (58 LOC). It is not missing behaviour — it is **the boot sequence**, and the port splits it the
way the code is structured: `boot.js` runs the order, `Interface.js` holds the state and the `init*` helpers,
and each table lives in the module that owns it. Every section was checked by name against its port home:

| ctor section (oracle)                                                          | port home                                                            |
| ------------------------------------------------------------------------------ | -------------------------------------------------------------------- |
| `LoadPlugins` (:1183–1199)                                                     | `Interface.loadPlugins` (boot calls it)                              |
| `InitVideo` (:1080–1095)                                                       | `Interface.initVideo`                                                |
| `gamedata->AddSource` × 15 (cache, mod paths, GemRB overrides, data, CD paths) | `boot.createGameSources` / `addGameOverrides`                        |
| `LoadGemRBINI` (:1497–1604)                                                    | `loadGemRBFeatures` + `loadGemRBINIScalars` (see §3)                 |
| `ReadGameTimeTable` (:896–916), `ReadDamageTypeTable`                          | `boot.readGameTimeTable` / `readDamageTypeTable`                     |
| `InitializeVarsWithINI` (:2308–2377)                                           | `Interface.initializeVarsWithINI`, called at boot.js:4040            |
| `InitItemTypes` (:2676–2701)                                                   | `boot.js:5034` builds the `ItemTypeTable` and installs it            |
| `LoadSprites` (:?)                                                             | `boot.loadSprites`                                                   |
| `LoadEncoding`, `PreloadColors`, `ReadRandomItems`, `InitAudio`, `LoadFonts`   | `boot.*` / `Interface.initAudio` / `boot.loadGameFonts`              |
| `RegisterScriptableWindow`, `InitializeIEScript`, `SetNextScript`              | `GUI/GUIFactory.js`, `boot.initializeIEScript`, `boot.setNextScript` |
| `PathFinderScheduler::Start`                                                   | `boot.js` (scheduler start)                                          |
| `StupidityDetector`, `MakeDirectories`                                         | `Interface.stupidityDetector`, `System/VFS.makeDirectories`          |

`GameType`/`HAS_PARTY_INI`/`HAS_BEASTS_INI`/`IWD2_DEATHVARFORMAT` are the ini branches of that sequence; the port
reads them through `hf(GFFlags…)` at the consumer, the A8 pattern from the Actor audit.

## 3. `LoadGemRBINI` is folded in two, and both halves are tested

`Interface::LoadGemRBINI` (`:1497–1604`, 77 LOC) splits by _what it sets_, not by taste:

- `loadGemRBFeatures(ini)` — the `[resources]` GFFlag loop plus `MaximumAbility`, `INIConfig`, `TextCursorBAM`.
- `loadGemRBINIScalars(ini, {gameData, features, config})` — `FistStat`, `StepTime`, `GroundCircleBAM1..3`
  with the `/N` scale suffix, `TextScreenSpeed`, the PST voodoo visual range, `MaxFXOpcode` and the
  MinWidth/MinHeight floor.

Both carry the oracle cites and are pinned in `interface-gemrbini.test.js`. `boot.loadGemRBINI` only parses the
vendored `unhardcoded/<gameType>/gemrb.ini`, which is why the census measures 10 JS lines against 77.

## 4. `SanitizeItem` and `Roll` are folds into their owning modules

- `Interface::SanitizeItem` (`:3298–3354`, 37 LOC) is `Inventory.sanitizeItem` (`Inventory.js:143`, with
  `sanitizeCharges` at `:3260–3292`); `Interface.js` re-exports it so `core->SanitizeItem` keeps one address.
  Inventory owns `CREItem`, so that is the canonical home — same pattern as `Actor::InitActorTables`'s split.
  The `MAGICBIT`/`NO_UNDROPPABLE`/`PST_STATE_FLAGS` branches the census reports as dropped are in that body.
- `Interface::Roll` (`:2250–2265`, 13 LOC) is `RNG.roll` (`RNG.js:216`), already cited and unit-tested.

## 5. Bare cites: two real classes of defect, and a tool to fix the safe half

`Interface.js` carried **402** bare `:NNN` cites (the D-4b family from the EffectQueue audit). The census
cannot attribute a cite that names no file, so every such body scored `UNCITED` — 10 of this file's 27 flags
were that, and nothing more.

Two classes turned out to be mixed in those 402:

1. **Correct line, missing file name.** Fixed mechanically: `scripts/port-depth.mjs` has a new
   `bareCiteEdits` + `--fix-bare-cites [--dry-run]` mode that names a bare cite **only when the cited line
   falls inside the span of the upstream function the JS definition is paired with**, i.e. when the census
   itself already proved the attribution. On `Interface.js` that renamed **251** cites; the 151 it refused are
   merged bodies citing neighbouring functions, which stay bare on purpose.
2. **Wrong line, bare.** `AskAndExit`'s cites (`:1093`, `:1095–1098`, …) pointed at unrelated lines — its real
   span is `:1988–2007`; and the whole `QuerySlot*` family was 1–2 lines stale (`:2827–2832` for a body at
   `:2829–2835`, up to `:2848–2853` for `:2853–2859`). Every one was corrected against the oracle and, where a
   body had no cite at all (`GetProjectileServer`, `GetFogRenderer`, `GetAudioSpatialMonitor`, `GetMusicLoop`,
   `IsFreezed`, `CheckItemType`, `GetMessageLabel`, `GetMessageTextArea`, `SetFeedbackLevel`,
   `ThrowException`, `RegisterOpcodes`), a doc cite was added.

Recorded as **AC-4** in the found-issues ledger: a bare cite is a claim with no witness, and half of them had
drifted. The tool now prevents class 1 from being re-introduced silently, and class 2 was a one-time read.

## 6. The remaining flags and the two unresolved rows

| flag                                                          | verdict                                                                                               |
| ------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `Interface` ctor, `LoadGemRBINI`, `InitAudio`, `SanitizeItem` | structural folds (§2–§4)                                                                              |
| `ReadGameTimeTable` (16 vs 12, 0 branches)                    | faithful — the C++ branch is a table-missing guard; the port logs and returns (rule 12)               |
| `GetString` ×2, `ReadItem`, `ApplyEffectQueue`                | **OVERLOAD** — merged JS functions dispatching on arguments, verified against both bodies             |
| `GetMessageLabel`, `GetMessageTextArea`                       | cite placed, but the census pairs them with `getScriptingControl` (the shared body, 10 LOC); artifact |
| `Roll`                                                        | fold into `RNG.roll`                                                                                  |

Unresolved rows, both now documented **folds** in `scripts/port-resolve.mjs`:

- `Interface::LoadGame` (`:2507–2621`, 77 LOC) → the boot load path (`boot.js` + `SaveGameAREExtractor`, which
  owns the SAV/ARE extraction law).
- `AbilityTables` (`:88–137`, 28 LOC) → `GameData.getAbilityTables` (`GameData.js:690`), which keeps the
  `strmodex` 101-row rule and the RULES_3ED gate.

The same round added the Actor audit's last unresolved row to the registry
(`core/Scriptable/Actor.cpp:GetClabIWD2`, folded into `applyKit`), so **both audited files now report 0
unresolved**: Actor 8 flags / 14 folds, Interface 12 flags / 6 folds.

## 7. Status

- r1816: census captured, ctor section map verified, `LoadGemRBINI`/`SanitizeItem`/`Roll` folds confirmed,
  402 bare cites triaged (251 auto-named, 11 wrong ones corrected, 11 missing ones added), fold registry
  extended. **Item 1.2 remaining:** `InitAudio`'s `SOUNDS_INI`/`RESDATA_INI`/`HAS_SONGLIST` branches (the
  port injects audio wholly from the host today) — that is Phase 3's SDL/audio work, not an Interface gap.

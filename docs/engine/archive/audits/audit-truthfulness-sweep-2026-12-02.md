# Full truthfulness-sweep audit — GemRB.js vs GemRB oracle (2026-12-02)

> Full-project line-by-line sanity + parity audit against `_refs_/gemrb-master` (C++) and
> `_refs_/gemrb-master/gemrb/GUIScripts` (Python), run with 14 audit subagents over 8 slices
> (every engine file assigned; hosts/scripts audited for rule conformance). READ-ONLY sweep;
> no code was modified. Consolidated per rule 20; findings remain open until fixed and moved
> to `found-issues.md` by their fixing rounds.
>
> **Severity key:** P0 = behavior divergence / bug · P1 = minor divergence, missing law, or
> inaccurate cite · P2 = note/question/latent-only.

---

## Verdict at a glance

The port is in strong shape: **no behavioral divergence** was found in the vast majority of
the engine (effects queue, all 375 FXOpcodes handlers, projectile pipeline, CharAnimations,
GUI core, streams, resource manager, pathfinder core, importers' algorithms, boot init order,
byte-identical vendored data). What the sweep did find:

- **6 P0 bugs** — all real, all pinning-test-worthy (below).
- **~30 P1 divergences/cite errors** — mostly stale `File.cpp:NN` cites against the current
  oracle revision, plus a handful of missing upstream sub-branches.
- **~60 P2 notes** — documented deviations, defensive seams, latent-only edges.

| #   | P0  | Where                                                    | What                                                                                                                                                                                   |
| --- | --- | -------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | P0  | `core/Scriptable/Actor.js:5812`                          | `hitter?.type` typo (property is `Type`) → `damager` always null; BG2 damage messages degrade; immune-to-damage branch dead                                                            |
| 2   | P0  | `core/Game.js:291`                                       | `getPC(onlyAlive)` lets dead PCs consume slots (upstream skips them); comment states the opposite of the oracle                                                                        |
| 3   | P0  | `core/GUI/GameControl.js:1610–1621`                      | gamepad switch compares numeric `ce.button` against strings `"Y"/"X"/"BACK"` → Y/X/BACK dead; default arm doesn't call `super`                                                         |
| 4   | P0  | `GUIScripts/GUISTORE.js:649,1096,915,1287`               | store window: item buttons never `setValue(i)` (OpenBag always row 0); heal + identify scrollbars never sync `TopIndex`; `ButtonState.ENABLED` doesn't exist (→ `setState(undefined)`) |
| 5   | P0  | `GUIScripts/GUIINV.js:79` + `InventoryCommon.js:345`     | `selectPickerColor` called without `pc` → TypeError on colour-button click; 0-based slot 0 (helmet) treated as empty (`slot ?` truthiness)                                             |
| 6   | P0  | `GUIScripts/DualClass.js:414` + `LUProfsSelection.js:88` | dual-classing into a priest class yields no priest spells (grant/stripping order inverted); kitted PCs get base-class proficiency star caps                                            |

**Engine-purity gate:** 0 errors / 0 warnings over 437 engine files (`scripts/engine-purity.mjs`).
**Vendored data:** all 317 files in `packages/engine/src/data/**` byte-identical to the pinned
GemRB checkout.

---

## P0 findings (detail)

1. **Actor.js:5812 — combat-feedback `damager` always null.** `hitter?.type === 0` — the
   property is `Type` (`core/Scriptable/Scriptable.js:292`); same file uses `.Type` correctly
   at :7592/:10368/:10458. Oracle `Actor.cpp:4583–4680`. Dead: the "<DAMAGER> did <AMOUNT>
   damage to <DAMAGEE>" path (JS:5872–5882), the detailed "from <DAMAGER>" variant
   (JS:5856), and the `DR_IMMUNE && damager` branch (JS:5885–5896). Feedback-only; mechanical
   combat unaffected. Fix: `hitter?.Type === ScriptableType.ST_ACTOR`.

2. **Game.js:291 — `getPC(pc, onlyAlive)` slot semantics.** Upstream (`Game.cpp:222–239`)
   skips dead PCs without consuming slots; JS indexes then tests, so with a dead PC every
   `onlyAlive` caller shifts by one (restParty heal loop Game.js:763, leader lookups
   :696/:731/:1904, SaveGameIterator CanSave, Map.getItemByDialog, Rest castOnRest). Fix:
   port the skip-dead loop; correct the comment.

3. **GameControl.js:1610–1621 — gamepad buttons dead.** `switch` on string cases vs numeric
   `ControllerButton` (Y=3, X=2, BACK=4; EventMgr.h:73–89; oracle GameControl.cpp:2491–2504).
   Also `default:` must `return super.onControllerButtonDown(ce)` (A/B/stick/dpad handling,
   View.js:342+). Window.js:883 and View.js:342 already correct.

4. **GUISTORE.js — four independent store-window bugs.** (a) :649–660 shopping item buttons
   never `setValue(i)` → OpenBag (`:385,397`) always operates row 0 (upstream
   SetVarAssoc Left/RightIndex, GUISTORE.py:346,355). (b) :1096 the final
   `setAction(ValueChange, update)` overwrites the :972–976 callback syncing `TopIndex` →
   heal scrollbar dead (GUISTORE.py:744–747). (c) :915/:813 identify window never
   `bindDictVariable`s the scrollbar at all (GUISTORE.py:105,514–516). (d) :1287/:1423/:1478
   `ButtonState.ENABLED` is undefined in `core/GUI/Button.js:72–81`
   (`IE_GUI_BUTTON_ENABLED == 0 == UNPRESSED`, GUIDefines.py:115–116) → `setState(undefined)`
   silently corrupts state (range guard passes on `undefined`).

5. **GUIINV.js:79 + InventoryCommon.js:345.** (a) `selectPickerColor(svc, stat)` called
   without `pc`; `PaperDoll.js:238` immediately dereferences it → TypeError on both colour
   buttons (62/63); picker never opens (PaperDoll.py:330–334). (b) `slot ? pick : null`
   treats 0-based slot 0 (helmet, GemRB slot 1) as absent → helmet has no click handlers
   (InventoryCommon.py:798–801). Fix: `slot != null`.

6. **DualClass.js:414–417 + LUProfsSelection.js:88–104.** (a) Priest-spell grant order
   inverted vs `DualClass.py:169–182`: JS learns priest spells and sets the slot _before_
   `svc.dualClass`, and the core seam (`core/DualClass.js:172,133–142`) unconditionally
   strips them afterwards → dualing into cleric/paladin/ranger yields no priest spells.
   Fix: grant after a successful dual, or pass the mask into the core seam (like
   `newMageSpells`). (b) `buildRows` never consults the kit's proficiency column
   (KitList col 5, `LUProfsSelection.py:229–236`) → kitted PCs get base-class per-weapon
   max stars, wrong assignable budget and ceiling.

---

## P1 findings

### Behavior / missing laws

- **boot.js:3186** — cite off by 3 (`Interface::audioPlayback` at `Interface.cpp:1148`).
- **boot.js:2163–2171** — gametime fallback silently substitutes the vendored BG2 table
  where upstream throws (`Interface.cpp:896–902`); needs a rule-12 WARNING at the branch.
- **platform-web/save-filesystem.js:408–434** — save-slot delete outside a draft: unlink
  mutates the overlay only; the following `removeDirectory` refresh resurrects the deleted
  entries from the stale disk manifest → permanent OPFS leak + RAM multiplication
  (upstream DelTree removes bytes outright; `VFS.cpp:637–645`, `SaveGameIterator.cpp:706–714`).
- **platform-node/filesystem.js:214–227** — EEXIST+isDirectory stricter than upstream
  `MakeDirectory` (`VFS.cpp:439–456`); document or match.
- **platform-web/input.js:118–135** — raw event queue unbounded if polling stops; cap it
  like audio's CANCELLED_CAP.
- **Importer format gaps** (all verified against upstream): BMP `normShift` signed-mask
  bug → alpha=red for V3/V5 BI_BITFIELDS (BMPImporter.js:172–177); TIS `pvrzName` drops
  the night `N` → wrong PVRZ for every EE night tileset (TISImporter.js:120–126);
  GAM bestiary read from the wrong stream position (GAMImporter.js:~740,
  GAMImporter.cpp:278–288); ARE header missing the PST AUTOMAP_INI dword skip → every
  later PST field shifted 4 bytes (AREFormat.js:200–210, AREImporter.cpp:376–380) and the
  `pst && STATE_DEAD && MC_REMOVE_CORPSE` rule absent (AREImporter.cpp:1113–1117);
  ITM V1.1 (every PST item) rejected (ITMImporter.js:~415); item effects never stamped
  `SourceRef/SourceType` (ITMImporter vs upstream GetFeature); SPL V2.0 rejected
  (SPLImporter.js); GAM savedLocations read for non-BG2 versions (GAMImporter.js).
- **FXOpcodes handlers.js** — (a) `strPre` missing the post-apply 18/xx `IE_STREXTRA` step
  for p2==3 (FXOpcodes.cpp:2340–2373); (b) `Color:BriefRGB` (0x20) and (c) `Reveal:Magic`
  (0xe1) omit the explicit phase `0` 5th arg → GlobalColorMod never locks (Actor.cpp:8120–8152).
- **PSTOpcodes.js** — `fx_overlay` uses `"Color:PulseRGB"/"Color:SetRGB"` where the oracle
  uses the _Global_ refs in all six overlay arms (PSTOpcodes.cpp:695–696,792,806,842,888,926)
  — distinct opcodes, distinct handlers; `fx_play_bam_blended` misses the `(Parameter2 & 1)`
  default-duration branch (PSTOpcodes.cpp:186–191); VVC durations use `gameTime` instead of
  `Ticks` (:1003,:947) — two different clocks, skew under pause.
- **Actor.js combat seams never wired in production** (boot.js injects ability tables but
  not `isDualWielding`/`getWeapon`/`usedWeaponPresent`/`getStars`) → single-weapon
  WSB.ACBase + sword-and-shield WSB.ACMissile AC bonuses dead, dual-wield to-hit branch
  and iwd2 offhand +2 APR never run (Actor.cpp:7246–7263, 7075–7086, 6700–6704).
- **Actor.js:3954** — WeaponIneffective feedback spoken by the defender; upstream the
  attacker (`Actor.cpp:7794–7797`).
- **Actor.js:3792** — resolves "DamageBonusModifier" where C++ uses "DamageBonusModifier2"
  (`Actor.cpp:228–229`).
- **Actor.js:3124–3125** — 3ed saves pass feat _names_ into `hasFeat`; boot never injects
  `hasFeat` → feat 0 tested instead of SnakeBlood/ResistPoison (Actor.cpp:3327–3329).
- **Actor.js:2295** — target weaponInfo indexed with the defender's hand; upstream the
  attacker's (upstream quirk, Actor.cpp:7113–7115).
- **Actor.js:2929** — svc `IMM_GUARDIAN` default 0; C++ `0x80000000` (EffectQueue.h:77) →
  Guardian Mantle immunity can never trigger.
- **PCStatStruct.js:355,372** — `registerFavorite` compares resrefs case-sensitively;
  C++ ResRef equality is strnicmp (`ie_types.h:104`).
- **GUIScripts:** GUIOPT video options never persist (no save-on-close, GUIOPT.py:127–141);
  GUIOPTExtra Cancel still writes config (GUIOPTExtra.py:89–90); main Return/quit-dialog
  hotkeys (MakeDefault/MakeEscape) unbound; feedback `|= 64` omitted (GUIOPT.py:367);
  LevelUp Done missing MakeEscape (LevelUp.py:76–78, the anti-stacking guard); GUISTORE
  titles raw instead of uppercased (:969–975); identify window unfiltered backpack
  (:1388); room icons don't select (RentIndex); selectPC on-change resets unported
  (:990–1008); PaperDoll CENTER_PICTURES unconditional (IWD2-only upstream,
  PaperDoll.py:158–159); inventory paper-doll omits SetPLT + SetupEquipment overlays
  (bg2/GUIINV.py:141–158, PaperDoll setup :338–368); InventoryCommon ground-item
  abilities button lacks the `!ground` guard (:427); MenuWindow BG1 rest-button
  OP_SET→OR (MenuWindow.py:212); PortraitWindow:466 runtime FRAME_PC_TARGET border
  has no upstream counterpart (undocumented addition).
- **Window.js** — missing `isOpaque()` override (`Window.h:139`:
  `(Flags() & AlphaChannel) == 0`); culling/hit-test diverge in both directions.
- **System/FileFilters.js:31–42** — signed/unsigned divergence: filename starting with
  `.` matches in JS, not upstream (`FileFilters.h:33–46`).
- **Stale cite batches** (bodies verified correct; re-pin): Map.js (11 cites), MapMgr-era
  MoviePlayer.js (11 cites, +8 shift), DirectoryImporter.js (12), ZLibManager (2),
  ACMReader (4, sparse-table materially wrong → `unpacker.cpp:31–41`), Sprite2D/SpriteSheet/
  Region/Tile/TileOverlay/Palette/Bitmap/FogRenderer enum block, PSTOpcodes header cites,
  Actor.js GetToHit/GetTHAbilityBonus/GetNumberOfAttacks (cited ranges are unrelated
  functions), GameControl GUIScripts cites, CharGen*/GUIClasses/LevelUp/LU*/DualClass
  Python cite batches, DialogLinks ±2.

### Resolved during the sweep (disproven — keep for the record)

- `Movable.js:766` truthiness cancel: safe — path-request ids are 2…65534, never 0
  (PathFinderRequest.h:193–227). Withdrawn.
- FXOpcodes registry-count arithmetic (375 vs 664): the JS table mirrors the C++ 375-name
  table exactly (C++ has 664 opcodes total, only 375 named in the table; name-keyed binding
  via effects.ids is upstream-faithful). Resolved by the full 375/375 handler sweep.

---

## P2 notes (selection; full lists in the slice reports)

- **Inherited upstream hazards ported verbatim:** MoviePlayer `timerWait` zero-frameWait
  hang (MoviePlayer.cpp:110–121); FX `Spell:Remove` unbounded depletion loop (JS adds a
  documented 1024 clamp — rule 21, keep).
- **Deliberate defensive deviations (documented, keep):** AnimationFactory FLT bounds
  guard; PathFinder gen-wrap restart (fixes upstream's 2³²-search latent bug), zero-stepTime
  rejection, retreatLimit; TileProps malformed-input refusal; GameData upgradeRandomItem
  range guard; boot `checkForReplacementActor` UB guard; GameObject `hasPlayerClass`
  default; ParseBCS 1024-byte line cap; `#` delimiter extension in ParseText.
- **Undocumented or lightly-documented seams worth one comment each:** Scriptable.js:873
  `processActions` needs try/finally for `CurrentActionInterruptible`; Movable randomWalk
  spin-branch shallow action copy (should mirror ParamCopy); no-map fallback synthesis;
  doStep cutscene default-true; Selectable `select` missing `& 0xffff`; OverHeadText
  resolved-colour not persisted; initQuickSlot missing DEBUG log; Door `(signed)` cast
  nuance; CombatInfo dump() methods unported; EffectQueue ProbabilityRangeMax missing
  `& 0xffff` (EffectQueue.cpp:1170–1172); Particles/applyGlobalTint shared-table aliasing;
  AreaAnimation Pos reference aliasing in copyFrom/initAnimation; AreaAnimation.js:128
  throw-vs-assert; GUIScript `getSpellCastOn` ""-vs-formatted-resref; `changeContainerItem`
  pile-creation vs find-only; GUIScript/GUISTORE modal default/escape buttons;
  input queue cap; soak scripts' bare `catch {}`; mem-watchdog prefix-path matching.
- **Duplication risk (rule 4):** `LUCommon.js:110–333` vs `core/CharGen.js:693–930` —
  setupSavingThrows/Thaco/Lore/HP exist in two JS homes (comment-acknowledged in core;
  record in decisions.md).
- **Internal defaults vs upstream:** GameCheck `maxPartySize` default 6 vs upstream
  0-at-import; MenuWindow gears `?? true` inversion (harmless with boot svc);
  MessageWindow MWinBG fallback polarity.
- **Logger INTERNAL level (Logger.js:9):** JS implements the documented intent; the
  compiled oracle's gate drops every message (Logging.cpp:40). Contest for decisions.md.
- **Not verified, honestly:** BIK/MVE codec internals (stubs, deferred); full
  GUIScript.cpp binding sweep beyond the 57 exported functions; a handful of trivial
  self-cited ActionLinks entries; Map.js draw/stencil raster (host seam, structural check
  only); `getClassLevelInfo(multiclass)` equivalence (assumed from wiring).

---

## Coverage by slice

| Slice                                                                                            | Files                                                                                                                                                                                                 | Verdict                                                                                                                                                                                                                                                                                                                                                                                    |
| ------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| core/GameScript + Scriptable (r1)                                                                | ParseBCS, GameScript, ScriptLinks, ScriptFlags, ParseText, Targets, StatTriggerLinks, TravelLinks, JournalLinks                                                                                       | CLEAN (P2s)                                                                                                                                                                                                                                                                                                                                                                                |
| core/GameScript rest (r2)                                                                        | VariableLinks, DialogLinks, ActionParams, GSUtils, Matching, ScriptTables, ActionLinks, StatTriggerLinks                                                                                              | CLEAN/DIVERGES-minor (case-sensitivity P2s); 624/624 + 421-table machine diff, flags identical                                                                                                                                                                                                                                                                                             |
| core/Scriptable rest                                                                             | Scriptable, Movable, Container, Door, InfoPoint, Highlightable, OverHeadText, PCStatStruct, CombatInfo, Selectable, TileObject                                                                        | CLEAN (P2s; PCStatStruct P1 case-sensitivity)                                                                                                                                                                                                                                                                                                                                              |
| Scriptable/Actor.js (11,152 lines)                                                               | Actor.js                                                                                                                                                                                              | DIVERGES (P0 ×1, P1 ×6; PCFs, attack chain, saves 2ed, level tables, animation CLEAN)                                                                                                                                                                                                                                                                                                      |
| Effects/visual cluster                                                                           | Effect, EffectQueue, EffectQueueFactory, Animation, AnimationFactory, AreaAnimation, CharAnimations, ScriptedAnimation, VEFObject, Particles, Projectile, ProjectileMgr, ProjectileServer, Compressor | CLEAN (P2s)                                                                                                                                                                                                                                                                                                                                                                                |
| Sprite/geometry cluster (29 files)                                                               | Sprite2D…Avatars                                                                                                                                                                                      | CLEAN behavior (P1 cite batches; Palette float ±1)                                                                                                                                                                                                                                                                                                                                         |
| Core world-state (64 files)                                                                      | Game…Callback                                                                                                                                                                                         | CLEAN except Game.js P0; Map.js cites                                                                                                                                                                                                                                                                                                                                                      |
| core/GUI + Video/Audio/Streams/Logging/System/Strings/Resources                                  | all                                                                                                                                                                                                   | CLEAN except GameControl P0, Window.js isOpaque, FileFilters                                                                                                                                                                                                                                                                                                                               |
| GUIScripts (all ~60 JS files, incl. chargen, store, level-up, journal, options, portraits, menu) | every file                                                                                                                                                                                            | Chargen GUICG1–24, GUIMG/GUIPR/Spellbook/GUISONGS, Container, ieRestype, GUIMA/GUIJRNL/CommonTables/BGCommon/PartyReform, GUICommon, Clock, GameCheck, CommonWindow, Console, LUSkills/LUSpell/LUHLA, LUCommon: CLEAN. GUIOPT/GUIOPTExtra/LevelUp/GUISTORE/InventoryCommon/GUIINV/PaperDoll/DualClass/LUProfsSelection/PortraitWindow/MenuWindow/MessageWindow: DIVERGES (P0s above + P1s) |
| plugins — importers (30 dirs)                                                                    | 2DA…WMP                                                                                                                                                                                               | CLEAN except BMP/TIS/GAM/ARE-Format/ITM/SPL (P1s above)                                                                                                                                                                                                                                                                                                                                    |
| plugins — opcodes/media                                                                          | FXOpcodes (all 375 handlers), IWDOpcodes, PSTOpcodes, GUIScript, SDLAudio/Video, OpenALAudio, ACMReader, ZLibManager, DirectoryImporter, MoviePlayer                                                  | CLEAN except PSTOpcodes overlay P0 + P1s above; BIK/MVE stubs unverified                                                                                                                                                                                                                                                                                                                   |
| boot + platforms + hosts + scripts                                                               | boot.js, index.js, data/** (317 files), platform-node, platform-web, apps/cli, apps/game, scripts/*.mjs                                                                                               | SEAM-OK/CLEAN; save-filesystem P1; engine purity 0/437; init order + all constants verified                                                                                                                                                                                                                                                                                                |

---

_Generated by the 2026-12-02 truthfulness sweep (14 audit subagents). Slice-level raw
reports are retained in the session scratchpad under `audit/`. Per repo rule 18, when
fixing these, move each row to `docs/engine/found-issues.md` (open) and mark
`fixed <round>` with the pinning test._

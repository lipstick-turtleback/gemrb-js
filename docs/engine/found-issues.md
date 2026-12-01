# Found issues — game-logic verification ledger

Every discrepancy found while verifying the ported game logic against the GemRB
oracle (`_blobs_/gemrb-master/gemrb/`) is recorded here in the same session, with a
UTC timestamp and a fix status. Fixed/disproven rows move to
[`found-issues-archive.md`](found-issues-archive.md). See AGENTS.md rule 18.

Status vocabulary: `open` (verified divergence, not yet fixed) · `disproven` ·
`fixed <round/commit>` (moved to the archive on fix). Wave 1 (combat/trading/
thieving/scripts/party, 2026-11-30 morning) is fully fixed — see the archive.

## r1648 (2026-12-02, wave-10 full-project audit — 7 HIGH · 60 MED · 166 LOW · 16 INFO, all `open`)

First audit with **100 % file coverage as a deliverable** (527 source files / 188,737 lines,
every file carrying a coverage row) and the first to separate _what is wrong_ from _what was
read_. Full detail, per-area coverage tables, LOW/INFO rows and the disproven record live in
[`audit-wave10-report.md`](audit-wave10-report.md); raw verifier reports in `grb-tmp/`
(gitignored). Nothing was fixed in this wave (rule 20: the record first).

### HIGH (7)

- **W10-FXA-1 (HIGH, open)** — `packages/engine/src/boot.js:1395–1560 ('createGameDataServices') + 2884–2891 + 2814–2817` vs `core/ScriptedAnimation.cpp:526–538 ('UpdateSound' → 'GetAudioSettings().ConfigPresetByChannel(SFXChannel::Hits)' + 'AudioPlayback::Play'), :365–383 ('SetPalette' → 'core->GetPalett`: No VVC sound ever plays and VVC gradient palettes are always empty. 'GameData.getScriptedAnimation' builds every 'ScriptedAnimation' with 'audio: this.services.audio', 'getPalette16: this.services.getPalette16 ?? (() => [])', 'getDictionary: this.services.getDictionary', but 'createGameDataServices' never defines 'audio'…
- **W10-GUISA-1 (HIGH, open)** — `packages/engine/src/GUIScripts/InventoryCommon.js:744` vs `GUIScripts/InventoryCommon.py:1120-1124 ('Button.SetTooltip (item["ItemName"])' — the Python binding resolves a strref), GUIScripts/InventoryCommon.py:1112-1119`: every occupied inventory / container slot shows the item's StrRef number as its tooltip instead of the item name. 'button.setTooltip(item.getItemName(!unknownName))' passes an integer StrRef into 'View.setTooltip', which is 'String(v).trim()'; the number-resolving wrapper exists and is used two lines earlier for the _empty_-slot tooltips ('setViewTooltip', GUIScript.js:1443-1448)…
- **W10-GUISB-1 (HIGH, open)** — `packages/engine/src/GUIScripts/StartOpt.js:89` vs `GUIScripts/bg2/StartOpt.py:61 ('BackButton.MakeEscape()'); GUIClasses.py:346-350 (the binding)`: the BG2:EE main-menu Options page throws on entry: 'backButton.makeEscape()' names a method that exists nowhere in the engine ('Button' has 'setHotKey'/'unregisterHotKey'/'handleHotKey' only). 'onLoad' raises 'TypeError' at its last statement every time Start2 → Options is opened; nothing on the path catches ('Interface.js:3500' → 'boot.js:3541-3556' → 'fn(...)').
- **W10-ITEM-1 (HIGH, open)** — `packages/engine/src/core/LevelUp.js:103 (law in 'core/CharGen.js:845–846')` vs `GUIScripts/LUCommon.py:390–403`: Level-up HP ignores the kit 'hpclass.2da' row. Upstream overrides the class name with the kit row when 'IsAnyEE && Kit && KitList[KitRow].CLASS == Class[i]' before reading 'hpclass[..].TABLE'; 'core/CharGen.js:845' only ever asks 'hpclass' for the base-class row…
- **W10-PLG-1 (HIGH, open)** — `packages/engine/src/plugins/TLKImporter/TLKImporter.js:405–427` vs `plugins/TLKImporter/TLKImporter.cpp:396–412`: 'getString()' has no sound branch: upstream, when '(type & 2) && (flags & SOUND) && !SoundResRef.IsEmpty()', plays the entry's sound ('PlaySpeech' for 'ERROR*' → 'SFXChannel::Narrator', else 'Play', 'interrupt = (flags & ALLOW_ZERO) == 0') and sets/clears 'core->strrefHandle'. The port never tests 'type & 2', never plays, and has no 'strrefHandle' — so every string-attached sound is silent (dialog voice-over…
- **W10-PLG-2 (HIGH, open)** — `packages/engine/src/plugins/MUSImporter/MUSImporter.js:144,169` vs `plugins/MUSImporter/MUSImporter.cpp:108–110`: transcript of 'pls.PLLoop = pls.PLTag;' became 'pls.PLLoop = tag;' — the whole '{value, consumed}' record is stored instead of 'tag.value'; the very next statement ('pls.PLLoop.slice(0, MUS_SIZE)') then throws on real data
- **W10-SVC-1 (HIGH, open)** — `'packages/engine/src/boot.js:654–657'` vs `'core/Interface.cpp:502–511'`: The TLK search path is hardcoded to '<root>/dialog.tlk' then 'lang/en_US/dialog.tlk'; it ignores 'config.GameLanguagePath', which the same codebase already threads everywhere else. Any install whose language is not English (or where the host/ini sets a language) boots with 'tlk = null' and therefore _empty text for every string in the game_, silently.

### MED (60)

| id           | subsystem  | port location                                                                     | finding (open)                                                                                                                                                                                                      |
| ------------ | ---------- | --------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| W10-FXA-2    | effects-a  | packages/engine/src/boot.js:2352–2430 ('fxServices'), used at 2738/2390/2519      | The shared 'fxServices' literal that every actor/projectile 'EffectQueue' is built from supplies none of 'pstflags', 'iwd2fx', 'getSpellProt', 'getHour', 'getGlobal', 'inventory'…                                 |
| W10-FXA-3    | effects-a  | packages/engine/src/core/EffectQueue.js:1578–1650 ('addEffectToTarget' cases 3/4… | Area fan-out iterates actors forward ('for (const actor of s.getActors(...))', backed by 'map.actors' in insertion order) where upstream iterates in reverse…                                                       |
| W10-FXA-4    | effects-a  | packages/engine/src/core/Spellbook.js:785–793                                     | 'Spellbook' only has the private 'FindSpellInfo(level, type, name)' overload (:1025–1036). The public resref+type overload that 'GemRB.GetSpelldataIndex' binds ('plugins/GUIScript/GUIScript.cpp:8446'…            |
| W10-FXA-5    | effects-a  | packages/engine/src/core/RNG.js:156–171 (no 'seedInstance' caller anywhere)       | The RNG singleton is never seeded in the live engine ('grep -rn seedInstance' → only 'RNG.js' and the 'index.js' re-export). Every boot therefore starts at mt19937_64's default seed 5489…                         |
| W10-GS-1     | gamescript | packages/engine/test/action-flags-parity.test.js:1–40                             | No committed pin for trigger-flag parity. The only whole-table flag pin covers 'actionnames[]'; the 425-row 'triggernames[]' table (which decides 'TF_CONDITION', 'TF_HAS_OBJECT'→'TF_MISSING_OBJECT'…              |
| W10-GUISC-1  | guisc      | packages/engine/src/GUIScripts/ActionsWindow.js:1-1261 (module exports: :156,:18… | 35 'keymap.2da' rows (Guard, Turn_Undead, Battle_Song, Cast_Spell, Use_Item, Dialog, Thieving, Stealth, Trap_Detection, Group_Stop, Group_Attack, Special_Abilities, Equip_Melee_Weapon, Equip_Range_Weapon…        |
| W10-GUISC-2  | guisc      | packages/engine/src/GUIScripts/Console.js:45-52,122,127,133,143,148,155,163       | every console shorthand ('gps', 'sps', 'mta', 'cc', 'cv', 'debug', 'cast', 'ci') resolves its engine seam off 'svc', but the facade that 'runGUIScript' hands a non-bound module ('guiScriptSvc()'…                 |
| W10-GUISC-3  | guisc      | packages/engine/src/plugins/PNGImporter/PNGImporter.js:1-151 (header :4-6…        | the file is a PNG encoder with no ImageMgr decoder at all: no 'Import', 'GetSprite2D', 'GetPalette', no registration for 'IE_PNG_CLASS_ID' (0x040b) — yet its metadata claims "Readiness: 100% (verified) / 100% (… |
| W10-GUISC-4  | guisc      | apps/game/main.js:2242-2260                                                       | the browser host runs a per-tick "fallback AI": any hostile, non-party, script-less actor with a live 'LastAttacker' gets 'eng.textCompiler.generateActionDirect("NIDSpecial3()"…                                   |
| W10-GUIS2-1  | guisc2     | packages/engine/src/GUIScripts/GUISTORE.js:349-350, 441                           | In bag/container mode the shopping window's close-container button (control 50) is dead and invisible: the port does 'getControl(50).setFlags(NO_IMAGE, OR)…                                                        |
| W10-GUIS2-7  | guisc2     | packages/engine/src/GUIScripts/GUIINV.js:100-104                                  | the two clothing-colour buttons of the BG2:EE inventory window are never bound: 'initInventoryWindow' logs '"GUIINV: clothing colour pickers are unavailable"' and returns…                                         |
| W10-GUIS2-8  | guisc2     | packages/engine/src/GUIScripts/InventoryCommon.js:298-345 ('bindItemSlotActions'… | the four hover handlers have no JS counterpart, so dragging an item over a slot never highlights the target: upstream's 'MouseEnterSlot' re-runs 'UpdateSlot' and sets 'SELECTED' when the dragged item is usable…  |
| W10-GUIS2-9  | guisc2     | packages/engine/src/GUIScripts/GUIINV.js:105-121, 127-129                         | the inventory window's close hook is never registered: upstream's 'InventoryClosed' drops a cursor-held item back into the inventory (then on the ground if that fails) and then calls 'TopWindowClosed'…           |
| W10-GUISA-2  | guiscA     | packages/engine/src/GUIScripts/ActionsWindow.js:1012-1014                         | on the spell sub-row of the shipped BG2:EE action bar the port nulls both the right-click and the shift-click action of every spell button and binds Click only…                                                    |
| W10-GUISA-3  | guiscA     | packages/engine/src/GUIScripts/ActionsWindow.js:975-982                           | the spell row's right-scroll arrow never clamps and never stores 'TopIndex': the port does 'topIndex += 10' only. Upstream computes 'Max' ('GetMemorizedSpellsCount(pc, Type, -1, 1)'…                              |
| W10-GUISA-4  | guiscA     | packages/engine/src/GUIScripts/ActionsWindow.js:1146-1190 ('refresh' dispatch)    | 'refresh()' handles only STANDARD / EQUIPMENT / SPELLS / INNATES / QSPELLS / QWEAPONS / QITEMS / WEAPONSETS / CONFIGUREBAR; the other four action levels fall through to the STANDARD row…                          |
| W10-GUISA-5  | guiscA     | packages/engine/src/GUIScripts/LevelUp.js:165-215 (no 'hideSkills')               | the level-up window's unconditional pre-hide of the four thief-skill rows is missing. Upstream blanks labels '0x10000000+32+i'…                                                                                     |
| W10-GUISA-6  | guiscA     | packages/engine/src/GUIScripts/InventoryCommon.js:634-641                         | the "Abilities" dialog's Done handler makes an extra engine-state write: 'pc.inventory.setEquipped(pc.inventory.getEquipped(), selected)' plus 'pc.inventory.cacheAllWeaponInfo()'…                                 |
| W10-GUISA-18 | guiscA     | packages/engine/src/GUIScripts/LUSpellSelection.js:75-78, 300-352                 | BG1 / IWD2 mage chargen never runs the learning pass. Upstream 'OpenSpellsWindow' always lists the _learnable_ spells (':186-190' deletes the ones already known) and only after the picks are spent does 'SpellsD… |
| W10-GUISB-2  | guiscB     | packages/engine/test/r1632-wave9-highs.test.js:183-188, 240-244                   | the only pin on 'StartOpt.onLoad' asserts a mock's invented behaviour: its 'mkControl()' defines 'makeEscape()'/'makeDefault()' and the test asserts 'controls[11].escape === true'…                                |
| W10-GUISB-3  | guiscB     | packages/engine/src/GUIScripts/DemoEnd.js:66                                      | the same missing-method crash in the demo end-splash script ('button.makeDefault()'), so the closing slides never open. Demo pack only, hence MED.                                                                  |
| W10-GUISB-4  | guiscB     | packages/engine/src/GUIScripts/GUIOPT.js:75, 76, 147, 149-151                     | the options pane's Load Game / Save Game / Quit Game buttons are bound to three host callbacks ('svc.onLoad/onSave/onQuit') instead of the engine mechanisms…                                                       |
| W10-GUISB-5  | guiscB     | packages/engine/src/GUIScripts/GUIMA.js:84                                        | the farsight map ('ShowMap') binds the map control to 'VIEW_NOTES' (1) where upstream binds 'REVEAL_MAP' (3)…                                                                                                       |
| W10-GUISB-6  | guiscB     | packages/engine/src/GUIScripts/GUIOPTControls.js:51-55 with GUIOPT.js:176-199     | the mouse-scroll-speed slider gets no change action ('sliderActions' holds only 'Tooltips'), so 'SetMouseScrollSpeed' never runs and the engine keeps its boot value for the session.                               |
| W10-GUISB-7  | guiscB     | packages/engine/src/GUIScripts/GUISAVE.js:165                                     | "Save and Quit" never quits: the close handler reads the flag from the _game-globals_ store ('svc.getGameVar', GAM namespace; boot.js:5245) while GUIOPT writes it to the _GUI dictionary_ ('svc.gs.setVar'…        |
| W10-GUISB-8  | guiscB     | packages/engine/src/GUIScripts/GUILOAD.js:162-172, 189, 246-270                   | loading from inside a running game skips three upstream steps: (a) the confirmation's Load button calls the load directly instead of 'QuitGame'-then-deferred-'LoadGamePress'…                                      |
| W10-GUISB-9  | guiscB     | packages/engine/src/GUIScripts/GUISAVE.js:14-22, 51-53, 76-108                    | the save window's control table is the BG2 arm only ('ROWS = 4', BG2 offsets, BG2 strrefs as module constants)…                                                                                                     |
| W10-GUISB-10 | guiscB     | packages/engine/src/GUIScripts/GUIOPT.js:319-345, 400-431                         | the options pages' per-game branches are collapsed to the BG2/EE arm, so on IWD1/IWD2 the windows are wrong: (a) gameplay shows Heal Party on Rest where IWD1/2 upstream shows Maximum HP ('OptCheckbox(15136,50,4… |
| W10-GUISC3-1 | guiscC     | packages/engine/src/GUIScripts/Clock.js:65 (same at :83)                          | The pause dial's hour face is computed from ticks as if they were seconds. Upstream 'GemRB.GetGameTime()' = 'game->GameTime / core->Time.defaultTicksPerSec' (seconds, GUIScript.cpp:4782)…                         |
| W10-GUISC3-2 | guiscC     | packages/engine/src/GUIScripts/GUICommon.js:450-462                               | Same units bug in 'SetGamedaysAndHourToken': GAMEDAY/GAMEDAYS/HOUR/DAY/MINUTE/DURATION/DURATIONNOAND are all derived from 'game.gameTime' treated as seconds…                                                       |
| W10-GUISC3-4 | guiscC     | packages/engine/src/GUIScripts/GUICommon.js (no 'selectAllOnPress')…              | 'GUICommon.SelectAllOnPress' has no counterpart; both call sites invent 'svc.selectAll?.()', a seam present on neither services table ('grep -F selectAll packages/engine/src/boot.js apps/game/gui-window.js' → 0… |
| W10-GUISC3-5 | guiscC     | packages/engine/src/GUIScripts/GUICommonWindows.js:419-429, 438-449, 405-411…     | The shared scripts' portrait/selection seams and their boolean game flags are only satisfied by the host table. 'guiScriptSvc()' ('boot.js:4744-4746') is '{...dialogGuiSvc()}'…                                    |
| W10-ITEM-2   | items      | packages/engine/src/core/LevelUp.js:103 vs GUIScripts/LUCommon.js:209             | Two divergent implementations of 'SetupHP': the GUIScripts copy is faithful (kit row, dual-class 'Levels[0]<=Levels[1]' early return, 'Dual[0]==3' kit-dual, IWD2 'GetAllClasses', divide-by-1)…                    |
| W10-ITEM-3   | items      | packages/engine/src/core/DualClass.js:68                                          | 'CanDualClass' ability minimums are compared against the modified stat ('actor.getStat'); upstream reads 'GemRB.GetPlayerStat(actor, stat, 1)' = 'GetCreatureStat(actor, stat, !BaseStat)' = the base stat…         |
| W10-ITEM-4   | items      | packages/engine/src/core/DualClass.js:50                                          | The "the only legal target is already the base class" refusal dropped upstream's 'KitIndex == 0' conjunct, so a kitted character whose only legal dual target is its own base class is refused where upstream allo… |
| W10-ITEM-5   | items      | packages/engine/src/core/DualClass.js:113–119                                     | The switch never grants the new class's level-1 class abilities ('GUICommon.AddClassAbilities(pc, ClassSkills[ClassName].ABILITIES)', CLAB column 0 of every row)…                                                  |
| W10-ITEM-6   | items      | packages/engine/src/core/LevelUp.js:64–85                                         | 'canLevelUp' diverges on the multiclass XP divisor and drops two game branches: (a) upstream divides XP by 'IsMultiClassed(actor,1)[0]' — the count from the multiclass bitmask — and iterates those class ids…     |
| W10-OPC-1    | opcodes    | packages/engine/src/plugins/FXOpcodes/handlers.js:2738                            | 'fxDisplayString' ('handlers.js:2714–2744') never reads 'Parameter2': the oracle sets 'target->overColor = Color(fx->Parameter2)' on every displayed string…                                                        |
| W10-OPC-2    | opcodes    | packages/engine/src/plugins/FXOpcodes/handlers.js:2717–2719                       | The SRC string-list half of 'fx_display_string' is replaced by a permanently-false guard: 'const str = null; if (str != null) {…}'…                                                                                 |
| W10-OPC-5    | opcodes    | packages/engine/src/boot.js:4184–4187                                             | 'buildPstOpcodes' is exported ('index.js:1392') but never registered — boot joins only FX + IWD. GemRB runs every opcode plugin's initializer for every game, so all three tables must join one list…               |
| W10-OPC-6    | opcodes    | packages/engine/src/plugins/EFFImporter/EFFImporter.js:161 → :56–77               | V1 feature records decode 'parameter1' signed ('readDwordSigned'), so every SPL/ITM effect enters the engine with a negative 'Parameter1' where GemRB holds the unsigned dword…                                     |
| W10-OPC-11   | opcodes    | packages/engine/src/plugins/FXOpcodes/handlers.js:3067 (and :1633)                | 'ctx.onEveryoneDead?.()' is never installed by boot/index, so the optional call silently no-ops. 'fxDeath' is masked ('target.die()' reaches 'Actor.js:4664', which does run 'GUIWORLD/DeathWindowPlot')…           |
| W10-OPC-12   | opcodes    | packages/engine/src/plugins/PSTOpcodes/PSTOpcodes.js:683 ('ctx.convertTiming')…   | 8 PST handler seams are read but supplied nowhere ('convertTiming', 'timeStop', 'affectAllInRange', 'randWord', 'hourSec'…                                                                                          |
| W10-PLG-3    | plugins    | packages/engine/src/plugins/ACMReader/ACMReader.js:221–224                        | still open W9-PLUGINS-2: the ACM port is a free 'decodeAcm()' that materialises the whole sample array ('new Int16Array(sampleCount)') and has no 'read_samples'/'ReadSamplesIntoChannels'…                         |
| W10-SCR-1    | scriptable | packages/engine/src/core/Scriptable/Actor.js:3850, :4833…                         | The game difficulty never reaches 'Actor.svc()', so three difficulty laws run the fallback instead of the configured level…                                                                                         |
| W10-SCR-2    | scriptable | packages/engine/src/core/Scriptable/Actor.js:2956 ('circleSize: 1')…              | 'VALID_TARGET' TALK's "can't talk to bats and birds" guard is dead code. 'svc().circleSize' is a hard-coded '1'; nothing supplies a real value ('grep': no 'circleSize:' service in 'boot.js')…                     |
| W10-SVC-2    | services   | 'packages/engine/src/boot.js:652–687, 2086, 3748, 4717'                           | The alternate (female) talk table 'dialogf.tlk' is never opened: boot supplies only 'getStringFrom', never the 'strings2' seam…                                                                                     |
| W10-SVC-3    | services   | 'packages/engine/src/boot.js:2182–2189' ('flushScriptText' ':6626')               | 'scriptTextQueue = scriptTextQueue.then(async () => …)' still has no rejection handler: the 'prefetchString' failure is caught…                                                                                     |
| W10-SVC-4    | services   | 'packages/engine/src/core/Streams/PosixFile.js:53–55, 66–68, 122–128'             | When the host filesystem exposes no 'writeFileSync', 'openRW' returns 'false', 'openNew' returns 'false' and 'close()' drops the whole buffered file with no log at all — a save silently disappears…               |
| W10-SVC-5    | services   | 'packages/engine/src/core/SrcMgr.js:33–43'                                        | The string count is read from the stream and used unvalidated: 'this.strings = new Array(size)' then 'while (size--) { readStrRef; readDword }' with no EOF/'StreamError' bound…                                    |
| W10-SVC-6    | services   | 'packages/engine/src/boot.js:4544–4565'                                           | An invented BG2:EE fix-up replaces the game's 'itemtype.2da' with the _vendored classic_ matrix merged by row index, and gives every EE-only row ('>= 39') mask '0'…                                                |
| W10-UIC-1    | uicore     | packages/engine/src/core/GUI/Slider.js:163                                        | Slider has no 'drawSelf'; only the deprecated 'drawImage(video)' delegate exists. 'View.draw' ('View.js:826–838') calls 'drawSelf'…                                                                                 |
| W10-UIC-2    | uicore     | packages/engine/src/core/GUI/TextEdit.js:112–121                                  | Background ('TextEditBG', a MOS) lookup goes through 'this.services?.getBackgroundSprite' — no 'View'/'Control' instance in the engine ever carries 'services', so the branch always misses…                        |
| W10-UIC-3    | uicore     | packages/engine/src/core/DisplayMessage.js:283–287                                | Invented 'services.displayMessage' host sink is consulted before 'target.overHead', so when a host supplies the sink the engine's own overhead-message state ('target.overHead.SetText') is never updated (the com… |
| W10-WORLD-1  | world      | packages/engine/src/core/PathFinder.js:386–391                                    | 'findPath' allocates a fresh 'BucketPriorityQueue' + 'Uint8Array/Int32Array/Uint32Array(w*h)' per call. 'reserve(w*h)' sizes 'costs'+'entryPointX/Y'+'entryCell' at 'cells + 3*min(cells,208000)' slots ⇒ ~1.6 MB…  |
| W10-WORLD-2  | world      | packages/engine/src/core/SaveGameAREExtractor.js:70,115                           | Both entry points take a fresh stream from 'saveGame.getSave()' and never close it (upstream 'delete saveGameStream' after 'copyRetainedAREs', same in 'extractByEntry')…                                           |
| W10-WORLD-3  | world      | packages/engine/src/core/PathFinderScheduler.js:203–226                           | Every 'sync()' with incoming requests does '#snapshots.clear()' then re-captures every map: 'tileProps.searchMap.slice()' (a full Uint8Array copy of the searchmap) + 'buildTraversabilitySnapshot(...)' (full map… |
| W10-WORLD-4  | world      | packages/engine/src/core/TraversabilityCache.js:60–87                             | 'buildTraversabilitySnapshot' is a second implementation of the token-stamping law ('TraversabilityCache::Update' is the one builder upstream; the worker only copies the cache's 'Data_t')…                        |
| W10-WORLD-5  | world      | apps/cli/index.js:23–37,337                                                       | 'grb area' renders through 'composeAreaView' (core/Video/AreaView.js) — a parallel area compositor (its own ARE→WED→TIS→RgbaCanvas chain, header: "day tilesets only, frame 0 of every animation…                   |
| W10-WORLD-6  | world      | packages/engine/src/core/TileProps.js:121–232                                     | Invented "decoded terrain" compatibility layer inside 'TileProps': a second constructor shape ('#initDecoded', plane arrays) plus 'searchMap'/'material'/'elevation'/'lighting' getters/setters…                    |

LOW (166) and INFO (16) rows are listed per area in the wave-10 report
(§ "The 166 LOW findings, by area"); they are open unless the area report marks them
`disproven`. Cross-cutting themes and the proposed fix order are in the report's last two
sections.

## r1632 (2026-12-01, wave-9 HIGH/MED sweep + ledger & hygiene rows) — pins in `packages/engine/test/r1632-wave9-highs.test.js` (10) and `r1632-untested-sources.test.js` (6)

Everything below was fixed or disproven in this round; the wave-9 section keeps the
rows with their updated status.

- **w9-GUISC-28 (HIGH) fixed r1632** — `resolveGUIScriptFunction` now falls back to a
  per-module case-insensitive export index (WeakMap, so nothing is retained past the
  module's own lifetime), so `MenuWindow.AIPress` → `aiPress` and
  `GUICommon.GetGUISpellButtonCount` → `getGUISpellButtonCount` resolve; exact and
  lowerFirst still win, an ambiguous case-pair resolves to nothing.
- **w9-UI-2 (HIGH) fixed r1632** — `runKeymapFunction`'s hard-coded 5-row list is gone:
  after the engine-owned rows (save/load boundary, `CommonWindow`, `MessageWindow`)
  and the interim host projection, every row goes through the script registry
  (`KeyMap.cpp:125–126`), a throwing handler is logged and the key still counts as
  consumed (RunPyFunction prints and continues), and `runGUIScript` now hands the
  full `GemRB` facade (`guiScriptSvc()`), not the narrower dialog slice — that is why
  `GUICommonWindows.ToggleAlwaysRun` (a previously dead keymap row) now actually
  flips `GameControl.AlwaysRun`.
- **w9-UI-1 / w9-GUISC-5 residual (HIGH) disproven for the BG2:EE target** — the last
  two unresolved `runGUI` pairs are upstream no-ops: `Maze.CreateMaze` exists only in
  `GUIScripts/pst/Maze.py` (BG2/EE have no `Maze` module, so upstream's
  `PyImport_ImportModule("Maze")` also fails), and `GUICommonWindows.OpenIdentifyWindow`
  is upstream's own `// FIXME: Implement this.` with no Python definition
  (Interface.cpp:768–772). Both keep the logged refusal.
- **w9-GUISC-2 (HIGH→MED) fixed r1632** — `GUIScripts/StartOpt.js`, `QuitGame.js` and
  `DemoEnd.js` ported from `GUIScripts/bg2/*.py` and registered; a probe confirms every
  `SetNextScript` target in the tree (34) now resolves. Main-menu Options reaches the
  GUIOPT 13 page (which needs the authored GUIOPT.CHU tree, see `known-issues.md`), and
  the credits/finale path can quit again. `Autodetect.py` is **not** ported on purpose:
  it is a config-time game-type detector (`GemRB.AddGameTypeHint` over the GamePath
  listing), which the host injects in this port; recorded in `decisions.md`.
- **w9-SCRIPTABLE-1 (HIGH) fixed r1632** — `Actor.svc().isInvisibleTo` defaulted to
  `() => false`; it is now the actor's own `isInvisibleTo(checker, flags)`
  (Actor.cpp:11482–11512), so `validTarget(GA_NO_HIDDEN)`, `getDefense`'s
  attacker-invisible DEX strip and self-invisible +4 AC, and
  `Matching::DoObjectChecks` all see invisibility/sanctuary/stealth. A non-actor
  Scriptable (no such method) reads as "not invisible", upstream's own answer.
- **w9-EFFECTS-1 (HIGH) fixed r1632** — `Spell.addCastingGlow` calls the seam with
  upstream's signature `PlayDirectional(Resource, SFXChannel::Casting, Pos,
Orientation)` (Spell.cpp:126–127) and boot installs it over `AudioPlayback`, so the
  cast sound plays and `caster.castingSound` is set.
- **w9-GAMESCRIPT-1 (HIGH) fixed r1632** — boot supplies `services.journalOptions`
  (`HasFeedback(FT_MISC)`, `core->GetString`, `DisplayMessage::GetStringReference`,
  `strings->GetStringBlock(...).Sound`) and `Journal.#notify` builds GemRB's own HTML
  markup ("\n[color=bcefbc]…[/color][p][color=ffd4a9]…[/color][/p]"), routes it through
  `DisplayMarkupString` (or `SetDisplayText` under ONSCREEN_TEXT) and plays the base
  string's sound (Game.cpp:1068–1098). The old `{type:"message", header, detail}`
  shape was a presentation stand-in and is gone.
- **w9-UI-4 (HIGH→MED) fixed for the store half r1632** — `runtime.setEventFlag` no
  longer diverts `EF_OPENSTORE` to the host subscription before setting the flag: the
  flag path is canonical and `HandleEvents` runs `GUISTORE.OpenStoreWindow`; the host's
  barter pane now observes that dispatch (`storeEvents.onOpen` fired from the runGUI
  seam). The `SelectionChanged`/`UpdateActionsWindow` `guiHooks` projections remain
  documented interim (they need the CHU windows the ported functions act on).
- **w9-SCRIPTABLE-8 (MED) fixed r1632** — `Highlightable.tryPickLock`/`tryDisarm` handed
  the **defsound macro names** (`DS_PICKLOCK`/`DS_PICKFAIL`/`DS_DISARMED`) to the
  resref-shaped `playSound` seam, so lock-pick, lock-pick-failure and disarm were
  silent plus a misleading missing-resource WARNING (Highlightable.cpp:198,202,306 are
  `PlayDefaultSound(id, SFXChannel::Hits)`). They now go through the shared `playDefSound`
  limb (ids 11/12/13 from `includes/defsounds.js`) and the pins assert the numeric id
  and the Hits channel.
- **w9-GAMESCRIPT-2 (MED, rule 21) fixed r1632** — `AddStoreItem`'s
  `while (int0Parameter--)` (Actions.cpp:7832) never terminates on a negative count and
  grew `store.items` until the process died; the port keeps the positive law and
  refuses a negative/non-integer count with a rule-12 ERROR (marked port addition —
  upstream has no bound here).
- **w9-SCRIPTABLE-5 (MED) fixed r1632** — `svc().realTime`/`svc().ticks` were frozen
  at 0, so the "fresh out of chargen" guard (Actor.cpp:2837–2840) was permanently true
  and a PC's HP re-gained its CON bonus on every delayed-HP refresh, while the
  immobile step reset (:2886) always read tick 0. Both now read `Game::RealTime` and
  `Game::Ticks` (Game derives from Scriptable, Scriptable.h:278) and are re-read per
  `svc()` call like `gameTime`.
- **MG-4 (MED) fixed r1632** — the missing-paperdoll WARNING now has a single owning
  site: `getPaperdollImages` logs `Log(WARNING,"GetPaperdollImage","BAM/PLT not found
for ref: {}", resref)` (CharAnimations.cpp:2991–2993) and `Button_SetPLT` no longer
  duplicates it.
- **L-7 (LOW) fixed r1632** — `scratch-textarea.js` removed from the repo root.
- **L-4 (MED) fixed for the engine + host r1632** — `GameData.statsSymbol`'s bare
  `catch` now names the failure once, boot's three `prefetchString(...).catch(()=>{})`
  log their rejection, `MainLogger.safeStringify` documents why it must stay silent
  (recursive logger), and `apps/game/main.js` + the web fs adapters log their swallowed
  rejections (localStorage probes, debug drawer state, shader choice, saved-folder
  reopen, cache directory unavailable, unreadable cache entry, HTTP directory listing
  failure, range-request fallback). Remaining platform catch blocks are lookup-miss
  paths whose `null` return IS the contract (a miss is not a failure) — recorded as
  accepted in `known-issues.md`.
- **L-5 (MED) fixed for the gameplay-relevant sources r1632** — new pins for
  `core/ServiceCache.js`, `core/Video/RgbaCanvas.js`, `core/VarFile.js`,
  `core/Audio/PlaybackConfig.js`, `GUIScripts/BGCommon.js`, `GUIScripts/ImportGame.js`.
  The rest of the untested list is comment-only placeholder headers
  (`includes/Predicates.js`, `RingBuffer.js`, `PythonConversions.js`, …) or media
  decoders with no ported body — recorded, not silently dropped.
- **L-6 (HIGH, ledger integrity) fixed r1632** — all 35 dangling `packages/core/*`
  targets/tests resolved (a record now points at its own mirror `.js`, or at the plugin
  that absorbed the old decoder; the stale `@grb/core` test paths are dropped with a
  note), 42 notes no longer cite the deleted packages, and the 159 target-less records
  carry the generated mirror target. Re-probe: 492 files, 0 dangling targets, 0
  notes citing `@grb/core`/`@grb/sim`. The "61 done entries at portPercent<100" and
  "101 done entries without a test" sub-claims do **not** reproduce on the current
  split ledger (verified entries: 4 without a test, 0 with portPercent<100) — recorded
  as a stale measurement from an older ledger revision, not a live defect.

## r1647 (2026-12-01, wave-7 residual sweep — the Actor rows finish closing) — pins in `packages/engine/test/r1647-wave7-residuals.test.js` (4)

The wave-7 Actor audit's twenty rows are now all resolved against the current code; this round
closed the three that were still live and re-verified the rest one by one.

- **wave-7 F8 (MEDIUM) fixed earlier, pinned r1647** — `svc()` froze `realTime`/`ticks` at 0, so
  the "fresh out of chargen" guard (`s.realTime < 1000`, Actor.cpp:2837–2840) stayed true forever
  and every delayed-HP refresh re-added the CON bonus. The cached layer now re-reads
  `game.realTime` / `game.Ticks` on each call (`Actor.js:2931–2932`, refreshed at `:2970–2971`) and
  injected services still win; pin asserts the second call sees the mutated game.
- **wave-7 F9 (LOW) fixed r1647** — the plot-critical `GUIWORLD:DeathWindowPlot` call sat right
  after `IF_JUSTDIED`, i.e. _before_ `~IF_IDLE`, gore, `GEN_DEAD`, the die trigger, kill XP,
  reputation and the EXTRACOUNT bookkeeping. Upstream has it at the tail, after EXTRACOUNT and
  immediately before `ImmediateEvent()` (Actor.cpp:5746–5754); the port now matches. Pinned
  structurally (the ordering needs a live actor + area + GUI engine, so the pin reads `die()`'s
  slice and asserts EXTRACOUNT → DeathWindowPlot → ImmediateEvent).
- **wave-7 F17 (INFO) fixed r1647** — the two EE concentration arms used `Math.floor(CON / 2)`
  where upstream's `int(Modified[IE_CON]) / 2` truncates toward zero (Actor.cpp:4172,4178); they
  differ on a drained (negative) CON. Pinned through `checkSpellDisruption` with a seeded RNG draw
  and a threshold built so floor and trunc answer differently.
- **wave-7 F15 / F16 (INFO) — accepted, not defects for BG2:EE** — `setMap` skipping
  `ApplyFeats`/`ApplyExtraSettings` (IWD2) and `modifyDamage` skipping the PST `spwi102` soak are
  both documented in place and belong to their future targets (IWD2:EE, PST:EE; AGENTS rule 15),
  not to a BG2:EE behaviour gap.
- **wave-7 F18 (INFO) — resolved by construction** — the hot-path `Actor.svc()` rebuild now goes
  through the memoised service cache (`core/ServiceCache.js`, one layer per instance, rebuilt only
  when the injected `services` object or a value inside it changes), which is exactly what the row
  asked for.

Re-verified clean this round (no code change needed): **F1** (`RefreshEffects` calls the actor's own
`getWisdomAC`/`getDexterityAC`, Actor.js:3665–3666), **F2** (`isInvisibleTo` seam is the real law,
consumed by `getDefense`/`validTarget`/matching), **F3** (Globals latches `third`/`pstflags`/`iwd2fx`
read the actor's own state), **F4** (`PCStats?.enableState`), **F5** (`updateAnimationID` /
`checkPuppet` seams default to the actor's law), **F6** (per-class `getTrapSaveBonus` loop instead
of a service stub), **F7** (`applyEffectCopy` goes through the one-effect queue), **F12**
(`ScriptableType.ST_ACTOR` constant, not `0`). Already fixed in their own rounds: F10/F19 **r1641**,
F11 **r1639**, F13 **r1640**, F14 and F20 **disproven r1640/r1641**. Wave-8 is likewise closed: V1/V3/
V4/V7 **r1629**, V2 **r1632**, V5 **disproven**, V6 **r1641**.

## r1646 (2026-12-01, ledger coverage — provenance is the enforceable row) — pin in `scripts/port-metadata.test.js` (5)

**L-8 (LOW) remeasured and fixed r1646** — the r1642 note claimed 118 engine modules had no
ledger row; remeasuring the way the ledger actually resolves a module (generated metadata block,
or a `splitTargets`/ledger `target`, or a hand-written provenance line) gave **23**, of which 14
named no upstream source in a machine-checkable form. Every engine module now opens with
`// GemRB port: <upstream>`, `// Upstream: <dir>` for the vendored tables, or
`// Port addition: no upstream counterpart — <why>` for the five JS-only seams (`boot.js`,
`ServiceCache.js`, `Resources/{contracts,memory-fs}.js`, `Video/RgbaCanvas.js`), and the new pin
fails on any module that states nothing. Detail in the r1642 section's L-8 row.

## r1645 (2026-12-01, wave-9 guisc — the quick-spell slot law) — pins in `packages/engine/test/r1645-qspell-slots.test.js` (7)

**w9-GUISC-9 (MED) fixed r1645** — `setQSpellBtn` (`ActionsWindow.py:1336–1380`) was reimplemented
from its own reading instead of the ported spellbook law. The closure asked one question — "how
many non-depleted memorized copies?" — for two different upstream questions, and dropped two
branches entirely:

- **"is it memorized" is `Spellbook.HasSpellinfoSpell`** (`Spellbook.py:150–152` =
  `resRef.upper() in GemRB.GetSpelldata(pc)`), the spellinfo membership test, _not_ the usable
  count. A depleted slot (borderless, `Flags 0`) is memorized and keeps `EnableBorder(1, False)`
  while showing count 0; the old code turned the border **on** and took the "never knew it" arm.
- **the usable count is `GetUsableMemorizedSpells`** (`Spellbook.py:32–54`,
  `ActionsWindow.py:282–293`): non-depleted entries only, matched against the _book the stat
  names_ — not against whatever book happened to be loaded.
- **the battlesong branch was missing** (`:1353–1357`): `bookType == 0 and modalState ==
MS_BATTLESONG and poi in [spin151, spin144–spin148]` returns `IE_GUI_BUTTON_SELECTED` — an
  active bard song shows pressed, which is why `1 << IE_IWD2_SPELL_SONG` not fitting the stat is
  harmless. `BATTLESONG_QSPELLS` carries the six refs verbatim.
- **the IWD2 innate remap was missing** (`:1366–1368`): under `GameCheck.IsIWD2()` a
  `bookType == 0` stat (both innate _and_ song are unrepresentable) reads the innate book
  (`IE_IWD2_SPELL_INNATE` = 8) before counting.
- order now matches upstream: `SetSpellIcon` first, then the memorized test, then the battlesong
  return, then border + `SetItemText(0, -1)` + `LOCKED` for the unmemorized arm, then the count
  and `UNPRESSED`/`LOCKED`.

The law lives in an exported `quickSpellButton(gs, btn, pc, tmp, i)` with the closure delegating,
so it is pinned headlessly without a CHU pack. Marked deviation (rule 11 note in the code):
upstream's list-builder drops a memorized entry whose SPL resource does not resolve, so it counts
0; the port counts it, because a missing SPL must not blank a valid quick-spell slot and
`setSpellIcon` already logs the unresolvable spell.

Verified clean while auditing the same function: `UnshiftBookType` (`:1669–1670`), `SetItemText`
(`:1568–1578`), the `PCStats`-less `DISABLED` arm, and the empty-slot `LOCKED` arm.

## r1644 (2026-12-01, wave-9 guisc sweep — the message pane, the clock, and two PST/IWD2-only modules) — pins in `packages/engine/test/r1644-guisc-rows.test.js` (4)

- **w9-GUISC-10 (MED) fixed r1644** — `Game.enterGame` (Game.py:20–24) stopped after
  `SetPartySize`/`SetProtagonistMode` and left `MessageWindow.OnLoad()` to the host, so the
  message pane's construction was the host's alone. `MessageWindow.onLoad` is now the ported
  entry: it binds the pane a host has already mounted (reporting which side owns it) or
  loads `GUIW` window 12 through the facade (`loadWindow` + `getWindowPack`,
  MessageWindow.py:26–29) and binds it, and with neither it logs the miss (rule 12).
  `enterGame` calls it; the CHU-GUI milestone still owns window construction on the live
  host, which is now stated in the code instead of implied.
- **w9-GUISC-8 (MED) disproven / already fixed** — `Clock.UpdateClock` is dispatched from
  the engine (`core/Game.js:902`, § Game.cpp:1444) and its dial refresher lives in
  `GUIScripts/Clock.js` (`makeDialRefresher`), consumed by `MenuWindow`; the host poll the
  audit saw is gone.
- **w9-GUISC-11 (LOW) disproven for the BG2:EE target** — `Game.CheckKarachUpgrade` exists
  only in `GUIScripts/pst/Game.py`; upstream dispatches it from Actions.cpp:3043–3079
  regardless, so on BG2 its own `RunFunction` fails exactly as the port's logged refusal
  does. Nothing to port for this target (it lands with PST:EE).
- **w9-GUISC-16 (LOW, `GUISPL`) disproven for the BG2:EE target** — `GUISPL` is
  `GUIScripts/iwd2/GUISPL.py`, imported by ActionsWindow.py:1198 only under
  `GameCheck.IsIWD2()`; the BG2 branch imports `GUIMG` (which is ported), so the port's
  existing split is upstream's.

## r1643 (2026-12-01, wave-9 guisc residual — the `X` "where am I" key) — pins in `packages/engine/test/r1643-guisc-residuals.test.js` (4)

- **w9-GUISC-14 (MED) fixed r1643** — `GUICommon.LocationPressed` had no port, so the
  `Location` keymap row (`X`, `unhardcoded/shared` keymap) resolved to the dispatcher's
  "not available" warning and printed nothing. Ported (GUICommon.py:73–83): the click
  position + area go into the MsgSys TextArea as upstream's
  `[color=ff0000]Mouse:[/color] …` markup, and with no message area yet the three values are
  logged (upstream's `print`, :81). `GemRB.GetAreaInfo` (GUIScript.cpp:12699–12711) was
  missing from the facade as well — it now returns `CurrentArea` + `GameControl::GameMousePos`
  (GameControl.cpp:1662–1665), and a facade without it names the miss (rule 12).

## r1642 (2026-12-01, ledger truthfulness — the headers and the rows) — pins in `scripts/port-metadata.test.js` (4)

- **wave-7 "port-status truthfulness" (LOW) fixed r1642** — the audit counted "76 files that
  are nothing but the generated header yet claim `Readiness: 100%`". Re-measured: 75 modules
  are header-only, but 68 of them are legitimately `replaced`/`seam` (a `shared_ptr` alias, a
  JS idiom, a host boundary needs no body). The real defects were the **seven** that claimed
  a percentage — `core/ItemMgr.js`, `core/GameScript/{Actions,Objects,Triggers}.js`,
  `plugins/ACMReader/{decoder,unpacker}.js`, `plugins/FXOpcodes/FXOpcodes.js` — whose code
  lives under another name (`core/ResourceMgr.js`, `core/GameScript/ScriptLinks.js`,
  `ACMReader.js`, `FXOpcodes/handlers.js`). `scripts/port-files.mjs` now reads the module's
  actual body: a body-less module prints `Readiness: moved to <module>` (or `no body (…)`
  when the ledger has no home), while `replaced`/`seam` keep their honest label. The stale
  targets that made the report print "—" were repaired at the same time: the ACM
  `decoder.cpp`/`unpacker.cpp` entries pointed at their own empty placeholders, and four
  entries carried prose (`"<file> + <other>.js"`) instead of a path.
- **wave-7 #19 (INFO) fixed r1642** — ten `core/GameScript/**` modules had no ledger row of
  any kind. Three of them (`ActionParams.js`, `ScriptFlags.js`, `ScriptLinks.js`) now ride
  `splitTargets` (with their upstream sources and a purpose), so `npm run port:files` writes
  their headers and the file index links them; the other seven were already split targets
  whose row the audit could not see. Pinned: every `core/GameScript` module is a ledger
  target, a split target or a mirror counterpart.
- **L-8 (LOW, ledger coverage) — remeasured r1646, then fixed r1646.** The r1642 figure of
  "118 engine modules with no ledger row" was a measurement error: it only counted a module as
  ledger-covered when its **JS path** matched a file, so every module whose row is keyed by its
  upstream path (the whole generated-header population) looked unrowed. Measured the way the
  ledger actually works — generated metadata block, or `splitTargets`/ledger `target`, or a
  hand-written provenance line — the real number was **23** modules, and **14** of them named no
  upstream source in a machine-checkable form at all (`boot.js`, `core/CharGen.js`,
  `core/Resources/{base64,game-sources,resource-types}.js`, `core/Streams/ByteWriter.js`,
  `core/Video/AreaView.js`, `data/unhardcoded/bg2.js`, `GUIScripts/{GUILOAD,GUIOPT,GUIOPTControls,
GUIREC,GUIRECCommon,GUISAVE}.js`, plus nine already-carried headers). Fixed: every engine module
  now opens with `// GemRB port: <upstream>`, `// Upstream: <dir>` (vendored tables) or
  `// Port addition: no upstream counterpart — <why>` (the five genuine JS-only seams:
  `boot.js`, `ServiceCache.js`, `Resources/{contracts,memory-fs}.js`, `Video/RgbaCanvas.js`), and
  the new pin `scripts/port-metadata.test.js` › "every engine module states its upstream
  provenance" fails on any module that states nothing. The `GUIScripts/**/*.py` rows themselves
  stay out of the C++-shaped `files` ledger on purpose (`scripts/port-files.mjs` only mirrors
  `.cpp`/`.h`): provenance + the pin is the enforceable form, not a 112-row `.py` fiction.

## r1641 (2026-12-01, wave-7/8 Actor + level-up residuals) — pins in `packages/engine/test/r1641-levelup-hp.test.js` (3) + updated `r1573`/`batch62`/`r1564`

- **wave-8 #15 / w9-ui residual (MED) fixed r1641** — boot hard-coded `maximumHP: true`
  on the host's level-up path (`boot.js` prepareLevelUp/levelUp → `core/CharGen.js
setupHP`) while `GUIScripts/LUCommon.js setupHP` — the chargen/level-up path — reads
  `GetVar("Difficulty Level") >= 3 and not GetVar("Maximum HP")` (LUCommon.py:434–436).
  So the two level-up paths disagreed, and the host's could never roll even with the
  option off (the shared defaults have `Maximum HP = 0`, i.e. rolling allowed).
  `setupHP` now resolves both gates from a `getVar` seam (explicit options still win) and
  boot passes the GUI dictionary; pinned: on → the maximum, off at core difficulty → a
  real (seeded, `< max`) roll, off below core → still the maximum.
- **wave-7 F10 (LOW, rule 12) fixed r1641** — a walk animation that exists but whose first
  part reports no frame count silently produced `MOVEMENTRATE = 9`; upstream reads
  `anim->at(0)->GetFrameCount()` (Actor.cpp:424) and logs "Unable to determine movement
  rate" when it has no animation at all (:427). The port now warns in that case and keeps
  upstream's earlier `:390` fallback instead of writing the invented 9 (pinned in the
  r1573 movement-rate test, which owns the CharAnimations fixture).
- **wave-7 F19 (INFO) fixed r1641** — one method served both `GetArmorSkillPenalty`
  signatures, so a caller wanting the int got an object (or `NaN`). The 1-arg form returns
  the sum (Actor.cpp:11371–11379) and `getArmorSkillPenaltyParts` is the `armor`/`shield`
  ref form (:11382); every call site and the `batch62`/`r1564` pins were updated.
- **wave-7 F20 (MED) disproven** — the partial-rest branch already carries upstream's
  `while (remaining > 0 && level < 16)` recharge loop (Actor.cpp:9330–9340) and walks
  levels 1..15; `RestoreSpellLevel(level, -1)` passes `~0`, which `FindUnchargedSpell`
  treats as "skip every book type" (Spellbook.cpp:815–836), so the loop is a verbatim
  upstream no-op — exactly what the audit thought was missing. Pinned with a termination
  test (15 restore attempts, `ChargeAllItems(hours*10)` once).

## r1640 (2026-12-01, wave-7 animation/header residuals) — pins in `packages/engine/test/r1640-animation-clock.test.js` (3)

- **wave-7 F13 (LOW, one-clock) fixed r1640** (re-confirmed by the wave-9 audit) — every
  `Animation` defaulted its time source to a fresh `() => Date.now()` closure, so an
  animation built without an explicit seam read a second clock instead of
  `core->GetMilliseconds()` (Animation.cpp:64,89). `Animation.js` now owns
  `setAnimationClock`, and `Interface::SetTimerClock` installs the host clock there too, so
  there is one clock for timers and animations; a per-instance `getMilliseconds` still wins
  (pinned), and the `Date.now` fallback is documented as the harness default.
- **wave-7 F14 (LOW) disproven — behaviour pinned instead** — the audit feared two
  degenerate fps cases could hang or blow up: `fps > 1000` gives `delta = 0` and `fps = 0`
  gives `delta = Infinity` (Animation.cpp:84 divides the same way and has no guard either,
  so adding one would be a rule-11 deviation). In JS the arithmetic is well defined:
  `fps > 1000` → `ToInt32(Infinity) === 0` → the index advances by 0 and a valid frame is
  returned; `fps = 0` → the frame never advances (frozen, not looping); a zero-frame
  animation resets to index 0 with `endReached`, and `getSyncedNextFrame` on it does not
  hang. All four terminate; pinned.
- **wave-7 W7-13 (INFO) fixed r1640** — the `AreaAnimation.js` header claimed "The ERROR Log
  calls are presentation (omitted)" while both upstream diagnostics are present and cited
  (`initAnimation`: AreaAnimation.cpp:55 → :114, :61 → :119). The header invited deleting
  rule-12 lines; it now names them as required.
- **boot header (wave-7 residual) fixed r1640** — `boot.js`'s module header still described
  a prefetch cache ("The host await-prefetches resources into a cache; the engine's sync
  loaders peek it"), which upstream does not have and the port no longer does
  (ResourceManager.cpp:166, rule 11); it now describes the on-demand read.

## r1639 (2026-12-01, wave-9 MED services tier + the plugin log row) — pins in `packages/engine/test/r1639-services-rows.test.js` (5)

- **w9-SERVICES-1 (MED, rule 12) fixed r1639** (wave-7 #10) — `ResourceManager.exists`
  merged upstream's two overloads and logged the `TypeID*` arm as `'x.'` with no candidate
  list, so a failed `exists()` probe named neither an extension nor what it had looked for.
  The arms are now separate, as upstream: `'{}.{}' not found...` for an `SClass_ID`
  (ResourceManager.cpp:138–142) and `Couldn't find '{}'... Tried ` + one
  `<resref>.<ext> ` per descriptor via `PrintPossibleFiles` (:112–118, :157–162).
- **w9-SERVICES-2 (MED) fixed r1639** — the "empty directory" guard asked whether the
  `DirectoryIterator` had _a first_ entry; upstream's `if (!++it)` asks for a **second** one,
  because the constructor's `Rewind()` already advanced onto the first
  (ResourceManager.cpp:86–92, VFS.cpp:764–775, :721–749). A one-entry plain directory is
  therefore refused by upstream and was accepted by the port. The in-code comment that
  "listSync has no dot entries" justified the wrong law and is gone.
- **w9-SERVICES-6 (MED) fixed r1639** (wave-6 W6-5) — every `AddGameOverrides` source and
  the `Data` source passed `RM_SILENT`, so upstream's `Invalid path given: …` /
  `Empty directory given: …` warnings could never appear: a game folder the engine had
  skipped was invisible. Upstream passes `flags = 0` for the game folders and `RM_SILENT`
  only for the home/profile arm (`Interface.cpp:221–278`; the `home` arm itself is still
  unported — deviation recorded in `decisions.md` r1639), and no flags at all for the two
  i18n sources. The four lines a stock BG2:EE install now produces are audited in
  [`known-issues.md`](known-issues.md#search-path--folders-a-stock-bg2ee-install-does-not-have)
  and pinned in `ee-real-data.test.js`'s accepted set.
- **wave-7 F-11 (LOW, rule 12) fixed r1639** — `PROImporter.open`'s bare `catch {` threw the
  decoder's own message away, so a bad `.pro` logged only the file name. It now binds the
  error and appends it (PROImporter.cpp:29–32 keeps the upstream sentence).
- **Ledger hygiene (this round)** — three stale `open` statuses were corrected against the
  code: the wave-8 `StartOpt/QuitGame/DemoEnd` row and wave-9 `W9-UI-2` became **fixed
  r1632**, and `W9-GUISC-5`'s `Maze` residual became **disproven** for the BG2:EE target
  (PST-only module, upstream's import fails there too).

## r1638 (2026-12-01, wave-9 MED ui tier — the right-click float menu and the travel facade) — pins in `packages/engine/test/r1638-gui-travel-floatmenu.test.js` (8)

- **w9-UI-6 (MED) fixed r1638** — `GUICommon.OpenFloatMenuWindow` was missing from a
  **registered** module, so `GameControl`'s right click (`GameControl.cpp:2176`) fell into
  `runGUIFunction`'s "not available" warning and nothing cleared the armed target mode.
  Ported as `openFloatMenuWindow(point, svc)` (GUICommon.py:85–89): the PST arm names the
  unported `FloatMenuWindow` module (rule 12) instead of pretending, every other game calls
  `GemRB.GameControlSetTargetMode(TARGET_MODE_NONE)` (GUIScript.cpp:3205–3221, which boot now
  provides and which also re-installs the binding's default object filter). Two call-site
  defects died with it: the old dispatch passed `[p, false]` — upstream's `false` is
  `report_error` (ScriptEngine.h:207–213), not a Python argument — and the port's `GemRB`
  facade never reached the function body, so the mode was never set. `GameControl` now takes
  the facade through a `guiScriptFacade` service seam (boot supplies `guiScriptSvc()`). BG2's
  `HasFloatMenu = 0` keeps the path a planned one upstream, so this is a latent-path fix.
- **w9-UI-5 (MED) fixed r1638** — `boot.js`'s NIDSpecial2 travel hook
  (`Actions.cpp:2305`) called `openTravelWindow(direction, dialogGuiSvc())`, but the dialog
  slice has no `loadWindow`, so `GUIMA.openTravelWindow` → `openTravelMapWindow` →
  `openWindowOnce` returned `null` silently and GUIMAP's map window could never open. It now
  passes the full `guiScriptSvc()` facade, and the boot pin asserts the port's own
  `LoadWindow(0, GUIWMAP)` refusal appears (proving a real `loadWindow` was reached) while
  no "not available" line does.
- **w9-UI-10 (MED) fixed r1629** — re-checked against the untouched tree: `WindowManager`
  has `dispose()` (`core/GUI/WindowManager.js`, `CloseAllWindows + DestroyClosedWindows +
Video.dispose`, WindowManager.cpp:77–85) and `apps/game/main.js` calls it on teardown, so
  a re-boot does not leak window buffers. Re-pinned here so the teardown entry cannot
  disappear unnoticed.

## r1637 (2026-12-01, wave-9 MED gamescript tier — the script failure reports) — pins in `packages/engine/test/r1637-gamescript-logs.test.js` (4)

- **w9-GAMESCRIPT-3 (MED, rule 12) fixed r1637** — 83 failure reports in the action/trigger
  link modules (`ActionLinks` 48, `GSUtils` 21, `StatTriggerLinks` 8, `TravelLinks` 6) went
  through `runtime.log?.(…)`, and `ScriptRuntime` itself defaulted `log` to `() => {}` —
  so a caller that supplied no logger silently lost every diagnostic ("target object not
  found", "not implemented yet", the too-long-scriptname error, …). Upstream calls the
  global `Log(WARNING, "GameScript", …)` directly, so the new `defaultRuntimeLog`
  (Logging.js, port addition) maps the level word and writes through the engine `Log`; it
  is both the `ScriptRuntime` default and the fallback at every call site
  (`(runtime.log ?? defaultRuntimeLog)(…)`), and a caller-supplied logger still wins.

## r1636 (2026-12-01, wave-9 MED scriptable tier, second half — refresh seams, iwd2 save sub-laws, one avatar law) — pins in `packages/engine/test/r1636-scriptable-laws.test.js` (8)

- **w9-SCRIPTABLE-3 (MED) fixed r1636** — `svc().updateAnimationID`, `checkPuppet` and
  `refreshPCStats` defaulted to `null`, and nothing but boot supplied
  `refreshPCStats`, so the refresh tail's sex-change avatar bump (Actor.cpp:2816–2820)
  and the puppet re-link (:2820–2825) were both inert: a sex-change effect kept the old
  avatar and Mislead/Project Image puppets lost their link. All three defaults are now
  the actor's own law (the w9-SCRIPTABLE-1 pattern), so a harness without an override
  runs upstream's behaviour.
- **w9-SCRIPTABLE-4 (MED) fixed r1636** — three iwd2 saving-throw sub-laws had been
  replaced by optional services boot never provided (silent 0): the trap-reflex bonus is
  upstream's per-class `GetTrapSaveBonus(level, classesiwd2[cls])` loop
  (Actor.cpp:3335–3341, `gamedata.getTrapSaveBonus` already existed), aura of courage is
  the ally-paladin-within-10ft area scan that gives +4 (:3344–3357, using the same
  `getAllActorsInRadius` the concentration check uses), and the animal-taming DC adds the
  **caster's** `IE_ANIMALS` (:3386–3392). `ISCLASSES` gained its Actor.h:195 constant
  instead of an inline `13`.
- **w9-SCRIPTABLE-9 (MED, rules 4/13) fixed r1636** — `core/Avatars.js` carried a second,
  home-grown stance→BAM-resfile law (`stanceAnimRef` plus its VHR/VHR2/LR/LR3/MHR suffix
  tables and a duplicate `SIXTEEN_TO_NINE`) that nothing in the engine called while
  `CharAnimations.getAnimResRef` (CharAnimations.cpp:1490–2503) held the real one —
  `avatars.test.js` pinned the fork and the host imported it without using it. The fork
  is deleted (with its 8 pins); the table law (`parseAvatarTables`, `findAvatarRow`,
  `avatarStance`, `avatarTablesFromUnhardcoded`) stays, and boot's inline floor lookup
  now calls `findAvatarRow` so the lookup has one home too.

## r1635 (2026-12-01, wave-9 MED scriptable tier — portrait status icons) — pins in `packages/engine/test/r1635-portrait-icons.test.js` (3)

- **w9-SCRIPTABLE-2 (MED) fixed r1635** — portrait icons were dead twice over. The port
  kept them in an off-engine `Set` (`actor.portraitStates`) behind an invented
  `hasPCStats` service latch that boot never set, while upstream stores them in
  `PCStats->States` (`AddPortraitIcon` → `PCStats->EnableState(UnderType(icon))`,
  Actor.cpp:2604–2623) and gates on the struct, which `CreateStats`
  (Actor.cpp:6521–6528) allocates for PCs/party members/controlled creatures. Second,
  the refresh tail's `PCStats->States != previousStates` → `SetEventFlag(EF_PORTRAIT)`
  (Actor.cpp:2883–2887) had been replaced by an `onPortraitRefresh` host seam nothing
  supplied, so no portrait refresh was ever requested. Both are now upstream's law:
  `addPortraitIcon`/`disablePortraitIcon` call the PCStats struct, `previousStates` is a
  `PCState[]` snapshot compared elementwise, and a change raises `EF_PORTRAIT` through
  the existing `setEventFlag` service. DRUNK (intox ≥ 50), FATIGUE, HELD/STUN and
  PROJIMAGE all reach the set, and the already-ported `PortraitWindow`'s
  `PCStats.getStateString()` (PortraitWindow.py:325–351) finally has something to draw.
  The `hasPCStats` latch and `portraitStates`/`portraitKey` stand-ins are deleted
  (rule 13); the five pins that asserted the invented Set now assert PCStats state.

## r1634 (2026-12-01, wave-9 MED world tier — TileProps from the WED extent + the HT elevation channel) — pins in `packages/engine/test/searchmap.test.js` (10 + the gated real-data check)

- **w9-WORLD-1 (MED) fixed r1634** — `<wedref>HT` was never read, so every cell kept
  `TileProps::defaultElevation` and `Map::GetHeight` (Map.cpp:2282–2286) answered 0 for
  the whole area: actors, projectiles and area animations all drew at ground level.
  `loadAreaSearchmap` now decodes `HT` and feeds the ELEVATION channel through the
  image's palette red channel exactly as upstream does
  (`hmpal->GetColorAt(*hmit).r`, AREImporter.cpp:235–238); a missing heightmap is a
  rule-12 ERROR naming the resource instead of a silent flat map. Real BG2:EE AR0601
  now carries 11 distinct elevation values (63–239 ⇒ −4…+6), grid 160×160.
- **w9-WORLD-3 (MED) fixed r1634** — the TileProps grid was sized from the SR bitmap.
  Upstream sizes it from the tilemap (`tm->GetMapSize()` ÷ (16, 12),
  AREImporter.cpp:222–227) and then iterates the _propsize_ grid, advancing each source
  iterator only while it is inside its image, so a cropped SR/HT/LM leaves the
  uncovered cells at their channel defaults (the comment at AREImporter.cpp:216–220
  names BG2 AR0325 as a shipped example). `parseSearchmap` therefore takes the WED
  extent (`size`) and applies that iterator law for all three channels; cells the SR
  does not cover are `IMPASSABLE` (upstream's `defaultSearchMap`), not
  `terrainTable[0]`. On BG2:EE the bitmaps match the extent exactly (probed AR0600/01/
  02/04/07), so this is a no-op for the stock data and correct for the cropped ones.

## r1633 (2026-12-01, wave-9 MED sweep — CHU bounds/read context, layout termination, effect tint/party/seams, BCS truncation, Actor latches) — pins in `packages/engine/test/r1633-wave9-meds.test.js` (13)

- **w9-UI-7 (MED, rule 21) fixed r1633** — `parseChu` looped the raw header dword
  for both tables: a corrupt pack (window count or a panel's `controlCount`) spun
  for up to 2^32 iterations and grew the arrays until the process died
  (`CHUImporter.cpp:36–39,389–400` are unchecked upstream). Both counts are now
  clamped to what the file can hold — windows by `bytes.length - windowsOffset`,
  controls by `(bytes.length - controlsOffset) / 8` — with a rule-12 ERROR naming
  the declared and clamped counts.
- **w9-UI-8 (MED, rule 12) fixed r1633** — six `ReadPoint` sites in CHUImporter
  dereferenced `DataStream.readPoint`'s `null` on a short stream (DataStream.cpp:78–84),
  producing a contextless `TypeError` that named neither the file nor the record.
  One `readPointRecord(s, what)` helper now logs `ReadPoint past end of stream:
<record> at offset N` and yields a zero origin, so the import still reports what
  it could not read.
- **w9-UI-9 (MED, rule 21) fixed r1633** — `TextContainer.layoutContentsFrom` had
  dropped upstream's `assert(exContent != content)` (TextContainer.cpp:592); on
  data-dependent geometry (overlapping/zero-size exclusion regions) a layout point
  that cannot leave its own content looped forever. It now logs
  `layout exclusion could not make progress` at WARNING and breaks, placing the
  content at the point it could not escape.
- **w9-EFFECTS-2 (MED) fixed r1633** — `EffectQueue.removeLevelEffects` called an
  invented `displayDispelFeedback` seam that nothing supplied, so the mschool/
  msectype removal line was silently lost; it now loads the table and shows the
  row's `QueryFieldAsStrRef(type, 0)` through `DisplayRollStringName(msg, WHITE,
target)` exactly as EffectQueue.cpp:1679–1691 does (the real `loadTable`/
  `displayRollStringName` seams already existed in boot's fx services). A harness
  without them logs the missing service instead of dropping the line.
- **w9-EFFECTS-3 (MED, rule 5) fixed r1633** — `ScriptedAnimation.draw` mutated the
  caller's `Color tint` in its COLOR_MOD step and handed the same object to its
  twin, so a multi-entry VEF entry double-tinted every later entry. Upstream takes
  `Color tint` **by value** (ScriptedAnimation.cpp:588; ShaderTint at
  Video/Pixels.h:120–125 scales r/g/b, alpha untouched), so both the twin call and
  the shader step now copy.
- **w9-EFFECTS-4 (MED) fixed r1633** — `FX_TARGET_PARTY` returned the last member's
  apply result, so a party-wide effect looked refused whenever the final member
  failed; EffectQueue.cpp:603 forces `FX_APPLIED` after the fan-out.
- **w9-EFFECTS-5 (MED, rule 21) fixed r1633** — the unported-opcode report set was a
  module-level `Set`, so it survived engine rebuilds and swallowed a second boot's
  first hit. It is per queue instance now.
- **w9-GAMESCRIPT-4 (MED, rule 12) fixed r1633** — a truncated .BCS loses its `RS`
  header, `readResponseSet` returns null (ParseBCS.cpp:191–206) and the port then
  dereferenced it inside `GameScript.update` — an unlogged `TypeError` instead of a
  diagnosable import. `readResponseBlock` now logs the truncation (with the offset)
  and returns an inert `{responses: []}` block.
- **w9-SCRIPTABLE-6 (MED, rule 15) fixed r1633** — `Actor.svc()` hard-coded
  `third: false, iwd2fx: false, pstflags: false` while `this.third`/`this.pst_flags`
  already held the truth, so every 3ed/IWD2/PST branch in the save/resist pipeline
  ran the 2ed law (Interface.h:695–700 globals; EffectQueue.cpp:68 keys `iwd2fx` off
  `HasFeature(GFFlags.ENHANCED_EFFECTS)`). All three now latch the real values.
- **w9-SCRIPTABLE-7 (MED) fixed r1633** — `cureInvisibility`/`cureSanctuary` applied
  their cure effect straight into the actor's queue, bypassing the Interface
  immunity/bounce gauntlet; both now go through `svc().applyEffect(fx, this, this)`
  (Actor.cpp:10924–10926,10955 → Interface.cpp:3679–3718), falling back to the queue
  with a DEBUG note for a harness without the seam.
- **Verified clean this round:** `batch14/15/16-scriptedanimation`, the effectqueue
  suites, the CHU parse/decode/createwindow suites and the actor casting-helper pins
  all still pass unchanged (5310 unit tests, 0 failures).

## r1631 (2026-12-01, memory-guard sweep — rule 22 hardening)

- **MG-1 (HIGH, tooling — root cause of the 45 GB run):** a test run reached
  **45 GB RSS / 45 GB `arrayBuffers`** without any error. `--max-old-space-size=1024`
  does not cap RSS (ArrayBuffers/Buffers/WASM/native handles live outside the JS heap),
  and nothing enforced a process-level ceiling, so a leak silently swapped the machine
  instead of failing. Fixed r1631: `scripts/mem-guard.mjs` wraps every test run
  (systemd `MemoryMax`/`MemorySwapMax=0`/`OOMPolicy=kill` on Linux; descendant-tree RSS
  watchdog + SIGKILL on hosts without cgroups), `scripts/mem-watchdog.mjs` is the
  standing machine-wide backstop, **4 GiB is a hard ceiling the tools refuse to
  exceed**, and AGENTS.md rule 22 makes it mandatory. Pins:
  `scripts/mem-guard.test.js` (10), `scripts/mem-watchdog.test.js` (4).
- **MG-2 (HIGH, harness bug + memory bomb):**
  `packages/engine/test/gui-container-interaction.test.js` asserted
  `manager.trackingWin === manager.gameWin` after a press fell back to the game
  window. Upstream sets `trackingWin` only for a **visible** screen-event target
  (`WindowManager.cpp:459–464`) and `gameWin` is created **Invisible**
  (`WindowManager.cpp:57–59`), so the faithful value is `null` — the harness was
  wrong. Worse, when it failed, Node's assertion path compared the two whole engine
  object graphs and allocated **gigabytes** (the 45 GB sawtooth). Fixed r1631: the
  test now asserts `trackingWin === null` (pinned by the file's 9 tests, peak 53 MB).
- **MG-4 (MED, open — found while verifying the guarded suite):**
  `r1444 setPlt BAM fallback logs BAM/PLT not found + Paperdoll picture is null`
  fails because `setPlt("NOPE")` now logs the missing paperdoll **twice**: once from
  `GUIScript.js:1341` (`WARNING [GetPaperdollImage] BAM/PLT not found for ref: NOPE`,
  the CharAnimations.cpp:2993 line) and again from `CharAnimations.js:42`
  (`WARNING [CharAnimations] GetPaperdollImage: BAM/PLT not found for ref: 0` — note
  the ref is `0`, not the requested one). Upstream logs one line per failed lookup,
  so one of the two is a duplicate a rule-12 log added on the wrong layer. Not touched
  here: it belongs to the wave-9 CharAnimations change committed in `92731e25`.
  Fix = decide the single owning site (CharAnimations.cpp:2993 lives in the plugin
  helper, not in the core animation path) and update the pin.
- **MG-3 (MED, general hazard — rule 21 class):** `assert.equal`/`deepEqual` over
  engine objects (Window/WindowManager/manager graphs) allocates hugely when the
  assertion fails; `util.inspect.defaultOptions` caps do **not** defuse it (measured).
  Law from now on: assert on primitives, ids or `===` with a message — never hand the
  assertion two engine graphs. The rule-22 ceiling is the backstop if one slips in.

## r1626 (2026-12-01, post-r1625 audio parity re-audit — report [`audit-r1625-audio-report.md`](audit-r1625-audio-report.md); raw subagent reports in grb-tmp/audit-r1625-*.md)

All fixed r1626, pinned in `packages/engine/test/r1626-audio-parity.test.js` (11 pins), updated `r1625-audio-polish.test.js` / `audio-music.test.js` / `packages/platform-web/test/audio.test.js`:

- MP-D1 (HIGH): boot `getSound` `readSamples` counted frames, oracle counts flat interleaved shorts (SoundMgr.h:29, MusicLoop.cpp:115) → music played 2× fast with half the track dropped. Fixed to the shorts law.
- MP-D2 (rule 21): `.mus` count line now capped at 4 chars like `ReadLine(line,5)` (DataStream.cpp:120 → max 9999) + EOF break with rule-12 log (MUSImporter.js).
- MP-D3 (rule 12): the silent `MusicLoop.stop()` refusal branch now logs a WARNING (MUSImporter.cpp:258–263 is silent upstream; marked port addition).
- MP-D4: headless no-op musicMgr proxy completed with `hardEnd`/`start`/`init` (MusicMgr.h:14–33) — `hardEndPL` no longer throws TypeError.
- MP-D5/D2 (rule 21+parity): `MusicLoop.load` drain bounded (stops at first ring-full feed + hard 100000-chunk cap with WARNING); web `reclaim()` keeps the queue on the same handle (SDLAudio.cpp:264–279), `stop()` hard-clears (Mix_HaltMusic) — the "enqueue remaining music" no-hard-cut law is restored.
- D1: `stopLooping` on non-reserved sources releases the channel immediately → `hasFinishedPlaying` true at once (SDLAudio.cpp:130–143, :168–179); reserved (speech) keeps it through the 1 s fade.
- D3: re-`enqueue` on a live source halts the previous host node and frees its buffer (SDLAudio.cpp:101–128). D9: host play refusal (handle 0) logs ERROR naming the buffer (:113–116).
- D4: steal threshold is 23 non-reserved (the reserved channel is within the 24 allocated — ChannelManager.cpp:25–33). D5: `setVolume`/stream volume compose the enqueue-time channelVolume (SDLAudio.cpp:108, :193–196; OpenALAudio.cpp:329–336, :415–419).
- EA-D1: `playSpeech` regained the upstream `interrupt = true` default (Playback.h:50; Actions.cpp:1939). EA-D2: rule-12 once-per-kind DEBUG logs added to the silent steady-state returns in AmbientMgr/MusicLoop/SpatialMonitor (false header claim fixed). EA-D3: `Ambient.isEqualTo` compares origin by value (Ambient.h:26). EA-D4: MusicLoop volume fallback `?? 100` (AudioSettings.cpp:87). EA-D5: `SpatialMonitor.addHandleToSource` housekeeps locally (port-side hardening).
- SD-1/SD-2/SD-3: `soundDurationMs` WAV branch now walks chunks via `parseWavHeader`, divides by channels exactly once, guards channels/rate == 0 (SoundMgr.h:31–35, WAVReader.cpp:170–172) — 8-bit stereo wait was 2× short, bits=0 gave Infinity into setWait. SD-5: `resolveSpeech` truncs ticks (GSUtils.cpp:549). SD-7: ACM `sampleCount` capped at 2^28 (rule-21 guard beyond upstream's unchecked malloc). SD-8: stub headers no longer overclaim. SD-9/D7: non-Uint8Array playSound/playMusic warn once per kind. D8: `cancelled` set capped at 1024 (rule 21); H-3 pending-decode cancel law preserved (pinned).
- MP-D6: `#fillVar` advances the parse index by the raw token length, value still capped at 9 (MUSImporter.cpp:55–63). MP-D7: `openPlaylist` splits `\r\n`/`\r`/`\n` (DataStream.cpp:120–139). MP-D8: music decode failure marks the sound failed+ready so the playlist advances. MP-D9: MusicLoop re-derives the chunk buffer from the real sample rate once the async decode lands.
- SD-6 DISPROVEN: the RIFF check is case-insensitive upstream too (`strnicmp`, WAVReader.cpp:120 — the `:134` memcmp re-reads identical bytes); the original port behavior is correct and restored.

## Ad-hoc (2026-12-01, audio-seam Q&A session)

- 2026-12-01T00:00Z · low · audio buffer cache · oracle-internal inconsistency, not a
  port divergence: `BufferInUse` predicate = `handle->Disposable()` (BufferCache.h:23–27)
  and `LRUCache::evict` evicts the first entry where the predicate is true
  (LRUCache.h:143–158), so predicate-true must mean "free". OpenAL agrees:
  `OpenALBufferHandle::Disposable()` deletes the AL buffers and returns true on success
  (OpenALAudio.cpp:144–154). But `SDLSoundBufferHandle::Disposable()` returns `playing`
  (true while a channel still plays the chunk, SDLAudio.cpp:44–57) — the literal SDL
  polarity would evict in-use buffers first. **disproven** as a port bug: our adapter
  follows the OpenAL/intended law (`disposable() = !buffersInUse.has(...)`, boot.js;
  pinned as A7 in `packages/engine/test/r1619-wave2-fixes.test.js`, fixed r1623).

## r1630 (2026-12-01T00:15Z live-boot log triage: `ACM decode failed … Invalid ACM signature` for AM0604/AM0604B, `Window frame edge 'STON10L' unavailable`)

- 2026-12-01T00:15Z · **medium** · sound length / voice wait · `soundDurationMs` (`boot.js`) read only ACM (`WAVC`/IP_ACM) and RIFF headers, so every BG2:EE sound — its whole library is **Ogg bytes inside `.wav`/`.acm` resources** (`OGGReader.cpp:161–166`, “ees suck, eg. GAM_04.wav is actually an ogg file”) — returned **0 ms**: `Playback.cpp:200` wait ticks, `GSUtils.cpp:524–557` voiced-line waits and `AmbientMgr.cpp:301` continuous-ambient chaining all got 0 for EE voices/ambience (the default real-data target). Verified against the data: `AM0604.wav` = 176857 B `OggS`, 2 ch/22050 Hz, 402197 PCM frames → 18240 ms; `AM0604B.wav` mono/22050, 173943 frames → 7888 ms · **fixed r1630** — `plugins/OGGReader/OGGReader.js` now ports the Import stage (`OGGReader.cpp:61–110`: signature, identification-header channels/rate, `ov_pcm_total` = last set page granule, `samples = frames*channels`) and `soundDurationMs` dispatches through the readers the way `ResourceManager.cpp:207–220` tries them (ACM → Ogg → RIFF). Pins: `packages/engine/test/r1630-sound-format.test.js` (incl. the AM0604/AM0604B real-data lengths)
- 2026-12-01T00:15Z · **low** · audio seam / log truth · `platform-web/src/audio.js` ran `decodeAcm` first and, on _any_ throw, warned “ACM decode failed for …” before the native decoder — so every legitimately-Ogg EE sound produced a scary (and wrong) ACM failure line at boot. Upstream has no such step: each SoundMgr reader claims its own signature (`ACMReader.cpp:18–27`, `OGGReader.cpp:63–67`, `WAVReader.cpp:120`) and `ResourceManager::GetResource` takes the first that accepts the stream · **fixed r1630** — the adapter now calls the engine's `isAcmSound` and only ACM bytes take the `decodeAcm` path; an ACM failure (real corruption) still logs rule 12 and falls back, and a failed native decode logs `decode failed for <name>` and rethrows. Pins: `packages/platform-web/test/audio.test.js` (r1630 ×3)
- 2026-12-01T00:15Z · info · GUI window frame · `Window frame edge 'STON10L' unavailable` is **already an accepted entry** in [`known-issues.md`](known-issues.md#gui-chrome): `WinFrameEdge` builds `STON` + `10` + edge letter (`WindowManager.cpp:765–789`) and BG2:EE ships no `STON10L`/`STONL` art at all (`grb find <game> ^ston` → STONSL10/STONSML only), upstream silently draws no frame (`:600–601`), our line is the deliberate once-per-ref rule-12 addition · **no port bug (verified clean)**

## Wave 8 (2026-11-30T22:21Z CHU-UI audit: CHU construction, window/event runtime, all 79 GUIScripts, binding census) — **V1 registry + V3 + V4 + V7 fixed r1629**; report [`audit-wave8-report.md`](audit-wave8-report.md)

Six parallel read-only audit subagents over the CHU UI surface (143 findings: 18 high / 42 medium / 61 low / 22 info; 58 disproven), plus a lead verification pass. Raw reports `grb-tmp/audit-w8-{chu-build,chu-runtime,hud,panels,screens,progression}.md`. Nothing fixed yet.

- 2026-11-30T22:21Z · **high** · GUI script dispatch · `GUI_SCRIPT_MODULES` (`boot.js:370–429`, 46 entries for 79 modules) lacks modules the **engine itself** dispatches to by name, and `runGUIScript` only warns on a miss (`boot.js:3406`): `EF_PORTRAIT`→`PortraitWindow.UpdatePortraitWindow` (Interface.js:4079), `EF_ACTION`→`ActionsWindow` (:4083), `EF_SHOWMAP`→`GUIMA.ShowMap` (:4094), `EF_OPENSTORE`→`GUISTORE.OpenStoreWindow` (:4109), `EF_TEXTSCREEN`→`TextScreen.StartTextScreen` (:4139), `partyOverflow`→`PartyReform` (Game.js:613), weather→`Clock.UpdateClock` (Game.js:902), gamepad Y/X→`GUIINV`/`GUIMA` (GameControl.js:1564–1566), NIDSpecial2→`GUIMA.OpenTravelWindow` (boot.js:4058), credits→`GUISONGS` (GUIMOVIE.js:121), feats→`LUCommon.ApplyFeats` (Actor.js:4912). Two host bypasses (`apps/game/gui-window.js:769–819`, `boot.js:5145–5157`) hide it — rule 13 stand-ins to delete once registration lands · **fixed r1629 (registry half)** — PortraitWindow, ActionsWindow, GUIMA, GUISTORE, TextScreen, PartyReform, Clock, GUIINV, GUIREC, GUIPR, GUIJRNL, GUISONGS, LUCommon, CommonWindow registered in `GUI_SCRIPT_MODULES` (boot.js); `PortraitWindow.updatePortraitWindow` and `LUCommon.applyFeats` exports added (they were folded/missing); `openTravelWindow` call site now passes the facade svc; pinned in `r1629-wave8-pins.test.js`. Host bypasses (`gui-window.js:769–819`, `boot.js:5145–5157`) remain until the CHU-GUI milestone · partly fixed
- 2026-11-30T22:21Z · **high** · missing GUIScripts · `GUIScripts/bg2/StartOpt.py` (63 lines) is unported **and** the only unregistered `SetNextScript` target in the tree (30 distinct targets, 29 registered) → main-menu Options dead-ends (`Start.js:72`, `Start2.js:74`); also unported: `bg2/QuitGame.py` (so `TextScreen.py:185`'s `25ecred → SetNextScript("QuitGame")` was dropped from `TextScreen.js`), `bg2/DemoEnd.py`, `bg2/Autodetect.py` · **fixed r1632** — StartOpt/QuitGame/DemoEnd ported and registered (w9-GUISC-2 section above); `Autodetect` stays unported by design (a config-time game-type detector the host injects — `decisions.md` r1632)
- 2026-11-30T22:21Z · **medium** · action bar · `setActionIcon` installs no quickslot hotkey: the oracle calls `SetHotKey(GEM_FUNCTIONX(Function), 0, true)` + `BindDictVariable("QuickSlotButton", Function-1)` (`GUIScript.cpp:10515,10563`), the port only set `btn.value`, so F1–F12 never reached the bar · **fixed r1629** — `setActionIcon` now does `BindDictVariable("QuickSlotButton", Function-1)` / `SecondLevelActionButton` per the SettingButtons state (GUIScript.cpp:10515–10521) and `SetHotKey(GEM_FUNCTIONX(Function),0,true)` (:10563); `setSpellIcon`/`setItemIcon` set the hotkey with a tooltip (:6439/:6579); the unconditional `btn.value = Function-1` was dropped (BindDictVariable already SetValues, Control.cpp:188 — upstream keeps the original value while customizing). Pins: `r1629-wave8-pins.test.js` (w8-V3)
- 2026-11-30T22:21Z · **medium** · GUIMG · `selectMageSpells` writes `CurrentIndex` onto the shared cached `Spell` (`GUIMG.js:315–316`, `GameData.getSpell` → `SpellCache` entry) — the same rule-5 defect fixed in wave 7 V5, not applied here — and dereferences `getSpell("")`'s `null` when a book entry is missing → `TypeError` during page build · **fixed r1629** — per-call shallow copy for `CurrentIndex` (rule 5, same class as w7 V5) + null-safe `spell?.CurrentIndex` in the remove handler; pinned in `r1629-wave8-pins.test.js`
- 2026-11-30T22:21Z · **medium** · window lifetime · no `~WindowManager` equivalent: `closeAllWindows()` only queues into `closedWindows` and `destroyClosedWindows()` is reachable only from `makeWindow()`, so teardown/restart never frees queued windows or their video buffers (`core/GUI/WindowManager.js`, report #2) · **fixed r1629** — `WindowManager.dispose()` mirrors `~WindowManager` (WindowManager.cpp:78–86: closeAllWindows + destroyClosedWindows + gameWin=null), wired into the host per-boot teardown (`apps/game/main.js`); pinned in `r1629-wave8-pins.test.js`
- 2026-11-30T22:21Z · disproven · GUICommon · "`setGamedaysAndHourToken` treats gameTime ticks as seconds (15× too large)": the port divides by 7200/300/60 exactly as `GUICommon.py:118–131`; inputs are ticks on both sides (`GUICommon.js:401–418`) · **disproven**
- 2026-11-30T22:21Z · adjusted · level-up · "`maximumHP: true` makes the HP-roll branch unreachable": `LUCommon.js:294–300` does read `GetVar("Maximum HP")` + difficulty, so rolling is reachable; only the boot seam hardcodes `maximumHP: true` (`boot.js:6247,6252`) → the two level-up paths disagree (high→medium) · **fixed r1641** (boot now passes `getVar` to `CharGen.setupHP`; pin `packages/engine/test/r1641-levelup-hp.test.js`)

## Wave 7 (2026-11-30T21:16Z full-engine code-quality + parity sanity audit: quality/purity, core/GUI, Scriptable+animation, core game/map/interface, effects/audio-video, plugins) — **V1–V6, V8 + save-path logs fixed r1629**; report [`audit-wave7-report.md`](audit-wave7-report.md)

Six parallel read-only audit subagents (118 findings: 4 high / 28 medium / 54 low / 32 info) + an independent lead verification pass (V-rows below are the ones I re-read against the oracle myself). Raw reports `grb-tmp/audit-w7-{quality,gui,scriptable,coregame,effects,plugins}.md`. Nothing fixed yet: the report is the record.

- 2026-11-30T21:16Z · **high** · GUIScript · `controlSetFont` stores the ResRef **string** in `control.font` while `Button.drawLabel` calls `this.font.stringSize/print` → `TypeError` on the first draw of a sequencer spell button; upstream resolves `core->GetFont` and dispatches on control type. `plugins/GUIScript/GUIScript.js:294–300` + `GUIScripts/GUIMG.js:766` vs `GUIScript.cpp:2552–2575` (r1627 regression) · **fixed r1629** — `controlSetFont` resolves via `gs.getFont` and dispatches on ControlType (Button/Label/TextArea `setFont`, new `Button.setFont`); pinned in `r1627-guimg-sequencer.test.js`
- 2026-11-30T21:16Z · **high** · window management · `orderRelativeTo` captures `frontWin` **before** the reorder and re-reads `oldFront` before the splice, so `oldFront !== frontWin` is always false and the whole front-change block is dead (FocusLost/FocusGained, `trackingWin` reset, `hoverWin` recompute). `core/GUI/WindowManager.js:841–885` vs `WindowManager.cpp:193–243` · **fixed r1629** — `oldFront` captured before the reorder, `frontWin` after; FocusLost/FocusGained block live; pinned in `r1628-wave7-pins.test.js`
- 2026-11-30T21:16Z · **high** · actor refresh · `refreshEffects` zeroes AC's DEX/WIS bonus — `getDexterityAC`/`getWisdomAC` default to `() => 0` (`Actor.js:2883–2884`) and are never supplied by boot/game, while the real `Actor.getDexterityAC`/`getWisdomAC` (`:2156`/`:2180`, oracle-faithful) have **no engine caller**; `Actor.cpp:2794–2798`. Dropped-seam class; `actor-refresh.test.js:248` injects the seam itself, which hides it · **fixed r1629** — `refreshEffects` now calls the real `getWisdomAC`/`getDexterityAC`; dead `() => 0` seam defaults removed; `actor-refresh.test.js` updated
- 2026-11-30T21:16Z · **high** · rest · partial rest (`hours < 8`) never recharges memorized spells: the oracle `while (remaining > 0 && level < 16) RestoreSpellLevel(level, -1)` loop was dropped on a comment that misreads `typemask = ~0` ("excluding every book") — upstream's own comment is `//allow any (including innates)`. `core/Scriptable/Actor.js:1495–1517` vs `Actor.cpp:9315–9349` + `:9290–9313`; `restoreSpellLevel` left orphaned (`:8776`) · **fixed r1629, premise corrected** — the oracle loop IS now ported verbatim (`Actor.cpp:9319–9333`), but re-reading `FindUnchargedSpell` (Spellbook.cpp:813–837, "bitfield disabling type") shows `typemask = ~0` sets every EXCLUSION bit, so `RestoreSpellLevel(level, -1)` skips ALL books and the recharge is a verbatim upstream no-op (the `//allow any` comment is wrong upstream). Ported as-is per rule 1; pinned in `r1628-wave7-pins.test.js`
- 2026-11-30T21:16Z · medium · spellbook/GUIMG · `getMemorizedSpells` writes `KnownCount/MemoCount/SpellIndex` onto the **shared cached** `Spell` (`GameData.getSpell` returns the `SpellCache` entry) and `GUIMG.buildSpellList` decrements them; upstream `GemRB.GetSpell` returns a fresh `PyDict` and frees it. `GUIScripts/Spellbook.js:389–415`, `core/GameData.js:810–820`, `GUIScripts/GUIMG.js:813–830` vs `GUIScript.cpp:8349–8375`, `Spellbook.py:127–146` (r1627) · **fixed r1629** — `getMemorizedSpells` now hands out a per-call shallow copy (like upstream's fresh PyDict) instead of annotating the shared SpellCache entry; pinned in `r1627-guimg-sequencer.test.js` (cached object gains no KnownCount/MemoCount/SpellIndex)
- 2026-11-30T21:16Z · low · engine purity · `core/Video/AreaCensus.js` is a host area-picker (self-declared "web host; audit P10", residue of the archived `packages/core/src/world/areas.js`) with no engine consumer; `core/ResourceManager.js:26–70` carries a WFX decoder with no oracle counterpart (oracle only maps `IE_WFX_CLASS_ID → "wfx"`, `ResourceManager.cpp:59`) and `parseWfx` has no engine consumer · **fixed r1629** — `AreaCensus.js` + its 2 tests deleted (dead host residue; live host picker is `apps/game/area-list.js`), `parseWfx`/`WFX_*` removed from `ResourceManager.js` + barrel (oracle has no WFX reader), manifest entries marked removed; `wfx-var.test.js` kept VAR-only
- 2026-11-30T21:16Z · medium (rule 21 hardening) · MOS importer · V1 `width/height` reach `new Uint8Array(w*h*4)` with only the block-table bound checked (V2 has a dimension guard) — a 20-byte corrupt MOS can request ~17 GB. `plugins/MOSImporter/MOSImporter.js:203–216` vs `:225`; oracle has the same unguarded `malloc` (`MOSImporter.cpp:29–34,88`), so this is JS-safety hardening, not a parity divergence · **fixed r1629** — 1 GiB RGBA cap (`checkMosDimensions`) on both V1 and V2 paths, loud `BinaryFormatError`; pinned in `r1628-wave7-pins.test.js`
- 2026-11-30T21:16Z · medium · logging (rule 12) · ~120 `services.log?.(…)` optional-chained log calls silently drop their message when a host omits the hook, plus two silent `-1` returns in the save path (`Interface.js:1368,1384`) — the exact case rule 12 exists for · **partly fixed r1629** — the two `writeWorldMap` silent `-1` returns now log (marked rule-12 additions; upstream Interface.cpp:3850–3853/:3878–3880 is silent); the ~120 optional-chained `services.log?.()` calls remain open (host always supplies the hook today)
- 2026-11-30T21:16Z · ledger · `port-status.md` truthfulness · 76 files are nothing but the 8-line generated header yet claim `Readiness: 100%`, and 188 files carry the line overall; the report reads 100% for modules whose code lives under another name (`core/ItemMgr.js` → `core/ResourceMgr.js`) · **fixed r1642** (`scripts/port-files.mjs` reads the body; pin `scripts/port-metadata.test.js`); the residual 118 row-less modules are tracked at r1642 (L-8)
- 2026-11-30T21:16Z · low · cross-cutting · structural mirroring was checked mechanically and is **complete**: every oracle `core/*.cpp` (63) has a same-named port file, every `core/` subdirectory has zero missing mirrors, all 47 oracle `plugins/*/` dirs exist except `Tracy` (profiler, intentionally unported). File-level parity is not the risk surface · verified clean
- 2026-11-30T21:16Z · low · rule 14 · whole-tree grep (`packages/engine/src`): 0 hits for `document.`/`navigator`/`elementFromPoint`/`localStorage`/`requestAnimationFrame`/`innerHTML`/`getContext`/`HTMLElement`/`aria-`/`title=`/`from "node:"`; `console.*` only inside `core/Logging/*` sinks. Engine purity holds · verified clean
- 2026-11-30T21:16Z · disproven · effect queue · `countEffects` "returns 0 where upstream uses −1/`0xffffffff` as a wildcard": there is no ref overload in `EffectQueue`; the `GUIScript.js:311–326` wrapper already maps an empty name to `0xffffffff` and an unresolved named ref to `op < 0 → 0`, exactly `EffectQueue.cpp:326–334` then `:2211–2232` · **disproven** (audit-w7-effects #1)

## Wave 6 (2026-11-30T22:20Z audit: stores, GUIOPT/Start menus, GUIMG sequencer plan, fonts, core-2, GameScript 61-action/75-trigger sample) — fixed r1626; report [`audit-wave6-report.md`](audit-wave6-report.md)

Six parallel read-only audit subagents; raw reports `grb-tmp/audit-w6-{sto,guiopt,guimg,fonts,core2,gamescript2}.md`. 77 findings + verified-clean/disproven lists. Fixed this round (pinned in `packages/engine/test/r1626-wave6-pins.test.js`, 6 pins):

- guiopt F1/F2/F5/F12 + guimg G1 step 1: GUIOPT/GUIMOVIE/GUISAVE/MenuWindow/GUICommon/GUIMG registered in `GUI_SCRIPT_MODULES` (boot.js); `GUIOPT.openQuitMsgWindow` exported (Interface.cpp:1102 RunFunction target). Note: bg2's `SetNextScript("StartOpt")` has no oracle file in this revision — the port's logged refusal is faithful, recorded disproven. **CORRECTED 2026-11-30 by wave 8: this was wrong** — `_blobs_/gemrb-master/gemrb/GUIScripts/bg2/StartOpt.py` exists (63 lines); the check had looked only at the shared `GUIScripts/` dir. Now open, see § Wave 8.
- core2 W6-1: `badSpellProtEntry.stat` = 0xffff (USHRT_MAX, GameData.h:43); stale pin in batch283 updated.
- core2 W6-2: `explodeStar` drops the trailing empty token (String.h:121–157); exported for the pin.
- gamescript2 W6-A1: `givepartygoldglobal` passes gold to `AddGold` as signed (`gold | 0`, Game.cpp:1414), same as `givepartygold`.
- saveload SL-3: `importSavedGame` sets `anotherArea` only when the NPCAreaViewed PC overrides and never for PST (GAMImporter.cpp:179–182).
- sto F1: StoreSession price uses the LAST ext-header's Charges (GUIScript.cpp:9143–9150 last-write-wins). F2: `putItemInBag` applies the vanish rule (expired/non-resellable never enter the bag, GUIScript.cpp:7580–7594). F3: `gulpDrink` reads/writes the BASE IE_INTOXICATION (GUISTORE.py:1910,1923).

Fixed r1626b (pins in r1626-wave6-pins.test.js, now 9): guiopt F3 quit-dialog Save arms `QuitAfterSave=1` (GUIOPT.py:459–464) consumed on GUISAVE close (GUISAVE.py:311–318); F6 Full Screen checkbox → `setFullScreen` seam → `Video.setFullscreenMode` (GUIScript.cpp:11518–11524, GUIOPT.py:176–178) via new `optCheckbox.onPress`; F7 engine `setGamedaysAndHourToken` sets all 7 date tokens (GUICommon.py:115–131 + SetFullDateTokens :703–716), host clock seam calls it after setCurrentDateTokens.

Fixed r1627 (G1 complete, pinned in r1627-guimg-sequencer.test.js, 6 pins): GUIMG sequencer/contingency half ported — loadCondition/loadExclusions, openSequencerWindow (window 6 editor, P0/P1/P2), updateSpellList/buildSpellList/contTypePressed/levelIncrease/Decrease/contingencyHelpSpell/DeleteSpell1-3/HelpCondition/Target, contingencyOk (CastSpellOnCondition/Sequencer:Store with Resource1-3+SourceRef, learns Source+"d") /contingencyCancel, openContingenciesWindow (window 7 list + dispel, :818 quirk preserved), EE contingencies button in initMageWindow (:61–78). New plugin wrappers: applyNamedEffect extended with resref2/3/source (GUIScript.cpp:11815–11818), getEffects (:11932–11990), dispelEffect (:8547–8560), getSpellCastOn (:12334–12347), controlSetFont (:2537–2545); Spellbook.getMemorizedSpells (Spellbook.py:127–148).

Open (deferred): guiopt lows; fonts F1 PNG decode (PST/IWD2 scope), F2 TTF iconv, F3 rule-12 logs; core2 W6-3..W6-6 lows; sto F4-F6 lows; CRE-06 non-BG2 layouts. gamescript2 verified 627/629 actions + 426/426 triggers covered, sample deep-clean.

## Wave 5 (2026-11-30T20:00Z audit: CRE importer, save/load round-trip, world map, audio fidelity, missing-parts sweeps of Map/Scriptable/VVC+script links/GUIScripts) — fixed r1624 (commit pending); report [`audit-wave5-report.md`](audit-wave5-report.md)

Eight parallel audit subagents; raw reports in `grb-tmp/audit-{cre,saveload,worldmap,audio2,missing-map,missing-scriptable,missing-vvc-links,missing-guiscripts}.md`. 52 verified findings + verified-clean/disproven lists. Fixed this round (pinned in `packages/engine/test/r1624-wave5-pins.test.js`):

- WorldMap D1: `getEncounterLink` now uses the non-const flexible GetArea pass (WorldMap.cpp:361–366). Fixed in r1623 (f0ca8cd7).
- WorldMap D2: `DistanceScale*4` BFS accumulation and WorldMapControl trunc wrap mod 2^32 (WorldMap.cpp:296–297, GUIScript.cpp:2905/2920). Fixed r1623.
- Scriptable F1: `auraPolluted` emits the AuraCleansed feedback under FT_STATES (Scriptable.cpp:1634–1637). Fixed r1623.
- GAM SL-2 bestiary: parse/serialize + `importSavedGame` persist `game.beasts` (GAMImporter.cpp:281–288, 1164–1182). Fixed r1623.
- Audio A1: `soundDurationMs` trunc law incl. ACM /channels (SoundMgr.h:29–35, WAVReader.cpp:172–176); hoisted to module scope and exported for the pin. Fixed r1624.
- Audio A2: buffer-cache `disposable()` now reflects `buffersInUse` (SDLAudio.cpp:44–58). Fixed r1623.
- Audio A4: SDLAudio SetChannelPosition pan/distance ported engine-side (boot.js) + host `platform-web/audio.js` panners + `setPosition`. Fixed r1623/1624.
- GUIScripts G3: LUSpellSelection chargen memo mode (BG1/IWD2 wizard) — MemoBook toggle via MemorizePress (LUSpellSelection.py:386–420), known-spell listing (ShowKnownSpells :330–336), Done memorizes picks first (:253–258). Completed r1624.

Fixed r1625 (this round, pin in r1624-wave5-pins.test.js): GUIScripts G2 — ActionsWindow weapon-set row (SetupWeaponSets/SetOffHandButton/SelectWeaponSet(Ability), UAW_WEAPONSETS=15, OffhandRightPressed) + configure-bar row (SetupButtonChoices/customizationBar, UAW_CONFIGUREBAR=16, SettingButtons→SaveActionButton wrap) + new `GemRB.SetupQuickSlot` export (GUIScript.cpp:10850–10870) + ACT.CLEAR/RESTORE (ie_action.py:41–42); SL-1 PST/GemRB 5 quick-item slots in exportGame (GAMImporter.cpp:936–953); audio A3 stopLooping 1000 ms fade (SDLAudio.cpp:172–179, host `fadeOutSound`); Movable F2 rule-12 logs on null-area randomWalk/moveTo.

Open (deferred, owner-approved scope): GUIScripts G1 GUIMG sequencer/contingency half (GUIMG.py:420–839), G4–G14 mediums/lows; CRE-06 non-BG2 CRE versions (PST/IWD2/IWD/GemRB readers+writers); SL-3..SL-10 lows; audio A6–A7 (intentional loud ACM failures, rule 12) and A10 (OpenAL-beyond-SDL occlusion/pitch, recorded r1187); Map M1 (PST-gated). Missing-parts sweeps (Map 0 high/med, Scriptable 0 high/med, VVC/VEF/Projectile/GameScript-links 0 missing) recorded as verified clean in the raw reports.

Fixed r1625 (audio polish round, plan [`specs/audio-system.md`](specs/audio-system.md), pins `packages/engine/test/r1625-audio-polish.test.js` + `packages/platform-web/test/audio.test.js`): **A3** stopLooping = 1000 ms fade (`SDLAudio.cpp:172–179`, host `fadeOut`), **A5** 24+1 channel allocator with steal-oldest + reserved refusal (`SDLAudio.cpp:17,340,347–359`, `ChannelManager.cpp:38–52`), **A8** WAVReader zero-filled short-fmt fields (`WAVReader.cpp:139–143`), **A9** Ambient ieWord/ieDword wraps (`Ambient.cpp:13–21,33–40`), **M5** rule-12 boot WARNING + once-only DEBUG no-op audio proxies when no driver (no-op `switchPlayList` returns 0 so saves don't diverge — save-pipeline-real pin). A2/A4 were already fixed r1623/r1624.

## Wave 4 (2026-11-30T17:05Z full-project audit: host/platform, video/sprites, importers A/B, FX opcodes 0x00–0x1FF, dialog/journal, stats/classes, game core, GUI) — fixed r1622 (commit 053f76f8)

Ten parallel audit subagents verified the port against the GemRB oracle
(consolidated ledger `grb-tmp/all-audit-findings.md`; report
[`audit-wave4-report.md`](audit-wave4-report.md)). 140 verified findings; all but
the deferred set were fixed and pinned in r1622 (`r1622-wave4-lows.test.js` + 21
updated pin files). The live AR0601 BF1 combat-music race was root-caused to
`createMusicStream.hasProcessed()` ignoring pause state (music-audit F1) and fixed
in `platform-web/src/audio.js`. Full per-finding rows moved to
[`found-issues-archive.md`](found-issues-archive.md) (wave-4 section, newest
first). Deferred per owner decision: PST/IWD2-only rows (IA-5/7/8/9/10), dormant
IniSpawn INI ctor (GC-10), latent-on-BG2:EE rows (ST-3/ST-6/ST-10), iwd2 stun
(FA-6, logged), PST src-list (FB-17), PNG decode (V-12), H-13 doc-only, and the
host-side WebAudio-seam memory items L1–L8/F2–F4 — engine-side caches verified
bounded. Follow-up (same round): per-test-file RSS scan
([`test-memory-report.md`](test-memory-report.md), runner `grb-tmp/scan-test-mem.sh`)
showed 13 multi-boot real-disc files peaking 2–5 GB in one process; root cause was
each in-process `bootEngine` retaining the previous boot's memoized resource bytes —
fixed centrally: `createResourceCache` gained `dispose()` and `bootEngine` disposes the
previous boot's cache on re-boot (boot.js, `activeResourceCache`). With
`--test-concurrency=1` the full `GRB_TEST_DATA=1` gate now passes at the 2 GB heap cap
(5275/0). Further wave-4 deferrals fixed: ST-3 (InitActorTables clamp mutation via
`applyMaximumValues`), ST-6 (full LUProfsSelection prof-points law), GC-10 (IniSpawn INI
constructor), FA-1 remaining raw-dword color sites. Pins: `r1622-wave4-lows.test.js`
(16) + fxopcodes color pin.

## Wave 3 (2026-11-30 game-logic truthfulness sweep: combat, trading, thieving, scripts/party-AI, music/audio leaks, inventory, magic, progression, world/exploration) — fixed r1621

Eight parallel audit subagents verified the port function-by-function against the
GemRB oracle; every confirmed divergence was fixed and pinned in r1621 (high: INV-01
fxEquipItem slot-effect, INV-02 ITM qualifier offsets, M1 double ProjectileAnimation
decrement, PF-1 ClearSearchMapFor circle size, L1/L2 looping-audio leaks). All rows
moved to [`found-issues-archive.md`](found-issues-archive.md) (wave-3 section).
Residual deliberate deviations (W-2 self-click checker, W-4 addActor setSpeed,
FileCache 1 GiB budget vs disk spill, L4/L5 boot raw-cache retention, IniSpawn
I-1..I-5 dormant on BG2, SPL V2.0, STORV9.0, GUIScript store exports) are recorded
in `decisions.md` round 1621. Gates: `npm test` 5067/0, `GRB_TEST_DATA=1` 5282/0,
`GRB_TEST_EE=1` 5164/0.

## Wave 2 (2026-11-30T06:33:48Z sweep: CHU UI, audio, save/load, input/cursors, logging, broad) — fixed r1619 (high/med) + r1620 (deferred lows)

All high/med rows from the wave-2 sweep were fixed and pinned in
`r1619-wave2-fixes.test.js` (plus updated pins in are-writer / itm-decode / r1519 / r1364 /
r1547 / gui-cursor / gui-control-window / gui-windowmanager / time-input /
gamecontrol-input). The full rows moved to
[`found-issues-archive.md`](found-issues-archive.md). The deferred lows (V5–V7 and the
~20 CHU lows) were fixed in r1620 and pinned in `r1620-deferred-lows.test.js` plus updated
pins in gui-control-window / gui-controls / save-writing; residual deliberate deviations
are listed in `decisions.md` round 1620. Not-ported-by-design deviations are also recorded
in the archive: FATAL-without-abort logs in synthetic harnesses (CharGen/GameData),
upstream's own ARE tile-reader stride quirk.

## Verified clean in this sweep (no divergence found)

- 2026-11-30 (wave 1): Store/StorePricing/StoreSession/Highlightable/Container/Door/InfoPoint vs oracle (line-level); GameScript census — all 629 actions + 426 triggers resolve; interpreter core, action queue, variable links, matching/targets, parser; combat attack chain, to-hit/AC, damage chain, CombatInfo, projectile hit path; party selection/join/XP/rest/orders/formation/Map lookup (see archive + audit reports).
- 2026-11-30 (wave 2, per audit reports): SoundMgr/MusicMgr/Audio Playback+Settings+Ambient(Mgr)+SpatialMonitor/MusicLoop/Interface audio init/Map playAreaSong+resolveTerrainSound/Game changeSong+weather; EventMgr dispatch law, NextEventWindow/DispatchEvent, DrawCursor/DrawTooltip chains, Window dispatch, Control action keys, GameControl keys/mouse/cursor, SDL translation + sdl-input adapter, Button hotkeys, TextEdit/TextContainer editing; Logging plumbing (levels, gates, formatting, error()→throw); SaveGameIterator CanSave/slot lifecycle, SaveGameAREExtractor, SAV archive, WMP, GAM parse/write, CRE round-trip, effect serialization V1/V2, versions/CHR; journal, dialog handler/DLG parse, worldmap, spawns, spellbook/Spell/SPL/EFF/PRO importers, inventory equip/loot, chargen/levelup/dual, 2DA/IDS/TLK/WED, timers, fog, VVC/VEF. Detail in each audit's "verified clean" section (session transcripts).

## Wave 9 full-coverage audit (2026-12-01 UTC — report [`audit-wave9-report.md`](audit-wave9-report.md); 8 verifier subagents, 521 files / 186 183 lines, raw reports in `grb-tmp/audit-w9-w9-*.md`)

Statuses are as of `d24630be`; the concurrent r1629 commits closed five of the thirteen HIGH rows
mid-wave. MED/LOW rows (45 + 87) are enumerated in the report; only the HIGHs and the ledger/hygiene
findings are repeated here.

- 2026-12-01T01:10Z · **HIGH** · GUI dispatch · `boot.js:370–429`, `:440–443` · `Interface.cpp:733,742,758,776,788,808`; `Game.cpp:1444,1668`; `Actions.cpp:2305` · **W9-UI-1 / W9-GUISC-1** GUI-script dispatch registry incomplete: 46/79 modules registered, alias layer only `exact ‖ lowerFirst`, so 17/38 engine `runGUI` pairs and 54/64 `keymap.2da` rows resolved to `null` + WARNING. **fixed r1632** (acronym alias index; the last two dead pairs are upstream no-ops — `Maze` is PST-only and `OpenIdentifyWindow` is upstream's own FIXME). Was **partly fixed r1629 (`5b620086`)** — 60 keys now, 181/799 upstream defs resolve (was 131/799); 14 probed pairs still dead.
- 2026-12-01T01:10Z · **HIGH** · keymap · `boot.js:5599–5660` · `KeyMap.cpp:125–126` · **W9-UI-2** `runKeymapFunction` hard-codes 5 rows and delegates the rest to a host hook: no path from a `keymap.2da` row to `resolveGUIScriptFunction`, so 25 `ActionsWindow.*Pressed` rows + `GUICommon.LocationPressed/ResolveKey`, `GUICommonWindows.HardPausePressed`, `MenuWindow.AIPress` cannot dispatch engine-side. · **fixed r1632** (every keymap row resolves through `resolveGUIScriptFunction`, the acronym alias index included)
- 2026-12-01T01:10Z · **HIGH** · GUIScripts · `GUIScripts/PortraitWindow.js` · `Interface.cpp:733` · **W9-GUISC-3** EF_PORTRAIT never repainted the HUD portraits (host supplied the pane). · **fixed r1629 (`5b620086`)**; `OpenPortraitWindow` still absent (MED).
- 2026-12-01T01:10Z · **HIGH** · GUIScripts · `ActionsWindow.js` (3 exports vs 93 upstream defs), `GUIScript.js:1360–1420` · `GUIScript.cpp:10509–10530,10563` · **W9-GUISC-4 / W9-UI-3** `setActionIcon` dropped `BindDictVariable("QuickSlotButton")` + `SetHotKey`, so customisation always targeted slot 0, the quickspell slot computed `undefined - 3`, F1–F12 never fired. · **fixed r1629 (`d24630be`)**, verified (`GUIScript.js:1390,1432,1463,1752`); the folded 3-export architecture stays a documented structural deviation.
- 2026-12-01T01:10Z · **HIGH** · GUIScripts · `boot.js` EF_* dispatch · `Interface.cpp:758,776,808`; `Actions.cpp:5434,5896`; `Game.cpp:711` · **W9-GUISC-5** forced store / chapter text screen / ShowMap / GenerateMaze did nothing. · **3 of 4 fixed r1629** (GUISTORE, TextScreen, GUIMA registered); **`Maze` disproven for the BG2:EE target** — `Maze` exists only in `GUIScripts/pst/Maze.py`, so upstream's `PyImport_ImportModule("Maze")` fails on BG2/EE exactly as the port's logged refusal does (r1632).
- 2026-12-01T01:10Z · **HIGH** · GUIScripts · `Game.cpp:1668` path · `Game.cpp:1668` · **W9-GUISC-6** party-overflow "party is full" prompt never appeared (`PartyReform.OpenReformPartyWindow` unresolved). · **fixed r1629**
- 2026-12-01T01:10Z · **HIGH** · GUIScripts · `Start2.js:80`, `TextScreen.js:297` · `bg2/StartOpt.py:56–71`; `TextScreen.py QuitGame` · **W9-GUISC-2** main-menu **Options** dead-ends and the credits screen never quits — `StartOpt` and `QuitGame` have no port at all. · **fixed r1632**
- 2026-12-01T01:10Z · **HIGH** · GUIScripts alias · `boot.js:440–443` · `KeyMap.cpp:126` (`Toggle_AI → MenuWindow.AIPress`) · **W9-GUISC-28** the single-character lowercase alias cannot bridge an acronym (`AIPress`→`aIPress` vs export `aiPress`) → the BG2:EE `A` key is dead even with the module registered; same class latent for `GetGUISpellButtonCount`/`GetACBonuses`. · **fixed r1632**
- 2026-12-01T01:10Z · **HIGH** · Scriptable actor · `Scriptable/Actor.js:2902`, consumers `:4225`, `:4427`, `:4437`; `GameScript/Matching.js:215` · `Actor.cpp:11482–11505,7283,7297,6261` · **W9-SCRIPTABLE-1** invisibility/sanctuary/stealth mechanically inert: the real `isInvisibleTo` (port `:7466`) is never consulted by `getDefense` (attacker-invisible DEX strip, self-invisible +4 AC), `validTarget(GA_NO_HIDDEN)` or script matching — a `() => false` stub default is used. Still open from wave 7 F2. · **fixed r1632**
- 2026-12-01T01:10Z · **HIGH** · effects/spell · `core/Spell.js:407,447` · `Spell.cpp:126–127` · **W9-EFFECTS-1** `playDirectional` is never installed by boot (and drops `SFXChannel::Casting`): no spell casting sound ever plays and `caster.castingSound` is never set. · **fixed r1632**
- 2026-12-01T01:10Z · **HIGH** · journal · `core/Journal.js:33–47,97–112`; supplier `core/Game.js:200–203` · `Game.cpp:1068–1097`; `Interface.cpp:3040–3042`; `Actor.cpp:1570–1575` · **W9-GAMESCRIPT-1** journal feedback dead end-to-end: `hasMiscFeedback`/`getString`/`getStringSound`/`emit` are silent-default constructor seams, `services.journalOptions` is spread but set nowhere, `emit` has no consumer → "Journal updated" text + sound never appear; the pinning test injects the seams, hiding it. · **fixed r1632**
- 2026-12-01T01:10Z · **HIGH→MED (per-path analysis, kept for traceability)** · GUI events · `boot.js:4131–4135, 5137–5160` · `Interface.cpp:737–744,774–778`; `GameControl.cpp:2176` · **W9-UI-4** host stand-ins for two engine dispatch mechanisms (`EF_OPENSTORE`→`storeEvents.onOpen` before `setEventFlag`; `ActionsWindow.UpdateActionsWindow`/`SelectionChanged`→`guiHooks`) plus a faked `getWindow("ACTWIN")`. · **fixed for the EF_OPENSTORE half r1632** (the two HUD projections stay documented interim)
- 2026-12-01T01:20Z · **HIGH (ledger integrity)** · ledgers · `port-manifest{,.unverified,.done}.json` · — · **L-6** 492 entries / 215 targets: 25 dangling targets (10 point at the deleted `packages/core/src/formats/*`), 101/407 `done` entries list **no test**, 38 `notes` still cite the deleted `@grb/core`/`@grb/sim`, 61 `done` entries are `portPercent < 100` (three at 0: `GameControlDefs.h`, `GUIFactory.h`, `Slider.h`), 161 entries have no `target`. · **fixed r1632** (0 dangling, 0 stale notes, 159 mirror targets backfilled; the portPercent/test sub-claims do not reproduce on the current split ledger)
- 2026-12-01T01:20Z · **LOW (repo hygiene, rule 16)** · repo root · `scratch-textarea.js` · — · **L-7** a scratch probe is committed at the repo root although its own header says "not committed"; it is the only root-level `.js`. · **fixed r1632** (removed)
- 2026-12-01T01:20Z · **MED (rule 12, measured)** · whole tree · 148 `catch` blocks scanned · rule 12 · **L-4** 55 `catch` blocks log nothing (41 in hosts/platform adapters that must log via `mainLogger.event`/the injected hook; engine hits `GameData.js:233`, `MainLogger.js:103`, 7 `.catch(()=>{})` in `boot.js`). · **fixed for the engine + live host r1632**; the remaining platform-adapter catches are lookup-miss contract paths (see `known-issues.md`)
- 2026-12-01T01:20Z · **MED (rule 8, measured)** · tests · 826 test files vs 521 source files · rule 8 · **L-5** 89 source files are mentioned by no test; ~14 are gameplay-relevant (`GUIScripts/BGCommon.js`, `ImportGame.js`, `core/VarFile.js`, `EnumFlags.js`, `ResourceMgr.js`, `ServiceCache.js`, `Video/RgbaCanvas.js`, `plugins/GUIScript/Python*.js`, …). · **fixed for the gameplay-relevant sources r1632** (6 new pins); the rest are comment-only placeholders or bodyless media decoders

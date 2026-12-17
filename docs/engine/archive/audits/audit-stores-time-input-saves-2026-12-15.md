# Audit — stores and trade, world time and rest, area info points, keyboard focus, PST/IWD2 saves, scripted actions (2026-12-15)

Scope: the fifth round of the bug hunt, six read-only readers over areas the four earlier
sweeps had not opened. Two of them are the first to find **P2s that change what the player
sees while shopping** and **what a save contains**.

| area                                                 | verdict                                                               |
| ---------------------------------------------------- | --------------------------------------------------------------------- |
| stores, trade prices, stealing, identification       | **2 P2** (a quote below the charge, dead conditional stock) + 4 P3/P4 |
| world time, rest, rest encounters, fatigue, travel   | no reachable defect — 2 P4s behind malformed data                     |
| area info points, triggers, traps, doors, containers | 1 P3 (a dropped item made a second, invisible pile)                   |
| keyboard input, hotkeys, focus, tooltips             | 1 P3 (every `HotKey(O:x)` trigger permanently false) + 1 P4           |
| PST:EE / IWD2 save round trip and record sheets      | **3 P2** + 1 P3 + 2 P4, and a known P1 gap (no `CRE V2.2` reader)     |
| scripted actions and triggers (party AI)             | no reachable defect — 2 P4s about port-only bindings                  |

Eight defects are fixed and pinned here. Six stay **open** with their reasons (one needs a
whole importer), because the round-4 fixes were already the largest slice of the six.

## Findings

| id                 | sev | port location                                                            | oracle cite                                                                                         | finding                                                                                                                                                                                                                                                                                                                                                                                        | status |
| ------------------ | --- | ------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| TRADE-STORES-2     | P2  | `GUIScripts/GUISTORE.js:1017–1022`                                       | `GUISTORE.py:1671` + `:1682–1683`                                                                   | The shopping pane's per-row price had both arms of `Price = GetRealPrice(pc,"buy",…)` / `if not Inventory: Price = GetRealPrice(pc,"sell",…)` swapped, so the row quoted the party's _payout_ while the till charged the markup price: BG2:EE `OHBMHSM` showed **30 GP** for a scroll it charged **135 GP** (CHR 18). Only the label was wrong — the 11 760-pair price differential was clean. | fixed  |
| TRADE-STORES-1     | P2  | `boot.js` `gameData.loadStore` seam                                      | `Store.cpp:50–63`, `STOImporter.cpp:125–134`; dead arm at `boot.js` `openStoreSession`              | The store the shop uses comes from `gameData.getStore()`, whose `storeFromRecord` call passed **no** `getString`/`getCondition`/`evaluateCondition`, so every PST `InfiniteSupply > 0` entry kept the "treated as available" fallback and `openStoreSession`'s own conditioned copy was dead. 6 shipped PST:EE stores carry 82 gated items (`COAX`'s thief-only stock).                        | fixed  |
| TRADE-STORES-3     | P3  | `GUISTORE.js` pane list/redraw/scrollbar; `StoreSession.buy`/`steal`     | `Store.cpp:65–77,162–180`; `GUIScript.cpp:7126,7672–7677`                                           | The pane and both index resolutions read the raw `store.items`, not `GetRealStockSize()`/`GetItem(idx, true)`, so once TRADE-STORES-1 was fixed every row past a hidden one would name the wrong entry. Now one `stockView()`/`stockItem()` pair is the only index law.                                                                                                                        | fixed  |
| INFOPOINTS-DOORS-1 | P3  | `core/Map.js:689–700` (`getPile`)                                        | `Map.cpp:3245` → `TileMap.cpp:175–197` (`GetContainer(position,type)` is a **BBox** lookup)         | `getPile` used `getContainerByPosition` (exact `Pos` equality, `TileMap.cpp:199–222`), so a search square that already held a shipped ARE pile answered "none" and dropping an item there created a second `heap_x.y` pile that the loot window at that spot never shows (it finds the authored pile first). Reproduced with a probe.                                                          | fixed  |
| KEYS-FOCUS-1       | P3  | `core/GUI/GameControl.js:1789`                                           | `GameControl.cpp:716` → `Game.cpp:526–533`                                                          | An unbound key sent `String(character).toUpperCase()` (`"97"`) to `Game.sendHotKey`, where the oracle queues `TriggerEntry(trigger_hotkey, (ieDword) towupper(Key.character))`. Every BCS `HotKey(O:x)` trigger compares an int and so was **permanently false** — a mod's or an area script's hotkey never fired.                                                                             | fixed  |
| PST-SAVE-1         | P2  | `GUIScripts/iwd2/GUIREC.js:1594`                                         | `iwd2/GUIREC.py:21,765` — `HasFeat(pc, FEAT_ARMORED_ARCANA)`                                        | The arcane-spell-failure block passed the _stat id_ `IE_FEAT_ARMORED_ARCANA` (102) where upstream passes the **feat index** (4), so `HasFeat` answered −1 and the sheet always showed a bogus `Armored Arcana: +5%` row and an `Other` row off by 5.                                                                                                                                           | fixed  |
| PST-SAVE-3         | P2  | `boot.js` save layer (`SaveGameIterator` prefix + `gameNameResRef`)      | `Interface.cpp:485–489`, `:2541`, `:3834`; `SaveGameIterator.cpp:233–238,339,446`                   | The save base name was hard-coded `BALDUR`/`baldur` in a shared path where GemRB derives `GameNameResRef` from `INIConfig` minus its extension: IWD2's base GAM (`ICEWIND2.GAM`) was never found and every written `.gam/.sav/.bmp` carried the wrong name. Now one exported `saveBaseName()` (`torment.ini` → `torment`).                                                                     | fixed  |
| PST-SAVE-4         | P2  | `plugins/GAMImporter/GAMImporter.js` (`exportGame`)                      | `GAMImporter.cpp:1161–1172`                                                                         | PST's bestiary is read into `game.beasts` but `exportGame` never passed it to `serializeGam`, so every save wrote 260 zero bytes and the journal's Beasts page emptied on reload.                                                                                                                                                                                                              | fixed  |
| TRADE-STORES-4     | P3  | `core/StoreSession.js` `#takeFromBag`/`#sell` bag arms                   | `GUISTORE.py:1079–1084,1225–1231`; `GUIScript.cpp` `SellBetweenStores`                              | Container-store transfers move **no gold** either way (a bag charges 0 and pays 0) where GemRB floors both through `GetRealPrice` (1 gp per item, or 20 % when the container already stocks it); the SELL label still quotes the figure the port refuses to pay. Partly a recorded deliberate deviation (r1920), partly a label/payout disagreement.                                           | open   |
| TRADE-STORES-5     | P3  | `StoreSession.js` gold writes (`:330,:560,:579,:671,:680,:689`)          | `GUIScript.cpp:4900–4913` (`GameSetPartyGold` = raw assignment) vs `Game.cpp:1414–1426` (`AddGold`) | Every store gold write goes through `Game.addGold`, which clamps at 0 and pushes `GotGold`/`LostGold` floats, where GUISTORE assigns the absolute total with `GameSetPartyGold` (clamps nothing, prints nothing): each purchase/sale adds a gold message GemRB does not show.                                                                                                                  | open   |
| TRADE-STORES-6     | P3  | `GUISTORE.js:814–816` (`SellSum`'s bag multiplier)                       | `GUISTORE.py:1226–1227` + `:1131`                                                                   | The `Price *= Purchased` factor is keyed on the **left** store being a container, where upstream keys on the open right-hand `Bag`: in two-window bag mode selling N>1 pays one item's price while the transfer moves all N.                                                                                                                                                                   | open   |
| TRADE-STORES-7     | P4  | `StoreSession.js` bag branch of `#sell`                                  | `GUIScript.cpp:7582–7596`                                                                           | The container deposit path skips the `Expired`/`RESELLABLE` vanish rule the shop branch implements, so an expired item survives where GemRB destroys it (the port is the kinder side).                                                                                                                                                                                                         | open   |
| PST-SAVE-2         | P1  | `plugins/CREImporter` (no V2.2 reader/writer)                            | `CREImporter.cpp:452–471,1846–1850`                                                                 | The port reads and writes `CRE V1.0`/`V1.2` only, so an IWD2 save (embedded `CRE V2.2` party records) cannot be loaded or written at all. Known deferred spec gap; recorded as **open** because it is a whole importer, not a cast.                                                                                                                                                            | open   |
| PST-SAVE-5         | P3  | `plugins/GAMImporter` PST load arm                                       | `GAMImporter.cpp:186–188`                                                                           | The PST arm's `VOODOO_VISUAL_RANGE = (14 + LEVELFIGHTER) * 2` for TNO is missing, so the visual range stays at the boot value 34 instead of 30+.                                                                                                                                                                                                                                               | open   |
| PST-SAVE-6         | P4  | `GAMImporter.js` `gamStoredFileSize`                                     | `GAMImporter.cpp:645–651`                                                                           | The familiar block is sized 400 + 260 bytes for PST where upstream sizes only the 260-byte bestiary; latent because only a `> 0` test reads it.                                                                                                                                                                                                                                                | open   |
| PST-SAVE-7         | P4  | `GUIScripts/iwd2/GUIREC.js` kill-share row                               | `iwd2/GUIREC.py:893–906`                                                                            | The misc page guards the kill-share row on `totalCount` where upstream (copy-paste) guards on `TotalPartyExp`; a party with XP but no kills hides a row GemRB shows.                                                                                                                                                                                                                           | open   |
| KEYS-FOCUS-2       | P4  | `core/GUI/Button.js` `unregisterHotKey`, `WindowManager.destroyViewTree` | `Button.cpp:28–37` (`~Button` unregisters)                                                          | A destroyed window never unregisters its buttons' global hotkeys, so the EventMgr table grows one dead closure per closed window (5 open/close cycles → 5 entries; none can fire, the window is disabled). Rule 21: an unbounded retention.                                                                                                                                                    | open   |
| WORLDTIME-REST-1   | P4  | `core/Scriptable/Actor.js:1612–1616`                                     | `Actor.cpp:9322–9326`                                                                               | Partial-rest detox divides by `intoxcon` only when `rate > 0` and otherwise uses `hours*25`, where C++ always divides (0 → SIGFPE, negative → intoxication rises); identical for every positive rate.                                                                                                                                                                                          | open   |
| WORLDTIME-REST-2   | P4  | `core/Map.js:1574`                                                       | `Map.cpp:3449–3466`                                                                                 | `DayNight` is stored unconditionally where upstream sets it only in the night-fallback branch, so a _failed day_ tileset load suppresses the per-tick retry and keeps the night tileset. Unreachable with intact WED/TIS data.                                                                                                                                                                 | open   |
| PARTY-AI-ACTIONS-1 | P4  | `core/GameScript/ActionLinks.js` (`destroyitemobject`, `setrenderable`)  | `GameScript.cpp:487–1099` (no such row; `:2269–2276` logs "Unknown Action" and runs NoAction)       | The port binds two PST:EE action ids the oracle's table does not have, so it destroys items and hides sprites where GemRB refuses. Documented rule-25 extension for PST:EE 455/467, bound by name so BG2:EE never reaches it.                                                                                                                                                                  | open   |
| PARTY-AI-ACTIONS-2 | P4  | `core/GameScript/ActionLinks.js:855,858,860`                             | `GameScript.cpp:2269–2276`                                                                          | `continuegame`, `disableai`, `waitforvoicechannel` are registered as silent `() => {}` no-ops although the oracle has no such action name, so upstream's once-per-action "Unknown Action" warning is lost. Game-visible behaviour identical.                                                                                                                                                   | open   |

## Disproven in this round (do not re-file)

- **The price arithmetic itself** — 11 760 comparisons of `StoreSession.price()` against a
  line-for-line transcription of `GUISTORE.py:1747–1801` (186-entry `OHBMHSM`, `BAG19`,
  `BAG19A` × sell/buy × CHR 3/12/18/25 × reputation 1/10/20 × mercantile on/off): **0
  mismatches**. The `chrmod` oddity, the sell-only reputation term, the 1-gp double floor,
  the floor-vs-trunc question and `QuerySlot`'s identity mapping were each checked and are
  upstream's own behaviour.
- **Rest**: the `interrupted && hours != 8` vs `first.slept !== 8` equivalence,
  `GetPC(i,true)` roster indexing, the `= 99` heal sentinel, the 8-hour replay and the
  dream/movie day-night inversion are all faithful; the absent `GUIWMAP.py` does not make
  travel time-free (it is `AdvanceTime(hours*300)`).
- **Info points, traps, doors**: the region phase order, `wasActive`, `SetInTrap(ipCount)`,
  portal/trap sound, `UseExit`, `ClearTrap`, the whole `Highlightable` trap/lock law (XP
  indices, messages, re-arm), `fx_find_traps`, every `Door` function and its five BCS acts,
  `AutoLockDoors`/`UpdateDoors`, `Container`'s item law and the `Container.py` loot window.
- **Keys/focus**: ESC double-close (upstream does it too), the `focus !== this` guard,
  a `SpanSelector` monitor leak (cleared in `clearSelectOptions`), TAB-release double
  `DisplayHeadHPNames`, dialog digits pre-empted by portrait hotkeys, "global hotkeys are
  dropped in the live host" (`manager.setEventMgr` runs first).
- **PST/IWD2 saves**: `TORMENT.GAM` (GAMEV1.1) and `BALDUR.GAM` (GAMEV2.0) parse → serialize
  with only the two upstream-documented byte differences (formations folded into the
  `WhichFormation` slot; the unused party-inventory table zeroed). Round trip otherwise exact.
- **Scripted actions**: name coverage (aliases included), all 624 action flag words, all 421
  trigger flag words, all 69 `TRIGGER` ids, `IF_*`/`SC_*` words, the per-action object-accessor
  choice, `SetWait`/`AddTrigger`/`SetLastTrigger` presence, `MoveNearerTo` overload choice and
  every runtime seam the actions read — machine-diffed against the oracle tables.

## Checked clean (do not re-audit)

- **Stores**: `AcceptableItemType`, the `AddItem` stack law, `AddStoreItem`/`MergeItems`/
  `CalculateWeight`, the `IsValidStoreItem`/`FindStoreItem`/`ChangeStoreItem` chain, steal
  chance and `StealFailed` consequences, identify cost/`EndGold`, the `raisdead.2da` cure
  override, refusal strrefs, `storeButtons` and the gold script actions.
- **World time**: 8-hour rest time and its replay, partial-rest hp scaling, `Heal(0)`,
  `CastOnRest`, `PartyRested`/`EF_ACTION`, message + `HOUR`/`DURATION` tokens, `CanPartyRest`'s
  check order, `CheckRestInterruptsAndPassTime` gates/chances/EE branch/spawn budget,
  `UpdateFatigue`, `AdvanceTime`'s hour gate/regen/door lock/familiar teleport/`ChangeMap`,
  `IsDay` 6–20, the 7–20 TimeOfDay bands, clock dial, pause paths, worldmap travel.
- **Info points**: the ten candidates in the report, each with the trace that kills it.
- **Keys**: key translation/modifier packing, numpad and text-input keydown, `Ctrl+V`,
  `BlocksEvents`, repeat/DDelay, the hotkey packing and `< ' '` refusal, hotkeys-before-taps,
  `Window::Register/UnRegisterHotKeyCallback`, the `DispatchKey` order, `Window::OnKeyPress`,
  `Control::OnKeyPress` + `ActionKey` packing, `Button::SetHotKey/HandleHotKey/TooltipText`
  (incl. the F1..F16 suffix), `MakeDefault`/`MakeEscape`, the WM TAB/ESC arms, the focus chain
  and the whole tooltip pipeline.
- **Actions**: the priority set (`MoveToPoint`, `Attack`, `Spell`, `UseItem`, `EscapeArea`,
  `Rest`, `TakePartyItem`, `ChangeAIScript`) is clean.

## Artifacts

- `packages/engine/test/r2090-flow-sweep.test.js` — TRADE-STORES-1/3, INFOPOINTS-DOORS-1,
  PST-SAVE-3.
- `packages/engine/test/r1920-store-mode-flags.test.js` — the row-price pin, flipped to the
  oracle's two sides (it had asserted the bug).
- `packages/engine/test/gam-write.test.js` — PST-SAVE-4.
- `packages/engine/test/r1983-iwd2-weapons.test.js` — PST-SAVE-1 (the feat index, not the
  stat id).
- `packages/engine/test/gamecontrol-input.test.js` — KEYS-FOCUS-1.
- Six report files with their probes stay under `grb-tmp/round4/` (rule 16, not committed).

Verification: the touched suites plus `npm test`, `npm run check`, `npm run build:web` —
counts in the round's `Totals:` line.

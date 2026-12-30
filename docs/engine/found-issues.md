# Open verification findings

Each section retains the original evidence and disposition. See the [verification history](found-issues-archive.md) for closed findings, documented exceptions and clean checks. Use [mechanics](../../packages/engine-docs/mechanics/index.md) for current behavior. Record new discrepancies per AGENTS.md rule 18.

## 2026-12-31T13:40Z · Owner-requested look: centred creation pages, a legible quit box, a log that opens with a line

[Decisions](decisions.md) · [character creation](../../packages/engine-docs/mechanics/characters/character-creation.md) · [message window](../../packages/engine-docs/mechanics/interface/message-window-and-action-bar.md) · [quit box](../../packages/engine-docs/mechanics/interface/options-window.md) · [release pictures](../../tests/pictures/README.md)

| id         | sev | port location                                                             | oracle cite                  | finding                                                                                                                                                                                                                                                                                                                            | status                                                                                             |
| ---------- | --- | ------------------------------------------------------------------------- | ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| CGPOS-2    | P5  | chargen · `packages/engine/src/GUIScripts/CharGenCommon.js:54–75`         | `bg2/CharGenCommon.py:19–24` | GemRB places every creation page on the overview's left edge. BG2:EE and BG1:EE author their pages as wide as `GUICG` window 0, so there the rule is the centre; IWD:EE's own pages are 865 and 539 wide, so the same rule left a 159-pixel hole beside every page and the pictures read as glued to the side (owner, 2026-12-31). | accepted — owner directive, documented and pinned (`iwdee.js`, `iwdee-create-*` pictures)          |
| QUITBOX-1  | P5  | menu · `packages/engine/src/GUIScripts/Start2.js` (`exitPress`)           | `bg2/Start2.py:164–179`      | The main menu's quit question is `START` window 3's text area (580×126, `NORMAL`): upstream draws one 12-pixel line in the box's top-left corner and leaves the rest of the plate empty. The owner asked for a bigger, centred line with margins (2026-12-31).                                                                     | accepted — owner directive, documented and pinned (`ee.js` `QUITBOX-1`, `iwdee-menu-quit` picture) |
| LOADNOTE-1 | P5  | log · `packages/engine/src/GUIScripts/MessageWindow.js` (`noteGameStart`) | `Interface.cpp:859–882`      | A game — started or loaded — opens on an empty message log, and the pane reads as a window that failed to fill (owner, 2026-12-31: "at least draw there that game was loaded"). No strref exists for it; `dialog.tlk` has "Loading Game" for the screen that has just closed.                                                      | accepted — owner directive, documented and pinned (`packages/engine/test/loadnote.test.js`)        |

## 2026-12-30T16:20Z · [IWD:EE zones, the generic core and the UI](archive/audits/audit-iwdee-zones-generic-ui-2026-12-30.md)

| id             | sev | port location                                                                                          | oracle cite                                       | finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | status                                                                  |
| -------------- | --- | ------------------------------------------------------------------------------------------------------ | ------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| COREGAME-2     | P5  | `core/Resources/game-sources.js:91` `DEFAULT_AVATAR_TABLES = UNHARDCODED_BG2EE`, used `Avatars.js:372` | n/a (table selection)                             | Checked, not a live defect: the boot passes `UNHARDCODED_BY_TYPE[gameType] ?? UNHARDCODED_SHARED` (`boot.js:2112–2114`), so a running game already gets its own `avatars.2da` and stance/blood/sound/shadow tables. The BG2:EE constant is the default for a standalone caller with no mounted game (tests, tools) — the same shape as the clock fallback. Left in place for that reason; the row is here so the next audit does not re-raise it as a defect.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | accepted — the boot always passes the game's own set                    |
| COREGAME-4     | P5  | `core/GUI/GameControl.js:965–1000` `drawLocators`                                                      | no upstream counterpart                           | Checked, not a live defect: `drawLocators` reads `getDictionary().get("Locator Feedback Level", 0)`, a key the game's own data supplies, so on a game without that key the level stays 0 and nothing draws or logs. The `LOCATER.BAM` arrows remain a port addition (rule 25, LOCATOR-1) whose key name and string 18025 are BG2's — worth a profile field the day a game ships the art under another name, not before.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | accepted — gated by the game's own dictionary                           |
| COREGAME-5     | P5  | `core/Game.js:99–100` `PST_REST_PERM`/`PST_REST_NOT_HERE`                                              | `includes/ie_types.h:53–54`, `Game.cpp:1834,1838` | Two PST string numbers sit as literals in the shared rest check. Checked: upstream keeps them in the **engine's own** `ie_types.h` as `ieStrRef` constants, not in a game profile, and `Game.cpp:1834,1838` names them from `CanPartyRest` — so the core's constants are the faithful home and the row's premise (that they belong in `games/index.js`) is wrong. Nothing to move; the row stays as the record.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | accepted — upstream's own core constants                                |
| HOSTGAME-1     | P4  | `host/src/config.js:48,55,66`                                                                          | `Interface.h:372–373` · `bg2/Start.py:16,23,30`   | The host maps `WORLDM25 → BALDUR25` and defaults `WORLDMAP → BALDUR`. Checked: the two defaults are upstream's own (`Interface.h:372–373`), and the pair is BG2's in `Start.py`/`Game.py`, which the port keeps in `GUIScripts/Start.js:37` and `GUIScripts/Game.js:171`. The host's copy is the **only live path** when the page boots straight into a save, because `Start` is what calls `SetMasterScript` and the page skips the menus: BG2:EE ships `campaign.2da` with its header and no rows, so `readCampaign`/`enterCampaign` (CAMPAIGN-1, `boot.js:8881`) has nothing to read, and `isTOB` (`GameCheck.js:166`) needs `oldgame`, which is the very variable the host's `markSavedCampaign` sets. Retiring it means the engine's save-boot performs Start.py's step itself, which needs the loaded GAM's `oldgame` read first — a boot change, not a rename.                                                                                                                                                                                                                                                                                                                                      | accepted — a stand-in for the menu step, with the retirement path named |
| HOSTGAME-2     | P5  | `host/src/config.js:68`                                                                                | n/a — a documented port addition                  | `OverheadFont: "NORMAL"` was filed as a defect and is not one: it is the **owner-requested deviation of 2026-12-23** (text over heads in the message window's lettering instead of Tahoma), recorded in [fonts.md](../../packages/engine-docs/mechanics/interface/fonts.md) with its fallback — unset, or a font the game lacks, and it is `GetTextFont` as upstream. `ee-real-data.test.js` pins both arms against the real BG2:EE fonts.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | accepted — owner directive, documented and pinned                       |
| UITEXTCUT-1    | P3  | `core/GUI/Label.js` — every narration label                                                            | n/a (measurement)                                 | A `Label` holds a whole sentence of narration and cannot wrap, so the sentence is cut: IWD:EE `GUIBASE 10` control `0x10000002` (needs 1270 px, has 312), `GUIBASE 10` `0x10000004` (972/212), `GUIBASE 12` `0x1000000F` (1062/190), `GUIMP 2` `0x1000000B` (1411/342); BG2:EE `GUIBASE 9` `0x10000008` and `GUIBASE 12` `0x1000000F`. Measured with `npm run chu:measure -- --root <install> --size 1366x768`; the class has been live in both games with no ledger row until now. Checked against the tree and the games' data: **not a live defect.** Every control named sits in a window no script opens — `GUIBASE` appears nowhere in the port's or upstream's `GUIScripts/` (the live options pages are `GUIOPT`'s, which the picture set shows), the games' own `guiscripts.2da` has no `GUIBASE` row (GemRB's vendored table, `data/unhardcoded/shared.js`, has none either), and no approved picture's setup lists one. `GUIMP` occurs only as the owner of two control rows (`shared.js:760,784`), never as a window a script opens. The measurement stands (a label that long would be cut) but the pages never reach a screen; re-open it only if a window that opens one of them is ported. | disproven — the windows are never opened (evidence in the row)          |
| IWD-BAMTABLE-1 | P5  | `plugins/BAMImporter` (IWD:EE art)                                                                     | `BAMImporter.cpp:228–250` (i.e. `formats`)        | IWD:EE's `MGO2SDE.bam` carries a frame lookup table of 65,535 entries at offset 2076, which runs past the end of a 69,143-byte file. Checked against the oracle: an empty cycle at FirstFrame `0xFFFF` sizes `std::vector<index_t> FLT(65535)` and the read past the end fails without a partial copy, so **GemRB keeps the zero table too** — every cycle then shows `frames[0]`. The port does exactly that and logs it (rule 12) where upstream is silent, so clamping the table would be a deviation, not a fix. One animation, one picture.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | accepted — faithful to GemRB's failed read                              |

- **The chapter narration sits at the right of the window.** With the caption fixed, `iwdee-chapter-one` shows IWD:EE's painted page, the plaque reading "Chapter One", and the narration in a small box at the right edge with small lettering, while the shipped CHU puts control 2 at (28,158) 345×398 — the left column. The window's EE anchor is the suspect (a right anchor on a 1024-wide window placed at x=171 maps 28 to 878); settling it needs one observation of the original at 1366×768. Recorded, not chased.
  Verified clean this round, so a later sweep does not re-audit them blind:

- **The message window draws text.** `GUIW10 12` holds a `TextArea` (control 1) whose content is the journal line the scene's save produces; it is covered only when another window is on top of it.
- **A place scene's message window is empty because nothing has been said yet** (verified 2026-12-31): `iwdee-dragonseye` and the other `place()` scenes stand in the area and wait, so the engine never calls `DisplayString`, and `GUIW10 12` keeps whatever the save left in it. Its stored log carries only the load screen's lines (`GTRBPCAP`, the cap-less bar) and a save's own warnings, none of them a display. The window itself draws: the same control shows the chapter narration in `iwdee-kuldahar` and the journal line in `iwdee-journal`, so this is the scene's moment, not a broken message box.
- **IWE-7 is closed by IWDPORT-1** (IWD:EE ships no `S` portraits): the party bar draws them again, scale-fitted from the large art (`GUIScripts/PortraitWindow.js` `partyPortrait`, the `IWDPORT-1` row of `game-profiles/src/iwdee.js`, marked as the port deviation it is). Visible in every IWD:EE picture of a party — `iwdee-kuldahar`, `iwdee-easthaven`, `iwdee-dragonseye` — where all five bar portraits are painted, and pinned by `packages/engine/test/portrait-frames.test.js` ("IWDPORT-1: only a missing small party picture needs a larger one"). Nothing waits on the owner here: the fallback is the deviation `IWDPORT-1` already records and proves.
- **The remaining `covers another` lines are the games' own CHU rects** (verified 2026-12-31 against each pack, numbers as measured): BG2:EE `GUIOPT` window 8 packs four 262×50 sliders on a 40-pixel pitch (y 144/182/222/262), its window 9 feedback slider (414,199) reaches 6 px into the 180×59 button at 289,243, `GUIWMAP` window 0 puts four 49×50 buttons around the 79×78 compass at 878,60 (13–17 px each), and BG1:EE `GUIOPT` window 10 pairs a 44×44 check box with a 312×53 label button (14×43) five times while its window 8 fourth slider reaches 8 px into the 32×32 button at 744,303. The drawn art does not meet in any of them. Each has its numbers and reason in [`tests/pictures/src/known.js`](../../tests/pictures/src/known.js) (`KNOWN_STOCK`), so the release report's notes stop repeating what is already judged.
- **The record window's title is taller than its label box in the game's own data.** `GUIREC` window 2's title is a 748×24 label (`textStrRef` 7171, "Record") with the `REALMS` BAM font, whose line is 30 px; `Font::Print` (`Font.cpp:503–539`) never clips vertically, so the original overflows the rect the same way. Recorded as `GUIREC 2 268435495` in `known.js`.
- **The boot load screen's bar has no end cap, and the warning now says which control.** The port's own `GUILS` uses IWD:EE's `GTRBPBAR` and BG2:EE's bar; neither game ships a cap (`GTRBPCAP` is BG1:EE's), so the linear bar draws its fill and stops, and one line per control reports it (`guils window 0 control 0`, see [known-issues](verification/known-issues.md)).
- **`leaves the window` keeps a 3-pixel tolerance, like an overlap** (2026-12-31): stock windows author a button one to three pixels past their edge (`GUIW`'s 71×91 side buttons in an 80-wide window, `GUISTORE`'s 68×100 one in a 598-high window). With the tolerance the CHU gallery reports 43 of 476 BG2:EE windows and 35 of 476 IWD:EE windows instead of 56 and 46, and what is left is the documented EE-anchor geometry above.
- **Every `text cut` line of the CHU gallery is a book-like label in the game's own CHU.** Measured 2026-12-31: BG2:EE `GUIBASE` windows 9 and 12 (a 321×44 and a 190×44 label of `STONESML` carrying a multi-paragraph `textStrRef`, type 6 in the CHU) and IWD:EE `GUIBASE` 10/12 and `GUIMP` 2. `Font::Print` draws the lines that fit the region and returns how many letters it placed (`Font.cpp:503–539`); upstream clips the same way, and the rect is the game's own.
- **The `leaves the window` lines of the CHU measure are anchors, not overshoot.** 35 of the 46 (IWD:EE) overhang their own window by more than 3 px, all in `GUIW19`/`GUIW16`, whose controls sit at x up to 1846 inside a 1024-wide frame while the same pack's other windows are 1920 wide. BG2:EE has byte-identical `GUIW19` geometry, and the count does not change between 1366×768 and 2048×1537, so the layout is authored that way and the EE anchor moves it when the window is placed.
- **The BG2:EE list-box palette in `core/GUI/TextArea.js` is not a finding.** The palette comes from `DisplayMessage`'s own colours, and the vendored `#d7d7d7`/`#ffb400`/`#376400` remain only as the pre-boot default a harness without a `DisplayMessage` sees — which is what TXT-03 (r2106) decided, and the code says so at `:288–292`.
- **`ACF_MISSING_OBJECT` / `TF_MISSING_OBJECT` in a script is `[ANYONE]`, not a lost object.** The
  parser sets the flag when the object line was empty (`ParseBCS.cpp:138`, `:267`) and the constant
  is documented as exactly that (`GameScript.h:71`, `:83`). IWD:EE's hundred trap scripts that carry
  it (every `GNT*`) run. A sweep must not report it as a finding; `packages/zone-check/src/scripts.js`
  says so where it reads them.
- **A script name that no file answers is game data in BG1:EE and BG2:EE, not a defect.** Both write
  the area's own resref into the ARE header's script field (`AR0002` names `AR0002`) and ship no
  `.BCS` by that name for most areas — 330 of BG1:EE's 520 zones, 106 of BG2:EE's 423 mentions.
  BG2:EE also carries stray literal values in a few entity slots (`OH6500`'s eighth container names
  `"0"`). GemRB resolves each the same way the port does: one logged `Script file not found` and a
  no-op. IWD:EE names only files it ships: 173 zones, 963 scripts, 0 missing
  (`packages/engine/test/iwdee-scripts.test.js`).

- **The death window draws exactly what upstream draws** (verified clean 2026-12-30): neither BG2:EE nor IWD:EE ships the
  `GUIDEATH` MOS its CHU names, so the backdrop is empty in both engines, and `GUIWSMB`'s missing third frame leaves the
  disabled state unpainted by `AnimationFactory.cpp:44–55` + `Button.cpp:141–142` — the port logs both (rule 12) and
  changes neither.
- **The portrait HP labels are a pair on purpose.** `GUIW10 1` lists controls `100…102` and `-1` with the same text because `PortraitWindow.js:454–455` sets a label and its `shadow` twin (the EE outline); the probe's "listed twice" check confirms they are two separate controls, not one listed twice.

## 2026-12-27T18:40Z · BG1:EE, played through the Nashkel mines — two small things left

[Audit](archive/audits/audit-bgee-campaign-2026-12-27.md)

| id          | sev | port location                                                  | oracle cite                      | finding                                                                                                                                                                                                                                                                         | status                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ----------- | --- | -------------------------------------------------------------- | -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| OFFHAND2H-1 | P4  | inventory · `packages/engine/src/core/Inventory.js`            | `Inventory.cpp:2002–2045`        | Something can be put into the off hand while a two-handed weapon is held. Upstream's `CanUseShieldSlot` looks at the slot of the shield itself, so it does not see the weapon. The game has a message for the refusal (9381), but no original was at hand to see when it comes. | open — needs an observation of the original                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| DEATHHUD-1  | P4  | end of the game · `packages/engine/src/GUIScripts/GUIWORLD.js` | `GUIScripts/GUIWORLD.py:107–117` | The borders of the screen are hidden for the window that says the hero is dead, and come back when the area still runs its queue: `SetCursorState(0)`, given just before, also shows them. Upstream has the same order. Only the look differs.                                  | disproven (2026-12-31): the oracle keeps them. `Game.cpp:1663–1669` follows `DeathWindow` with `ToggleViewsEnabled(false, "NOT_DLG")` — "That's for BG as the action bars to the left and right remain visible" — which disables the bars instead of hiding them, and the bit `SetCursorState(0)` clears (`Actions.cpp:827–837`) is the same `CS_HIDEGUI` 16 that `CommonWindow.SetGameGUIHidden` sets, so the order and the toggle are upstream's own. The port follows both (`Game.js:768–772`, `Interface.js:4695–4705`), and the `iwdee-game-over` picture shows the window, its text, both buttons and the death messages with the bars standing as upstream stands them. |

## 2026-12-27T22:00Z · Siege of Dragonspear — ripples on the water

[Films](../../packages/engine-docs/mechanics/presentation/map-rendering.md#films-areafilm-1) · [audit](archive/audits/audit-sod-2026-12-27.md)

| id          | sev | port location                                       | oracle cite             | finding                                                                                                                                                                                           | status |
| ----------- | --- | --------------------------------------------------- | ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| WATERFILM-1 | P4  | areas · `packages/engine/src/core/AreaAnimation.js` | n/a (no films upstream) | BD1000, BD2000, BD5100 and BD6000 have the film `WTDBL`, opaque and as large as the map, for the water alone. The port has no mask of the water for it and leaves it out, with a line in the log. | open   |

## 2026-12-26T15:30Z · Package split — two approved release pictures nobody can draw again

[Release check](../../tests/pictures/README.md) · [decisions](decisions.md) 2026-12-26

| id         | sev | port location                                                             | oracle cite        | finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | status                                                        |
| ---------- | --- | ------------------------------------------------------------------------- | ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| STALEPIC-1 | P3  | `tests/pictures/approved/spell-fireball.webp`, `spell-burning-hands.webp` | n/a (own pictures) | Both differ from what the check draws. Fireball: `166d6d544`, the state before its new picture came in, still matches the old one; `b8c80068c`, the commit that brought the new picture, does not draw that picture. Today both scenes are drawn byte for byte as on `851272907`, before the split. The other 154 are the same. **Measured 2026-12-31:** the strip itself is reproducible — two consecutive runs of `spell-fireball` are byte-identical (`633d5908…`), so the difference from the committed picture is a real drawing, not timing noise: the explosion is one 16.7-ms step later in the new one (its ring is still opening where the committed picture already has it open), i.e. the projectile lands one step later than when the picture was approved. Retaking would replace both pictures with that drawing; it is the owner's call whether the new phase is the one to keep. | open — the owner looks at both drawings and approves new ones |

## 2026-12-23T17:20Z · Round 134 — kept effects in the Icewind Dale opcodes

[Effects](../../packages/engine-docs/mechanics/magic/effects.md#an-effect-that-stays-may-not-write-the-base-drain-saves-1) · [decisions](decisions.md) 2026-12-23

| id         | sev | port location                                          | oracle cite                            | finding                                                                                                                                               | status                            |
| ---------- | --- | ------------------------------------------------------ | -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------- |
| HELD-IWD-1 | P4  | `packages/engine/src/plugins/IWDOpcodes/IWDOpcodes.js` | `IWDOpcodes.cpp:345–369`, `:2989–2993` | Some of these handlers also pass a permanent timing to the bonus helpers and stay in the queue, as DRAIN-SAVES-1 describes. BG2:EE uses none of them. | open — deferred with Icewind Dale |

## 2026-12-23T15:39Z · Round 132 — a kit bonus without a source

[Kits](../../packages/engine-docs/mechanics/characters/progression.md#kits) · [decisions](decisions.md) 2026-12-23

| id           | sev | port location                                  | oracle cite             | finding                                                                                                                                                                                                                                                                                                | status                                      |
| ------------ | --- | ---------------------------------------------- | ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------- |
| FOGWEATHER-1 | P4  | weather · `core/Map.js` `getWeather`           | `Map.cpp:3311`          | AR1300, AR1304, AR1500, AR1600, AR2500, AR2700, AR4000 and AR5202 have a chance of 10 or 20 % of fog, and `FOGAREA.2DA` and `FOGPT.2DA` give its colors, sources and drift. Upstream does not draw it and neither does the port: the game has no art for it, and no picture of the original was found. | open — needs an observation of the original |
| ANILOOP-1    | P4  | areas · `core/AreaAnimation.js`                | `AreaAnimation.h:65–67` | The 24 dust devils of AR0414 have a chance of looping of 89 to 97 % and a skip of 4 to 9. IESDP calls the second "skip cycles", NearInfinity "start delay (frames)", and upstream reads and ignores both. They loop without end.                                                                       | open — needs an observation of the original |
| BOUNTY-1     | P4  | `packages/engine/src/core/Scriptable/Actor.js` | n/a (no source found)   | The Bounty Hunter's description promises +15% Set Traps. No shipped table was found that holds it, so the port does not add it.                                                                                                                                                                        | open — needs an observation of the original |

## 2026-12-23T16:00Z · Round 110 — the fights after the Black Pits campaign cannot be reached

[The Black Pits](../../packages/engine-docs/mechanics/world/black-pits.md#not-done) · [decisions](decisions.md) 2026-12-23

| id        | sev | port location                                        | oracle cite                                | finding                                                                                                                                         | status                                      |
| --------- | --- | ---------------------------------------------------- | ------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- |
| BP-POST-1 | P4  | campaign · `packages/engine/src/GUIScripts/Start.js` | n/a (upstream does not start the campaign) | Five fights open when `OHB_POSTGAME` is 1. No shipped script or dialogue sets it, and what the original does after the finale was not observed. | open — needs an observation of the original |

## 2026-12-17T12:00Z · Round 59 — review of the 50 commits before round 36: one open row

[Audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-previous-50-commits-2026-12-17.md) · [decisions](decisions.md) 2026-12-17 · the full `bc86e398`…`44644b8a` source diff read end to end (6 741 lines), with oracle checks on `GetPlayerStat`, `HasSpecialItem`, `CanUseActionButton`, `TryAutoIdentification`, the stride and the journal seed. RV59-1…3 are fixed (r2153) and moved to the [verification history](found-issues-archive.md).

## 2026-12-17T09:30Z · Round 58 — review of the last 30 commits (no open rows)

[Audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-recent-30-commits-2026-12-17.md) · [decisions](decisions.md) 2026-12-17 · the full rounds 36–57 source diff read end to end, oracle spot-checks on SL39-F1, save-and-quit and the right-hand store. RV58-1 and RV58-2 are fixed (r2152) and moved to the [verification history](found-issues-archive.md).

## 2026-12-16T21:55Z · Round 57, party-roster lane — a failed load costs the player the party, and two loads in flight keep the first

[Audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-round57-party-roster-2026-12-16.md) · [save/load law](../../packages/engine-docs/mechanics/persistence/save-files.md) · [boot order](../../packages/engine-docs/mechanics/runtime/boot-order.md) · [decisions](decisions.md) 2026-12-16 · the real load path executed headlessly on BG2:EE (54 assertion points, 47 matched), with the oracle side a line-by-line transcription because no C++ binary is buildable here.

The roster itself is faithful — three loads of one slot identical (`1c58cb4ae9136e7e`, 6 PCs, 17 NPCs), and the adversarial matrix (party-order gap, order 7, zero order, a record in both arrays, a party of 7, a dead PC, a shared external CRE) matches the oracle model. What is not faithful is what a load does when it **fails** or when it is asked for **twice**: the port destroys the running game before it knows the load can complete, and `GemRB.LoadGame` is wired to the immediate loader instead of upstream's queue, so the second request dies silently and the first slot wins.

| PR57-5 | P5 | `plugins/GAMImporter/GAMImporter.js:131–132` | n/a (port addition) | The "fresh game" guard is the only thing preventing a double import — a good addition, recorded so no later round cleans it away. | open — recorded |
| PR57-6 | P5 | `core/Game.js` `addNPC` | `Game.cpp:446` | `AddNPC` never de-dupes by name, so a PC and an NPC can both be "Imoen"; identical to the oracle. | open — recorded |

## 2026-12-16T21:20Z · Round 57 — load idempotence: no sibling of the ARE effect-queue growth, but a dead decode and a hotkey that appends

[Audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-round57-load-idempotence-2026-12-16.md) · [save/load law](../../packages/engine-docs/mechanics/persistence/save-files.md) · [decisions](decisions.md) 2026-12-16 · three loads of one slot in one engine (278-leaf signature), three save→load cycles against a fresh engine, all 36 area actors × 512 stat words, and every byte of the slot's three files.

The family round 39 opened (SL39-F1: the effect queue re-grown by the item-effect count on every load) has **no sibling in a three-cycle window**: the GAM is byte-stable from cycle 1, the ARE is flat at 93 830 B, `fxqueue` stays at 820 effects across the area, and every container, door and animation comes back exactly once. What the lane did find is a full ARE decode per load whose result is discarded, a public hotkey seam that appends a second Ctrl+Space callback per attach, a one-time carried-gold re-allocation that fires only without instrumentation, and two recorded non-defects (the ARE's period-2 animation order and CREImporter's own `RAND` body colours).

| LI57-3 | P5 | `core/Map.js` `addAnimation`; `AREFormat.js:1317` | `Map.cpp:1588–1598`; `AREImporter.cpp:2282–2314` | The saved ARE's 30 animation records re-order every load (108 of 126/113/109 differing byte ranges at `animationOffset` 90 970), period 2. Matches the oracle and is already recorded in `decisions.md`; rowed so the churn is never read as growth. | open — recorded |
| LI57-4 | P4 | `plugins/CREImporter/CREImporter.js:125–136,506–511` | `CREImporter.cpp:849–858` | `setupColor` re-rolls a creature's body colours on every import, so stat 210 can differ between two loads of one save (1 of 36 actors, 1 of 2 runs). Upstream re-rolls identically and the field is fixed-width; the only player-visible per-load difference measured (paperdoll colour). | open — recorded |

## 2026-12-16T22:10Z · Round 54 — the options window: one value, one store

[Audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-round53-options-2026-12-16.md) · pins [`r2147-round54-options.test.js`](../../packages/engine/test/r2147-round54-options.test.js) · [`gui-options.test.js`](../../packages/engine/test/gui-options.test.js) · [decisions](decisions.md) 2026-12-16 · nine findings, six fixed in the same round, one kept as a recorded deviation, two kept open as P5 latent differences.

The whole surface was one mistake in seven places: a value the oracle keeps in **one** store that the
port kept in two. `UpdateActorConfig` writes `Difficulty Level` into the GUI dictionary
(`Actor.cpp:1595`, `:1605`), and the port's callback moved only `Game.difficulty` — so with Nightmare
Mode on the slider bound 0 of 6 and the ini persisted 0, and with Story Mode on the dictionary stayed
at 3 while `LUCommon`'s HP-roll gate read it, so a Story-Mode level-up **rolled** (9 HP over three
Mage levels) where upstream guarantees the maximum (12). `SaveConfig` had lost its own
`UpdateActorConfig()` (`GUIScript.cpp:4294–4298`); the six sub-pages had lost their `SUB_WIN` alias
and their `WF_BORDERLESS` flag (`GUIOPT.py:135–136` and five siblings); four `setTooltip` calls
invented 74 hover hints that `GUIOPT*.py` never sets; and the "Mouse Scroll Speed" slider had no
action at all, its effect arriving through an invented branch that wrote a boot-private shadow
instead of `Interface::mousescrollspd`.

## 2026-12-16T20:20Z · Round 53 — the seven round-52 audit rows are closed

[Audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-round52-itemuse-travel-2026-12-16.md) · pins [`r2146-round53-itemuse-and-worldmap.test.js`](../../packages/engine/test/r2146-round53-itemuse-and-worldmap.test.js) · [`gui-worldmap-control.test.js`](../../packages/engine/test/gui-worldmap-control.test.js) · [using an item](../../packages/engine-docs/mechanics/items/inventory.md) · [the world map](../../packages/engine-docs/mechanics/world/worldmap.md) · [decisions](decisions.md) 2026-12-16 · all seven rows moved to the [verification history](found-issues-archive.md) (rule 18).

Every finding was a **width** or a **moment**, and each fix is one expression. `itemuse.2da`'s
WHICH/MCOL/VCOL are `ieByte` reads that clamp (`GameData.cpp:982–984` → `globals.h:195–207`), so PST's
`-1` cells become the 255 sentinel `ResolveTableValue` tests for, and the STAT column goes through the
same byte cast (`:981`). The item-services bag now carries `opcodeFlags`, the third of the three
paths that call `EffectQueue::OverrideTarget`. `AuraCooldown` reads
`core->Time.attack_round_size` through one accessor shared by all seven sites, with the port's
invented `6` kept but reported.

On the map side the travel-time tooltip resolves `HCStrings::TravelTime` through the `strings.2da`
seam (`getHCString`) instead of the raw TLK getter — the same seam `GameControl` already used — and an
unsized `Distances` answers `-1`. The "no eligible actors" refusal that had been placed in front of
`MoveToNewArea` is gone: upstream performs the world-map write and the autosave before it looks at the
roster, and the port's own report now happens at the end of the walk.

## 2026-12-16T19:40Z · Round 52 audit — using an item, and travelling the world map

[Audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-round52-itemuse-travel-2026-12-16.md) · [using an item](../../packages/engine-docs/mechanics/items/inventory.md) · [the world map](../../packages/engine-docs/mechanics/world/worldmap.md) · 429 167 probe points over two read-only lanes, 33 mismatched, seven findings, none fixed yet (rule 20 — the report lands first).

Both lanes came back close to clean: `Item::UseCharge` matched 369 348 of 369 348 points across every
shipped `ITM` on both installs, the whole `UseItem`/`UseItemPoint`/`ChargeItem` path 8 064 of 8 064,
the WMP record and its writer 15 991 of 15 991, and the graph law 14 719 of 14 719 over 225 real
`CalculateDistances` runs. What is left is narrow and mostly latent: three width/sentinel readings in
the `itemuse.2da` loader and its item-use consumers, one missing seam in the item-services bag, and
three world-map edges — a tooltip that resolves an `HCStrings` ordinal as a TLK strref, an unsized
`Distances` table that reaches `AdvanceTime(NaN)`, and a refusal that returns before the
`CT_GO_CLOSER` side effects.

## 2026-12-16T18:36Z · Round 52 — the static bar row, the unknown-colour fallback, the silent modal read

[Audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-round50-actionbar-messages-dialog-2026-12-16.md) · pins [`r2145-round52-static-row-and-colors.test.js`](../../packages/engine/test/r2145-round52-static-row-and-colors.test.js) · [the bar and the log](../../packages/engine-docs/mechanics/interface/message-window-and-action-bar.md) · [decisions](decisions.md) 2026-12-16 · the three rows moved to the [verification history](found-issues-archive.md) (rule 18); `MW50-4` stays live as the **kept deviation** it is.

The three round-50 rows that were _not_ a wrong value but a wrong **shape** land here. `InitButtons`
declared `ActionButtonRow& myrow = DefaultButtons` (`Actor.cpp:9985`) — a reference — so
`myrow = OtherGUIButtons[i].buttons` assigned _through_ it: the file static took the class row, and a
later `InitButtons(cls >= classcount)` with no matching row inherited it. The port rebound a local
`source` instead, so the static never took any row, and `SetActionButtonRow(DefaultButtons)` handed
out whatever the file happened to hold. One assignment now lands in the static, and the pin proves
both halves: the static takes the row, and a class with no matching row falls through to **whatever
the static holds** — upstream's own behaviour, not a bug to "fix".

`GetColor`'s fallback is `ColorRed` (`GameData.cpp:564–571`) — upstream's report-the-failure colour —
and the port answered `ColorBlack` with nothing logged (rule 12). Red now, once per instance rather
than once per lookup, so a boot without a colour seam says it once.

`readModalStates` asked for `modal.2da` with `silent = true`, so an install without the table got six
empty modal states and no line anywhere; `gamedata->LoadTable("modal")` (`Actor.cpp:1636`) takes
`GameData.h:142`'s default, which is **not** silent. The pin reads through a real `GameData` and
asserts the read arrives non-silent.

## 2026-12-17T02:10Z · Round 51 — the bar's press gate and the log's sentinels are fixed

[Audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-round50-actionbar-messages-dialog-2026-12-16.md) · pins [`r2144-round51-bar-log-sentinels.test.js`](../../packages/engine/test/r2144-round51-bar-log-sentinels.test.js) · [the bar and the log](../../packages/engine-docs/mechanics/interface/message-window-and-action-bar.md) · [decisions](decisions.md) 2026-12-16 · five rows moved to the [verification history](found-issues-archive.md) (rule 18); `MW50-4` stays live as a **kept deviation** whose comment was wrong, not its behaviour.

`ActionsWindow.py:1308–1314` writes a button's state **and then** its press gate, because
`Button::SetState` derives the flag from the state (`Button.cpp:321–322`) and BG1's disabled frames are
the saturated pressed ones — one helper now owns both halves (`applyActionButtonState`), so a slot
drawn disabled still takes its press. `unshiftBookType` reads the **lowest** set bit, the way Python's
`bin(v)[::-1].index("1")` does, so a loaded party's first quick-spell slot is the priest book again.
The message history trim is armed with `Interface.h:739`'s repeating `-1`, which is why it survives a
dialogue: `TrimHistory` returns before `ClearHistoryTimer` while `dialogBeginNode` is set, so a
one-shot fired mid-conversation was spent forever. And `HCStrings` is an `index_t` = `uint32_t`
(`TableMgr.h:35`), which makes `-1` an out-of-range read answering `ieStrRef::INVALID` — the fourth
and fifth spellings of that sentinel (`getStringReference`/`hasStringReference` and `GetString`'s
`ALTREF` branch, where `-1 & ALTREF` was truthy).

## 2026-12-17T00:20Z · Round 50 — the action bar, the message window and the dialog machine, measured

[Audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-round50-actionbar-messages-dialog-2026-12-16.md) · [the bar and the log](../../packages/engine-docs/mechanics/interface/message-window-and-action-bar.md) · [dialog](../../packages/engine-docs/mechanics/scripting/dialog.md) · 1 596 155 probe points over three read-only lanes, 1 327 mismatched, thirteen findings.

The dialog machine is clean: 1 449 959 of 1 449 962 points, including every shipped conversation's
opening state (46 886), the importer over 5 208 DLGs, party switching and the journal effect of a
transition. Its three rows are one latent state and two silent paths. The action bar and the message
window carry the reachable ones: a state write that forgets `SetDisabled(False)` makes a slot drawn
disabled unpressable (`QSLOT50-1`), and `unshiftBookType` reads the highest set bit where Python reads
the lowest, so a loaded party's first quick-spell button opens the wizard book instead of the priest
one (`QSLOT50-2`); the history trim is armed as a one-shot where the oracle arms a repeat, leaving
120 lines standing after a dialogue (`MW50-1`), and the host sink fires with no target at all
(`MW50-4`).

Three premises are disproven rather than fixed and are recorded so the next brief does not re-dig
them: the action bar's `HandleButtonClick`/`GetModalSpell`/`UpdateActionsWindow` do not exist in the
oracle (the entry points are `GameControl::PerformActionOn`, `GemRB.GetModalState`,
`ActionsWindow.py:384`), the message window does **not** cap at 100 lines while it fills (both engines
re-arm the timer per append; it settles to 1 300 px afterwards), and the dialog API named by the brief
(`DialogMgr`, `DialogAppend`, `NUMCHOICES`, `EndDialogue`, `GUIDLG.py`) has zero hits — `EndDialog`
carries neither journal nor XP.

Rows: `QSLOT50-1`…`5`, `MW50-1`…`5`, `DLG50-1`…`3`, all open until the fix round.

## 2026-12-16T22:55Z · Round 49 — the four rows round 48 left open are closed

[Audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-round48-timers-money-groundpiles-2026-12-16.md) · pins [`r2143-round49-ground-piles-and-timers.test.js`](../../packages/engine/test/r2143-round49-ground-piles-and-timers.test.js) · [containers](../../packages/engine-docs/mechanics/world/containers.md) · [script timers](../../packages/engine-docs/mechanics/scripting/script-timers.md) · [decisions](decisions.md) 2026-12-16 · the rows moved to the [verification history](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/found-issues-archive.md#2026-12-16t2255z--round-49--gp48-1-gp48-2-and-gt48-2-fixed-gp48-3-disproven-the-name-field-the-merge-guard-and-the-clock-seam-moved-from-the-live-ledger-rule-18) (rule 18).

Round 48's ground-pile lane and timer lane left four rows behind; three were port-fidelity gaps with
a one-line law and land together, and the fourth is **disproven**. `PutContainers` writes
`GetOriginalName()` into the 32-byte name field and the port appended a `getScriptName()` fallback,
which saved a heap-composed `heap_77.79` for the pile `Map::GetPile` creates at runtime (`GP48-1`).
`GP48-3` — the entity-level serializer re-emitting a decoded `firstIndex` and a lower-case resref —
did not survive its own pin: upstream computes `VertIndex` inside the writer, the port computes it in
`exportArea` and passes it in (exactly as `PutVertices` runs before `PutContainers`), and the only
production caller supplies the recomputed values (49/49 save sections byte-identical); the drift
needs a decode→encode of the decoded records, a shape no production path builds. `Map::MergePiles`'
`assert(slot != -1)` was dropped, and because `Container::CountItems`
counts by resref while `FindItem(resref, 0, skip)` also skips `IE_INV_ITEM_UNDROPPABLE`, an
undroppable duplicate made `getSlotItem(-1)` `undefined` and threw a `TypeError` out of
`ConsolidateLoot` (`GP48-2`, latent: no shipped pile reaches it). And `getGameTime`'s `?? 0`
fallback was silent, which rule 12 forbids because a 0 makes `TimerActive` true forever (`GT48-2`).

## 2026-12-16T21:40Z · Round 48 — the purse has one representation, and three lanes' disproven premises

[Audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-round48-timers-money-groundpiles-2026-12-16.md) · pins [`r2142-round48-party-gold.test.js`](../../packages/engine/test/r2142-round48-party-gold.test.js) · [commerce](../../packages/engine-docs/mechanics/items/commerce.md) · [decisions](decisions.md) 2026-12-16 · 2 309 542 probe points over three read-only lanes (script timers, party money, ground piles), 1 761 mismatched, all accounted for by ten findings; six are fixed or deviated here, four stay open below.

The owner's standing question — "one comprehensive law for signed/unsigned and overflow" — got its
answer applied to the one field that had two live spellings. `PartyGold` is an `ieDword`
(`Game.h:257`), so the field holds the bit pattern; `GameGetPartyGold` narrows on the way out
(`int Gold = game->PartyGold`, `GUIScript.cpp:4881`) and `GameSetPartyGold` narrows on the way in
(`PARSE_ARGS("i")`, `:4903`). The port had a `gold | 0` writer, three raw `+=` writers and a raw
reader at once, so a purse above 2^31 answered `PartyGold`, `PartyGoldGT/LT` and
`SystemVariable(SYSV_PARTYGOLD)` against the wrong pattern. Now `Game#addGold` narrows its `int`
parameter and sums in int32 (`Game.cpp:1414–1426`), the two container arms and the action arm state
`>>> 0`, `DestroyPartyGold` reads the signed value (`Actions.cpp:2901`), and every `GUIScripts/`
page reaches the purse through the binding — the pin fails the day a page touches the field again.
Latent, not reachable: the largest shipped sale credits 24 750 gp and the only 10^9-price item is
carried by 0 of 4 953 shipped resources, so crossing 2^31 needs ≈ 87 000 max-value sales.

Two lane premises were disproven rather than fixed, and both are recorded because the next brief
would otherwise re-dig them: **there is no `Game::StartTimer`/`ExpireTimers` family** (the store is
`Scriptable.h:248`'s `scriptTimers`, and `Timer.h` is a wall-clock class), and **there is no
ground-pile API** — a pile is a `Container` with `containerType == IE_CONTAINER_PILE (4)`, with no
merge-on-add, no expanded-item flag and no tooltip. The clock's sub-tick remainder (`GT48-1`) is the
deviation already recorded on 2026-11-17; it keeps its reason (no drift on modern frame times).

## 2026-12-16T17:25Z · Round 40 — SL39-F1 closed by the owner's "bounded saves" deviation

[Audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-round39-saveload-field-completeness-2026-12-16.md) (round-40 addendum) · pins [`r2134-round40-slot-effects-bounded-saves.test.js`](../../packages/engine/test/r2134-round40-slot-effects-bounded-saves.test.js) · [equipping effects](../../packages/engine-docs/mechanics/items/equipment-effects.md) · [decisions](decisions.md) 2026-12-16 · the row and its diagnosis are in the [verification history](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/found-issues-archive.md#2026-12-16t1725z--round-40--bounded-saves-an-equipping-block-the-save-already-carries-moved-from-the-live-ledger-rule-18) (rule 18).

The round-39 lane measured that every load grew an area creature's effect queue by its item-effect
count (AR0602's Smoke Mephit 15 → 22 → 29, `ar0602.are` +1 848 B per cycle). Round 40 traced it to
the load: `AreaMap.initActors` → `Actor.setMap` re-applies each worn item's equipping block
(`Inventory.cpp:1064` → `AddSlotEffects` → `Item::GetEffectBlock`, `Item.cpp:112–114` for the SELF
half) on top of the copies the restored CRE already carries — exactly what the oracle does.

The owner chose **bounded saves** over faithful growth (a save that grows on every load stops
round-tripping). The port now marks the effects a save restores (`EffectQueue.addSavedEffect`, from
the CRE importer) and `EffectQueue.claimSavedEffects` drops from an incoming block the copies the
queue already holds, keyed by `Effect.savedSignature` and counted per signature. Both block-apply
sites use that one law. Measured after the fix: the same two cycles leave the mephit at 15 effects
and the saved ARE byte-identical; live equipping is untouched (the unit cases pin two identical
items, a re-equip after removal, and the counted claim).

`SL39-F2` (unapplied `zoomLevel`), `SL39-F3` (area-animation order) and `SL39-F4` (no portraits in a
slot) were still open then; all three are closed now (rounds 41, 43 and 42 — see the
[verification history](found-issues-archive.md)).

## 2026-12-16T20:05Z · Round 47 — CGR14-4 proven: BG1:EE relocates the biography strings, and the deviation stays

[Audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-round47-biography-strrefs-2026-12-16.md) · pins [`r2141-round47-biography-strrefs.test.js`](../../packages/engine/test/r2141-round47-biography-strrefs.test.js) · [character creation](../../packages/engine-docs/mechanics/characters/character-creation.md) · [decisions](decisions.md) 2026-12-16 · the row stays below as **deviation kept, proven r2141**: both retail `dialog.tlk` files were read, and the oracle's numbers are the wrong labels on BG1:EE.

`GUIRECCommon.py` hardcodes one install's numbering — `BioStrRef = 33347` (`:318`), Clear
`IsBG2OrEE ? 34881 : 18622` (`:345–349`), Revert `2240` (`:355`) — but a strref is _data_. In
**BG1:EE**'s `lang/en_US/dialog.tlk`, **33347 is the literal string `placeholder`**, 34881 is
empty, 2240 is a gate guard's speech; the real labels sit at **24415** (biography), **24412**
(`clear`) and **24193** (`revert`), which is exactly the port's `bgee` branch. **BG2:EE**'s TLK
has the oracle's mapping. So GemRB would print "placeholder" as a BG1:EE biography and the port
prints the biography — a rule-25 deviation, now with evidence instead of a comment.

The round first removed the branches on the BG2:EE check alone; the biography-window pins then
showed BG1:EE's Clear caption becoming a guard's line, which is what sent the probe to the second
install. Both installs are now pinned, data and labels.

## 2026-12-16T19:10Z · Round 46 — INV-8 fixed: the `Disabled` strref is unsigned (and unreachable in retail data)

[Audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-round46-inv8-strref-sentinel-2026-12-16.md) · pins [`r2140-round46-inv8-strref-sentinel.test.js`](../../packages/engine/test/r2140-round46-inv8-strref-sentinel.test.js) · [equipping effects](../../packages/engine-docs/mechanics/items/equipment-effects.md) · [decisions](decisions.md) 2026-12-16 · the row is in the [verification history](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/found-issues-archive.md#2026-12-16t1910z--round-46--inv-8-fixed-and-measured-latent-the-disabled-strref-is-unsigned-moved-from-the-live-ledger-rule-18) as **fixed r2140** (rule 18).

`Actor::Disabled` (`Actor.cpp:10245–10262`) answers `fx->Parameter1` / `fx->IsVariable` — the
unsigned words the effect was parsed from — and `Interface::CanUseItemType` compares that with
`ieStrRef::INVALID` = `0xFFFFFFFF` (`Interface.cpp:2957–2959`). The port's fallback was a JS `-1`
and its guard `str !== -1`, so the two spellings of "no string" disagreed and an effect carrying
the unsigned sentinel would have refused nothing (or, from the fallback, everything).

Both sides now use `ieStrRef.INVALID` and the `isInvalidStrRef` helper that `REST30-1` introduced
— the third member of the same family (round 33's chapter sentinel, round 30's rest message, this).
**Measured latent**: a census of every `itm`/`spl` in `chitin.key` (4 515 files, 35 884 effects)
finds **zero** uses of opcode 260 (`CantUseItem`), 261 (`CantUseItemType`) or 299
(`Usability:ItemUsability`), which is why the row had sat at "needs one real ITEM/SPL to settle".

## 2026-12-16T18:20Z · Round 45 — TRADE-STORES-6 closed: the row-sum law now has a pin of its own

[Audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-round45-bag-sell-sum-2026-12-16.md) · pins [`r2139-round45-bag-sell-sum.test.js`](../../packages/engine/test/r2139-round45-bag-sell-sum.test.js) · [commerce](../../packages/engine-docs/mechanics/items/commerce.md) · [decisions](decisions.md) 2026-12-16 · the row is in the [verification history](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/found-issues-archive.md#2026-12-16t1820z--round-45--trade-stores-6-verified-and-pinned-the-row-sum-law-has-one-home-moved-from-the-live-ledger-rule-18) as **fixed r2107, pinned r2139** (rule 18).

The row described the r2107 defect — the `Price *= Purchased` multiplier keyed on the
current store being a container instead of the open righthand `Bag` (`GUISTORE.py:1226–1227`,
`:441`) — which that round fixed and left unpinned, because the arithmetic lived in a
closure inside `bindStoreShoppingWindow` and nothing could reach it. It is now
`storeRowSubtotal` in `GUIScripts/GUISTORE.js`: the inventory row-counter arm, the
`price * qty` floor, the bag multiplier on the sell side only, and the `SHOP_ID` → 1 arm
(also sell-side only). Pinned 11/11 against `GUISTORE.py:1210–1234`, with the store-window
family re-run green (56/56).

`TRADE-STORES-4` (container stores move no gold) was disproven in r2205: a container opens only from
the inventory, where upstream moves no gold either.

## 2026-12-16T17:15Z · Round 44 — FOG21-F2 fixed: the fog masks are sized from the WED's cell counts

[Audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-round44-fog-map-size-2026-12-16.md) · pins [`r2138-round44-fog-map-size.test.js`](../../packages/engine/test/r2138-round44-fog-map-size.test.js) · [fog of war](../../packages/engine-docs/mechanics/world/fog-of-war.md) · [decisions](decisions.md) 2026-12-16 · the row is in the [verification history](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/found-issues-archive.md#2026-12-16t1715z--round-44--fog21-f2-fixed-the-fog-masks-are-sized-from-the-weds-cell-counts-moved-from-the-live-ledger-rule-18) as **fixed r2138** (rule 18).

`Map::FogMapSize` (`Map.cpp:711–717`) is `TMap->XCellCount * 2 + largefog` in both axes,
and those counts are the WED overlays' `max(w)`/`max(h)` (`TileMap.cpp:125–132`).
`AREImporter::GetMap` therefore builds the TileMap **before** the Map
(`AREImporter.cpp:1443`) — the port built an empty one here and filled it in
`changeMapTerrain` afterwards, so the map constructor's searchmap fallback decided the mask
size. Re-measured on the retail install: **8 of 18 shipped areas were one fog row too
tall** (AR0602 155×114 vs 155×113, AR0800, AR1100, AR1600, AR2000, AR2400, AR2600, AR4500),
`exploreTile(FogPoint(5, 113))` answered true where the oracle has no row 113, and AR0602's
explored mask held 17 670 cells instead of 17 515.

The fix keeps the law in one place — `overlayCellCounts(wed)` is that `max`, and
`loadMapResource` reads the area's **day** WED (`record.header.wedResRef || name`, exactly
`AREImporter.cpp:1441`) to seed the TileMap it constructs. `changeMapTerrain` still clears
and re-adds the overlays (`TileMap.cpp:25–29` keeps the counts), so a night WED cannot
shrink the mask. No fog arithmetic was touched. After the fix the same probe is 38/38 and
every live mask equals `WED cells × 2 + 1`.

## 2026-12-16T16:40Z · Round 43 — SL39-F3 disproven: the area-animation order flip is `Map::AddAnimation`'s tie-break

[Audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-round43-area-animation-order-2026-12-16.md) · pins [`r2137-round43-area-animation-order.test.js`](../../packages/engine/test/r2137-round43-area-animation-order.test.js) · [ARE entities](../../packages/engine-docs/mechanics/resources/are-entities.md) · [draw order](../../packages/engine-docs/mechanics/presentation/draw-order.md) · [decisions](decisions.md) 2026-12-16 · the row is in the [verification history](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/found-issues-archive.md#2026-12-16t1640z--round-43--sl39-f3-disproven-the-area-animation-order-flip-is-mapaddanimations-tie-break-moved-from-the-live-ledger-rule-18) as **disproven** (rule 18).

The round-39 lane saw AR0602's 30 animation records come back in a different order after a
save and reload, and suspected the load's second `parseAreEntities` pass. That pass
(`boot.js:8576–8583`) decodes the saved area and **discards** the result — it touches no map.

The real cause is the oracle's own insertion law. `Map::AddAnimation` (`Map.cpp:1588–1598`)
scans from the front and stops at the first element whose `GetHeight()` is _not_ smaller,
so a record whose height is already in the list lands **before** its equals: every
equal-height run comes out reversed. `AreaAnimation::GetHeight` (`AreaAnimation.cpp:124–127`)
answers `ANI_PRI_BACKGROUND` (-9999, `AreaAnimation.h:18`) for a `Background` record
(`:41`, `0x100`), so all twenty of AR0602's background layers are one bucket. The reader
calls `AddAnimation` per record (`AREImporter.cpp:1226`) and the writer re-emits the live
order (`:2282–2314`), so a _non_-height-sorted shipped ARE is sorted on load and its
equal-height runs flip on every reload — measured with period 2 over three cycles.

Consequences: none to fix. The record multiset, every height and the draw walk
(`Map.cpp:987–1019`, the same list in the same order) are unchanged, and the flip is what
GemRB does. Pinned synthetically (ascending order, the equal-height reversal, the
`Background` bucket ahead of negative heights, `UseAsLibrary` push_back) and against the
real install over three load cycles.

## 2026-12-16T20:20Z · Round 42 — SL39-F4 disproven: the saved portraits are gated on the video driver

[Audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-round42-save-portraits-2026-12-16.md) · pins [`r2136-round42-save-portraits-pins.test.js`](../../packages/engine/test/r2136-round42-save-portraits-pins.test.js) · [save files](../../packages/engine-docs/mechanics/persistence/save-files.md) · [decisions](decisions.md) 2026-12-16 · the row is in the [verification history](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/found-issues-archive.md#2026-12-16t2020z--round-42--sl39-f4-disproven-the-saved-portraits-are-gated-on-the-video-driver-moved-from-the-live-ledger-rule-18) as **disproven** (rule 18).

Re-measured on the same retail install: with a `Video` driver installed (what `Interface::InitVideo`
does at boot, and what the browser host supplies), `copyPortrait(true)` answers a sprite and the slot
carries `PORTRT0.bmp` (13 830 B, the source portrait's own size). Headless the image importers
answer null for _every_ image — `BMPImporter.getSprite2D` needs `VideoDriver` — so the round-39
probe measured its harness, not the save path. The row's second half (`BALDUR.bmp` 0 bytes) is the
caller's: upstream writes the preview sprite `GemRB.SaveGame(…, preview)` receives, and the GUI
passes one through `gamePreview`.

One real divergence turned up while measuring and is fixed: `Actor.copyPortrait` compared the
portrait resref case-sensitively (`portrait === "none"`), so the `Actor.cpp:6481` "skip our
fallback" guard never fired on the shipped `"None"` spelling. It now goes through `resRefEquals`,
pinned.

## 2026-12-16T19:05Z · Round 41 — SL39-F2 closed: the loaded zoom is applied on entry

[Audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-round39-saveload-field-completeness-2026-12-16.md) · pins [`r2135-round39-f2-zoom-roundtrip.test.js`](../../packages/engine/test/r2135-round39-f2-zoom-roundtrip.test.js) · [save files](../../packages/engine-docs/mechanics/persistence/save-files.md) · [decisions](decisions.md) 2026-12-16 · the row is in the [verification history](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/found-issues-archive.md#2026-12-16t1905z--round-41--the-loaded-ee-zoom-is-applied-on-entry-moved-from-the-live-ledger-rule-18) (rule 18).

The GAM's EE zoom was read into `Game.zoomLevel` and written back from the live control, but the
entry step that hands it to the control — `Interface.cpp:876`, `gc->SetScalePercent(GetGame()->zoomLevel)`
between ChangeMap and the game-window attach — was missing, so a save made at 150 % reloaded at
100 % and the next save recorded 100. `runEnterGame` now runs that line, which is also where a
fresh game's default (100) resets a control left zoomed by the previous session.

Measured on the retail disc: save at 150 → load → control 150 → save again → the slot still holds
150 (before the fix: 100). Zero still means the default (`GAMImporter.cpp:148–149`). `SL39-F3`
(area-animation order) and `SL39-F4` (no portraits in a slot) were open at the time; both are closed
by round 43 and round 42 (see the [verification history](found-issues-archive.md)).

## 2026-12-16T16:20Z · Round 39, save/load lane — four field findings, none fixed yet

[Audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-round39-saveload-field-completeness-2026-12-16.md) · [save/load law](../../packages/engine-docs/mechanics/persistence/save-files.md) · [decisions](decisions.md) 2026-12-16

A read-only lane drove the port's real save/load path and diffed every persisted field. The
consolidated report is committed (rule 20) before any fix; the probes stay gitignored under
`grb-tmp/round39/saveload/`.

All four rows are closed: `SL39-F1` (fixed r2134, the owner's bounded-saves deviation),
`SL39-F2` (fixed r2135), `SL39-F3` (disproven, round 43 — `Map::AddAnimation`'s tie-break) and
`SL39-F4` (disproven, round 42 — the video driver gates the portraits). Each row stands verbatim in
the [verification history](found-issues-archive.md), newest first.

## 2026-12-16T14:40Z · Round 36 — the IWD2 journal's date arithmetic (no open rows)

[Audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-round36-iwd2-journal-date-2026-12-16.md) · pins [`r2129-round36-iwd2-journal-pins.test.js`](../../packages/engine/test/r2129-round36-iwd2-journal-pins.test.js) · [journal](../../packages/engine-docs/mechanics/scripting/journal.md) · [decisions](decisions.md) 2026-12-16 · the row (`IWJ36-1`) is in the [verification history](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/found-issues-archive.md#2026-12-16t1440z--round-36--the-iwd2-journals-date-arithmetic-a-round-late-moved-from-the-live-ledger-rule-18).

Found by sweeping the port for truncating divisions under `GUIScripts/` (the Python-sourced layer, where `//` must floor) and comparing each hit with its oracle line: the IWD2 journal was the **second home** of the law round 33 fixed in bg2 — `Math.trunc` where Python floors, JS `%` where Python's remainder is non-negative. `HOUR 0` instead of `23` for a negative tick count. P4, same reachability as `JRN30-1`; fixed, pinned, and the mechanics page now names both homes.

The same round checked two further instrument families and found nothing, so a later round need not re-run them:

- **Every `(signed)`/`(int)` stat read in the oracle** — 9 sites (`GetStat`/`GetBase`/`GetSafeStat` at `Actor.cpp:2842,3301,4467,7020,7531,7534,7700,10872,10876`) plus the 6 `(signed) BaseStats[]`/`Modified[]` reads: each port site already casts (`| 0`, `signedStat`, `Math.imul`), measured by grepping the oracle for the cast and reading the port's counterpart.
- **The slot matrix and its alias law** — `SlotTable` (`Interface.js:103–193`) against `Interface.cpp:2730–2800` line by line: the `slotEffects == 100` alias test, the `i = row` re-assignment that writes an alias row's columns into _itself_, the always-written `slot` field and the effects-driven `Inventory` slot registration all match; no divergence.

## 2026-12-16T14:05Z · Round 35 — the `ieWord`/`ieByte` parameter family, swept (no open rows)

[Audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-round35-parameter-casts-2026-12-16.md) · probe `grb-tmp/round35/sweep-params.mjs` · [verification history](found-issues-archive.md) · [decisions](decisions.md) 2026-12-16

The family round 34c found by accident, swept on purpose: **52** oracle declarations name an `ieWord`/`ieByte` parameter, **82** port definitions answer to the same names, **76** carry no narrowing in their first lines, and after removing **58** name collisions (the port's own `draw`/`print`/`getResource`/`tryPickLock`-style overloads) **18 are the same law** — every one of them latent, none with a demonstrated reachable divergence. The full candidate table with a disposition per row is in the audit; no code changed, so no rows.

### Verified clean in round 35 (one line each, so a later round need not re-audit)

- **The 18 `ieWord`/`ieByte` parameter sites** — `GetProficiency`/`GetArmorWeightClass`/the quick-slot trio, the journal group bytes, `SetEquipped`/`SetEquippedSlot`/`AddSlotItemRes`, `IsProjectileUnique`/`AddMapNote`, the four particle `ieByte` setters, `SetupCone`/`CreateAnimations`, `CreateEffect`'s timing, `StartRainOrSnow`, the tooltip margins and `UseCharge`: each bound measured or read, none reachable from shipped data (the largest shipped ITM has **3** extended headers over 475 ITMs counted, so no `Header` ordinal can approach a word).

## 2026-12-16T13:20Z · Round 34, level-up lane — the THAC0 row namespace and three dead game arms (no open rows)

[Audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-round34-levelup-2026-12-16.md) · pins [`r2128-round34d-levelup-pins.test.js`](../../packages/engine/test/r2128-round34d-levelup-pins.test.js) · [progression](../../packages/engine-docs/mechanics/characters/progression.md) · [decisions](decisions.md) 2026-12-16 · all seven rows (`LVL34-1`…`LVL34-7`) are in the [verification history](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/found-issues-archive.md#2026-12-16t1320z--round-34-level-up-lane--the-thac0-row-namespace-and-three-dead-game-arms-moved-from-the-live-ledger-rule-18).

11 278 probe points, 5 mismatched, seven findings: the defence's THAC0 row was read by name where the oracle reads row `Classes[1]-1` of the old class id (`LVL34-1`, P3, reachable on a shipped dual), all three `canLevelUp` game arms were dead for want of `opts` (`LVL34-4`, P3 — PST:EE is a declared target), and five transcription divergences with no demonstrated effect (the proficiency law's two homes, the HP order, the three level-stat writes, the news page's base flag).

### Verified clean in round 34d (one line each, so a later round need not re-audit)

- **`setupHP`/`hpTableGain`** — every `clastext` CLASSID × 13 levels × 3 level-diffs × 5 CON × both roll gates, every multiclass row, all 41 kits, the boundary arms and the whole `hpconbon` `MIN_ROLL` column: 5 079/5 079.
- **The thieving-skill budget and `getNewSpells`** — every CLASSID/kit/arm with the `LUSKILLS_MAX` cap and an over-250 skill (1 027/1 027), and the slot arrays/deltas over the shipped spell tables (4 576/4 576).
- **The commit path** — XP → level, max HP, current HP and the gate: 561/561.

## 2026-12-16T12:45Z · Round 34, thieving lane — three casts at the boundary (no open rows)

[Audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-round34-thieving-2026-12-16.md) · pins [`r2127-round34c-thieving-pins.test.js`](../../packages/engine/test/r2127-round34c-thieving-pins.test.js) · [thieving](../../packages/engine-docs/mechanics/characters/thieving.md) · [decisions](decisions.md) 2026-12-16 · all three rows (`THF34-1`…`THF34-3`) are in the [verification history](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/found-issues-archive.md#2026-12-16t1245z--round-34-thieving-lane--three-casts-at-the-boundary-moved-from-the-live-ledger-rule-18).

8 790 probe points against the oracle transcription, 118 mismatched, three defects — every one a C++ conversion the port skipped at a boundary: `GetPlayerStat`'s `int64_t → int32_t` narrowing behind shop theft (`THF34-1`, P2, reachable: a wrapped-negative pickpocket stat stole), `DetectTrap`'s `int skill` parameter (`THF34-2`, P3, latent: the `>= 100` cap fired on a negative), and the `ieWord lockDifficulty` of both lock methods (`THF34-3`, P4, unreachable in retail content).

### Verified clean in round 34c (one line each, so a later round need not re-audit)

- **Lockpicking, trap detection, disarming and the `PickPockets` action** — every branch, message order and trigger of `TryPickLock`/`TryBashLock`/`DetectTrap`/`TryDisarm`/`PickPockets` measured (8 562 of 8 790 points), including the `== 256` sentinel, the strict `>`/`<` edges, the 2ed trunc division and the gold quirk.
- **The thieving tables and wiring on the retail install** — real `SKILLRAC` (7 rows)/`SKILLDEX` (25 rows)/`SLTSTEAL` (39 rows)/`XPBONUS`/`PPBEHAVE` censused; BG2:EE resolves the failure arm to `trigger_pickpocketfailed`, never `AttackedBy`.

## 2026-12-16T12:10Z · Round 33 — the product before the division (no open rows)

[Audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-round33-stat-products-2026-12-16.md) · pins [`r2123-round33-pins.test.js`](../../packages/engine/test/r2123-round33-pins.test.js) · [integer law](../../packages/engine-docs/mechanics/runtime/integer-law.md) · [decisions](decisions.md) 2026-12-16 · all five closed rows (`SP33-1`…`SP33-4` and the round-20 `C-F2`) are in the [verification history](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/found-issues-archive.md#2026-12-16t1210z--round-33--the-product-before-the-division-moved-from-the-live-ledger-rule-18).

The family: a stat or EFF-parameter product that GemRB evaluates in `int`/`ieDword` (wrapping at 2^32) and the port evaluated as a float before dividing. Eight lines, four laws, **68 of 148** probe points divergent pre-fix and **148/148** after; `npm run check:ie-numbers` now holds the shape at a ratchet of zero, so the ninth cannot land.

The round's second lane audited the journal end to end (4 967 assertion points against the mutation core, the GAM block, the bindings, the feedback line and the page's date/sort path) and closed two Python-isms: [`JRN30-1`](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/found-issues-archive.md#2026-12-16t1240z--round-33-journal-lane--two-python-isms-in-the-quest-log-moved-from-the-live-ledger-rule-18) (the date floors and takes a non-negative modulo where the port truncated, and `GetJournalEntry` hands the window a **signed** tick count) and `JRN30-2` (the chapter sentinel is `ieDword` all-ones, not `-1`).

The third lane audited morale, fear and breaking (251 277 points; the law is `pcf_morale`/`pcf_morale_break` plus the recovery tick, not the `MoraleCheck`/`MS_*` family a brief would look for) and closed three reads in the same family: a panic that the **unsigned** recovery test must keep (`MOR30-1`), a recovery tick that reads the base **signed** (`MOR30-2`), and `MoraleSet`'s PST delta, which reaches the script as an `unsigned long` (`MOR30-3`).

### Verified clean in round 33 (one line each, so a later round need not re-audit)

- **The other 109 of the 117 product-then-division lines** — read one by one: geometry (`Region` scaling), audio volume (`MIX_MAX_VOLUME`), importer pixel weights (`PVRZ`/`PNG`), `Math.PI` trigonometry and `MAX_PATH_TRIES` thirds. None is `ieDword` arithmetic; the gate's operand list is what separates them, and widening it is how a future round adds a class.
- **`fxCurrentHpModifier`'s percent arm** (`FXOpcodes.cpp:1632`) — already wrapped exactly like the line round 33 fixed in its sibling (the `Math.imul(...) >>> 0` the `C-F2` row asked for was present here).

## 2026-12-18T23:40Z · Round 28 — one row left open (a store that does not exist)

[Audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-round28-windowpack-textlayout-cre-scriptslot-2026-12-18.md) · [teardown lane](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-round28-teardown-retention-2026-12-18.md) · [interaction](../../packages/engine-docs/mechanics/interface/interaction.md) · [decisions](decisions.md) 2026-12-18 · the fifteen closed rows are in the [verification history](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/found-issues-archive.md#2026-12-18t2130z--round-28--window-packs-text-layout-and-the-cre-writers-script-slot-moved-from-the-live-ledger-rule-18).

| id        | sev | port location                            | oracle cite                                                                                                | finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | status |
| --------- | --- | ---------------------------------------- | ---------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| CACHE28-3 | P4  | `core/Interface.js` `destroyInterface()` | `core/Interface.cpp:695` `gamedata.reset();`; `core/GameData.h:267`; `~GameData` `core/GameData.cpp:38–46` | There is no canonical GameData store: `getGameData`/`setGameData` exist nowhere in `packages/engine/src`, so `~Interface`'s `gamedata.reset()` has no target. The port keeps GameData only inside the boot frame and `eng.gameData`, and the factory is emptied by the _cache's_ `dispose()` rather than by `~GameData`. No bytes hang on it any more (after `eng.dispose()` + dropping the handle the residual above the module baseline is +4.2 MB heap / +0.1 MB AB and `Game` is collectable — [teardown audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-round28-teardown-retention-2026-12-18.md)), but the law is still unported: a GameData store is what would make it portable. | open   |

### Verified clean in this round (one line each, so a later round need not re-audit)

- **The Interface's member stores after a boot** — `getGame()`, `getGameControl()` and `getWindowManager()` all `null`, `timerCount()` 0, measured after the port's own teardown on a 1/3/6-area BG2:EE boot; the 193 MB that stayed live was one graph pinned by module-level boot closures, not a member the teardown forgot (CACHE28-1/2).
- **The byte accounting after `eng.dispose()`** — boot 172.2 MB heap + 242.4 MB ArrayBuffers for a campaign + 3 areas, 41.2/0.2 MB after `dispose()` and dropping the handle against a 37.0/0.1 MB module baseline, `Game` collectable ([teardown audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-round28-teardown-retention-2026-12-18.md)); re-measure, do not re-attribute.

### Verified clean in round 32 (one line each, so a later round need not re-audit)

- **The GUI-script binding surface, both directions** — a host-less boot's facade resolves all 65 `PY_BINDINGS` string aliases to real functions, and all 223 distinct `svc.<Name>` members the 150 ported GUI scripts read exist on it (measured 2026-12-19, 0 missing either way), now pinned by `guiscript-bindings-census.test.js` so the FA-39/FA-40 class is caught statically instead of when the window opens. The `GemRB.<Name>` spelling scripts use upstream survives only in doc comments here; the code reads the facade.

## 2026-12-18T18:00Z · Round 27 — three rows left open (two are work, one is a kept divergence)

[Audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-round27-screentext-options-cache-crewrite-worldtrigger-gameover-2026-12-18.md) · [interaction](../../packages/engine-docs/mechanics/interface/interaction.md) · [save files](../../packages/engine-docs/mechanics/persistence/save-files.md) · [game features](../../packages/engine-docs/mechanics/runtime/game-features.md) · [decisions](decisions.md) 2026-12-18 · the thirteen closed rows are in the [verification history](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/found-issues-archive.md#2026-12-18t1800z--round-27--overhead-text-options-cache-teardown-cre-writer-world-triggers-game-over-moved-from-the-live-ledger-rule-18).

| id       | sev | port location                                          | oracle cite                                               | finding                                                                                                                                                                                                                                                                                                           | status                 |
| -------- | --- | ------------------------------------------------------ | --------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------- |
| OPT-27-3 | P4  | `GUIScripts/pst/GUIOPT.js:226–228`                     | `GUIScripts/pst/GUIOPT.py:118–121`; `GUIScript.cpp:11448` | **Kept divergence.** The oracle passes true division results into `PyArg_ParseTuple("ii")`, so PST's brightness/gamma sliders raise `TypeError` on every move and no gamma is ever applied. The port truncates and applies it, marked as a port addition in code.                                                 | open — divergence kept |
| CRE-27-3 | P3  | `plugins/CREImporter/CREImporter.js:793–797,1767–1770` | `CREImporter.cpp:1821–1856,2647–2673`                     | Two of the oracle's six write arms are absent: `V9_0` (classic IWD) and `GemRB` (V0.0). `V2_2` (IWD2) landed in r2189 (PST-SAVE-2). The port logs and throws `UnsupportedFormatError` (rule 12 satisfied); every shipped EE creature is V1.0/V1.1, so only classic IWD installs and mods in those layouts hit it. | open — declared gap    |

## 2026-12-17T10:45Z · Round 21 — four rows left open (one is a boot seam, not the fog code)

[Audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-round21-audio-fog-modals-2026-12-16.md) · [audio](../../packages/engine-docs/mechanics/presentation/audio.md) · [fog](../../packages/engine-docs/mechanics/world/fog-of-war.md) · [decisions](decisions.md) 2026-12-17 · six fixed rows are in the [verification history](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/found-issues-archive.md#2026-12-17t0715z--round-21--audio-fog-of-war-the-modal-stances-moved-from-the-live-ledger-rule-18).

| id     | sev | port location                         | oracle cite                                                                 | finding                                                     | status                |
| ------ | --- | ------------------------------------- | --------------------------------------------------------------------------- | ----------------------------------------------------------- | --------------------- |
| AUD-F3 | P4  | `MUSImporter.js` (truncated playlist) | `MUSImporter.cpp` keeps the old buffer and fabricates the remaining entries | Documented deviation (`r1626 MP-D2`); unchanged this round. | open — deviation kept |

## 2026-12-17T09:40Z · Round 20 — a kept deviation and two open rows

[Audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-round20-party-movement-effects-2026-12-16.md) · [party reform](../../packages/engine/test/r2110-round20-pins.test.js) · [pathfinding](../../packages/engine-docs/mechanics/world/movement-and-pathfinding.md) · [decisions](decisions.md) 2026-12-17 · six fixed rows are in the [verification history](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/found-issues-archive.md#2026-12-17t0520z--round-20--party-membership-movement-the-high-traffic-opcodes-moved-from-the-live-ledger-rule-18) (`C-F2` was the sixth, fixed in round 33).

| id         | sev | port location                                        | oracle cite                                                   | finding                                                                                                                                                                                                                                                                   | status                                 |
| ---------- | --- | ---------------------------------------------------- | ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------- |
| party20-F4 | P4  | `GUIScripts/PartyReform.js` (Remove button + action) | `PartyReform.py:31–35` leaves the previous callback installed | **Kept deviation.** With an exportable selection the oracle keeps Remove enabled and bound to whichever PC an earlier redraw installed, so a click removes the wrong companion; the port clears the action and disables the button. Marked in code and on the party page. | open — deviation kept (recorded r2110) |

## 2026-12-17T08:05Z · Round 19 — one kept deviation and two portrait-sheet rows

[Audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-round19-doors-combat-sheets-2026-12-16.md) · [doors](../../packages/engine-docs/mechanics/world/doors.md) · [decisions](decisions.md) 2026-12-17 · eight fixed rows are in the [verification history](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/found-issues-archive.md#2026-12-17t0340z--round-19--doors-and-travel-attack-rounds-the-character-sheets-moved-from-the-live-ledger-rule-18).

| id        | sev | port location                                                                             | oracle cite                                                      | finding                                                                                                                                                                                                                                                                                                                      | status                                                                 |
| --------- | --- | ----------------------------------------------------------------------------------------- | ---------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| D19-F4    | P4  | `core/Map.js` `setWallGeometry`; `plugins/WEDImporter/WEDImporter.js` `buildPolygonTable` | `WEDImporter.cpp:205–217`, `:255–269`; `AREImporter.cpp:927–930` | **Kept deviation.** The oracle hands every door the WED importer members' last-read polygon range, so in a multi-door area all doors share the _last_ door's wall stencil; the port gives each door its own range, which is what the data means. Visual only (door wall stencils), marked in code and on the mechanics page. | open — deviation kept (recorded r2109)                                 |
| char19-F6 | P4  | `PortraitWindow.js` (HP label creation)                                                   | `PortraitWindow.py:77–81`, `:210–211` — IWD1/IWD2 only           | The port creates a control `99 + pcID` on every BG2:EE portrait the oracle never creates, documented in code as a deliberate BG2:EE addition.                                                                                                                                                                                | open — confirm the deviation with the owner, then mark it or remove it |

## 2026-12-17T06:20Z · Round 18 — three rows left open (two are the oracle's own TODOs)

[Audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-round18-dialog-piles-triggers-2026-12-16.md) · [containers](../../packages/engine-docs/mechanics/items/inventory.md) · [journal](../../packages/engine-docs/mechanics/scripting/journal.md) · [dialog](../../packages/engine-docs/mechanics/scripting/dialog.md) · [decisions](decisions.md) 2026-12-17 · the two fixed rows are in the [verification history](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/found-issues-archive.md#2026-12-17t0110z--round-18--dialog-and-journal-state-containers-and-piles-triggers-moved-from-the-live-ledger-rule-18).

| id       | sev | port location                               | oracle cite                                                                                               | finding                                                                                                                                                                                                                                                                                               | status                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| -------- | --- | ------------------------------------------- | --------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| LANEA-F2 | P4  | `GUIScripts/GUIJRNL.js` delete-confirmation | `GUIJRNL.py:128–131` — the `SetJournalEntry(Text, -1, Chapter, 25301)` call is **commented out** upstream | The port really deletes every record with that strref; upstream's confirmation dialog is a TODO that does nothing. Latent today because the port's own wiring always passes `entry = null`. Decision needed: keep the working delete as a marked deviation (and record it) or match upstream's no-op. | kept deviation: a player's own entry can be deleted, as the button says                                                                                                                                                                                                                                                                                                                                                                                 |
| LANEA-F3 | P4  | `GUIScripts/GUIJRNL.js` second open         | `GUIJRNL.py` opens on section 1 every time                                                                | The port restores the remembered section (measured 4 vs 1). This row now carries the measurement open row `DLG-2` asked for. Fix shape: one line once the behaviour is chosen — either always 1 or keep the restore with a marked deviation.                                                          | disproven r2182 — `Section = 1` runs once, at import (`bg2/GUIJRNL.py:15–16`); `UpdateLogWindow` rewrites the module global from the variable each refresh (`:180–185`) and `InitJournalWindow` writes it back (`:46`), so upstream reopens on the last section too. The port's "deviation" comment, the H2 test text and the journal page said the opposite; all three corrected. The 4-vs-1 measurement compared the port with a misread of upstream. |

## 2026-12-17T05:15Z · Round 17 — three store rows left open (rule 11: re-read before changing)

[Audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-round17-virts-stores-thieving-2026-12-16.md) · [commerce](../../packages/engine-docs/mechanics/items/commerce.md) · [decisions](decisions.md) 2026-12-17 · thirteen fixed rows are in the [verification history](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/found-issues-archive.md#2026-12-16t2330z--round-17--every-skipped-virtual-the-store-session-and-the-thieving-skills-moved-from-the-live-ledger-rule-18).

| id  | sev | port location | oracle cite | finding | status |
| --- | --- | ------------- | ----------- | ------- | ------ |

## 2026-12-16T19:40Z · Round 15 — the action queue's 1000-action cap, a kept deviation

[Audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-round15-reload-actions-areas-2026-12-16.md) · [action queue](../../packages/engine-docs/mechanics/scripting/action-queue.md) · [decisions](decisions.md) 2026-12-16 · the ten fixed rows are in the [verification history](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/found-issues-archive.md#2026-12-16t1940z--round-15--the-reload-path-the-action-queue-and-area-scripts-moved-from-the-live-ledger-rule-18).

| id      | sev | port location                                    | oracle cite              | finding                                                                                                                                                                                                                                                                                                                                                                               | status                                 |
| ------- | --- | ------------------------------------------------ | ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------- |
| AQ15-F1 | P4  | `core/Scriptable/Scriptable.js` `processActions` | `Scriptable.cpp:506–554` | **Kept deviation (rule 21 bound).** The port caps one `processActions` invocation at 1000 actions and logs/defers the rest; upstream's `while (true)` is unbounded and runs every non-blocking action in the queue within one tick. Unreachable for authored content, declared in place ("port addition, w10 SCR-8"), and `check:loops` requires the bound rather than forbidding it. | open — deviation kept (recorded r2105) |

## 2026-12-16T18:30Z · Round 14 — the chargen biography strref, a recorded deviation

[Audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-round14-saveload-chargen-combat-2026-12-16.md) · [decisions](decisions.md) 2026-12-16 · the seven fixed rows are in the [verification history](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/found-issues-archive.md#2026-12-16t1830z--round-14--the-saveload-windows-character-generation-and-combat-damage-moved-from-the-live-ledger-rule-18).

| id  | sev | port location | oracle cite | finding | status |
| --- | --- | ------------- | ----------- | ------- | ------ |

## 2026-12-16T15:30Z · Round 13 — a kept spellbook deviation

[Audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-round13-records-spellbook-travel-2026-12-16.md) · [erase law](../../packages/engine-docs/mechanics/magic/spellbook-and-learning.md#erase-and-the-index-it-removes-spbk-1-recorded-r2103) · [decisions](decisions.md) 2026-12-16 · the seven fixed rows are in the [verification history](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/found-issues-archive.md#2026-12-16t1530z--round-13--world-map-travel-recordslevel-up-and-the-spellbook-moved-from-the-live-ledger-rule-18).

| id     | sev | port location                                          | oracle cite                                   | finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | status                                 |
| ------ | --- | ------------------------------------------------------ | --------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------- |
| SPBK-1 | P3  | `GUIScripts/GUIMG.js` (the mage book's `CurrentIndex`) | `GUIMG.py:203–218`; `GUIScript.cpp:8613–8635` | **Kept deviation.** Upstream stores the _display_ position after sorting by name and hands it to `RemoveSpell`, whose `Index` is a **book** index — so on BG2/BGEE Erase deletes the spell at the clicked position, not the clicked spell. The port stores the book index (the player erases what they picked). It was correct but recorded only in a code comment; the deviation is now on the mechanics page, here and in `decisions.md`, and `gui-spellbook-window.test.js` pins the behaviour. | open — deviation kept (recorded r2103) |

## 2026-12-16T02:30Z · Window destruction (GUI hotkey leak), dialog and inventory sweeps

[Audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-round7-destroy-dialog-inventory-2026-12-15.md) · [verification history](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/found-issues-archive.md#2026-12-16t0230z--window-destruction-the-gui-hotkey-leak-dialog-and-inventory) · [decisions](decisions.md) 2026-12-16

The open row `KEYS-FOCUS-2` is closed: C++ deletes a window's control tree and every control's
destructor runs, but the port had no destructor pass at all — `Button` and `View` had no
`dispose()`, and `Window#dispose()` only released its two buffers — so every window ever opened
kept one closure in the process-wide `EventMgr.hotKeys` table, retaining Button → Window → the
whole control tree (`retention/p9_hotkey.mjs 40`: 40 windows → `0x49:40`). The fix ports the
law: `View#dispose` unlinks and disposes its subviews (`View.cpp:35–47`), `Button#dispose`
clears the pictures and unregisters a global hotkey (`Button.cpp:28–47`), and
`Window#dispose` runs the cascade. Pinned by `r2093-hotkey-teardown.test.js` (five cases,
mutation-checked: 4 of 5 fail without `Button#dispose`).

**These rows stay open** — recorded, not silently dropped:

| id      | sev | port location                   | oracle cite                  | finding                                                                                                                                                                                                                             | status                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| ------- | --- | ------------------------------- | ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| MW50-4  | P4  | `core/DisplayMessage.js:315`    | `DisplayMessage.cpp:209–234` | The host sink fires with no label, no inventory area, no message area **and** no target, where the oracle's if-chain writes nothing; the code contradicts its own comment.                                                          | documented — kept deviation (decisions.md 2026-11 round 50 entry, "MW50-4 was the audit's one wrong verdict"; [message window](../../packages/engine-docs/mechanics/interface/message-window-and-action-bar.md)): the host sink is the early-boot projection before `MsgSys` exists, pinned by `r1466-displaystring-routing`; status corrected 2026-12-19 from `open`                                                                                                                                     |
| DLG50-1 | P4  | `core/DialogHandler.js:416–438` | `DialogHandler.cpp:371–376`  | A choose with no `GetMessageTextArea()` must end the conversation; the port continues headless once it has seen one (`sawMessageArea`), keeping `DF_IN_DIALOG`, installing options and writing the journal (measured flags 9 vs 0). | documented 2026-12-19 — kept deviation. The headless arm runs only while no message area has ever been seen; the live host always has `MsgSys` first, so the oracle's abort is the live path. An unconditional abort turns 14 headless dialogue tests red (measured). Each headless choose logs a warning; the row's "once it has seen one" was inverted (seeing one is what enables the abort). Recorded in decisions Round 84 and on [dialog](../../packages/engine-docs/mechanics/scripting/dialog.md) |

## 2026-12-16T01:10Z · Save/load reload path, records window, item icons, GUI hotkeys

[Audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-round6-reload-stubs-2026-12-15.md) · [save/load law](../../packages/engine-docs/mechanics/persistence/save-files.md#active-engine-loading-a-second-save-reload) · [decisions](decisions.md) 2026-12-16 · the seven fixed rows plus `M3` are in the [verification history](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/found-issues-archive.md#2026-12-16t0110z--saveload-reload-path-records-window-item-icons-gui-hotkeys).

The owner reported that a **second** game load breaks — "something gets not initialized
correctly or initialized 2 times", with Imoen leaving the party. The audit found the cause in
the load path itself, not in the roster: `loadSavedGame`/`loadCampaignTemplate` refused to run
on a live game (`"… requires a fresh game"`), while `Interface::LoadGame` **replaces** the
running objects (`game = std::move(newGame)`, `Interface.cpp:2519`). Nothing in the port could
therefore make a Game "fresh again", which is also why `Interface::QuitGame`'s `game.reset()`
(`:2491`) had no supplier (`M1-GAMERESET`). The load half is fixed by one mechanism: `Game#reset()`
re-initializes the single Game instance in place, and `boot.resetForLoad()` runs LoadGame's
whole prologue over the Interface-owned stores (tokens, calendar, ARE extractor, the previous
save's extracted resource source). A second load now produces exactly the game a fresh boot of
that slot produces — same roster (Imoen included, once), same gold, no stale `<TOKEN>`s — and
the reloaded game saves normally. `SetItemIcon` type 3 wiping the description icons, the records window's
`LastPC` holding the party slot and the unclamped reputation are the remaining rows. Retention came back clean with
measurements (see the audit's "verified clean" list); its one confirmed finding duplicated
`KEYS-FOCUS-2` (closed in r2093 — see the [verification history](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/found-issues-archive.md#2026-12-16t0230z--window-destruction-the-gui-hotkey-leak-dialog-and-inventory)),
and the per-tick allocations are a GC-churn note, not a leak.

**This row stays open** — recorded, not silently dropped:

| id           | sev | port location                                  | oracle cite          | finding                                                                                                                                                                                                                                                                                                                                                                                          | status |
| ------------ | --- | ---------------------------------------------- | -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------ |
| M1-GAMERESET | P4  | `boot.js` `pumpQuitGame`, `Interface.quitGame` | `Interface.cpp:2491` | `Game#reset()` now exists (r2092) and the _load_ path uses it, but the quit seam stays unsupplied: the host returns to the start screen in the same page (`GemRB.QuitGame` + `SetNextScript("Start")`), and `hud-entergame.test.js` pins that hand-off as a live-session one, so supplying the seam needs the start screen to re-initialize the session first (a host round, not an engine one). | open   |

## 2026-12-15T23:20Z · Party formation/follow, script triggers, music, movies, animation, modal states

[Audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-formation-triggers-music-movies-anim-modal-2026-12-15.md) · [formation law](../../packages/engine-docs/mechanics/world/movement-and-pathfinding.md) · [audio](../../packages/engine-docs/mechanics/presentation/audio.md) · [movies](../../packages/engine-docs/mechanics/presentation/movies.md) · the fixed rows live in the [verification history](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/found-issues-archive.md#2026-12-15t2320z--party-formationfollow-script-triggers-music-movies-animation-modal-states).

Six first sweeps. Three P2s, and two of them are **shape** bugs rather than arithmetic:

- **PF-1**: `GameControl::GetFormationOffset` returns `Point` **by value** (`GameControl.cpp:131–135`)
  and `Actor::FollowOffset` is a value member (`Actor.h:502`). The port handed out the cached
  `formatio` row's own `Point`, so `FollowObjectFormation` (215) stored a table slot in
  `FollowOffset`, and the next `invalidate()` / `.x=/.y=` write (`Actions.cpp:7157,7179,7219–7220`)
  rewrote the engine-wide row: on the shipped formation member 2 then walked 20 px off its slot for
  the rest of the session. Reachable from `movetoobjectfollow` (180) and `protectobject` (87) too.
- **TRG-1**: `inparty` was hard-coded to `InParty(…, false)`; the oracle passes
  `HasFeature(IN_PARTY_ALLOWS_DEAD)` (`Triggers.cpp:328`), which is 1 for how/iwd/iwd2/pst/bg1/pstee.
  A dead PC therefore kept `InParty(Myself)` false in six of the ten game types, stopping the AI and
  dialog blocks that gate on it (PST:EE ships 106 rows in 34 scripts).
- **M1**: quitting ran **no** audio teardown — boot passed none of the `music`/`ambientManager`/
  `musicLoop` seams `Interface::QuitGame` needs (`Interface.cpp:2481–2490`), so the area track kept
  playing over the main menu and the abandoned area's 32 ambient sources stayed allocated.

The rest are narrow: the formation angle lost its float32 step (PF-3, ±1 px), `GetFormationOffset`
clamped the raw number instead of its `uint8_t` (PF-4), `Actor::CommandActor` lost its
`clearPath = true` default so a cast/talk issued mid-walk left the character sliding (PF-2), the MVE
player presented the wrong half of its double buffer (MOVIE-1, classic engines only), `GemRB.PlayMovie`
lost its played-once gate and its `flag` (MOVIE-2), `MoviePlayer::Stop`'s fade reset was dead
(MOVIE-3), `GemRB.SoftEndPL` was a logged no-op (M2), the PST load arm skipped the protagonist's scan
range (PST-SAVE-5), the PST envelope over-counted the familiar block (PST-SAVE-6), and three
docs/comments were wrong about what is ported (AS-1/AS-2/AS-3). Modal states and conditions came back
clean with counts (104/104 state constants, 27/27 `SetModal` sites, 72 assertions) and are recorded as
settled.

**These rows are open** — recorded, not fixed:

| id  | sev | port location | oracle cite | finding | status |
| --- | --- | ------------- | ----------- | ------- | ------ |

## 2026-12-15T21:40Z · Stores and trade, world time, info points, keyboard focus, PST/IWD2 saves, scripted actions

[Audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-stores-time-input-saves-2026-12-15.md) · [Event-space law](../../packages/engine-docs/mechanics/interface/window-drawing.md#event-space-law--convert-exactly-once-inside-window) · [integer law](../../packages/engine-docs/mechanics/runtime/integer-law.md) · eight rows were fixed in the round that found them and live in the [verification history](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/found-issues-archive.md#2026-12-15t2140z--stores-and-trade-world-time-info-points-keyboard-focus-pstiwd2-saves-scripted-actions).

Six readers, the fifth sweep. Two findings change what the player sees without any integer
involved: the shopping pane quoted the **payout** side of the markup while the till charged
the buy price (TRADE-STORES-2), and a save wrote 260 zero bytes over PST's bestiary
(PST-SAVE-4). The rest: PST's conditional stock was never evaluated and the pane indexed the
unfiltered list (TRADE-STORES-1/3), `Map::GetPile` looked piles up by exact position instead
of bounding box so a dropped item made a second invisible pile (INFOPOINTS-DOORS-1), an
unbound key sent a **string** where `Game::SendHotKey` takes the character code, so every
`HotKey(O:x)` trigger was permanently false (KEYS-FOCUS-1), the IWD2 sheet asked `HasFeat`
with a stat id (PST-SAVE-1), and the save layer hard-coded `BALDUR` where GemRB derives
`GameNameResRef` from `INIConfig` (PST-SAVE-3). All eight are fixed and pinned.

**These rows are open** — recorded, not fixed:

| id                 | sev | port location                                                           | oracle cite                             | finding                                                                                                                                                                                  | status |
| ------------------ | --- | ----------------------------------------------------------------------- | --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| PARTY-AI-ACTIONS-1 | P4  | `core/GameScript/ActionLinks.js` (`destroyitemobject`, `setrenderable`) | `GameScript.cpp:487–1099`, `:2269–2276` | The port binds two PST:EE action ids the oracle's table lacks (documented rule-25 extension), so it destroys items and hides sprites where GemRB logs 'Unknown Action' and does nothing. | open   |

The P1 is honest: `CRE V2.2` is a whole importer, not a cast, and IWD2 saves stay unloadable
until it lands. The rest are narrow (a gold message per transaction, a bag's `SellSum`
factor, a container's 1-gp floor, a hotkey table that grows one dead closure per closed
window) or latent behind malformed data.

## 2026-12-15T19:18Z · GUI dispatch and flow, host adapters, pathfinding, save round trip, dialog, chargen

[Audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-gui-flow-2026-12-15.md) · [Event-space law](../../packages/engine-docs/mechanics/interface/window-drawing.md#event-space-law--convert-exactly-once-inside-window) · fixed in the round that found it, so the rows are in the [verification history](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/found-issues-archive.md#2026-12-15t1918z--gui-dispatch-and-flow-host-adapters-pathfinding-save-round-trip-dialog-chargen-guidlgcghost).

Six readers opened areas the four integer audits had left untouched. Two rows
were reachable in ordinary play and both are interaction bugs, not maths:

- **GUI-1 (P2)** — `Window::DispatchEvent` retargets a null hit to the window
  before `DispatchMouseUp` (`Window.cpp:582–584`); the port retargeted the press
  and passed the raw null on the release, so every window that proxies its events
  to a control (**36** `window.setEventProxy(...)` sites in `GUIScripts/`) got the
  press without the release, and a press that tracked the window could never
  complete. One `upTarget` now feeds all four uses.
- **DLG-1 (P3)** — a missing `DialogOption` is Python None (`Py_NoneAsInt`,
  `GUIScript.cpp:3924`), which `DialogChoose(unsigned)` refuses (`DialogHandler.cpp:405–407`);
  the port wrote −2, the "close" code, so End on a state with no options ended the
  dialogue. One shared `PY_NONE_AS_INT` now owns the value for all three GUIWORLDs
  and the boot door.

The rest are a chargen state gap (CG-1: the race page opened with nothing
selected), three host defects that hid or hung a diagnostic path (HOST-1…3), and
one stale mechanics section (DOC-1). Pathfinding and the save round trip came back
**clean** — a 2080-case pathfinder differential with 0 mismatches and 16
oracle-explained save-field diffs. No row is open.

## 2026-12-16T00:00Z · Rendering, audio, game state, magic, animation, text

[Audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-render-audio-text-2026-12-16.md) · [Lighting law](../../packages/engine-docs/mechanics/presentation/lighting.md#0-the-tint-is-a-copy) · fixed in the round that found it, so the rows are in the [verification history](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/found-issues-archive.md#2026-12-16t0000z--rendering-audio-game-state-magic-animation-text--six-more-sweeps-rndtxtmagaud).

Six areas the earlier sweeps had not opened. One P1, one P2, one P3, two P4s:

- **RND-1 (P1)** — `Map::GetLighting` returns its `Color` **by value** and
  `ApplyGlobalTint(Color&, …)` modulates it in place, but the port handed out the
  lightmap palette entry itself, so every drawn `NoShadow` area animation and every
  ground pile multiplied that cell once per frame: at dusk and night the cell
  decayed `255,255,255 → 170,31,31 → …` toward black, permanently, and
  `GetLightLevel` read the same value. Reachable in ordinary play (15 of 19 sampled
  areas are `OUTDOOR|DAYNIGHT` and ship NoShadow animations and piles). No fixture
  could see it — each one's `applyGlobalTint` stub returns a fresh object.
- **TXT-1 (P2)** — the PST container and float-menu tooltips took the
  unidentified-name fallback only when `ItemNameIdentified === -1`; the field is a
  raw `ieDword`, so the test never fired and 74 of 730 shipped PST:EE items showed a
  blank tooltip instead of their name.
- **MAG-1 (P3)** — a negative spell level threw where the oracle's `unsigned int
level` answers 0/null; reachable only from a mod or a raised XP cap.
- **RND-2, AUD-1 (P4)** — a `std::min<uint8_t>` truncation and an integer-division
  `GetLengthMs`, both unreachable on shipped data.

No row is open.

## 2026-12-15T17:18Z · Gameplay mechanics and the UI — six more sweeps

[Audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-mechanics-ui-2026-12-15.md) · [The law](../../packages/engine-docs/mechanics/runtime/integer-law.md) · fixed in the round that found it, so the rows are in the [verification history](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/found-issues-archive.md#2026-12-15t1718z--gameplay-mechanics-and-the-ui--six-more-sweeps-ui-int-111).

The owner asked for the same sweep applied to gameplay mechanics and the UI. Six
read-only readers found two reachable defects and nine latent ones; one candidate
P2 (the fatigue phase) was **disproven** when its type was checked against
`Game.h:124` and `Interface.h:109`. The two reachable rows:

- **UI-INT-1 (P2)** — `getCombatDetails` negated the `ieDword` pattern where
  `Actor.cpp:7020` writes `-(int) GetStat(IE_PHYSICALSPEED)`, so the shipped −2
  AttackSpeedModifier (SPWM104/SPWM145/SPWM191, and `SPWM145` is in the wild-surge
  table) inverted into the fastest possible opening attack.
- **UI-INT-3 (P2)** — the PST level-up page added the gained HP to the raw
  `getStat(IE_HITPOINTS)`, so a downed member with banked XP printed
  "Current HP 4294967292" where `pst/GUIREC.py:1117` prints `-4`.

No row is open.

## 2026-12-15T18:20Z · The integer law — six sweeps, and one rule instead of per-site casts

[Audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-integer-law-2026-12-15.md) · [The law](../../packages/engine-docs/mechanics/runtime/integer-law.md) · fixed in the round that found it, so the rows are in the [verification history](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/found-issues-archive.md#2026-12-15t1820z--the-integer-law--six-sweeps-and-one-rule).

After the first signedness round the owner asked for a _comprehensive_ answer rather than another patch list, so six read-only readers swept disjoint areas (importers + writers, stat storage, scripting, combat maths, GUI formatting, persistence). Eight further defects were filed and fixed — **ATTR-1 is P1**: opcode 54 and opcode 0's generic arm fed an `ieDword` effect parameter into C++'s `HandleFxBonus(int mod, …)`, so the shipped "THAC0 −4" / "AC −4" penalties (`0xFFFFFFFC` in `BLUN20.ITM` and 36 other files) became ±4.29e9: a weapon that could never miss, an armour nothing could hit. The rest: an unsigned `int bonus` in `HandleMainStatBonus`, the classic-BG1 gold arm, two maximum-HP percent products, two party-rank selectors (`WeakestOf`/`MostDamagedOf`), the PST record sheet's non-narrowing stat helper (`AC vs. Slashing` printed `-4294967294`), two dropped base-stat arguments in the same file, and an unsigned division in `ParseGameDate`.

The rule that replaces them is [the integer law](../../packages/engine-docs/mechanics/runtime/integer-law.md): stats are stored as `ieDword` bit patterns (`Uint32Array`), so consumer comparisons are C++'s for free; importers name the C++ type and never hand-roll a `Point`/`Size`; a ported function with a signed C++ parameter casts at entry with `signedStat`; and a label prints through `GemRB.GetPlayerStat`'s narrowing rule. `npm run check:ie-numbers` fails when a new raw stat write or hand-rolled point pair appears, with both lists ratcheted down.

The reported "strength 18 + 4 = 67" does **not** reproduce through the effect path (opcode 6 gives 22, capped at 25; `IE_STREXTRA` is never folded into `IE_STR`) — what is reachable is the 18/xx percentile display (18/63 + a `StrengthBonus` reads 18/67, which is correct), or one of the ATTR rows above, now fixed. No row is open.

## 2026-12-15T15:58Z · Signed/unsigned reads and comparisons (a reported "reversed armor class")

[Audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-signed-unsigned-2026-12-15.md) · [Equipment effects](../../packages/engine-docs/mechanics/items/equipment-effects.md) · fixed in the round that found it, so the rows are in the [verification history](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/found-issues-archive.md#2026-12-15t1558z--signedunsigned-reads-and-comparisons-a-reported-reversed-armor-class).

**The report is disproven**: the item window prints the ITM's stored description, and BG2:EE's own `dialog.tlk` carries "Armor Class: 8 …" for _Leather Armor_ and "Armor Class: 3 …" for _Mail of the Dead +2_. AD&D armor class descends, so the mail (3) is the better armor and nothing is reversed — the whole effect-driven AC pipeline was re-verified against the oracle and real data (plate 3, chain 5, leather 8, ring +1 → 9).

The signedness sweep the report asked for found five real defects, all fixed and pinned in `r2085-signed-reads.test.js`: **SIGN-1…3** (ARE info point, container and door bounding boxes read their `ReadSize` corner signed, turning a stored `0xFFFF` into −1), **SIGN-4** (a projectile's `tileCoord` read unsigned where `ReadPoint` is signed) and **SIGN-5** (a downed actor's HP compared as a JS signed number where C++ compares an `ieDword` — healing a corpse, `GetHpAdjustment`, `MaximumHpModifier` and `GemRB.LeaveParty`). No row is open. One deviation is recorded rather than changed: stats live in a plain JS array, so a value written below zero stays negative until a consumer folds it; making the storage itself unsigned would need an oracle pass over ~45 HP readers and is a slice of its own.

## 2026-12-15T11:58Z · Green edges on ordinary Battle Axe icons

[ICON-SCALE-1](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/found-issues-archive.md#2026-12-15t1158z--green-edges-on-ordinary-battle-axe-icons) was fixed in the [shared sprite scaler](../../packages/engine-docs/mechanics/interface/control-drawing.md#green-edges-on-scaled-icons).

## 2026-12-15T08:05Z · Agannazar's Scorcher and the casting glows drew their travel sprite unblended

[Projectiles → travel blending](../../packages/engine-docs/mechanics/magic/projectiles.md#travel-blending--the-pro-flags-reach-the-pop-and-line-shapes-lineblend-1-owner-directive-2026-12-15) · `projectile-draw.test.js` · fixed in the round that found it, so the row is in the [verification history](found-issues-archive.md).

Reported from a live BG2:EE session: the scorcher drew as a chain of hard black rectangles instead of a translucent flame line. **LINEBLEND-1 (P2)** is not the art, the palette or the backend: a `.pro` travel block carries the author's own blenders and upstream maps them at `Projectile.cpp:1988–1996`, _after_ the `PEF_POP` (`:1971–1974`) and `PEF_LINE` (`:1976–1987`) branches have returned, so both shapes were drawn with the flags they were handed and the file's request was dropped; a lit sprite authored on a near-black smoke ring then stamps an opaque rectangle. The port now gives both shapes `travelBlend(this.travelData.flags, f)` and defaults nothing. No row is open.

Swept for the same class in the same round, so do not re-audit: the oracle's core has exactly four sources of a data-declared blend mode — `Projectile.cpp:1988–1996` (travel flags), `ScriptedAnimation.cpp:612` (`IE_VVC_BLENDED`), `AreaAnimation.cpp:154` and `GUI/Button.cpp:191` (`Animation::Flags::BlendBlack`) — and all four map to the same `BlitFlags` in the port (`Projectile.js`, `ScriptedAnimation.js:605`, `AreaAnimation.js:211`, `Button.js:471`); the transparency flags themselves (`PEF_HALFTRANS`, `IE_VVC_TRANSPARENT`/`TINT`/`SEPIA`, `APP_HALFTRANS` at `Actor.js:6444`, `AreaAnimation.transparency`) are parsed from the data and applied; and a `.pro` census over all four installs finds the same class only where already fixed — BG2:EE 9 records, BG:EE the same 9, IWD:EE 10 (`IDPRO109` is its scorcher, `SUNRAYX` a pop), PST:EE 0.

## 2026-12-15T00:20Z · Scrolled message-pane text left a ghost trail of the previous frames

[Window drawing → the erase law](../../packages/engine-docs/mechanics/interface/window-drawing.md#the-erase-law--a-repaint-rebuilds-the-window-layer) · `gui-window-erase.test.js` · fixed in the round that found it, so the row is in the [verification history](found-issues-archive.md).

Reported from a live BG2:EE boot: wheel-scrolling the message pane — during a dialog and in the plain log — showed "3–4 previous frames, semi transparent" of the text, each copy offset by the frame's scroll step and fading with age. **GUI-ERASE-1 (P2)** is not a text-drawing bug: upstream erases a repainting window only by re-blitting its `background` art, and `Video::BlitSprite` ORs `BlitFlags::BLENDED` (`Video.cpp:201`), so translucent art blends over the persistent back buffer (`Window.cpp:139–148`) instead of replacing it. The shipped BG2:EE panes are 32-bit MOS V2/PVRZ art with a translucent interior (`guwbtp39`, the message pane's large MOS: alpha 202 across the text region), so each repaint kept 21 %, 4 %, 1 % … of the old text. `Window.drawBackground` now clears the pushed target with `VideoBuffer::Clear` (Video.h:41–42) before the art lands — a layer rebuild; a scrolled pane is now pixel-identical to a cold one. No row is open.

## 2026-12-14T17:03Z · Six-area audit wave: load pipeline, parsers, mechanics, CHU, input, save/profiles

[Load](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-load-pipeline-2026-12-14.md) · [parsers](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-binary-parsers-writers-2026-12-14.md) · [mechanics](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-gameplay-mechanics-2026-12-14.md) · [CHU](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-chu-gui-rendering-2026-12-14.md) · [input](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-event-input-handlers-2026-12-14.md) · [save/profiles](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-save-load-profiles-2026-12-14.md)

Six readers each took one area over all four installs (BG2:EE, BG:EE, IWD:EE, PST:EE) and compared the port against
the oracle line by line plus real corpora. Twelve rows were filed and all twelve are fixed in the round that found
them, so they are in the [verification history](found-issues-archive.md): **W24-LOAD-1** (P0 — PST:EE could build 27
of its 1,093 creatures and load 96 of its 208 areas; `pstee` now mounts PST:EE's own 39-slot `slottype.2da` layout),
**W24-LOAD-2** (P1 — PST:EE's own EE-format `ITEMTYPE.2DA` shadowed pst's slot-bit matrix, so only 57 of its 1,470
real item placements could equip anywhere; `pstee` now composes the matrix),
**W24-INPT-4** (the gamepad pointer config never reached `gamepadControl`, so the stick could not move the cursor),
**W24-INPT-3** (a window drag froze over its own controls), **W24-INPT-1** (the pad cursor never followed the mouse),
**W24-GUI-1** (a CHU button frame past its cycle painted nothing, silently — now one WARNING per control, paint
unchanged), **W24-SAVE-1** (a refused save name failed silently), **W24-INPT-2** (`KeyboardKey` was not narrowed to
16 bits, so scancode-masked keys missed text input and hotkeys), **W24-SAVE-2** (a spawn point took an orientation
`sscanf` rejects), **W24-PARS-1** (`parseIds` bypassed `DataStream::ReadLine`), **W24-PARS-2** (`getFieldInt` was not
`QueryFieldSigned`), **W24-MECH-1** (a doc naming the wrong stat) and **W24-GATE-1** (found while
verifying this wave: `npm test` was red on four cases because the unsupplied-services report ansified its own
count under `FORCE_COLOR`).

Verified clean in the same wave, do not re-audit: every `chitin.key` entry of all four installs resolves once from
the source GemRB would pick (0 unresolved, 0 bad locators) and all four boot headlessly with 0 FATAL; WED→TIS,
TIS→PVRZ and MOS V2→PVRZ references miss nothing on the corpus; 1,857 keyed 2DA and 1,653 INI payloads are
field-identical to a literal transcription of upstream's readers; all 26 `dialog.tlk` hold every header/entry
invariant; `serializeAre` is record-stable on all 1,326 areas; CHU control decoding, control rectangles and
`Button.drawSelf` are pixel-exact (4,014/4,014); 14,325 controls instantiate at their authored rectangles; the
GAM round-trip reproduces `PutGame`; `InterfaceConfig`'s 58 keys/60 defaults and the 9+9 vendored table sets are
complete; the BG2:EE soaks are clean (423 areas × 200 ticks, 1,648 spells, 2,867 items, 4,735 creatures, 2,884
dialogs); and the FX/IWD/PST opcode name sets are complete.

Needs an owner decision, not a fix: whether `OverrideMaterialMap`/`smoverri.2da` should be ported (inert on the
corpus, live only for a mod); the two unported `AREImporter.cpp` catches (`:400`, `:1464`) around `makeTileProps`/
the `Map` ctor, where an area whose tile-props path throws would kill the boot instead of being logged and skipped;
the load-time cache sweep (upstream wipes `CachePath`, the port drops saved-extension entries; no observable effect
found); the soak's `hp > max` / out-of-bounds invariants being artefacts of a paused area and of bad ARE data; and
whether the shipped CHUs intend global BAM frame indices (GemRB says cycle-relative, so no change).

## 2026-12-14T15:54Z · CHU window census over the four EE installs

[Audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-ee-chu-census-2026-12-14.md) · `tools/chu-gallery.mjs` and `tools/chu-interact.mjs` over BG2:EE, BG:EE, IWD:EE and PST:EE.

EE-CHU-1 (PST:EE's default scrollbar) and EE-CHU-2 (an out-of-page MOS V2 block) are fixed and in
the [verification history](found-issues-archive.md). Verified clean, do not re-audit: every window
renders and every control is created and takes input in all four games. The "missing BAM" and
"Couldn't find MOS" lines name art absent from those installs, and upstream keeps the image-less
button too (`CHUImporter.cpp:88–93`). The "missing text strref" lines are empty TLK entries. No
row is open.

## 2026-12-14T15:16Z · Resource-parser census over the four EE installs

[Audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-ee-resource-census-2026-12-14.md) · `scripts/ee-census.mjs` over BG2:EE, BG:EE, IWD:EE and PST:EE.

EE-RES-2 (a short standalone `.EFF`), EE-RES-1 (PST:EE's `CRE V1.1`) and EE-RES-3 (an out-of-page
PVR tile) are fixed and in the [verification history](found-issues-archive.md). Also verified clean:
every PVRZ reference in the four games (audit §5). TIS and BAM refs all stay inside their pages,
IWD:EE's 77 out-of-page MOS blocks are EE-CHU-2's data, and page `0xFFFFFFFF` is IESDP's blank tile. Verified clean, do not re-audit: the 33 CRE
"round-trip mismatches" (stale bytes after a resref's NUL and trailing spaces, which GemRB's
`ReadRTrimString` drops too, `DataStream.h:36`, `:142–147`), and the two broken SPL signatures, BG:EE's
`CDDETECT` (an ITM record) and IWD:EE's `#BONECIR`, which upstream refuses as the port does
(`SPLImporter.cpp:78–84`) and nothing references. No row is open.

## 2026-12-14T10:46Z · PST:EE first boot — the classic pst profile meets EE-format data

[Game profiles](../../packages/engine-docs/mechanics/runtime/game-profiles.md) · [audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-pstee-boot-2026-12-14.md).

The owner added a PST:EE install and chose to start a `pstee` profile. Its formats are the EE
engine's (CRE V1.0, ITM V1, GAM V2.0, PVRZ, `UI.MENU`) and its CHU packs are classic PST's.
PSTEE-1 (the boot crash), PSTEE-6 (classic PST's effect numbering), PSTEE-10 (three unbound opcodes), PSTEE-11 (two ini keys), PSTEE-2/3 (commented projectl.ids rows), PSTEE-14 (GemRB's classic projectiles over PST:EE's own), PSTEE-4 (classic PST's compiled-script layout) PSTEE-5 (false action collisions, two PST:EE synonyms) PSTEE-16 (PST:EE-only actions and trigger), PSTEE-15 (PST:EE's own `.PRO` words), PSTEE-7 (the beast/quest INI feature), PSTEE-8 (no keymap) and PSTEE-20 to PSTEE-26 and PSTEE-30 (map notes, bodies, colours, New Life, the option wheel, the HUD, scroll loot) were fixed in the rounds that found them and are in the
[verification history](found-issues-archive.md). Verified clean, do not re-audit: **PSTEE-9**,
the padded `2DA      V1.0` first line of four PST:EE tables, which upstream and the port both
log as a bad signature and go on parsing (`2DAImporter.cpp:56–73`).

| id        | severity | subsystem · port location                                        | oracle cite                                                                      | finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | status          |
| --------- | -------- | ---------------------------------------------------------------- | -------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------- |
| PSTEE-18  | P4       | projectiles · `packages/engine/src/core/Projectile.js`           | IESDP `pro_v1.htm` `[PSTEE]` rows, `core/Projectile.cpp:1891–1892`               | PST:EE's `.PRO` angle-increase, curve and radius ranges (0x54–0x5b, 0x60–0x63; set in 12 of its 54 files, all with `PEF_CURVE`) are read into `psteeFields` but drive nothing. No source says how they shape a path. GemRB's only curve is the fixed magic-missile `bend`, and mapping the ranges onto it would be a guess (rule 11). The 24 rows PST:EE names without a `.PRO` still use GemRB's classic reconstructions, implicit spells included.                                                                                               | open            |
| PSTEE-17  | P4       | scripting · `packages/engine/src/core/GameScript/ActionLinks.js` | IESDP `_data/actions/{37,467,468}-pstee.yml`                                     | Residue of PSTEE-16. ShowFirstTimeHelp (one use, Morte's join dialog `DMORTE1`) is a logged no-op: IESDP leaves it undescribed and no source says which tutorial popup it opens. SetRenderable's draw-only flag is runtime state and is not saved, because no source documents the EE save field for it; every use sets and clears it within one cutscene. FollowPath is unknown for every game in IESDP, unused by PST:EE, and unbound upstream for every game, so it stays unbound.                                                              | open            |
| PSTEE-12  | P4       | effects · `packages/engine/src/data/unhardcoded/pstee.js`        | `plugins/PSTOpcodes/PSTOpcodes.cpp:24`                                           | PST:EE opcode 358 Incite Berserk Attack (one use, SPIN101) has no handler. GemRB has none even for classic PST (its 82 is bound to BG1's `SetAIScript` with a TODO), so there is nothing to port until upstream implements it; the effect logs and does nothing.                                                                                                                                                                                                                                                                                   | open            |
| PSTEE-13  | P4       | profile · `packages/engine/src/data/unhardcoded/pstee.js`        | `includes/ie_stats.h:91–129`                                                     | Under PSTStateFlags (kept on for PST's rules) GemRB reads some state bits with PST meanings (0x8000 crit protection, 0x10000000 anti-magic, …) that PST:EE's stock STATE.IDS names as BG states (HASTED, CHANTBAD, …). No shipped script tests those bits (all 26 StateChecks test 0xFC0), so only a mod script would notice.                                                                                                                                                                                                                      | open            |
| PSTEE-19  | P3       | GUI · `packages/engine/src/GUIScripts/pst/GUIJRNL.js`            | `GUIScripts/pst/GUIJRNL.py:149–218`, `plugins/GUIScript/GUIScript.cpp:5200–5201` | PST:EE's journal and bestiary have no data for the pst journal window. PST:EE keeps them in its EE Lua UI (`BGEE.LUA`: an 88-entry `bestiary` table with classic `beast.ini`'s keys, and `buildQuestsTable()`'s EE journal model) instead of `beast.ini`/`quests.ini`, so the Quests view raises "INI resource not found" as in GemRB without the file and the Beasts view is empty. Filling them needs a reader for that Lua data and the place a PST:EE save keeps its known-creature flags (`pst:GetBestiaryKnown`), which no source documents. | open            |
| PSTEE-29  | P3       | loot · PST:EE `RNDTREAS.2DA`                                     | `core/Interface.cpp:3446–3474`                                                   | Coin cells such as `10*10` and `50*1000` drop nothing. `ResolveRandomItem` reads `N*M` as M of the item named N, so it looks for an item "10". GemRB's own `override/pst/rndtreas.2da` uses the same form (`1*10`), so upstream loses the coins too. No reference says whether the pair is a range, dice or a product, so the port does not guess (rule 11).                                                                                                                                                                                       | open            |
| PSTEE-27  | P4       | GUI · PST:EE `GUIREC.CHU`                                        | `GUIScripts/pst/GUIREC.py`                                                       | PST:EE ships BG:EE's GUIREC (25 windows of 864×710), not PST's, so the pst record sheet opens as loose controls with 100+ missing-BAM lines. Its own sheet exists only in `UI.MENU`. A data gap: no CHU to draw.                                                                                                                                                                                                                                                                                                                                   | open — data gap |
| PSTEE-28  | P4       | avatars · `packages/engine/src/data/unhardcoded/pstee.js`        | `core/CharAnimations.cpp:615–641`                                                | Seven PST:EE creatures keep a wrong body: ids 0xd300 (6) and 0xd400 (`MRTGHOST`) have no classic row and floor to 0x3000, IGHEAD.                                                                                                                                                                                                                                                                                                                                                                                                                  | open            |
| DEV-PST-1 | P4       | dev entry · `packages/scenarios/src/dev-entry.js`                | n/a (host)                                                                       | `?debug=1` fails on PST:EE: the debug party holds a druid ("Cannot initialize starting XP for class id 11") and BG items.                                                                                                                                                                                                                                                                                                                                                                                                                          | open            |
| KEYMAP-1  | P5       | dispatch · `packages/engine/src/GUIScripts/GUIMG.js`, `GUIPR.js` | `GUIScript.cpp:2999`                                                             | The shared `toggleSpellWindow` and `togglePriestWindow` take the button before the facade, unlike every other toggle. The web host passes both, so play is unaffected; a host without its own binding would open neither book from the keymap.                                                                                                                                                                                                                                                                                                     | open            |

## 2026-12-15T03:05Z · Wave thirty-nine — two gates read one line past EOF

[Engine overview](../../packages/engine-docs/overview.md) · [Platform interface](platform-interface.md) · [SDL compatibility](../../packages/engine-docs/mechanics/runtime/sdl-compatibility.md).

Three findings, all fixed in the round that found them, so their rows are in the
[verification history](found-issues-archive.md) (`PHANTOM-1`, `PRIMER-1`,
`PLATSEAM-1`):

- **`PHANTOM-1`.** `text.split("\n").length` counts the empty tail after a final
  newline, so the cite gate resolved a span one line past EOF (the r2159 overrun
  shape) and every `loc` in `port-manifest*.json` was one too high. One helper now
  owns the count (`scripts/line-count.mjs`).
- **`PRIMER-1`.** `overview.md` credited `Map` with its `TileMap`'s containers and
  infopoints, followed three bare spans into the wrong file, conflated
  `ACF_OVERRIDE` with the party-AI-off cut, gave the `SC` header to the wrong
  function, and counted eleven timing modes where `Effect.h` defines twelve.
- **`PLATSEAM-1`.** `platform-interface.md` still described world drawing as
  arriving "in milestones" for work finished rounds ago; the seam surface it
  claims is now a test (`tests/integration/platform-interface.seams.test.js`).

## 2026-12-15T02:15Z · Wave thirty-three — one paragraph drifted in two directions, and seven host comments described a renderer that is not there

[Doors](../../packages/engine-docs/mechanics/world/doors.md) · [Commerce](../../packages/engine-docs/mechanics/items/commerce.md) · [Equipment effects](../../packages/engine-docs/mechanics/items/equipment-effects.md) · [Containers](../../packages/engine-docs/mechanics/world/containers.md) · [Area activation](../../packages/engine-docs/mechanics/world/area-activation.md) · [Index cells](../../packages/engine-docs/mechanics/index.md).

| id  | severity | subsystem · port location | oracle cite | finding | status |
| --- | -------- | ------------------------- | ----------- | ------- | ------ |

| id  | severity | subsystem · port location | oracle cite | finding | status |
| --- | -------- | ------------------------- | ----------- | ------- | ------ |

**The rest of the wave's 87 claims held.** `doors.md`'s 40 other spans, `commerce.md`'s pricing ladder, and five pages with no false statement at all: `item-icons-and-trade` (14 claims, store acquisition), `party-rest` (12, the `RestParty(15, 0|2, 1)` entry table), `worldmap` (9), `area-spawns` (10, `SPAWN_RANGE` 400 and the `RAND(0,99)` fail law), `rest-encounters` (8, the 228-byte record at `Map.cpp:2946`) and `inventory` (7). The 22 % rate is one paragraph's, not the pages'.

## 2026-12-15T01:10Z · The span gate's bare-span blind spot, and a data-run flake

[Span edges](../../packages/engine-docs/mechanics/verification/worked-examples.md) · [Rendering](../../packages/engine-docs/mechanics/presentation/rendering.md) · [Characters](../../packages/engine-docs/mechanics/characters/modal-states.md).

| id         | severity | subsystem · port location              | oracle cite | finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | status |
| ---------- | -------- | -------------------------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------ |
| SPANEDGE-1 | P3       | gates · `scripts/check-span-edges.mjs` | — (docs)    | The gate only bounds a span that names its file: `` `Actor.cpp:5425–5427` `` scores 1 suspect, the bare `` `:5425–5427` `` that follows the same page's earlier mention scores **0**. Three of wave 29's defects were bare ranges (a blank first line, a blank last line, a `}` at the wrong block). `.js` is also missing from the gate's extension list, so a JS-to-JS span is unjudged. Both are fixable inside the sibling attribution it already shares with `check-spec-bare-cites`, which is the reason to state it as a gate bug rather than a page bug: the pages are as right as the gate can see. **The `.js`/`.mjs` half is fixed** (wave thirty-one: the gate resolves a port cite through the sibling gate's `indexPort` and judges it like an oracle span — **25 defects in 357 newly judged spans**, all repaired, and the population went 4 965 → 5 322 spans). The head-cut half shipped too (SPANEDGE-2, [archive](found-issues-archive.md)). The bare-range half did not — the same-line and nearest-mention variants were measured at 6 all-false-positive and 96 suspects (16 % precision) respectively, so it needs a narrower rule before it can gate. | open   |

### A data-run flake that two runs did not reproduce (recorded, not fixed)

`npm run test:data` failed **one** test in each of two consecutive runs, a different one each time (`how-profile.test.js` "both profile maps select how's pack": `MovieFont` came back `STONESML` instead of `NORMAL`; then `gui-inventory.test.js` "BG2:EE stock GUIINV opens behind the top-window law": "Identify consumes the spell" saw `true`), and both pass standalone under the same `GRB_TEST_DATA=1 GRB_TEST_EE=1` flags (`how-profile` 6/6, `gui-inventory` 17/17). The suite is therefore not reproducible at 4-way concurrency on this machine: 10 813–10 814 pass, 1 fail, peak tree RSS 2.36 GiB against the 4 GiB ceiling. Recorded rather than papered over — a green run reported from a suite that does this would be a false claim — and the next step is a `--test-concurrency=1` run to separate order-dependence from load-dependence. **Attempted 2026-12-15 and abandoned as impractical:** the serial run reached **118 of 715 files in an hour with 0 failures** (the heavy real-data GUI tests dominate), which projects to roughly six hours; it was stopped rather than left as an orphan. The discriminator is therefore still open, and the cheap version of it — the two suspect files run together three times under `GRB_TEST_DATA=1` with 4-way concurrency — passed 23/23 each time.

## 2026-12-14T23:40Z · Verified clean in wave twenty-eight — the pages that tell a reader how to work

[Engine overview](../../packages/engine-docs/overview.md) · [Platform interface](platform-interface.md) · [Reference sources](../../packages/engine-docs/reference-sources.md) · [Full-port plan](plans/full-port-plan.md) · [Parity recheck plan](parity-recheck-plan.md) · [Specification plan](../../packages/engine-docs/specification-plan.md) · [Boot plan](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/plans/boot-plan.md) · [Remaining parts plan](remaining-parts-plan.md) · [Authored start plan](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/plans/authored-start-plan.md) · [CHU harness](verification/chu-window-audit-harness.md) · [Known issues](verification/known-issues.md) · [Lessons learned](verification/lessons-learned.md) · [Test zones](verification/test-zones.md) · [Docs index](../README.md).

- **The wave's structural finding: the three cite gates never scanned the engine primer.** `check-spec-cites`, `check-span-edges` and `check-spec-bare-cites` walked `mechanics/`, `verification/` and `plans/` — so `packages/engine-docs/overview.md`, the page a newcomer reads first, had 117 spans that no gate judged. A mutant proved it (`core/Interface.cpp:99999`, 98 000 lines past EOF: all three gates green with identical counts) and the audit behind the widening found **17 of those 117 spans wrong** plus 7 content errors — a 14.5 % cite error rate on the most-read page in the tree, and the first evidence this sweep has that "the gates are green" and "the page is right" are different claims.
- **What the primer got wrong.** `LoadFromArgs` is `InterfaceConfig.cpp:362`, not `:73–110`; the stat guard is `Actor.js:1901`, not `boot.js:4399` (which is `const raceName = racetext.getRowName(i)`); `oneTick` is `:1061`, `DrawWindows` `:1071`; the five-table sentence needed `1792–1798` (`dlginst` and `chase` sat outside it); `CompressSave` is one line, `:3998`; and `Actor.cpp:2740` is the two-arg `RefreshEffects` while the map calls the no-arg one at `:2890–2894`. Seven spans ended on a blank line.
- **Its content errors were laws, not letters.** The round is **not** a universal 6 s — `gametime.2da` gives IWD/IWD2 7 s and PS:T 5 s, measured from all five vendored tables and now pinned by `casting-time.rounds.test.js` (6/90, 6/90, 7/105, 7/105, 5/75); only items and spells are `ResRefRCCache`; area-proximity sounds are PRO fields rather than ARE; the priority chain omitted the CD roots; the opening pointed at a roadmap that calls itself superseded; the decision entry it named lives in the archive; and movies also go through `VLCPlayer`.
- **`platform-interface.md` described a driver contract that does not exist.** No "three renderers are byte-identical on the parity probe" result exists, and the driver does not receive one `EventMgr` through `Interface.cpp:1086–1092` (that span is `InitVideo`): `EventMgr` is a static factory and the real input pump is `PollEvents` (`SDLVideo.cpp:41–55`), returned from `Video::SwapBuffers` (`Video.cpp:145`).
- **`reference-sources.md` miscounted NearInfinity's opcodes.** 442 is the directory's `.java` count; `OpcodeNNN.java` is 440 and the other two files are `BaseOpcode`/`DefaultOpcode` (re-counted). It also named a `SaveGameMgr.cpp` that does not exist (it is `core/SaveGameMgr.h` plus `plugins/GAMImporter`) and truncated a CRE signed-block span.
- **The plan pages named symbols that never existed.** `full-port-plan.md`'s convention table gave `getInt8/16` (the readers are `DataStream.readByteSigned()`/`readWordSigned()`), `game.vars` (`InterfaceConfig.vars`), `BinaryReader` (`core/Streams/DataStream.js`) and `onDisplayString`/`onDialogEvent`/`onStoreOpen` (`displayStringCore`/`displayStringName`, `dialogHandler`, `StoreSession`) — one cell also carried a literal `|` that split the GFM row. `parity-recheck-plan.md` named five censuses of which **four have no file in the tree**, and read "(231+ rounds)" as a live count (the report says 2334).
- **`boot-plan.md` was three host states behind.** Audio is not a no-op proxy, movies are not skipped, and actors are not "marked at their ARE positions": `createSDLAudio` (`main.js:553`), `createWebMovieFactory` (`:236`) — which plays a `<video>` for `.wbm`, not the ported `BIKPlayer`/`MVEPlayer` — and `CharAnimations` on first draw. `remaining-parts-plan.md` had the same disease in eleven places: helpers it placed in `boot.js` live in `Interface.js`, movies/sounds are not deferred, §10 2b is not blocked on a 892-vs-894 byte sample, `override/pst` _is_ vendored (13 135 B, keyed at `game-sources.js:213`), and "112 deferred GUIScripts files" is 50 (bg1 24, iwd 9, demo 15, test 2).
- **`known-issues.md` accepted a string the engine cannot emit.** "LoadScript: script StartOpt is not ported" died with r1632, and its proposed replacement was not the real text either; the row now carries the actual `GUI: LoadWindow 13: window pack GUIOPT is unavailable` (`WindowManager.js:151`). Its CLI examples also named a `grb` binary that no checkout has — the `bin` field does not exist — so they are `node …/apps/cli/index.js` now, verified to print real resource names. `lessons-learned.md`'s floor parenthetical contradicted its own gate (> 2 000 files vs `modules: 500`), and `test-zones.md` had two rows split by an unescaped `|` plus an AR0706 dialogue claim its own stubs contradict.
- **`chu-window-audit-harness.md` and `docs/README.md` came through clean** (30 and 16 claims), and the harness's numbers reproduced exactly (`packs 35, windows 476, controls 4449, actions 208, errors 0, exceptions 0`), as did `areas:census` against `test-zones.md` (28/28 rows cell for cell).
- **Three silent paths closed in the tooling.** `area-census.mjs --actors` skipped a missing or refused CRE with a bare `continue`, which is why AR0602's four Goblin stubs read as "no dialogue"; each skip is now printed once with its reason. `tools/chu-live.mjs` documented neither `--area` nor `--crop`. And `check-doc-commands` cannot see a bare binary in a shell fence, which is how the phantom `grb` survived a "0 stale" verdict — that hole was **DOC-BIN-1**, closed in wave thirty-one by a shell-program arm whose allowlist was grown from the fences themselves (951 unlabelled-fence first tokens are prose, only 15 appear in `sh`-labelled fences; the row is in the [archive](found-issues-archive.md)).

## 2026-12-14T21:05Z · Verified clean in wave twenty-seven — do not re-audit these

[Conditions](../../packages/engine-docs/mechanics/characters/conditions.md) · [Feats](../../packages/engine-docs/mechanics/characters/feats.md) · [Modal states](../../packages/engine-docs/mechanics/characters/modal-states.md) · [Checklist](../../packages/engine-docs/mechanics/verification/checklist.md) · [Migration map](../../packages/engine-docs/mechanics/verification/migration-map.md) · [Opcode census](../../packages/engine-docs/mechanics/magic/opcode-census.md) · [Casting time](../../packages/engine-docs/mechanics/magic/casting-time.md) · [Spell:Cast](../../packages/engine-docs/mechanics/magic/spell-cast-opcode.md) · [Spell protection](../../packages/engine-docs/mechanics/magic/spell-protection.md) · [Spellbook and learning](../../packages/engine-docs/mechanics/magic/spellbook-and-learning.md) · [Resource archives](../../packages/engine-docs/mechanics/resources/resource-archives.md) · [SPL format](../../packages/engine-docs/mechanics/resources/spl-format.md) · [Configuration](../../packages/engine-docs/mechanics/runtime/configuration.md) · [Game profiles](../../packages/engine-docs/mechanics/runtime/game-profiles.md) · [Window drawing](../../packages/engine-docs/mechanics/interface/window-drawing.md) · [GUIScript bindings](../../packages/engine-docs/mechanics/interface/guiscript-bindings.md) · [Audio](../../packages/engine-docs/mechanics/presentation/audio.md) · [Animation stances](../../packages/engine-docs/mechanics/presentation/animation-stances.md) · [Script timers](../../packages/engine-docs/mechanics/scripting/script-timers.md) · [Worldmap](../../packages/engine-docs/mechanics/world/worldmap.md) · [Rendering](../../packages/engine-docs/mechanics/presentation/rendering.md) · [Lighting](../../packages/engine-docs/mechanics/presentation/lighting.md) · [Movies](../../packages/engine-docs/mechanics/presentation/movies.md).

- **This wave closes the mechanics sweep: the 23 pages above were the last unaudited ones, so every page under `mechanics/` has now been re-derived against the oracle at least once** (waves 9–27). 25 false statements plus one unsupported claim in 23 pages — a 6 % rate over ~430 re-derived claims — and four pages (`migration-map.md`, `spell-protection.md`, `resource-archives.md`, `lighting.md`) had none at all.
- **`conditions.md` / `modal-states.md`: the sleep state's IDS line and the turn gate were both wrong.** `0x27 State:Helpless` is `effects.ids:41` (line 39 is `0x25 SaveVsSpellsModifier`) and **all eight packs** spell it `State:Helpless`; the only `State:Sleep` in a vendored pack is `0x11d`, and only on iwd/how/iwd2. `Actor::Turn` is _receive turning_, so for a **non-undead** target the level becomes `GetPaladinLevel()` on that target and the gate is `evilcleric && level` (`Actor.cpp:5412–5414`) — undead are turned off their XP level; the page had it as "an evil cleric with a paladin level".
- **`worldmap.md`: the encounter chance is spent after the roll, not before.** `EncounterChance > RAND(0,99)` (`WorldMap.cpp:389`) means **≥ 100 always ambushes**, and the `-= 100` (`GUIScript.cpp:2893–2895`) runs on the winner, so 100 → 0 and 101 → 1 (a plain percentage afterwards). `unknown1`/`unknown2` are **not** the map width/height — no caller reads them (`MapNumber` is the positive control).
- **`rendering.md` / `movies.md`: two inverted laws.** A **keyed** palette keeps entry 0 verbatim and a **no-key** palette shades it (`startIndex = HasColorKey ? 1 : 0`, `SDLSurfaceSprite2D.cpp:168`); `movies.md` had quoted `AGENTS.md` as deferring movies when the rule says the opposite.
- **`spellbook-and-learning.md`: a meaning-inverting guard.** `HaveSpell(resref, 0)` is the ResRef overload and walks **memorizedSpells** (`Spellbook.cpp:281–301`), so "only a _known_ copy counts" was backwards.
- **`casting-time.md` / `spell-cast-opcode.md`: `DirectlyCastSpell`'s fourth argument is `keepStance`, not "instant".** The literal `true` belongs to op 146 (`FXOpcodes.cpp:4774,4779`), and the sequencer passes `false` (`:7211–7214`).
- **`checklist.md` / `opcode-census.md`: the gate list and the census split.** The "four gates" that hold citations are now six (`check-span-edges` and `check-doc-test-names` were missing), `check-spec-bare-cites` **prints** orphans instead of failing them, and nothing pinned the 76/887 intersection — `magic/opcode-census.split.test.js` does now (267 = 293 − 26 = 76 + 191).
- **`configuration.md` / `game-profiles.md`: counts that were line counts.** `path_t` relative defaults are **nine** (`InterfaceConfig.h:38–46`), `SaveAsOriginal` is an `int` and not a bool (`:99`), and the profile diff is **49 keys** of 112, not 51 (`51` is the number of differing **lines**). The archived IWD-PROF-1 row and the wave-19 entry keep their original wording per rules 7 and 18; the 49-key figure is the law and is pinned by `runtime/game-profiles.ini.test.js`.
- **A stale-comment family, swept in the same commit:** `SPLImporter.js` had four wrong spans (`GetExtHeader` is `:171–219`, not `:170–224`; the signature is `:76`; the V2 tail is `:134–136` because `:131` is the `memset`; the `×40` stride lives in **GetSpell** at `:154`), and three test headers described laws their bodies no longer pin (`audio.test.js`'s fade is `:170–178`, `worldmap.records.test.js`'s "before the roll", `spellbook-and-learning.test.js`'s "known-spell no-op").

## 2026-12-14T19:40Z · Verified clean in wave twenty-six — do not re-audit these

[Spell formats](../../packages/engine-docs/mechanics/resources/2da-format.md) · [INI format](../../packages/engine-docs/mechanics/resources/ini-format.md) · [Wild surge](../../packages/engine-docs/mechanics/magic/wild-surge.md) · [Spell disruption](../../packages/engine-docs/mechanics/magic/spell-disruption.md) · [Characters](../../packages/engine-docs/mechanics/characters/progression.md) · [Rest](../../packages/engine-docs/mechanics/world/party-rest.md) · [Dialog](../../packages/engine-docs/mechanics/scripting/dialog.md) · [Journal](../../packages/engine-docs/mechanics/scripting/journal.md).

- **`2da-format.md` and `ini-format.md`: 0 false statements across 26 re-derived claims.** The 2DA reader's signature warn-and-continue, default line, column-one `#`/`/`, `max(1, N−1)` split with the trimmed remainder, popped trailing cell, duplicates-appended and no padding all hold; every INI reader-state step holds, including `substr(1, pos−1)` with `pos == npos` and `startedSection` (not map size) driving the empty-section `pop_back`. Both now have byte-level pins (LF/CRLF/CR/mixed, cp1252 cells, the duplicate-row rule that had no pin, the four coercions).
- **`wild-surge.md` and `spell-disruption.md`: no false sentence on either page.** The surge gate `(roll <= 5 && IE_SURGEMOD) || IE_FORCESURGE`, the check arithmetic, the chaos-shield avert and the row lookup are all as written; the eight-row concentration table, `trunc(con/2) − 5`, the IWD2 formula and `GetSpellFailure`'s +100/20/50 arms match mode for mode. What both pages lacked was the _probability_ and the _slot_ — see the wave entry.
- **`party-rest.md` / `rest-encounters.md`: the caller table, the five Rest actions, the eligibility order (400 px, EA > 200), `Actor::Rest`'s detox→items→spell order, `hours<8` fatigue, `ChargeAllItems`, `hour_sec=300` and the "a partial rest charges no spells" claim all hold.** Two upstream quirks are now stated rather than fixed: `AF_NOREST` (32) is declared under a TODO in `Map.h:63` and **never read** — a BG2:EE "Resting not allowed" area is restable, oracle and port alike — and `while (RestPartyInternal(…))` has **no pass counter**, so a script that keeps answering true never terminates.
- **`dialog.md` / `journal.md`: the DLG state walk and the `DF_*`/`TR_*` reading hold, and the journal's "date is seeded, not computed" is the law** (`GUIJRNL.py:29–31`, `STARTTIME = 4500`), with PS:T the documented exception. Corrected: four `DF_*` masks the page presented as functioning (`0x080 ADDJOURNAL` and `0x4000 QUEST_GROUP` have no test site; `0x020`/`0x400` are comment-only), and six journal action names that are three handlers.
- **A compatibility-reference limitation, measured not assumed: the 2000 demo ships no `racetext`, `clsrcreq`, `hpclass`, `lunumab`, `abclsmod` or `clskills`,** and while overlays cover `clskills`/`start`, nothing covers `racetext` — so `CommonTables.Load` cannot succeed on the demo and character creation is not a demo target. BG2:EE (the parity target) ships seven _described_ races plus undescribed rows and all six tables. Pinned by `characters/character-creation.install.test.js` over four installs; the demo would need a `racetext` overlay before it could be one.

## 2026-12-14T15:20Z · Verified clean in wave twenty-three — do not re-audit these

[Tooltip and cursor](../../packages/engine-docs/mechanics/interface/interaction.md) · [Saving throws](../../packages/engine-docs/mechanics/combat/saving-throws.md) · [Weapons](../../packages/engine-docs/mechanics/combat/weapon-immunity.md) · [Area activation](../../packages/engine-docs/mechanics/world/area-activation.md) · [Effects](../../packages/engine-docs/mechanics/magic/effects.md).

- **`interaction.md` §1/§5 (tooltip, hover cursor, delay, edge flip)** — every span re-derived against `WindowManager.cpp` 478–580, `Tooltip.cpp` 47–126 and `GameControl.cpp` 1349–1490: no wrong span, no wrong number, and the delay/edge-flip/arrow/sound were already pinned. The only gap was uncited `TooltipBackground` geometry, now cited and pinned.
- **`saving-throws.md` and `weapon-immunity.md`** — the six-step gate table, the fourteen-mode op-120 table (`FXOpcodes.cpp:3929–3975`), the five flag pairs (`Item.h:30–38`, `Inventory.h:89–97`), `AdjustEnchantment`'s twelve cases (`Actor.cpp:9570–9609`) and the MR-exempt timing modes all match mode for mode.
- **`world/area-activation.md`** — `UpdateScripts`'s head/area pass/freeze (`Map.cpp:424–475`), `TickScripting`'s `Ticks % 16` law (`Scriptable.cpp:187–193`), `ForceScriptCheck`'s `>= 3` reset (`Actor.cpp:8390–8400`) and `SetVisualRange` (`Actions.cpp:3780–3800`) all hold.
- **`magic/effects.md`'s dispatch claim** — 4 515 BG2:EE SPL+ITM rows decode through the real importers, 293 distinct opcodes, and **no opcode is documented-but-unimplemented**: 322 is declined upstream (`FXOpcodes.cpp:8203`) and 446 is a BCS opcode.
- **Every live doc page is reachable** — 117 `.md` files under `docs/`, 0 unlinked from the rest of the tree, and 0 chapter tests in `packages/engine-docs/test/` that no page links. The 279 chapter tests are also non-vacuous: none is assertion-free, and the six files that skip do so on a missing install with the reason in the skip message (240 skips in a `GRB_TEST_DATA=0` run, 0 in a data run).
- **`test-zones.md`'s census table** — re-ran `GRB_DEV_GAME="<game root>" npm run areas:census` and compared **all 28 BG2:EE rows cell for cell: 0 mismatches** (the only textual difference is the full-width `｜` the page uses between AREA_TYPE bits). The page's claim holds; the _command_ it printed did not — a bare `npm run areas:census` exits 2 with "no game folder", so the page and the `AGENTS.md` doc-map row now show the runnable form.

## 2026-12-14T12:10Z · Three gaps the bg1-profile vendor step exposed

[Reference sources](../../packages/engine-docs/reference-sources.md) · [Game data tables](../../packages/engine-docs/mechanics/resources/game-data-tables.md) · [Boot order](../../packages/engine-docs/mechanics/runtime/boot-order.md).

| id  | severity | subsystem · port location | oracle cite | finding | status |
| --- | -------- | ------------------------- | ----------- | ------- | ------ |

## 2026-12-14T11:20Z · The arity gate sees two thirds of the table (ARITY-COV-1)

[Engine doc guide](README.md) · [GUIScript bindings](../../packages/engine-docs/mechanics/interface/guiscript-bindings.md).

_Every row from this round is fixed and archived — see the [verification history](found-issues-archive.md)._

## 2026-12-14T10:30Z · Plan pages name probes that cannot be run (PLANPROBE-1)

[Remaining parts plan](remaining-parts-plan.md) · [Specification plan](../../packages/engine-docs/specification-plan.md).

_Every row from this round is fixed and archived — see the [verification history](found-issues-archive.md)._

## 2026-12-14T08:40Z · Two gaps a gate sweep left open

[BCS interpreter](../../packages/engine-docs/mechanics/scripting/bcs-interpreter.md) · [Banter](../../packages/engine-docs/mechanics/scripting/banter.md) · [Spec citations](../engine/README.md).

_Every row from this round is fixed and archived — see the [verification history](found-issues-archive.md)._

## 2026-12-14T08:23Z · Universal-engine review — six subsystems, 42 findings

A six-subsystem architecture and code review read against the GemRB oracle: world runtime,
combat and magic, scripting and dialog, presentation and UI, resources and persistence, plus a
cross-cutting universality pass. One P1 (the GAM writer refuses the IWD/IWD2/GemRB layouts
upstream writes, so IWD2:EE cannot save), ten P2s (per-game identity for `iwd2ee`/`pstee`, an
inert `GameType=auto`, a bypassed `gemrb.ini` mod path, the gamepad pointer, double modal
dimming, `.bio` vs `.res`, and the two architectural risks) and no P0. Evidence, oracle spans
and pinning-test ideas: [universal-engine review](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-universal-engine-2026-12-14.md).

Fixed and disproven rows from this review moved to the [verification history](found-issues-archive.md) (UE wave, 2026-12-14): UE-RES-1, UE-PI-1, UE-PI-3, UE-RES-2, UE-WR-4, UE-PI-7, UE-HOST-1, UE-RES-6, UE-PI-5, UE-WR-1, UE-CB-1, the three reader gaps UE-RES-9–11 found while fixing UE-RES-1, and UE-SCR-3 (disproven).

| id        | severity | subsystem · port location                                                                                      | oracle cite                                                                 | finding                                                                                                                                                                                                                                                                                                                                                                                                                                               | status                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| --------- | -------- | -------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| UE-RES-3  | P2       | boot · `core/Resources/game-sources.js:109-148`                                                                | `core/Interface.cpp:347-360`, `GUIScripts/GameCheck.py:49`                  | Every `engine.lua` mode other than 0/1/2 maps to `bg2ee`, and neither vendored table has a `pstee`/`iwd2ee` key: those installs boot on BG2:EE's override and unhardcoded sets.                                                                                                                                                                                                                                                                       | open — **the silent half is fixed** (`detectGameType` now logs an unknown or missing `engine_mode`, `r2275-iwdee-profile.test.js` "UE-RES-3"); the bg2ee fallback stays, because GemRB has no profile to pick instead (`GemRB.cfg.sample.in:20–31` lists bg1, bg2, bgee, bg2ee, how, iwd, iwd2, pst, demo, test). Choosing one is an owner decision, see UE-UA-1.                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| UE-UA-1   | P2       | dispatch · `packages/engine/src/boot.js:716–721`, `packages/engine/src/core/Resources/game-sources.js:185–248` | `core/Interface.cpp:418–428`, `plugins/GUIScript/GUIScript.cpp:13220–13232` | `iwd2ee` and `pstee` have no entry in any of the four type-indexed tables or the GUI-script alias table; both resolve to BG2's engine rules _and_ BG2's windows.                                                                                                                                                                                                                                                                                      | open — **`pstee` added 2026-12-14** (owner decision, port extension like r2275's `iwdee`): `engine_mode=3` → `pstee`, classic `pst` tables and GUI scripts, `pst/clastext.2da` above the game's CLASTEXT; a real PST:EE install boots (`pstee-profile.test.js`). What is left of PST:EE is PSTEE-2–8. `iwd2ee` stays unaddressed: it is not a GemRB game type (absent from the whole oracle and from `GemRB.cfg.sample.in:20–31`) and, as far as known, not a released game, so AGENTS.md's "IWD2:EE" most likely means classic `iwd2`, which already has its full identity (UE-UA-4).                                                                                                                                                                                                                                                      |
| UE-UA-4   | P2       | tests · —                                                                                                      | n/a (port addition)                                                         | The full-engine boot path is pinned for BG2:EE only; the single IWD:EE boot test is skipped without local data and no IWD2:EE/PST:EE boot exists.                                                                                                                                                                                                                                                                                                     | open — **synthetic half fixed 2026-12-14:** `ue-ua-4-boot-matrix.test.js` boots every type GemRB documents (bg1, bg2, bgee, bg2ee, how, iwd, iwd2, pst) plus `iwdee`, asserting each type's own gemrb.ini flags, its own `unhardcoded/<type>` mount and its own GUI-script directory; classic `iwd2`/`pst` were already complete (474/474 and 304/304 vendored files, 42/42 and 21/21 GUI modules). Still open: a real-data boot per type (only BG:EE, BG2:EE, IWD:EE and now PST:EE data exist locally).                                                                                                                                                                                                                                                                                                                                   |
| UE-ARCH-1 | P2       | architecture · `packages/engine/src/boot.js:2818`                                                              | `n/a (port addition)`                                                       | `boot.js` is 8,849 lines and `bootEngine` alone ~6,100 lines with 94 nested closures and 442 optional-chained calls; no declared service contract, so a missing seam degrades silently.                                                                                                                                                                                                                                                               | open                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| UE-WR-2   | P3       | areas · `core/Game.js:469–544`                                                                                 | `core/Game.cpp:847–851`, `core/Map.cpp:1718–1728`                           | `Game.getMap(area, change=true)` re-runs `placePersistents` on a resident area and initializes PCs, where `Game.cpp:847–851` returns at the `FindMap` cache hit.                                                                                                                                                                                                                                                                                      | documented r2173 — kept as a marked port deviation (rule 25): without it an NPC sent by `fx_move_to_area` to a resident, non-current area is on no map and nothing finishes its move (`FXOpcodes.cpp:5504–5531`; no upstream loop reattaches off-map NPCs — `Game.cpp` NPC loops at :786, :1320, :1835, :1896 all skip or ignore them), so upstream loses the creature until eviction. Removing the call turns `movement-effect.test.js` "a resident destination attaches pending actors" red. The PC half of the row is inert: `placePersistents` skips any actor already on a map. Code mark `Game.js` `getMap`; [area placement](../../packages/engine-docs/mechanics/world/area-placement.md#deferred-npc-transfers)                                                                                                                    |
| UE-CB-4   | P4       | saves · `core/Scriptable/Actor.js:3363–3367`                                                                   | `Actor.cpp:3314–3319`                                                       | The 3ed save path substitutes a DC-10 save for a missing effect where `Actor.cpp:3319` asserts; the deviation is unmarked.                                                                                                                                                                                                                                                                                                                            | kept deviation, marked in the code 2026-12-25                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| UE-SCR-4  | P4       | actions · `core/GameScript/ActionLinks.js:877`, `ScriptTables.js:76`                                           | `GameScript.cpp:487–1120`                                                   | Two port-only dispatch keys (`playsoundthroughvoice`, `playdeadinterruptible`) drift an otherwise exact action table.                                                                                                                                                                                                                                                                                                                                 | kept: both are marked additions in the code; GemRB leaves action 471 unbound                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| UE-SCR-5  | P4       | ledger · —                                                                                                     | n/a (port addition)                                                         | The 150-file, 47.8k-LOC JS GUI-script layer has zero rows in any manifest, so `port-status.md` cannot state whether a GUI module is ported or verified.                                                                                                                                                                                                                                                                                               | open                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| UE-PI-4   | P3       | movies · `platform-web/src/video.js:96–131`, `apps/game/main.js:730`                                           | `core/MoviePlayer.cpp:41–94`, `plugins/VLCPlayer/VLCPlayer.cpp:28`          | The only host replaces `MoviePlayer::Play` with an `HTMLVideoElement` player and only ever requests `.wbm`; the ported VLC/MVE/BIK path is unreachable and classic cutscenes cannot play.                                                                                                                                                                                                                                                             | open                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| UE-RES-5  | P3       | caches · `core/Streams/FileCache.js:30-36`                                                                     | `core/Streams/FileCache.cpp:20-43`                                          | The in-memory `CachePath` budget is 1 GiB — the same figure as the rule-19 heap cap — and an entry larger than the budget is deliberately kept.                                                                                                                                                                                                                                                                                                       | disproven 2026-12-19 — two premises fail. (1) The figure does not compete with the rule-19 cap: the cache holds `Uint8Array` bytes, which live outside the V8 old-space that `--max-old-space-size=1024` bounds and count only against the 4 GB tree ceiling of `mem-guard.mjs` (rule 22), so heap plus a full cache stays under it. (2) On the four target installs the budget is never approached: a scan of every `.bif` under `_blobs_/` (BG:EE 115, BG2:EE 216, IWD:EE 173, PST:EE 253) found 0 not starting `BIFFV1`, so no archive is inflated into CachePath and it holds only save-game extracts (areas and stores, kilobytes each). The budget only bites for classic BIFC data (the demo's 304 MB BIF), where keeping the oversized newest entry is required: `decompressBIFC` closes then reopens it (`BIFImporter.cpp:49–61`). |
| UE-RES-7  | P3       | ledger · `plugins/CREImporter/CREImporter.js:7`, `plugins/GAMImporter/GAMImporter.js:7`                        | `plugins/CREImporter/CREImporter.cpp:452-471`                               | Generated `Readiness: 100% (verified)` headers and `filesystem-audit.md` claim blanket coverage for plugins that read 1 of 5 CRE versions and write 4 of 6 GAM versions.                                                                                                                                                                                                                                                                              | open                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| UE-UA-6   | P3       | dispatch · `game-sources.js:185`, `GameCheck.js:36–116`                                                        | `Interface.cpp:418–428`, `GUIScript.cpp:13220–13283`                        | Per-game identity is spread over six literals in `boot.js`, two in `core/` and `GameCheck.js`, with no gate asserting they agree (`pstee` appears in 1 of 6, `iwdee` in 4 of 6).                                                                                                                                                                                                                                                                      | open                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| UE-UA-9   | P4       | reporting · `docs/engine/port-status.md:9`                                                                     | n/a (port addition)                                                         | The "92.1 % structural coverage" headline excludes `GUIScripts/` (208 upstream files, 42.5k LOC), the layer that holds every per-game branch.                                                                                                                                                                                                                                                                                                         | open                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| UE-RES-12 | P3       | save · `plugins/GAMImporter/GAMImporter.js` `writableGamVersion`                                               | `plugins/GAMImporter/GAMImporter.cpp:587–590`, `:887–1022`, `:358–407`      | Upstream's GemRB (GAMEV0.0) writer is not self-consistent: `GetStoredFileSize` sizes 0x160-byte actor records but `PutActor` writes 0x308 bytes (extended PCStats, five quick items, innate/song tables, modal feats), so every CRE offset is wrong, and its reader reads a third shape. The port refuses that arm with an ERROR log instead of writing a corrupt save (recorded port deviation). Reached with `SaveAsOriginal=0` or a GAMEV0.0 save. | open — port deviation until upstream's arm is coherent                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |

## 2026-12-14T00:55Z · Wave nine — a door index, and a manifest claim wider than the code

[Doors](../../packages/engine-docs/mechanics/world/doors.md) · [CRE V2.2](../../packages/engine-docs/mechanics/resources/cre-v2-2.md).

| id     | severity | subsystem · port location                 | oracle cite        | finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | status      |
| ------ | -------- | ----------------------------------------- | ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------- |
| DOOR-2 | P4       | doors · `core/Scriptable/Door.js:316–324` | `Door.cpp:103–124` | **Disproven.** The row read `state = !closedIndex` (`Door.cpp:108`) as a bitwise complement, so `closedIndex = 2` would open on 253. `!` is the **logical** not: the open index is 0 for every nonzero `closedIndex` and 1 only for 0, and the port's `closedIndex ? 0 : 1` (`Door.js:319`) has the same truth table (0→1, 1→0, 2→0, 255→0; compiled C++17 check). The domain is 0/1 anyway: `BaseClosed = DoorClosed != 0` (`WEDImporter.cpp:251`), flipped for `REVERSE_DOOR` (`AREImporter.cpp:912–916`), stored as an `int` (`Door.h:65`, `TileMap.cpp:59`). Pinned by `packages/engine-docs/test/world/doors.overlay.test.js` (truth table incl. the closed direction), which fails against a `~closedIndex & 0xff` mutant. | `disproven` |

## 2026-12-14T06:10Z · A ranged-attack flake

[Attack resolution](../../packages/engine-docs/mechanics/combat/attack-resolution.md).

| id      | severity | subsystem · port location                                                          | oracle cite                               | finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | status |
| ------- | -------- | ---------------------------------------------------------------------------------- | ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| FLAKE-1 | P4       | verification · `packages/engine-docs/test/combat/attack-resolution.ranged.test.js` | `Actor.cpp:7367–7392,7447–7449,7473–7477` | **Signature explained; no production defect found.** The bare `undefined !== −2` is the fumble case with no `useItem` at all, so `PerformAttack` returned before the roll. Six pre-roll gates exist; the one whose fixture value reproduces the message exactly is the same-tick equality `gameTime == Timers.lastAttack` (`:7388`), which returns silently after stamping `lastAttack`. Now pinned by a dedicated case (no call at the stamped tick, a `−2` launch one tick later; mutant: dropping the equality fails only that case). 140 isolated runs since the sighting are clean (20 more, guarded, on 2026-12-14), every gate input is pinned, and `requireLaunch` dumps `used[]`, so a recurrence prints the tick and the call list; `requireLaunch` now prints the fixture's `useItem`/`reset` calls whenever no launch is recorded, so the next sighting carries its own evidence. Keep open as an observation until such a run exists. | open   |

## 2026-12-14T04:40Z · BCS records

[Specification](../../packages/engine-docs/mechanics/scripting/bcs-interpreter.md).

_Every row from this round is fixed and archived — see the [verification history](found-issues-archive.md)._

## 2026-12-14T03:20Z · Spawns and the SDL proxy

[Specification](../../packages/engine-docs/mechanics/world/area-spawns.md) · [SDL compatibility](../../packages/engine-docs/mechanics/runtime/sdl-compatibility.md).

_Every row from this round is fixed and archived — see the [verification history](found-issues-archive.md)._

## 2026-12-14T02:40Z · Chargen

[Specification](../../packages/engine-docs/mechanics/characters/character-creation.md). The feats finding from this pass is fixed and archived.

_Every row from this round is fixed and archived — see the [verification history](found-issues-archive.md)._

## 2026-12-14T01:10Z · Inventory, commerce, configuration and boot order

[Specification](../../packages/engine-docs/mechanics/items/inventory.md) · [Commerce](../../packages/engine-docs/mechanics/items/commerce.md) · [Configuration](../../packages/engine-docs/mechanics/runtime/configuration.md) · [Boot order](../../packages/engine-docs/mechanics/runtime/boot-order.md).

_Every row from this round is fixed and archived — see the [verification history](found-issues-archive.md)._

## 2026-12-13T22:40Z · Party rest and door state

[Specification](../../packages/engine-docs/mechanics/world/party-rest.md) · [Doors](../../packages/engine-docs/mechanics/world/doors.md#9-who-can-change-a-doors-state--there-is-no-doortrigger-auto-close).

_Every row from this round is fixed and archived — see the [verification history](found-issues-archive.md)._

## 2026-12-13T22:05Z · Modal state machine

[Specification](../../packages/engine-docs/mechanics/characters/modal-states.md).

_Every row from this round is fixed and archived — see the [verification history](found-issues-archive.md)._

## 2026-12-13T16:05Z · Ranked object selection

[Audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-object-selection-2026-12-13.md) · [Reproduction vectors](../../packages/engine-docs/mechanics/scripting/object-selectors.md#ranked-selectors)

_Every row from this round is fixed and archived — see the [verification history](found-issues-archive.md)._

## 2026-12-13T15:50Z · Party banter and boredom

[Audit and reproduction cases](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-banter-2026-12-13.md).

| id     | severity       | subsystem · port location                  | oracle cite                    | finding                                                                                                                                                                                                                                                                                           | status |
| ------ | -------------- | ------------------------------------------ | ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| BANT-3 | P4 (deviation) | party · `core/Game.js:1728–1730,1833–1838` | `Game.cpp:2521–2523,2556–2560` | **Deliberate deviation.** Previous speakers live on each Game instead of a function-`static`, so a new Game starts with empty history; only two Games in one process can observe the difference and the port's form is the safer one. No fix recommended — `decisions.md` (2026-12-14) tracks it. | open   |

## 2026-12-13T09:35Z · Script variable comparisons

[Audit and reproduction cases](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-script-variables-2026-12-13.md).

_Every row from this round is fixed and archived — see the [verification history](found-issues-archive.md)._

## 2026-12-13T04:29Z · Clock boundaries

[Audit and reproduction cases](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-clocks-2026-12-13.md).

| id    | severity | subsystem | port location       | oracle cite                     | finding                                                                                                                                                                                                                                                                                                                                                            | status     |
| ----- | -------- | --------- | ------------------- | ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------- |
| CLK-4 | P3       | boot      | `boot.js:3085–3099` | `Interface.cpp:619–624,896–901` | Stands as an accepted deviation. Upstream aborts startup; the port warns and substitutes the vendored BG2 struct, which carries BG2's numbers for any profile (PST's round is 5 s → 75 ticks) and is only reachable when the vendored table is unmounted. `runtime/clocks.md` §Ruleset time states it; the deviation is recorded in `decisions.md` with this date. | documented |

## 2026-12-13T04:20Z · Random stream portability

[Native and port comparison](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-random-stream-2026-12-13.md).

| id    | severity | subsystem | port location         | oracle cite   | finding                                                                                                                                                                                                                                                                                                                                                                                            | status     |
| ----- | -------- | --------- | --------------------- | ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- |
| RNG-1 | P4       | replay    | `core/RNG.js:117–132` | `RNG.h:38–58` | Answered, no code change. No compiled or native RNG target exists in the repo — all of `packages/*` and `apps/*` are JavaScript — so the libc++ 220106 probe is recorded evidence, not a target. The d20 mapping is one documented decision (equal-width buckets plus high-tail rejection, libstdc++'s algorithm), and `runtime/random-draws.md` now states that next to the replay-record recipe. | documented |

## 2026-12-13T04:16Z · Profiles and resting

[Audit and probes](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-profiles-and-rest-2026-12-13.md). The guarded cases need review before any parity change.

| id     | severity | subsystem | port location                          | oracle cite                 | finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | status     |
| ------ | -------- | --------- | -------------------------------------- | --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- |
| PRST-2 | P3       | ARE       | `plugins/AREImporter/AREFormat.js:903` | `AREImporter.cpp:1525–1526` | Stands as a documented divergence, now measured. R=0 makes upstream seek to **file offset 32** — the bg1 area-connection block the header reader skips (`AREImporter.cpp:288`) — and decode it, so `CreatureNum`/`Enabled`/`Maximum` come from file offsets 152/166/164; the port answers `null`. All 17 zero-pointer areas decode `Enabled = 0` and `Maximum = 0`, so `Map.cpp:2946` short-circuits before the chance roll and upstream only advances time — behaviourally the port's `null`. Census 2026-12-14: 17 of 520 BG:EE, 0 of 423 BG2:EE, 0 of 173 IWD:EE. Pinned by `packages/engine-docs/test/world/rest-encounters.records.test.js`. | documented |
| PRST-6 | P4       | recovery  | `core/Scriptable/Actor.js:1661–1663`   | `Actor.cpp:9322–9328`       | Stands as a defensive divergence, now pinned. Upstream divides by `min(100, cell)` unguarded (`Actor.cpp:9322–9328`), so rate 0 is a division by zero and a negative rate raises intoxication; the port guards `rate > 0` and uses 25/hour. Pinned by `packages/engine-docs/test/world/party-rest.intox.test.js`: rate 12 → 25/h, rate 40 → 7, the 100 clamp, the missing-table path, the unsigned wrap of an oversize detox, the ≥8 h reset, and a canary for the nonpositive branch.                                                                                                                                                            | documented |

## 2026-12-12T22:16Z · Table reader boundaries

[Audit and reproduction cases](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-table-readers-2026-12-13.md). The IDS result revisits W17-S4-03 with the full stream path.

| id     | severity | port location                                            | oracle cite                                                     | finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | status                                                              |
| ------ | -------- | -------------------------------------------------------- | --------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| TBLR-4 | P4       | resources · `plugins/2DAImporter/2DAImporter.js:304–326` | `2DAImporter.cpp:23–34,49–52`, `Streams/DataStream.cpp:112–116` | At end of stream `ReadLine` returns an error **before** clearing the caller's buffer, so a table truncated before its column line takes its labels from the line before (the default line, or the signature itself). Such a file has **no data rows** — the column line is the third accepted line — so upstream's borrowed labels change only `GetColNamesCount()`/`GetColumnName(0)`. The port substitutes `""`. Census 2026-12-14: **0 of 1 951** payloads lack a column line and **0** have a blank one (240 demo / 604 BG·EE / 611 BG2·EE / 496 IWD·EE), which is also why TBLR-3's wrapped limit is unreachable. **Decision: keep the substitution, do not refuse** — GemRB loads such a table and a label-less table is still addressable by index; the port addition still owed is a warning on that path (rule 12). Pinned by `packages/engine-docs/test/resources/2da-format.tables.test.js`; the counts by `2da-format.census.test.js`. | kept deviation; the warning it still owed is there since 2026-12-25 |

## 2026-12-12T03:10Z · IWD:EE start menu and chargen walk (r2301)

See the [audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-iwdee-chargen-2026-12-12.md). IWE-6 (chargen portraits, r2301) and IWE-9
(hidden Shaman class button, r2302) are fixed and [archived](found-issues-archive.md). IWE-5 is disproven (archived).

| id    | severity | subsystem | port location               | oracle cite                                          | finding                                                                                                                                                                                                                                                                                                                                                                                                     | status                |
| ----- | -------- | --------- | --------------------------- | ---------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------- |
| IWE-7 | P2       | party UI  | `data/unhardcoded/iwdee.js` | `GUIPortraitCommon.py:276–279`, `Button.cpp:603–608` | IWD:EE ships only `L` (420×660) and `M` (169×266) portraits, no `S`. `SmallPortrait` = row + `S` names a missing BMP, so the party bar shows the empty portrait. `M` would downscale to fit, but the oracle has no IWD:EE profile to say which suffix to use. Measured 2026-12-14: 22 of 33 `iwd/pictures.2da` rows resolve `L`, 22 resolve `M`, **0** resolve `S`; `DFF_L` is 420×660 and `DFF_M` 169×266. | open (owner decision) |

## 2026-12-11T09:55Z · IWD:EE UI and area boot audit

See the [IWD:EE UI and area audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-iwdee-ui-areas-2026-12-11.md). Verified clean: CHU scrollbar import and `ScrollBar::Init` widening, the `View::Draw` clip, and boots of eight IWD:EE areas (AR1016, AR2102, AR6001, AR1105, AR3600, AR9105, AR1001, AR5302). IWE-1 is fixed and IWE-3 disproven in r2275 (both [archived](found-issues-archive.md)).

| id  | severity | subsystem | port location | oracle cite | finding | status |
| --- | -------- | --------- | ------------- | ----------- | ------- | ------ |

## 2026-12-08T21:40Z · review round 20 — what the behavioural pass left open: the record understates the engine (R20-TEST-03/-04 only; R20-DOC-01 closed r2211, R20-DOC-02…-06 in r2212–r2213, R20-TEST-01/-02/-05 in r2210)

Round 20 (`audit-review-2026-12-08.md`) ran the gates, every permanent soak against a retail BG2:EE
install, the real host in a browser, and seven slice audits. Its fixed rows are in
[the archive](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/found-issues-archive.md#2026-12-08--r2208--review-round-20-four-seams-a-player-could-feel-and-the-records-own-numbers).
What stays open is **documentation and pins**, not behaviour: the pages that describe the port are
written against a tree that no longer exists, and several tests pin a shape rather than the law.

| Id          | Severity | Port location                                               | Oracle                            | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | Status     |
| ----------- | -------- | ----------------------------------------------------------- | --------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- |
| R20-TEST-03 | P3       | `packages/engine/test/gui-item-description.test.js:146–150` | `GUIScript.cpp:10351,10373–10380` | **Instance fixed, production half now gated.** The fake's `GetAbilityBonus` takes `(stat, column, value)` — the script-facing prototype, since `gs` is injected by `GET_GAME()` (`GUIScript.cpp:10373–10380`) and the port binds `(gs, stat, column, value, ex = 0)` (`GUIScript.js:4428`). What the row actually lacked was an instrument, and the instrument now exists: `scripts/check-script-call-arity.mjs` reads the binding table (175 entries) and every `svc.<Name>(…)` call site under `GUIScripts/` (1269), reporting any call that passes more arguments than its binding declares — the mutation `GetAbilityBonus: (gs, stat, column, value)` flags `GUIRECCommon.js:689`, the four-argument extended-strength path. What stays open is the half a static scan cannot see: a **test double's** arity, because a `.test.js` fake is built at run time; the fixture in the row's own file still takes three parameters and would drop `ex` silently. | documented |

### Verified clean in this round (one line each, so a later round need not re-audit)

- **Combat**: THAC0 composition, AC composition (plate → deflection −9, shield → −1, DEX cap), APR/`InitRound` incl. haste doubling and the true-zero exemption, `BAB2APR` truncation, STR/crit damage, five saves + Luck at the boundary, resistances (100/150/−50 %, signed CRE bytes, `DAMAGE_MAGIC` → stat 73), death/REALLYDIED/chunking/resurrect — probes p7–p30, 53 tests green.
- **Magic**: the wave-19 `SpecialSpell.AreaTarget` fix holds at both click-to-cast gates on real `splspec.2da` (32 on `SPWI207`, 1 on `SPWI110`); casting window (9-tick countdown, delivery, depletion, damage disruption); memorisation ceiling; **354** opcodes bound on BG2:EE with 0 without a handler and all 42 `ctx` seams supplied before the snapshot.
- **Inventory/commerce**: real SHOP05 price chain (derived 125 = quoted 125; 5 000 → 4 875 buy, 20 gp → 4 895 resale), `Store.js` line-for-line vs `Store.cpp:50–347`, 47 containers, stack caps, class gating, ranged equip (`Equipped = −24`), identify's absolute-total charge, steal's `skill <= difficulty`, the W19-S4-07 deposit seam.
- **Progression**: Imoen10 dialogue tree (19 752; options 19 753/19 754/19 756; 11 transitions; JoinParty; `DF_IN_DIALOG` cleared; 2 journal entries), `J` → real `GUIJRNL:2`, a player note via `GUIJRNL:9`, XP share 1 001 → 333×3 and the 8 000 000 cap, a real Imoen level-up (dual-detected from her own `MC_FLAGS 0x400040`), paladin fall + reputation round trip.
- **Exploration/persistence**: door + container + area locals + explored bitmap + journal + XP + gold survive save → reboot → campaign-menu-load (Door01 65, Door02 66, chest 7, gold 4 321), travel region AR0602 → AR0601 with the −32 px entrance band, light-level truncation 5/5 vs C++.
- **UI**: gallery 476/476 records, 0 engine errors; interact 4 449/4 449 controls, 0 exceptions (the 2 910 unconsumed `MouseUp` are upstream law, `WindowManager.cpp:409–417`); `chu:live` panels for HUD, inventory, records, journal, mage, priest, map, options + sub-pages, store, item description, kit, dual-class, level-up (98 controls, 26 bound), load/save, dialogue.
- **Text**: `StringSize`/`StringSizeWidth` vs a literal oracle transcription on the real BG2:EE `NORMAL` metrics (10 strings × 10 widths × 8 caps, 0 mismatches); `TextSpan::LayoutForPointInRegion` 6 texts × 4 widths exact; GUIJRNL 3 lines × 13 px; message-log AutoScroll `offset.y = −460 = −(520−60)`.
- **GUIScript facade (post-fix probe, `grb-tmp/probe-svc-bindings.mjs`)**: the five bindings the round switched to all resolve on the real `guiScriptSvc()` and change state — `GetAbilityBonus(IE_INT,1,18)` = **9**, `(IE_INT,2,18)` = **18** off `intmod`, `SetModalState(pc,4)` → `Modal { State: 4, Spell: 'TURN' }`, `ClearActions` → 0, `RestParty(18,1,0)` → the game's refusal dict. No seam is a silent no-op.

## 2026-12-07 · r1963 — the V2.2 CRE tail: GemRB and NearInfinity disagree by two bytes

Recorded while writing [`mechanics/resources/cre-v2-2.md`](../../packages/engine-docs/mechanics/resources/cre-v2-2.md), before any V2.2 reader exists. It is a
**source contest**, not a port bug yet: the two references describe the IWD2 creature record's tail at
different offsets, and the third reference is silent.

| CR-1 | P3 (blocks 2b) | `packages/engine-docs/mechanics/resources/cre-v2-2.md` §4 | `CREImporter.cpp:1599–1602` vs `NearInfinity: src/org/infinity/resource/cre/CreResource.java:1386–1395` | **Disproven — there is no two-byte drift.** `GetActorIWD2` reads exactly one `u16` between the 746-based 15-byte block and the skill points (`:1600`), so EA lands at **892**: NI prints `Unknown(746,15)`, fields at 761–764, `Unknown(765,2)`, skills 767, `Unknown(768,124)`, EA 892, the five OBJECT.IDS bytes at 898–902, alignment 903, ids 904/906, script name 908, class/mask 940/942, unknown 944, sections 946. Summing the oracle's own statements from byte 60 reproduces every one of those, so the "second `u16`" premise was false and no IWD2 sample was ever needed (the row had blocked 2b on data that `_blobs_` may not hold). | `disproven` |

## 2026-12-06 · r1821 — GameControl.cpp closes: one unwired seam, four stale spans (fixed)

Phase-1 item 1.7 ([audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-gamecontrol-2026-12-06.md) §5). 96 rows, **0 flags, 0 unresolved, 1
folded**; depth 65.8 % of the file's 66.5 % ceiling (1950 body LOC of 2931), i.e. 98.9 % of reachable.
GC-1/GC-2 moved to the archive; CIT-1 is the new open class.

| id    | Sev              | Port                 | Finding                                       | Status                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| ----- | ---------------- | -------------------- | --------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| CIT-1 | P4 (measurement) | every audited `.cpp` | `scripts/port-depth.mjs --all --cite-outside` | Doc cites that overlap none of the upstream spans their JS body claims: **398 in 25 files** (Interface **193**, FXMgr… see the per-file run), up from 369 in 26. The backlog is being **moved**, not only closed: Interface grew from 157 while the smaller files were triaged. Per-file: Interface 193, FXOpcodes 58, Actor 54, EffectQueue 24, Map 16, Inventory 13, Game 10, GameScript 7, GameControl 6, IWDOpcodes 4 (down from 30). Each overlap-free cite is a question, not a verdict: a sub-rule cite or a seam borrowing a law is legitimate. **Tool trap:** bare `--cite-outside` with no file selects `ROUND_A_FILES` (3 of the 25) and prints a bare total (125/3) that reads like the whole tree — always pass `--all`. Re-measured 2026-12-14: 398 in 25 files, per-file counts unchanged. | open |

## 2026-12-16T08:40Z · Round 11 — the journal a load orphaned (JRNL-STALE-1)

Report: [`audit-round11-journal-dialog-2026-12-16.md`](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-round11-journal-dialog-2026-12-16.md).
The journal/quest/dialog-state sweep (59 transcribed checks; mutation core 27/27, bindings + GAM
round trip 32/32) found one P1: after any load, quest text went into an orphaned `Journal`, because
`Game#reset()` builds a new one while the script runtime and the dialog handler captured the old
object at boot. Both now resolve `core->GetGame()->journal` per use (fixed r2100, moved to the
archive). Its small sibling (the projection's signed `Text`/`GameTime`) went with it. The window's
sort-caption hide stays as a recorded deviation.

| id             | Sev | Port location                   | Oracle cite          | Finding                                                                                                                                                                                                                                                                                                             | Status                    |
| -------------- | --- | ------------------------------- | -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------- |
| JRNL-SORTCAP-1 | P4  | `GUIScripts/GUIJRNL.js:245–251` | `GUIJRNL.py:206–211` | The port hides control `0x1000000a` when it shares a rect with control 5, and the shipped `GUIJRNL.CHU` puts both at `{321,95}`, so the sort caption never draws where upstream overprints it. Test-pinned in `packages/host/test/hud-entergame.test.js`; the deviation now has its `decisions.md` entry (rule 25). | open (recorded deviation) |

## 2026-12-16T07:10Z · Round 10 — progression, rest, healing and fatigue

Reports: [`audit-round10-progression-rest-2026-12-16.md`](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-round10-progression-rest-2026-12-16.md).
Two read-only sweeps; the counts that came back clean are listed there (117 progression vectors,
118 rest assertions). One P4 was real and is fixed (R-02, moved to the archive). The reported
"rest skips living members when anyone but the last is dead" was filed as R-01 and folded into REST-1. Upstream has
since corrected its `GetPC(i, true)`, and the port follows (LIVING-1, archived with REST-1).

| id    | Sev | Port location                                                                   | Oracle cite   | Finding                                                                                                                                                                                | Status             |
| ----- | --- | ------------------------------------------------------------------------------- | ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------ |
| PRG-3 | P3  | `core/CharGen.js:765,840,860,1008` and `GUIScripts/LUCommon.js:175,247,283,316` | `LUCommon.py` | One oracle law with two live homes: level-up calls the core copy, chargen the GUI copy. Numeric divergence disproven over 16 `Setup*` vectors, but rules 4/11 want one canonical home. | open (duplication) |

## 2026-12-16T06:10Z · Round 9 — the melee round: swing → HP loss

Report: [`audit-round9-combat-rounds-2026-12-16.md`](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-round9-combat-rounds-2026-12-16.md).
The whole path from `PerformAttack` to `Die()` read against the oracle, with seven probes; the clean
areas carry counts there (5213 tick comparisons, 1404 resistance vectors, 256/256 `maximum_values`,
15/15 hit-law arms). **One P1 was found and fixed** (M-12, a signed damage bonus — moved to the
archive); the family sweep of every `+= getStat(…)` accumulator in `Actor.js` closed 11 sites: 9
clean, 2 were M-12.

| id   | Sev | Port location                                                               | Oracle cite                                                        | Finding                                                                                                                                                                                                                                                                                                                                                                                                               | Status                                                                                                                         |
| ---- | --- | --------------------------------------------------------------------------- | ------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| M-13 | P4  | `core/Scriptable/Actor.js:6298` (`displayCombatFeedback`), guard at `:6227` | `Actor.cpp:4583` — `DisplayCombatFeedback(unsigned int damage, …)` | The oracle's first parameter is `unsigned int`, so a negative `damage` prints as a huge positive; the port compares it signed and prints nothing. The port is the "sane" side, which rule 11 still says to reproduce — but reachability is unproven: the `>100 %` resistance heal sets `resisted = DR_IMMUNE`, an arm both sides skip, so no shipped path hands this function a negative value with `resisted === 0`. | open (suspect) — add the `damage = damage >>> 0` cast only with a reachability proof; otherwise record it as a known deviation |

## 2026-12-16T05:05Z · Round 9 — doors, area transitions and travel

Report: [`audit-round9-doors-travel-2026-12-16.md`](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-round9-doors-travel-2026-12-16.md).
261 probe comparisons (each against a transcription of the C++ body, never against the port's own
constants), 6 oracle bodies per law plus 19 read line by line; **1 mismatch** (WALK-1), fixed in r2098
and moved to [`found-issues-archive.md`](found-issues-archive.md) with its pin.

| id     | Sev | Port location                                     | Oracle cite                     | Finding                                                                                                                                                                                                                                                                                       | Status                                                                                                                   |
| ------ | --- | ------------------------------------------------- | ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| WALK-2 | P4  | `core/Map.js` `moveBetweenAreasCore` / `noActors` | `Map.cpp:266–278` vs `:335–354` | The marked port addition returns at `noActors()` before the `CT_GO_CLOSER` block, skipping the oracle's two unconditional side effects there (`WorldMapArea = FindNearestEntry(...)` and the travel autosave). Disclosed in code, but had no `decisions.md` entry and no ledger row (rule 7). | open — recorded here and in `decisions.md`; the faithful form needs an autosave seam on a path no shipped script reaches |

## 2026-12-16T01:45Z · Round 8 — projectiles and the spell picker (r2095)

Two read-only audits, both run against the oracle with probes: `core/Projectile*` + the
`.pro` decode + the presentation chain (63/63 non-ctor `Projectile::` members have a
same-named port method; 900 `.pro` records over four installs, 0 parse failures), and
`core/Spellbook.js` + the spell-selection UI (44 probe assertions, 0 mismatches; the
real `GUICG.chu` parsed and window 7 instantiated read-only on BG2:EE). Report:
[`audit-round8-spellbook-projectiles-2026-12-16.md`](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-round8-spellbook-projectiles-2026-12-16.md).

| id  | Sev | Port location | Oracle cite | Finding | Status |
| --- | --- | ------------- | ----------- | ------- | ------ |

### Verified clean in this round (one line each, so a later round need not re-audit)

- `core/Projectile.js` travel/arrival/AoE/hit-test chains (588 + 238 + 113 oracle lines read line by line): target order, caster exclusion, radius `/16` (+ wall `/8`), save/SR hand-off, caster-death and target-left-area paths — no divergence. Disproven with measurements: `createLight`'s missing `uint8_t` narrowing (`lightZ > 255: 0` of 900), `spawnFragments`' grid (`0` zero/negative `tileCoord`; all 73 `APF_TILED` rows have `fragProjIdx = 0`), `type`/`maxCycle` narrowings (`projectl.ids` caps at `0x1fff`), `hasBeenHitRecently`'s dropped threshold (arithmetically identical), `getSmokeAnim`'s upstream `&= PTF_SMOKE` (ported verbatim + recorded), `queueNonEmpty`, `copyProjectile`'s ctor field list, `spawnChild`'s merged FILL blocks.
- `core/Spellbook.js` + `Actor::LearnSpell` + the scribing helpers: 44 probe assertions over 10 groups (slot arithmetic and ieWord wrap, memorize caps, BonusSpells/ClearBonus, DepleteSpell/DepleteLevel, FindUnchargedSpell, the three count overloads, spellinfo indices, LearnSpell level maths, CountSpells) — 0 mismatches; `GetMemorizedSpellsCount(resref, …)` correctly absent (no caller in GemRB).

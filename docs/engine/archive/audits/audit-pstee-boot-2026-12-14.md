# PST:EE first boot — audit, 2026-12-14

The owner added a local Planescape: Torment: Enhanced Edition install
(`_blobs_/Planescape Torment Enhanced Edition`, gitignored, AGENTS.md rule 2) and chose to start
a `pstee` profile. This report records what the data is and what a real-data boot found,
before the fixes (AGENTS.md rule 20). Rows are in [`found-issues.md`](../../found-issues.md)
as PSTEE-1 to PSTEE-9.

## What GemRB offers

- No PST:EE game type: `GemRB.cfg.sample.in:20–31` lists none. `GameCheck.IsPSTEE`
  (`GameCheck.py:48–49`) tests for `pstee` and is folded into `IsAnyEE` (`:51–52`), but there
  is no `unhardcoded/pstee`, `override/pstee` or `GUIScripts/pstee`. GUIScript.cpp:13227–13233
  would put a nonexistent `GUIScripts/pstee` on the module path.
- Scattered notes only: `InventoryCommon.py:99` (an armour-swap strref), `IniSpawn.cpp:414`,
  `Map.h:61`, `Item.h:46`, `Spell.cpp:225`, `PSTOpcodes.cpp:758` ("PST:EE also exploded this
  into separate opcodes"), and `MaxFXOpcode = 367 ; 383 in pstee` in the bg2ee and bgee
  `gemrb.ini` files (line 64).

## What the install is

`engine.lua` lines 1–2: `engine_name="Planescape Torment - Enhanced Edition"`,
`engine_mode=3`. `chitin.key` has 250 BIFs and 14 587 resources. The **formats are the EE
engine's, while the content is PST's**:

| Resource | PST:EE signature (sample)                    | Classic PST |
| -------- | -------------------------------------------- | ----------- |
| CRE      | `CRE V1.0` (398 of 400), 2 `CRE V1.1`        | `CRE V1.2`  |
| ITM      | `ITM V1  ` (400 of 400)                      | `ITM V1.1`  |
| GAM      | `GAMEV2.0` and one `GAMEV1.1`                | `GAMEV1.1`  |
| BAM, MOS | V1 and V2 (`PVRZ` 1 676 pages)               | V1          |
| ARE, STO | `AREAV1.0`, `STORV1.1`                       | same        |
| WED      | `WED V1.3`                                   | same        |
| UI       | `UI.MENU`, 19 LUA (incl. `PSTEE`), 40 GLSL   | none        |
| CHU      | 18 packs with the classic PST window layouts | same        |

The 18 CHU packs (`GUIINV`, `GUIWORLD` with windows 1234 and 5678, `GUIMA`, `GUIKEYS`, …) carry
PST's 640×480 windows and its 91×73 portrait bars. Only GUIREC has 864×710 / 1024×768 windows.
GemRB's `GUIScripts/pst` load these packs, so `pstee` runs the pst scripts.

## Real-data boot findings

Boot probe: `bootEngine` with the install, `gameType` `pst`, then `pstee`.

| Id      | Severity | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | Status this round                                           |
| ------- | -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| PSTEE-1 | P1       | Boot crash in `initActorTables`. PST:EE's own CLASTEXT.2da shadows `pst/clastext.2da` (unhardcoded mounts after the game data, `Interface.cpp:418–422`). Its default is `-1`, so the pst classes BARD, PALADIN, FIGHTER_CLERIC and FIGHTER_MAGE_THIEF read CLASSID `0xFFFFFFFF` (`globals.h:194–205`) and index `levelStats[0xFFFFFFFE]` (`Actor.cpp:1986–1995`; upstream reads out of bounds). Its LOWER/MIXED cells are also swapped against the table the pst scripts print (`GUIINV.py:191–195`). | fixed: `pst/clastext.2da` mounted in the pstee override set |
| PSTEE-2 | P2       | PST:EE's `projectl.ids` puts `// comment` tails on its rows (`23  spwi101  // chromatic orb …`). `IDSImporter::Open` keeps everything after the first space (`IDSImporter.cpp:26–33`), so 40+ projectiles resolve to names like `SPWI101  // CHROMATIC…`. Upstream's `ResRef()` would truncate that to `spwi101 ` with its trailing space and miss as well.                                                                                                                                           | open                                                        |
| PSTEE-3 | P4       | The port's `ProjectileServer.addSymbols` stores the whole IDS string as `resname`. Upstream converts it to an 8-character `ResRef` (`ProjectileServer.cpp:215–225`, `CString.h:95–106`). Classic data never has a longer name, so this is invisible there.                                                                                                                                                                                                                                            | open                                                        |
| PSTEE-4 | P2       | 178 × `Got confused parsing object line` while compiling scripts: PST:EE's BCS object lines carry the EE field count, and the pst `gemrb.ini` profile expects classic PST's.                                                                                                                                                                                                                                                                                                                          | open                                                        |
| PSTEE-5 | P2       | PST:EE's `action.ids`/`trigger.ids` name EE actions and triggers the pst profile does not bind (`followpath`, `setportalcursor`, `startcutscenepst`, `setrenderable`, `nearsavedlocationpst`, `partyscriptsactive`, …), plus four `is in collision` duplicates.                                                                                                                                                                                                                                       | open                                                        |
| PSTEE-6 | P2       | Formats: CRE V1.0, ITM V1 and GAM V2.0 under PST rules. The pst `gemrb.ini` flags that change parsing or state semantics (HasKaputz, PST state flags, opcode numbering — `MaxFXOpcode` 383 per the bg2ee ini note, `PSTOpcodes.cpp:758`) are unverified against this data.                                                                                                                                                                                                                            | open                                                        |
| PSTEE-7 | P3       | No `beast.ini` or `quests.ini` at the install root (`Interface.cpp:589–600` logs "Failed to load beast/quest definitions"). PST:EE keeps the bestiary and journal data elsewhere (its LUA UI).                                                                                                                                                                                                                                                                                                        | open                                                        |
| PSTEE-8 | P3       | No `keymap.ini` ("Failed to initialize keymaps") and no `QSLOTS.2DA`.                                                                                                                                                                                                                                                                                                                                                                                                                                 | open                                                        |
| PSTEE-9 | P4       | `Bad signature` for CLASTEXT, NUMWSLOT, CLSWPBON and WEAPPROF: their first line is `2DA` padded with spaces before `V1.0`. Upstream logs the same and goes on parsing ("Complaining, but not ignoring"); so does the port.                                                                                                                                                                                                                                                                            | verified clean (no change)                                  |

## Decisions this round

- `engine_mode = 3` selects `pstee` (decisions.md 2026-12-14).
- `pstee` = classic `pst` unhardcoded set; override = `pst/clastext.2da` only (none of
  override/pst's seven classic data patches, which would sit above PST:EE's remastered files);
  GUI scripts = `pst`; `IsPST` answers true for `pstee`, as `IsBG2EE` does for `iwdee` (r2275),
  and `IsPSTEE` stays the EE-only test.
- PSTEE-2 to PSTEE-8 are the follow-up rounds; PSTEE-6 decides how much of classic PST's
  gemrb.ini survives.

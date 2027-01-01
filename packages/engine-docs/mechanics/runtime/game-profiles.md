# Game profiles, detection and expansion checks

[Executable tests](../../test/runtime/game-profiles.test.js) · [Installation census](../../test/runtime/game-profiles.install.test.js) · [INI census](../../test/runtime/game-profiles.ini.test.js) · [Specification](../index.md) · [Corrections for one game](per-game-corrections.md) · [Configuration](configuration.md) · [Game features](game-features.md) · [Boot sequence](boot-order.md) · [Resource lookup](../resources/resource-archives.md)

**Question.** Given a configuration, an installation and available resources, which behavior should run? Preserve four independent answers. A game can share another game's window layout while loading its own tables and campaign.

| Value          | Owner and lifetime                                                 | Consumers                                                     |
| -------------- | ------------------------------------------------------------------ | ------------------------------------------------------------- |
| GameType       | Configuration string selected for this boot                        | Directory overlays, game-specific tables, capability defaults |
| GameProfile    | User-data directory name resolved for the installation             | Profile overrides and user files                              |
| GUI directory  | Alias derived from GameType                                        | Module lookup before generic scripts                          |
| Campaign state | Resource availability plus game variables at the time of the query | Expansion menu, campaign selection, story branches            |

Use the internal names literally. `bgee` means the first Baldur's Gate Enhanced Edition. `how` is the Heart of Winter profile for IWD. `iwdee` is the port's Icewind Dale Enhanced Edition extension, and `pstee` its Planescape: Torment Enhanced Edition one. `iwd2` is a separate ruleset. An expansion predicate can be true even if its campaign is inactive.

## GemRB detection

In the GUI script initialization path, run detection only for GameType exactly equal to `auto`. An explicit string bypasses the vote. The detector enumerates subdirectories of GUIScripts and attempts their Autodetect.py files. The check is per module, so finding a match does not stop enumeration. If directory enumeration cannot begin, return false. If no hint wins, report failure and leave the configuration unchanged. If a hint wins, assign its type and return true. The caller proceeds to resolve the script path.

GemRB `plugins/GUIScript/GUIScript.cpp:13236–13239` and `GUIScript.cpp:13277–13300`. Hint state is external to the enumeration loop (`GUIScript.cpp:12674–12705`). On a fresh process the winner is empty and its weight is zero. Replace both only for a strictly greater weight. An equal weight keeps the first result. Record traversal order for ambiguous data. Re-running a loop with retained hint state is different from a fresh process.

### Resource probes

Build an uppercase set of immediate names under GamePath. For a root entry whose uppercase name is DATA, add the immediate names inside it instead. Do not descend again. For each requested triple of name, extension and resource type, check the uppercase filename first. On a miss ask HasResource(name, type, true). The final argument requests a silent probe. Stop that list on the first failure. An empty list passes. A KEY listing alone does not model this operation. See `GUIScripts/AutodetectCommon.py:9–34`.

Let **base** mean all three of START.CHU, STARTPOS.2DA and STARTARE.2DA. Each row describes its own module. A successful BG1 row can coexist with the other rows.

| Candidate | Required in addition to base                        | Weight and other effects                                                                                                                                            |
| --------- | --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| bg1       | Nothing                                             | 80                                                                                                                                                                  |
| bg2       | KITLIST.2DA and SONGLIST.2DA                        | 90. Clear BG2Demo before testing. After a match, set it only if both BENEVENT.TTF and FEINE22.TTF pass. The dummy type 1 is deliberate for those loose-file probes. |
| iwd       | EXPTABLE.2DA and MUSIC.2DA                          | 90 if either HoW marker below is missing                                                                                                                            |
| how       | IWD prerequisites plus CHMB1A1.BAM and TRACKING.2DA | 95 instead of the iwd hint                                                                                                                                          |

GemRB `GUIScripts/bg1/Autodetect.py:9–17`, `GUIScripts/bg2/Autodetect.py:9–29`, `GUIScripts/iwd/Autodetect.py:9–27`. Other games have independent modules: iwd2 (100), pst (100), demo (GemRB's GPL demo: three PNG screens and `riddler.dlg`, 110) and test (`PALETTE0.PNG`, 110). The port runs all seven, in the checkout's alphabetical order (`boot.js` `AUTODETECT_MODULES`; AUTODET-1, r2183). This checkout has no separate bgee, bg2ee or iwdee detector. Passing the classic BG2 test cannot disambiguate the EE installations below.

### Executable example for the three modules

Supply a set of uppercase **effective probe successes** for these particular triples. The set already includes successful resource fallbacks. This example starts with fresh hint state and accepts the directory order as input. It deliberately omits unrelated game modules.

```js
function classicHints(present, order) {
  const all = (...files) => files.every((file) => present.has(file));
  const base = all("START.CHU", "STARTPOS.2DA", "STARTARE.2DA");
  let type = "",
    weight = 0,
    demo = false;
  function hint(name, score) {
    if (score > weight) {
      type = name;
      weight = score;
    }
  }
  for (const module of order) {
    if (module === "bg1" && base) hint("bg1", 80);
    if (module === "bg2" && base && all("KITLIST.2DA", "SONGLIST.2DA")) {
      hint("bg2", 90);
      demo = all("BENEVENT.TTF", "FEINE22.TTF");
    }
    if (module === "iwd" && base && all("EXPTABLE.2DA", "MUSIC.2DA")) {
      if (all("CHMB1A1.BAM", "TRACKING.2DA")) hint("how", 95);
      else hint("iwd", 90);
    }
  }
  return { type, weight, demo };
}

const probes = new Set([
  "START.CHU",
  "STARTPOS.2DA",
  "STARTARE.2DA",
  "KITLIST.2DA",
  "SONGLIST.2DA",
  "EXPTABLE.2DA",
  "MUSIC.2DA",
]);
console.assert(classicHints(probes, ["bg1", "iwd", "bg2"]).type === "iwd");
console.assert(classicHints(probes, ["bg2", "iwd", "bg1"]).type === "bg2");
probes.add("TRACKING.2DA");
probes.add("CHMB1A1.BAM");
console.assert(classicHints(probes, ["bg2", "iwd"]).type === "how");
probes.delete("START.CHU");
console.assert(classicHints(probes, ["bg1", "bg2", "iwd"]).weight === 0);
```

All weights in this example are small positive integers. The JavaScript binding narrows submitted weights to signed 32 bits. No clocks or random draws participate. The demo flag is separate from the winning hint.

## GemRB.js selection and differences

The [installation registry](../../../engine/src/data/installations.js) pairs each
game's override and low-priority tables (Interface.cpp:347–399) with its optional
engine mode, script directory alias (GUIScript.cpp:13241–13250) and GUI artwork
scale. The indexes have no prototype. An unknown name such as `constructor`
gets no named pack or alias and follows the logged INI fallback. The registry
owns vendored data selection. [Game profiles](per-game-corrections.md) own
runtime corrections.

Read [detectGameType and readEngineMode](../../../engine/src/core/Resources/game-sources.js), [script lookup and detection](../../../engine/src/plugins/GUIScript/ScriptModules.js) and [hint state](../../../engine/src/plugins/GUIScript/GUIScript.js) together. The implemented branch order supersedes older comments that describe an engine.lua-only heuristic.

1. Return any nonempty configured gameType other than the exact string `auto` unchanged. This branch does not validate membership or normalize case.
2. Unset means `auto`. The search path is built first, with a null source in each per-type slot (`Interface.cpp:342–347` and `Interface.cpp:395–400`), and the detected type's sets replace those placeholders afterwards without changing their priority (`Interface.cpp:418–422`). An installation with an engine.lua is an Enhanced Edition and is named by steps 3 and 4 without a vote. This order is a port extension: all four EE installs carry BG2's five probe files in their BIFs and GemRB ships no EE detector, so the vote would answer bg2 for each. Every other installation votes, with a `HasResource` that reads the mounted game. A failed vote logs an error and returns bg2. Hint state is cleared before each vote, because a host can boot a second game in the same process.
3. Decode the engine.lua bytes as Windows-1252 and scan the text top to bottom for the first line containing the case-sensitive substring `engine_mode`. Search that line for the token followed by optional whitespace, an equals sign, optional whitespace and one or more decimal digits. Return the numeric prefix. A malformed first candidate warns and ends the search. No candidate gives no mode. This is a line scanner, so commented assignments can win.
4. Mode 0 selects bgee, 2 selects iwdee and 3 selects pstee (PST:EE's `engine.lua:2`). Every other result with the file present selects bg2ee, including 1, missing text or an unknown mode; for a missing or unknown mode (anything but 1) the selection logs a WARNING naming the mode (UE-RES-3, rule 12). GemRB documents no profile for any EE game but the two BG ones (`GemRB.cfg.sample.in:20–31`), so `iwdee` and `pstee` are port extensions and there is nothing else to select. A classic installation whose probe files are missing requires explicit configuration. Selecting a string alone does not supply missing tables.
5. For an explicitly configured bg2, boot also runs the probe for its demo flag. Its vote does not replace the chosen type. The runner retains module state. Isolate independent replay cases using a fresh runtime or the test reset functions.

| Configuration | Available evidence                                     | Selected type                 |
| ------------- | ------------------------------------------------------ | ----------------------------- |
| bg1           | Lua mode 2                                             | bg1                           |
| auto or unset | winner bg2 and mode 0                                  | bgee, no vote                 |
| auto or unset | no engine.lua, winner iwd                              | iwd                           |
| auto or unset | no engine.lua and no winner                            | bg2, with fallback diagnostic |
| auto or unset | first candidate malformed, later mode 2                | bg2ee                         |
| auto or unset | first line is a Lua comment containing engine_mode = 0 | bgee                          |

The [executable tests](../../test/runtime/game-profiles.test.js) pin this table row by row, plus the scanner's own quirks (the first line containing the substring wins, even a commented one, and a malformed first candidate ends the search instead of falling through). [Detection tests](../../../engine/test/r2004-gametype-autodetect.test.js) cover precedence, weights and failure. [Search-path tests](../../../engine/test/r2190-gametype-search-path.test.js) boot BIF-only installs of every classic type and the four real EE ones. [EE profile tests](../../../engine/test/r2275-iwdee-profile.test.js) cover the modes and table composition.

## Profile, script and table selection

GemRB uses the engine_name entry to locate home overrides (`core/Interface.cpp:217–251`). Start at the user profile root. Stop this home branch if the root is empty or the installation lacks engine.lua. Read the first line containing engine_name and extract its double-quoted value using the line scanner. For an empty result or failed open use the folder named `Infinity Engine - Enhanced Edition` and attempt to create it. For a nonempty name append it directly. Require an existing directory before setting GameProfile. An invalid home path does not choose a different GameType.

Look up game-specific GUI modules before generic modules. Never use the GUI alias to select the data overlay. GemRB `GUIScript.cpp:13241–13254`, `Interface.cpp:342–347` and `Interface.cpp:393–402`. The table below describes the JS maps, including missing per-type entries. Shared sources still apply.

| Type  | GUI directory | High-priority port override                  | Low-priority port tables                                                                        |
| ----- | ------------- | -------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| bg1   | bg1           | bg1 (bg2's two files, see below)             | bg1                                                                                             |
| bg2   | bg2           | bg2                                          | bg2                                                                                             |
| iwd   | iwd           | iwd (3 files, iwd's = how's)                 | iwd                                                                                             |
| how   | iwd           | how (3 files, how's = iwd's)                 | how                                                                                             |
| iwd2  | iwd2          | iwd2 (3 of upstream's 4 files)               | iwd2                                                                                            |
| bgee  | bg2           | bgee with EE itemtype                        | bgee                                                                                            |
| bg2ee | bg2           | bg2ee                                        | bg2ee                                                                                           |
| iwdee | bg2           | bgee with EE itemtype                        | iwd, overlaid with bg2ee, then IWD:EE adaptations                                               |
| pst   | pst           | pst (7 files)                                | pst                                                                                             |
| pstee | pst           | pst's clastext.2da, PST:EE's itemtype matrix | pst, with PST:EE's gemrb.ini keys, effects.ids, slottype.2da, keymap.ini and 0xF0xx avatar rows |

The avatar cache uses the same mounted table registry when the resource provider lacks a table,
then shared data (`CharAnimations.cpp:70–96`, `Interface.cpp:388–402`). For example, the
BG corrections to the two doom guard shadows no longer reach IWD through a fallback.
The standalone avatar reader keeps its historical default for callers without a game.

The IWD:EE and PST:EE compositions and their GUI aliases are port extensions. PST:EE ships classic PST's CHU packs, so it runs the pst scripts; it mounts none of override/pst's seven classic-data patches, which would sit above its remastered files, and instead puts GemRB's `pst/clastext.2da` above its own CLASTEXT.2da: that file's `-1` default gives the four pst classes it lacks a CLASSID of `0xFFFFFFFF`, which `InitActorTables` uses as an index (`Actor.cpp:1980–1998`), and its LOWER/MIXED cells are swapped against what the pst scripts print ([audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-pstee-boot-2026-12-14.md), PSTEE-1). Its `gemrb.ini` is pst's with HasEEEffects 1, MaxFXOpcode 383, HasSongList 1 (PST:EE ships `SONGLIST.2DA`, [audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-pstee-stateflags-songlist-2026-12-14.md), PSTEE-11) and HasBeastsINI 0 (PST:EE keeps its bestiary and journal in its Lua UI, and a loaded `beast.ini` would switch GemRB's bestiary block into its GAM V2.0 saves, [audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-pstee-beasts-quests-2026-12-14.md), PSTEE-7), its `script.2da` is bg2ee's, because PST:EE's compiled scripts use the BG2/EE object and trigger layout ([script audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-pstee-script-objects-2026-12-14.md), PSTEE-4), its `gemprjtl.ids` drops the 50 rows PST:EE ships its own `.PRO` for ([projectiles audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-pstee-projectiles-2026-12-14.md), PSTEE-14), and its `effects.ids` follows PST:EE's BG:EE-style numbering ([flags audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-pstee-flags-2026-12-14.md), PSTEE-6). Its `slottype.2da` is PST:EE's own 39-slot layout ([load audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-load-pipeline-2026-12-14.md), PSTEE-17): GemRB sizes an actor's inventory from the CRE version, 38 saved positions plus the fist slot for a `CRE V1.0`/`V1.1` record (`act->inventory.SetSlotCount(slotCount + 1)`, `CREImporter.cpp:1094`), and reaches each position by the row name the mounted table gives at `QuerySlot(i + 1)` (`CREImporter.cpp:1133`, `Interface.cpp:2742–2749`). Classic pst's rows are named up to 46, so pairing it with PST:EE's 38-position records raised `[[noreturn]] InvalidSlot` (`Inventory.cpp:44–48,591–595`) for 1 066 of its 1 093 creatures and killed 112 of its 208 areas. PST:EE's own `SLOTS.IDS` (`0 SLOT_HAND`, `1 SLOT_EARRING_RIGHT`/`SLOT_EYEBALL`, `2 SLOT_TATTOO2`, `3 SLOT_WRIST`, `4 SLOT_RING_LEFT`, `5 SLOT_TATTOO1`, `6 SLOT_RING_RIGHT`, `7 SLOT_EARRING_LEFT`/`SLOT_MAGNIFYING_LENS`, `8 SLOT_CHEST`, `9 SLOT_TATTOO3`, `10 SLOT_FIST`, `11–14` ammo, `15–34 SLOT_MISC0–19`, `35–38 SLOT_WEAPON0–3`) and `ITMSLOTS.2DA` (per block: `SLOT_START` = that runtime id, `SAVE_INDEX` = the CRE position) give the layout, and the saved items agree: every shipped `CRE V1.0` carries the same 80-byte slot region as BG2:EE's, earring/eye items (item types 74/75) sit in position 6, rings in 4/5, the four weapons in 9–12, and the magically created weapon in 37. The composed table keeps each row's classic-pst metadata — its icon, control id and tooltip strref, and pst's `SLOTTYPE` reuse of HELM/SHIELD/BELT for the earring/tattoo/wrist slots, since PST:EE's `SLOT_TYPE` column is an EE-internal enum and not GemRB's `SLOT_*` bitfield — reordered to PST:EE's layout and named with its runtime ids, with `SAVEORDER` rewritten to the position `PutInventory` reads back (`CREImporter.cpp:1955`); classic pst's eight alias rows are dropped, as PST:EE defines none. It also mounts a slot-compatibility matrix, `itemtype.2da` (PSTEE-18), the way upstream's `override/bg2ee/itemtype.2da` shadows the same file for bgee/iwdee (`data/installations.js` r2280): `InitItemTypes` reads that table as a bit matrix — column j is bit j, the row index is the item type, and `SLOT_INVENTORY` is always added (`Interface.cpp:2681–2706`) — while every EE install ships the EE-format table (`TAKESOUND`, `DROPSOUND`, `SLOT`) in its BIFs, and game data precedes `unhardcoded/` (`Interface.cpp:356–396`). PST:EE's own 44-row table therefore read as a matrix gave 43 of its 44 rows `SLOT_SHIELD` only and had no row at all from item type 44 up, so its gauntlets (73), eye (74), earring (75), teeth (76) and bracelet (77) could never be placed and nothing but a shield could be equipped: over the 1 470 item placements in its creatures' saved slots, `CanUseItemType` accepted 57, against 1 272 with the composed matrix. That matrix is pst's own, on PST:EE's item types — rows 0–35 are pst's unchanged, 36 is GemRB's bg2ee BAG row (pst has no bag), 39/40 keep pst's tattoo and lens, the four wearables PST:EE renumbered keep the PST row of the same item (74 eye, 75 earring, 76 teeth, 77 bracelet), 73 follows PST:EE's own `SLOT` column (`0` = `SLOT_HAND`), and 42–72 stay backpack-only because PST:EE defines no such type. The pst GUI scripts still address their slots through `pst/avslots.2da`'s classic ids (PST's own 47-slot numbering, read at `InventoryCommon.js` `updateSlot`, `InventoryCommon.py:753–863`), so on PST:EE the inventory window's equipment buttons keep PST's numbering while the CRE mapping uses PST:EE's — a GUI seam that stays open until the pst scripts are adapted. [The composition module](../../../engine/src/data/unhardcoded/iwdee.js) and the profile tests establish overlap precedence. The [executable tests](../../test/runtime/game-profiles.test.js) check the map keys — ten types have a named override set (`bg1`, `bg2`, `bg2ee`, `bgee`, `how`, `iwd`, `iwd2`, `iwdee`, `pst`, `pstee`) and ten have named low-priority tables, so no upstream type is left without a set — that bgee and iwdee carry the EE itemtype table, that a bg2ee-overlapping iwdee entry is bg2ee's while the adaptation layer still pins randitem back to IWD, and that a mount with no pack of its own — now only a game id upstream does not ship — still gets the shared one, after it where both exist. The named override tables precede game data. The low-priority tables supply defaults that game resources can shadow.

Every upstream override directory is now vendored. PST's was the last (wave 23): 7 files,
13 135 B of payload — `ar1200.ini` (112 B), `cannon.mve` (100 B), `drmtxt2.2da` (0 B),
`efftext.2da` (12 B), `rndtreas.2da` (1 834 B), `spwi506.spl` (298 B) and `wmmos1.mos` (10 779 B).
Six of those payloads are unique to the pack; `drmtxt2.2da` is the zero-byte placeholder `iwd`,
`iwd2` and `how` also carry, and `ar1200.ini` is CRLF, which the generator carries as base64 so the
bytes stay exact rather than being normalised, and [the PST override
test](../../../engine/test/pst-override.test.js) pins the seven payloads, the six
unique ones and the mount order. Classic IWD and Heart of Winter joined both columns
in wave 22 (OVR-HOW-1, UNHARDCODED-HOW-1): three override files each, 1 219 B payload (`baldur.bcs`
994 B, `drmtxt2.2da` 0 B, `efftext.2da` 225 B), and the two directories are byte-identical to each
other, so that pair of keys buys presence the way OVR-BG1-1's `bg1` row does. Read every size on
this page as payload bytes; a directory's `du` figure is block-rounded and is not a spec number.

The low-priority column carries the behaviour. Classic IWD's pack is 387 files / 430 362 B
payload (384 of them absent from `shared`, which holds no `gemrb.ini` at all), and
`unhardcoded/iwd/gemrb.ini` differs from `bg2`'s in **49 of the 112 keys** both files name — `INIConfig`
`icewind.ini` vs `baldur.ini` (`iwd/gemrb.ini:53`, `bg2/gemrb.ini:53`), `StepTime` 637 vs 566
(`iwd/gemrb.ini:61`), `MaxFXOpcode` 265 vs 317 (`iwd/gemrb.ini:64`), `TextScreenSpeed` 100 vs 175
(`iwd/gemrb.ini:67`), `WindowTitle` (`iwd/gemrb.ini:70`), `HasEXPTABLE` 1 vs 0 (`iwd/gemrb.ini:105`),
`HasSongList` 0 vs 1 (`iwd/gemrb.ini:114`). HoW's own is 390 files / 340 475 B payload: 372 of the
386 names it shares with `iwd` are byte-identical and 14 differ, its `gemrb.ini` differs from
`bg2`'s in 49 of its own 111 keys and from `iwd`'s in 5: `MovieFont` `NORMAL` vs `REALMS2`
(`how/gemrb.ini:43`), `MaxFXOpcode` 296 vs 265 (`how/gemrb.ini:64`), `WindowTitle` "Icewind
Dale: Heart of Winter" (`how/gemrb.ini:70`), `HasSpecificDamageBonus` 1 vs 0
(`how/gemrb.ini:116`) and `SelectiveMagicRes` 1 vs 0 (`how/gemrb.ini:148`); iwd also has `DamageInnocentRep = 1`
(`iwd/gemrb.ini:161`), which how's file omits. The three counts are re-derived by [the INI census](../../test/runtime/game-profiles.ini.test.js),
which reads the files through the engine's own INI reader (`INIImporter.cpp:12–59`) rather than
diffing text, so a diff's line count cannot stand in for a key count. Its clock reads
`7/70/100/75` where `bg2` reads `6/60/100/150` ([the clock](clocks.md)). Pinned by
[the IWD profile test](../../../engine/test/iwd-profile.test.js) and [the HoW profile
test](../../../engine/test/how-profile.test.js), each including the byte-identical
IWD:EE composition they must not disturb. BG1's own override set is two files and both are
byte-identical to `bg2`'s copies (`efftext.2da` 225 B, `minorglb.vvc` 492 B), so its row is about
presence: without the key a BG1 game mounted neither. Its low-priority set is the one that matters
for behaviour — `unhardcoded/bg1/gemrb.ini:143` sets `RandomBanterDialogs = 1` where
`bg2/gemrb.ini:144` sets 0 (ledger BG1PROF-1, pinned by [the profile
test](../../../engine/test/bg1-profile.test.js)).

## Campaign predicates

Use the effective resource lookup, including active overrides. Evaluate game variables on demand. See `GUIScripts/GameCheck.py:15–89` and [the JS counterpart](../../../engine/src/GUIScripts/GameCheck.js).

| Query            | Test                                                                              |
| ---------------- | --------------------------------------------------------------------------------- |
| IsIWD1           | iwd or how                                                                        |
| IsBG1OrEE        | bg1 or bgee                                                                       |
| IsBG2OrEE        | bg2 or bg2ee                                                                      |
| IsBG2EE          | bg2ee only                                                                        |
| IsPST            | pst in GemRB. The port also accepts pstee, which runs the pst scripts.            |
| IsAnyEE          | IsBG2EE, IsBGEE, IsIWDEE or IsPSTEE                                               |
| UsesBG2GUI       | bg2, bg2ee, bgee or demo flag. The port adds iwdee.                               |
| HasTOB           | outside Icewind Dale, type differs from bgee and WORLDM25.WMP exists              |
| IsTOB            | outside Icewind Dale, WORLDM25.WMP exists and oldgame equals zero                 |
| HasHOW / HasTOTL | EXPMAP.WMP / AR9700.ARE, respectively                                             |
| HasTOTSC         | TOSCST.2DA exists                                                                 |
| HasBGT / HasTutu | AR7200.ARE / FW0125.ARE, respectively                                             |
| IsBGT(mode)      | either conversion marker plus PlayMode equal to 0 for bg1, 1 for soa or 2 for tob |

Counterexamples for a new implementation:

- For bgee with WORLDM25.WMP and oldgame = 0, HasTOB is false while IsTOB is true. Do not implement one by calling the other.
- For bg2ee with that map and oldgame = 1, HasTOB is true and IsTOB is false.
- For iwdee, UsesBG2GUI and IsAnyEE are true. IsBG2EE, IsBG2OrEE and IsIWD1 are false.
  Port deviation (IWDCAMPAIGN-1, `GameCheck.py:39–52,65–71`): the installed KEY includes
  WORLDM25.WMP, STARTBP.2DA and ABSTART.2DA. The Icewind Dale family ignores both the
  Throne of Bhaal and Black Pits probes. Its EE entry goes directly to Start2
  (`bg2/Start.py:137–143`), without the BG2 campaign title, Bhaal powers or opening
  cutscene hiding (`bg2/Start2.py:18–32`, `bg2/CharGenEnd.py:34–77,112–147`).
- For pstee, IsPST, IsPSTEE and IsAnyEE are all true; for pst, IsPSTEE is false.
- With only AR9700.ARE, HasTOTL is true and HasHOW is false. These probes are independent.

## Cross-checks and measured installations

IESDP `files/2da/` documents STARTARE and STARTPOS in the tots, tob, totl and bgee directories. The shared table names support a common startup contract. They cannot select an edition. NearInfinity `src/org/infinity/resource/Profile.java` lines 1818–1871 checks root and DLC markers including howseer.wbm for IWD:EE, pocketzz.wbm for BG2:EE with EET checks, sodcin01.wbm for SoD and bgenter.wbm for BG:EE. WeiDU `src/load.ml` lines 446–470 starts with generic BG1 and replaces its result for every matching KEY marker in order. The last match wins, unlike GemRB's weighted hints. Its final four tests are OH1000.ARE, OH6000.ARE, PSTCHAR.2DA and HOWPARTY.2DA. All four use BG2 script style.

Read-only observations on 2026-12-13. Count raw KEY rows before filtering. For each marker compare uppercase name and type in the [resource table](../resources/resource-archives.md#decode-the-index). Inspect installation-root engine.lua and the immediate movies directory separately. These measurements do not mount DLC or run any retail executable.

| Installation | KEY rows | Mode   | Movie marker           | WeiDU EE marker | Other indexed evidence         |
| ------------ | -------: | ------ | ---------------------- | --------------- | ------------------------------ |
| BG2 demo     |    31024 | absent | none of the four above | none            | no WORLDM25                    |
| BG:EE        |    37342 | 0      | bgenter                | OH1000          | WORLDM25 and TOSCST            |
| BG2:EE       |    62575 | 1      | pocketzz               | OH6000          | WORLDM25                       |
| IWD:EE       |    37684 | 2      | howseer                | HOWPARTY        | WORLDM25 and AR9700, no EXPMAP |

All four indices contain every base marker, KITLIST and SONGLIST. None contains EXPTABLE.2DA or MUSIC.2DA. A detector limited to the five classic BG2 KEY markers would therefore vote bg2 for every row. That is a counterfactual using raw indices, not a claim about a live boot. Classic BG1, full classic BG2 and classic IWD were not measured here.

The [installation census](../../test/runtime/game-profiles.install.test.js) re-derives every cell of the table above from the four trees — raw KEY row count (header offset 12, sentinel included), the mode read out of `engine.lua`, the four movie markers and the WeiDU/expansion markers by `(name, type)` — so `node --test packages/engine-docs/test/runtime/game-profiles.install.test.js` is the one command behind these numbers. It also checks the two digests below.

The demo KEY SHA-256 is `09ca36c33160a888c9fc7fe584e45f08e01c675a2ac809c5aaa92790b766f9df`. BG:EE is `728f50c48187f3a095e262fc2cc9e43004b4519ae9b96dd6c2615aeae4f85bce`. See [the archive survey](../resources/resource-archives.md#reproducible-installation-observations) for BG2:EE and IWD:EE fingerprints.

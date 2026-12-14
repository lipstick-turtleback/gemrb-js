# PST:EE's missing `beast.ini` and `quests.ini` (PSTEE-7), 2026-12-14

Follow-up to the [first-boot audit](audit-pstee-boot-2026-12-14.md). A PST:EE boot logs "Failed to
load beast definitions" and "Failed to load quest definitions" (`Interface.cpp:588–606`), because
pst's `gemrb.ini` sets `HasBeastsINI = 1` (`unhardcoded/pst/gemrb.ini:99`) and PST:EE has no such
files at its root.

## Where PST:EE keeps the data

Not in INI form anywhere. Its archives hold 286 INI resources, all of them the animation tables
classic PST also had (`RESDATA.INI`, `F000.INI`, …). The bestiary and the journal belong to the EE
Lua UI:

- **Bestiary:** `BGEE.LUA` has a `bestiary` table of 88 entries with the keys classic `beast.ini`
  had (`index`, `name`, `desc0`, `class`, `imageKnown`, `killvar`). `UI.MENU` asks the engine
  `pst:GetBestiaryKnown(index)` for what the player has seen.
- **Quests:** `BGEE.LUA`'s `buildQuestsTable()` builds the EE journal model with `createQuest` and
  `createEntry` calls on journal strrefs, plus one `questGlobals` row. Classic `quests.ini` instead
  held `cVar`/`aVar` variable conditions per quest (`GUIScripts/pst/GUIJRNL.py:149–208`).
- **Kill counter:** PST:EE's `ACTION.IDS` has no `IncrementKillStat`, the only action that reads
  `beast.ini` (`Actions.cpp:7386–7401`).

## What `HasBeastsINI` does upstream

Two places test the feature:

1. `Interface.cpp:588–606` loads both files from the game folder.
2. `Map::ActorSpottedByPlayer` (`Map.cpp:1685–1698`) marks a seen creature known in `Game::beasts`.

Everything else keys on the file actually being loaded (`core->GetBeastsINI()`). That includes
the save code. With `beast.ini` loaded, GemRB reads and writes its own 260-byte bestiary at the
familiars offset of every non-PST save (`GAMImporter.cpp:282–287`, `:646–648`, `:1164–1172`, `:1178–1180`), a
GemRB-only layout.

## Verdict

The missing files are not a port bug. The port logs exactly what GemRB logs. But `pstee` should
not inherit pst's `HasBeastsINI = 1`:

- PST:EE has no data in that form. With the feature on, the bestiary tracks creatures it can
  neither show nor save, and the boot warns twice.
- PST:EE saves are `GAMEV2.0` (BG2 layout; its `TORMENT.GAM` reads so). If a player copied
  classic PST's `beast.ini` into the folder, GemRB's bestiary layout would switch on and misread
  those saves at the familiars offset.

`pstee` now sets `HasBeastsINI = 0`. That is a per-game configuration change, the seam rule 15
names, and nothing visible changes. The pst journal window still has no quest data and the
bestiary stays empty. Making them work means reading PST:EE's Lua bestiary and EE journal model,
and finding where a PST:EE save keeps its known-creature flags, which no source documents. That is
new row PSTEE-19.

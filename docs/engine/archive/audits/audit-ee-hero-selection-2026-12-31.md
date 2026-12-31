# EE character selection, 2026-12-31

Compared the three mounted installations, the menu scripts and the random
hero recipe. See [character creation](../../../../packages/engine-docs/mechanics/characters/character-creation.md).

- The page offers Random hero in every game but selects the recipe only in
  BG2 and BG1:EE. The installed IWD:EE successfully created a dwarf
  fighter/cleric in AR1006 through the same CharGenEnd. Reuse UsesBG2GUI
  for both the shortcut and dispatch. All 33 IWD:EE portrait names have M
  and L but no S. The other two games have all three for each of 48 names.
  Keep IWDPORT-1 and use the portrait script's suffixes.
- All three RACETEXT tables use HALF_ORC for ID 7. CLSRCREQ and KITTABLE
  each use HALFORC, as do the ABRACERQ and ABRACEAD rows. Matching by
  literal name leaves zero classes in GUICG2, GUICG10 and the recipe,
  loses the kit table in GUICG22 and drops racial modifiers in both
  GUICG4 and the headless roller. Eight classes in each install allow the
  race, including three multiclasses. The source and corroboration are
  PaperDoll.py:50–51 and IESDP files/ids/bgee/race.htm plus the four
  matching pages in files/2da/2da_bgee. Use profile aliases only on a
  missing name in the affected tables. Keep the original RACETEXT name
  and the raw resource intact. RACEcolr already has the script correction.
  RACETHAC also uses the short column, SKILLRAC is resolved via RACE.IDS
  directly and RACEFEAT has no matching consumer.
- GUICG22.py:114–120,124–181,215–239 and KITRACE-1 restrict kit choices.
  The recipe bypasses these restrictions. The six fighter rows include
  34 (dwarven defender) even for humans. The three elf mage schools
  after generalist have kit numbers 24, 25 and 30, not 22, 23 and 24.
  A gnome's only row is 26. Share the race check and kit application with
  the page, using actual table values for the recipe. GUICG3.py:20–56
  requires ALIGNMNT, so do not substitute alignment zero on a missing
  table or an empty choice set.

## Roll safety

The GUI and headless paths independently implement CalcLimits and RollPress
(GUICG4.py:34–69,97–144). Only the GUI rejects impossible ranges and
bounds retries. A constant low die traps the recipe in either rejection loop.
Share the guarded numeric law, including its 65,536-draw ceiling, and
publish no hero on refusal. The GUI still owns its state and button handlers.

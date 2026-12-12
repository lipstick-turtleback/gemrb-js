# Dual-class level-up · 2026-12-12

- DU-2312 (P1). LevelUp.js:239–243 supplies only advancing classes. A level 3
  fighter switching to mage and advancing to mage 2 displays NaN in GUIREC:3
  control 0x10000024 and disables Done in both classic BG2 and BG2:EE.
  LUCommon.py:30–78 and LevelUp.py:244–256 preserve three entries including
  the former level at index 1. LUProfsSelection.py:212–218 reads that entry
  for swapped duals. Keep both the picker and the engine budget consistent.
- HP-2312 (P1). core/LevelUp.js:255–256 invokes setupHP with an empty list.
  LUCommon.py:352–356 returns before writing any HP while the former class
  is inactive. In both editions a level 3 cleric switched to fighter and
  advanced two levels. Base 30 and modified 26 became 26 and 22 on opening
  the level-up window despite the zero gain.
- PF-2312 (P2). LUProfsSelection.js:216–234 uses the combined class row for
  duals and passes null to the direct KitList lookup at line 158.
  LUProfsSelection.py:176–188,228–241 uses the active class and the shared
  kit table. Verify active class, non-finite counter prevention, kit limits
  and a real Done press, including the equality and reactivation boundaries.

Both installations give MAGE_THIEF a rate of 4 and MAGE a rate of 6.
At 10,000 XP the thief reaches 4, earning one point on the combined row
(LUProfsSelection.py:183–210). The picker also needs the shared KitList
to see the berserker limit of 1 in place of the fighter limit of 5.

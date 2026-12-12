# Automatic class skills at level-up · 2026-12-12

- AU-2315 (P1). core/LevelUp.js:506–521 commits engine advancement without
  the automatic ranger and bard skill update. LevelUp.py:458–483 saves
  skills before changing the level. LUSkillsSelection.py:241–265,298–318,
  417–424 obtains the first applicable RANGERSKILL or BARDSKILL table for
  each class, reads its target level and writes positive values.
- Compared eng.levelUp and the Level Up window's Done press on separate
  temporary characters, from level 1 to 2. In classic BG2 demo, BG2:EE,
  BG:EE and IWD:EE the direct method retained Pick Pockets 0 while the
  window saved 30. Move Silently stayed at 0 instead of 20 on classic
  and 21 on all three EE installs.
- Use the existing GUI service injection to share table selection and skill
  writes. Never auto-spend player-assigned points. Verify the base stats,
  multi-level advancement, repeat calls and the actual window preview.

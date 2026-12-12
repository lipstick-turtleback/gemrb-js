# Engine level-up spell progression · 2026-12-12

Tested classic BG2 demo and BG2:EE with temporary Wisdom 18 clerics. Compared
eng.levelUp with the Level Up window's GetNewSpells and SaveNewSpells path.

- LV-2311 (P1). boot.js:8593–8606 calls core/LevelUp.js:487–501, whose
  commit(true) delegates to core/CharGen.js:1097–1127. At level 3, a cleric
  gained level 2 slots but learned zero spells. The window path learned 12.
  LevelUp.py:458–498,667–701 learns permitted spells on a positive divine delta.
- LV-2312 (P1). The same helper compares new base slots to old totals including
  bonuses. At level 4, the cleric retained 2/1 base and 4/3 total, missing the
  3/2 base and 5/4 total progression. LevelUp.py:603–665,667–687 uses class
  tables, specialist eligibility and base slots.
- LV-2313 (P2). boot.js:8593–8606 passes no ApplyEffect or priest restoration
  callbacks for reactivation. core/LevelUp.js:363–479 logs and skips these steps.
  LevelUp.py:485–495,515–601 restores prior abilities after saving the level.

Share the window's spell and reactivation logic with engine advancement.
Check both editions, a repeat with no XP gain, and dual-class reactivation.

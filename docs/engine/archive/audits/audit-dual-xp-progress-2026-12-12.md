# Dual-class XP progress · 2026-12-12

- AU-2319 (P2). boot.js classProgress and nextLevelXP treated every
  FIGHTER_MAGE as a multiclass and looked up the first slot's threshold.
  In BG2 demo, BG2:EE, BG:EE and IWD:EE the fighter 3 → mage 1 switch
  at 2500 XP showed 1250 for both classes and an 8000 target even though
  canLevelUp accepted the mage. The reverse switch split 2000 into
  two 1000 shares.
- GUIREC.py:328–381 shows the new class first with full XP and the
  original class at its level minimum with no further advancement.
  LUCommon.py:123–142 uses the advancing slot even after reactivation.
  Preserve the per-class XP split for a true multiclass. Test both
  layouts below and at the threshold and after passing the former level.

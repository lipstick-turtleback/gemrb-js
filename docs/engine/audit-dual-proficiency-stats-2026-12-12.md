# Dual-class proficiency rows · 2026-12-12

- AU-2325d (P1). BG:EE and IWD:EE use BG2's weapprof layout and
  GUIREC:15. DualClass.py:464–471 passes offset 8 for that layout,
  LUProfsSelection.py:429–451 stores each row, GUIREC.py:535–559
  reads it and LevelUp.py:529–550 restores it. The narrower content
  check in those paths included legacy relative IDs 0–7, which are HP,
  maximum HP, AC, four AC modifiers and THAC0 when taken literally.
  Pressing the first available plus button for a new mage and saving
  changed 33,30,10,0,0,0,0,18 to 8,9,0,0,16,16,0,16 on both installs.
  The classic BG2 demo and BG2:EE spent on stat 96 and preserved all eight.
- AU-2325e (P1). Direct fighter 3 → mage 1 left rank 2 active across
  all four installs. The GUI stored 16, keeping the old rank in bits
  3–5 per LUProfsSelection.py:443–448. Store the previous ranks after
  validation, keep automatic ranks and leave manual picks unspent.
  Check equal levels and reactivation as well as the initial switch.

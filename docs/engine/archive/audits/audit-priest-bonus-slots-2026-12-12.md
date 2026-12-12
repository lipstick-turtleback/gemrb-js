# Priest bonus slots · 2026-12-12

- PR-2311 (P2). GUIRECCommon.js:666–667 reads the base slot count twice.
  GUIRECCommon.py:567–589 gets the total with the Python default Bonus=1
  (GUIScript.cpp:8094–8102), while Spellbook.js:787 defaults to false.
  A level 7 cleric with Wisdom 18 had base slots 3/3/2/1 and totals 5/5/3/2
  on both the classic BG2 demo and BG2:EE. Both showed just the section title.
  Verify the four per-level differences, text token expansion, PST labels and
  the absence of bonus rows on a character with no priest slots.
- PR-2312 (P3). Spellbook.js:751 adds Wisdom slots as unbounded numbers.
  Spellbook.cpp:660–674 adds into an ieWord (Spellbook.h:85–89).
  Verify 65535 + 1 wraps to zero, inaccessible levels stay closed and clearing
  bonuses restores the base slot count.
- PR-2313 (P3). The classic demo installation lacks the loose font markers
  from bg2/Autodetect.py:18–29. Its untagged string 10345 stays literal because
  Start.py:37–40 only enables global tag resolution for recognized demos.
  Use the existing RESOLVE_TAGS flag on the per-level label only
  (GUIScript.cpp:470–477, TLKImporter.cpp:400). This local compatibility
  change leaves game detection and unrelated strings alone.

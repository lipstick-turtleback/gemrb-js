# Level-up results · 2026-12-12

- AU-2316 (P1). LevelUp.js:68–127 uses the BG2 string IDs from
  LevelUp.py:319–440 even on BG:EE. GUIREC:3 control 110 shows unrelated
  Samuel quest dialogue for both mage and cleric advancement. Compared
  dialog.tlk entries against the BG2:EE labels. BG:EE 24588–24603 cover
  the two headers, proficiency, five saves, HP, THAC0, divine and arcane
  spells, backstab, healing, lore and skills, in that order.
- AU-2316b (P2). LevelUp.py:392–412 sets LEVEL for each spell tier. The
  demo shows the raw token. BG:EE and IWD:EE have no 61269 and display
  only a colon and count. Matching spell-tier templates in the installed
  English TLKs are 24327 and 34688 respectively. Use those localized
  entries and explicit tag resolution with the existing string manager.
- Exercise the authored window with both books on all four installations,
  including a round trip through Information, and pin the BG:EE mapping.
- AU-2316c (P2). After correcting the labels, all four window tests still
  repeat the summary on the first Information press. LevelUp.py:25,442–456
  initializes InfoCounter to 1 and displays the stat overview on odd presses.
  LevelUp.js starts at 0 and gui-levelup.test.js:428–434 pins that mistake.
  Begin each new window with the preview as its first toggle destination.

# Record preview and experience · 2026-12-12

- AU-2317 (P2). The classic demo's GUIREC:3 Information view showed raw
  CLASS, LEVEL, EXPERIENCE and NEXTLEVEL tags for a mage advancing to
  level 2. GUIREC.py:283–396 sets these tokens before reading 16480,
  19719 or 19720. Resolve each template explicitly after setting the
  class-specific tokens. Verify the current and previewed XP thresholds.
- AU-2317b (P2). GUIREC.py:415–445 uses 61932 for the separate base
  THAC0 line. The installed demo dialog.tlk contains only 61393 entries.
  Its preview displayed an unlabeled ": 20" line. Use the same combined
  9457 format as the reference's alternate branch when this label is
  absent, preserving the separate offhand detail for dual wielders.
- AU-2317c (P2). GUIREC.py:578–657 assumes BG2 resistance and style
  captions. The demo displayed thief dialogue in both section headings,
  and BG:EE 15544–15580 and 32220–32233 are unrelated dialogue or spells.
  Use BG:EE 24445–24453 and IWD:EE 32204, 32213–32233 and 15581.
  The demo lacks the two headings and Magic Damage. Use its BG1-family
  resistance labels and compose the damage label from 14011 and 10336.
  Demo 16462 and 13976 label critical hits and speed.

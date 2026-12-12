# Dual-class thief controls · 2026-12-12

The local DualClass.py:90–95,564–572 sets Back to string 15416 and requests
scrolling on the BG2 layout. LUSkillsSelection.py:135–150,170–179 binds control
26 to the hidden row count. The port also uses this layout in BG:EE and IWD:EE.

On the authored GUIREC windows for a level-three fighter switching to thief,
the BG2 demo and BG2:EE showed Back and a maximum scroll position of 3.
Setting position 3 and pressing control 20 spent one of 40 points on skill
index 6. BG:EE and IWD:EE showed an empty Back caption and scroll maxima
of 295 and 54. SkillsTopIndex remained unset and the point went to index 3.
Use the same layout check as the proficiency window for these controls.

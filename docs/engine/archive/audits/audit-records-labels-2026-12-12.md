# Level drain and biography controls · 2026-12-12

GUIREC.py:316–325,347–355,384–390 shows a drained character's reduced level
and a warning instead of the next threshold. In the actual Records text for a
drained level-three fighter, BG:EE and IWD:EE show level two with a blank
line where the warning belongs. Their dialog.tlk entries for LEVEL DRAINED
are 24372 and 34670. Both BG2 installs have the reference's 57435.

GUIRECCommon.py:308–378,380–400 and bg2/CharGenEnd.py:103–110 share a
default biography reference. On BG:EE the editor shows unrelated dialogue
on both Revert and Clear and the stock text 33347 is a placeholder. The
corresponding BG:EE references are 24193, 24412 and 24415. Keep the default
reference across creation, Clear, Revert and Done without writing a custom
override on revert. The other three installs already have correct captions.

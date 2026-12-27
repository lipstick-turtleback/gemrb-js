# IWD2 window resources and content, 2026-12-27

Follow-up to the [first sweep](audit-iwd2-display-2026-12-27.md). Before corrections, 14 scrollbar records
failed to instantiate. Of 135 records, 110 name GBTNSCRL, 7 GCOMMSB, 2 STORESCR, 12 GUIWSBR and 2 GUISTSCR.
Only the last two resources are absent. GUIWSBR requests frames 6 and 7 for the rod and thumb.
Use the game's default six images together (GUIClasses.py:15–39, Main.py:44–50) for those missing resources.
The two wide slots on GUIW 8 are 26 px, while the default images are 12 px wide.

GUIREC 11's Pick Script is the only GBTNSTD label. Its 11 glyphs measure 1287×25 in a 265×20 box.
GUIREC 17 and 19 use NORMAL for their 20-pixel headings. Retain the string, box and alignment.

## Repeat with installed game data

At 1366×768 with the sharp 2× atlas and GSR output at 1920×1080, the 26 packs produced 242 individual
frames. All 3,161 authored controls loaded, with 3,053 pointer probes and 108 linked bars.
There were no interaction exceptions. Three of the 306 nonempty labels exceeded their single-line width.
Turn Undead Level and Spell Level both wrap cleanly. The class list placeholder in GUIREC 2 clips
on the second line in isolation. GUIREC.js:1770 replaces it with the player name before display.
The sampled names fit. Keep the name field at its authored size.
The picture check also reports 262 differences between button frames and sprite dimensions.
Those include placeholders replaced by scripts, so this count alone cannot show clipping.

Separately captured 58 scripted views, including party selection, creation, inventory, the four record
tabs, customization, the spellbook, map, journal, prologue and options. Checked the corrected Pick Script
heading in the populated dialog. The health digits on inventory and records fit despite the 23-pixel
line metric in 16-pixel slots. On Class the bounding boxes of control 15 and the first eight buttons
intersect by 12 pixels at the edge, clear of the captions. Empty party slots and the gender illustrations
have separate selection buttons. Checked item and spell descriptions, store rows and prices,
Temple Pavilion healing, and The Salty Dog drinks and rooms with their actual resources.
Steal and Donate did not produce distinct views in the selected store sessions and are excluded from that count.
These checks cover the sampled party, language and strings only.
Legacy, test and partial windows were checked as authored. Opening a CHU alone cannot establish
the fit of every script-generated string, saved game, store inventory, multiplayer session or mod.

# IWD2 display and CHU review, 2026-12-27

Chromium at 1920×1080 with the default GSR filter and sharp text reported a 2732×1536 source and an equally large filter
canvas shown at 1920×1079. The 1366×768 frame is correct. The filter uses the dense texture as its minimum output even when
it first gathers down to game pixels. The stage also floors away a fractional row (IWD2DISPLAY-1).

The gallery at 1366×768 rendered all 242 records in 26 packs. Contact sheets and the manifest show all 3,161 authored
rectangles inside their windows. The sheets include empty and partial panels, especially GUIW, WORLD, GUIMG and GUIPR.
These are raw imports. Scripts supply additional art, captions and positions at runtime.

The interaction sweep exercised 3,051 rectangles. Fourteen missing scrollbar controls also produced fourteen exceptions
because the scripted probe dereferences each absent control (CHUPROBE-1). The missing BAMs are GUIWSBR (12) and GUISTSCR
(2), across GUIW and START. Compare CHUImporter.cpp:89–93,347–350. Keep missing controls visible in the report.

Of 749 label records, 306 had text. Four were wider than their box before wrapping. GUIPR 2 and GUISPL 2 have
room for two 13-pixel lines. GUIREC 2 replaces its sample text with a player name. GUIREC 11's "Pick Script"
uses GBTNSTD, a button image with an advance of 117 for every character. The title is blank in the gallery (IWDSCRIPTTITLE-1).

The live art switch feeds both window and icon draws. The installer discards the cleanup functions from installWindowArt
and installFineShapes, leaving old button, cursor and reticle hooks in place after a session stops (FINESTOP-1).

## After the changes

The same scripted sweep now reports zero exceptions and still fails for the 14 absent controls, as intended.
All 306 nonempty labels have a font. Spell Level wraps to two lines. The raw gallery cannot show every dynamic string.

In Chromium with IWD2's default frame, the filtered canvas was 1920×1080 with a 2732×1536 source.
The main menu, party selection, formation and prologue measured 800×600 at (283, 84).
Inventory measured 800×433 at (283, 168). The Quick Weapons crop showed the icon edges and window trim
change together when toggling finer art. The window and icon caches went from 100 and 25 entries to zero
and back to 48 and 25 for the visible scene. Switching sharp text separately changed the heading
without moving the slots or clearing either cache.

The other 96 controls were linked scrollbars tested through their text areas. The raw imports also reported
261 missing button BAM references, 31 missing MOS backgrounds and 54 invalid button frame references.
These counts include repeated art and unused records. GemRB explicitly allows fake IWD2 button references
(CHUImporter.cpp:89–93). No replacement art was added.

## Branch verification

The previous IWD2 changes left one parameter reassignment in the BG1 test helper, formatting drift and stale
JavaScript line references. The span check flagged eleven references across eight pages after the lighting
reference was corrected. Refresh the references against the current declarations and keep the dice sequence unchanged.

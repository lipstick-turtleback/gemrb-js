# Trading and exploration picture coverage, 2026-12-29

The previous IWD harness drew unpopulated stores. The approved scenes have
no IWD inventory or merchant interaction and no pickpocket or trap search.
Use the same save builder, action queue, and user input as the BG scenes.
Inspect a populated party before changing any frames. Require the intended
window to be visible before accepting the picture.

Area sampling found Conlan in AR2103 (DCONLAN opens KUSMITH), Pomab in
AR1007 (DPOMAB opens EHPOMAB), and Everard in AR1001 (DEVERARD opens
EHTEMPLE). No installed IWD STO offered the stealing service (flag 8).
Check theft against actual NPCs separately. The test must leave store
flags, prices, and loot under game control.

Conlan's stock and the party inventory expose three problems. The inventory
already has painted emblems but the script asks for a missing INVSTATS and
uses the BG2 spacing, leaving HP, THAC0 and damage above their openings.
Gold in the trade window sits by the customer name below the coin inset.
The trade row's extra CHU button 51 has no handler. Upstream binds actions
to the icon (GUISTORE.py:344–366). Check using the icon and require both a
visible total and the actual item inspection window.

The search click actually detected a trapped offering box in AR3501, but
the log named missing BG2 message numbers 50699 and 50700. The same
modal.2da has borrowed bard and turning messages. IWD:EE's English TLK
has the corresponding pairs at 34619–20, 34621–22 and 34624–25. The first
pickpocket command did not resolve the inn guest. Target the live actor
through the HUD and verify the outcome before accepting a capture.

# UI layout notes (from `docs/ui-examples/`)

Reference screenshots of the BG/BG2 EE interface (Reddit "cool BG/BG2 GUI" set). What the layouts have in common,
and where the Preact host (`apps/game/ui/`) stands.

| Surface | Reference layout | Host status |
| --- | --- | --- |
| Gameplay HUD | Full-bleed world; **party portraits stacked top-right** (HP over portrait, green frame = selected); **log box bottom-centre above a centred 12-slot quick bar**; small menu-icon rows in the **bottom corners** | Done (CSS): portraits top-right, log + quick bar centred, menu row bottom-left. Bottom-right icon row (rest, ai, map) not yet |
| Quick bar | One row of quick weapons / quick items / spell-ability slots | Action bar groups weapons, items, spells; 12 fixed slots + customisable quick slots not yet |
| Inventory | Paperdoll + quiver/quick slots left; **every party member's backpack side by side** (portrait, bag, 2×8 grid) so items drag between members; **Ground** column right; stat strip (AC, HP, THAC0, damage, APR) | Single-PC window; missing party backpacks, ground column, damage/ APR strip, drag & drop |
| Record | 3 columns: race/alignment/class XP + abilities with derived hints (left), large portrait + Level Up / Dual Class / Customize / Reform / Export (centre), tabbed Overview / Statistics / Biography / Class (right) | Flat 2-column list; missing portrait, XP-to-next, derived hints, tabs, buttons |
| Mage/priest book | Two parchment pages: **Known** (level pager, icon+name rows) and **Memorized** (rows per level 1–9 with icon strips) | Plain known list with memorised counts; missing memorise/unmemorise, level pager |
| Item list | Left list panel of ground/container items with names and counts | Container loot panel (old style); fold into the Ground column |
| Main menu | Right-hand button stack (Continue, New, Load, Import, Multiplayer, Options, Quit), campaign emblems bottom-left | Not built (host opens straight into the campaign) |
| Chargen | Left step list (Gender … Name), centre portrait grid, right large portrait | Harness only (`harness/charbuilder.jsx`) |

Next candidates: party-wide backpacks + Ground column in Inventory, Record tabs with portrait, Known/Memorized book,
bottom-right icon row, main menu.

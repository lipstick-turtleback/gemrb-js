# Audit: the game screen in every state and size — 2026-12-24

Owner request: keep polishing every window, button, text layout, margin and size. The
[window audit](audit-chu-windows-2026-12-24.md) of the same day used one frame size and one party whose
action bar was empty. This one covers what it could not see: the action bar with real characters, the portrait bar in
every state, the loot window, and the other frame sizes. Written before any fix (AGENTS.md rule 20).

## Method

- **Sizes.** `npm run chu:live -- --extended --size WxH` at 1024x768 and 1920x1080 (about 208 pictures each), and the
  authored frames of all window packs checked for controls outside their own window or the screen.
- **Action bar.** The real host with the prepared saves: the bars of 21 classes and multi-classes, and the cast, use-item
  and special-ability rows of five members.
- **Portraits.** Selected, wounded, poisoned, dead, ready for a new level, with effect icons; tooltip over a portrait.
- **Loot window.** Opened by using a container in the world. The harness has no page for it.
- **Compared with the original.** The screenshots in `_original_game_screenshots_/bg2-ee/` (1920x1080, interface scale
  1.40625) were measured per pixel: brightness ratios of whole buttons, and icons matched at every scale from 0.72 to 1.05.

## Findings

| ID             | Where                                    | What is wrong                                                                                                                                                                                                                                                                                                                                                                                      | Upstream                                               |
| -------------- | ---------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| HUDPACK-1      | Game screen at 1920 and wider            | The pack GUIW19 (and GUIW20 from 1500 pixels height) is taken. The data ships them unfinished: message log far from its buttons, two clocks, missing backgrounds, and in the 1024 wide Reform Party and death windows buttons at x = 968 to 1238, which cannot be reached. GUIW10 is whole at every size.                                                                                          | same (`GUICommon.py:48–71`)                            |
| ACTDIS-1       | Action bar: a disabled button            | Brown wash and a yellow frame. The table's "disabled" column names the EE's highlight frames. The original shows the normal picture at 60/255 of its brightness (0.234 to 0.239 on four buttons in three screenshots).                                                                                                                                                                             | same (`ActionsWindow.py:423–424`, `guibtact.2da`)      |
| ICONHALF-1     | Item icons: action bar, bags, shop, loot | An icon wider than its button is divided by a whole number, so one pixel too many halves it: 382 of 1,518 item icons and 209 of 827 use icons in the 52-pixel slots, 326 and 186 in the action bar. The fist is 29x25 where the original shows 48x43. The original scales smoothly: icons 55, 58 and 62 wide all come out 49 wide in the 54-pixel button; icons of 28, 31 and 32 stay as they are. | same (`Button.cpp:598–614`)                            |
| PORTRAITFLAG-1 | Portrait bar, member ready for a level   | The level-up cross covers the last digit of the hit points. Dialogue and shop icons share that row. The hit-point line is a port addition for the EE games, so the clash is ours.                                                                                                                                                                                                                  | no hit-point line in BG2 (`PortraitWindow.py:210–215`) |

All four are fixed; see [the ledger](../../found-issues-archive.md). The owner chose the place of the level-up cross: the top right
edge of the portrait.

## Seen and accepted

- **Equipped weapon.** The original draws a one-pixel darker green line, the port the brighter two-pixel frame of
  `GUIBTBUT` that the data supplies. The exact line cannot be read from a scaled JPEG, so the data's frame stays.
- **Dimmed bars during dialogue**, blood wash, dead portrait, effect icons, tooltips, loot window layout: right.

## Not covered

- The look of an active mode (stealth, song) in the original: no screenshot shows one.
- Inventory, shop and loot slots in the original: no screenshot. ICONHALF-1 takes the action bar's measured margin there.

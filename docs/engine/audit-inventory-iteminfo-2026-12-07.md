# Audit — the item-info window (`openItemInfoWindow` / `UpdateItemDisplay`)

Date: 2026-12-07 · round r1887 · plan item 7, inventory slice (sixth)
Port: `packages/engine/src/GUIScripts/InventoryCommon.js` `openItemInfoWindow` (`:566–685`)
Oracle: `InventoryCommon.py` `DisplayItem` (`:369–384`), `UpdateItemDisplay` (`:386–553`),
`OpenItemInfoWindow` (`:571–583`), `CycleDisplayItem` (`:555–569`)

Read method: the Python body split into its numbered statements, each matched to the port
line, with the branch outcomes written out for the four `itemtype` values `DisplayItem`
can produce (`value = 2` unidentified / `0` identified, `+1` when not ground ⇒
`itemtype & 1` = interactive, `itemtype & 2` = unidentified).

## Verdict

The window's **structure** is faithful: control ids (0x10000000 name, 2 icon, 4 Done,
5 description, 7 description art, 8 identify/abilities, 9 use/read/container/dialog,
0x1000000b "not identified"), the modal shadow, the default/escape binding, the
`SetEventProxy(description)`, the icon flag sets per family, and the `!ground`/`identified`
mapping onto `itemtype & 1` / `itemtype & 2`. Eight behavioural gaps remain, all in
game-family texts and family-only arms — i.e. the BG2:EE path (the current target) renders
correctly today, and every finding is invisible until a non-BG2 family is exercised.

## Findings

| id     | Sev | Finding                                                                                                                                                                                                                                                                                                                                                                                                                            | Port vs oracle                      |
| ------ | --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------- |
| INV-10 | P2  | The seven caption strrefs are **family-dependent** (`:388–395`): PST `[1403, 4256, 4255, 4251, 4252, DialogName, 4279]`, GemRB demo `[84, 105, 106, 104, 107, DialogName, 108]`, else `[11973, 14133, 11960, 19392, 17104, DialogName, 17108]`. The port hardcodes the BG2 set for Done (4), Identify (8), Abilities (8), Use/Read (9) and the not-identified label                                                                | port `:588, :627, :651, :630, :594` |
| INV-11 | P3  | `Text.SetColor(ColorWhitish, TA_COLOR_INITIALS)` for `IsBG2OrEE()` (`:410–413`) is absent, so the description's initial letters never take the whitish colour                                                                                                                                                                                                                                                                      | port `:600–603`                     |
| INV-12 | P3  | PST's description-window cycling is absent: buttons 13/14 with `GEM_LEFT`/`GEM_RIGHT` hotkeys (`:544–553`) and `CycleDisplayItem` (`:555–569`, 54-slot wrap)                                                                                                                                                                                                                                                                       | no port                             |
| INV-13 | P3  | `drink` is computed **once, before** the branch chain (`:460–462`) and PST's `IE_INV_ITEM_CONVERSABLE` promotes it (`:487–490`). The port instead gates the first branch on `checkItemType(POTION) && getExtHeader(0)` inside the item, so (a) a PST conversable non-potion never reaches "Use item", (b) a drinkable item _with_ a dialog takes the potion branch where upstream takes the dialog branch (`drink and not dialog`) | port `:604–610`                     |
| INV-14 | P3  | The container caption tests `IsIWD2() or IsHOW()` (`:509`); the port tests IWD2 only, so IWD1+HoW shows the invented `"Open container"` fallback instead of 24891                                                                                                                                                                                                                                                                  | port `:641–643`                     |
| INV-15 | P3  | `TryAutoIdentification(pc, item, slot, slotItem, True, True)` passes `feedback=True` (`:581`), and the IWD2 path's three rolls print their 39259–39264 messages. The port's signature has no feedback parameter and its IWD2 arm is a logged "pending" stub                                                                                                                                                                        | port `:95–107`                      |
| INV-16 | P2  | `GetItemDescription` (`:245–275`) is **unported**: the IWD2 usability listing (`:250–265` — the 31530 "restrictions" header plus the alignment/stance, race and class/kit tables) never appears on an IWD2 item description                                                                                                                                                                                                        | no port (`item.getItemDesc`)        |
| INV-17 | P3  | `GetItemDescription`'s PST "NOTE:" recolouring (`:267–274` — the four-letter prefix regex wrapping the paragraph in `[color=ffffff]`) is unported                                                                                                                                                                                                                                                                                  | no port                             |

## Read as written (no change)

- **The PST empty-slot default-weapon branch is dead upstream.** `OpenItemInfoWindow` reads
  `slotType = GemRB.GetSlotType (slotItem["Slot"], pc)` at `:572` _before_ the
  `slotItem is None` test at `:575`, so a `None` slot item raises first. The port's
  `if (!item) return` keeps the same reachable behaviour; the branch is recorded here so a
  later round does not "restore" it.
- **The enabled arms do not reset the button state upstream.** `drink`/`read`/`container`/
  `dialog`/`familiar` only `SetText` + `OnPress`; only the `else` arm sets `LOCKED` +
  `NO_IMAGE` + `""`. Both sides load a fresh window 5 per open, so the CHU state is the
  same either way; the port's explicit `UNPRESSED` is redundant, not wrong.

## Status after r1887

INV-10, INV-11, INV-12, INV-13, INV-14, INV-18 (found while fixing INV-13: the dropped
`UseItem` header/`force`) and INV-19 (also found while fixing: `ItemPress` order) are **fixed**
and pinned by `packages/engine/test/r1887-item-info-window.test.js` (10 tests).

**r1888** then closed INV-16 and INV-17: `getItemDescription` (`InventoryCommon.js`) ports
`GetItemDescription` with its three IWD2 table walks (`aligstan`, racetext/racedata,
classes/clastext kit masks) and the PST four-capital prefix recolouring, pinned by
`r1888-item-description.test.js` (10 tests). Two port details the tests pin: the ITEM's
`UsabilityBitmask` is an unsigned dword (`>>> 0`) or the top-bit-only item would fail the
`> 0` gate, and `re.MULTILINE`'s `$` stops the PST match at the first line end, so only the
prefixed LINE is wrapped — not the paragraph.

Only INV-15 (the IWD2 identify-feedback rolls) stays open.

## Fix order

1. INV-10 (caption table), INV-11 (one `setColor` call), INV-14 (`isHOW` in the container
   test), INV-13 (hoist `drink`, PST promotion, `and not dialog` on the consumable arm) —
   one round, all local to `openItemInfoWindow`.
2. INV-12 (`cycleDisplayItem` + the two PST buttons and hotkeys).
3. INV-16/INV-17 (`getItemDescription` — the IWD2 mask tables and the PST regex), then
   INV-15 (the IWD2 feedback rolls), which is the largest of the set.

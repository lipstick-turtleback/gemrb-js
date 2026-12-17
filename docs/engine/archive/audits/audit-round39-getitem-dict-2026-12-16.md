# Round 39 — `GemRB.GetItem` returns the oracle's dict (INV-36, part 1)

**Date:** 2026-12-16 · **Method:** re-read the ledger row `INV-36` (P2: "the seam hands the live
`Item` out, so the scripts hold references no one can release") against the oracle, then port the
projection it names.

## The row's cite was wrong, the row was right

The row says the dict comes "via `GameScript::GetItemDict`". There is **no `GetItemDict` in the
oracle** — `grep -rn GetItemDict _refs_/gemrb-master/gemrb` returns nothing. The function is
`GemRB_GetItem` in the plugin itself (`plugins/GUIScript/GUIScript.cpp:9115–9201`): it builds a
`PyDict` inline, then frees the reference (`gamedata->FreeItem(item, resref, false)`, `:9200`). The
port's `getItem` seam returned the cached `Item` (`boot.js`, `getItem: (ref) =>
gameData.getItem(String(ref).toUpperCase(), true)`), so every GUI window held engine objects and
could read fields the oracle never publishes (`extHeaders`, `ItemType`, …).

## What the oracle publishes (measured from the source, not transcribed by hand)

The pin reads the field list out of the C++ itself — every `PyDict_SetItemString(dict, "…")` in
`GemRB_GetItem` — so the port cannot drift from the oracle's own list:

| field                                | source                                           |     | field                                                          | source                                                                              |
| ------------------------------------ | ------------------------------------------------ | --- | -------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| `ItemName` / `ItemNameIdentified`    | `GetItemName(false/true)`, `(signed)`            |     | `DialogName`                                                   | `(signed) item->DialogName`                                                         |
| `ItemDesc` / `ItemDescIdentified`    | `GetItemDesc(false/true)`, `(signed)`            |     | `Price`, `Type`, `Exclusion`, `LoreToID`                       | `Price`, `ItemType`, `ItemExcl`, `LoreToID`                                         |
| `ItemIcon`, `DescIcon`, `BrokenItem` | `ItemIcon`, `DescriptionIcon`, `ReplacementItem` |     | `Enchantment`, `MaxCharge`, `UsabilityBitmask`, `KitUsability` | `Enchantment`, `0` then each header's `Charges`, `UsabilityBitmask`, `KitUsability` |
| `MaxStackAmount`, `Dialog`           | `MaxStackAmount`, `Dialog`                       |     | `Tooltips`, `Locations`                                        | per-header tuples (`:9152–9161`)                                                    |
| `AnimationType`                      | `AnimationRef`                                   |     | `Function`, `Spell`                                            | the special-use bits; `Spell` only for a copyable scroll                            |

**23 names, `Spell` conditional.** `MaxCharge` is the _last_ header's `Charges`, because the C++
loop overwrites the key per header (`:9157`) — a quirk the dict keeps.

## What changed

1. `plugins/GUIScript/GUIScript.js` gains `getItemDict(gs, resRef)`: the whole projection, the
   `FreeItem` call, and the oracle's silent-failure answer (`Cannot get item {}!` at MESSAGE, then
   `None`).
2. `itemFunction` (the `Function`/`Spell` law, `GUIScript.cpp:9164–9202`) moved out of
   `GUIScripts/InventoryCommon.js` into the binding module, beside the dict that reads it;
   `InventoryCommon.js` re-exports it for its two script-side callers. One home for one law.
3. `boot.js`'s GUIScript facade now answers `getItem: (ref) => getItemDict(svc, ref)`, so
   `GemRB.GetItem` and `svc.getItem` are one behaviour — and the two `svc.getItem` readers in
   `iwd2/GUIREC.js` (`:1359`, `:1367`, which already index the answer by `"ItemName"`/
   `"ItemNameIdentified"` exactly as the Python does) now get the oracle's shape.
4. The engine-side seams (`actorServices.getItem`, the store session's pricing `getItem`) keep the
   live `Item`: they are C++ callers, not scripts, and the oracle passes `const Item*` to them.

`itemFunction` now takes a _seam bag_ rather than a facade, because two real callers exist: boot's
`guiScript` bag (carries `resolveEffect`) and the script facade (reaches the same resolver through
`gameData.services`). The facade-coverage gate (`wave18-facade-seams.test.js`) reads every `gs.` in
the module and demands the facade carries it; the bag takes whichever seam it is handed.

## Pins (9, `r2132-round39-getitem-dict-pins.test.js`)

The key set against the oracle's own `PyDict_SetItemString` list (self-maintaining); the field
mapping (`Type`←`ItemType`, `Exclusion`←`ItemExcl`, `DescIcon`, `BrokenItem`, the tooltip/location
tuples, the last-header `MaxCharge`); the four `Function` bits with their exact conditions
(`CAN_SELECT`, `CAN_DRINK`, `CAN_STUFF` requiring the store file, `CAN_READ` + `Spell` for a
learnable scroll and not for any other first feature); `FreeItem(item, ref, false)` called once; the
dict being a fresh object (mutating it cannot touch the cache); the null answer for a missing item;
and the resref upcased at the seam.

The pre-existing `gui-item-description.test.js` `Function`-bits test and the real EE scroll-scribing
test exercise the moved law through the same code path — they are what caught the seam-bag change.

## Still open: the call sites (INV-36 stays in the ledger)

The 15 remaining `gs.gameData.getItem(...)` reads in `GUIScripts/` (plus `PaperDoll.js:484`,
`GUIREC.js:140`, `CharGenEnd.js:256`, `Container.js:452`, `ActionsWindow.js:1479/1512`,
`pst/GUIINV.js:350`, `iwd2/GUIREC.js`) still take the live `Item` from the engine seam instead of
`GemRB.GetItem`'s dict. Their field inventory is measured and recorded in the row: `ItemType`→`Type`,
`ItemExcl`→`Exclusion`, `getItemName(true)`→`ItemNameIdentified`, `extHeaders`→`Tooltips`/`Locations`,
`MaxStackAmount`/`Dialog`/`ItemName`/`ItemDescIdentified`/`LoreToID`/`Enchantment` unchanged. That is
the retention half of the row and it is deliberately **not** claimed by this round.

## Could not measure

The rendered item windows (headless: the claim is about the seam, not pixels); PST:EE/IWD:EE dict
consumers (their scripts are not driven here); whether any _shipped_ script reads a field the dict
drops (`extHeaders`) after the migration — the list above says which sites do and what they use it
for, but the migration itself is the next slice.

# Weapon lookup review · 2026-12-10

| ID    | Port location                                   | Oracle                | Finding                                                                                                                         |
| ----- | ----------------------------------------------- | --------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| WRC-1 | `core/Scriptable/Actor.js` CheckWeaponQuickSlot | `Actor.cpp:6102–6135` | Validating an ammunition quick slot retains its ITM acquisition when the launcher exists and when the slot falls back to fists. |
| WRC-2 | `core/Scriptable/Actor.js` IsDualWielding       | `Actor.cpp:6363–6394` | Each off-hand weapon classification keeps a cache reference after the item-type check, including the shield case.               |

The initial comparison agreed on the quick-slot fallback and the
fist and magic-slot exclusions. The inventory launcher searches
already release each inspected item. Their header comment still
describes the old behavior (`Inventory.cpp:1095–1164`).

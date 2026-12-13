# Item handling in the retired sim and web host (to round 77)

Moved verbatim from [item icons and trade](../mechanics/items/item-icons-and-trade.md)
on 2026-12-13 (AGENTS.md rule 25). These passages describe the retired
`@grb/sim` inventory model and the old `apps/web` host views, not the engine.
The engine's inventory is `packages/engine/src/core/Inventory.js` (a port of
`Inventory.cpp`, including `IsSlotBlocked`, `MagicSlotEquipped` and
`WhyCantEquip`); the current law is on the mechanics page.

Host pipeline (`apps/web/icons.js`, browser-only): `scheduler.getBytes(ref,
TYPE_BY_EXT.itm)` → `parseItm` → `TLK(longName)` → `getBytes(icon, bam)` →
`parseBam` → `decodeFrame(0)` → `ImageData` → canvas → PNG data URL in an
`<img>`. Per AGENTS.md pixels-vs-DOM: the bitmap is core-decoded, the window
chrome and count badges are CSS.

## The stack model (sim law)

One inventory slot = a `CREItem`-shaped entry `{resref, expired, usages,
flags}`; `usages[0]` **is the stack count** (`Actor.cpp` / `Inventory.cpp:550`).
A stack's whole-entry moves (container ↔ inventory) are `splice`+`push` of
the same object — `takeFromContainer`/`putIntoContainer`; a bad index is a
silent no-op, mirroring `Container::RemoveItem`/`Actor::AddItem` returning
without touching state (`Container.cpp:105`, `Actor.cpp` `AddSlotItem`).

- **Add is a bare `push_back`**: `Inventory::AddItem` (`Inventory.cpp:130–135`)
  never merges stacks on add; two entries of the same resref sit side by
  side. GUI partial-stack merge (drag a split stack onto an existing one,
  `Inventory.cpp:2155–2167`) is **not ported** (documented deviation — no
  drag UI).
- `removeItem(inv, resref, count?)` — omitted count removes the whole
  stack; a count larger than the stack removes it (deviation: GemRB
  decrements per item; observable outcome for the requested count is the
  same, the remainder is dropped in our single-entry model).
- Gold is a plain number on the inventory (`pc.inv.gold`), the analogue of
  `Game::PartyGoldTotal` (`Game.cpp`); steal events pay into it.
- Ground piles (`containerType === IE_CONTAINER_PILE`, ARE block type 4)
  are the same flat list — `isGroundPile`.

## The trade view (host view-only projection)

`g` toggles the paperdoll window (**deviation**: BG2 binds `I`, already used
by the web inspector). Escape closes chest window first, then paperdoll.
Opening a container (`executeAction "open"` success → `openContainerView`)
binds the two transfer handlers and pushes a **snapshot** into the Preact
store: stacks are `{resref, count, name, url}` resolved by `icons.js` — the
store never holds sim objects (host-pushes-snapshots law, same as
`pushMessage` for the message window). Clicking a chest tile = take verb,
clicking a paperdoll tile **while a container is open** = put verb; each
click calls exactly one `inventory.js` function and re-pushes the snapshot.

Deviations (all deliberate, all in the code comments too):

- No 40-slot capacity check (`GetStackableSlot`, `Inventory.cpp:1615–1633`)
  and no encumbrance (`CalculateWeight`, `Inventory.cpp:137–170`) — the
  model is an unbounded list; the windows are a grid, not the BG2 paperdoll
  template.
- No drop-to-ground or store (buy/sell) UI; equipment slots live in
  `equip.js` and are covered by the next section.
- `GroundContainer` is not a Scriptable, so closing the chest does not
  dispatch `CloseContainer` (`Actions.cpp`) to the container script — the
  close is view-only (same documented deviation as the open triggers).
- `pc.inv` lives on the synthetic PC the host builds at sim boot; the sim
  model never references the DOM.

- **Sync contract:** the equip ctx's `itemTypeOf`/`itemFlagsOf` are called
  **synchronously**; consumers must pass sync closures backed by
  pre-resolved caches — async resolvers poison the checks to −1 for
  everything (caught while debugging the disc test).

Unported WhyCantEquip limbs (documented deviations, `equip.js` header):
`IsSlotBlocked`/ranged-weapon flag/`MagicSlotEquipped`, UMD and
proficiency/race gating.

**Backpack grid law (host projection):** the inventory window shows pack
entries only — an entry is worn iff `location` is a number ≥ 0, and the grid
filters `(it.location ?? -1) < 0` (chargen entries omit `location`;
undefined ≡ pack, same domain as `equippedBySlot`). Worn entries live on the
paperdoll/quick-strip store (`equippedBySlot`); letting them back into the
grid re-shows equipped items (round 77 bug). Grid positions are not indices
after filtering — stacks carry the raw `inv.items` index (`idx`), and the
verbs use it. Slot **labels**: BG2's row 9 reads "Shield", rows 15–17
"Quick Item" etc. from the TLK (col3/TOOLTIP); the web fallbacks in
`slots.js` are overridden asynchronously at boot. Quick slots 15–17/35–38
render under the paperdoll in ours; BG2 drew them on the main toolbar
(web-native deviation).

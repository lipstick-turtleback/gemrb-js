# Audit — round 7: window destruction (the GUI hotkey leak), dialog/journal, inventory

- **Date:** 2026-12-15 (UTC)
- **Round:** r2093, branch `truthfulness-sweep`, base `eccc5092`
- **Scope:** the open ledger row `KEYS-FOCUS-2` (measured in round 6, re-derived here and
  fixed), plus two read-only sweeps that had no audit file yet — **dialog + journal** and
  **inventory + item charges**.
- **Rule 20:** this report is written before the round's fixes are committed.
- **Probes:** `grb-tmp/round7/` (gitignored, rule 16) — `dialog/`, `inventory/`, and
  `grb-tmp/r2093-probe.mjs` for the hotkey table.

## KEYS-FOCUS-2 · P3 · a destroyed window never ran its controls' destructors (GUI hotkeys)

**Finding.** `Window` owns a `UniqueView` list of controls and C++ deletes them with it:
`~View` (`core/GUI/View.cpp:35–47`) unlinks from its parent and `delete`s every subview, and
`~Button` (`core/GUI/Button.cpp:28–37`) drops the picture list and calls `UnregisterHotKey()`
for a **global** binding. `UnregisterHotKey` (`Button.cpp:39–47`) removes the closure from the
_process-wide_ `EventMgr` table (`EventMgr::UnRegisterHotKeyCallback`). The port had no
destructor pass at all: `Button` had no `dispose()`, `View` had no `dispose()`, and
`Window#dispose()` only released its two buffers — so `WindowManager::DestroyClosedWindows`
(ported at `core/GUI/WindowManager.js:1000–1012`) deleted the buffers and left every control's
`EventMgr.hotKeys` closure alive. Each closure retains Button → Window → the whole control
tree, so every window ever opened stayed reachable for the life of the page.

**Proof (re-derived, r2093).** `grb-tmp/r2093-probe.mjs`: one `WindowManager` + `EventMgr`,
one window with one global-hotkey button → the table holds the EventMgr's own two keys plus
`46:1`; after `close()` + `destroyClosedWindows()` the button's entry is `46:0` **only with
the fix** — before it, the entry stayed `46:1` and the closure kept the button alive. Round 6
measured the accumulation directly (`retention/p9_hotkey.mjs 40`: 40 windows created and
destroyed → `0x49:40`, one retained callback per window).

**Fix (port of the destructor law).**

- `core/GUI/View.js`: new `dispose()` — unlink from the parent, then dispose every subview
  (`~View`). The scripting-ref half stays where the port already puts it
  (`WindowManager.closeWindow`, a recorded deviation: several engines can share one
  process-wide alias registry).
- `core/GUI/Button.js`: new `dispose()` — clear the picture list and `unregisterHotKey()`,
  then `super.dispose()` (`~Button`). `unregisterHotKey()` handles both a global binding (the
  EventMgr table) and a local one (the window's key map).
- `core/GUI/Window.js`: `dispose()` now ends with `super.dispose()`, so the cascade runs for
  every closed window and for the game window at `WindowManager#dispose`.

**Pin.** `packages/engine/test/r2093-hotkey-teardown.test.js`, five cases: twelve windows
each holding one global callback return the table to its baseline on destruction; a callback
two levels down a nested control tree is disposed too; a local binding never touches the
process-wide table; a re-bind leaves exactly one callback; and a window whose `DestroyOnClose`
was cleared only hides, keeping its binding (`Window.cpp:23,41–51`). Mutation-checked: with
`Button#dispose` stubbed out, 4 of the 5 fail.

## Inventory + item charges sweep (r7-inventory)

Full report: `grb-tmp/round7/inventory/report.md` (five probes, 98 assertions, synthetic items
only). One class dominates: a reference `getItem` acquired and never released.

**INV-1…4 · P3 (INV-3 P2) · the item-cache reference leaked on every early return.**
`getItem` bumps the `ItemCache` refCount (`Cache.js:38–44`) and `freeItem` is its only release
(`Cache.js:62–74`), so an early `return` between them pins the resource for the whole session.
`Interface::EquipItem` releases before each refusal (`Inventory.cpp:956` fist, `:981` melee
broken save, `:995` already equipped, `:1012` missile broken save, `:1017` no launcher) and
`CacheWeaponInfo` does the same (`:1467`, the `ar2808` moonblade); the port's `equipItem` freed
only on its normal exit (`Inventory.js:1891` = `:1062`) and `cacheWeaponInfo` not at all on the
headerless path. INV-3 is the reachable one: equipping ammo with no launcher of its projectile
type is a normal click, and each one pinned that arrow/bolt ITM for the life of the page.
Fixed: five releases in `equipItem` plus one in `cacheWeaponInfo`, each with its own cite.
Pin: `r2093-inventory-refs.test.js` (six cases counting get/free pairs; mutation-checked by
re-reading the oracle's five `FreeItem` calls against the six port sites — the audit's own list
had missed the melee already-equipped one, `:995`).

**INV-5 · P3 · `ChangeContainerItem` created a pile instead of looking one up.**
`GUIScript.js` used `Map::GetPile` (`Map.cpp:3237–3254`, which _creates_), where
`GUIScript.cpp:6929` is `map->TMap->GetContainer(actor->Pos, IE_CONTAINER_PILE)` and
`:6937–6939` refuses with "No current container!". The port's refusal was unreachable: a miss
materialised an empty `heap_x.y` and action 0 moved the PC's item into it. Fixed with the
lookup; pinned by a probe asserting the tile map is asked and nothing is created.

**INV-6 · P3 · recorded, not fixed (measured reason).** `Inventory.cpp:894–900` takes the slot
as `ieDword`/`(size_t)`, so `getSlotItem(-1)` should hit `InvalidSlot` (`:46–49`). The port
compares signed and returns `undefined`. Adding the guard turned **8** dialog-window tests red:
an engine without a slot table answers `SLOT_FIST = -1` (`Inventory.cpp:76–81`) and
`Actor::SetMap` → `EquipItem(GetEquippedSlot())` (`Actor.cpp:5132`) then reaches
`getSlotItem(-1)` legitimately. The fatal diagnostic therefore needs the slot table to be
guaranteed first; the row stays open in the ledger with that measurement.

**INV-7 · P4 · fixed.** `Item.js` cited `Item.cpp:177–204` for the `UseCharge` assignment that
is at `:195–197` inside the `:179–206` body — a cite that resolves but names the wrong lines
(lesson 58).

**INV-8 · P4 · open (suspected).** `Actor.disabled()` returns a raw `Parameter1` for three of
its four arms while `ieStrRef::INVALID` is `0xFFFFFFFF` and `Interface.js:2944` tests
`str !== -1`; an opcode-180/181 effect carrying `0xFFFFFFFF` would refuse an item the oracle
allows. Needs a real item to settle.

**Disproven (7) and clean (98 assertions).** `MAX_INVENTORY_SIZE` does not exist in the oracle
(the slot count is `CREImporter.cpp:1090`'s `slotCount + 1`), `ProvidesCriticalAversion` is
called via `?.()`, the `0 → 0xFFFF` charge wrap _is_ upstream (`Inventory.h:152`,
`globals.h:135`), `MaxStackAmount` is `ieWord` on both sides, and three of the audit's own
first expectations were wrong and corrected against the oracle before being believed.

## Dialog + journal sweep (r7-dialog)

Full report: `grb-tmp/round7/dialog/report.md` (five probes, 76 assertions, 45 suites green).
The brief's premises were corrected first: there is no `Journal.cpp` (the journal is
`Game.h:109–129` + `Game.cpp:1009–1127`), no `GUISPDLG.py` (the dialog window is
`GUIWORLD.py:22–105`), and no `NumSounds` symbol anywhere.

**DLG-1 · P4 · fixed.** `GUIWORLD.js`'s `OpenDialogButton` passed `0` where
`GUIScript.cpp:523–525` defaults the window position to `Window::PosCentered` (= 15,
`Window.h:38–46`). Inert — `SetPos` follows (`GUIWORLD.py:32`) — but it was the wrong argument,
and the `iwd2` sibling gets the analogous call right.

**DLG-2 · P4 · open (record correction).** The `GUIJRNL` "Section is remembered" deviation is
recorded, but its stated justification — that remembering the section "regresses the chapter
breadcrumb that `hud-entergame.test.js` pins" — is not asserted by that test (it clicks radio 9
explicitly) nor by `gui-journal.test.js:237` (a fresh dictionary only). Either the assertion is
missing or the justification is overstated; `decisions.md` is append-only, so the row stays open
for a doc/test round.

**Clean with counts.** 65/65 dialog action and trigger names registered (0 stale), the GAM
journal record field-for-field, `SpanSelector`'s numbering/colours/scroll/500 ms paths
line-diffed, and 76 probe assertions green; ten candidates were disproven, including the
dialog greeting gate (the oracle's cutscene check sits inside the immobile/sleep gate,
`GSUtils.cpp:1331→1336`).

## Gate state at this round (recorded, not silently dropped)

`npm run check` is **red at this round's base commit too** on `check-span-edges --check`: 13
pre-existing spans in 13 mechanics pages start or end off a body edge
(`mechanics/presentation/lighting.md:206`, `movies.md`, `resources/bitmap-resources.md`,
`runtime/clocks.md`, `scripting/banter.md`, `persistence/save-files.md:333`, and others — the
gate prints each one with both ends and the body's real closing brace). Nothing in this round
adds to that family: the two suspects this round's prose created were re-derived and fixed
(`lighting.md:1414–1417` for the dead weather branch, `core/Cache.h:38` instead of a range),
and `check-spec-bare-cites --check` went from one suspect to **zero** (`lighting.md`'s blank
`Game.h,Game.js:2215–2221` span now names `Game.js:1414–1417`, which is the actual port
region). The span-edge family is a doc round of its own: each entry needs both ends re-derived
against the oracle.

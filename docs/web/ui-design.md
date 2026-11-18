# Game UI design — windows, layouts, requirements

Status: **design spec** for the Preact host UI (`apps/game/ui/`). Not a recreation of the original look: a modern,
clean, usable HTML/CSS/Preact interface over engine state. Visual references live in
[`docs/ui-examples/`](../ui-examples/) and are mined for _structure_ only (see [ui-layout-notes.md](./ui-layout-notes.md)).

## 1. Principles

1. **Engine is model, host is view** (AGENTS.md rule 5). UI reads engine state; the only writes are explicit player
   commands that go through engine APIs (`useItemCommand`, `castSpellCommand`, `selectActor`, inventory moves,
   store buy/sell). No UI-only game state except layout (window positions, tabs, filters).
2. **Sane defaults, no learning curve**: standard patterns (tabs, lists, buttons with labels, tooltips), keyboard
   shortcuts shown on the control, nothing icon-only without a tooltip/`aria-label`.
3. **One concern per window**; windows are independent, draggable, closable, remember position/size, and never
   block the world unless the game is in a modal state (dialogue).
4. **Readable over pretty**: system font, 14 px base, ≥ 4.5:1 contrast, tokens in one place (`:root --ui-*`).
5. **Graceful loading**: every asset (icon, name, portrait) renders a placeholder immediately and fills in; nothing
   shifts layout when it arrives (fixed slot sizes).
6. **Honest state**: disabled controls say why (tooltip); numbers shown are engine-derived (`getStat`), never
   recomputed in the view.

## 2. Screen map

```
┌──────────────────────────────────────────────────────────────┐
│ world canvas (full area)                         ┌────────┐  │
│                                                  │ roster │  │
│            [ windows float here ]                │ 1..6   │  │
│                                                  └────────┘  │
│                ┌─ log ───────────────┐                        │
│ ┌─ menu ─┐     └─────────────────────┘                        │
│ │ I C S B│   ┌── action bar: who | weapons | items | spells ─┐│
│ └────────┘   └────────────────────────────────────────────────┘│
└──────────────────────────────────────────────────────────────┘
```

| Zone          | Contents                                                                                                                                        | Always visible     |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- | ------------------ |
| Top-right     | **Roster** (party portraits, HP, selection)                                                                                                     | yes                |
| Bottom-left   | **Menu** (window toggles with hotkeys, unread badge for log)                                                                                    | yes                |
| Bottom-centre | **Action bar** for the active character; **Game log** floats just above it                                                                      | yes (log closable) |
| Centre        | **Windows** (Inventory, Record, Spells, Barter, Journal, Map…) and **Dialogue** (docked bottom-centre, replaces action bar visually while open) | on demand          |

Responsive rule: at < 900 px the action bar scrolls horizontally, windows use the full width (max-width: 100% − 90 px),
the log defaults to the top-left. Touch: every target ≥ 40 px.

## 3. Shared behaviour

- **HUD panels** (menu, roster, action bar) are `Panel`s: drag by the grip (⠿), cycle the layout with the ▯ / ▭ / ▦
  button (vertical / horizontal / 2-column grid), double-click the grip to reset. Position and mode persist per panel
  in `localStorage` (`grb.ui.<id>`). Defaults: menu vertical on the left edge, roster vertical top-right, action bar
  horizontal bottom-centre. Windows and the log were already draggable.

* **Active character** = first selected PC (fallback party leader). Roster click selects & makes active; every
  character-bound window has a _party picker_ (pills) that changes only that window's subject, not the selection.
* **Window frame**: title, close (×), drag by title, raise on click, Esc closes the top window, position clamped
  to the viewport, persisted in `localStorage` per window id.
* **Hotkeys** (ignored while typing in an input): `I` inventory, `C`/`R` record, `W`/`P` spells, `B` barter,
  `L` log, `J` journal, `M` map, `1–9` dialogue answers, `Esc` cancel armed target / close top window,
  `Space` pause (existing).
* **Armed target state** (item/spell awaiting a target): world cursor changes, action bar shows the armed entry pulsing
  with **Cancel**, `Esc`/right-click cancels, status line names the action.
* **Tooltips**: name + one-line effect/cost + hotkey; items include weight and value, spells include level and school.
* **Feedback**: every command that fails says why in the log (not enough gold, inventory full, target out of range,
  can't act in cutscene/dialogue). Controls disable while `canIssuePlayerCommand()` is false.

## 4. Windows

### 4.1 Roster (always)

- Portrait (CRE small portrait BMP; letter tile fallback), index 1–6, HP bar, hover shows name + `hp/max`.
- States: selected (green ring), active (accent), dead (greyed), hurt < 25 % (red bar), status icons later.
- Click select; shift/ctrl-click multi-select; double-click centres camera; right-click opens Record.
- Requirements: up to 6 slots, stable order = party slot order.

### 4.2 Action bar (always, active character)

Groups left→right: **Who** (portrait, name, HP) · **Weapons** (4 quick slots, equipped highlighted) ·
**Items** (usable potions/scrolls/wands, deduped, count badge) · **Spells** (memorized, grouped by level, count badge).

- Click weapon = equip; item = use (self-use drinks immediately, others arm a target); spell = cast/arm target.
- Later: innate abilities, class abilities (turn undead, bard song, stealth), quick-slot customisation, formation,
  stop/rest/AI toggle.
- Use cases: drink a potion in combat (1 click); cast Magic Missile at an enemy (click spell → click target); switch to bow.

### 4.3 Inventory

Layout (wide ≥ 720 px): **[Paperdoll + equipment | Backpack + quick slots | Stats]**, then **Ground** strip.

- Equipment slots with slot labels as placeholders; quiver 3, quick weapons 4, quick items 3, backpack 16.
- Interactions: click selects (details bar shows name/weight/value/description); **Use**, **Drop**, **Equip/Unequip**
  buttons act on the selection; double-click equips/uses; drag & drop between slots, characters (party strip) and the
  Ground; invalid drops highlight red and explain (e.g. "Fighters cannot use wizard scrolls").
- **Party strip**: every member's portrait + weight; dropping onto a portrait gives them the item.
- **Ground**: items at the active character's feet / opened container; click-to-take, "Take all".
- Header: name, class; footer: gold, weight/limit (turns red when encumbered), AC/HP/THAC0/damage/APR.
- Use cases: swap armor, give potion to wounded ally, pick up loot, split/merge stacks, identify unknown item.

### 4.4 Record (character sheet)

Left: large portrait, name, class/race/alignment, level(s), XP and XP-to-next, reputation.
Right tabs: **Overview** (abilities with derived hints — to-hit/damage, reaction, HP/level — AC, HP, THAC0, damage,
APR, lore) · **Skills & proficiencies** · **Saves & resistances** · **Biography** (description) · **Class** (kit,
abilities list, level-up preview).
Actions (when valid): Level Up, Dual-class, Customize (voice/colours/script), Reform party, Export.

- Use cases: compare two characters (switch picker), check why AC is bad (AC breakdown tooltip), plan level-up.

### 4.5 Spells (spellbook)

Two columns: **Known** (level pager, icon + name, class/school filter, search) and **Memorized** (rows per level,
slots as icons with "empty" ones shown). Tabs for Priest / Wizard / Innate.

- Click known spell = memorize (if slots free); click memorized = unmemorize; click ready spell outside combat =
  cast; hover = description card (level, range, duration, area, saving throw).
- Rest-memorization rule shown in a footer ("Slots refresh when you rest").

### 4.6 Barter (stores, inns, temples, taverns)

Tabs by store type: **Buy / Sell / Identify / Steal** (shops), **Drinks**, **Cures**, **Rooms**, **Donate**.

- Two lists with price column, sort/filter by category, search, quantity stepper for stacks, running total,
  explicit **Confirm** for multi-item deals; stock count and "∞".
- Pricing = ported `GetRealPrice` chain; tooltip breaks down markup/charisma/reputation/depreciation.
- Seller portrait + greeting; party gold always visible; failed purchases explain (gold, weight, store full).
- Use cases: buy potions, sell loot, identify an amulet, rent a room and rest, cure poison, buy a round for rumours.

### 4.7 Dialogue (modal-ish)

Docked bottom-centre; header with speaker, transcript with current line emphasised, numbered answers (`1–9`),
Continue/End for linear nodes. Never hides the party roster. Conditions/reputation hints later; "auto-advance" off.

### 4.8 Game log

Floating, closable (`L`), resizable, movable, filters All/Combat/Speech, Clear, sticky-bottom + "new messages"
pill, unread badge in menu. Capped at 300 lines; persists geometry.

### 4.9 Journal / Map / Rest / Options (planned)

- **Journal**: chronological quests, filter active/done, search. **Map**: area map + world map travel list (uses
  `worldmap` and area flags). **Rest**: Rest button (menu) with cost/hours, interruption reasons in log.
  **Options**: volume, keybindings, difficulty, UI scale, theme (dark/light) — all persisted.

### 4.10 Container / ground loot (existing `#loot`)

Fold into Inventory's Ground strip (4.3); standalone window only when no inventory is open.

## 5. Interaction & usability requirements

| ID  | Requirement                                                                                                    |
| --- | -------------------------------------------------------------------------------------------------------------- |
| U1  | Every action reachable by mouse **and** keyboard; focus rings visible; tab order follows visual order          |
| U2  | Window toggles via menu, hotkey, and (where relevant) world click (store → barter)                             |
| U3  | No modal traps: Esc always closes/cancels something; dialogue is the only blocking surface                     |
| U4  | Destructive actions (drop quest item, sell equipped) confirm or are undoable                                   |
| U5  | Loading states never shift layout; failed loads show a placeholder + log line, not a blank                     |
| U6  | Window/geometry persistence survives reload; "Reset layout" in Options                                         |
| U7  | Respect `prefers-reduced-motion` (no pulsing) and `prefers-color-scheme` (dark default, light theme token set) |
| U8  | Accessible names for all icon controls; lists use proper roles; live regions for log/dialogue                  |
| U9  | Performance: UI refresh ≤ 4 Hz polling or engine events; no per-frame DOM rebuilds; memoised asset loads       |

## 6. Sanity rules (invariants to test)

- Roster length == `game.pcs.length`; active PC ∈ roster.
- Inventory shows exactly the engine's slot contents; after any move, re-read from engine (single source of truth).
- Gold never negative; buy only if `gold ≥ price`; sell price ≤ buy price for the same item/store (no arbitrage loop).
- Memorize never exceeds slots; cast only from memorized, outside cutscene/dialogue.
- Armed target cleared on: use, Esc, area change, dialogue start, actor death.
- Windows bound to a PC close or re-subject when that PC leaves the party.

## 7. Engine hooks (what exists / what is needed)

| Need                | Engine API today                                                          | Gap                                                                                 |
| ------------------- | ------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| Slots, items        | `actor.inventory.getSlotItem/removeItem/addSlotItem*`, `gameData.getItem` | drag-drop validation (`Inventory.addSlotItem` result codes → messages), stack split |
| Use / cast / target | `useItemCommand`, `castSpellCommand`, host `pendingItem/pendingSpell`     | `Esc` cancel unification                                                            |
| Stats               | `getStat(IE_*)`                                                           | damage range, AC breakdown, lore, XP-to-next (tables `xplevel`)                     |
| Spellbook           | `spellbook.spells[type][lvl].known/memorizedSpells`                       | memorize/unmemorize API wiring (`Spellbook.memorize*`)                              |
| Store               | prefetched STO record, `getRealPrice` port                                | identify/steal/rooms/drinks/cures actions; Store class import for stock persistence |
| Portraits           | CRE `SmallPortrait/LargePortrait`, `decodeBmp`                            | none (provisional PC has no portrait)                                               |
| Journal/map         | `game.journal`, `worldmap`, travel                                        | UI only                                                                             |

## 8. Delivery plan

1. **Foundations** (done/ongoing): tokens + shared components (`Win`, `Slot`, `ActionButton`, `Portrait`, tabs),
   persistence helper, Esc/hotkey router, asset cache.
2. **Core windows**: Inventory (party strip + Ground), Record (tabs + portrait), Spellbook (known/memorized).
3. **Barter v2**: tabs, quantities, confirm, breakdown tooltip, inn/temple/tavern.
4. **World UX**: roster interactions, armed-target cursor, formation/rest buttons, journal + map.
5. **Options/accessibility**: layout reset, scale, light theme, reduced motion, keybindings.

Each step ships with a browser check against the demo and unit tests for any logic that moves out of the view
(pricing, slot validation, spell slot accounting) into plain `.js` modules next to the components.

## 9. Engine availability audit (2026-11-18)

Checked every function the spec needs against `packages/engine`. **Available** = callable now; **Fixed** = was missing or
broken, ported in this pass; **Gap** = still to build (engine or view-logic module).

| Need                                                                                                                  | State                              | Notes                                                                                                                                                                                                                                                                                                                                                                                                                   |
| --------------------------------------------------------------------------------------------------------------------- | ---------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Slot numbering                                                                                                        | **Fixed**                          | `eng.slotLayout()` derives helm/armor/rings/quick/quiver/backpack/weapons from `slottype.2da`. The UI had hardcoded the wrong (IESDP) numbers; BG2's CRE layout is amulet 0, armor 1, belt 2, boots 3, cloak 4, gloves 5, helm 6, rings 7–8, shield 9, quiver 11–14, quick 15–17, backpack 18–33, weapons 35–38                                                                                                         |
| Slot-type filter in `AddSlotItem`                                                                                     | **Fixed**                          | `querySlotType/Flags` were never wired (any item fit any slot)                                                                                                                                                                                                                                                                                                                                                          |
| `WhyCantEquip` (two-handed / off-hand / magic weapon)                                                                 | **Fixed**                          | the real method existed but a permissive service default shadowed it                                                                                                                                                                                                                                                                                                                                                    |
| `Interface::CanUseItemType` + slot matrix (`itemtype.2da`), class/race/alignment usability, UMD, usable-ability check | **Fixed**                          | `ItemTypeTable.canUseItemType`; `eng.canUseItemType`                                                                                                                                                                                                                                                                                                                                                                    |
| Move/swap/merge between slots with rollback and a refusal reason                                                      | **Fixed**                          | `eng.moveInventoryItem(pc, from, to)` → `{ok, hc}`; `eng.getHCStringAsync(hc)` for the text                                                                                                                                                                                                                                                                                                                             |
| XP-to-next-level                                                                                                      | **Fixed**                          | `getNextLevelExp` over `xplevel.2da`; `eng.nextLevelXP(pc)` (primary class; multiclass split is a gap)                                                                                                                                                                                                                                                                                                                  |
| Use / cast / equip quick weapon                                                                                       | Available                          | `useItemCommand`, `castSpellCommand`, `setEquippedQuickSlot`                                                                                                                                                                                                                                                                                                                                                            |
| Spellbook memorize/unmemorize/learn/counts                                                                            | Available                          | `Spellbook.memorizeSpell/unmemorizeSpell/getMemorizableSpellsCount`; UI not wired                                                                                                                                                                                                                                                                                                                                       |
| Rest, gold, XP sharing, journal entries                                                                               | Available                          | `restParty`, `addGold`, `shareXP`, `addJournalEntry`                                                                                                                                                                                                                                                                                                                                                                    |
| Store data + item pricing                                                                                             | Available (view logic)             | STO record + `GetRealPrice` port; `Store` class has add/remove/identify/recharge but the host uses the raw record                                                                                                                                                                                                                                                                                                       |
| Store transactions as engine functions                                                                                | **Fixed**                          | `StoreSession` (core/StoreSession.js): buy (stock/gold/space rollback), sell (`acceptableItemType`, depreciation), identify, inn rooms, tavern drinks, temple cures; `eng.openStoreSession(ref)`; Barter has Buy/Sell/Identify/Rooms/Drinks/Cures tabs. Stealing: percentage pickpocket check vs `Roll(1,100)+StealFailureChance`, STOLEN flag, failure = reputation hit + owner `StealFailed` trigger (+attack in bg2) |
| Stack split/merge                                                                                                     | **Fixed**                          | `eng.moveInventoryItem(pc, from, to, count)` splits via `Inventory.removeItem(slot, count)`, merges on drop, restores on refusal; Inventory shows a Move − n + All stepper for stacks                                                                                                                                                                                                                                   |
| Damage range, AC breakdown, to-hit breakdown                                                                          | **Fixed**                          | `eng.combatDetails(pc, hand)` = `GemRB.GetCombatDetails` report (core/CombatDetails.js), `eng.damageRange(report)`; shown in Inventory stats and Record Overview. Lore not yet                                                                                                                                                                                                                                          |
| Multiclass XP-to-next, lore                                                                                           | **Fixed** (dual-class pending)     | `getClassProgress`/`eng.classProgress(pc)` splits XP across the classes of the class row and looks up `xplevel.2da` per class; Record shows per-class progress and Lore                                                                                                                                                                                                                                                 |
| Pause                                                                                                                 | **Fixed**                          | `eng.setPause(on,{quiet,forced})` per Interface::SetPause (DF_FREEZE_SCRIPTS, soft pause refused in cutscenes/dialogue), `eng.isPaused()`; Space + menu button + PAUSED badge. `eng.restParty({checks,hp})` runs `CanPartyRest` and reports refusal reasons (Z / menu Rest button)                                                                                                                                      |
| Formation                                                                                                             | **Fixed** (AI toggle/stop pending) | `eng.setFormation(0–4)`, `eng.getFormationInfo()` (names from `formatio.2da`); selector in the action bar                                                                                                                                                                                                                                                                                                               |
| Innate / class abilities list (turn undead, song, stealth)                                                            | **Gap**                            | `setModalSpell` exists; no enumeration helper                                                                                                                                                                                                                                                                                                                                                                           |
| Journal / world-map windows                                                                                           | **Gap**                            | `Journal`, `worldmap`, travel exist; UI only                                                                                                                                                                                                                                                                                                                                                                            |

Priorities from this audit: (1) `StoreSession` (buy/sell/identify/steal/rooms) so Barter is engine-backed and testable,
(2) spellbook memorize wiring + known/memorized window, (3) combat-details wrapper for the stats strip, (4) level-up port — single-class level-up is done (`eng.levelUp`, core/LevelUp.js: XP check, HP for gained levels, saves, THAC0, lore, CLAB, spell slots; Record has a Level up button); multiclass is done too (XP split between classes, HP divided, best saves/THAC0); dual-classed characters advance their new class with the full XP (no HP until it passes the old class); the act of dual-classing and TNO per-class XP are still open.

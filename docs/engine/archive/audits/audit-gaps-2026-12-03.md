# Behavioural gap audit — Inventory, GameData/Game, Map/Scriptable/Movable (2026-12-03)

Follow-up to [`audit-engine-quality-2026-12-03.md`](audit-engine-quality-2026-12-03.md)
(whose findings are all closed) and to the method census that proved the manifest's
`portPercent` numbers are stale: **1073/1073** upstream method names in the 22 class-based
"partial" files already exist in the port (`npm run port:methods`, 0 missing), and the
per-file JS/C++ body line counts are comparable. The remaining work is therefore
**behavioural depth**, not missing functions — this audit looks for it.

## Method

Three read-only slices, each a function-by-function side-by-side of the oracle's call
order, every branch/limb/early return, every constant, and every DI seam traced into
`boot.js` to see whether the real implementation is actually wired (a stub nothing
overrides is a silently skipped law — rule 12):

| Slice     | Oracle                                                                     | Port                                                    |
| --------- | -------------------------------------------------------------------------- | ------------------------------------------------------- |
| inventory | `core/Inventory.cpp` (2236) + `Inventory.h`, the `Item.cpp` limbs it calls | `core/Inventory.js` (2035), `core/Item.js`              |
| gamedata  | `core/GameData.cpp` (1115), `core/Game.cpp` (2622)                         | `core/GameData.js`, `core/Game.js`                      |
| map       | `core/Map.cpp` (3518) + `Map.h`, `Scriptable.cpp`, `Movable.cpp`           | `core/Map.js`, `Scriptable/Scriptable.js`, `Movable.js` |

Cites are relative to `_blobs_/gemrb-master/gemrb/`. Findings that survived a second
read are listed below; each slice also ends with a "verified clean" list of the functions
read branch-by-branch and found faithful, so later rounds do not re-audit them blindly.

**Totals: 18 findings — 0 P0, 8 P1, 10 P2.**

---

## P1

### INV-1 CountItems' bag recursion is dead: the `storeCountItems` seam is never wired

- **Port:** `core/Inventory.js:395` (`storeCountItems: () => 0,`) and `:563–564`.
- **Oracle:** `core/Inventory.cpp:286–287` — `if (core->CheckItemType(itemStore, SLOT_BAG)) { count += StoreCountItems(item->ItemResRef, resRef); }`
- **Divergence:** `storeCountItems(storeName, itemName, gameData, log)` exists at
  `core/GameScript/GSUtils.js:589` but is not imported into `boot.js` and no actor-services
  bundle defines the key, so `CountItems(resref, stacks, true)` counts zero for items inside
  bags/scroll cases/gem bags. Live callers: `StatTriggerLinks.js:436` (`partyItemCount` →
  `PartyHasItem`/`GT`/`LT`, `Triggers.cpp:898/911/924` pass `checkBags=true`). The stub also
  answers without a log (rule 12).
- **Direction:** wire `storeCountItems` into the actor services from the GSUtils
  implementation (or make `svc()` default to it rather than to `() => 0`).

### INV-2 DestroyItem's "Item Lost" feedback is dead: the `displayMsg` seam is never wired

- **Port:** `core/Inventory.js:396` (stub) and `:799–800`.
- **Oracle:** `core/Inventory.cpp:523–525` — `if (destructed && Owner && Owner->InParty) displaymsg->DisplayMsgCentered(HCStrings::LostItem, FT_ANY, GUIColors::XPCHANGE);`
- **Divergence:** no services bundle defines `displayMsg`; the nearest mapping is
  `boot.js:6105` for `saveGames.services`. So the centred "Item Lost" float never appears on
  `DestroyItem`/`DestroyItem(~0)`, and the same unwired key kills the Container/Door bash
  messages (`Container.js:164`, `Door.js:274`) and `Highlightable.js:124`. Message-only
  (inventory state is right), but the branch never runs.
- **Direction:** add `displayMsg` to the actor services mapping to
  `displaymsg.displayMsgCentered(ref, FT.ANY, GUIColors.XPCHANGE)`.

### INV-3 breakItemSlot's ranged-weapon limb is dead: `weaponInfo[usedLeftHand]` indexes with a boolean

- **Port:** `core/Inventory.js:1353–1356` — `... || this.Owner?.weaponInfo[this.Owner.usedLeftHand]?.wflags & 2`
- **Oracle:** `core/Inventory.cpp:1716` — `Owner->weaponInfo[Owner->usedLeftHand].wflags & WEAPON_RANGED`
- **Divergence:** `Actor.usedLeftHand` is a **boolean** (`Actor.js:1339`) and `weaponInfo` is a
  2-element array (`Actor.js:1270`), so `weaponInfo[false]` is `undefined` and the third
  disjunct is constant-false. Every other site converts (`Actor.js:2302`, `:7876`). A breaking
  ranged/throwing weapon therefore gets `ReplacementItem` (also applying
  `WEAPON_RANGED|WEAPON_DROPPABLE`) where upstream just removes it — a broken thrown weapon
  resurrects its replacement instead of vanishing.
- **Direction:** `weaponInfo[this.Owner.usedLeftHand ? 1 : 0]`.

### GD-1 ResolveRandomItem compares the `UP` / `no_drop` cells case-sensitively

- **Port:** `core/GameData.js:603`, `:605`, `:625` (plain `===`).
- **Oracle:** `core/Interface.cpp:3437`, `:3464` — `pickedItem == "UP"` / `parts[0] == "no_drop"`
  where both sides are `ResRef = FixedSizeString<8, strnicmp>` (`includes/ie_types.h:104`),
  i.e. `CString.h:184–190`'s case-insensitive `operator==`.
- **Divergence:** a randitem cell spelled `up`/`NO_DROP` is not recognised and falls through to
  `itm.ItemResRef = parts[0]`, so the spawn asks for a literal `up` item. That such cells exist
  is proved by upstream's own upgrade switch (`Interface.cpp:3378–3384`, `case 'P': case 'p':`).
  The port already has `resRefEquals` (used at `GameData.js:1154` for this reason).
- **Direction:** compare with `resRefEquals(pickedItem, "UP")` / `resRefEquals(parts[0], "no_drop")`.

### GD-2 SetExpansion drops the `value == 0` limb (PlayMode = 2 + re-place every PC)

- **Port:** `core/Game.js:1339–1346` — sets `expansion`, fires `EF_EXPANSION`, stops.
- **Oracle:** `core/Game.cpp:2360–2383` — the same two steps, then
  `case 0: core->GetDictionary().Set("PlayMode", 2); int i = GetPartySize(false); while (i--) { InitActorPos(GetPC(i, false)); }`
- **Divergence:** the whole `switch` is missing, and the port's comment cites a range that ends
  exactly where the port stops, so the omission is invisible to a reader. `SetExpansion(0)` is
  reachable from the shipped `MoveToExpansion` action (`GameScript/Actions.cpp:658` →
  `ActionLinks.js:7282`): upstream moves the party to the EXPANSION start rows of
  `start/startpos.2da`; the port leaves it standing.
- **Direction:** port the `case 0` limb after the event flag (upstream's `while (i--)` visits
  `size-1 … 0`).

### GD-3 GetMap(area, change=true) drops the AREA_OVERRIDE `Maze.CustomizeArea` call

- **Port:** `core/Game.js:400–412` — `changeMap`/`setupAmbients`/`changeSong`/`infravision`, return.
- **Oracle:** `core/Game.cpp:706–714` — after the same four calls,
  `if (core->HasFeature(GFFlags::AREA_OVERRIDE) && sE) sE->RunFunction("Maze", "CustomizeArea");`
- **Divergence:** for an `AREA_OVERRIDE` game (PST) the per-area customization pass never runs,
  so areas are entered without their scripted customization. The private
  `#runGUIFunction` helper already exists (`Game.js:631`).
- **Direction:** after `this.infravision()`, guard on `hasFeature(GFFlags.AREA_OVERRIDE)` and run
  `Maze`/`CustomizeArea`.

### MAP-1 NPCBump fallback effect uses the ticks timing mode instead of the seconds timing mode

- **Port:** `core/Map.js:892` — `createEffect(opcode, 1, 0, FX_DURATION.INSTANT_LIMITED_TICKS)` with
  `fx.Duration = game.time.round_sec`.
- **Oracle:** `core/Map.cpp:554` — `EffectQueue::CreateEffect(npcBumpRef, 1, 0, FX_DURATION_INSTANT_LIMITED)`.
- **Divergence:** `FX_DURATION_INSTANT_LIMITED` is `0`, `..._TICKS` is `10` (`Effect.h:33,43`).
  Mode 10 installs the raw number as ticks (`EffectQueue.js:1127–1138`), mode 0 goes through
  `prepareDuration` (seconds → ticks, ×15). With `round_sec = 6` upstream bakes 90 ticks and the
  port bakes 6, so the cutscene stuck-actor nudge expires 15× too early and the actor stays
  blocked — the exact stall the upstream comment says this exists to fix.
- **Direction:** use `FX_DURATION.INSTANT_LIMITED` (0), keeping `Duration = round_sec`.

### MAP-2 ClearSearchMapFor / BlockSearchMapFor become silent no-ops when the map has no tile props

- **Port:** `core/Map.js:1207–1215` — `if (this.tileProps) clearSearchMapFor(...); else this.services.clearSearchMapFor?.(actor);`
  (same shape for `blockSearchMapFor`).
- **Oracle:** `core/Map.cpp:701–709` — one unconditional limb each; `tileProps` is a by-value
  member that always exists.
- **Divergence:** no provider for either services key exists anywhere in the repo, so with
  `tileProps` falsy both are total, silent no-ops (rule 12): actor footprints are never stamped
  or released, so pathing treats actors as ghosts and stale blocking footprints persist. Every
  caller (`deleteActor`, `removeActor`, `purgeArea`, `bumpAway`, `bumpBack`, `moveTo`, `doStep`,
  `jumpActors`) is affected.
- **Direction:** make the no-`tileProps` limb log once per map instead of vanishing (the sibling
  adapters in the same block at least fall back to a conservative constant).

---

## P2

### INV-4 DropItemAtLocation's gold is a bare object literal and skips SanitizeItem

- **Port:** `core/Inventory.js:1544–1550` — `const goldItem = { Usages: [0, 0, 0], Flags: 0 };` and
  `createItemCore(..., this.services)`.
- **Oracle:** `core/Inventory.cpp:883–888` — `CREItem* gold = new CREItem(); CreateItemCore(gold, core->GoldResRef, BaseStats[IE_GOLD], 0, 0, 0)`.
- **Divergence:** (1) the pile is not a `CREItem` — no `Weight` (-1), no `MaxStackAmount` (0), no
  `Expired` — so `resolveExpiry` throws on it and `mergeItems`' `MaxStackAmount &&` guard can
  never merge a second gold drop; (2) `createItemCore` ends in `svc.sanitizeItem?.(item)`
  (`GSUtils.js:579`) but is handed `this.services`, which has no `sanitizeItem` key, so
  `SanitizeItem` never runs: no `IE_INV_ITEM_MOVABLE`/`STACKED`/`IDENTIFIED`/`DESTRUCTIBLE`
  flags and no cached `MaxStackAmount`.
- **Direction:** build a real `CREItem` and hand `createItemCore` the Inventory's own `svc()`.

### INV-5 CacheWeaponInfo's launcher block is a silent `if` around an upstream assert

- **Port:** `core/Inventory.js:1435–1439` — `if (launcherHeader) { wi.range = launcherHeader.Range + 1; … }`
- **Oracle:** `core/Inventory.cpp:1479–1484` — two `assert`s then unconditional `wi.range/itemtype/prof/enchantment` assignment.
- **Divergence:** with a missing/header-less launcher the port keeps **stale** `wi.*` values
  (`range` is not reset at the top of the function) and does not log, while the function's other
  early-outs do log — a rule-12 swallow in an actor that then attacks with another weapon's range.
- **Direction:** log the invariant break and reset, then run the block unconditionally.

### INV-6 Item.GetEffectBlock's EFFECT_PRESET_TARGET override never runs (unwired `overrideTarget`)

- **Port:** `core/Item.js:364` (`overrideTarget = () => false`) and `:392`.
- **Oracle:** `core/Item.cpp:76–78` + `core/EffectQueue.cpp:2332–2338` — `Opcodes[fx->Opcode].Flags & EFFECT_PRESET_TARGET`.
- **Divergence:** the law exists (`EffectQueue.js:1785 overrideTarget()`) but the seam is wired
  nowhere, so `presetTarget` opcodes (e.g. `Sequencer:Activate`, `FXOpcodes.cpp:691`) keep their
  file target instead of being forced to `FX_TARGET_PRESET`, changing whether they land in the
  self queue or the projectile queue. Spells (`Spell.cpp:396`) are affected the same way.
- **Direction:** wire `overrideTarget` from `opcodeFlags(fx.Opcode) & EFFECT_FLAGS.PRESET_TARGET`.

### GD-4 GetDream reads `restmovies`, which the port never fills

- **Port:** `core/Game.js:177` (`this.restmovies = []`) and `:1259–1264`.
- **Oracle:** `core/Game.cpp:87–97` fills `restmovies[0..7]` from `restmov.2da` column 0 in the
  constructor; `:1694–1703` indexes it.
- **Divergence:** nothing in the tree ever writes `restmovies`, so `getDream()` returns `""` for
  every area whose `Dream[daynight]` is empty. Latent (the live `restParty` path goes through
  `getRestMovie()`), but the public accessor carries a dead law.
- **Direction:** populate `restmovies` from `restmov` column 0 as the oracle does, or make
  `getDream` delegate to the already-correct `getRestMovie` path — not both behaviours for one law.

### GD-5 GetSpellProt's JSDoc contradicts its own constant (and GameData.h)

- **Port:** `core/GameData.js:1611–1619` — "the default badEntry (all fields zero …)".
- **Oracle:** `core/GameData.h:41–45` — `struct IWDIDSEntry { ieDword value; ieWord stat = USHRT_MAX; … }`.
- **Divergence:** the sentinel is not all-zero (`stat = 0xffff`) and the same file says so at
  `:106–108`. A reader trusting the comment would zero `stat` and silently change
  `checkIWDTargeting`'s `STI.INVALID` guard.
- **Direction:** reword to name `stat = USHRT_MAX` with the `GameData.h:43` cite.

### GD-6 The item/spell caches are keyed case-sensitively where upstream's ResRef caches are not

- **Port:** `core/GameData.js:821`, `:839` → `core/Cache.js:26–42` (plain `Map`).
- **Oracle:** `core/GameData.cpp:156`, `:185` with `core/Cache.h:100–101` — `RCCache<ResRef, V, CstrHashCI>`,
  case-insensitive.
- **Divergence:** `GetItem("sword01")` and `GetItem("SWORD01")` are one entry upstream and two in
  the port, each with its own refCount, so `freeItem`'s `decRef` can never evict the other — a
  retention the C++ does not have (rule 21). Latent (no shipped caller mixes case), but the
  divergence is in the cache line, not in a caller.
- **Direction:** normalise the key in `getItem`/`getSpell`/`freeItem`/`freeSpell` (or give
  `RCCache` a `CstrHashCI`-equivalent comparator).

### GD-7 ConsolidateParty never frees the bardsong spell it fetched

- **Port:** `core/Game.js:1704–1714` — `getSpell(spellRef)` … `setModalSpell(...)`, no release.
- **Oracle:** `core/Game.cpp:324–331` — the same, plus `gamedata->FreeSpell(spell, spellRef, false);`
- **Divergence:** every `ConsolidateParty()` on a party whose `QuickSpells[0]` is a song leaks one
  cache reference; the port never calls `freeSpell(..., true)` anywhere, so nothing is evicted
  today, but the get/free pairing is broken.
- **Direction:** add the `freeSpell(spell, spellRef, false)` in the song branch.

### MAP-3 ExecuteScript clears the dead script's slot; upstream's `script.reset()` is a no-op on a copy

- **Port:** `core/Scriptable/Scriptable.js:616–619` — `script.dispose(); if (this.Scripts[this.scriptLevel] === script) this.Scripts[this.scriptLevel] = null;`
- **Oracle:** `core/Scriptable.cpp:345–352` — `auto script = Scripts[scriptLevel];` (a `Holder`
  **copy**, refCount 2), `if (script->dead) script.reset();` → the slot keeps the dead script.
- **Divergence:** a script that replaced itself from inside its own `Update`
  (`SetScript` marks `dead` when it is `running`, `Scriptable.cpp:125–129`) stops running in the
  port but keeps evaluating response blocks upstream (`GameScript::Update` has no `dead` test,
  `GameScript.cpp:1859–1875`). Player-visible: a creature whose AI script cleared itself keeps
  running its old triggers for the rest of the area in GemRB and goes inert in the port.
- **Direction:** restore the oracle's literal behaviour (leave the slot occupied) — or keep the
  removal and record it as a deliberate deviation. Not left as an undocumented JS-only branch.

### MAP-4 AddActor recomputes walk speed from a branch upstream does not have

- **Port:** `core/Map.js:1186` — `if (this.tileProps) actor.setSpeed(false);`
- **Oracle:** `core/Map.cpp:1742–1753` — `AddActor` never touches speed; `SetSpeed` is driven by
  `SetAnimationID` (`Actor.cpp:432`).
- **Divergence:** the port adds a branch _and_ conditions it on `tileProps`, so the same
  `addActor(actor, true)` silently overwrites `walkScale` (dropping a MOVEMENTRATE a spawn just
  wrote) with props and does not without — behaviour depending on whether the search map decoded.
- **Direction:** drop the branch and rely on `setMap`/`setAnimationID`'s derivation.

### MAP-5 UpdateFog silently does nothing when the map has no fog bitmaps

- **Port:** `core/Map.js:1512–1516` — `if (!this.visibleBitmap) { this.services.updateFog?.(); return; }` (no provider exists).
- **Oracle:** `core/Map.cpp:3086–3094` — `if (!core->InCutSceneMode()) VisibleBitmap.fill(0);`
  then the whole actor/exploration/spawn pass unconditionally.
- **Divergence:** on such a map fog never clears, `IsExplored`/`IsVisible` never change and —
  the non-drawing half that matters — `TriggerSpawn` never runs, so wandering spawns never fire,
  silently.
- **Direction:** drop the early return so the actor/spawn half always runs; guard only the
  bitmap fill, logging once.

---

## Verified clean (do not re-audit)

Full lists with line ranges live in each slice's own section; the condensed version:

- **Inventory** — every constant/table (`ASI_*`, `SLOT_*` incl. `UMD`/`IW_NO_EQUIPPED`, every
  `IE_INV_ITEM_*`, `EQUIP_*`, `SLOT_EFFECT_*`, `WEAPON_*`, `EF_ACTION`/`EF_UPDATEANIM`,
  `HCStrings`); the whole slot-helper family vs `Inventory::Init`/`Get*Slot`; every Inventory
  member incl. `killSlot`, `addSlotItem`, `equipItem`, `cacheWeaponInfo`, `dropItemAtLocation`,
  `whyCantEquip`, `sanitizeItem`, `findStealableItem`; the `Item.cpp` inventory limbs
  (`getWeaponHeader*`, `getExtHeader`, `getDamagePotential`, `useCharge`, `getEffectBlock`).
- **GameData/Game** — `Explore`, the item/spell/effect caches (except casing), store cache,
  `GetXPBonus`, ability tables, special spells, fist/monk/weapon-style bonuses, item sounds,
  trap/summon/difficulty rules, colour tables, factory resources, `loadCreature`; and on the Game
  side `findPC`/`getPartySize`/`addNPC`/`delPC`/`reversePCs`, `joinParty`, `leaveParty`,
  `updateScripts` (the tick order), `selectActor`, XP/reputation/gold/`advanceTime`, `restParty`
  - `castOnRest`, map load/add/del, `checkForReplacementActor`, banter/bored/area-comment,
    `initActorPos`, `infravision`, tint/weather/song laws.
- **Map/Scriptable/Movable** — `UpdateScripts` and its whole split, the movement phase, actor
  lists, every lookup and iterator getter, the searchmap/traversability leg, travel/exits, spawns,
  `PurgeArea`/`CanFree`, fog, the misc Map surface; and all of `Scriptable::Update`/`TickScripting`/
  `ExecuteScript`/`ClearActions`/`ProcessActions`/`SetScript` and all of `Movable`.
- Not present in this oracle, so nothing to audit: `Game::Update` (the tick order lives in
  `UpdateScripts`), `Game::RemoveNPC` (`DelPC`/`DelNPC`), `Map::GetTileIndex` (no counterpart).
- `Map::locals` inherits from `Scriptable` in both, so area-script variables share one object in
  both — `ieVarsMap` mirrors `FixedSizeString<32, strnicmp>` folding.

## Fix status

Tracked per finding in [`found-issues.md`](../../found-issues.md) (rule 18). This file is the record of
the audit itself; rows move to [`found-issues-archive.md`](../../found-issues-archive.md) once fixed.

# Round 20 — slice 03: inventory, equipment, containers, commerce

Repo `truthfulness-sweep` @ r2207 (`6fd42a80`), oracle `_refs_/gemrb-master/gemrb`, real data
`_blobs_/Baldur's Gate II Enhanced Edition` (BG2:EE). Review only: nothing outside this file and
`grb-tmp/review20/inventory/` was written.

## Verdict

1. The store _engine_ is in good shape: `core/Store.js` is line-for-line faithful to
   `core/Store.cpp`, and the real-data price chain reproduces the oracle's arithmetic exactly
   (probe 3: 125 gp quoted and charged, 20 gp paid back on the resale).
2. The store _GUI seams_ are not: two of the four service panes call facade names that the boot
   facade does not define (`restParty`, `getRumour`) behind `?.`, so a rented room charges gold and
   never rests, and no drink or donation ever produces a rumour.
3. The census that was supposed to catch exactly this (`r2066`) only scans the literal identifier
   `svc.`, so both defects live behind `svcInner` and it reports "0 unbound" while the
   `RENAMED` list asserts the `RestParty` rename landed.
4. Inventory laws I could execute on real data — stack cap, class gating, container deposit,
   the amount-window clamp, the W19-S4-07 deposit seam — all behave.
5. The mechanics pages for this slice are unusable as evidence: every GemRB.js link points into
   `packages/sim/` and `apps/web/`, which no longer exist, and their GemRB.js column contradicts the
   shipped engine in both directions.

## Rows

```
Id:      R20-S3-01
UTC:     2026-12-08T18:52Z
Severity: P1
Kind:    DEAD
Subsystem: stores/rent (inn rooms)
Port:    packages/engine/src/GUIScripts/GUISTORE.js:2159–2167 (`svcInner.restParty`), 2103–2192 (RentRoom/RentConfirm)
Oracle:  GUIScripts/GUISTORE.py:1935–1963 (RentConfirm → RestParty(18,1,healFor)); plugins/GUIScript/GUIScript.cpp:11597–11635
Finding: RentConfirm charges the room with `session.rentRoom(index)` and then asks for the rest
         through `svcInner.restParty?.(18, 1, healFor)` — a camelCase name that is not on the boot
         facade (the upstream binding is `RestParty`, `GUIScript.js:4387` in PY_BINDINGS).
         The optional call returns undefined, the `?? { Error: true, ErrorMsg: -1 }` fallback fires,
         and the pane shows GUISTORE:10 with `getString(-1)`. A player who rents a room pays the
         tier price, gets no rest at all (no HP, no fatigue reset, no spell/item recharge, no time
         passed) and is shown a blank error box; the button then stays usable, so the gold can be
         sunk repeatedly.
Evidence: probe `grb-tmp/review20/inventory/p11-rent.mjs` on the real BG2:EE inn BDBART01
          (type 2, rooms 0b1111, prices [1,6,10,16], restheal 1,2,3,4):
            rent tier 0: {"ok":true,"cost":1} gold 100 -> 99 hp 5 -> 5
            rent tier 1: {"ok":true,"cost":6} gold 99 -> 93 hp 5 -> 5
            (await svc.restParty?.(18,1,2)) -> undefined; fallback -> {"Error":true,"ErrorMsg":-1}
            typeof svc.RestParty = function
          i.e. the price, the deduction and the missing rest are all real, and the seam that
          would have done the work exists one identifier away.
Status:  open
```

```
Id:      R20-S3-02
UTC:     2026-12-08T18:52Z
Severity: P2
Kind:    DEAD
Subsystem: stores/donation (temple rumour)
Port:    packages/engine/src/GUIScripts/GUISTORE.js:1752–1760 (`svcInner.getRumour`), 1738–1773 (donateGold)
Oracle:  GUIScripts/GUISTORE.py:1815–1836 (donarumr RUMORRATE → GetRumour(RumourChance, TempleRumour)); GUIScript.cpp:10104–10115 (GetRumour)
Finding: `donateGold` computes the donation rumour law correctly — donarumr.2da's RUMORRATE ×
         donation capped at 100 (GUISTORE.py:1815–1821) — and then throws the result away because
         the lookup goes to `svcInner.getRumour`, which the facade does not define (the binding is
         `GetRumour`). The `?? -1` makes `text > -1` false, so the textarea only ever prints the
         good/fail feedback line. Donations still charge gold and still raise reputation, but the
         temple can never tell the player anything, which is the only gameplay return on a
         donation besides reputation.
Evidence: probe `grb-tmp/review20/inventory/p4-alias-census.mjs`: for GUISTORE.js the facade
          matches for every `svc.`/`svcInner.` name except `getRumour` and `restParty`
          ("MISSING on facade (2): getRumour, restParty"); probe `p8-laws.mjs`:
          `svc.getRumour?.(100,'RUMORA') = undefined` while `svc.GetRumour` is a function.
          donarumr.2da on the disc is RUMORRATE=3 (probe 2), so a 200 gp donation should roll a
          100 % rumour and prints nothing.
Status:  open
```

```
Id:      R20-S3-03
UTC:     2026-12-08T18:52Z
Severity: P2
Kind:    DEAD
Subsystem: stores/drinks (tavern rumour)
Port:    packages/engine/src/GUIScripts/GUISTORE.js:1955–1958 (`svcInner.getRumour`), 1916–1964 (gulpDrink)
Oracle:  GUIScripts/GUISTORE.py:1906–1932 (GulpDrink → GetRumour(Drink['Strength'], TavernRumour))
Finding: Same dead seam in the tavern pane. The intoxication gate (>80, :1920–1922), the price
         charge (`session.buyDrink`) and the `IE_INTOXICATION += Strength` write are all ported and
         run; the rumour text — the entire point of buying a drink in BG2 — is looked up through
         the undefined `getRumour` and dropped. The player pays, gets drunk, and the textarea stays
         empty apart from the "too drunk" line.
Evidence: probe `p4-alias-census.mjs` (GUISTORE MISSING: getRumour, restParty); `p8-laws.mjs`
          `svc.getRumour?.(100,'RUMORA') = undefined`. The tavern stock is real: GORCH and OHNBARKE
          are the two type-1 taverns on the disc with 7 drinks each and rumour resref RUMORA
          (probe 6).
Status:  open
```

```
Id:      R20-S3-04
UTC:     2026-12-08T18:52Z
Severity: P3
Kind:    DEAD
Subsystem: stores/temple cures
Port:    packages/engine/src/core/StoreSession.js:685–693 (`buyCure`)
Oracle:  GUIScripts/GUISTORE.py:1734–1746 (GetRealCurePrice) + :1872–1904 (BuyHeal)
Finding: `StoreSession.buyCure` has no caller anywhere in `packages/engine/src` (only two test
         call sites). It is also wrong on its own terms: it charges `c.Price`, the raw STO price,
         where the GUI's live path charges `GetRealCurePrice` — raisdead.2da's VALUE for the
         shopper's class-level sum for SPPR504 and 150 % of it for SPPR712. The temple data makes
         the difference real (BHELM carries 10 cures; raisdead row 7 = 800, row 9 = 800, default
         30000 for a class level sum past 40). Whoever wires this helper next inherits a
         price law that contradicts the only live one, and — because `buyHeal` already debits gold
         before calling `ApplySpell` — a double charge on the same click.
Evidence: `grep -rn "\.buyCure(" packages/engine/src` → 0 hits; 2 hits in tests.
          probe `p2-tables.mjs`: raisdead rows=40 cols=1 default="30000", rows 1=[100] … 7=[800]
          … 9=[800]; probe 6: BHELM type=3 cures=10, HELMPR cures=9.
Status:  open
```

```
Id:      R20-S3-05
UTC:     2026-12-08T18:52Z
Severity: P3
Kind:    TEST-GAP
Subsystem: GUI facade census (r2066)
Port:    packages/engine/test/r2066-svc-names.test.js:71 (`/svc\.([A-Za-z_][A-Za-z0-9_]*)/g`), :31–40 (RENAMED)
Oracle:  plugins/GUIScript/GUIScript.cpp:12810–13136 (GemRBMethods: the upstream names that must be used)
Finding: The census matches the literal identifier `svc.` only. A GUI script that renames its
         parameter — `bindStoreDonateWindow`'s `donateGold(svcInner)`, `bindStoreRentWindow`'s
         `rentConfirm(svcInner, …)` — becomes invisible to it, and that is precisely where both
         missing names live. So the suite reports "every name a GUI script reads exists on the boot
         facade" (UNBOUND empty by construction) while two are absent. The same test's `RENAMED`
         list asserts `RestParty` "landed" among the r2067–r2070 renames, which is true for the
         other seven files and false here: GUISTORE.js:2162 still calls `restParty`.
Evidence: probe `p4-alias-census.mjs` adds the aliases and immediately reports
          "GUISTORE: 21 names … MISSING on facade (2): getRumour, restParty" against the same live
          facade r2066 builds; the other four files of the slice report 0 missing.
Status:  open
```

```
Id:      R20-S3-06
UTC:     2026-12-08T18:52Z
Severity: P3
Kind:    STALE
Subsystem: docs/mechanics (inventory.md, commerce.md)
Port:    docs/engine/mechanics/items/inventory.md:23–24,84–85; docs/engine/mechanics/items/commerce.md:23–25,95
Oracle:  core/Store.cpp:280–324, GUIScripts/GUISTORE.py:1747–1801 (what the pages claim GemRB.js does)
Finding: Both pages describe `packages/sim` as the port under review. There is no `packages/sim`
         and no `apps/web/main.js` (packages/ holds engine, platform-node, platform-web, sdl; apps/
         holds cli and game), so four of the five GemRB.js links in this slice are 404s. The prose is
         wrong in both directions on top of that: commerce.md:108 says "GemRB.js uses a flat one
         displayed reputation point per 100 gp … and leaves the rumour … open" while the engine
         ports IncreaseReputation over reputati.2da rows 8/4 and the donarumr rumour;
         commerce.md:32 says "Charisma and the store opt-out flag are absent" while
         StorePricing.js:36–38 and `getCharismaBonus` implement both (chrmod[15] = −5 … chrmod[19..24] = −25,
         chrmod[25] = 0 on the disc); commerce.md:90 says the inn service "restores the party to full HP and
         clears the internal death flag" while the ported path does not rest at all (R20-S3-01);
         inventory.md:83–85 points item use at `packages/sim/src/spells.js#L1548`.
         Anyone using these pages to decide what is left to do is misled in both directions.
Evidence: `ls packages/` → engine, platform-node, platform-web, sdl; `ls apps/` → cli, game;
          `ls apps/web/main.js` → absent; `grep -rn "packages/sim" docs/engine/mechanics/` → 18
          links (this slice's four above). Engine side: GUISTORE.js:1663–1672 (increaseReputation),
          StorePricing.js:36–38, probe 2 chrmod = [0×15, −5, −10, −15, −20, −25×5, 0].
Status:  open
```

## Verified clean

- verified clean: **price chain on real data** — SHOP05 (sell 140, buy 30, dep 5, steal-fail 45);
  with CHR 18 (`chrmod[17]` = −15) and reputation 120 (`repmodst` col 11 = 100) the independent
  derivation is `floor(100 × floor((140−15) × 100/100) / 100) = 125`, and
  `session.purchasePrice` returns 125; the buy charges 125 (5000→4875) and the resale quotes and
  pays 20 (buy markup 30 − 4×5 depreciation, floored at 20 %; 4875→4895). Probes 3 and 6.
- verified clean: **Store.cpp port** — `acceptableItemType`, `isItemAvailable`, `getItem`,
  `findItem`/`findItemExact`, `countItems`, `rechargeItem`, `identifyItem`, `addItem` (incl. the
  bg2 round-up of differing stack sizes and the `Usages[0]==0` repair), `removeItem`,
  `removeItemByName` all match `core/Store.cpp:50–347` statement for statement, including the
  `Type < StoreType.BG2Cont` guard at `Store.cpp:112` and the bag/flag recharge truth table
  (`Store.cpp:246–261`). Read line-by-line; probe 3 exercises the buy/sell/identify paths.
- verified clean: **W19-S4-07 (the store deposit seam) is closed** — `StoreSession.storeServices`
  (StoreSession.js:184–190) spreads `stockServices` (`{ game }`) and adds `getItem`/`hasFeature`,
  and all four `Store.addItem` sites pass it (:399, :508, :620, :633). Probe 8 gives a real SHOP05
  entry a `triggers` object and sets `HasTriggers`, deposits an item, and captures zero `Store`
  warnings; `getRealStockSize(shop.stockServices)` = 24 with the shopper bag. The
  `GameScript/ActionLinks.js:1742` site passes its own `shopperBag`.
- verified clean: **containers** — BG2:EE ships 47 container STOs, all `type 5` (IWD2Cont:
  BAG01 capacity 5, BAG02* capacity 100), and `Store.isBag()` covers them (`Store.cpp:79–82`).
  Probe 8: depositing into BAG01 through `session.sell` moves the item (pc 5→4 items) with
  `gain 0`; `#sell` checks `Capacity <= getRealStockSize()` before anything leaves the pack
  (`GUIScript.cpp:7562–7567`), and `getBagDepositRefusal` names its refusals. Not executed: the
  capacity _refusal_ on real data — BG2 merging means seven SW1H01 deposits stay at three stock
  entries, and `GetRealStockSize` counts entries, not quantities (`Store.cpp:65–77`), so BAG01's
  cap of 5 was never reached.
- verified clean: **stack cap** — 50 + 50 arrows on real data merge to `[80, 20]` with
  `MaxStackAmount` 80 (probe 9). An over-cap stack created by an explicit charge count refuses to
  merge (`chunk <= 0 → ASI_FAILED`) exactly as `Inventory.cpp:2155–2172`; I first mistook the
  resulting `[90, 90]` for a defect and re-derived it as upstream's own law.
- verified clean: **item usability gating** — `ItemType.canUseItemType` matches
  `Interface::CanUseItemType` (`Interface.cpp:2926–3010`) including the two-handed shield-bit
  strip and the `feedback`-only flg arm; on real data a mage is refused SW1H01/BLUN01/SW1H07/
  SW2H01/HAMM01 while a fighter and a paladin are allowed, and STAF01 is usable by all three
  (probe 9). `Actor.checkUsability` follows `Actor.cpp:CheckUsability` itemuse.2da row for row
  (kit → kitlist col 6, alignment → aligns col 3, race → racetext, class → classes col 0/2).
- verified clean: **cursed-item quirk** — both refusals exist on both sides: `unEquipItem`
  (`Inventory.js:1121` ≡ `Inventory.cpp:1081`), the drop path's Cursed/CantDropItem message
  (`GUIScript.js:869–870` ≡ `GUIScript.cpp:9319–9326`), the "cannot change equipment while holding
  a cursed weapon" gate (`Inventory.js:1582–1583, 1733` ≡ `Inventory.cpp:1766–1767, 1806–1807`)
  and the equipped-weapon check on equip (`GUIScript.js:1030` ≡ `GUIScript.cpp:9532`). This is a
  reading, not an execution: probe 7's cursed block never ran (the script stopped on the bow line
  first), so the refusal is unpinned on real data.
- verified clean: **ranged equip and the ammo lookup on real data** — with BOW01 in weapon set 0
  (ITM header 0: AttackType 4 = BOW, ProjectileQualifier 1) and AROW01 (ItemType 5, MaxStackAmount 80) in quiver slot 11, `equipItem(35)` returns true and leaves `Equipped = -24` —
  `11 − SLOT_MELEE(35)`, upstream's own slotcode, which `GetEquippedSlot()` turns back into 11 —
  and `findRangedProjectile(1)` answers the same −24, i.e. the bow found its quiver
  (`Inventory.cpp:1095–1115` / `Inventory.js:1322–1335`). `findTypedRangedWeapon(0)` returns
  `SLOT_FIST` as upstream (`:1142–1146`). Probe 12. Per-shot ammo _consumption_ lives in the
  attack/projectile path, outside this slice's files, and is not covered here.
- verified clean: **amount window** — `openItemAmountWindow` clamps to `AmountInStock` (or 999 for
  infinite) at confirm, matching `ConfirmItemAmount` (`GUISTORE.py:1374–1384`), so the "select more
  than the stock" mismatch I looked for cannot reach the gold gate.
- verified clean: **identify price law and the double-charge question** — `identifyPressed`
  assigns `endGold = gold − IDPrice × count` inside the loop (GUISTORE.js:1318, 1348), which is
  upstream's absolute `GameSetPartyGold(EndGold)` including the "a refused identify is still paid
  for" quirk (ST-21, `GUISTORE.py:1470–1483`); the row is deselected by the redraw because
  `Flags & SHOP_ID` clears once IDENTIFIED is set, so a second press has nothing to charge.
- verified clean: **steal law** — `skill <= difficulty` refusal is the mirror of upstream's
  `if skill > difficulty` (`GUISTORE.py:1589–1599`), the difficulty is `Roll(1,100,StealFailure)`,
  failure routes to `stealFailed` (reputation via `getReputationMod(2)`, owner trigger, optional
  attack) and closes the pane. I could not get `canSteal` to answer true on the shipped SHOP05
  entry in probe 3 and did not chase it further — see "not verified".

## Probes (all under `grb-tmp/review20/inventory/`)

| probe                                | what it establishes                                                                                                |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------ |
| `p1-sto-census.mjs`, `p2-tables.mjs` | STO service census; raisdead/restheal/donarumr/repmodst/reputati/storespl contents                                 |
| `p3-store-flow.mjs`                  | real SHOP05: price derivation vs the port, buy/sell gold deltas, identify, facade name census                      |
| `p4-alias-census.mjs`                | the r2066 idea re-run over aliased receivers → the two missing facade names                                        |
| `p6-sto-census.mjs`                  | 172 STOs by type (0:80, 1:2, 2:23, 3:20, 5:47); raisdead column names and lookups                                  |
| `p7-inventory.mjs`                   | slot table shape of BG2:EE (0–38), the equip return values and `whyCantEquip`; its cursed block did not run        |
| `p8-laws.mjs`                        | stack-cap attempt, BAG01 deposit + `getBagDepositRefusal` name, W19-S4-07 trigger-store deposit, rest/rumour seams |
| `p9-usability-cap.mjs`               | stack cap 50+50, class gating on ten real weapons, BAG01 capacity                                                  |
| `p10-bow.mjs`                        | the one open usability question (BOW01) — see below                                                                |
| `p11-rent.mjs`                       | the inn path on BDBART01: charge, HP, and the dead rest seam                                                       |
| `p12-ammo.mjs`                       | ranged equip on real data: bow → `Equipped = −24`, `findRangedProjectile(1)` agrees                                |

## Not verified / needs data

- **BOW01 usability.** `canUseItemType(SLOT.WEAPON, BOW01, <synthetic fighter>)` returns 0
  (`unusable()` = 61 = `CantUseItem`, feedback strref 61) while XBOW01 and SLNG01 return 256 for
  the same actor, and the slot matrix row for ITEMTYPE 15 is 33024 (WEAPON|INVENTORY) as it should
  be. The port's `CheckUsability` is line-for-line `Actor::CheckUsability`, so the difference is
  data- or kit-driven; `createPartyMember` leaves `IE_KIT` at 0, which is what `bg2/CharGen3.py:15`
  does before a kit is chosen, and I could not settle whether a real kit-0 BG2 fighter is expected
  to be refused a plain short bow. Settle it by running the same `unusable()` over a CRE loaded
  from the disc (e.g. an authored archer), which needs the CRE→actor seam this probe did not build.
- **`canSteal` on SHOP05.** Probe 3 shows `pickpocket: 15`, store flags 0x0f (Steal bit set) and
  `canSteal: false`, with no ERROR log line, so the refusal comes from one of the
  `isValidStoreItem` arms I did not isolate (capacity is 0, so not that one). The steal _law_ is
  verified by reading and by `store-session.test.js`; the real-data answer is unverified.
- **Temple cures end to end.** Pricing is verified (`realCurePrice`, raisdead), the cast path is
  verified by reading (`svc.ApplySpell(pc, ref, ownerId)` → `ApplySpell(gs, globalID, ref, casterID)`
  with `actorOf` accepting the actor object, GUIScript.js:4612–4628), but no probe cast a cure on a
  real temple because the harness has no area and no live spell target.
- **Rest itself.** `svc.RestParty(18,1,2)` returns `{Error:true, ErrorMsg:16499}` headless (no
  area), so I verified only that the seam exists and is called by nothing in the rent path — not
  what it does to a hurt party.
- **Equipment effects at the right clock** (equip-effect apply/remove, two-weapon pairing).
  Probe 12 covers the ranged half; `addSlotEffects`/`removeSlotEffects` were read but not driven on
  real data: my probe used the quick-weapon slots wrongly (slot 35 is weapon _set_ 0, so
  `equipItem(35)` correctly returns false when set 0 is already equipped) and I did not rebuild it.
  The existing pins (`inventory-equip-laws.test.js`, `inventory-shield.test.js`,
  `boot-equipping.test.js`) are unit-level with authored fakes.

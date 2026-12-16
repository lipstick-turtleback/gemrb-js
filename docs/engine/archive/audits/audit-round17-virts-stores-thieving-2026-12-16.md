# Round 17 audit — every skipped virtual, the store session, and the thieving skills

Branch `truthfulness-sweep`, UTC 2026-12-16. Port = `packages/engine/src`, oracle =
`_refs_/gemrb-master/gemrb` (GemRB wins every behaviour dispute — AGENTS.md rules 1/11).
Three read-only audits ran in parallel; this page is their consolidated report and was
written **before** any fix landed (rule 20). Probe sources and raw data live under
`grb-tmp/round17/{virts17,store17,thief17}/` (rule 16: never committed).

Round 17's three lanes were chosen from round 16's two lessons: its only P2
(`TextArea::SizeChanged` never running `RecreateBuffer`) was invisible from inside the
port, so lane 1 mechanically censused **every** virtual in the oracle's core headers; and
its store work covered pricing but not the session object, so lane 2 audited
`StoreSession` + `GUISTORE` + the store half of `GUIScript.cpp` whole. Lane 3 audited the
thieving skills (trap detect/disarm, lock bash/pick, pickpocket, steal) end to end — the
seams that make a die roll happen at all.

## Totals

| lane                       | assertions                                       | matched | mismatched                         | findings                               |
| -------------------------- | ------------------------------------------------ | ------- | ---------------------------------- | -------------------------------------- |
| `virts17` — virtual census | **585** (537 live declarations + 48 body checks) | 583     | 2 (the same defect, reached twice) | 1 confirmed P2, 3 raised-and-disproven |
| `store17` — store session  | **92**                                           | 81      | 11 rows → 10 findings              | 4 × P3, 6 × P4                         |
| `thief17` — thieving       | **93**                                           | 88      | 5                                  | **1 × P1**, 1 × P3, 3 × P4             |
| **total**                  | **770**                                          | 752     | 18 rows → 16 findings              | 1 P1, 1 P2, 5 P3, 9 P4                 |

No crash, lost item or permanently wrong save state in the store lane; the P1 is in the
thieving lane and made two whole skills constant-valued on the live map path.

## Lane 1 — `virts17`: every virtual the port might have skipped

Scope: `_refs_/gemrb-master/gemrb/core/**/*.h` recursive (Audio, Logging, Scriptable,
Streams, Strings, System, Video, GUI, GUI/TextSystem) — **176 headers**, 78 declaring at
least one `virtual`/`override`, 117 class scopes, **626 declarations** (331 `virtual` +
295 `override`). 89 excluded as N/A in four buckets (30 destructors, 22 `= default`/
`delete`, 28 empty inline bodies, 9 platform/SDL-only). **537 live declarations** asserted
against the port: 433 implemented in the same class as the oracle declaration, 90 in
another port class/file (contracts, renamed classes, plugin impls), 13 in a documented
different shape verified equivalent, **1 not implemented**. 48 further checks read both
bodies for behaviour (47 matched, 1 hit — the same defect). Excluded as N/A in the
lifecycle bucket, `sizeChanged` was the single miss:

| id         | prio   | port location                                                                                                                                                    | oracle cite                                                                                                           | finding                                                                                                                                                                                                                                                                                                                                                                     | verdict              |
| ---------- | ------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------- |
| VIRTS17-F1 | **P2** | `core/GUI/Window.js` — no `sizeChanged`; four `setFrameSize` call sites (CHU-created windows and GUI script resizes) updated the frame and never the back buffer | `core/GUI/Window.cpp:118–124` `Window::SizeChanged` → `RecreateBuffer`; every `SetFrame`/`SetFrameSize` path calls it | A window resized after creation kept drawing into a buffer of its old size: probe `probe-window-buffer.mjs` shows a 200×40 frame over a 200×90 buffer, so the bottom 50 rows held stale pixels and `DrawWindow` composited the wrong rect. The port had a `setFrame` override folding "recreate the buffer" into the setter, but the fast path (`setFrameSize`) bypassed it | confirmed, **fixed** |

Raised and disproven (kept so the next census does not re-open them): `Control::SetText`
(28 empty-body virtuals are deliberate no-ops upstream), `Sprite2D::UpdatePalette`
(implemented on the palette owner, not the sprite), and `MoviePlayerControls::DrawSelf`
(an empty inline body upstream, so the port's absence is parity).

## Lane 2 — `store17`: the store session

Scope: `core/Store.js` (427 L) and `core/StoreSession.js` (740 L) against `core/Store.cpp`
whole, `Store.h`, the `GUIScript.cpp` store block (:7101–7850 plus `GameSetPartyGold`,
`StealFailed`), `GUISTORE.py` whole (2011 L) window by window, `Inventory.cpp:603–710` and
`Interface.cpp:3505–3540`. Probes: `probe-price.mjs` (20 000 randomised `getRealPrice`
cases + 12 named spot checks, **0 mismatches**), `probe-store.mjs` (20 000
`acceptableItemType`, 4 000 `addItem`, 4 000 `rechargeItem`/`identifyItem`, 2 000
`removeItemByName`, each run with `hasFeature` false and true — **0 mismatches in all
eight runs**), `probe-session.mjs` for the state-observable rows below.

| id          | prio | port location                                                                                                          | oracle cite                                                                                                                                         | finding                                                                                                                                                                              | disposition                                                                                      |
| ----------- | ---- | ---------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------ |
| STORE17-F1  | P3   | `GUISTORE.js` `transact` rhstore arm (`session.game.addGold`), `buyHeal`, `donateGold`                                 | `GUISTORE.py:1084`, `:1131`, `:1822` — `GameSetPartyGold(GetPartyGold()±X)` assignments                                                             | Using `Game::AddGold` differs from `GameSetPartyGold`: the port emitted the GotGold/LostGold float and clamped, and `donateGold` wrote through the raw game object                   | **fixed** — `StoreSession#setPartyGold` public, three sites use it                               |
| STORE17-F2  | P3   | `core/StoreSession.js` bag arm of `buy` → `#takeFromBag` answers `{ok:true, cost:0}`; `ASI.PARTIAL` treated as success | `GUISTORE.py:1040–1084` `BuyPressed` prices every selected row (`GetRealPrice(pc,"sell",…) * Purchased`) in both branches                           | Buying out of a container store is priced at 0 (free items) and a partial add reports success                                                                                        | **open** — needs `GetRealPrice` on the bag arm and `ASI.PARTIAL` handling; see `found-issues.md` |
| STORE17-F3  | P3   | `core/StoreSession.js:500` — `// (the IS_DROP sound … needs the audio seam; skipped with movies/sounds)`               | `GUIScript.cpp:7527–7531` — `OverrideSound(…, IS_DROP)` + `PlaySpeech(…, GUI)` after a successful buy/steal                                         | Every purchase was silent, justified by a false claim (both movies and speech audio are ported)                                                                                      | **fixed** — the `ChangeStoreItem` binding copies the resref before the transfer and plays it     |
| STORE17-F4  | P4   | `core/StoreSession.js` `identify()` — refused an already-identified item and any store without the ID flag             | `GUIScript.cpp:7541–7552` — `ChangeStoreItem(…, ID)` sets the bit and answers `ASI_SUCCESS`; the ID bit only gates the footer button (`:7098–7099`) | A scripted identify answered differently from the binding it ports; the port's own test pinned the extra refusal                                                                     | **fixed**                                                                                        |
| STORE17-F5  | P3   | `GUISTORE.js:819` `if (bag) price *= qty` with `bag = session.store.isBag()`                                           | `GUISTORE.py:1226–1227`, `Bag = GemRB.GetStore(STORE_BAG)` (`:441`) — the _righthand_ store, re-read every update                                   | The two-window `SellSum` multiplier keyed on the current store being a container instead of the righthand store, so the quoted credit was wrong whenever a container was merely open | **fixed**                                                                                        |
| STORE17-F6  | P4   | `GUISTORE.js` close-container button `if (bag \|\| rhstore)`                                                           | `GUISTORE.py:1264–1272` — `if Bag:` only                                                                                                            | The button was live for a current-store container, and pressing it tore down the store window with no righthand store to close                                                       | **fixed**                                                                                        |
| STORE17-F7  | P4   | `GUISTORE.js` `SellPressed` played `DEF_SOLD` only when the transfer succeeded                                         | `GUISTORE.py:1131–1132` — credit then `PlaySound(DEF_SOLD)` outside both branches (the loop's own note: "what if the transaction fails?")           | The sale sound was used as a success signal upstream does not use it for                                                                                                             | **fixed**                                                                                        |
| STORE17-F8  | P4   | `core/StoreSession.js:279–285` — `getBagDepositRefusal(...) ? None : Sell`                                             | `GUIScript.cpp:7206–7284` — one `AcceptableItemType(item->ItemType, Flags, type==0\|\|type==2)` call, no type branch                                | The bag-deposit action flags are computed by a different law than a normal store's                                                                                                   | **open** — one predicate for both paths; see `found-issues.md`                                   |
| STORE17-F9  | P4   | `GUIScript.js` `GetStore` dict                                                                                         | `GUIScript.cpp:7170–7173` — publishes `Depreciation`, `SellMarkup`, `BuyMarkup`, `StealFailure`                                                     | Four keys every mod and the FAQ read were missing from the dict                                                                                                                      | **fixed**                                                                                        |
| STORE17-F10 | P4   | `GUIScript.js` module `rhStore`, `GUISTORE.js` module `rhstore`                                                        | `GUIScript.cpp:6684–6689` — one `Interface`-owned righthand store                                                                                   | Two statics can disagree about whether a bag is open                                                                                                                                 | **open** — fold to the GUIScript.js one and read it from the script layer; see `found-issues.md` |

## Lane 3 — `thief17`: the thieving skills

Scope: `Highlightable` trap/lock code, `Actor` skill getters, the `CheckSkill`/`CheckStat`
triggers, `ActionLinks` `PickLock`/`Disarm`/`PickPockets`/`BashDoor`, `StoreSession` steal,
and the ARE door/trap import. 93 assertions; four probes
(`probe-trap-roll.mjs`, `probe-disarm{,2,3}.mjs`) exercising the live map path.

| id        | prio   | port location                                                                                                                                                                                                                                | oracle cite                                                                                                                                                   | finding                                                                                                                                                                                                          | disposition                                                                                                                     |
| --------- | ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| R17-TH-01 | **P1** | `core/Scriptable/Highlightable.js:197` (`detectTrap`), `:381`/`:375` (`tryDisarm` 2ed/3ed), `:223` (`tryBashLock` 3ed) read `services.roll`, supplied nowhere on the live path (`AREImporter.js:219–242`, `boot.js:5286–5372` `mapServices`) | `core/Scriptable/Highlightable.cpp:231` (`check = skill/2 + core->Roll(1, skill/2, 0)`), `:288` (2ed disarm), `:281` (3ed disarm), `:143` (bash `RAND(1,20)`) | Every live trap detect and disarm rolled **constant 0**: detect never fired, disarm always failed and sprang the trap; IWD2 lock bash the same. All four call sites were written correctly and never given a die | **fixed** — `mapServices` supplies `roll`, and the pickpocket seam now goes through `GetCreatureStat` (`GUIScript.cpp:214–215`) |
| R17-TH-02 | P3     | `boot.js` `pickpocket: (pc) => pc.getStat(IE.IE_PICKPOCKET)`                                                                                                                                                                                 | `GUISTORE.py:1591` → `GUIScript.cpp:214–215` — `RULES_3ED && StatIsASkill` ⇒ `actor->GetSkill`                                                                | The store steal check read the raw stat instead of the 3ed skill, so an IWD2 thief stole against the wrong number                                                                                                | **fixed**                                                                                                                       |
| R17-TH-03 | P4     | `GUIScript.js` `Roll` binding implemented only the looping arm                                                                                                                                                                               | `core/Interface.cpp:2252–2264` — `dice<1` ⇒ add, `size<1` ⇒ add, `dice>100` ⇒ `add + dice*size/2`                                                             | Scripted `Roll` differed from `core->Roll` in value and in RNG consumption                                                                                                                                       | **fixed** — the binding delegates to `core/RNG.js`                                                                              |
| R17-TH-04 | P4     | `Highlightable.js:31–34` cites `defsounds.h:26/27/28`; `AREImporter.js` cites `AREImporter.cpp:922`/`:923`                                                                                                                                   | `includes/defsounds.h:28/29/30`; `AREImporter.cpp:923/924`                                                                                                    | Off-by-one citations (values correct, comments lied)                                                                                                                                                             | **fixed**                                                                                                                       |
| R17-TH-05 | P4     | `core/GameScript/StatTriggerLinks.js:1561–1562`                                                                                                                                                                                              | `Actor.cpp:2168–2190`, port `boot.js:4416–4440`                                                                                                               | Comment claimed the skillstats system was "until ported" and absent ⇒ 0; it is ported and loaded every boot                                                                                                      | **fixed** — comment states the live path                                                                                        |

## Why the P1 happened (the rule this round adds)

Three of the four sites were _ported correctly_. The defect lived in the wiring: a
`services.roll` property that no production caller supplied, so `services.roll?.(…) ??
0` silently produced a real, plausible number. That is the same failure family as round
16's missing virtual — **an optional seam read through `?.` turns a wiring miss into a
constant**, and nothing logs it. The rule recorded in `decisions.md` r2107: a service the
oracle treats as `core->…` (a die, a timer, the audio channel) is _mandatory_ at every
call site the engine actually uses; the live construction site supplies it, and a
missing one is a logged wiring miss, not a zero.

## Not filed (checked, deliberately left alone)

- `PickPockets`' gold-item creation returning early on failure where upstream's
  `error()` is `[[noreturn]]`: the port's log-and-release is the rule-12-safe superset.
- `Store::acceptableItemType`'s `SELLABLE_CRITS_NO_CONV` and `SHOP_RECHARGE` feature
  switches: both feature states match the oracle in 8 probe runs.
- The two container-store statics, the deposit flag law and the bag purchase price are
  filed **open** rather than guessed at, because each needs a re-read of
  `GUISTORE.py:1040–1084` / `GUIScript.cpp:7206–7284` before a line changes (rules 11/26).

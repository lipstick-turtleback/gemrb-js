# Round 52 audit — using an item, and travelling the world map

Two read-only lanes on the two flows that sit either side of a click: what happens from choosing a
potions/scroll/wand to the effect landing (the `UseItem` path), and what happens from clicking a
world-map destination to the party arriving (the `WMP`/`WMP` graph, `MoveBetweenAreasCore` and the
map window). Each drove the port's real exports against an independent transcription of the GemRB
sources (`_refs_/gemrb-master/gemrb`, the behaviour oracle, rule 11) on real BG2:EE/BG1:EE data. No
lane modified a tracked file; their probes, transcriptions and logs stayed under
`grb-tmp/round52/`. No fix is included in this commit (rule 20): the findings below are the work
list.

## Totals

| lane   | probe                | subject                                                                                                                                                               |      points |     matched |     mismatched |
| ------ | -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------: | ----------: | -------------: |
| items  | `probe-b` BG2:EE     | `Item::UseCharge` (`Item.cpp:179–206`) over all 2 867 shipped `ITM`, every header, 7 charge patterns × expend on/off                                                  |     240 828 |     240 828 |              0 |
| items  | `probe-b` BG1:EE     | same over all 1 530 shipped `ITM`                                                                                                                                     |     128 520 |     128 520 |              0 |
| items  | `probe-b` both       | importer cross-check: `MaxStackAmount`, ext-header count, `Charges`, `ChargeDepletion` vs raw bytes                                                                   | 4 397 items |           — |              0 |
| items  | `probe-d` BG2:EE     | `Actor::UseItem`/`UseItemPoint` + `ChargeItem` + `UseCharge` + the projectile handoff, 14 shipped use items × charge × header × flags × aura × immobile × target kind |       4 752 |       4 752 |              0 |
| items  | `probe-d` BG1:EE     | same, 10 exported items                                                                                                                                               |       3 312 |       3 312 |              0 |
| items  | `probe-e` §1         | `GameData::GetItemUse` rows (`GameData.cpp:962–993`) vs the shipped `itemuse.2da`                                                                                     |          40 |          40 |              0 |
| items  | `probe-e` §4         | `Actor::GetItemSlotInfo` (`Actor.cpp:5955–5989`) + the `!Charges` gate + the quick-slot path                                                                          |          73 |          73 |              0 |
| items  | `probe-e` §3         | `EFFECT_PRESET_TARGET` reachability: which opcodes carry it, how many shipped `ITM` features sit on them                                                              |       4 403 |       4 403 |              0 |
| items  | `probe-f`            | `itemuse.2da` **column widths** (`GameData.cpp:980–987`) over all 8 shipped game-family tables                                                                        |          87 |          85 |  2 (`USE52-1`) |
| items  | `census-itemuse-2da` | the port's inlined table vs the oracle's `unhardcoded/<family>/itemuse.2da`, 8 families                                                                               |           8 |           8 |              0 |
| travel | A                    | WMP record decode                                                                                                                                                     |      15 858 |      15 858 |              0 |
| travel | B                    | the writer + status                                                                                                                                                   |         133 |         133 |              0 |
| travel | C                    | the graph law, 225 `CalculateDistances` runs + edge arithmetic                                                                                                        |      14 791 |      14 791 |              0 |
| travel | D                    | the travel path (`UseExit` → `MoveToNewArea` → `MoveBetweenAreasCore`)                                                                                                |      12 259 |      12 259 |              0 |
| travel | E                    | the map window                                                                                                                                                        |       4 102 |       4 071 | 31 (`WMT52-1`) |
| total  |                      |                                                                                                                                                                       | **429 167** | **429 136** |         **33** |

Every mismatched point is accounted for by the seven findings below. Beyond the differential
tables, the lanes also re-read and confirmed by measurement: `Item.useCharge`'s `MaxStackAmount` /
`header` clause selection, the importer's charge fields, `ResolveTableValue`'s structure (mcol
sentinel, the `classes`/`clastext` and `racetext`/`racedata` indirections, the row-name
re-resolution), `Inventory::BreakItemSlot`/`SetSlotItemRes`, the four `UseItem`/`UseItemPoint`
signatures and their `FindItem` skip loop, the WMP layout and byte-identical writer, the
`DistanceScale*4`-hours law, `CheckTravel` on 763 real travel regions, the roster dispatch order and
`MoveBetweenAreasCore`'s `VISIBLE|VISITED` bookkeeping.

## Findings

### Item use

#### USE52-1 · P3 · `itemuse.2da`'s MCOL/VCOL/WHICH are read 32-bit where the oracle reads `ieByte`

- **Port** `core/GameData.js:1558` (`which`), `:1563` (`mcol`), `:1564` (`vcol`) — the 32-bit default
  of `Table.queryFieldUnsigned` (`core/Table.js:97–99`).
- **Oracle** `core/GameData.cpp:982–984` — `QueryFieldUnsigned<ieByte>` → `TableMgr.h:57–60` →
  `strtounsigned<ieByte>` (`includes/globals.h:195–207`), which **clamps** to 255.
- **Divergence** `strtoul("-1")` is `ULONG_MAX`; the oracle clamps it to 255, the port keeps
  4 294 967 295. `mcol == 0xff` is a _sentinel_ — `ResolveTableValue`'s "index the table by the stat
  value itself" arm (`Actor.cpp:10127–10131`) — so on PST the port instead runs
  `tm->FindTableValue(4294967295, stat)`, finds no row, answers 0, and `stat & itemvalue` (`:10235`)
  passes for everyone: the faction/specific usability rows stop gating.
- **Measured** `probe-f`: 87 points, 85 matched, **2 mismatched** — the PST `FACTION factions -1 2 0`
  and `SPECIFIC avslots -1 0 0` rows (port 4 294 967 295 vs oracle 255). BG2:EE and BG1:EE
  contribute 0 (all their cells are 0…6). `census-itemuse-2da` shows the port's inlined copies are
  byte-identical to the oracle's, so the divergence is in the reader.
- **Fix shape** read the three byte columns at their declared width (`queryFieldUnsigned(i, n, 8)`).

#### USE52-2 · P4 · the STAT column is stored untruncated, so an unresolvable name checks stat 0

- **Port** `core/GameData.js:1561` — `stat: translateStat(...)`, storing the `ieDword` as-is;
  `translateStat` answers `0xffffffff` on a miss (`core/GameData.js:277`, `Interface.cpp:4169`).
- **Oracle** `core/GameData.cpp:980` — `static_cast<ieByte>(core->TranslateStat(...))`: a miss is 255.
- **Divergence** the port hands `0xffffffff` to `Actor.getStat`, which logs and answers 0
  (`Actor.js:1851–1858`, `Actor.cpp:444`); `0 & itemvalue` is 0, so the row always passes, where
  upstream reads a real (different) stat 255 and compares it.
- **Measured** inert on both installs (20/20 shipped cells match); armed by the same one-line law.
- **Fix shape** mask at the store (`& 0xff`).

#### USE52-3 · P4 · `EFFECT_PRESET_TARGET` never overrides on the item path: `itemServices` has no `opcodeFlags`

- **Port** `core/Scriptable/Actor.js:10896`, `:10998` pass `this.services.itemServices`, built at
  `boot.js:3880–3885` as `{ getProjectileByIndex, casterLevel, makeQueue, applyEffectQueue }` — no
  `opcodeFlags`; `Item.getEffectBlock` then warns once and returns false (`core/Item.js:373–386`).
- **Oracle** `core/Item.cpp:79–82` calls `EffectQueue::OverrideTarget`, which reads the process-wide
  opcode table (`EffectQueue.cpp:2332–2339`) and is available to every caller.
- **Divergence** an effect authored with a non-PRESET target on a flagged opcode stays SELF and is
  applied to the _user_ instead of travelling with the projectile. The port's equipping path
  (`Inventory.js:1412`) and spell path (`Scriptable.js:1365`) both carry the seam; only the two
  `useItem` sites miss it, and a real boot + one potion logs the missing-seam warning.
- **Measured** latent: the registry flags exactly one opcode (258, `Sequencer:Activate`) and 0 of the
  4 403 shipped `ITM` features sit on it.
- **Fix shape** add `opcodeFlags` to the `itemServices` bag.

#### USE52-4 · P4 · `AuraCooldown`'s fallback is a silent `6` where the oracle reads `attack_round_size`

- **Port** `core/Scriptable/Actor.js:10885`, `:10910`, `:10987`, `:11001` —
  `this.services.attackRoundSize ?? 6`.
- **Oracle** `Actor.cpp:9513/9525/9852/9876` reads `core->Time.attack_round_size`, which is **100** on
  this install; there is no default.
- **Divergence** only reachable if the seam is unwired, where a second potion would pass 16× too
  early — and nothing says so (rule 12).
- **Fix shape** keep the value but report the missing seam once.

### World-map travel

#### WMT52-1 · P2 · the travel-time tooltip resolves `HCStrings::TravelTime` as a TLK strref

- **Port** `core/GUI/WorldMapControl.js:447` — `this.services.getString?.(HCStrings.TravelTime)`, with
  `HCStrings.TravelTime = 184` (`includes/strrefs.js:198`).
- **Oracle** `core/GUI/WorldMapControl.cpp:247` — `core->GetString(HCStrings::TravelTime)` →
  `Interface.cpp:1376–1379` → `DisplayMessage::GetStringReference` (`DisplayMessage.cpp:122–125`) →
  the `SRefs` table loaded from **`strings.2da`** (`DisplayMessage.cpp:112–118`), indexed by the enum
  ordinal.
- **Divergence** verified on BG2:EE: `strings.2da` row 184 = **23084** = `"Traveling Hours"` (the
  literal `GUIMA.py:260` uses), while the port prints TLK **184** = `"As you would have it, Miss
Nalia. "`. The port's other tooltip writer (`GUIScripts/GUIMA.js:362`) already uses 23084, so the
  two disagree.
- **Measured** `probeE`: 31 of 4 102 map-window points, all this one string (`str184: 0` vs
  `str23084: 0`, `: 8`, `: 16`). Latent both sides: the reading runs only past
  `GetValue() == INVALID_VALUE` (`WorldMapControl.cpp:195`), and `GUIMA.py:176–182`'s
  `OpenTravelWindow(None)` sets `Value` to `INVALID_VALUE`, which fires no change
  (`Control.cpp:119–131`).

#### WMT52-2 · P3 · `WorldMap.getDistance` can answer `undefined`, and the caller then runs `AdvanceTime(NaN)`

- **Port** `core/WorldMap.js:533–537` — `if (entry) return this.Distances[index]` on an array
  `calculateDistances` only sizes for non-`NONE` directions (`:306`, `:315–316`);
  `GUIScripts/GUIMACommon.js:91` then runs `AdvanceTime(${hours * 300})`, and its only guards are
  `-1` and `0` (`GUIMACommon.py:26–37`).
- **Oracle** `core/WorldMap.cpp:483–490` reads out of bounds and has no defined value to copy.
- **Divergence** a JS `undefined` reaches arithmetic (measured `movement=1`,
  `advance=["AdvanceTime(NaN)"]`). Unreachable today: `getEncounterLink` bails when `GotHereFrom` is
  empty (`WorldMap.js:415–434`), so the two arrays are sized together.
- **Fix shape** answer the `-1` sentinel for an unsized table, so every caller reads "blocked".

#### WMT52-3 · P4 · `MoveToNewArea`'s `CT_GO_CLOSER` side effects are skipped when no actor is eligible

- **Port** `core/Map.js:1186–1193` returns before `:1194–1198` writes `game.worldMapArea` and calls
  `autosaveTravel`.
- **Oracle** `core/Map.cpp:266–278` performs both **unconditionally**, before the roster walk
  (`:335–354`).
- **Divergence** measured: port `false`, `worldMapArea` unchanged, 0 autosaves; the oracle would have
  moved the world-map position and written a save. Only a direct host/GUI call reaches it —
  `UseExit` always passes an eligible actor (`Map.cpp:361–395`).

## Disproven premises

Recorded so the next brief does not re-dig them.

- `LoadItemUse`, `GUIWMAP.py`, `Map::Travel`, `Map::GetTravelInfo`, `MoveGlobalsToAlternate`,
  `TravelToNextArea`, `Game::MoveToArea` and `SetSlotItem` (in `GUIScript`) do not exist. The real
  entry points are `GameData::GetItemUse`, `GemRB.CreateItem` → `SetSlotItemRes` → `SanitizeCharges`,
  `Map::MoveToNewArea`/`Map::UseExit`, `GameScript::MoveGlobalsTo`, `moveglobalsto` and `GUIMA.js`.
- `itemuse.2da` has **no** lookup key and **no** fallback row — it is a positional vector.
- `DropItem`/`EquipItem` have no wand branch; "using from a container" is not an upstream path.
- Zero charges neither destroys the item nor writes `Usages`: destruction follows `ChargeDepletion`,
  and a header with `Charges == 0` never depletes (`Item.cpp:191–194`).
- There are no "announced" travel flags and no `±` travel-time table: a plain hop is
  `DistanceScale * 4` hours, and the only `±` lives in the encounter arm.

## Could not measure

- **No C++ binary**, so every oracle value is a transcription of source, not a run. Two transcription
  errors were caught and corrected by the measurements (the `UseItemPoint` `UI_FAKE` gate and
  `FXOpcodes.cpp:4014`'s self-destruct effect); a same-direction pair would hide a divergence.
- **PST, IWD, HOW and IWD2 data are absent** from `_blobs_`. USE52-1 is argued from the shipped
  `itemuse.2da` text plus `globals.h:195–207` and the sentinel branch; how many PST items carry a
  faction/specific bit is uncounted, so its player-facing severity is a lower bound.
- **`CheckUsability` was not swept per item.** Its structure was read clause for clause against
  `Actor.cpp:10167–10258` and its two data inputs were probed, but a per-(actor × item) sweep needs an
  independent `ResolveTableValue` transcription, which was not built. No mismatch is claimed and none
  is ruled out for that function.
- **No browser, no live input, no audio/video.** The item path was driven through the port's exports
  rather than a mouse click, so the GUI frames between click and `SetupItemUse` are unmeasured; "the
  sound plays" is measured as "the seam was called with (9, 5)". The projectile was followed to
  `Map::addProjectile` (`core/Map.js:489–500`), not past its expiry.
- **Upstream's out-of-bounds `Distances`/`GotHereFrom` reads** are text-only (no binary), so WMT52-2's
  "no defined value" is a reading.

# Round 39 — save/load field completeness (promoted from the lane report, rule 20)

**Date:** 2026-12-16 · **Method:** a read-only lane drove the port's real save/load path over the
data the install actually ships (the brief's "two real BG2:EE saves" premise is false — the `save`
folder is empty and no `*.sav`/`*.gam` exists under `_blobs_`), then diffed field by field against
the oracle's `GAMImporter.cpp` / `SAV` pipeline.

The lane's probes stay gitignored under `grb-tmp/round39/saveload/` (48 files); this page is the
consolidated record, copied verbatim below so the fixes that follow cite a committed document
(rule 20). Findings: **F1 (P2)** an area creature's effect queue grows on every load, **F2 (P3)**
`zoomLevel` parsed but never applied, **F3 (P4)** area-animation order permutes across a round trip,
**F4 (P4)** save slots carry no `PORTRTn.bmp`.

---

# Round 39 — save/load field completeness (read-only audit)

Branch `truthfulness-sweep`, tree clean. Nothing tracked was modified; every probe and
this report live under `grb-tmp/round39/saveload/` (rule 16). No `npm test` was run.

- **Question:** when a real BG2:EE save is loaded and re-saved, does the port lose, zero
  or silently default any state?
- **Oracle:** `_refs_/gemrb-master/gemrb` (read only, no binary was executed — every
  oracle claim below is a _code_ citation, not an oracle run).
- **Port:** `packages/engine/src` at `1a8a466d`.
- **Probe input:** see "Data actually present" below.

---

## 0. Data actually present (the brief's premise does not hold)

The brief says two real BG2:EE saves ship at
`_blobs_/Baldur's Gate II Enhanced Edition/save`. **That directory is empty** (0 files;
`ls -la` shows only `.`/`..`). A `find` over `_blobs_` finds **no `*.sav` and no `*.gam`**
anywhere. There is therefore **no game-authored save** on this machine to round-trip.

What _is_ shipped and was used instead:

| Input                           | What it is                                                                                                                                                                                                                                                                                                                                          | Provenance                                         |
| ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| `BALDUR.shipped.gam` (10 324 B) | the one `GAM` resource the install ships (`chitin.key`, type `0x3F5`, name `BALDUR`, inside `data/Default.bif`) — the new-game campaign template: 0 party, 22 roster NPCs, no globals/journal/locations, `BALDUR.gam` of a fresh game                                                                                                               | extracted read-only by `extract-gam.mjs`           |
| `BALDUR.marker.gam` (10 636 B)  | the same GAM with **every** header field, globals (3), journal (2), saved/plane locations, familiars and two actor records (all PCStats/statistics fields) rewritten to distinctive markers; the last roster record is promoted to the single party slot. Encoder written from `GAMImporter.cpp`'s `Put*` functions, **not** from the port's writer | `mkgam.mjs`                                        |
| save A / save B (`000000007-…`) | saves **written by the port** from the shipped data, loaded and re-saved                                                                                                                                                                                                                                                                            | `c-runtime-roundtrip.mjs`, `y-multiarea-store.mjs` |

All findings below are therefore measured on **BG2:EE data the port read and wrote**, not
on a save produced by the retail engine. The consequence is listed under "Could not
measure".

---

## 1. Totals

| #   | Probe (file)                                                                                        | Assertion points                                      | Matched | Mismatched | New defects       |
| --- | --------------------------------------------------------------------------------------------------- | ----------------------------------------------------- | ------- | ---------- | ----------------- |
| P1  | shipped GAM: `parseGam` → `serializeGam` → `parseGam`, field by field (`b-format-roundtrip.mjs`)    | 232 (12 header fields + 22 actor records × 10 fields) | 232     | 0          | 0                 |
| P2  | marker GAM → real `loadSavedGame` → `saveGame` → field compare (`final-marker.mjs`)                 | 260                                                   | 229     | 31         | **1** (zoom, F2)  |
| P3  | port-authored save A → load → save B, every GAM field (`c-runtime-roundtrip.mjs`)                   | 306                                                   | 303     | 3          | 0                 |
| P4  | SAV/ARE structure and bytes across a load→save (`l-sav-are-roundtrip.mjs`, `y-multiarea-store.mjs`) | 15 (11 ARE sections + 4 SAV entries)                  | 13      | 2          | **2** (F1, F3)    |
| P5  | save-slot artifacts (`r-portraits.mjs`)                                                             | 2 (one per party member)                              | 0       | 2          | **1** (F4)        |
| P6  | repeated save→load→save growth series, 4 saves (`z-growth.mjs`, `z4-growth-who.mjs`)                | 7 (4 ARE sizes + 3 actor-18 CRE sizes)                | 0       | 7          | (evidence for F1) |

**Grand total: 822 assertion points, 777 matched, 45 mismatched. 32 mismatches are
explained by the oracle's own laws (§3); the other 13 belong to the four new defects
(F1 1, F2 2, F3 1, F4 2, plus the 7 growth-series points that are F1's evidence).**

GAM byte identity is impossible by construction, and correctly so: the shipped save
family carries a 100-entry **party-inventory table** at `0x1EF4` (20 B each, 2 000 B)
that upstream reads past and never writes — `GAMImporter.cpp:101–103` ("these fields are
not really used by any engine, and never saved"), port `GAMImporter.js:1025`
(`reader.seek(reader.Pos + 8)`). P1's output is 8 324 B vs 10 324 B in, and the byte diff
starts at the two inventory pointer dwords (`0x20`, `0x24`); every _persisted_ field is
equal.

---

## 2. Findings (ranked by whether a player can hit them)

### F1 — P2 — a loaded area creature's effect queue grows by its item-effect count on every load (measured on AR0602's Smoke Mephit), so the saved ARE grows without bound

- **Port:** `plugins/AREImporter/AREImporter.js:838` (`exportArea`'s `WriteActor`:
  `embeddedCre: writeActor(ac)` for every map actor), `plugins/AREImporter/AREImporter.js:424–511`
  (import: `importCreature` of the embedded CRE, then `actor.refreshEffects()`),
  `plugins/CREImporter/CREImporter.js` (the item equip path that re-applies an item's
  effects), `core/Scriptable/Actor.js:3878` (`refreshEffects` replays the queue).
- **Oracle:** `plugins/AREImporter/AREImporter.cpp:2208` (`PutActors` — every saved actor,
  one embedded CRE each) vs `AREImporter.cpp:1041–1180` (`GetActor` — the embedded CRE
  _is_ the actor's state); `core/Scriptable/Actor.cpp:2890–2894` (`RefreshEffects` replays
  the queue, it does not add to it).
- **Measured** (`z4-growth-who.mjs`, `z5-growth-detail.mjs`, `z8-effects.mjs`,
  `za-live-fx.mjs`; one created party member in AR0602, save → fresh boot → load → save,
  four times). The growing record is **actor 18 of AR0602, the Smoke Mephit
  (`MEPSMO01`, items `REGHP1`, `Immcloud`, `S1-2`)** — the other 31 actors and all
  sections are byte-stable:

  | save     | `ar0602.are` | sum of embedded CRE sizes | Smoke Mephit CRE | effects in it | live `fxqueue.effects` |
  | -------- | ------------ | ------------------------- | ---------------- | ------------- | ---------------------- |
  | authored | 93 849 B     | 43 992                    | 3 008            | 7             | 15                     |
  | C1       | 95 697 B     | 45 840                    | 4 856            | 14            | 22                     |
  | C2       | 97 545 B     | 47 688                    | 6 704            | 21            | 29                     |
  | C3       | 99 393 B     | 49 536                    | 8 552            | 28            | —                      |

  Exactly **+1 848 B per cycle = 7 × 264 B**, the V2.0 effect-record size; the queue grows
  by the same 7 in the _live_ actor (15 → 22 → 29), so the duplication is in game state,
  not only in the file. The GAM does not grow (66 852 B every cycle; the party's GAM CRE
  stays 884 B), so the duplication is confined to the ARE-embedded copy. A stat
  consequence (the items are `REGHP1` / `Immcloud` / `S1-2`) was **not** isolated.

- **Reachability:** every area that holds a creature carrying an effect item — AR0602
  alone has one at load — and every reload of it. The growth is linear and unbounded
  (rule 21's class: ~1.8 KB per area per load; 100 loads ≈ 180 KB).

### F2 — P3 — the saved zoom level is read but never applied, so the next save writes 100

- **Port:** `plugins/GAMImporter/GAMImporter.js:441` writes
  `zoomLevel: services.scalePercent ?? game.zoomLevel` (the boot always supplies
  `scalePercent`, `boot.js:8013–8026`), while the load only stores
  `game.zoomLevel` (`GAMImporter.js:168`) and `boot.js:7199–7223` (`runEnterGame`) never
  pushes it into the game control. `grep setScalePercent` over the engine finds no
  `game.zoomLevel` caller.
- **Oracle:** `plugins/GAMImporter/GAMImporter.cpp:837–840` writes
  `gc->GetScalePercent()`; `core/Interface.cpp:876` restores it after ChangeMap —
  `gc->SetScalePercent(GetGame()->zoomLevel)`.
- **Measured** (P2, marker GAM EE header `zoomLevel = 175`): input GAM
  `enhancedHeader.zoomLevel = 175`; the re-saved GAM has **100**. The same word is the
  padding byte that changes in the byte diff (`headerPadding[0]`, 175 → 100). The port's
  own save A/B pair also carries 100 (the control's default, `GameControl.js:323`), so
  the loss is not visible in a port→port round trip — only against a save written with a
  non-default zoom.
- **Reachability:** high — any player who uses the zoom wheel and then saves; loading that
  save resets the zoom to 100 %, and the next save records 100 permanently.

### F3 — P4 — a save/load round trip permutes the area animation table (draw order)

- **Port:** `plugins/AREImporter/AREImporter.js:514–548` (import loop pushes into
  `map.addAnimation`), `core/Map.js:1954–1977` (height insertion, strict `<`),
  `plugins/AREImporter/AREImporter.js:843–866` and
  `plugins/AREImporter/AREFormat.js:1396–1409` (write in map order).
- **Oracle:** `plugins/AREImporter/AREImporter.cpp:1184–1222` reads the table in file
  order; `core/Map.cpp:1587–1600` inserts `while (iter->GetHeight() < Height)`, i.e.
  equal heights keep insertion order; `AREImporter.cpp:2282–2314` writes the vector in
  order. A round trip therefore reproduces the file.
- **Measured** (`p-anim-triple.mjs`, `m-are-actor-diff.mjs`): AR0602 has 30 animations.
  The fresh map's order equals the order written into save A (`fresh == A: true`); after
  `loadSavedGame` + `getMap`, the map's order differs (`A == loaded: false`) — the
  equal-height groups come back reversed, e.g. A starts
  `AM0602D@2061,2440, AM0602C@1866,2440, …` and the reloaded game starts
  `BUBBLES2@185,2683, BUBBLES2@374,2550, …`; every record's own fields are unchanged
  (`height`, `flags`, `originalFlags` identical, all `getHeight() = -9999` because the
  Background flag is set). Saved ARE size 93 849 → 95 697 B, first byte diff at header
  offset `0x54` (the shifted section offsets) with only the animation block reordered.
- **Not isolated:** both imports use the same decoder and the same insertion law, so the
  permutation must come from the second `parseAreEntities` call on the save path
  (`boot.js:8348–8355`) or from a mutation inside `importArea`. That is a pointer for the
  fix round, not a proven mechanism.
- **Reachability:** every area with equal-height background animations (AR0602: 30 of 30);
  visual only (blit order), so P4.

### F4 — P4 — saved slots carry no `PORTRTn.bmp`, so the load screen has no portraits

- **Port:** `core/SaveGameIterator.js:718–726` writes `PORTRT{i}.bmp` only when
  `game.getPC(i).copyPortrait(true)` is non-null; `core/Scriptable/Actor.js:5948–5953`
  resolves it through `gameData.services.getImageMgr(portrait).getSprite2D()`.
- **Oracle:** `core/SaveGameIterator.cpp:421–435` writes one `PORTRTn.bmp` per party
  member when `Actor::CopyPortrait` returns a sprite
  (`core/Scriptable/Actor.cpp`, `CopyPortrait`: `gamedata->GetResourceHolder<ImageMgr>`);
  `SaveGameIterator.cpp:335` counts them for the slot.
- **Measured** (`r-portraits.mjs`): a slot for a 2-member party (HERO + Imoen; Imoen's
  `SmallPortrait`/`LargePortrait` = `NIMOENS`/`NIMOENL`, both present in `chitin.key` as
  type 1/BMP) contains **`BALDUR.bmp`, `BALDUR.gam`, `BALDUR.sav` and no `PORTRT*`**;
  `copyPortrait(true)` returned `null` for both PCs, and
  `gameData.services.getImageMgr("NIMOENS").getSprite2D()` returned `null` even though the
  resource exists. Expected per the oracle: `PORTRT0.bmp`, `PORTRT1.bmp`.
- **Reachability:** every save; the load screen's portrait row is empty (`SaveGame.js:89`
  reads `PORTRT{i}`). Cosmetic, and the root cause is the portrait image path rather than
  `SaveGameIterator` itself, so P4.

### Recorded, not new

- **`SaveAsOriginal = 0` / GAMEV0.0 saves are refused** by
  `GAMImporter.js:499–519` (`writableGamVersion`). Already recorded as **UE-RES-12**
  (`docs/engine/found-issues.md:657`), with the upstream inconsistency that justifies it —
  not re-filed here.

---

## 3. Mismatches explained by the oracle's own laws (29 in P2, 3 in P3)

| Field                                             | P2/P3 delta                        | Why it is parity, with the oracle cite                                                                                                                                                                                                                                                                                                             |
| ------------------------------------------------- | ---------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `partyGold`                                       | 55 555 → 55 600 (+45, P3: +110)    | personal gold is donated to the pool on load: `Actor.cpp:1277–1287` `pcf_gold`, reached from the party import; the port pools the same amount (+45 = the marker CRE's gold; P3's +110 = the created PC's gold), and the save's CRE gold becomes 0 — exactly the port's own `save-pipeline-real.test.js` assertion (`1234 + carried`)               |
| `lastMasterArea`                                  | `AR4321` → `AR0602`                | `Game.cpp:699` `if (area->MasterArea) LastMasterArea = areaName`; AR0602 is in BG2:EE's `mastarea.2da` (measured `game.masterArea("AR0602") === true`, 180 rows), and the port's `Game.js:511` applies the same line                                                                                                                               |
| `globals`                                         | `CHAPTER` added at `0xFFFFFFFF`    | `GAMImporter.cpp:234–239` `locals.CreateIfNew("CHAPTER", -1)` (not skipped: BG2 has no `NO_NEW_VARIABLES`); `GAMImporter.js:218–221`                                                                                                                                                                                                               |
| `npcs[*].partyOrder`                              | 0 → 0xFFFF (20 records)            | `PutActor` writes `ac->InParty - 1` (`GAMImporter.cpp:864`), i.e. 0xFFFF for a roster NPC; the reader ignores the field for the NPC table (`GAMImporter.cpp:358–363`), the port likewise (read `GAMImporter.js:861`, written `GAMImporter.js:377`)                                                                                                 |
| `party[0].name`, `npcs[0].name`                   | `MARKERPC` / `MARKERNPC` → `""`    | the GAM display name is read only when the record has an embedded CRE (`GAMImporter.cpp:469–473`), and written only when `LongStrRef == INVALID` (`:977–986`); a loaded CRE has a strref, so a re-save writes 32 zero bytes — the port matches (`GAMImporter.js:390–398`)                                                                          |
| `party[0].quick.happiness`, `…weaponHeaders[0]`   | 7 → 0; 20 → 0                      | `UpdateHappiness` recomputes from `happy.2da` at party reputation (`Actor.cpp:870–884`; reputation 177 → row 19 = 0, measured table) and the quick-slot header is recomputed from the inventory (`ReinitQuickSlots`); both are derived values in the oracle too, and the delta only appears with a marker that contradicts the CRE's own inventory |
| `party[0].selected` (P2 only)                     | 1 → 0                              | the marker promotes an NPC creature (`YOSHI7`) to the party slot; its EA trips `pcf_ea` (`Actor.cpp:939–945`, "enemies can't stay selected") when the area loads. Not reproducible on a save the engine writes: in P3 `party[0].selected` is 1 on both sides                                                                                       |
| `party[0].quickData`, `party[0].embeddedCre` (P3) | happiness word and CRE gold differ | the same two laws (`happy.2da`, `pcf_gold`)                                                                                                                                                                                                                                                                                                        |

The P2 run reported `headerPadding` as mismatched for the same reason as F2 (the first
four bytes _are_ `zoomLevel` in the EE header) — one defect, two assertions.

---

## 4. Verified clean (measured, with counts)

**GAM importer/exporter, field level (P1, P2).** Every field the oracle's
`GAMImporter::LoadGame`/`PutHeader`/`PutActor`/`PutVariables`/`PutJournals`/`PutFamiliars`/
`PutSavedLocations`/`PutPlaneLocations` reads or writes round-trips, on the shipped GAM
and on the marker GAM:

- header: signature/version, game time (seconds), `whichFormation`, 5 formations,
  `npcAreaViewed`, `weatherBits`, `worldMapArea`, `currentLink`, `reputation`,
  `controlStatus`, `expansion`, `realTime`, EE block (`randomEncounterArea`,
  `currentWorldMap`, `currentCampaign`, `familiarOwner`, `randomEncounterEntry` —
  the last one 20 bytes, including its interior space);
- globals: names (uppercased through `MakeVariable`, `GAMImporter.cpp:742–760`), 84-byte
  record layout and values (3/3 entries + `CHAPTER`);
- journal: 2/2 entries with `strRef`, `gameTime`, `chapter`, `unknown09`, `section`,
  `group` (all six compared; the oracle calls the last byte a GemRB extension);
- saved locations (2, including a negative `x`), plane locations (1), 9 familiars and the
  familiar block's 324-byte padding;
- actor records: `selected`, `partyOrder`, `creResRef`, `orientation`, `area`, `pos`
  (signed words), `modalState`, `talkCount`, the full 124-byte `GetPCStats` block
  (`BestKilledName/Xp`, `AwayTime`, `JoinDate`, `unknown10`, the four kill counters, four
  favourite spells + four favourite weapons with their 16-bit counts, `SoundSet`) and the
  150-byte quick-slot block (happiness, 24 `Interact` dwords, 4 weapon slots + 4 headers,
  3 quick spells, 3 item slots + 3 headers) — 22/22 and 2/2 records in P1/P2;
- `viewPos` is _by design_ recomputed as `Pos − screen/2` when `UseAsLibrary` is off
  (`GAMImporter.cpp:872–886`, port `GAMImporter.js:381–385`); measured 914/2105 =
  1234−320 / 2345−240.

**Port-authored save round trip (P3, 306 assertions, 3 explained deltas).** Party roster
order and count (1/1), 21 roster NPCs' records, 2 globals, 1 journal entry, 1 saved +
1 plane location, 9 familiars, `npcAreaViewed`, `controlStatus`, `expansion`, `weatherBits`,
`reputation`, `realTime`, `currentLink`, `worldMapArea`, `gameTimeSeconds`,
`whichFormation`/`formations`, EE header (zoom aside). SAV entry list identical
(`ar0602.are`, `worldmap.wmp`).

**Multi-area + store (P4, `y-multiarea-store.mjs`).** A save with two resident areas and
one opened store carries four entries; after a load→save all four are present
(`ar0602.are`, `ar0603.are`, `bag01.sto`, `worldmap.wmp`). `ar0603.are` (not resident in
the loading engine, so copied from the running save by `SaveGameAREExtractor`) and
`bag01.sto` are **byte-identical**; `worldmap.wmp` is byte-identical. This is the
`copyRetainedAREs` path the earlier reload audits covered; it was not re-derived, only
measured.

**Area contents (P4, AR0602, `l-sav-are-roundtrip.mjs`).** Across a load→save:
actors 32/32, doors 21/21, containers 42/42, spawn points 10/10, entrances (area links)
1/1, ground items 153/153, ambients 25/25, info points 38/38, variables 0/0 — each section
semantically identical, and every actor record's fields equal apart from the shifted
`creOffset` (14 offsets). The one differing block is the animation table (F3) and the one
growing record is actor 18, the Smoke Mephit (F1).

**Runtime state the oracle's `Load` restores, checked against the port's `importGame` /
`loadSavedGame` (grep both sides + measured).** `Game.cpp`/`Interface.cpp:2507–2611` vs
`boot.js:8320–8420` and `GAMImporter.js:120–287`: party gold, roster (`JoinParty` /
`AddNPC`, `setPersistent`), non-party actors, journal, variables, saved/plane locations,
familiars, bestiary (`beasts` — equal on both sides of P2), EE zoom (F2), random-encounter
fields, world map resolved from the GAM then the SAV, SAV extraction + search-path
splice, `SaveAllStores` before the swap, cache purge, `tokens.clear()`, calendar reset,
ambient reset, TLK aux, `loadProgress` — all present. `Game::ConsolidateParty`
(`Game.cpp:304–318`) is ported and runs in `runEnterGame`
(`boot.js:7204`), which is also where the missing `SetScalePercent` belongs.

---

## 5. Could not measure

1. **A game-authored BG2:EE save.** None exists on this machine (§0). Every finding is
   measured on data the port wrote; a retail save could only _add_ fields (e.g. a
   non-default zoom, which is F2's trigger) — it cannot make the port's own asymmetries
   disappear, because P1/P3 are `parseGam`↔`serializeGam` and load↔save comparisons of the
   same bytes.
2. **The oracle at runtime.** No GemRB binary was built or executed; every oracle claim is
   a source citation. In particular F3's "the oracle reproduces the order" is a code
   reading of `Map.cpp:1587–1600`, not an observed run, and F1's upstream behaviour
   (whether GemRB also re-equips on load) is **not** established — only that upstream's
   `RefreshEffects` replays the queue rather than adding to it.
3. **PST / IWD / IWD2 layouts.** `maze`, `kaputz`, `ExtraSettings`, `QSlots`,
   `QuickSpellBookType`, `HOFMode`, `SOUNDFOLDERS` sound folder — no PST/IWD/IWD2 save or
   GAM is shipped (`_blobs_` has the installs but no saves), and the marker GAM is BG2.
   Only the BG2 (`GAMEV2.0`) path was measured end to end.
4. **Store purchase / container contents changed through the GUI.** `bag01.sto` was
   measured byte-identical but was never modified before the save; an inventory change
   through the real GUI path was not driven.
5. **Portraits deeper than the null sprite.** F4 records _that_ `copyPortrait` returns null
   for a shipped BMP portrait; why `getImageMgr(...).getSprite2D()` is null was not
   investigated (image-pipeline domain).
6. **F3's mechanism.** The permutation is measured and reproducible but not traced to a
   single line (see the "Not isolated" note).
7. **Long soak.** The growth series ran 4 saves; the linearity is from 4 points
   (93 849/95 697/97 545/99 393, differences exactly 1 848), not a 100-cycle soak.

---

## 6. Probe inventory (all under `grb-tmp/round39/saveload/`)

| File                                                                                                                                                                                                                                                         | Purpose                                                                               |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------- |
| `extract-gam.mjs`, `a-shipped-gam.mjs`, `keycensus*.mjs`                                                                                                                                                                                                     | read-only KEY/BIF census and extraction of the shipped `BALDUR.gam`                   |
| `mkgam.mjs`                                                                                                                                                                                                                                                  | independent marker-GAM encoder (from `GAMImporter.cpp`, not from `serializeGam`)      |
| `harness.mjs`                                                                                                                                                                                                                                                | boot harness (symlinked install + scratch `save/`), GAM diff/counter helpers          |
| `b-format-roundtrip.mjs`, `dump-header.mjs`                                                                                                                                                                                                                  | P1 format-level round trip and header dump                                            |
| `c-runtime-roundtrip.mjs`                                                                                                                                                                                                                                    | P3 save A → load → save B over real data                                              |
| `final-marker.mjs`                                                                                                                                                                                                                                           | P2 marker sweep (260 assertions, JSON summary in `final-marker.json`)                 |
| `l-sav-are-roundtrip.mjs`, `m-are-actor-diff.mjs`, `y-multiarea-store.mjs`                                                                                                                                                                                   | P4 SAV/ARE structure, sections, multi-area + store                                    |
| `n-anim-heights.mjs`, `p-anim-triple.mjs`, `q-anim-heights2.mjs`                                                                                                                                                                                             | F3: animation order/heights fresh vs saved vs reloaded                                |
| `r-portraits.mjs`, `s-portrait-api.mjs`                                                                                                                                                                                                                      | F4: `PORTRT` artifacts and the portrait image seam                                    |
| `z-growth.mjs`, `z2-growth-detail.mjs`, `z3-growth-actor.mjs`, `z4-growth-who.mjs`, `z5-growth-detail.mjs`, `z6-live-drift.mjs`, `z7-actor18.mjs`, `z8-effects.mjs`, `z9-effect-keys.mjs`, `za-live-fx.mjs`                                                  | F1: growth series, the growing actor/CRE, its items, and the live queue/stat control  |
| `d-deep-diff.mjs`, `e-gold-happiness.mjs`, `g-selected-probe.mjs`, `h-flags-steps.mjs`, `i-selected-after-map.mjs`, `j-marker-selected.mjs`, `k-selected-ab.mjs`, `u-npc-order.mjs`, `v-marker-selected-steps.mjs`, `w-who-deselects.mjs`, `x-deselect2.mjs` | the explained deltas of §3 (gold, happiness, selection, NPC replacement, master area) |

Reproduce any of them with
`GRB_MEM_GUARDED=1 node --max-old-space-size=1024 grb-tmp/round39/saveload/<file>.mjs`
(rule 22; each run is a few seconds and writes only into a scratch root under
`grb-tmp/round39/saveload/root-*`, removed by the probe's `finally`).

---

## Addendum, round 40 — SL39-F1 diagnosed to the line

The growth is not the writer: it is the **load** re-applying every equipped item's equipping
effects on top of the queue the CRE already carries. Measured with `addSlotEffects`/`addEffects`
wrapped during one load (`grb-tmp/round39/saveload/r1-why.mjs`):

```
Inventory.equipItem            (Inventory.js:1905)  <- Actor.setMap (Actor.js:3450)
  <- AreaMap.initActors (Map.js:3068) <- Game.loadMap (Game.js:2086)
Inventory.setEquippedSlot      (Inventory.js:2068)  <- Actor.setEquippedQuickSlot (Actor.js:9711)
  <- Actor.setMap (Actor.js:3455) <- AreaMap.initActors (Map.js:3068)
```

for the mephit's three items (`Immcloud`, `REGHP1`, `S1-2`). The seven duplicated records are
**verbatim copies** of the seven the CRE already holds — five `op267` (`Parameter1` 14665, 41616,
40979, 40969, 41495) and two `op101` (`Parameter2` 134, 216), all `TimingMode 1`, `Duration 0`
(`grb-tmp/round39/saveload/r3-fx.mjs`, decoded with the engine's own `decodeCreEffect`). The
duplication is exactly one application per load, which is why the size grows linearly
+1 848 B (+7 × 264 B) rather than doubling.

**The oracle has the same call sequence**, so this is not a missing guard on the port side alone:

| step                                                                       | oracle                                                       | line                    |
| -------------------------------------------------------------------------- | ------------------------------------------------------------ | ----------------------- |
| every area load re-sets the map on each actor                              | `Map::InitActors` → `actor->SetMap(this)`                    | `Map.cpp:1717–1727`     |
| `SetMap` runs the equipping block once per actor lifetime                  | `if (effinit) { if (InternalFlags & IF_GOTAREA) return; … }` | `Actor.cpp:5080–5104`   |
| for every non-weapon, non-fist slot: `inventory.EquipItem(Slot)`           |                                                              | `Actor.cpp:5110–5124`   |
| `EquipItem` applies the item's equipping block                             | `if (effect) AddSlotEffects(slot)`                           | `Inventory.cpp:1064`    |
| `AddSlotEffects` appends `itm->GetEffectBlock(...)` with no duplicate test |                                                              | `Inventory.cpp:173–196` |

So a GemRB binary loading the same area would grow the same way unless its `Effect::Persistent`
filter drops those records at _write_ time — and they are persistent (`TimingMode 1`,
`Duration 0`), which is why they are in the shipped, retail-authored CRE at all. **The open
question needs a GemRB run to settle** (no C++ build exists in this checkout), and the two
candidate dispositions are:

1. **Faithful**: leave the growth (it is GemRB's own behaviour).
2. **Proven deviation (rule 25)**: skip re-applying a slot's equipping block when the actor came
   from a save whose queue already holds those identical records, and record the deviation with
   this measurement.

Neither is a code change to make on a guess, so SL39-F1 stays **open** with this diagnosis attached.

### Round 40 addendum, part 2 — disposition: "bounded saves", implemented and measured

The owner chose disposition 2 (2026-12-16: _port deviation, bounded saves_). The mechanism the
round-40 diagnosis missed, found while implementing it: for these retail items the whole block is
**TARGET_SELF**, so it never reaches the queue `GetEffectBlock` returns to
`Inventory::AddSlotEffects` — it is applied straight into the actor's queue by
`applyEffectQueue(selfqueue, self, self)` (`Item.cpp:112–114`). Claiming only the returned queue
left the growth untouched (still 22); the claim therefore lives on `EffectQueue`
(`claimSavedEffects`) and both sites call it.

Two facts from the measurement shaped the key:

1. **A position is not identity.** The saved copy holds the position the block landed at last
   time; a freshly built block effect still carries the item's own (invalid) point, which
   `EffectQueue.addEffectToTarget` overwrites on apply (`:1659–1666`). Comparing `Pos`/`Source`
   made the claim miss every record.
2. **`Parameter2` is rewritten by the handler.** The saved `op267` records hold `Parameter2` 0
   while `Immcloud`'s block says 134/216, because `fx_protection_from_string` clears it
   (`FXOpcodes.cpp:7330–7336`). Byte equality therefore cannot recognise its own copies; the key
   is `Effect.savedSignature` (opcode, target, power, `Parameter1`, the low 16 bits of the timing
   mode, the three resources, `SourceRef`, inventory slot) and the claim **counts** copies per
   signature.

Measured after the fix, retail BG2:EE disc, one engine per cycle (`probe-order2`, `probe-claim`):

| cycle         | mephit queue | saved `ar0602.are` (from `BALDUR.sav`) |
| ------------- | -----------: | -------------------------------------: |
| fresh         |           15 |                                 93 849 |
| after load S0 |           15 |                                 93 849 |
| after load S1 |           15 |                                 93 849 |

Revert-proof: with `claimSavedEffects` short-circuited, four of the eight pins fail (22 ≠ 15 on the
disc and the three claim cases) while the live-equip guards still pass.

# Audit — IWD:EE zones, generic-core hardcoding, UI polish (2026-12-30)

Consolidated report of three parallel audits, written before any fix (rule 20).
Each finding gets a `found-issues.md` row when it is fixed or kept open.

Scope of the round:

1. every IWD:EE zone loads and renders, with scenes covering its mechanics;
2. all game-specific code leaves the universal engine core (rule 15);
3. UI/UX polish — padding, margins, layout, control sizes across all games.

---

## 1. IWD:EE zones

### 1.1 The census

`chitin.key` of `_blobs_/Icewind Dale Enhanced Edition` indexes **173 ARE resources**
(`SClassID.IE_ARE_CLASS_ID = 0x3f2 = 1010`). Every one of them parses through the
engine's own readers (`parseAre` + `parseAreEntities`): **0 missing, 0 refusals**,
via `scripts/area-census.mjs`.

| elder set                    | count | examples                                                      |
| ---------------------------- | ----- | ------------------------------------------------------------- |
| outdoor, day/night + weather | 24    | AR1000 Easthaven, AR2000 Kuldahar, AR3000, AR9200, AR9300     |
| outdoor, day/night only      | 11    | AR1100, AR2100, AR9100, AR9500, AR9700                        |
| dungeon                      | 96    | AR3501 Vale of Shadows, AR4001–AR4005, AR8001–AR8016, AR9700s |
| interior                     | 42    | AR2101–AR2116 Kuldahar houses, AR9101–AR9110 Easthaven houses |

The largest are AR9714 (32 doors / 59 containers / 48 info points / 178 actors,
Dragon's Eye) and AR4005 (16 doors / 21 containers / 46 info points / 104 actors).
The most cramped are AR9104 / AR9108 / AR9110 / AR9301 / AR9701 / AR9703 / AR9707
(one container, one actor) — the small house interiors.

### 1.2 What is already exercised

| area                                           | how                                                                                      |
| ---------------------------------------------- | ---------------------------------------------------------------------------------------- |
| all 173                                        | `packages/engine/test/iwdee-zones.test.js:48` — ARE + WED + tilemap **parse**, no render |
| AR1016, AR2102, AR9105, AR5302, AR1105, AR2100 | `engine-docs/test/resources/are-entities.census.test.js` — counts, song slots            |
| AR1000, AR1008, AR2103, AR3501                 | `tests/pictures/src/scenes-iwdee.js` — **rendered** pictures                             |

**Gap:** nothing boots and draws an arbitrary IWD:EE area. 169 of 173 areas have
never produced a single pixel.

### 1.3 The render check to add

One test beside the existing parse test, reusing `bootIwdee()` / `allAreaRefs()`:
`composeAreaView({ scheduler, name })` for every ref, then

- `surface.width > 0 && surface.height > 0`, and
- `surface.data.length === w * h * 4`, and
- a bounded stride sample proves the floor is not blank.

Precedent: `boot.test.js:1245–1251` (dimensions + buffer length), `area.test.js:168–171`
(non-blank). Rule 21 wants a provable bound: sample with a stride, never per-pixel
over every byte. Every ARE must be reached, so the loop bound is the ref list itself.

Also worth a second test: `composeAreaView({ night: true })` on a `DAYNIGHT` area, since
the `…N` tilemap path is live for IWD:EE and untested.

### 1.4 Scene coverage to add

Recipes today: `iwdee-offering` (AR3501), `iwdee-inn` / `iwdee-inn-entry` (AR1008),
`iwdee-conlan` (AR2103), `iwdee-easthaven` (AR1000). Mechanics named by the audit that
the areas support and the picture set does not yet show:

| mechanic                                                              | area             | why there                   |
| --------------------------------------------------------------------- | ---------------- | --------------------------- |
| rest, and the day/night clock (`selfContainedClock`, IWDDIAL-1)       | AR1000           | `DAYNIGHT`, party can rest  |
| water / PVRZ animation                                                | AR9700s / AR9200 | IWD:EE's animated water     |
| a big scripted fight (many actors, doors, secret doors)               | AR9714           | the largest dungeon         |
| snow weather                                                          | AR1000 / AR9200  | `WEATHER` bit               |
| chapter text and the load screen (`loadScreenControls`, IWDEE-LOAD-1) | any              | IWD:EE's own `GUILS`        |
| a shop with cures / drinks (`places.storeCures`, `storeDrinks`)       | AR1008 / AR2103  | dead profile keys (see 3.4) |

### 1.5 Harmonizing the IWD:EE scenes with BG1:EE / BG2:EE

The picture check declares scenes per game (`tests/pictures/src/scenes-*.js`) and
`pictures.test.js:28–52` enforces the shape. `scenes-bg1ee.js` is the model for a
game with one set: a single `one()` factory that applies `game:` once, then a flat
list. `scenes-bg2ee.js` is the model for grouping and for reusing the idioms of
`scene-steps.js` (`place()`, `arrive`, `fight()`, `look()`, `cast()`, `store()`).

`scenes-iwdee.js` currently departs from both in five ways:

1. **five ad-hoc factories** (`panel`, `options`, `smithy`, `scout`, `g`) instead of one;
2. `game: "iwdee"` repeated inline in the three dialog scenes and in `panel`;
3. hand-rolled `g.center({x: …, y: …})` blobs where `look()` already exists;
4. no grouping or section comments, though the file mixes windows and gameplay;
5. `settle()` spread differently in each factory (`settle()`, `settle(3000)`, `settle(7100)`).

Fix: one `one(id, title, save, steps, more)` applying `game: "iwdee"`, the scene ids
kept byte-identical (so approved pictures stay valid), `look()` used where it fits,
and the same section comments BG2:EE uses.

---

## 2. Game-specific code in the universal core (rule 15)

### 2.0 The gate cannot see any of this

`scripts/check-games.mjs` refuses `isBG2EE|isBGEE|isIWDEE(...)` only inside
`packages/engine/src/GUIScripts/`, plus direct `@gemrb-js/game-profiles` imports.
Measured over **207 files** in `core/**` + `plugins/**`:

- 0 `isBG2EE`/`isBGEE`/`isIWDEE` calls,
- 0 uses of the profile seam (`gameProfile(`, `textRef(`, `corrects(`, `placePage(`, `barPlace`),
- 0 imports of `games/index.js` (it would drag the GUI-script layer into core).

So `core/` carries every per-game difference as a literal, and no gate says so.
Widening the gate is part of the fix, not a follow-up.

### 2.1 Severity B — wrong behaviour on another game

| id      | location                                                                                                | finding                                                                                                                                                                                                                                                                                                            | correct seam                                                                                                                                                                |
| ------- | ------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| CORE-B1 | `core/Core.js:290` `bg2TimeStruct()`, live from `Game.js:260`, `AreaAnimation.js:62`, `IniSpawn.js:250` | the engine clock is **BG2's** vendored `gametime.2da` for every game (`ROUND_SECONDS 6 / TURN_SECONDS 60 / ATTACK_ROUND 100 / FADE_RESET 150 / FADE_DEFAULT 20`). Upstream reads the running game's table (`Interface.cpp:896–898`). IWD2 and PST:EE vendor no `gametime.2da`, so they run on BG2's round lengths. | read `gametime` from the mounted game through `loadTable`, fall back to `UNHARDCODED_BY_TYPE[gameType]["gametime.2da"]` (`game-sources.js:224–249` already builds that map) |
| CORE-B2 | `core/Resources/game-sources.js:91` `DEFAULT_AVATAR_TABLES = UNHARDCODED_BG2EE`, used `Avatars.js:372`  | `avatars.2da` + `stances/bloodclr/walksnd/shadows/wingbuff` default to **BG2:EE**'s rows, so an AnimID resolves to BG2:EE BAM prefixes and stances                                                                                                                                                                 | default from the running game type, the game's own mounted table first                                                                                                      |
| CORE-B3 | `core/Resources/game-sources.js:113–147`                                                                | game-type detection **invents** `"bg2"` and `"bg2ee"` when `engine.lua` is missing or unknown, which then mounts BG2:EE's `override/` and `unhardcoded/` **above** the real game's data                                                                                                                            | keep `auto`/`null`, mount only `shared`, take the empty profile — as `per-game-corrections.md` already defines                                                              |
| CORE-B4 | `core/GUI/GameControl.js:965–1000`                                                                      | `LOCATER.BAM` locator arrows are a **port addition** with no upstream counterpart; the feature's own doc cites BG2 string 18025 and a BG2 dictionary key. Unavailable art logs at DEBUG only.                                                                                                                      | `gameProfile(svc).locatorBam` (or `corrects(svc, "LOCATOR-1")`) + the art name per game                                                                                     |
| CORE-B5 | `core/GUI/TextArea.js:297–305`                                                                          | list-box palette falls back to **BG2:EE**'s `TA_LB_OPTIONS/HOVER/SELECTED` (`#d7d7d7`, `#ffb400`, `#376400`); BG1:EE's selected colour is `#ff6000`                                                                                                                                                                | a `colors` profile field; `DisplayMessage` still overrides                                                                                                                  |
| HOST-B6 | `host/src/config.js:47–48, 55, 66`                                                                      | host maps `WORLDM25 → BALDUR25` and defaults `WORLDMAP → BALDUR` — Throne of Bhaal's files baked into the host                                                                                                                                                                                                     | `game-profiles` or the game's ini supplies both                                                                                                                             |
| HOST-B7 | `host/src/config.js:68`                                                                                 | `OverheadFont: "NORMAL"` — BG2's BAM font; not an upstream config key and not read by `core/Interface.js`                                                                                                                                                                                                          | the game's own CHU/ini or the profile                                                                                                                                       |
| HOST-B8 | `host/src/windows.js:645, 697`                                                                          | the game-time projection divides by a literal `15` (BG2's `defaultTicksPerSec`) instead of the engine's own `eng.game.time`                                                                                                                                                                                        | engine state only (rule 5)                                                                                                                                                  |

> **Resolved the same day.** `CORE-B1` and `CORE-B3` are fixed and pinned: the booted
> `gametime.2da` now reaches every area animation (`area-clock-is-the-games.test.js`, and a booted
> IWD:EE animation shares `game.time` by identity on AR1000/AR2100/AR9700/AR9200), and a game type
> that had to be _guessed_ mounts `unhardcoded/shared` only instead of another game's override and
> tables (`game-identity-is-read-not-guessed.test.js`). `CORE-B2` did not survive checking: the
> boot has always passed `UNHARDCODED_BY_TYPE[gameType]`, so the BG2:EE constant is the default for
> a standalone caller with no mounted game, not a live path. What is left is `CORE-B4`/`B5` and the
> three host literals.

### 2.2 Severity C — cosmetic or upstream-faithful (recorded so nothing is re-dug)

`C1` PST rest texts hard-coded in `core/Game.js:99–100` while the seam `textRef(svc, 38587)`
exists and is unused · `C2` `TEST_SPELL = "SPWI207"` (`GameControl.js:128`, faithful
`GameControl.cpp:78`) · `C3` `PORTWIN` alias (`:441`, faithful) · `C4` `STON`/`STON08`
frame edges (`WindowManager.js:587`, faithful) · `C5` `BALDUR`/`WORLDMAP` defaults
(`Interface.js:556`, faithful `Interface.h:372`) · `C6` `SPGFLSH1` + `15`
(`EffectQueue.js:716`, faithful) · `C7` `SPCOMEX1/2` (`Projectile.js:1583`, faithful) ·
**`C8` `STAND_INS_OF_LIGHT` — a port deviation keyed on five BG2 projectile resrefs
(`ProjectileServer.js:64–70`), belongs in a profile** · `C9` `PORTRT` (`SaveGameIterator.js:561`,
faithful) · `C10` `OHSMODE1`, `BLOODCR` (`Actor.js`, faithful) · `C11` `MXSPLSHM`/`MXSPLDRD`
(`CharGen.js`, faithful) · `C12` `IWD_MAP_DIMENSIONS` as an "is IWD" detector
(`Spellbook.js:220`, faithful `Spellbook.cpp:51`) · `C13` `hour_sec = 300` (faithful,
folds into CORE-B1) · `C14` version table (this _is_ the registry) · `C15` `GUICTRL`
is GemRB's own blank-control BAM, **not a defect** · `C16` `FLAG1`/`RONOTE`/`USERNOTE`/`TRAPBOOM`
(ARE importer defaults, faithful) · `C17` `DEFAULT`/`DPLAYER2` (gated by `HAS_DPLAYER`)
· `C18` host re-implements `MSGWIN`'s law (`host/src/windows.js:321, 326`) where
`MessageWindow.js:266` already binds it (rules 5/13) · `C19` `AR0602` in a harness page
(acceptable) · `C20` `toggleRevealDetails` port addition (`GameControl.js:1030`) ·
`C21`/`C22` enum comments naming games (**not defects**).

### 2.3 Verified clean

No game-type dispatch in `core/` or `plugins/`; no hard-coded UI layout in `core/GUI/**`
(no control-id literals, no `.chu` names, no coordinates, no font names); `GameData.js`
loads only generic IE tables; no movie-name literals; no area resrefs in `host/src/**`.

---

## 3. UI/UX

### 3.1 The owners

Layout is `View.js` (frames, hit test) + `Window.js` (buffers, invalidation) +
`WindowManager.js` (stack, frame edges, title) + `Button.js` (`drawSelf:387`, `drawLabel:553`)

- `Label.js` + `TextArea.js` (own margins) + `TextContainer` (line breaking) +
  `plugins/CHUImporter/CHUImporter.js` (authored geometry, `getTextInset:698`, `getBarPlace:703`).
  Text metrics live in `packages/formats/src/core/GUI/TextSystem/Font.js`
  (`stringSize:477`, `print:744`).

`Label.js:setAlignment` is the single most important fit heuristic: `IE_FONT_SINGLE_LINE`
when the frame is at most one line, `IE_FONT_NO_CALC` below two.

### 3.2 The tooling, and one gap

| tool                     | npm script                                                     | for a padding audit                                                                                                                                                  |
| ------------------------ | -------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tools/chu-measure.mjs`  | **none** — `npm run mem:guard -- … node tools/chu-measure.mjs` | **the audit itself**: `text cut`, `text taller than its box`, `leaves the window`, `picture and frame differ`, `centre does not answer`, `covers another`, `no size` |
| `tools/chu-interact.mjs` | `chu:interact`                                                 | numeric `spareWidth`/`spareHeight` per label from `Font.stringSize` — a padding map with no pixels                                                                   |
| `tools/chu-live.mjs`     | `chu:live`                                                     | same measuring on scripted panels; `summary.txt` has the sanctioned `off centre` lines                                                                               |
| `tools/chu-gallery.mjs`  | `chu:gallery`                                                  | contact sheets + `manifest.json` diagnostics (missing BAM/MOS)                                                                                                       |

**Gap 3.2:** `chu-measure` — the one tool built for this audit — has no npm script,
so it is undiscoverable from `package.json`. Fix: add `chu:measure`.

### 3.3 Baseline to compare against

`chu-window-audit-harness.md` records BG2:EE at **476 windows / 34 packs / 4,449 controls /
208 with actions / 0 draw errors** (2026-12-14), measured at 1024×768 — while recommending
`--size 2048x1537` for authored frames larger than the screen, and `chu:live` ships `1366x768`.
**One size must be picked for comparability**; the audit uses `1366x768` (the shipped host
frame) and says so.

`audit-iwdee-windows-2026-12-28.md` is the last IWD:EE pass: 84 live cases, zero labels cut,
zero controls outside the window, zero missed active centres, **40 residual picture-vs-frame
differences**, compass corners overlapping the circular centre, a 30 px title font in a 20 px
box on Hidden options, and BG1:EE's campaign chooser clipping a 241 px version line to 200 px.

### 3.4 Profile fields that looked unused

| field                                                             | declared                                            | consumer                                                                                                                                                                                                                                          |
| ----------------------------------------------------------------- | --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `places.storeIdentify`, `places.storeCures`, `places.storeDrinks` | `bgee.js:371–373`                                   | **live** — `GUISTORE.js:1438`, `:1681`, `:2102`. The first reading of this audit said they had no consumer; that came from a search that stopped at the first three `placePage` calls. Reading the file end to end found all six. Nothing to fix. |
| `labelFonts`                                                      | reader at `CHUImporter.js:619`, JSDoc in `index.js` | **no EE profile sets it** — only `iwd2.js:7`. A field with no user yet is not dead data, it is a seam waiting for the game that needs it; left as it is.                                                                                          |

Neither is wired or deleted this round: the first was already wired, and the second is a seam,
not a trap. The lesson is the audit's own: a claim that something has no consumer is worth
only its search, so read the file rather than the grep.

### 3.5 Measured, all three games, one size

`npm run chu:measure` (new this round — the tool existed with no npm script) at **1366×768**, the
shipped host frame, so the three games are comparable:

| game   | windows | packs | text cut | leaves the window | picture ≠ frame |
| ------ | ------- | ----- | -------- | ----------------- | --------------- |
| IWD:EE | 476     | 34    | **4**    | 46                | 541             |
| BG2:EE | 476     | 35    | **2**    | 56                | 509             |

Two answers came out of it, and one of them is a "nothing to fix":

- **The `text cut` class is live in both games** and had no row in the ledger. The four IWD:EE lines
  are `GUIBASE 10` control `0x10000002` (needs 1270 px, has 312), `GUIBASE 10` control `0x10000004`
  (972 / 212), `GUIBASE 12` control `0x1000000F` (1062 / 190) and `GUIMP 2` control `0x1000000B`
  (1411 / 342); BG2:EE has the same shape at `GUIBASE 9` control `0x10000008` and `GUIBASE 12`
  control `0x1000000F`. Every one is a `Label` holding a whole sentence of narration, which a Label
  cannot wrap. → `UITEXTCUT-1`.
- **The `leaves the window` lines are anchored controls, not overshoot.** All of them are in
  `GUIW19` (windows 6–9, 17, 24–26) and `GUIW16` (13, 16), whose controls sit at x up to 1846 inside
  a **1024-wide** frame while the same pack's other windows are 1920 wide; BG2:EE has byte-identical
  geometry for every `GUIW19` window id, so this is the authored layout, moved by the EE anchor when
  the window is placed. Measuring an unanchored instantiation cannot see that. The count is the
  same class at both screen sizes (46 either way), which is what proved it was not a size problem.
  → recorded as verified-clean so a later round does not chase it.

### 3.5 Open findings carried in from the ledger (UI only)

`DEATHMOS-1` (death window MOS `GUIDEATH` absent everywhere) · `DEATHBAM-1` (frame 2
missing from `GUIWSMB`) · `IWE-7` **P2** (IWD:EE ships no `S` portrait → empty party-bar
portrait; 0 of 33 `pictures.2da` rows resolve `S`) · `IWE-4` (IWD:EE lacks `GUILSOP`;
the port logs `retaining button` where upstream logs `Cannot Load Button Images, skipping
control`) · `GTRBPCAP-1` · `JRNL-SORTCAP-1` · `char19-F6` · `SPBK-1` · `UE-UA-1` **P2**
(`iwd2ee`/`pstee` fall back to BG2's windows).

---

## 4. Order of work

1. **Zones** — the render test over all 173 areas, plus a night-path pin. No product code.
2. **Scenes** — rewrite `scenes-iwdee.js` on the BG1:EE/BG2:EE model; add the areas the
   mechanics table in 1.4 names.
3. **Generic core** — CORE-B1/B2/B3 first (one seam), then B4/B5, then C1/C8, then the
   host's B6/B7/B8; widen `check-games.mjs` past `GUIScripts/` so `core/` is gated at all.
4. **UI** — add `chu:measure`, run it on all three games at one size, fix what it finds,
   wire or delete the dead profile fields, then re-run.

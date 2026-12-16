# Audit — the records window (GUIREC), and the name a label shows (round 53 lane)

Read-only audit of `GUIREC.py` / `GUIRECCommon.py` against `GUIREC.js` / `GUIRECCommon.js` on the
real BG2:EE install, plus the follow-up sweep this page's first finding demanded: **which of an
actor's four names a GUI label asks for**. Lane artefacts live in `grb-tmp/round53/records/`
(`REPORT.md`, `oracle.mjs`, `harness.mjs`, `probe0-data.mjs` … `probe4-structure.mjs`, `logs/`).

## Totals

| probe              | subject                                                                                | points    | matched   | mismatched |
| ------------------ | -------------------------------------------------------------------------------------- | --------- | --------- | ---------- |
| `probe0-data`      | the raw readers — 21 2DA tables the sheet reads (7 012 cells) + 104 TLK strrefs        | 7 116     | 7 116     | 0          |
| `probe1-sheet`     | `getStatOverview` text vs the transcription over 15 actor shapes + 3 level-up previews | 18        | 18        | 0          |
| `probe2-window`    | the real `GUIREC.chu` windows 2 / 4 / 24 / 12 after their update functions             | 51        | 50        | 1          |
| `probe3-buttons`   | entry buttons and presses (level up 37, dual class 0, export 36, kit 52) over 9 shapes | 50        | 50        | 0          |
| `probe4-structure` | constants, literal census, facade seams, whole-TLK resolution                          | 62        | 62        | 0          |
| **total**          |                                                                                        | **7 297** | **7 296** | **1**      |

The single mismatch is NAME55-1. Everything else the sheet prints — class titles, effect icons,
proficiencies, lore, magic resistance, reputation, skills, AI script, saving throws, weapon
proficiencies, AC bonuses, ability bonuses, bonus spells, resistances, weapon-style bonuses — matched
full-text across 18 shapes, and the three other windows (information, kit info, biography) matched
label for label (50/51 across the window block).

## Findings

### NAME55-1 (P3) — a short-name label printed the **long** name, at eight sites

- **Port:** `GUIREC.js:311`, `GUIINV.js:231`, `GUIMG.js:240`, `GUIPR.js:161`, `GUISTORE.js:554`,
  `GUISTORE.js:936`, `iwd2/GUISPL.js:365`, `iwd2/GUIINV.js:295` — every one of them
  `setText(actor.getName())`.
- **Oracle:** `GemRB.GetPlayerName (pc, 0)` at `GUIREC.py:115`, `bg2/GUIINV.py:134`, `GUIMG.py:160`,
  `GUIPR.py:96`, `GUISTORE.py:984` (both store labels: `:1185`, `:1386`, `:1603` all call
  `UpdateStoreCommon`), `iwd2/GUISPL.py:157`, `iwd2/GUIINV.py:179`.
- **The binding:** `GemRB_GetPlayerName` (`GUIScript.cpp:5452–5472`) switches on `Which` — `0`
  `GetShortName()`, `1` `GetLongName()`, `2` `GetScriptName()`, `-1`/default `GetDefaultName()` —
  and `Which` is initialised to `0` (`:5456`), so even a bare `GetPlayerName(pc)` asks for the
  **short** name.
- **The port's accessor:** `Scriptable.getName()` on an actor is `getLongName()` (`Scriptable.js:1107`
  ≡ `Scriptable.cpp:1600–1624`, `ST_ACTOR` arm). The accessor is faithful; every call site above
  asked it for the wrong name. `pc?.getName?.() ?? ""` at `GUIMG.js:240` and `GUIPR.js:161` even
  carries the comment `// GetPlayerName(pc, 0)` — the oracle's call written next to a different name.
- **Reachability:** every player, every game, every time one of these pages opens, for any actor whose
  CRE long name differs from its short name — joined NPCs with an epithet, and any renamed PC (the
  name field writes both, but a save imported from a game with `SetPlayerName(pc, name, 1)` alone, or
  an NPC whose `LongName` strref was authored separately, shows the difference immediately).
- **Measured evidence** (`probe2-window`, window 2 of the real `GUIREC.chu`, a PC built with
  short `SHORTNAME` / long `LONGNAME`):
  ```
  MISMATCH UpdateRecordsWindow name label
     oracle="SHORTNAME"
     port  ="LONGNAME"
  ```
  The other seven sites are the same expression over the same accessor; they were read, not driven
  (see "Could not measure").
- **Fix:** `getShortName()` at all eight sites, with the binding cite.

Two nearby sites are **faithful** and were left alone: `PortraitWindow.js:398` / `:620` print
`actor.getName()` because `PortraitWindow.py:75` asks for `GetPlayerName (pc, 1)` — the long name in
the portrait tooltip — and `GUIREC.js:133` is `GUIREC.py:698`'s `,1)`.

### NAME55-2 (P5) — `GetProtagonistBiography` has no port counterpart

- **Port:** `GUIRECCommon.js:224` `openBiographyWindow` is documented as "BG2 and BG2:EE path" and
  reads the CRE verbal slot; `grep -rn "getProtagonistBiography" packages/engine/src` = 0 hits.
- **Oracle:** `GUIRECCommon.py:407–408`
  ```python
  if GameCheck.IsBG1 () and GemRB.GetPlayerName (pc, 2) == 'none':
      TextArea.SetText (GetProtagonistBiography (pc))
  ```
  and `:420–429` `GetProtagonistBiography (pc)`: `bios.2da` row `GetClassRowName(pc)`, column `BIO`
  as `GTV_REF`, then `"\n\n" + GetString(racestrings[race-1])` for `race <= 6` with
  `racestrings = [15895, 15891, 15892, 15890, 15893, 15894]`.
- **Reachability:** BG1/BG1:EE only, and only for a PC whose scripting name is `none`; dead code on
  BG2:EE. The BG2 path was measured (`biography textarea 0 vs stock 33347`, matched).
- **Fix:** port the function (one table read + the race line) and gate the call site on the BG1 arm.

### NAME55-3 (P5) — the biography slot is hard-coded 74; the oracle uses 63 outside BG2/BG1

- **Port:** `GUIRECCommon.js:229` `actor.getVerbalConstant(Verbal.Bio)` with `Verbal.Bio = 74`
  (`Actor.js:577`).
- **Oracle:** `GUIRECCommon.py:26–28`
  ```python
  if GameCheck.IsBG2OrEE() or GameCheck.IsBG1 ():
      BioStrRefSlot = 74
  else:
      BioStrRefSlot = 63
  ```
  used at `:410` (read) and `:398` (write).
- **Reachability:** IWD/IWD2/PST only; identical on BG2:EE. Read-verified; no install of the other
  families exists here.
- **Fix:** derive the slot once per game and use it for both the read and the write.

### REC-4 (P5, already recorded) — the per-game strref tables are a deviation, and stay one

`GUIREC.js`'s per-game refs (24372/34670 drained, the BG:EE trio 24445–24453, the demo refs behind
`usesDemoRecordLabels`, `skills.2da` `CAP_REF`, `MOVE_SILENTLY`) and `GUIRECCommon.js`'s
biography/`clear`/`revert` refs have no oracle counterpart: `GUIRECCommon.py:318,345–349,355` writes
33347 / `34881|18622` / 2240 for every install, and on BG1:EE those resolve to `placeholder`, an
empty string and a gate guard's line. Recorded as a rule-25 deviation with a pin
(`decisions.md` CGR14-4, `r2141`; [audit](audit-round47-biography-strrefs-2026-12-16.md)). **Do not
"restore" the oracle's refs.**

## Disproven premises

- **No `GUIREC2.py`.** The tree has `GUIREC.py`, `GUIRECCommon.py`, `iwd2/GUIREC.py`,
  `pst/GUIREC.py`; the port ships `GUIREC.js` + `GUIRECCommon.js`.
- **No level-up flag.** The sheet's only level-up affordance is control 37's state from
  `LUCommon.CanLevelUp(pc)` (`GUIREC.py:106–110`), measured over 9 shapes (0 mismatched).
- **No separate kit line.** A kit replaces the class title (`GUICommon.py:297–298`); the kit
  _description_ is window 24's text area (measured).
- **2DA TAB splitting is not a port deviation.** `DataStream::ReadLine` (`DataStream.cpp:138–142`)
  rewrites TAB to SPACE while reading; with the same rewrite the independent reader agrees with the
  port on 7 012/7 012 cells.
- **`GetAbilityBonus` is per-selected-PC, not per-actor.** The binding ignores its actor argument
  (`GUIScript.cpp:10373–10380`); both sides print the selected PC's bonuses — a faithful quirk.
- **`weaponInfo[].style` is not `cdet.Style`** (the lane's own false positive): `Style` comes from
  `Actor::GetCombatDetails` → `GetProficiencyBonus` (`Actor.cpp:6933–6968`), and reaching the same
  code the way the game does (unarmed fighter, `IE_PROFICIENCYSINGLEWEAPON = 2` → `Style = 2113`)
  agreed on both sides.
- **The biography is not `bios.2da` on BG2.** `GUIRECCommon.py:410` reads the CRE verbal slot 74;
  `bios.2da` is the BG1 arm only (NAME55-2).

## Verified clean, measured

Data layer 7 116 points (21 tables, 7 012 cells; 104 strrefs, 97 body-for-body and 7 token-bearing
compared structurally), sheet text 18/18 full-text across 18 shapes, buttons 50/50 over 9 shapes
(`37 → GUIREC:3`, `0 → GUIREC:5`, `36 → GUIREC:13`, `50 → GUIREC:17`, `52 → GUIREC:24`), structure
62/62 (72 constants, numeric-literal census, 18 facade seams, 175 strrefs resolved identically),
`<FIGHTERTYPE>`/`<MAGESCHOOL>`/gender tokens, `GetPCStats` favourite spell/weapon and best-killed
strrefs, `GetGameTime() = GameTime / Time.defaultTicksPerSec`.

## Could not measure

BG1/BG1:EE, IWD/IWD2/PST and the demo (no installs under `_blobs_`, so NAME55-2's arm, the
`racestrings[race-1]` indexing and NAME55-3's slot-63 arm are read-level findings); a stock savegame
party (the install has no save directory — actors came from `createPartyMember`, so NAME55-1's blast
radius is bounded by a synthetic short/long pair plus reading joined NPCs' names); the level-up and
dual-class windows themselves (entry transitions only); the export file I/O; the full 32-bit
state-icon space (3 icons exercised); a two-member party on the information window (the
"first maximum on a tie" law is asserted from the transcription).

## Fixes landed (round 55)

NAME55-1 at all eight sites, NAME55-2 as `getProtagonistBiography` + the BG1 gate, NAME55-3 as
`bioStrRefSlot(svc)`. Pins: `docs/tests/interface/records-and-names.test.js` (the biography
function's two arms and the race-0 negative index, the slot table over all nine game types, the BG1
gate against the CRE-slot arm, the eight repaired expressions and a census that no actor label asks
for the long name again); mechanics page
[`records-and-names.md`](../../mechanics/interface/records-and-names.md).

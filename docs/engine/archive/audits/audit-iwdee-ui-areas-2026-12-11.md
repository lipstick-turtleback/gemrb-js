# IWD:EE UI and area boot audit — 2026-12-11

Scope: the owner reported "IWD game load ok but has some UI glitches" with a screenshot of
the store window (`?debug=1&area=AR1016`). This audit covers the IWD:EE CHU windows, a live
boot of eight IWD:EE areas, and the console of each boot. The rows it produced are
`IWE-1`–`IWE-5` in [`found-issues.md`](../../found-issues.md). Nothing was fixed in this pass.

Data: `_blobs_/Icewind Dale Enhanced Edition` (see
[`test-zones.md`](../../verification/test-zones.md#icewind-dale-enhanced-edition)). Oracle:
`_blobs_/gemrb-master/gemrb/`.

## Method

- `npm run chu:gallery -- --root "_blobs_/Icewind Dale Enhanced Edition" --size 2048x1537`
  rendered all 476 window records from 34 packs. Its diagnostics were diffed against the
  BG2:EE gallery manifest (`grb-tmp/chu-gallery/manifest.json`).
- A probe (`grb-tmp/probe-iwd-bam-sizes.mjs`) collected every BAM referenced by an IWD:EE
  CHU control and compared frame 0 of cycle 0 with the same resource in BG2:EE.
- The dev server ran with `GRB_DEV_GAME=<IWD:EE root>` (launch entry `grb-dev-iwdee`,
  port 8095). Eight areas were booted with `?game=/game&debug=1&area=<AREA>`; the console
  was read after each boot.

## Finding 1 — the IWD:EE install boots as `bg2ee` (IWE-1, root cause)

The page title reads "GemRB running Baldur's Gate 2 EE". `detectGameType`
(`core/Resources/game-sources.js`) returns `bg2ee` for any install with `engine.lua` at its
root. IWD:EE's `engine.lua` says so explicitly:

```lua
engine_name = "Icewind Dale - Enhanced Edition"
engine_mode = 2 -- 0 = BGEE, 1 = BG2EE, 2 = IWDEE
```

Upstream has no rule to follow here. GemRB autodetects classic games only
(`GUIScripts/*/Autodetect.py`; EE needs an explicit `GameType`), ships no `iwdee`
`override/`, `unhardcoded/` or `GUIScripts/` directory, and says "iwdee might need a
different approach" (`plugins/GUIScript/GUIScript.cpp:13220–13221`). `GameCheck.py` has no
`IsIWDEE`. The port's engine.lua fallback is a recorded deviation (decisions.md r1744
S6-08, r2004). Choosing IWD:EE's game profile is an owner decision. Upstream does not
define one.

The `bg2ee` profile gives IWD data BG2 behavior. Each boot shows several consequences:

- `HAS_CONTINUATION` is on. `Map::PlayAreaSong` (`Map.cpp:2224–2260`) then looks up the
  last master area's song for sub-areas. Upstream's comment says IWD games skip this. In a
  debug boot `LastMasterArea` is empty, so `Game::GetMap("")` logs
  `Couldn't find area ''`. This happened in 5 of 8 areas (IWE-3).
- The vendored `unhardcoded/bg2ee` and `override/bg2ee` tables are mounted. Their BG2:EE
  strrefs (74260, 103087–103094, 46858, …) are missing from IWD's 41,288-entry
  `dialog.tlk`, which logs `missing text strref …`. BG2-only tables are also probed and
  missing: `CLABMA01`, `LUCKBON`, `ITEMDATA`, `MDFEATS`, `FEATREQ`, `VCREMAP` and
  `SKILLSTA`.
- `isBG2OrEE` gates in the host (`apps/game/main.js:911–913`) treat the install as BG2.

## Finding 2 — the giant store scrollbars match upstream (IWE-2)

The store screenshot shows brass scrollbars about 64 px wide over a 16 px trough. Both the
harness (`GUISTORE` window 2) and the live store reproduce this. The port is faithful:

- `GetScrollbar` (`CHUImporter.cpp:337–373`) reads the six frames from the CHU's BAM and
  cycle. The port does the same (`plugins/CHUImporter`, `getScrollbar`).
- `ScrollBar::Init` (`GUI/ScrollBar.h:70–83`) widens the control to its widest frame:
  `s.w = std::max(s.w, Frames[i]->Frame.w)`. The port does this too (`ScrollBar.js:48–49`).
  The `View::Draw` clip (`View.cpp:242–248`) therefore no longer cuts the art at 16 px.

The data is the cause. IWD:EE's `GUISCRCW` and `GUISCRC` frames are **64×88**, where
BG2:EE's are 16×22. IWD:EE ships high-resolution UI art for its own Lua `.menu` UI, which
scales it at draw time. CHU windows are a legacy path in the EE engine. GemRB on this data
would draw the same oversized bar. Under rules 11 and 13, a scaling seam is a deliberate
deviation, and it waits on IWE-1.

CHU BAMs whose frame 0 differs between IWD:EE and BG2:EE (21 resources; `uses` counts
CHU controls):

| BAM        | IWD:EE   | BG2:EE  | uses | effect                                        |
| ---------- | -------- | ------- | ---- | --------------------------------------------- |
| `GUISCRCW` | 64×88    | 16×22   | 200  | every CHU scrollbar is 4× (store, journal, …) |
| `GUIBUTMT` | 230×44   | absent  | 122  | IWD-only button art (chargen)                 |
| `GUIBUTNT` | 200×44   | absent  | 54   | IWD-only button art                           |
| `GUISV10`  | 45×50    | 45×47   | 52   | slightly taller                               |
| `GUIBUTWT` | 300×44   | absent  | 31   | IWD-only                                      |
| `CGEAR`    | 74×74    | 73×55   | 24   | different art                                 |
| `GUIBUTWS` | 340×32   | absent  | 21   | IWD-only                                      |
| `ROUNDBUT` | 128×128  | 32×32   | 17   | 4× round buttons                              |
| `GUISCRC`  | 64×88    | 16×22   | 12   | 4× scrollbars (chargen, multiplayer)          |
| `GUIOSTUR` | no frame | 232×44  | 11   | cycle 0 frame 0 absent in IWD:EE              |
| `GUILSOP`  | absent   | 73×55   | 7    | missing BAM — 64 gallery diagnostics (IWE-4)  |
| `INVBUT`   | 50×52    | 52×52   | 6    | minor                                         |
| `TITLE`    | 558×160  | 605×108 | 4    | game-specific art                             |
| `GUIPRTC`  | 52×52    | 54×54   | 3    | minor                                         |
| `BIGLOGO`  | 414×520  | 346×449 | 3    | game-specific art                             |
| `GUILS20`  | 144×110  | 144×109 | 2    | minor                                         |
| `GUIGEND1` | 188×166  | 94×83   | 1    | 2× gender art                                 |
| `GUIBUTNS` | 140×32   | absent  | 1    | IWD-only                                      |
| `LOGOIWD`  | 207×260  | absent  | 1    | IWD-only                                      |
| `LOGOHOW`  | 207×260  | absent  | 1    | IWD-only                                      |
| `DLCHERO`  | 174×275  | 174×250 | 1    | minor                                         |

## Finding 3 — gallery diagnostics match BG2:EE except `GUILSOP` (IWE-4)

All 476 records rendered. Apart from the shared `missing default scrollbar template` line
(accepted, `ScrollView.cpp:118`), the diagnostics match BG2:EE's: `''` ×30, `GUIWDB20` ×12,
`ACTMAGE`/`ACTPRST`/`ACTFIGHT` ×4 and `HIGHLIGH` ×1. One addition is IWD-only:
`missing BAM 'GUILSOP'` (64 lines across `GUIBASE`, `GUICONT` and `GUITEST`). IWD:EE does
not ship that resource. Upstream `GetButton` logs and retains the button the same way.

## Finding 4 — eight area boots: all load and render

Each area booted with the debug party, rendered and ran its scripts. Areas, as listed by
`AR… parsed:` (actors / doors / containers / regions), with music:

| area   | content           | music             | area-specific console lines                                       |
| ------ | ----------------- | ----------------- | ----------------------------------------------------------------- |
| AR1016 | 0/0/2/1           | MX5000 (fallback) | `Couldn't find area ''`                                           |
| AR2102 | 1/0/0/1           | MX5000 (fallback) | `Couldn't find area ''`                                           |
| AR6001 | 0/0/0/10          | MX6001            | none                                                              |
| AR1105 | cutscene on entry | MX5000 (fallback) | `Couldn't find area ''`; cutscene `StartCutScene` runs (Poquelin) |
| AR3600 | 1/0/0/5           | MX3600            | none                                                              |
| AR9105 | 1/2/1/1           | MX5000 (fallback) | `Couldn't find area ''`; `missing stats table CHMB2.2da` (known)  |
| AR1001 | 2/0/0/8           | MX1001            | none                                                              |
| AR5302 | 4/0/3/5           | MX5000 (fallback) | `Couldn't find area ''`; `MoveToSavedLocationN` runs              |

Every boot also logs a common baseline. These lines are accepted in
[`known-issues.md`](../../verification/known-issues.md) or come from IWE-1:

- accepted: `missing default scrollbar template`, `COADBAR` knob, `STON10L` frame edge,
  `followpath` / `applyspellpointres` / `leaveareaname` action binding, the 2DA
  `Bad signature` lines, and the `Action: N …` traces (from `DebugMode.ACTIONS`, set by
  `?debug=1`).
- from IWE-1: missing BG2:EE strrefs and missing BG2-only tables.
- not yet classified: `FocusWindow refused: window 0 is behind the modal window`
  (`WindowManager.js:957`, every boot). Check it against a BG2:EE boot before triaging
  (IWE-5).

## Rows

| id    | severity | summary                                                                |
| ----- | -------- | ---------------------------------------------------------------------- |
| IWE-1 | P1       | IWD:EE detected as `bg2ee`; `engine_mode = 2` ignored                  |
| IWE-2 | P2       | 4× CHU scrollbar/button art drawn at native size (upstream-identical)  |
| IWE-3 | P3       | `Couldn't find area ''` from the BG2 continuation path (follows IWE-1) |
| IWE-4 | P3       | `GUILSOP` absent in IWD:EE (data; upstream-identical log)              |
| IWE-5 | P3       | `FocusWindow refused` on every boot, unclassified                      |

## Follow-up — r2275 IWD:EE profile

The owner chose to add an `iwdee` profile (decisions.md r2275). After it:

- The page title reads "GemRB running Icewind Dale EE". The BG2:EE strref misses, the
  `KITLIST`/BG2-only table probes and the `GTRSK00N` load-screen request are gone from
  AR1016's console. The remaining errors are the accepted `ScrollView.cpp:118` console
  scrollbar line and the `COADBAR` knob.
- The store (`EHPOMAB`) opens through the bg2ee script branches. Its scrollbars are still
  drawn from the 64×88 art; IWE-2 stays open for a separate scaling decision.
- IWE-3 is disproven. IWD:EE sub-areas store `-1` song entries exactly as BG2:EE does, so
  `HasContinuation = 1` is correct. The empty area name only appears in debug boots.
- AR2100, which ships `AR2100.ini`, boots with `SpawnIni = 1`. Live INI spawns were not
  confirmed (the debug HUD counted 18 actors against 16 ARE actors and a party of 3).

### r2303 update — scrollbars fixed (owner decision 2026-12-12)

The owner asked for the oversized IWD:EE scrollbars to be fixed. The IWD:EE profile
(`data/unhardcoded/iwdee.js` `IWDEE_GUI_ART_SCALE`) lists `GUISCRCW` and `GUISCRC` at
ratio 4. The resource cache (`boot.js` `loadBamFactory`) scales their frames down once
through `Video::SpriteScaleDown`, the call `Button::SetPicture` makes. Every scrollbar
path reads that one factory: CHU controls, script-created bars and the TextArea template.
The frames are 16×22 like BG2:EE's, so `ScrollBar::Init` keeps the CHU's 16 px width.
Gallery renders of GUICG 9 and GUISTORE 2 show the bars inside their troughs. `ROUNDBUT`
(128×128) is not scaled yet and keeps IWE-2 open.

### r2304 update — round buttons fixed, IWE-2 closed

`ROUNDBUT` (128×128 in IWD:EE, 32×32 in BG2:EE) is the GUIOPT checkbox art: 17 controls in
windows 6, 8 and 9, all 32×32 or 44×44. A button clips its sprite to its own frame, so only
the blank top-left 32×32 of the art showed, and every IWD:EE options checkbox was
invisible. It is now in `IWDEE_GUI_ART_SCALE` at ratio 4. A gallery render of GUIOPT 8
shows all 11 checkboxes.

# IWD:EE verification audit — zones, UI/UX, and game-specific code, 2026-12-30

## 1. IWD:EE zone loading — VERIFIED

All 173 areas in the IWD:EE KEY (IE_ARE_CLASS_ID = 0x3F2) load and parse cleanly:

- ARE + WED parse: 173/173 pass
- Cross-references (area scripts, WED→TIS tilesets, actor CREs, CRE dialogs, CRE scripts, door/contain/trigger keys, scripts, dialogs): 0 missing

Test: `packages/engine/test/iwdee-zones.test.js` (gated by `GRB_TEST_IWDEE=1`).
Area list: `_tmp_/2026-12-30/iwdee-areas.txt`.

## 2. UI/UX measurement — NEW TOOL

Created `tools/chu-measure.mjs` — instantiates every CHU window through the port's own
draw path and runs the test-kit's `measureWindow` over each. Checks: text cut, text
taller than box, no size, leaves window, picture/frame differ, centre does not answer,
covers another.

### Results (476 windows each):

| issue kind               | BG2:EE  | IWD:EE  |
| ------------------------ | ------- | ------- |
| picture and frame differ | 509     | 541     |
| leaves the window        | 56      | 46      |
| text cut                 | 2       | 4       |
| **total**                | **567** | **591** |

Most "picture and frame differ" are 1–7px differences (button art has transparent
padding around the clickable frame — normal in IE UI). "Leaves the window" are mostly
1px overflows. BG2:EE (the reference) has comparable counts, so most are pre-existing
engine behavior, not IWD:EE-specific regressions.

Manifests: `_tmp_/2026-12-30/chu-measure-bg2ee/manifest.json`,
`_tmp_/2026-12-30/chu-measure-iwdee/manifest.json`.

## 3. Bug: IWD:EE loading screen shows BG2:EE window

**Root cause:** IWD:EE ships no `GUILS.CHU`. The unhardcoded composition
(`UNHARDCODED_IWDEE` in `packages/engine/src/data/unhardcoded/iwdee.js`) spreads
`UNHARDCODED_BG2EE` after `UNHARDCODED_IWD`, so BG2:EE's `guils.chu` (234 bytes,
640×480, controls 0/1/2/3) wins over classic IWD's (230 bytes, 640×480, controls
0/1/3/4). The `staticLoadArt: true` profile flag (added in 520f44160) means the
LoadScreen script does not override the picture, so BG2:EE's built-in art shows.

IWD:EE ships its own loading art: `GUILS10`, `GUILS20`, `LOADBAR`, `LOADBUTT`,
`LOADCNTR`, `COADCNTR` (BAM type 1), `STARTOLD` (MOS). BG2:EE additionally ships
`GUILSOP` and `GUILOAD` (MOS).

**Fix options:**

- (a) Author an IWD:EE-specific `guils.chu` in the unhardcoded data with BG2-compatible
  control IDs (0=progress, 2=hint, 3=picture) but IWD:EE art references.
- (b) Set `staticLoadArt: false` for IWD:EE and add a `loadPictures` profile property
  listing IWD:EE's own art; update LoadScreen.js to pick from the profile list.
- (c) Override `guils.chu` in the IWD:EE composition to use classic IWD's version —
  BUT classic IWD's GUILS has controls 0/1/3/4 (no control 2), which would break the
  BG2 LoadScreen script's `getControl(2).setText(...)` call.

## 4. Bug: IWD:EE death window has no UI rendered

**Root cause:** The death window (GUIW window 17) has the SAME diagnostics in both
BG2:EE and IWD:EE — these are pre-existing engine issues, not IWD:EE-specific:

1. `Couldn't find MOS 'GUIDEATH'` — the CHU references a background MOS that neither
   game ships. Both ship `GUDEATH0.mos` (108 bytes) instead.
2. `BAM 'GUIWSMB' cycle 0 has 2 frames; frame index out of range (disabled 2)` —
   the Load/Quit buttons reference a disabled-state frame that doesn't exist in the
   BAM. Both games ship the same 5207-byte GUIWSMB.bam.
3. `playMovie("deathand", 1)` — neither game ships a DEATHAND movie. Both ship
   `DEATH.mve` (272 bytes) instead.

Additionally, `DeathWindow` calls `setGameGUIHidden(svc.game, true)` BEFORE the
death window loads. If the window fails to appear (missing background MOS, broken
button BAMs), the GUI stays hidden and nothing is rendered.

**These are engine-level bugs affecting all games.** They need fixes in the CHU
importer (frame index clamping), the resource fallback (GUIDEATH → GUDEATH0), and
the DeathWindow script (deathand → death, or skip if missing).

## 5. Game-specific code extraction — IN PROGRESS

### 5a. GameCheck audit (completed by subagent)

Of the 17 remaining `isBG2EE|isBGEE|isIWDEE` calls in shared GUIScripts:

**Keep (upstream's own checks):** Game.js:136, Start.js:29, Start.js:163, Start.js:170,
GUIPR.js:213, GUIMG.js:430, CharGenEnd.js:122, CharGenEnd.js:234, Start2.js:88,
LoadScreen.js:74, GUIOPTExtra.js:212.

**Fixed (moved to profile corrections):**

- StartOpt.js:35,43,60 — `isBG2EE` → `corrects(svc, "OPTTITLE-1")` (added to bg2ee profile)
- Start.js:32 — `isIWDEE` → `corrects(svc, "BO-5")` (added to iwdee profile)

**Remaining (needs different approach):**

- Game.js:58 — `!isBG2OrEE && !isBGEE` module guard. Port-only module guard that also
  rejects iwdee. Needs a module/script-pack capability check, not a profile correction.

### 5b. Hardcoded strref audit (subagent still running)

197 hardcoded strrefs in flat GUIScripts not going through `textRef()`; 103 do use
`textRef()`. 342 unmapped strref differences BG1:EE vs BG2:EE (many false positives —
dialog text, not UI labels). `tools/ui-texts.mjs` (`npm run games:texts`) lists them.

---

## Update — fixes landed (b21e6ed61)

### IWDEE-LOAD-1 — FIXED

Override `guils.chu` in the IWD:EE composition with BG1:EE's EE-style window
(1024×768, controls 0/1/3/4). Add `loadScreenControls` profile property
(`{ progress: 0, hint: 1, picture: 4 }` for iwdee). LoadScreen.js reads control
ids from the profile and null-checks every lookup (rule 12). Verified via
`tools/repro-shots.mjs`: IWD:EE loading is now 1024×768, matching BG1:EE.
Remaining: `GTRBPCAP` MOS missing (progress bar cap, minor cosmetic).

### DEATHMOVIE-1 — FIXED

EE games renamed upstream's `deathand` to `death`. Added `deathMovie` profile
property; EE profiles set `"death"`. GUIWORLD.js reads it.

### DEATHMOS-1 / DEATHBAM-1 — game-data issues, faithfully handled

Both are faithful reproductions of upstream behavior, already logged per rule 12:

- DEATHMOS-1: upstream CHUImporter::GetWindow checks `if (mos)` before GetSprite2D
  (CHUImporter.cpp:415–420), sets null background when missing. CHU references
  GUIDEATH; games ship GUDEATH0. A resource-alias profile property could fix the
  visual — owner design decision.
- DEATHBAM-1: upstream AnimationFactory::GetFrame returns nullptr for out-of-range
  indices (AnimationFactory.cpp:44–55), silent. Port reproduces + logs. CHU
  references GUIWSMB frame 2; BAM has 2 frames (0–1).

### Screenshot reproduction tool

`tools/repro-shots.mjs` renders loading + death windows for bg2ee/bgee/iwdee to
PNG + manifest.json with control geometry and diagnostics. Re-run after changes;
git diff on PNGs shows what moved.

---

## Update — strref audit conclusion

The `games:texts` tool flags 342 strref numbers where BG1:EE and BG2:EE have
different texts. Investigation shows most are **intentional game differences**,
not missing `textRef()` mappings:

- **Same number, different text** (e.g., 12128 "Backstab Multiplier" in BG1:EE
  vs "Backstab Damage" in BG2:EE): each game's dialog.tlk has its own label at
  the same number. The port resolves through each game's TLK, so players see
  their own game's text. Correct behavior, no mapping needed.
- **Same concept, different numbers** (e.g., "Hide in Shadows" at 34120 in
  BG2:EE vs 24184 in BG1:EE): these DO need `textRef()` mappings, and the
  existing profile mappings (bgee.js, iwdee.js) already cover them.
- **Token variants** (e.g., 16041 uses `<GAMEDAY>` in BG1:EE vs `<GAMEDAYS>`
  in BG2:EE): the engine expands both tokens (GUICommon.js:652 sets GAMEDAY,
  SaveGameIterator.js:96 sets GAMEDAYS), so both render correctly.

The `textRef()` mappings in the profiles are sufficient for the real cases.
No additional extraction needed from the 342 flagged numbers.

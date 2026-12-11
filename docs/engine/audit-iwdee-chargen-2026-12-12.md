# IWD:EE start menu and chargen walk-through — 2026-12-12 (r2301)

Scope: retire the unclassified IWE-5 log and walk IWD:EE's live start flow in the
browser host (`grb-dev-iwdee`, `?game=/game`):

1. boot and logo movies;
2. the campaign chooser (START window 11) and the IWD campaign;
3. the intro movie and main menu (Single Player → New Game);
4. character generation: Gender → Appearance → back to the overview.

The console was read at each step.

## Findings

| id    | severity | area         | finding                                                                                                                                                                                                                                                                                                                                                                                                                              | status                   |
| ----- | -------- | ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------ |
| IWE-5 | P3       | window focus | `FocusWindow refused: window 0 is behind the modal window` did not fire anywhere in the walk. The text was also wrong: `ModalWindow()` is always `windows.front()` (`WindowManager.cpp:132–136`), so the search from it (`:166–170`) misses only a window that is **not open**. The message now says so and names the modal window.                                                                                                  | disproven; message fixed |
| IWE-6 | P2       | chargen UI   | The Appearance step showed only the `NOPORTLL` placeholder and logged `SpriteFromPy: no image resource 'NHORCL'` / `'NJANL'`. The r2275 iwdee profile let bg2ee's `pictures.2da` (BG2's NPC portraits) replace iwd's; IWD:EE ships none of those BMPs. Measured over every overlapping table (`grb-tmp/probe-iwdee-tables.mjs`): `pictures.2da` resolves 1/48 names from bg2ee and 20/20 from iwd.                                   | fixed r2301              |
| IWE-7 | P2       | party UI     | IWD:EE ships no `S` portraits: only `L` (420×660, 2× BG2:EE's 210×330) and `M` (169×266). `PortraitApplySelection` sets `SmallPortrait` = row + `"S"` (`GUIPortraitCommon.py:276–279`), which names a missing BMP, so the party bar falls back to the empty portrait. `Button::SetPicture` would downscale an `M` to fit (`Button.cpp:603–608`). The oracle has no IWD:EE profile to say which suffix the small portrait should use. | open (owner decision)    |
| IWE-8 | P3       | movement     | `moverate.2da` is also an overlap where bg2ee wins: 22 BG2 animation rows against iwd's 195 IWD rows. Creatures missing from the table fall back to the walk animation's frame count (`Actor.cpp:422–425`), which is sane. Not changed without a speed comparison against IWD:EE creatures.                                                                                                                                          | open                     |

Classified as data shapes or upstream behaviour:

- **The first portrait offered to a male is female (`DFF_`).** `RandomPortrait` assumes
  male rows come first (`PortraitsStart = FindValue(0, 2)`, `GUIPortraitCommon.py:189–197`),
  and IWD's table begins with a female row, so a male rolls row 0. GemRB's classic IWD
  does the same. `PortraitNext`/`PortraitPrev` filter on gender, and the arrows cycle
  through male portraits correctly. Not changed (rule 11).
- **`START window 11 is missing control 3`.** IWD:EE's campaign chooser has buttons 1 (IWD)
  and 2 (Heart of Winter) and no Black Pits 2 button. Upstream's `RunStartEE` would raise
  on `None.OnMouseEnter` and never bind Options or Quit. The port logs the missing control
  and binds the rest. The log is accurate (`known-issues.md`).
- **Escape on the main menu opens "Are you sure you wish to quit the game?".** Upstream does
  the same: `ExitButton.MakeEscape()` (`Start.py:75`).
- **`Unable to add scrollbars: missing default scrollbar template`.** Already accepted
  (`ScrollView.cpp:118`).

## Fix (r2301)

- `data/unhardcoded/iwdee.js` keeps `UNHARDCODED_IWD["pictures.2da"]`, as r2279 kept
  `randitem.2da`. EE games read only the GENDER column; paper-doll colours come from
  `racecolr`/`clascolr` (`PaperDoll.py:23–24`).
- Pinned by `r2301-iwdee-portraits.test.js`. Its retail check resolves every row + `L` in
  IWD:EE's key, and it fails without the fix.
- Verified live: the Appearance step shows IWD:EE portraits, and the arrows cycle through
  male portraits.

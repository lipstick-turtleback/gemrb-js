# Design decision log

The living log holds the most recent entries, oldest first; every older entry
is preserved verbatim in the [decision-log archive](archive/README.md#decision-logs).
The latest archive, [2026-12-30](archive/decisions/2026-12-30.md) (the slot-mask
filter through the zone-script check), ends just before the first entry below.

Append new decisions at the end of this file. Record the reason and authority
for each decision. Put behavioral detail in the [mechanics pages](../../packages/engine-docs/mechanics/index.md)
and use [port status](port-status.md) for progress. When this log grows past
~500–700 lines, move the older entries verbatim into `archive/decisions/` and
list them in the archive index (AGENTS.md rule 7, owner directive round 864).
Never edit or delete past entries, and never rewrite this file wholesale: the
r2217–r2243 entries were lost that way and had to be
[restored from git](archive/decisions/rounds-2217-2243.md).

## Decisions carried forward

- **Preserve original data and follow GemRB behavior.** The project loads
  original game resources and ports GemRB's engine structure and behavior.
  Cite GemRB for runtime rules and use Near Infinity, WeiDU and IESDP to
  cross-check file layouts. Record disagreements, such as GemRB's signed CRE
  saves and resistances. [Reference sources](../../packages/engine-docs/reference-sources.md)
- **Keep the engine portable and self-contained.** Plain JavaScript ES
  modules; `@grb/engine` mirrors GemRB's `core/` and `plugins/` and reaches
  the outside world only through injected platform services and the
  `@grb/sdl` proxy. The legacy sim and `@grb/core` are retired.
  [Platform interface](platform-interface.md) ·
  [SDL compatibility](../../packages/engine-docs/mechanics/runtime/sdl-compatibility.md)
- **The engine draws its own GUI.** World raster, CHU windows, BAM fonts,
  the cursor and tooltips come from the ported `WindowManager` through the
  video seam. Host chrome only projects engine state and is retired piece by
  piece as upstream mechanisms land. [Draw order](../../packages/engine-docs/mechanics/presentation/draw-order.md)
- **Keep game data local.** GPL-2.0-or-later applies to the port. The committed
  GemRB oracle backup and vendored GemRB engine tables are the sanctioned
  free-software exceptions under the repo's data rule. Vendored tables are
  a fallback below original resources and overrides.
  [Upstream GemRB and licenses](../../README.md#upstream-gemrb--our-oracle-and-our-thanks)
- **Verify each behavior headlessly.** Every ported behavior gets a unit
  test; the guarded `npm test` (BG2:EE data by default), the `check` gates and
  the web build pass before every commit. Playwright is deferred until full
  code parity. [Repository rules](../../AGENTS.md)

## Entries

The entries that stood here — 2026-12-14, the second sweep through wave seventeen — are archived
verbatim: see [2026-12-14, waves two to seventeen](archive/decisions/2026-12-14-waves-two-to-seventeen.md).
Wave eighteen through wave thirty of that date now live in
[2026-12-14, waves eighteen to thirty](archive/decisions/2026-12-14-waves-eighteen-to-thirty.md), moved
verbatim when this log passed 500 lines (rule 7).

Waves thirty-one to thirty-eight of 2026-12-15 are in [their own archive](archive/decisions/2026-12-15-waves-thirty-one-to-thirty-eight.md).

The rest of 2026-12-14 through 2026-12-16 is in [its own archive](archive/decisions/2026-12-14-to-2026-12-16.md),
and what follows up to round 71 of 2026-12-18 in [another](archive/decisions/2026-12-16-to-2026-12-18.md). Rounds 72 to 99, of
2026-12-18 and 19, are in [the next one](archive/decisions/2026-12-18-to-2026-12-19.md). Rounds 100 to 134, of
2026-12-22 and 23, are in [one more](archive/decisions/2026-12-22-to-2026-12-23.md).

The entries of 2026-12-24 to 2026-12-27 (the edge scroll, the demo's last fixes, the films, the area
gate and the first CHU measure) are archived verbatim: see
[2026-12-24 to 2026-12-27](archive/decisions/2026-12-24-to-2026-12-27.md), moved out on 2026-12-31.

The entries of 2026-12-27 to 2026-12-29 (IWD2's display and windows, the independent profiles, the first
sessions in all three Enhanced Editions, the 0.9.6 rebase and the shops) are archived verbatim: see
[2026-12-27 to 2026-12-29](archive/decisions/2026-12-27-to-2026-12-29.md).

## 2026-12-30 · A save's empty preview is upstream's, and now it says so

`DoSaveGame` writes one `PORTRT<i>.bmp` per PC and one preview BMP. The portraits are guarded by
`if (portrait)` (`SaveGameIterator.cpp:426–435`), but the preview is **not**: `outfile.Create(...)`
runs and then `im->PutImage(&outfile, std::move(preview))` returns before the header when there is no
sprite (`:444–447`, `BMPWriter/BMPWriter.cpp:17`). A save with no screenshot therefore leaves a
zero-byte `<GameName>.bmp` — and `IsSaveGame` _requires_ that file before it will list the slot
(`SaveGameIterator.cpp:236`), so removing it would hide the save from the load screen. A first attempt
at "write no picture it does not have" did exactly that and turned `r2136`'s "the slot is listed"
red; the create stays.

What the port adds is the log rule 12 asks for: a null sprite now says
`no sprite for <file>: an empty preview is written, as upstream's null PutImage leaves it`, a failed
create or `putImage` names its reason, and `packages/engine/test/save-preview-write.test.js` pins the
empty file, the slot it keeps listed, and that a real sprite's bytes reach the disk. This is also why
`npm run saves -- build <id>` writes `BALDUR.bmp` at 0 bytes: the debug-save builder has no video
driver, so `Actor.copyPortrait(true)` and the driver screenshot both answer null (r2136). The one
question left is what a _harness_ save contains, kept in the [ledger](found-issues.md).

## 2026-12-30 · IWD:EE's saves carry portraits again (IWDPORT-1)

The save/load window of the IWD:EE picture set drew six empty frames where BG2:EE's show the
party. Measured cause, not a layout fault: `DoSaveGame` writes `CopyPortrait(true)`, i.e. the
**small** portrait (`Actor.cpp:6518–6525`, `SaveGameIterator.cpp:431`), and IWD:EE ships none —
its `chitin.key` holds `HMF_L` (420 × 660) and `HMF_M` (169 × 266) for every portrait, never
`HMF_S`. Upstream therefore writes no `PORTRT<i>.bmp` for that game and the load window has nothing
to draw. The party bar already solves exactly this with the profile correction `IWDPORT-1`
(`PortraitWindow.py:374–375`, `partyPortrait`), so the save writer takes the same correction
through a boot seam (`savePortraitFallback`): with the profile's `IWDPORT-1` the writer falls back
to the large portrait, saved at its **true size** as upstream asks of whatever it writes
(`:437–440`); without the seam the result is upstream's, byte for byte — which `r2136` keeps pinned
for BG2:EE. The engine core learns nothing about IWD:EE (rule 15): it asks for a fallback and the
profile, in `boot.js`, decides whether there is one.

The empty preview file is a separate, faithful result and is documented in the entry above. `_M`
would make the slot smaller (169 × 266 ≈ 135 KB against 830 KB) and stays open with IWE-7's owner
decision. Pinned by `packages/engine/test/iwdee-save-portraits.test.js`; drawn as
`iwdee-save-game` / `iwdee-load-game`.

## 2026-12-30 · IWD:EE's load screen is authored from its own art (IWDEE-LOAD-1, GTRBPCAP-1)

The loading screen of IWD:EE was drawn on that game's **save/load list** art. Measured, not
guessed: IWD:EE's `chitin.key` carries no `GUILS.CHU` at all (it has `GUILOAD.CHU`, the save/load
list, and the EE engine paints its loading screen from `LOADBAR`/`LOADCNTR`/`LOADHINT` in `.menu`
code), and `GUISRSVB` — the MOS the BG1:EE window uses as the loading backdrop, because in BG1:EE
it _is_ one — is, in IWD:EE, the four-row save/load list. So `IWDEE-LOAD-1`'s borrow of BG1:EE's
window put the wrong screen behind the bar and asked for `GTRBPCAP`, an end cap only BG1:EE ships
(`GTRBPCAP-1`). Upstream has nothing to borrow either: `unhardcoded/iwdee/` holds only
`gametime.2da`, so GemRB's `LoadScreen.py` finds no pack for the game and paints no loading screen.

The port now authors the window (`unhardcoded/iwdee.js` → `guils.chu`, rules 11 and 25: the port
addition is marked and its reason is here) from art IWD:EE does ship — a black 1024×768 field, the
game's own `GTRBPBAR` (341 × 22) as the filling bar at 341,600, the hint label in `STONEBIG` at
192,700, and an empty `GUICTRL` slot as the picture control (`CHUImporter.cpp:84–86`), which the
profile's `staticLoadArt` leaves alone because IWD:EE ships no `GTRSK` load picture. The control
ids stay 0/1/4, so `loadScreenControls` is unchanged. IWD:EE's own `LOADBAR`/`LOADCNTR` are not
used: upstream's animated progressbar blits every knob at the screen origin
(`Progressbar.cpp:62`), so a CHU cannot place those pieces, and the game's `.menu` code that can is
outside a CHU engine.

A cap-less linear bar is legal data here but upstream would dereference the null cap
(`Progressbar.cpp:49`), so `Progressbar::DrawSelf` keeps its rule-12 warning and fires it **once per
control** instead of once per frame — the diagnostic stays, a loading screen no longer floods the
log (rule 21's bound on repeated logging). Pinned by
`packages/engine/test/iwdee-load-screen.test.js` (the window's shape, its three resource names, the
profile's control ids) and `packages/engine/test/gui-progressbar.test.js` (one line for three
draws).

## 2026-12-30 · BG2:EE's load screen gets its bar back (BG2EE-LOADBAR-1)

Same family as the IWD:EE entry above, found while measuring the three EE games' loading
screens side by side. GemRB's vendored `unhardcoded/bg2ee/guils.chu` is the classic 640×480 BG2
window and draws its bar from BAM `COADBAR` with 200 knob steps. BG2:EE does not ship that name:
its `chitin.key` holds `COADBAR_`, a **single 70 × 61 frame** (BG1:EE, not BG2:EE, has the
200-frame 327 × 35 `COADBAR`). `Progressbar::DrawSelf`'s knob loop therefore had no animation and
painted nothing, so the flagship game's loading screen showed its backdrop and its two labels and
**no bar at all**, with `Couldn't create animationfactory for knob: COADBAR` logged on every
window load.

BG2:EE does ship the same EE kit IWD:EE has — its own `GPROGBAR` backdrop (640 × 480, the skull
screen with a black band at rows 369–459, measured from the MOS), `GTRBPBAR` (341 × 22),
`STONEBIG` and an empty `GUICTRL` slot. The authored window
(`packages/engine/src/data/unhardcoded/bg2ee-load.js`, merged in `unhardcoded/index.js` the way the
port's other corrections are) keeps the classic 640 × 480 size, backdrop and control ids
(0 progress, 1 the caption, 2 the hint, 3 the empty picture slot) and puts a **linear** bar of
`GTRBPBAR` in the band at 150,430. BG2:EE has no `GTRBPCAP` end cap, so the bar is cap-less and
`Progressbar::DrawSelf` warns once per control, as in the IWD:EE entry. The vendored
`bg2ee.js` stays byte-for-byte upstream's (`GENERATED … do not edit`); the correction lives in the
composition, next to CREATUREART-1/DOLLART-1/HITPUFF-1/STEPCOUNT-1. Pinned by
`packages/engine/test/bg2ee-load-screen.test.js`.

## 2026-12-30 · Dialog replies picked before are dimmed (SPOKENCHOICE-1)

GemRB's `GUIEnhancements` bit 128 (`GE_DIM_SPOKEN_CHOICES`, `GUIDefines.py:332`) makes a dialog
show the replies a player already picked in a dimmed colour when the same dialog offers them again.
The port had none of it: `GUIColors` stopped at `EMPTYCONTAINER` (26 entries), `DialogHandler` kept
no history, and the options page had upstream's seven enhancement rows but not the eighth that
turns the bit on — so even the option could not be reached.

Ported as upstream has it: `DisplayMessage.js` gains `TA_LB_SPOKEN` at index 27 (after
`EMPTYCONTAINER`, `count` 28 — the index is the `colors.2da` row, so the order matters and
`DisplayMessage.h:57–58` fixes it); `DialogHandler` records each displayed reply against its
dialog's resref when it is picked (`DialogHandler.cpp:275`), answers `SpokenChoices()` only while
`GUIEnhancements & 128` is set (`:382–389`), and passes the tint with the option
(`DialogOptionTint`, `:195–202`) into `TextArea::SetSelectOptions`, whose tint path already
existed. The options page gains the eighth row and, with it, upstream's two removal branches
(`GUIOPTExtra.py:369–377`, `:382–386`): the EE windows keep 26/27 for that row and the sweep starts at 28,
while IWD's non-consecutive ids remove exactly 26, 33 and 36. PST's window ships only seven rows,
so its eighth checkbox and caption (18/19) are created as upstream creates them (`GUIOPTExtra.py:323–331`); a
row that still has no control is refused with a rule-12 log instead of throwing on the null.

Pinned by `packages/engine/test/dialog-handler.test.js` (a picked reply is tinted on the next
presentation with `GetColor(TA_LB_SPOKEN)` = index 27, and nothing is dimmed with the bit clear)
and `packages/engine/test/r1460-guioptextra.test.js` (the eighth row owns bit 128, its caption is
titled, and the sweep starts at 28).

## 2026-12-30 · The missing-button-image line says what upstream says (IWE-4)

`CHUImporter::GetButton` logs `Cannot Load Button Images, skipping control` when a CHU's button
names a BAM the installation does not have (`CHUImporter.cpp:88–93`), and the port logged its own
`missing BAM '<ref>'; retaining button` instead. Read again, upstream's wording overstates what it
does: `ctrl = btn` is set before the lookup (`:44`), so the button survives and only its images are
skipped — the port's behaviour was already identical. Only the text changes, so a diagnostic read off
a GemRB log and one read off the port's now say the same thing, with the control's location and the
missing ref appended as context (rule 12). The 64 IWD:EE gallery diagnostics this line accounts for
stay: measured 2026-12-30, its `chitin.key` holds no `GUILSOP*` resource of any type while BG2:EE
ships `GUILSOP`, so the game's own windows name art it does not have. Pinned by
`packages/engine/test/chu-createwindow.test.js` and `packages/engine/test/gui-loadwindow.test.js`;
the accepted-live-line list in `docs/engine/verification/known-issues.md` carries the new text.

## 2026-12-31 · The window measure works in screen pixels, and the pictures judge only new notes (MEASURE-1)

The UI sanity sweep over the 187 picture scenes and the 476-window CHU gallery reports boxes per
control, and it was comparing each control's own `frame`. A view's frame is measured from its parent's
origin (`View::SetFrameOrigin`), so the tool invented overlaps that no player can see: BG2:EE's GemRB
options button is reparented inside the controls logo (`GUIOPTExtra.py:62–64`), and every options
scene named control 50 lying over the buttons behind the logo. It also exempted a text area's own
scrollbar in one of the two pair orders only, so `journal`, `level-up` and `level-up-skills` reported
the bar over the text it belongs to. Both rules now use the screen box
(`Control::convertPointToScreen`), skip a control that holds the other one, and skip a scrollbar paired
with its text area in either order (23 of the 54 `covers another` rows were phantom; retaking the 24
affected scenes left 31). Nothing about drawing changed: 23 of the 24 retaken pictures were byte-same.

`leaves the window` now keeps the same three pixels of tolerance as an overlap: stock windows author
a button one to three pixels past their edge (`GUIW`'s 71×91 side buttons in an 80-wide window), and the
CHU gallery drops from 56 to 43 of 476 BG2:EE windows and from 46 to 35 of 476 IWD:EE windows. What
remains are the documented EE-anchor windows.

The 31 that remain are the games' own CHU rects — sliders authored 262×50 on a 40-pixel pitch, BG1:EE's
44×44 auto-pause check boxes under 312×53 label buttons, and the world map's four 49×50 buttons around
its 79×78 compass — and the record window's title is authored 24 pixels high with the 30-pixel `REALMS`
font. Judging each one again every release is how a sanity report stops being read, so they are listed
with their numbers and reasons in `tests/pictures/src/known.js` (`KNOWN_STOCK`) beside the older
`KNOWN_ART` allowlist, and the report keeps only the notes nobody has judged. The missing-cap warning
of the boot load screen names its pack, window and control for the same reason (`guils window 0 control
0`); it is accepted and explained in `known-issues.md`.

One picture did change: `world-map`. Its approved drawing dated from 2026-12-26 and showed the map
scrolled to Athkatla while the scene stands in Umar Hills; the retake shows Umar Hills with its label
and the party's marker, which is what the world map is for (`GUIWMAP` centres on the active area). The
stale picture was approved because the release check only retakes the short list before a commit, so
the new one is the first time that scene was drawn since. Pictures retaken 2026-12-30/31: 24 scenes,
1 changed, 23 the same.

## 2026-12-31 · The IWD:EE Enhancements page keeps eight rows (IWDEEROW-1)

Retaking the IWD:EE set after the measure was fixed is what showed it: `iwdee-enhancements`
changed by 1,555 pixels, and the new notes named GUIOPT window 10 — the auto-pause window the
Enhancements page is drawn on. `GUIOPTExtra`'s id map only renumbers rows for `IsIWD1`, which is
classic `iwd`/`how` (`GameCheck.py:79–82`), so IWD:EE takes the `else` branch: row 8 is the game's
own 26/27 pair and `DeleteControlsFrom(28)` keeps both (`GUIOPTExtra.py:19–31`, `:370–387`). The
profile's two-column layout placed seven rows, so the sixth caption (439,273 292×52) was laid
exactly on the eighth caption (478,273 200×53): the picture printed "Dim dialog replies already
picked" over "Remember already identified items", the eighth gem kept its 44×44 CHU frame around
32×32 art, and a click on either the gem or the caption reached the sixth row's button.

The page now places all eight rows. The test (`packages/engine/test/iwdee-enhancements-rows.test.js`)
checks the pair's numbers and that no two placements overlap, so a seventh row cannot come back
unnoticed; the picture is retaken. This is the loop the picture check exists for — a scene whose
stored notes were read after a change instead of only before the commit.

## 2026-12-31 · The end of an IWD:EE game: no death film, one line, the window (DEATHFILM-1, DEATHHUD-1)

The first picture of a party falling in IWD:EE (`iwdee-game-over`, Easthaven, every PC killed with
`pc.die(null)`) opened with two log lines nobody could act on: `Failed to load resource: … 404 (Not
Found)` and `Movie death: MEDIA_ELEMENT_ERROR: Format error`. The cause is the game's own data: the
IWD:EE profile names `death` for `GUIWORLD.py:119–122` (DEATHMOVIE-1), and `movies/` of that install
holds avalanch, bislogo, credits, ecredit, howdrag, howseer, intro and logo — no party-death film.
The browser factory then did what the other adapters do for a lookup miss: it asked
`filesystem.mediaUrl(path)` for a file that is not there, so the page fetched nothing printable and the
`<video>` reported a decode error instead of the miss.

Upstream is silent (`Interface.cpp:2145–2148`: `GetResourceHolder` is null → `return -1`, the GUI
script ignores the result), so the port owes one clear line of its own and no element. The factory now
refuses after the `mve` check — `Movie <ref>: the game has no movies/<ref>.wbm` — and makes no
`mediaUrl` call and no `<video>`; `packages/platform-web/test/movies.test.js` pins both halves (the
line, and that no element is created). The same test used to assert the pre-fix behaviour ("a movie
nobody has still names its path, so the element reports it"), which was the bug written down.

Two ledger rows close with it. **DEATHFILM-1** is fixed by the factory change (archived this round).
**DEATHHUD-1** is disproven: the bars standing beside the death window are the oracle's own design —
`Game.cpp:1663–1669` follows `DeathWindow` with `ToggleViewsEnabled(false, "NOT_DLG")`, whose comment
says "That's for BG as the action bars to the left and right remain visible", and the `CS_HIDEGUI` bit
that `SetCursorState(0)` clears (`Actions.cpp:827–837`) is the same 16 that `CommonWindow`'s
`SetGameGUIHidden` sets — two names, one flag, upstream's order. The port follows both
(`Game.js:768–772`, `Interface.js:4695–4705`) and the picture shows the window, its text, LOAD/QUIT and
the three `Brogan: Death` lines with the bars where upstream leaves them.

The mechanics page gained the lookup rule (`mechanics/presentation/movies.md` §5) and the line joined
`known-issues.md`'s release-check table and the `EXPECTED` pattern of `tests/pictures/src/known.js`, so
`npm run pictures:notes` stays empty over the 228 approved pictures.

## 2026-12-31 · IWD:EE's menu and character creation join the picture check (the owner's harmonization ask)

The IWD:EE set had windows, places, talk and spells but no moment before a game: no menu and no new
character, which is where BG2:EE's set starts (`menu-*`, `create-*`). Ten moments now do, written with
the same helpers and the same page-by-page shape: `iwdee-menu`, `iwdee-menu-single`, `iwdee-menu-quit`,
and `iwdee-create-{start,gender,appearance,race,class,alignment,abilities}`.

Two laws had to be found, and both are the engine's, not the scene's:

- **Two films open IWD:EE**, the EE logo and INTRO (`Start2`'s intro arm), and a film plays by the real
  clock, so a scene escapes both — the first Escape skips the logo, the second the intro, and only then
  does START 0 appear (`SINGLE PLAYER`, `MULTI PLAYER`, `MOVIES`, `QUIT`, `OPTIONS` and the version
  label). `MENU` in `scenes-iwdee.js` is that pair of keys, and the probe walk in
  `_tmp_/probe/2026-12-31` is where it was read off.
- **The gender page's DONE leads to the appearance page**, not back to the overview: `GUICG1`'s
  NextPress hands over to `GUIPortraitCommon` (GUICG1.py:68–76). Only that page's own DONE returns to
  Character Generation, with the step counter on race. The creation chain in the scenes follows it, so
  `iwdee-create-appearance` is a page of its own rather than a step of gender.
- The class page is GUICG window **22** for IWD:EE with DONE on control 7 (`FIGHTER`…`SHAMAN`,
  `MULTI-CLASS`), and the roll page is window 4; both were read off a deliberately failing click, whose
  error names every visible control — the discovery loop `stage.js` gives for free.

What the pictures show is the game's own CHU doing its job: the seven-step Character Generation window
with the portrait panel; the gender symbols and their "aesthetic choice" note; the appearance page with
the paperdoll arrows and CUSTOM; the seven races with their explanation; eleven classes with PALADIN and
MONK greyed for a half-elf; nine alignments; the ability roller with `TOTAL ROLL: 76`, +/− pairs and
RECALL disabled until a roll is stored. Two warnings come with them and are the data's:
`Couldn't find MOS 'HAFF_L'` / `'HAFF_M'` — a portrait is asked for as a MOS first and is a BMP (the
same row that already accepted `GENDWRFL` and `ALORAL`), now named in `known-issues.md` and matched by
`EXPECTED` in `tests/pictures/src/known.js`.

The set is 238 moments (BG2:EE 158, IWD:EE 62, BG1:EE 18); the counts in `tests/pictures/README.md`,
`AGENTS.md` and the picture test's game-filter case follow the scenes themselves.

## 2026-12-31 · The owner's look pass: centred creation pages, a legible quit box, a log that says something (CGPOS-2, QUITBOX-1, LOADNOTE-1)

Three pictures drew the three complaints, and each turned out to be a rule rather than a slip.

**The creation pages (CGPOS-2).** `iwdee-create-abilities` showed an 865-wide page glued to the
overview's left edge with a 159-pixel hole on the right. The placement is GemRB's
(`bg2/CharGenCommon.py:19–24`: every page at `CharGenWindow`'s x, bottom-aligned) and it is right
where a page is as wide as the overview — BG2:EE and BG1:EE author theirs 1024 wide, exactly `GUICG`
window 0. IWD:EE authors its own: 865 for the step pages, 539 for the gender panel. The overview's
profile now asks for the centred placement, which subtracts nothing anywhere else.

**The quit box (QUITBOX-1).** `iwdee-menu-quit` showed one small line in the top-left corner of a
657×234 stone plate. That is the data: the question is `START` window 3's text area (580×126, font
`NORMAL`, `bg2/Start2.py:164–179`). The page now draws the same strref (19532) as a centred label in
that frame in the game's stone heading font (`fonts.2da` row `STONEBIG`), which is what the owner
asked for — bigger, centred, with the plate's own margins.

**The log (LOADNOTE-1).** "when game is started/loaded empty chat/log windows looks a bit stupid. at
least draw there that game was loaded." No game string exists for it — `dialog.tlk` has "Loading Game"
(9888) for the screen that has just closed — so `Interface::EnterGame`'s port (`runEnterGame`) writes
one line of its own through `MessageWindow.noteGameStart`: `Game started.` or `Game loaded.`, and only
while the log is empty. A campaign that opens with words keeps them.

All three are owner directives, so each is a marked port deviation with a profile switch where one is
needed, a mechanics-page paragraph, a ledger row and a pin: `packages/engine/test/loadnote.test.js` for
the log line, the `iwdee-create-*` and `iwdee-menu-quit` pictures for the two placements. The picture
sets are retaken with them, because the log line reaches every scene that loads a save.

## 2026-12-31 · Every IWD:EE floor on one page, the chapter hubs in the picture check, and a coverage count for all three sets

Three pieces of tooling, none of them in the engine (owner: "keep adding automated tooling… you can
have separate package for this. no need to hardcode anything in actual universal engine").

**`zones:sheet` — a contact sheet of an install's zones.** `@gemrb-js/zone-check` already answered
"does every zone load and draw" with a table (`zones:audit`); a table does not say whether the
floors look right. `packages/zone-check/src/sheet.js` composites each zone with the same
`composeAreaView` the hosts use, box-shrinks it into a cell of a grid (aspect kept, the rest of the
cell in a dark empty colour so a miss reads as a hole), and `bin/sheet.js` writes one PNG plus a
`.txt` legend naming the zone in each cell. Nothing names a game: the zone list is the install's own
KEY, and the command works for BG2:EE and BG1:EE unchanged. IWD:EE on 2026-12-31:
**173/173 floors into 10×18 cells of 160 px (1618×2914)**; the grid maths, the shrink and the miss
are pinned by `packages/zone-check/test/sheet.test.js` (four tests, no game data; rule 21 — each
loop's bounds are the cell box, proved by a test rather than by looking at a picture).

**The night question asked of every zone.** `zones:audit -- --night` composed each floor twice, at
hour 12 and hour 0, and compared them (`sameSurface`): **173/173 keep the right floor at night, 0
with art of their own, 173 without** — IWD:EE ships no `{wed}N` tilemap, which the code already
taught (`test-zones.md`), now measured for the whole install instead of a sample.

**`pictures:coverage`, the count for all three sets.** `tests/pictures/src/coverage.mjs` indexes an
install's ARE resources and credits every scene with the area of the save it starts from, so
"how much of the game has a picture" is a number rather than a feeling. 2026-12-31:
IWD:EE **173 zones, 12 drawn by 57 scenes**, BG2:EE **423 zones, 33 drawn by 143 scenes**,
BG1:EE **520 zones, 5 drawn by 17 scenes**. The point is not the ratio — a picture is a moment, not
a map — but that the question can be asked per game with one command, and answered the same way
(`npm run pictures:coverage -- --game <bgee|bg2ee|iwdee> [--undrawn] [--json path]`).

**The chapter hubs, in walking order.** Five places joined the IWD:EE set between Easthaven and the
dungeons the campaign ends in: `iwdee-pass` (AR2000 Kuldahar Pass), `iwdee-vale` (AR3000 The Vale of
Shadows), `iwdee-forgotten-temple` (AR3600 The Temple of the Forgotten God), `iwdee-dorns-deep`
(AR6000) and `iwdee-wyrm` (AR7000 Wyrm's Tooth) — the names the world map's own captions carry, the
party `scouts`, and each drawn exactly like the BG2:EE and BG1:EE places (`place()`: explore, settle,
the pointer off the map). They are recipes in `packages/scenarios/src/debug-saves.js`
(`IWDEE_RECIPES`), so the same five moments are real debug saves (`?scenario=iwdee-vale`) as well as
pictures. With them the set has twelve of the install's 173 zones on a picture, and the other 161
are the ones the sheet and the audit above prove headlessly.

One log line was accepted on the way (rule 12): a headless boot has no window manager, so
`GemRB.LoadWindow` answers null for the load screen's `guils` window and the guard says so once —
`known-issues.md` now has the row, so it is not re-dug.

## 2026-12-31 · One installation registry

Keep the vendored packs and the indexes that select them together in engine data.
This lets boot and the search path use the same installation choices without
importing GUI scripts into core. The public indexes remain available at their
existing entry points. See [game profiles](../../packages/engine-docs/mechanics/runtime/game-profiles.md)
and the [dispatch review](archive/audits/audit-installation-dispatch-2026-12-31.md).

## 2026-12-31 · Direct saves use the start scripts

Retired the host's campaign mapping and the scenarios setter (HOSTGAME-1).
Both callers forward the map hint with the slot. The existing menu functions
own the selection before slot lookup. See [save files](../../packages/engine-docs/mechanics/persistence/save-files.md)
and the [review](archive/audits/audit-save-campaign-dispatch-2026-12-31.md).

The same review found that the host overrode game checks in both window
service objects. Removed those copies and restored the [journal](../../packages/engine-docs/mechanics/scripting/journal.md)
button's live campaign check (JRNLTOB-1).

## 2026-12-31 · The same class and ability rules on the page and in a recipe

The [three-install review](archive/audits/audit-ee-hero-selection-2026-12-31.md)
found an upstream spelling mismatch and a second unbounded roller. Use
per-table aliases from the profiles and keep the bounded arithmetic in
one place. [Character creation](../../packages/engine-docs/mechanics/characters/character-creation.md)
records the sources and the deviations (ORCRACE-1, ROLLBOUND-1).

## 2027-01-01 — A game is an entry, a folder and a profile

Owner directive: everything hard-coded for BG2:EE and BG1:EE moves to files of its own, the engine is universal,
IWD:EE comes first and later games (IWD2 next) must be easy to add.

- `boot.js` held the script lists of every game, their lookup, the calls into them and the detection: 580 lines. The
  lists are in `GUIScripts/modules.js`, `GUIScripts/iwd2/modules.js` and `GUIScripts/pst/modules.js` now, and the code in
  `plugins/GUIScript/ScriptModules.js`, which names no game.
- The fonts of the message log, the title size and the smooth letters of IWD2 were questions about the game in `boot.js`.
  They are data of the profiles (`extraFonts`, `faceSizes`, `smoothLetters`). The turning of paladins (PALTURN-1) and the
  open log of a new game (LOGOPEN-1) are corrections with their ids. PST:EE got a small profile, since it had all of these.
- `bg2TimeStruct` is `defaultTimeStruct` and reads the fallback of the installation registry.
- `npm run check:games` counts the checks for a family of games outside the scripts too, and refuses an import of the
  scripts or tables of one game. What remains in `boot.js` fills the facade that upstream's scripts read, and two checks of
  upstream's own (the race table of BG2, `CanLevelUp`).
- No behavior changed for any game. How to add one: [per-game corrections](../../packages/engine-docs/mechanics/runtime/per-game-corrections.md#to-add-a-game).

## 2027-01-01 — Count what a game asks for, then close the gaps

An opcode without a handler says so only when a player meets it, and a handler that does nothing never does. `npm run
zones:coverage -- --game "<install>"` now reads every file of an install that can name an effect, an action, a trigger or
an object filter, and compares them with the engine. IWD:EE lacks nothing now, BG1:EE neither; BG2:EE lacks only
`DeathmatchPositionGlobal`, which belongs to multiplayer.

- `NextTriggerObject` follows `Condition::AddTrigger` for every game, in scripts and in dialogues. Our own rule for the
  Enhanced Editions is gone.
- Three effects of the Enhanced Editions that upstream leaves open or reads wrongly follow IESDP and the games' tables (rule
  25): Seven Eyes with `7EYES.2DA`, the sequencer at a place, and the unselectable creature.
- Kept effects of `IWDOpcodes` no longer write the base, as decided for `FXOpcodes` (DRAIN-SAVES-1).

## 2027-01-01 — IWD:EE speaks for itself

- **Every question "is this BG2?" was read again for IWD:EE**, with the game's own texts as the judge: where its
  dialog.tlk has the sentence, the rule that says it belongs to the game. That gave it the lock on armour in a fight, the
  answer for a full spell book, the words of the shaman's dance and the wild mage, and the stories of its classes.
- **The stories are a flag of the profile, not a rule for all.** CLASTEXT.2DA has the same column in BG2:EE, but its one
  number there is a line of dialogue. BG1:EE has good ones too; it keeps what it had until someone compares it with the game.

## 2027-01-01 — Pictures of the whole campaign of IWD:EE

- **Twenty-two more moments of IWD:EE are drawn by the release check**: the world map, eleven places up to the last chapter,
  Heart of Winter and Trials of the Luremaster, and ten spells as strips. The first run found a spell that stopped the
  drawing (IWDPRO-1), which no headless test had seen.
- **A game's own projectile wins over GemRB's stand-in in IWD:EE**, as decided for PST:EE (PSTEE-14) and for two rows of
  BG1:EE (PRORAYS-1). BG1:EE and BG2:EE keep upstream's scorcher, whose look is approved.
- Every text number of `strings.2da` and `wildmag.2da` was read in the three games (DMGTEXT-1, SURGETEXT-1).

**What IWD:EE still lacked of BG1:EE's corrections.** The two lists were compared. IWD:EE now takes RECORDROWS-1 and FIRSTHP-1, whose texts
and rules its files back up. It does not take IMPORT-SPARE-1: its import page has no spare button. The spells of a book page are sorted
in every Enhanced Edition (SPELLSORT-1), so the two book scripts no longer ask for BG1:EE. The numbers of the wild surges come from the
profile of whichever game has them; `data/installations.js` names no game for it.

**The creatures of IWD:EE (IWDCREATURE-1).** Two of the new pictures showed a talking beetle. `findAvatarRow` takes the nearest row
below a number, as upstream does, so a missing row is never an error, only another creature. The rows are now in the profile. The number and
the art are from the animation INI files of the game, the kind of the art and the size from GemRB's table of Heart of Winter, which has the
same bodies under other numbers. The corrections shared by the Enhanced Editions are one function, `correctArt`, and IWD:EE takes it too. The
rows are written down and not made at the start of the game, because the INI files do not tell the kind of the art.

**A pose without art (POSEART-1).** Upstream draws nothing. Its type 16 already uses the attack for spells, so the plain attack now stands
in for the other attacks, shots and spells of every type. Other poses without art are as before.

**Weapons in the hands of creatures (WEAPONART-1).** The art was in all three games, and upstream's `+` in the table was a plan that was never
carried out. The rule is from IESDP and NearInfinity. It asks the game for the picture, so no row needs the mark.

**No green first letter in the log (LOGCAP-1, owner request).** The Enhanced Editions draw their log without the window files, which still name one.

**Advice in the log of IWD:EE (LOADHINT-2, owner request).** The load screen already leaves its hint in the log, so the fix is the list of hints in the
profile, not a second writer. "Game loaded." stays for games and moments without a hint.

**One line for each hit of a spell (DMGTWICE-1).** The engine ignores a damage row of `efftext.2da` in every game: the message with the amount says it.

**IWD:EE begins with a party (PARTYSTART-1).** It is the first Enhanced Edition with a scripts folder of its own, `GUIScripts/iwdee/`,
over the shared scripts. Only the two windows that no other game has are in it. What the shared scripts need to know (the script after New Game,
the experience of the expansion, the variables) is in the profile. IWD2's `SPPartyFormation` was not reused: its windows, tables and order differ.

**Two variables of the executable (EXPDOOR-1)** are set on entering any game, not only a new one, because saves of the last two days lack them.
A value that a script has changed stays.

**One place for all questions (QUITBOX-1, owner request).** A list of window numbers would be long and wrong for the next game, so the shape
decides. It is asked where the window is built, because the host opens some windows without the scripts' service.

**An item that a script takes and nobody has is no warning.** The first script of IWD:EE takes 76 items from each of six heroes, in case they were imported.
The line is now at the debug level.

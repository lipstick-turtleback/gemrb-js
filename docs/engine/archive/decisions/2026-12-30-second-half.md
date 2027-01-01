<!-- SPDX-License-Identifier: GPL-2.0-or-later -->

# Decisions of 2026-12-30, the second half

Moved verbatim out of the living [decision log](../../decisions.md) on 2027-01-01 to keep it
under its length budget (AGENTS.md rule 7). Never edited here.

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
question left is what a _harness_ save contains, kept in the [ledger](../../found-issues.md).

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

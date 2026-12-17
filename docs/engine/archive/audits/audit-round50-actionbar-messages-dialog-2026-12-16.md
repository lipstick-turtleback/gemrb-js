# Round 50 audit — the action bar and quickslots, the message window, the dialog state machine

Three read-only lanes on the three surfaces a player touches most: the buttons under the portraits,
the scrolling log, and a conversation. Each drove the port's real exports against an independent
transcription of the GemRB sources (`_refs_/gemrb-master/gemrb`, the behaviour oracle, rule 11) with
real BG2:EE/BG1:EE data. No lane modified a tracked file; their probes and full logs stayed under
`grb-tmp/round50/`. No fix is included in this commit (rule 20): the findings below are the work list.

## Totals

| lane      | probe      | subject                                                                     |        points |       matched |                    mismatched |
| --------- | ---------- | --------------------------------------------------------------------------- | ------------: | ------------: | ----------------------------: |
| dialog    | p1         | synthetic state-machine matrix                                              |         2 718 |         2 718 |                             0 |
| dialog    | p2         | importer census, 5 208 DLGs / 79 571 states / 154 823 transitions           |     1 375 127 |     1 375 127 |                             0 |
| dialog    | p3         | real BG2:EE conversation, driven                                            |         1 230 |         1 230 |                             0 |
| dialog    | p4         | install-wide opening differential                                           |        46 886 |        46 886 |                             0 |
| dialog    | p5         | party-switch matrix                                                         |           640 |           640 |                             0 |
| dialog    | p6         | bail-out matrix (no message area)                                           |            27 |            24 |                 3 (`DLG50-1`) |
| dialog    | p7–p9, p11 | branches, journal, action table, repeat conversations, `FindRandomState`    |        23 334 |        23 334 |                             0 |
| messages  | A          | `DisplayMessage` dispatch                                                   |         1 889 |         1 879 |       10 (`MW50-2`, `MW50-4`) |
| messages  | B          | strref guards                                                               |            66 |            58 |                  8 (`MW50-3`) |
| messages  | C          | the authored `GUIW10` pane on a real boot (scroll 400, colour 662, trim 30) |         1 092 |         1 092 |                             0 |
| messages  | C′/D       | dialog timer law, sink routing                                              |             7 |             5 |        2 (`MW50-1`, `MW50-5`) |
| actionbar | 1          | `InitButtons` over the 41 `IE_CLASS` rows and the class-less arms           |        14 304 |        13 012 |           1 292 (`QSLOT50-3`) |
| actionbar | 2          | the button table and the modal matrix                                       |        79 513 |        79 513 |                             0 |
| actionbar | 3          | `ReinitQuickSlots` and the slot table                                       |        42 018 |        42 018 |                             0 |
| actionbar | 4          | button ids → actions                                                        |         6 974 |         6 974 |                             0 |
| actionbar | 5          | state writes and the disabled gate                                          |           256 |           254 |               2 (`QSLOT50-1`) |
| actionbar | 6          | quick-spell book types                                                      |            71 |            60 | 11 (`QSLOT50-2`, `QSLOT50-4`) |
| **total** |            |                                                                             | **1 596 155** | **1 594 828** |                     **1 327** |

Every mismatched point is accounted for by the thirteen findings below.

## Findings

### The action bar

#### QSLOT50-1 · P3 · a state write must also clear the disabled flag

- **Port** `GUIScripts/ActionsWindow.js:984` — `btn.setState(state)`.
- **Oracle** `GUIScripts/ActionsWindow.py:1308–1314` — the BG1/else split writes the state **and then**
  `Button.SetDisabled(False)`; `Button.cpp:321–322`, `:460–478` show a button _drawn_ disabled is
  still pressable, and only the flag gates a press.
- **Measured** probe5·D: a press on a disabled-drawn slot leaves `ActionLevel` at 0 in the port where
  the oracle performs the action (1 of 2 cases). This is the **common** arm — Cast/Innate for every
  non-caster, Use without an ability, Bardsong, Turn Undead, the three thief skills, opcode-144 bits.
- **Fix shape** write the flag alongside the state, in the one helper the arm uses.

#### QSLOT50-2 · P3 · the quick-spell book type is the lowest set bit, not the highest

- **Port** `GUIScripts/ActionsWindow.js:134–142` (`unshiftBookType`) returns the highest set bit.
- **Oracle** `ActionsWindow.py:1670–1671` — `bin(v)[::-1].index("1")`, i.e. the **lowest**: 0 for
  `0xff`, 1 for `0xfe`.
- **Measured** probe6·B 9/64 and probe6·C 2/4. Reachable because `PCStatStruct.h:144` defaults
  `QuickSpellBookType[0]` to `0xff` and neither GAM importer overwrites it, so the first quick-spell
  button of a **loaded** party reads the wizard book instead of the priest one (port `LOCKED`, oracle
  `UNPRESSED` with its memo count).

#### QSLOT50-3 · P4 · `InitButtons` mutates the file-static default row

- **Port** `core/Scriptable/Actor.js:7825` rebinds a local row.
- **Oracle** `Actor.cpp:9985` takes `ActionButtonRow& myrow = DefaultButtons` — a _reference_, so the
  class row clobbers the file-static and every later `InitButtons(cls >= classcount)` inherits it.
- **Measured** probe1·G: 96 of the 115 distinct shipped `IE_CLASS` values are above `classcount` 22,
  and a monster's bar differs from the oracle's in four slots (one masked by the
  `UAW_BG2SUMMONS` arm) — 1 292 of 2 808 points.
- **Fix shape** port the reference semantics (mutate the static), not a copy.

#### QSLOT50-4 · P4 · `SetQuickSpellSlotType` stores without the `ieByte` cast

- **Port** `plugins/GUIScript/GUIScript.js:2189`; **oracle** `GUIScript.cpp:10826`
  `static_cast<ieByte>`. Only IWD2's `1 << IE_IWD2_SPELL_SONG` = 256 reaches it and no IWD2 install
  exists here (probe6·A confirms every BG2 book type is stored correctly), so latent.

#### QSLOT50-5 · P4 · a missing `modal.2da` is loaded silently

- **Port** `core/Scriptable/Actor.js:11648` passes `silent = true`; **oracle** `Actor.cpp:1636` does
  not (`GameData.h:142` defaults it false), so an install without `modal.2da` gets six empty modal
  states **and** a log line upstream. The table is absent from `chitin.key` and resolves only from the
  vendored unhardcoded set (whose bytes match the oracle's 7/7). Rule 12.

### The message window

#### MW50-1 · P4 · the history trim is armed as a one-shot where the oracle arms a repeat

- **Port** `core/GUI/TextArea.js:602` — `TrimHistory` armed with `repeats = 0`.
- **Oracle** `Interface.h:739` defaults the `repeats` parameter to `-1` (forever); `TextArea.cpp:429–435`
  returns early — before `ClearHistoryTimer` — for the whole of a dialogue, because
  `DialogHandler.cpp:436` installs `dialogBeginNode`.
- **Measured**: inside a conversation the port leaves **1 560 px (120 lines)** standing with a dead
  timer where the oracle trims to ≤1 300 px within 500 ms of the conversation ending.
- **Fix shape** arm the repeat the oracle arms; the dialogue gate then does the pausing.

#### MW50-2 · P3 · `HCStrings` indices are `uint32_t`, and the guard compares 200

- **Port** `core/DisplayMessage.js:142` — a possibly-signed index compared against a constant.
- **Oracle** `TableMgr.h:35` `HCStrings::TableMgr::index_t` is `uint32_t`.
- **Measured** case: `getStringReference(-1)` must answer `0xFFFFFFFF` (it answers `undefined`) and
  `hasStringReference(-1)` must answer **false** (it answers true), so `displayConstantString(-1, …)`
  prints TLK strref **6** ("Then join us by all means…") as a log line. No shipped caller passes a
  negative index (21 `displayConstantString` sites, 13 of them constant), so latent — and it is the
  fourth member of the signed-sentinel family (`REST30-1`, `INV-8`, `JRN30-2`).

#### MW50-3 · P3 · `GetString(-1)` routes to `dialogf.tlk`

- **Port** `core/Interface.js:1911` — `strref !== ieStrRef.INVALID` misses a JS `-1`, and `-1 & ALTREF`
  is truthy, so the read goes to the alternate table where `Interface.cpp:1369` reads the main one.
  Measured with a stub alt table; the other five spellings of the guard match. Latent (same cause as
  `MW50-2`).

#### MW50-4 · P4 · the host sink fires with nothing to write to

- **Port** `core/DisplayMessage.js:315` calls the sink unconditionally.
- **Oracle** `DisplayMessage.cpp:209–234` — the if-chain writes nothing when there is no label, no
  inventory area, no message area **and** no target.
- **Measured**: with all four absent the port still pushes a line. The code contradicts its own
  comment ("an observation of the state upstream just wrote"), and a host that logs the sink shows
  messages the engine never displayed.

#### MW50-5 · P4 · an absent colour seam falls back to black, not red

- **Port** `core/DisplayMessage.js:219` answers `ColorBlack` silently; `GameData::GetColor`'s fallback
  for an unknown row is `ColorRed` (the port's real seam does that). Only the _missing-seam_ case
  differs, and nothing is logged (rule 12).

### The dialog state machine

The machine itself came out clean across 1.45 M points; the three remaining rows are one latent state
and two silent paths.

#### DLG50-1 · P4 · a choose with no message area continues headless

- **Port** `core/DialogHandler.js:405–427` keeps walking after `GetMessageTextArea()` returns null,
  once it has ever seen a message area (`sawMessageArea`).
- **Oracle** `DialogHandler.cpp:371–376` aborts the conversation: `EndDialog`, `DF_IN_DIALOG` cleared.
- **Measured** probe6: the port keeps `DF_IN_DIALOG` (flags `9`), installs options and writes the
  journal where the oracle ends (flags `0`, `dlg` null). Latent (a boot always has `MSGWIN` by then).
- **Fix shape** key it off a boot-set "MsgSys configured" seam, not off history.

#### DLG50-2 · P4 · a `loadDialog` throw escapes into the action processor

- **Port** `core/DialogHandler.js:139–152` — a `BinaryFormatError` from a truncated `DLG` propagates;
  **oracle** `DialogHandler.cpp:59–66` leaves `dlg` null, logs "Cannot start dialog" and returns
  false. 0 of 5 208 shipped DLGs fail to decode, so mod data only.

#### DLG50-3 · P4 · a transition slice past the table is skipped silently

- **Port** `core/DialogHandler.js:340–342`, `:447–448` (`if (!transition) continue;`) against
  `DialogHandler.cpp:198–205`, which dereferences. 0 of 79 571 shipped states reach it, but it is a
  silent failure path (rule 12) that deserves one log line.

## Disproven premises

- **The action bar's names are not the engine's.** `HandleButtonClick`, `GetModalSpell` and
  `Interface::UpdateActionsWindow` do not exist in the oracle (0 grep hits); the real entry points are
  `GameControl::PerformActionOn`, `GemRB.GetModalState` and `ActionsWindow.py:384`.
  `ReinitQuickSlots` writes **no** `ieDword` (all `ieWord`), `itemuse.2da` is unrelated to the bar,
  `action = ACT_WEAPON1` is dead code in both, and hoisting `GetQuickSlot()` plus the missing
  `assert(slot < 8)` are harmless.
- **The message window does not cap at 100 lines while it fills.** Across 400 messages 132 ms apart
  both engines re-arm the 500 ms timer on every append and neither trims (0 trims); it settles at
  exactly 1 300 px = 100 lines afterwards. The pane's scroll offset (400/400), the colour table
  (662/662), the sound and `RESOLVE_TAGS` flag words and `SetFlags(OP_SET)` are all clean.
- **The dialog API the brief named does not exist**: `core/DialogMgr.cpp`, `DialogAppend`,
  `DialogBegin`, `GetNextEntry`, `EndDialogue`, `NUMCHOICES`/`SetNumChoices` and
  `GUIScripts/GUIDLG.py` have 0 hits (`GetEntry`/`GetTransition` are `WorldMap`/`DLGImporter`
  internals). `EndDialog` has **no** journal or XP effect — the journal comes from
  `UpdateJournalForTransition` inside `DialogChooseTransition`, XP from the dialog's own actions. And
  `DF_FREEZE_SCRIPTS` is set on 100 % of real conversations because every shipped `.dlg` in all four
  EE installs is v1.0.4 with `Flags & 7 == 0`, so the v1.0 `!FORCE_DIALOGPAUSE` fallback is
  unreachable on this data.

## Verified clean, with counts

- **Dialog** (1 449 959 points): the importer over 5 208 DLGs / 79 571 states / 154 823 transitions,
  the opening state of every shipped conversation (46 886), party switching (640), branches, the
  journal effect of a transition (429), the action table (22), consecutive conversations (22) and
  `FindRandomState` (22 861).
- **Message window** (3 037 points): `DisplayMessage`'s dispatch matrix over the real `GUIW10` pane,
  the pane's scroll offset (400/400) and colour table (662/662), the authored scrollbar drive (3/3),
  the strref guard spellings other than the `-1` case (5 of 6), and the `RESOLVE_TAGS`/sound flags.
- **Action bar** (141 832 points): the button table and the modal matrix (79 513 — every modal, every
  cancel arm, the thief-skill popup), `ReinitQuickSlots` and the slot table (42 018), the button-id →
  action map (6 974), `InitButtons` for the 41 rows that are _not_ above `classcount`, and the charge
  text of the chosen ability.

## Could not measure

- No C++ binary is built here: every oracle value is transcribed source text, and the lanes caught
  their own transcription slips during the run.
- **No saves exist under `_blobs_`** (0 files), so `QSLOT50-2`'s deployed `0xff` book type rests on
  both importers' source rather than a saved party; there is no IWD2 install for `QSLOT50-4`.
- **No classic CHU** (`_blobs_` holds BG2:EE + BG1:EE only), so the `GUIW`/`GUIW08` scrollbar link and
  the "importer reads a dword where `CHUImporter.cpp:274,356` reads a word" observation could not be
  settled.
- No browser, no live mouse: a button's _icon_ half was measured as state plus the ability's charge
  text, since no resref is readable off the control; the Stealth `TryToHide` arm belongs to another
  subsystem.

# Journal records, quests and user notes

[Dialogue transitions](dialog.md) · [GAM saves](../persistence/save-files.md) · [Clocks](../runtime/clocks.md) · [Calendar tests](../../test/scripting/journal.test.js) · [Year table](../../test/scripting/journal.year-table.test.js) · [Action writes](../../test/scripting/journal.actions.test.js) · [Section profiles](../../test/scripting/journal.sections.test.js) · [Indexed BG2:EE data](../../test/scripting/dialog.bg2ee.test.js) · [GAM boundary fixture](../../test/persistence/save-files.gam.test.js)

A journal is an ordered sequence. Two records may reference the same string, including after a successful quest update. A dictionary keyed by string reference loses information. Treat file order, filtered chapter indices and presentation order as separate coordinates.

## Twelve bytes at the save boundary

In GAME V2.0 read the little-endian u32 count at 0x4c and absolute u32 table offset at 0x50. Read record i at offset + 12i. GemRB validates neither number: it seeks to the stored offset and reads `JournalCount` records (GAMImporter.cpp:242–247). The bounds check is the port's addition — a positive count whose `offset + count × 12` runs past the stream, or an offset inside the header, throws a `BinaryFormatError` instead of allocating (`GAMImporter.js:765`). Load after globals, appending in order without merging, re-stamping or playing feedback. Write the same sequence and raw fields.

| Offset | Width | GemRB interpretation        | Compatibility evidence                                                                        |
| ------ | ----: | --------------------------- | --------------------------------------------------------------------------------------------- |
| +0     |     4 | Unsigned text reference     | Preserve 0xffffffff as a bit pattern during import. It has special meaning in deletion calls. |
| +4     |     4 | GameTime captured at update | Keep the raw value. A journal timestamp bypasses the GAM header clock conversion.             |
| +8     |     1 | Chapter                     | NearInfinity reads a two-byte chapter for engines outside BG2 and EE.                         |
| +9     |     1 | unknown09                   | IESDP labels this a reader indicator. NearInfinity leaves it unknown in BG2 and EE.           |
| +10    |     1 | Section                     | IESDP and NearInfinity describe BG2 flags. GemRB compares the full byte for equality.         |
| +11    |     1 | Group, a GemRB extension    | IESDP and NearInfinity associate 0x1f with external talk overrides and 0xff with dialog.tlk.  |

GemRB Game.h:109–129, Game.cpp:1104–1131 and plugins/GAMImporter/GAMImporter.cpp:83–85,238–246,553–565,638–640,679–693,776–802 supply the runtime contract. Compare IESDP file_formats/ie_formats/gam_v2.0.htm:176–184,781–837 and NearInfinity resource/gam/JournalEntry.java:32–36,57–69. WeiDU src/dlg.ml:146–165 describes the dialogue that can produce an entry. It does not settle the meaning of the last byte in a save.

**Interoperability risk.** A value of 255 at +11 can mean a built-in string to one reader and group 255 to another. GemRB's group deletion uses the byte even on imported entries. The source-marker interpretation alone supplies no evidence that 255 is a retail quest group. Report the raw byte alongside its profile interpretation. Likewise a value of 3 at +10 is the GemRB enum User, while a bit reader sees both low bits set.

For a byte-level fixture, decode `78 56 34 12 01 ef cd ab 0b a5 04 ff` as text 0x12345678, time 0xabcdef01, chapter 11, unknown09 165, section 4 and group 255. Append a second copy ending in 1f. A load/save cycle must retain both copies. The [binary test](../../test/scripting/journal.test.js) checks the bytes and decoded values independently. The [GAM boundary fixture](../../test/persistence/save-files.gam.test.js) carries the same twelve bytes through the save header: count at 0x4c, offset at 0x50, the record at that offset, and a writer re-emission whose familiar block starts exactly twelve bytes later.

## From a reply to a journal mutation

The journal write runs first, before the player's line is displayed and before the target's actions are queued, and it requires transition bit 0x10: `DialogChooseTransition` calls `UpdateJournalForTransition` before the display, and that helper returns unless the bit is set (DialogHandler.cpp:35–37,271). With 0x10 clear, the solved and unsolved bits alone write nothing. Use journalStrRef at transition offset 8, group = (flags shifted right 16) AND 255, and the section below. The handler builds this map at construction from a zero-initialized four-entry array (DialogHandler.cpp:27–33), fills it only when the sections feature is on, and indexes it with the two bits inside the transition helper (:35–47), which the dispatcher calls at :271. See [feature defaults](../runtime/game-features.md) for the switch.

| 0x40 unsolved | 0x100 solved | BG2, BG:EE, BG2:EE with sections | BG1, IWD, HoW, IWD2 and PST without sections |
| ------------- | ------------ | -------------------------------- | -------------------------------------------- |
| 0             | 0            | 4 UserBit                        | 0 Main                                       |
| 1             | 0            | 1 Unsolved                       | 0 Main                                       |
| 0             | 1            | 2 Solved                         | 0 Main                                       |
| 1             | 1            | 0 Main                           | 0 Main                                       |

GemRB ships no IWD:EE profile: `unhardcoded/` contains `iwdee/gametime.2da` but no `iwdee/gemrb.ini`, and the only IWD autodetect branch offers `how` or `iwd` (`GUIScripts/iwd/Autodetect.py:23–27`), so an IWD:EE install resolves to the `iwd` profile — sections off. The port runs it on a bg2ee-derived profile with `JournalHasSections = 1` (`iwdee-patch.js:161`) — a stated deviation whose header names decisions r2275. Under GemRB a 0x40 reply on IWD:EE therefore writes Main; in the port it writes Unsolved.

Bit 0x80 does not change this index. The BG2 journal screen labels section 4 Journal and section 0 user notes. Keep the numeric value when crossing that UI boundary. Compare IESDP dlg_v1.htm:215–244, NearInfinity dlg/Transition.java:30–31,111 and WeiDU src/dlg.ml:153–165. WeiDU's reader tests unsolved before solved. A dual-bit reply thus has different authoring and GemRB runtime interpretations.

### Installed transition counts

Count each indexed DLG transition table record with bit 0x10 once, before loose overrides. The columns count authored flag combinations before the profile map. A reply is counted even when it cannot be selected in a particular playthrough.

| Data set | Neither | Unsolved alone | Solved alone | Both | Nonzero group |
| -------- | ------: | -------------: | -----------: | ---: | ------------: |
| BG2 demo |    1230 |           1282 |          495 |    0 |             0 |
| BG:EE    |     395 |            583 |          292 |    0 |             0 |
| BG2:EE   |     383 |           1573 |          580 |    0 |             0 |
| IWD:EE   |       4 |              2 |            0 |    0 |             0 |

[Reproduction](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-dialogue-journal-2026-12-13.md). Nonzero groups and the both-set branch require [controlled transitions](../../test/scripting/dialog.test.js) in this sample. The counts exclude writes issued by script actions.

## Mutation algorithm

Game.cpp:1013–1131 and the port's [Journal](../../../engine/src/core/Journal.js) agree on the following order. Match text by the full unsigned 32-bit reference. Narrow section and group to bytes. Find the first matching record in storage order, ignoring chapter.

| First match       | Request                  | Result                                                                      | Return | Feedback |
| ----------------- | ------------------------ | --------------------------------------------------------------------------- | ------ | -------- |
| None              | Any                      | Append, even for Solved with a nonzero group                                | true   | Yes      |
| Same section      | Any group                | Keep every field, including the previous group                              | false  | No       |
| Different section | Solved and nonzero group | Delete every record in the requested group across all chapters, then append | true   | Yes      |
| Different section | Any other change         | Update only section, group, time and chapter in place                       | true   | No       |

Stamp both append and in-place updates with the current game tick and low byte of global CHAPTER, using zero if missing or NO_NEW_VARIABLES is enabled. A restored missing chapter may already have been initialized to 0xffffffff, yielding 255. New entries start with unknown09 zero. In-place changes preserve the old byte and position.

**Worked trace.** Start with unsolved pairs (text, group) = [(10,3), (20,7), (30,7)]. Adding (10, Unsolved, 7) changes nothing. Adding (10, Solved, 7) deletes 20 and 30 but retains (10,3), then appends (10,7) as Solved. Adding (10, Solved, 0) now updates the first 10 in place. Both records are solved. Deleting text 10 removes both. A new solved reference 99 in group 7 on the original list would have appended without removing either 20 or 30.

### Other entry points

- Delete by reference removes every match. Reference 0xffffffff clears the entire list. Group deletion removes every matching byte including zero when called directly.
- AddJournalEntry passes script integers 0, 1 and 2 as text, section and group. The third is a GemRB extension. The action path casts the section integer straight to the enum and never consults the handler's profile map, so a script that passes 0 writes Main even on a profile that would have mapped a reply to UserBit (GameScript/Actions.cpp:3856–3858). `SetQuestDone` — also reachable as `JournalEntryDone` — deletes by text and then re-adds the entry as `Solved` (the enum value 2) with the action's third parameter as the group. That is what guarantees the no-match branch: by the time the add runs the record it would have matched is gone, so the group delete inside `AddJournalEntry` never fires and entries of the same group survive. Three action names — `DeleteJournalEntry`, `EraseJournalEntry` and `RemoveJournalEntry` — are three rows of the one action table pointing at the single handler `GameScript::RemoveJournalEntry`, so the three are the same code path, not three implementations (`GameScript/GameScript.cpp:504,613,664,774,892,996`; handlers at `GameScript/Actions.cpp:3856–3872`). Check the profile's ACTION.IDS for availability. **Port deviation (QUESTDONE-1):** in the port `SetQuestDone` closes only an entry that the book holds, and the log does not repeat its text. Talks close everything that a quest could have told, such as Hrothgar's after the caravan, and upstream then writes unheard news into the book. `JournalEntryDone` is as upstream. The [action test](../../test/scripting/journal.actions.test.js) pins all six, including the surviving group members.
- GUI SetJournalEntry takes a number or new text. A numeric invalid reference forces deletion. Text allocates and updates a string reference first. Section −1 deletes. Otherwise **the chapter argument supplies the group byte**. The argument is an `ieDword` initialised to −1 (`plugins/GUIScript/GUIScript.cpp:5108`), so its "current chapter" sentinel is **all-ones**: both `-1` and `0xffffffff` make the binding look up CHAPTER with fallback −1 (`:5136`), and only a later `(ieByte)` narrows it (`JRN30-2`). The underlying add still stamps the chapter independently (plugins/GUIScript/GUIScript.cpp:5105–5143). With global chapter 5, a note saved while the view's chapter argument is 2 lands in the view's section with group 2 and stored chapter 5. Refreshing chapter 2 does not reveal it, because the list filters on the entry's chapter, which the add stamps from the global rather than from the argument.

### The live journal, not a captured one

Every one of these entry points must resolve `core->GetGame()->journal` **at call time**
(`Actions.cpp:3856–3872` for the six script actions, `DialogHandler.cpp:35–48` for the reply
path), because `Interface::LoadGame` replaces the engine's Game — and with it the journal —
before it swaps the new game in (`Interface.cpp:2524`). The port keeps one Game and
`Game#reset()` re-runs its constructor body, which builds a fresh `Journal`, so a journal
captured at boot is an orphan after the first load: the action or caption still succeeds, but it
writes into a book nothing exports, and the quest never appears. `ScriptRuntime#journal` and
`DialogHandler#journal` are therefore getters over the Game (`JRNL-STALE-1`, r2100, pinned by
[`r2100-journal-live.test.js`](../../../engine/test/r2100-journal-live.test.js));
a constructor-injected journal still wins for tests and hosts.

The projection's fields reach the window as **ints**: the oracle builds `{Text, GameTime,
Section, Chapter}` with `"Text", (signed) je->Text` and a `"i"` vararg for `GameTime`
(`GUIScript.cpp:5073–5075`), so an INVALID text reads −1 rather than 4294967295
(`JRNL-DICT-SIGN-1`, same round).

## Feedback and journal display

The previous chapter button checks the campaign on each press
(`bg2/GUIJRNL.py:257–267`). With the expansion map and `oldgame` zero,
Throne of Bhaal allows chapter zero (`GameCheck.py:64–65`). Other campaigns
stop at one. The port uses the engine's live GameCheck and its existing
Icewind Dale exclusion. The host leaves those checks to the engine
(JRNLTOB-1).

On append, resolve JournalChange and the optional feedback reference, defaulting to the entry text. For nonempty detail, cut at the first LF. A preceding CR survives. Use the heading color bcefbc and detail color ffd4a9 with a separating dash. Upstream puts the detail into a paragraph of its own, a column beside the heading; the port lets it use the full width (JOURNALWIDE-1). Empty detail closes the heading and adds a newline. With FT_MISC enabled, ONSCREEN_TEXT requests the heading for duration 120, otherwise display the markup. Independently play any sound on the heading via the dialogue preset and channel. The port emits separate presentation events (Game.cpp:1072–1102).

GetJournalSize and GetJournalEntry scan for exact chapter and either exact section or wildcard −1. Count only matching records toward the zero-based index. Return no entry on exhaustion. The projection exposes Text, GameTime, Section and Chapter. It omits group and unknown09 (plugins/GUIScript/GUIScript.cpp:5024–5082). BG1 and IWD request the chapter in storage order. BG2 filters by section, then stably sorts ascending by raw time or first text line. Section 0 uses the timestamp as title and offers Add. Section 4 uses a dark green title. Other quest titles use dark red. Sorting the projection leaves storage order intact.

### Deleting an entry, and the section a reopened window shows

The journal's delete-confirmation is a **TODO upstream**: `GUIJRNL.py:128–131` calls
`SetJournalEntry(Text, -1, Chapter, 25301)` inside a commented-out block, so pressing Delete in
GemRB deletes nothing. The port's script really deletes every record carrying that strref, which no
player sees today because the port's own wiring passes `entry = null`; the divergence is open as
`LANEA-F2` for the owner to settle (keep the working delete as a marked deviation, or match the
no-op).

A reopened window shows the last section, upstream and port alike. `Section = 1` is a module global
set once at import (`bg2/GUIJRNL.py:15–16`), `UpdateLogWindow` rewrites it from the `Section`
variable on every refresh (`:180–185`), and `InitJournalWindow` writes it back before the radios
bind (`:46`). Python keeps the imported module, so the value survives the window. An earlier note
here said "constant 1 on every open"; that was wrong (`LANEA-F3`, disproven r2182).

### Date calculation

Although Game.h labels the field in seconds, Game.cpp stores the live GameTime directly. GAMImporter reads and writes this field unchanged. Only the header clock divides or multiplies by ticks per second. The BG1, IWD, IWD2 and BG2 journal scripts use the literal 4500 for an hour. `STARTTIME` and `STARTYEAR` in the formula below are not game state: `InitJournalWindow` reads them once from the `YEARS` table — the tick value pre-divided by 4500, the year taken literally (`GUIScripts/bg2/GUIJRNL.py:29–31`; the same two lines at bg1 `:25–29`, iwd `:26–30` and iwd2 `:24–28`). A missing `YEARS` is not a default: `GameData::LoadTable` returns null (`core/GameData.cpp:108–130`) and `GemRB.LoadTable` raises "Can't find resource" (`plugins/GUIScript/GUIScript.cpp:577–584`), so the window needs the table; the port substitutes zero instead, a stated deviation. PS:T is the odd script — it keeps the raw `STARTTIME` with no hour division and adds it to each entry's own GameTime (`GUIScripts/pst/GUIJRNL.py:45,349`), so this compiled date does not apply there. **The formula is Python, and Python's two division operators differ**: `hours = time // 4500` floors, while `int(hours / 24)` and `int(days / 365)` truncate toward zero, and both `%` operations are non-negative for the positive divisors here. That matters because the window receives `GameTime` as a C `int` (`GetJournalEntry` projects it with `"i"`, `plugins/GUIScript/GUIScript.cpp:5073–5075`; the port's `je.gameTime | 0`), so a save past 2³¹ ticks — 1 657 days of unpaused play at 15 ticks/s, or a hand-edited GAM — arrives **negative**, where `Math.trunc` and JS `%` print a negative hour and day (`JRN30-1`, fixed r2124). The seed is Python too: `StartTime = …GetValue ("STARTTIME", "VALUE") // 4500` (`bg2/GUIJRNL.py:30`) floors, and the BG2 port truncated it after JRN30-1 had fixed `hours` in the same file (`RV59-3`, fixed r2153). The two answers differ only for a negative `STARTTIME`, which no shipped `years.2da` holds.
**Two homes, one law**: the IWD2 script is the same formula, and its port kept the pre-fix
operators a round longer — `iwd2/GUIJRNL.js` now computes the stamp in an exported
`getGameTime` with Python's `//` and `%` and `int()`'s truncation where each is written
(`iwd2/GUIJRNL.py:27,66–71`; `IWJ36-1`, fixed r2129, pinned over `INT32_MIN`-sized ticks).

```text
hours = recordTime // 4500          # floor (Python //)
days = int(hours / 24)              # truncate toward zero
YEAR = STARTYEAR + int(days / 365)  # truncate toward zero
DAYANDMONTH = int(STARTTIME / 4500) + (days mod 365)   # mod is non-negative
HOUR = hours mod 24                                    # mod is non-negative
```

Set GAMEDAYS in BG2 and GAMEDAY in BG1, IWD and IWD2 to the elapsed days. Resolve string 15980 after setting tokens and DAYANDMONTH. The start offset is added after the modulo, with no second wrap. At tick 112500 the elapsed date is day 1, hour 1. At tick 39420000 the year advances and the day remainder returns to zero. The [year-table test](../../test/scripting/journal.year-table.test.js) reads the seed out of all four timeline scripts and pins the pre-division, while it also pins the three constants on both ends.

**Port deviation (rule 25, NOTETIME-1).** The page for a user note shows the current time.
`GUIJRNL.py:158` gives `GemRB.GetGameTime()`, which is seconds, to a function that divides ticks, so a
note written on day 12 was headed "Day 0". The port multiplies by the 15 ticks of a second first.

See GUIScripts/bg1/GUIJRNL.py:26–27,61–77, GUIScripts/iwd/GUIJRNL.py:28–29,62–76 and GUIScripts/bg2/GUIJRNL.py:30–31,97–122,194–248. The port's [BG2 view](../../../engine/src/GUIScripts/GUIJRNL.js) also moves the sort caption onto its button when the authored label overlaps the chapter. The tests cover the calendar and record APIs, without visually validating journal windows in a retail executable.

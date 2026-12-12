# Audit — the bare `:NNNN` cites (r2163, 2026-12-08)

Status: **report first, then fix** (rule 20). The instrument and the first corrected family are in
this round; the rest of the backlog is measured below and carried as a ratchet.

## Why this exists

`check-oracle-cites` resolves a cite that names its file — `Store.cpp:97`, `Interface.cpp:889–893`. A
port comment usually names the file **once** and then writes the remaining spans bare:

```js
// LoadGamePress (GUIOPT.py:454–456) — hand the next GUI script over to GUILOAD;
// Interface::SetNextScript (:4238–4242) raises QF_CHANGESCRIPT and the flag pump
// loads+runs it (Interface.cpp:889–893).
```

`r2162` found nine such spans in `core/InterfaceConfig.js` pointing at the wrong lines (`:175` for the
clamp at `:179`, `41–70` for `42–73`, …) while the guard reported **no stale cites** — it never saw
them. Measured this round: **6 726 bare spans in 505 engine files**, i.e. a quarter of the citation
record that nothing was resolving.

## Method

A bare span is attributed to an oracle file named where a reader can see it: the same run of comment
lines, the file's own header (a ported module names its primary source there), or the last file named
before it. Any candidate may satisfy it — a comment listing `GUIOPT.py` and `GUIOPTControls.py` may
point into either. Then:

1. the span must fit inside one candidate (a span past EOF is always drift);
2. a single-line span must not land on a blank line in **every** candidate (it names nothing).

The first rule is arithmetic; the second is the cheap half of "does the line say what the comment
says". Neither claims the semantic match — that needs a reader, and this round's fix is a reader's
work.

## Measurement

| Stage                               | Spans | Suspects                                    |
| ----------------------------------- | ----- | ------------------------------------------- |
| run-only attribution (no header)    | 6 726 | 5419 unattributable + 50 overrun + 32 blank |
| header + run + carry-over (shipped) | 6 726 | **144** (23 overrun, 121 blank)             |
| after the iwd2/Abilities.js fix     | 6 726 | **136** (23 overrun, 113 blank)             |
| after the iwd2/Enemy.js fix         | 6 726 | **126** (23 overrun, 103 blank)             |
| after the SDLAudio plugin fix       | 6 726 | **112** (23 overrun, 89 blank)              |
| after the MVE player fix            | 6 726 | **103** (23 overrun, 80 blank)              |
| after the audio core fix            | 6 723 | **89** (20 overrun, 69 blank)               |
| after the core modules fix          | 6 723 | **76** (19 overrun, 57 blank)               |
| after the Actor.js fix + parser fix | 6 716 | **68** (20 overrun, 48 blank)               |
| after boot.js names its sources     | 6 699 | **52** (8 overrun, 44 blank)                |
| after the iwd2 spell pages          | 6 699 | **44** (8 overrun, 36 blank)                |
| after the pst GUI pages             | 6 705 | **39** (7 overrun, 32 blank)                |
| after the iwd2 chargen pages        | 6 707 | **34** (5 overrun, 29 blank)                |
| after the CharGen9 page             | 6 707 | **33** (5 overrun, 28 blank)                |
| after the CharOverview page         | 6 707 | **32** (5 overrun, 27 blank)                |

## The first family: `GUIScripts/iwd2/Abilities.js` (76 spans)

Every cite in the file was re-read against `_blobs_/gemrb-master/gemrb/GUIScripts/iwd2/Abilities.py`
(250 lines) and corrected. The drift is the signature of a remembered snapshot, and it is worth
recording because it shows why "it resolves" is not "it is right":

| Port region                                | Cited                                                                                           | True                            | Shift             |
| ------------------------------------------ | ----------------------------------------------------------------------------------------------- | ------------------------------- | ----------------- |
| `calcLimits` first block (`:32`…`:71–72`)  | 32…72                                                                                           | 28…69                           | **+4**            |
| `rollPress` body (`:76`…`:94`)             | 76…94                                                                                           | 74…91                           | **+2…+3**         |
| `openAbilitiesWindow` body (`:102`…`:163`) | 102…163                                                                                         | 102…159                         | 0, then **−1…−4** |
| `rightPress` body (`:153`…`:184`)          | 153…184                                                                                         | 166…184                         | **−13**, then 0   |
| `leftPress` body (`:200`…`:222`)           | 200…222                                                                                         | 201…224                         | **+1**            |
| function headers                           | `OnLoad (95–96)`, `RightPress (149–189)`, `JustPress (187–194)`, `OpenAbilitiesWindow (98–145)` | 94–95, 162–187, 189–195, 97–160 | up to −14         |

A single uniform offset would have been found by an arithmetic guess; this one drifts in both
directions inside one file, so each span was matched to the oracle line by its **content**. The guard
now reports this file clean.

## The second family: `GUIScripts/iwd2/Enemy.js` (74 spans)

The same remembered-snapshot drift, in the other direction and with more shapes: `DisplayRaces` cited
**+2** (`GetVar("TopIndex")` at `:30` is 28), the whole of `OpenEnemyWindow` **−3** (`CharGen = chargen`
at `:58` is 55), the scrollbar block **−1…−4**, the evidence table `Enemy.py:19–26` for the globals at
`15–23`, the "nine racial-enemy slots" comment pointing at `:25–26` (the `def DisplayRaces` header)
instead of `22–23`, the "last one never generated" note at `:111` instead of `129`, and
`GenerateHateLists (125–133)`, `RacePress (135–141)`, `NextPress (150–166)` all starting one or more
lines late. One cite pointed at a **different file**: `MODAL_SHADOW_GRAY` was `(:120)` in
`GUIDefines.py`, where it is at `218` — a span the guard cannot judge (line 120 is not blank) and
only a reader caught. Both files now report clean.

## The third family: `plugins/SDLAudio/SDLAudio.js` (87 spans)

Not a remembered-snapshot drift but a **one-line offset that switches direction at the class
boundary**. Everything in `SDLSoundSourceHandle::Enqueue` and `Feed` cited one line **early** (the
`Mix_VolumeChunk` call at `:107` was `:106`, `ChannelManager::Request` at `:114` was `:113`,
`SDL_ConvertAudio` at `:238` was `:239`…), while the `SDLAudioBackend` block cited one line **late**
(`audioRate` at `:326` was `:328`, `Housekeeping` at `:348` was `:350`, `Mix_QuickLoad_RAW` at `:395`
was `:396`). The class layout spans in the `.h` were shifted too — `SDLSoundBufferHandle` is
`SDLAudio.h:19–33` (cited `17–31`), `SDLSoundStreamSourceHandle` `71–92` (cited `72–94`),
`MixCallbackState` `94–101` (cited `96–104`), `SDLAudioBackend` `103–129` (cited `106–131`) — and
`SDLAudio.cpp:316–429` was cited `318–434`. Two doc comments inherited the same drift: the header
note "waits in `SDL_Delay(5)` for ring space (`:242–252`)" and the `resumeBlocked` note "(the loop
condition fails `:250`)" now say `246–248` and `249`.

Every span was re-read in `SDLAudio.cpp` (437 lines) and `SDLAudio.h` (132 lines); the file reports
clean and `check-oracle-cites` still resolves its nine named spans.

## The fourth family: `plugins/MVEPlayer/MVEPlayer.js` (32 spans)

The movie plugin's drift is not uniform either, but its largest piece is a block shift: the
`InitializeVideo` parser cited **+4** (`movieFormat` at `:158` was `:154`, `backBufSize` at `:163` was
`:159`, `max_block_offset` at `:174` was `:171`), `ProcessChunk` cited **−2** (`ProcessSegment` at
`:226` was `:228`, `return lastResult` at `:234` was `:236`), and the palette/video-mode functions were
cited against numbers that belong to another function entirely — `UpdateVideoMode`'s `readExact(6)`
was `:322–325` for `298–301`, `UpdatePalette`'s header span `333–344` for `309–344`, and its per-field
colour shifts `:359`–`:362` for `335–338`. Every span was re-read in `MVEPlayer.cpp` (448 lines), and
the member-init block at the top of the port was confirmed correct against `MVEPlayer.h:30–44` (it
cites the header, not the constructor — the one place where the guard's attribution could have
misled a reader).

## The fifth family: the audio core (82 spans over four files)

`core/Audio/AudioBackend.js` (39), `core/Audio/Ambient.js` (29), `core/Audio/PlaybackConfig.js` (11)
and `core/Audio/SpatialMonitor.js` (3). Two shapes:

- **Backend**: one line late per class — `STREAM_QUEUE_MIN_SIZE` is `AudioBackend.h:17` (cited `15`),
  `AudioBufferFormat` `19–33` (cited `17–31`), `SoundSourceHandle` `42–59` (cited `40–57`), and every
  abstract member one line off, because the port had counted from `class` where the oracle counts from
  `class … public:`. `SoundStreamSourceHandle` and `AudioBackend` were shifted by two and the last
  three getters by one, so no single offset fits.
- **Ambient**: a _structural_ error rather than drift — the class and its field block sit at
  `Ambient.h:23–60` with `name` at `49`, while the port cited `20–57` and `:43`; the flag macros are
  `16–21` (cited `13–17`). Getters were off by four. `GetTotalGain`/`GetTotalInterval`/
  `GetTotalPitch` — which cite `Ambient.cpp` — were already correct, so the file mixed right and wrong
  halves.
- `PlaybackConfig.h`'s `AudioPlaybackConfig` starts at `30` (cited `29`) and `AudioPoint` at `16–28`
  (cited `19–27`), and `SpatialMonitor.js`'s three call-site spans were **correct but anonymous**:
  `Map.cpp:3080`, `Map.cpp:3113`, `GUI/GameControl.cpp:1791` were written as bare `(:3080)` etc., so
  nothing could resolve them. They now name their files (which is why the span total fell to 6 723).

## The sixth family: three core modules (24 spans)

`core/Interface.js` (13), `core/BucketPriorityQueue.js` (11) and `GUIScripts/pst/GUIJRNL.js` (15 —
the last being the three the guard flagged plus the twelve around them that the re-read corrected).

- **`Interface.cpp`'s `Main` loop** was cited one line early throughout: `time = GetMilliseconds()` is
  `:1053` (cited `1052`), `oneTick` `:1055`, `GameLoop()` `:1058`, `GlobalColorCycle.AdvanceTime`
  `:1061`, `lastGameUpdate = time` `:1062`; the `InitAudio` spatial-monitor store was `:1146` for
  `1149`, the resource-data log `:1126` for `1129`, and `worldmap = std::move(new_worldmap)` was cited
  as `:2650` when it is `:2648`. Every one of those is a **behavioural** comment — the tick gate's own
  arithmetic — so a reader checking the "sample order" argument was reading the wrong lines.
- **`BucketPriorityQueue.h`** had its field block cited six lines early (`bucketHead` `:303` for `301`,
  `occupancy` `:310` for `309`, the chunk vectors `:286`/`:287`/`:291`/`:292` for `290`/`291`/`293`/
  `294`, `dirtyLo` `:307` for `305`, `minBucket` `:312` for `311`) and its `Clear()` body cited four
  lines early.
- **`pst/GUIJRNL.py`** was mostly right on the quest page but drifted on the beast page: `desc0`
  `:284` for `268`, `imageKnown` `:286` for `271`, the whole `PopulateBeastsList` block `:302`–`:309`
  for `288`–`294`, `beasts[0].length = 0` `:314–315` for `297–298`, and the journal day count
  `:359–365` for `349–351`.

## The seventh round: `Scriptable/Actor.js`, and a defect in this gate (r2169)

Re-reading `core/Scriptable/Actor.js` produced only two real findings — the `hitby` trigger is
`Actor.cpp:4501` (cited `4502`) and `InternalFlags |= IF_ACTIVE` is `:4539` (cited `4538`) — and four
**false suspects that were the gate's own fault**:

1. **A four-digit cap.** `BARE` matched `\d{1,4}`, so `(:11494–11497)` was read as `:1149` and then
   followed by a stray `4`. Two Actor row appeared as "blank `:1149`" because of it, and — worse — any
   cite into a file longer than 9 999 lines (`Actor.cpp` is 11 904, `Map.cpp` 3 517,
   `Interface.cpp` 4 292) would have been **truncated** rather than checked: a span `:11494` was
   silently verified against line 1149.
2. **A format spec read as a cite.** `fmt::format("0x{:4X}", …)` contains `:4X`, which matched as
   `:4`. Comments that quote a printf/fmt string were being scored as cites into line 4 of whatever
   file the module named — the "blank `:4`" rows.

Both are fixed in the parser (`\d{1,5}` plus a `(?![A-Za-z0-9])` boundary) and pinned by two new
tests: a five-digit span must be read whole, and `"0x{:4X}"` / `"{:04d}"` must match nothing. The span
total moves with it (6 723 → 6 716) because seven "cites" never were.

## The eighth round: `boot.js` names its sources (17 spans)

`boot.js` was reported as "attribution noise" in earlier rounds, and that was half true — but the
fix is the same one the code needed anyway: **a bare span whose file is never named cannot be checked
by anyone**. All seventeen now name their oracle file, and resolving them found seven wrong ones:

| Port claim                           | Was          | Is                                                   |
| ------------------------------------ | ------------ | ---------------------------------------------------- |
| `LoadEncoding`'s EE branch           | `:1608–1612` | `Interface.cpp:1609–1613`                            |
| `GetDictionary`                      | `:2012–2015` | `Interface.cpp:2010–2013`                            |
| `GetAudioDrv`                        | `:1316–1319` | `Interface.cpp:1319–1322`                            |
| `GetResRefFrom2DA`                   | `:2628`      | `Interface.cpp:4108`                                 |
| `GetAudioPlayback().Play`            | `:498`       | `Interface.cpp:1329` (preset `AudioSettings.cpp:87`) |
| `GameGetFirstSelectedPC`             | `:5603–5613` | `GUIScript.cpp:5940`                                 |
| "entries the host set keep priority" | `:2338`      | `Interface.cpp:2341–2345`                            |

Two were not oracle cites at all but **port-self references** (`Actor.js:11309`, `Interface.js:4403`),
which is why the guard could not resolve them: a bare `:NNNN` in a comment may point at the port
itself. The two `:1052` tick-sample notes were the same one-line-early error r2168 fixed in
`Interface.js`, and are now `Interface.cpp:1053`; `Interface.cpp:1060` → `:1062` beside them.
`TooltipFontResRef` is declared in `Interface.h:317` and assigned in `Interface.cpp:1519`, which the
single `(Interface.h:317, :1519)` had conflated.

## The ninth round: the iwd2 spell pages (eight flagged, twenty corrected)

`iwd2/Spells.js` (13), `iwd2/GUISPL.js` (3) and `iwd2/Feats.js` (2). The pattern is the one that
keeps appearing in this family: the **head of each function is right and the tail has slid**.

- `Spells.py`'s `SetupSpellsWindow` matches line for line down to `:34`, then drifts by two: the
  domain `RemoveKnownSpells` is `:50` (cited `48`), `LearnAnySpells` `:51`, `BOOKTYPE` `:54`,
  `SetNextScript("CharGen7")` `:58` (cited `61`), the level-up hand-off `:59–61` (cited `63`) and the
  `GetPlayerStat` level read `:68` (cited `70`) — the port's numbers came from a revision where the
  priest-spell comment block was shorter.
- `GUISPL.py`: `SetState(DISABLED)` is `:119` (cited `121`), `GetView("WIN_SPL")` `:302` (cited `303`)
  and the Cancel button's `13727` `:341` (cited `338`).
- `Feats.py`: the `CheckFeatCondition` return is `:75` (cited `76`) and the plus-button's
  `SetActionInterval` `:297` (cited `298`).

## The tenth round: the pst GUI pages (three files, one of them rebuilt whole)

`pst/Maze.js` (161 spans), `pst/NewLife.js` (header only) and `pst/FloatMenuWindow.js` (two). `Maze.js`
turned out to be the sweep's worst file so far, and the reason is instructive: **every** span in it was
off, by one to three lines, and the offset changed inside single functions, so no arithmetic could fix
it and only the oracle could:

- the globals block was cited `12–30` for `13–27`; `Possible`'s `pos = …` is `:32` (cited `33`),
  `GetPossible`'s two neighbour calls `:44`/`:48` (cited `46`/`51`), `LoadMazeFrom2da` starts at `63`
  (cited `64`) and its tail is off by three (`MH_TRAPCOUNT` `:96` for `99`, `MH_INITED` `:98` for
  `101`), `AddRoom` is `101–107` (cited `103–109`), `MainRoomFits` `109–127` (cited `111–125`) with its
  three comparisons at `113`/`116`/`120`, `PrintMaze` `132–181` (cited `133–173`), and `CreateMaze` —
  `187–301` (cited `187–295`) — drifts by two from the difficulty table (`dims = 4` `:202` for `200`)
  and by three by the end (`MH_INITED` `:300` for `299`). `FormatAreaName` is `303–306`,
  `CustomizeMaze` `308–436`, `CustomizeArea` `438–442`.
- `pst/NewLife.js` is the opposite case: its **body** is right and only the header had gone stale —
  `:354–412` ran past a 380-line file (the point spending is `345–376`, the STR ladder `248–295`), the
  Accept span stopped at `215` and so excluded `FillPlayerInfo`/`EnterGame` (`:221`), and the
  `str.format` note pointed at `353`/`369` (a comparison and a blank line) instead of the six
  description formats at `294`, `300`, `306`, `314`, `322`, `328`.
- `pst/FloatMenuWindow.js` cited its control-id block as `16–21`, which is the **import list**; the ids
  are `28–41`. `RefreshSpellList`'s innate branch is `:316` (cited `314`). The rest of its 40 spans —
  including the whole `OpenFloatMenuWindow` block — matched the oracle line for line, which is how a
  two-row file can hide for eight rounds.

## The eleventh round: five iwd2 character-generation pages

`iwd2/CharGen3.js`, `CharGen5.js`, `CharGen7.js`, `Name.js` and `SPPartyFormation.js`. Two are three-line
files whose whole content is a pointer to another page, and both pointers were **bare spans** that the
guard attributed to the tiny file itself (`CharGen5.py` has 11 lines, so `:183` was an overrun, and the
reader was being sent to a blank line in the wrong file): they now name `CharGen9.py:181` and
`CharGen9.py:197`.

- `CharGen3.py` is 18 lines and the port cited `9–19`, with every body cite one line late
  (`GetVar("Slot")` `:11` for `10`, `BaseRace` `:12` for `16`, `race & 255` `:16` for `20`,
  `UpdateOverview(3)` `:17` for `21`) — the function had been given a phantom first line.
- `Name.py`'s OnLoad is `13–36`; the port's numbers match from `:16` and then fall one behind from
  `MakeEscape` on (`:20` for `19`), so the whole control wiring block was off by one — Done's
  `SetState(DISABLED)` is `:25` (cited `24`), `EditChange()` `:29` (cited `28`), `OnPress(NextPress)`
  `:31` (cited `30`), `NameField.Focus()` `:35` (cited `34`).
- `SPPartyFormation.py`: the formation window is `:17` (cited `18` — the `ExitButton` line), the three
  roaming constants were cited as `:37,41` and `:20,26,30,35` for the real `:35, :38, :53` and
  `:18, :23, :28`, the SaveDir line is `:125` (cited `:62`, which is the `if Portraits == 0:` test) and
  the `Slot` association is `:51` (cited `:68`, the `ShowModal` line).

## The twelfth round: `iwd2/CharGen9.js`, the one-row file that was wrong throughout

One suspect, 89 spans, and a drift that grew from one line to five and back: the globals block was
cited `15–19` for `16–20`, `OnLoad` `21–28` for `22–27`, `SetRaceAbilities` `30–42` for `29–43`,
`RevertPress` `66–76` for `66–75`, `BioCancelPress` `78–82` for `77–81`, `BioDonePress` `84–88` for
`83–87`, `SaveBio` `124–131` for `122–130` — and inside `BioPress` every control block was three early
(revert `:97–99` for `94–96`, clear `:101–103` for `98–100`, done `:105–107` for `102–104`, cancel
`:109–111` for `106–108`, `DeleteControl` `:113` for `110`, the edit control `:115` for `112`,
`ShowModal` `:121` for `118`). `NextPress`'s starting-gold block was **five** early (`dice` `:190` for
`185`, `size` `:191` for `186`, …, `Roll` `:200` for `195`) with the reputation block three early
(`:181–184` for `180–182`) and the tail two early again. 65 spans corrected; the file now resolves
completely.

## The thirteenth round: `iwd2/CharOverview.js`, the shared frame behind every chargen page

One suspect (a blank landing at `:134`), 41 spans corrected. This is the module every other chargen
page calls, so its drift was inherited by all of them — the description half of `UpdateOverview` ran
one line early throughout (`TextAreaControl.Clear()` `:133` for `134`, `GetToken('CHARNAME')` `:137` for
`138`, `SetText(1047)` `:139` for `140`, the sex strref `:145–146` for `146–147`, `GetRaceRowName`
`:148` for `149`), the class block three early (`:161–165` for `166–169`), the ability block three
early (`:174–182` for `177–186`) and the skills/feats block three early at both ends (`:185–248` for
`188–252`). The globals block was cited `18–28`, which starts in the **import list** (`CharOverview.py`
imports at 14–20); the state is `22–28`, and the three field comments at the file's tail (`:18`, `:19`,
`:20`) were pointing at `import IDLUCommon`, the `GUIDefines` import and `from ie_stats` while
describing the frame window, the text pane and the persistent-button table — the same
resolves-but-wrong face of the guard's blind spot as `FloatMenuWindow`'s control ids. The tail drifted
the other way: `StartOver`'s buttons are two late (`:280–282` for `278–280`, `:284–286` for `282–284`,
the text area `:288–289` for `286–287`), `CancelPress`'s `CreatePlayer` is `:265` (cited `266`) and
`import CharGen9` is `:258` (cited `259`).

## The backlog (32 suspects, 22 files)

`boot.js` (15), `core/Interface.js` (7), `core/Audio/AudioBackend.js` (7),
`core/Scriptable/Actor.js` (6), `core/GUI/GameControl.js` (3), `core/BucketPriorityQueue.js` (3),
then 41 files with one or two each. `scripts/check-bare-cites.mjs` prints every row; the next round should
fix one family and lower `CEILING` by that count.

Two samples read while designing the guard agree with the iwd2 family: `iwd2/Enemy.js` cites
`Enemy.py` lines that are blank in the oracle (the same remembered-snapshot shape), while `boot.js`'s
rows are **attribution noise** — its bare spans belong to `Interface.cpp`, which the module header
does not name — so the guard's `blank`/`overrun` rows are suspects to re-read, not verdicts.

## The instrument

`scripts/check-bare-cites.mjs` (in `npm run check`, alias `check:bare`) is a **ratchet**:

- `--check` fails when the suspect count rises above `CEILING` (32) — a new drifted cite cannot land
  quietly;
- it fails when the scan finds fewer than `FLOOR` (6 000) spans — a broken scanner must not look
  clean;
- it skips with a logged line when the oracle checkout is absent (rule 2: the sources are local-only).

Mutation-checked by appending `// mutation Store.cpp — a cite past EOF (:99999)` to
`core/BucketPriorityQueue.js`: 137 suspects, exit 1, naming the file; restored, exit 0.

`scripts/check-bare-cites.test.js` pins ten cases against throwaway oracles: a resolving span, an
overrun, a blank landing, a range judged by its end, header attribution, the same-run candidate set,
a span with no named file left alone, a `//` inside a string not invented as a comment, the mention
vs bare-cite regex shapes, and the ratchet constants.

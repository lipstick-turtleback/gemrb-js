# Round 11 audit — journal, quests and dialog state (2026-12-16, r2100)

Read-only sweep against the oracle (`_refs_/gemrb-master/gemrb`, GemRB master — behavior wins,
rule 11). Probe scripts, dumps and the pre-fix report stay in
`grb-tmp/round11/journal-dialog-state/` (rule 16); this page keeps the findings and the counts.

## 0. Scope and method

In scope: `Game::AddJournalEntry` / `DeleteJournalEntry` / `DeleteJournalGroup` /
`GetJournalCount` / `GetJournalEntry` / the journal string pool and chapter stamping
(`Game.cpp:1009–1127`), the six BCS journal actions (`GameScript/Actions.cpp:3853–3869`), the
`DialogHandler` reply path and its section map (`DialogHandler.cpp:27–48,262`), the
`GemRB.GetJournalEntry` / `GemRB.SetJournalEntry` / `GemRB.GetJournalSize` bindings
(`GUIScript.cpp:5006–5125`), the GAM journal section and its serializer
(`GAMImporter.cpp:553–565,679–693`), and the journal window's rendering path
(`GUIScripts/GUIJRNL.py`).

Method: each oracle body read with its callers, the ported mirror read line by line, then probes
that drive the port's real objects (a real `Game`, a real `Journal`, the real bindings and the real
serializer) with expected values transcribed from the C++ text. Seven probes, 59 transcribed-value
checks, plus the spec suites for the journal and the dialog window.

## 1. Findings

| id               | pri    | port location                                                                | oracle cite                                                              | finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | state                                                                                                  |
| ---------------- | ------ | ---------------------------------------------------------------------------- | ------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| **JRNL-STALE-1** | **P1** | `core/GameScript/GameScript.js` (runtime's journal), `core/DialogHandler.js` | `Actions.cpp:3853–3869`, `DialogHandler.cpp:35–48`, `Interface.cpp:2519` | The journal a player earns was not the journal the engine kept. `Game#reset()` — run by `boot.resetForLoad()` on every campaign start and every save load — builds a **new** `Journal`, while the script runtime captured the old one at boot and the dialog handler inherited it. After any load, every `AddJournalEntry` / `JournalEntryDone` / `SetQuestDone` and every DLG reply carrying bit `0x10` wrote into an orphaned array: on the installed BG2:EE, `SetQuestDone(4242,0,3)` left `game.journal` at 0 entries while the orphan gained 1, and the exported GAM carried 0 records (oracle: 1/1/1). Only typed notes survived, because that path re-reads the Game. | **fixed r2100** (pinned by `r2100-journal-live.test.js`: 3 of 4 cases fail against captured semantics) |
| JRNL-DICT-SIGN-1 | P4     | `plugins/GUIScript/GUIScript.js` `getJournalEntry`                           | `GUIScript.cpp:5055–5057`                                                | The projection handed the window the raw `ieDword` for `Text` and `GameTime`; the oracle casts `(signed) je->Text` and passes `GameTime` through an `"i"` vararg slot, i.e. both are ints. A stored `{0xffffffff, 0xabcdef01}` read `4294967295 / 2882400001` instead of `-1 / -1412567295`. No shipped caller observes it (the text is resolved through the TLK).                                                                                                                                                                                                                                                                                                           | **fixed r2100** (pinned by `r2100-journal-entry-sign` case in `r2100-journal-text-sign.test.js`)       |
| JRNL-SORTCAP-1   | P4     | `GUIScripts/GUIJRNL.js`                                                      | `GUIJRNL.py:206–211`                                                     | The port hides control `0x1000000a` when it shares a rect with control 5, and on the shipped `GUIJRNL.CHU` both sit at `{321,95}`, so the sort caption never draws where upstream overprints it. Test-pinned (`apps/game/hud-entergame.test.js`), but it had no decision record.                                                                                                                                                                                                                                                                                                                                                                                             | open (deviation, now recorded in `decisions.md`)                                                       |

## 2. Clean, with counts

| area                                                                                                                                                                                                                                                                  | checks       | mismatches |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------ | ---------- |
| Journal mutation core: append stamping, same-section refusal, in-place move, `(Solved && group)` delete-then-append, no-match branch, group 0, missing / `0xffffffff` / `NO_NEW_VARIABLES` chapter, delete-all, first match, bounds, `0xffffffff` equality            | 27           | 0          |
| GUIScript bindings + GAM round trip: chapter-as-group quirk, three delete paths, three entries over two chapters in file order, duplicate references, the raw 12-byte record, GLOBAL variable round trip, `CreateIfNew("CHAPTER",-1)` → 255, reset+reload idempotence | 32           | 0          |
| String pool on BG2:EE: `450000/450001/450002` allocations and text round trips; `HasFeedback(FT_MISC)`                                                                                                                                                                | —            | 0          |
| DLG plumbing (bits, section map, group byte, write-before-line, six action names → three handlers)                                                                                                                                                                    | line by line | 0          |
| Suites: `journal.test.js`, `gui-journal.test.js`, `dialog-handler.test.js`, `r1396-dialogchoose-logs.test.js`, the spec journal suites                                                                                                                                | 14 + 22      | 0          |

## 3. Oracle names the brief guessed wrong

`Game::SetJournalEntry` (only the `GemRB.SetJournalEntry` binding exists),
`Game::GetJournalEntry` (takes an _index_, not a text), `Game::Set/GetDialogState` (`DialogState`
is a DLG node; the GAM maps are `Game::kaputz` for HAS_KAPUTZ/PST and `Game::locals` for GLOBAL),
`Game::Get/SetQuest` (quests _are_ journal records — only `GetINIQuestsKey` and `SetQuestDone`
exist), and "the quest table in a save" (there is none).

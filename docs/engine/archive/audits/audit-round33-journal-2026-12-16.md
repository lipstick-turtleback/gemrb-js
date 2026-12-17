# Round 33 — the journal and the quest log, from script action to the printed page

**Date:** 2026-12-16 · **Lane:** read-only audit against the oracle
([`_refs_/gemrb-master/gemrb`](../../../../README.md), rule 11), real data
`_blobs_/Baldur's Gate II Enhanced Edition/`. Artefacts (probes + their `.out` files) live in
`grb-tmp/round33/journal/` (gitignored, rule 16).

Scope: every path a journal entry takes — the three `GameScript` actions, `Game::AddJournalEntry` /
`DeleteJournalEntry` and the `ieByte` chapter stamping (`Game.cpp:1009–1127`), the `GAM`/`SAV` journal
block, the `GUIScript` bindings (`GUIScript.cpp:5004–5125`), the TLK feedback line, and
`GUIJRNL.py`'s page (date tokens from `years.2da`, the two sort orders, the editor).

## Totals

**Differential: 4 967 assertion points, 4 961 matched, 6 mismatched** — the six are **two defects**
(JRN30-1 shows up once in the render probe and three times in the date probe).

| probe              | what it measures                                                                                                                                                                 | points | matched | mismatched |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -----: | ------: | ---------: |
| `probe2-mutation`  | `Journal` mutation core vs a transcription of `Game.cpp:1009–1127`: 5 chapter configs × 40 random runs × 6 operations, the doc's worked trace, a direct group delete             |  4 609 |   4 609 |          0 |
| `probe3-bindings`  | `GetJournalSize`/`GetJournalEntry`/`SetJournalEntry` vs `GUIScript.cpp:5004–5125`: 9 chapters × 10 sections × index `0…n+1`, plus the numeric-set matrix                         |    310 |     309 |          1 |
| `probe4-render`    | `updateLogWindow` vs a transcription of `GUIJRNL.py:179–251`, driven by the real TLK (including the real 15980 date format) and the real `years.2da`; 5 sections × 2 sort orders |     21 |      19 |          2 |
| `probe6-gam-bytes` | the GAM journal block: 8 hand-built 12-byte records through `parseGam`, then the writer's block/offset round trip                                                                |     11 |      11 |          0 |
| `probe7-paths`     | feedback markup on three real strings, the three actions through the real BCS queue, `SaveEntry`'s arguments                                                                     |      5 |       5 |          0 |
| `probe10-date`     | the date formula over 11 raw `GameTime` values                                                                                                                                   |     11 |       8 |          3 |

Measurement sweeps (not assertions): 103 598 TLK strings for the token bit, 96 866 untagged strings
for `[` and `%d`, 6 oracle action-table rows, 3 shipped `action.ids` rows, 4 `2DA` lookups, a 1 664-byte
real GAM header with a patched journal block.

Existing pins re-run on this tree (not taken on trust): `journal`, `gui-journal`,
`r2100-journal-live`, `r2100-journal-text-sign`, `r2110-journal-binding` → 19 tests, 18 pass, 1 skipped
(the EE-gated one), 0 fail; `gui-journal` with `GRB_TEST_EE=1` → 5 pass, 0 fail, including the real-CHU
_"BG2:EE stock GUIJRNL opens from the authored menu button"_.

## Findings

| id      | sev | port location                                                  | oracle cite                         | finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | status      |
| ------- | --- | -------------------------------------------------------------- | ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------- |
| JRN30-1 | P4  | `GUIScripts/GUIJRNL.js:86–95` (`getGameTime`)                  | `GUIScripts/bg2/GUIJRNL.py:107–116` | Python's `//` **floors** and its `%` is non-negative for a positive divisor; the port used `Math.trunc` and JS `%`. For a `GameTime` whose projection is negative (`GUIScript.cpp:5055–5057` is a signed projection) the printed date differs: `0xABCDEF01` renders `Hour -7 (-109 …)` instead of `Hour 16 (256 …)`; `0x80000000` and `0xFFFFFFFF` differ in HOUR too. Demonstrated 4× across two probes. Reachability is weak (bit 31 is 1 657 days of unpaused play at 15 ticks/s, or a hand-edited GAM), which is exactly why it went unnoticed.               | fixed r2124 |
| JRN30-2 | P4  | `plugins/GUIScript/GUIScript.js:2357–2358` (`setJournalEntry`) | `GUIScript.cpp:5090`, `:5118`       | Upstream's `chapter` is an **`ieDword` initialised to -1**, so the "use the current chapter" sentinel is all-ones and `chapter == ieDword(-1)` fires for both spellings. The port compared a JS number (`group === -1`), so `SetJournalEntry(ref, section, 0xffffffff)` stored the group as **255** (`(ieByte) 0xffffffff`) where the oracle substitutes the `CHAPTER` global. Demonstrated once in `probe3`. No shipped script passes the unsigned spelling (`GUIJRNL.py:120` passes `GetGameVar`'s chapter), so only a host or a new binding caller reaches it. | fixed r2124 |

### Disproven premises (no rows)

| premise                                                                                                                             | verdict                                                                                                                                                                                                                                                                                                                                                         | evidence                        |
| ----------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------- |
| "`AddJournalEntry`'s `journal.2da` / `textfilter` handling"                                                                         | **Does not exist.** `grep -ri "journal.2da\|textfilter"` over the whole oracle tree: 0 hits, and `journal.2da` is absent from BG2:EE (`probe9`), while `years.2da`/`strings.2da`/`gametime.2da` are present. The tables the journal really reads are `years.2da` (the date seed) and `strings.2da` (the `HCStrings` index).                                     | `probe9`, oracle greps          |
| "`GUIREC.py` also renders the journal"                                                                                              | **No.** `grep -i journal GUIREC.py` → 0 hits; `GUIJRNL.py` owns chapter paging (`:257–276`), and the port's `GUIJRNL.js:379–394` matches it; `GUIREC.py` and `GUIREC.js` have no journal code.                                                                                                                                                                  | greps                           |
| The feedback line resolves tokens more eagerly than upstream (`boot.js:5253` passes `RESOLVE_TAGS`, `Game.cpp:1070,1074` pass none) | **Inert on this install**: `ResolveTags` rewrites `<…>`, `%d` and `[…]` (`TLKImporter.cpp:288–345`); on BG2:EE every `<`-bearing string is tagged (6 698 of 6 698) and 0 of 96 866 untagged strings contain `[` or `%d`. Three real strings (one a real journal text) produce byte-identical messages.                                                          | `probe5`, `probe5b`, `probe7` A |
| The action's third parameter sets the journal **group**                                                                             | **Port is right, the parameter is dead on BG2:EE**: `action.ids` declares `173 AddJournalEntry(I:Entry*,I:Type*JourType)` and `235 SetQuestDone(I:STRREF*)`, so the parser consumes 1–2 ints and `int2Parameter` stays 0. Measured end-to-end through the real queue: `AddJournalEntry(4242,1,3)` and `SetQuestDone(4242,0,3)` leave `[4242, Solved, group 0]`. | `probe8`, `probe7` B            |
| `LANEA-F2` (upstream's delete confirmation is a TODO) / `LANEA-F3` (section 1 vs the remembered section)                            | **Both still accurate** as recorded: `GUIJRNL.py:128–131` keeps its `SetJournalEntry(Text,-1,Chapter,25301)` commented out, and the port additionally closes the editor window (`GUIJRNL.js:307`), which the row does not name; `GUIJRNL.py:46` writes `Section = 1` where the port writes the remembered section (`GUIJRNL.js:170–177`).                       | read                            |
| `JRNL-SORTCAP-1` (sort caption hidden when it shares a rect with control 5)                                                         | **Not re-measured**: a headless boot has no `WindowManager`, so `svc.loadWindow(2,"GUIJRNL")` refuses (`probe1`). The row stands; the render probe kept the two rects apart so the hide could not mask a text difference.                                                                                                                                       | `probe1`                        |

### Verified clean, measured

The record layout and the mutation table (`Game.cpp:1009–1127` — 4 609 points incl. the worked trace);
chapter stamping through `(ieByte)`; delete semantics for one entry and for the whole journal; the
action table and the three actions' argument flow; the binding contract (`GetJournalSize`,
`GetJournalEntry`'s section/group/index arms, the numeric `SetJournalEntry` matrix); the feedback markup
on real strings; `updateLogWindow`'s two sort orders, colours and section gate driven by the real TLK and
`years.2da`; the GAM block's 12-byte record and the writer's offsets. Taken on trust, not re-measured:
the DLG census table, the end-to-end dialog reply path, the PST/IWD/IWD2 journal scripts, and
`JRNL-SORTCAP-1`'s CHU geometry.

## Limits

- No real savegame carries journal entries (`BALDUR.gam`: 0 records, 0 globals), so the save-boundary
  probe appended an independently built 12-byte block to the real GAM instead.
- Nothing was rendered: no `WindowManager` headless, so the page was compared as appended markup, not
  pixels; the `AddUserEntry` modal on a real `GUIJRNL:9` is unmeasured.
- A negative `GameTime` does not occur in the shipped data, so JRN30-1's divergence is demonstrated on
  the formula rather than on a save.
- The tree moved while the lane was booting (round 33's stat-products slice landed at 13:50); no journal
  file was touched by it, and the affected probes were re-read against the settled tree.

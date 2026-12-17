# Audit: the 50 commits before round 36, 2026-12-17

The report comes first and the fixes after it (AGENTS.md rule 20).

**Scope.** `bc86e398` ("Prepare GemRB.js for a public developer preview") through `44644b8a`
("Round 35"): the 50 commits before the window that
[`audit-recent-30-commits-2026-12-17.md`](audit-recent-30-commits-2026-12-17.md) covered, on
`truthfulness-sweep`. This is the rounds r2091…r2128 era.

## Method

- `git log --format` for every commit's subject, file mix, `Totals:` line and trailers.
- I read the whole source diff end to end:
  `git diff -U2 9abcc49e~51..9abcc49e~1 -- packages apps ':!*.test.js' ':!*.test.mjs'`
  (6 741 lines).
- I checked every claim I suspected against `_refs_/gemrb-master`:
  - `GemRB_GetPlayerStat` / `GetCreatureStat` / `StatIsASkill` (`plugins/GUIScript/GUIScript.cpp:186–220,6125–6144`)
  - `GemRB_HasSpecialItem` (`:11663–11705`)
  - `CanUseActionButton` (`GUIScripts/ActionsWindow.py:1405–1432`)
  - `TryAutoIdentification` (`GUIScripts/InventoryCommon.py:594–651`)
  - `GetReputation` (`GUIScripts/GUIREC.py:659–664`)
  - the stride in `GUILOAD.py:55–56,99–100`
  - `bg2/GUIJRNL.py:30,107–116`
  - PST `fx_overlay` case 6 (`plugins/PSTOpcodes/PSTOpcodes.cpp:803`)
- I also checked the round-56 one-home claim for the portrait stride
  (`GameCheck.js` `portraitsPerRow`) against every caller.

## Commit hygiene (recorded, not rewritten)

The history is published on the branch, so I did not rewrite it:

- `7decde20` has a garbled message. The whole body is the tail of a sentence ("ICON-SCALE-1 (owner
  request).** Correct [green edges on scaled icons]").
- `7decde20` and `1a8a466d` have no `Totals:` line (rule 8).

## Verified clean (no row)

- `HasSpecialItem` (ITEM23-F2): the port's `break`/`slot` logic now matches `GUIScript.cpp:11680–11705`
  line for line, including a depleted candidate that still reaches `UseItem`.
- **PST duplication sound.** `SFXChannel.HITS` is upstream's channel (`PSTOpcodes.cpp:803`), not
  the `"magic"` the port had before.
- **`getPlayerStat` narrowing** (`> 0x80000000`) and the PST `GUIREC` `stat()` helper match
  `GUIScript.cpp:6132–6136`.
- **`GetReputation`.** The `GUIREC.js` clamp prints the clamped value, as `GUIREC.py:661–664` does.
- **GUIOPT `openHotkeyOptionsWindow`** is defined (`GUIOPT.js:758`), so the removed local alias left no
  dangling reference.
- **Store gold (STORE17-F1).** Every GUISTORE money write is now `setPartyGold` (an assignment, `>>> 0`),
  matching the `GameSetPartyGold` sites `GUISTORE.py:1084,1131,1822,1883`.
- **Dialog `None` (DLG-1).** All three `DialogChoose` writers use the shared `PY_NONE_AS_INT`.

## Findings

| Id     | Sev | Port location                                                                                                                        | Oracle                                                                                                     | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | Disposition    |
| ------ | --- | ------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------- |
| RV59-1 | P2  | `GUIScripts/ActionsWindow.js` `canUseActionButton` (IWD2 arm), taming state; `GUIScripts/InventoryCommon.js` `tryAutoIdentification` | `GUIScript.cpp:186–220,6125–6144`; `ActionsWindow.py:1408–1414,1522`; `InventoryCommon.py:604,614,630,642` | Upstream reads these stats through `GemRB.GetPlayerStat`. In a RULES_3ED game (IWD2) that answers `Actor::GetSkill` for a skill id, which adds the ability modifier and the untrained rule; `InventoryCommon.py:615` notes "already included in lore". The port read raw `pc.getStat` at seven sites. Round 34a (LC-F4, `72c12e03`) added two of them, and the identify and taming reads are older siblings. **Effect:** IWD2's Stealth/Thieving/Taming buttons and its identify checks tested the bare skill ranks, not the skill. The non-IWD2 lore read also skipped `GetPlayerStat`'s signed narrowing. | fix this round |
| RV59-2 | P5  | `GUIScripts/GUILOAD.js` `bindLoadWindow`                                                                                             | `GUILOAD.py:55–56,99–100`; `GameCheck.py:13`                                                               | Round 56 (SVLW56-2) made `GameCheck.portraitsPerRow` the one home for `min(6, MAX_PARTY_SIZE)` and migrated GUISAVE, PST and IWD2, but bg2's `GUILOAD.js` still spells it itself with `\|\| 6`, where the home uses `\|\| 0`. The two only disagree for a non-numeric or zero `MaxPartySize`, which `InterfaceConfig` clamps away (1–10). So this is two homes for one rule, not a visible defect.                                                                                                                                                                                                          | fix this round |
| RV59-3 | P5  | `GUIScripts/GUIJRNL.js` `initJournalWindow`                                                                                          | `bg2/GUIJRNL.py:30`                                                                                        | `StartTime = …GetValue("STARTTIME", "VALUE") // 4500` is Python floor division. Round 33b (JRN30-1, `812a5d98`) moved `hours` in the same file to `Math.floor` but left the seed on `Math.trunc`, and round 36 fixed exactly this line in the iwd2 copy. The two only disagree for a negative STARTTIME, and shipped `years.2da` is positive. This completes the family.                                                                                                                                                                                                                                    | fix this round |
| RV59-4 | P5  | `packages/platform-web/src/cache-filesystem.js:54,412,423`; `filesystem.js:72`                                                       | AGENTS.md rule 12                                                                                          | HOST-1 (in this window) fixed the `ImportedFilesystem` crash by defaulting `log` to a no-op, the same convention the other web adapters already use. A host that forgets to inject `log` therefore loses every adapter diagnostic silently. This is a convention question across four constructors, not a bug of one commit, so it is left open for a host-layer round.                                                                                                                                                                                                                                     | open           |

## Out of scope / carried

- The earlier review's nits (a stranded JSDoc in `GUICommon.js` and `Interface.js`, and the "6 ms" wording)
  are unchanged; see the round-58 audit.
- `AREFormat.js` hand-rolls `{ x: readWord(), y: readWord() }` for the ReadSize corners (SIGN-1…3,
  r2085). This is correct arithmetic. Rule 26's shared-reader preference postdates those commits,
  and `check:ie-numbers` holds that shape at a ratchet.

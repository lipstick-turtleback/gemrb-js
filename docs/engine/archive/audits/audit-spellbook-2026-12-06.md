# Audit — `Spellbook.cpp` (plan §4 item 1.11)

Round r1781, 2026-12-06. Oracle: `_blobs_/gemrb-master/gemrb/core/Spellbook.cpp` (1,157 LOC).
Port: `packages/engine/src/core/Spellbook.js`. Tool: `scripts/port-depth.mjs`.

## Verdict

**Item 1.11 is done — and it held one real behavioral gap.** 59 upstream functions, 0 unresolved,
**63.9 → 64.8 %** depth. 14 census flags → **4**, all artifacts (`RemoveSpell` and
`GetSpellInfoSize` are faithful compactions, three `OVERLOAD` rows are the merged overloads whose
spans are now all cited). The gap was in `RemoveSpell(int spellid, int type)` (finding **S-1**).

## §1 S-1 — `RemoveSpell(id, type)` swept memorization by id and never cleared the cache

`Spellbook.cpp:413–426` does three things per hit: erase the known spell, then
`RemoveMemorization(spellMemo, resRef)` — keyed by the **matched resref** (`:420`) — then
`ClearSpellInfo()` (`:421`). The port filtered `knownSpells` **and** `memorizedSpells` by the
parsed id and never cleared the spellinfo vector. Two consequences:

- **id collision.** `atoi(resref + 4)` maps `SPWI304` and `SPPR304` to the same 304. Upstream's
  known-spell sweep is id-keyed on purpose, but a memorized `SPPR304` on the same page was erased
  by the port's second filter even though no known `SPPR304` was removed.
- **stale `spellinfo`.** `GetSpellInfoSize`/`FindSpellInfo`/`GetSpellInfo` regenerate only when the
  vector is empty (`:1006`, `:848`), so a removal without `ClearSpellInfo()` left every later
  query answering from a vector that still counted the removed spell.

Fixed to mirror upstream: collect the id-matching known spells, then per hit erase from
`knownSpells`, call `removeMemorization(sm, ks.SpellResRef)` and `clearSpellInfo()`. The id parse
now reads `(Number.parseInt(ref.slice(4), 10) || 0)`, because C `atoi("")` is `0` for a resref
shorter than five characters.

Pins: `packages/engine/test/r1781-spellbook-remove-by-id.test.js` (3) — the resref-keyed
memorization sweep leaves a same-numbered sibling, the cache is emptied on removal, and the
short-resref `atoi` case. All three fail against the old body.

## §2 The flags, read

| row                           | span                      | up               | js       | read result                                                                                                                                                                                     |
| ----------------------------- | ------------------------- | ---------------- | -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GetTypes`                    | 303–306                   | 1/0              | 1/0      | faithful, no doc cite → added                                                                                                                                                                   |
| `IsIWDSpellBook`              | 308–311                   | 1/0              | 1/0      | faithful (`IWD2Style` latch), no doc cite → added                                                                                                                                               |
| `RemoveSpell(spellid, type)`  | 413–426                   | 11/1             | 9→12/0→3 | **S-1**, see §1                                                                                                                                                                                 |
| `GetMemorizedSpellsCount` ×3  | 563–577, 579–592, 594–617 | 11/2, 10/4, 20/6 | 21/14    | **merged overloads** — one JS body dispatches on arity; the doc now cites all three spans                                                                                                       |
| `DepleteSpell(int,page,slot)` | 907–929                   | 17/5             | 22/5     | **deferred on purpose** (r656 note, unchanged): the overload indexes `spells[page][type]`, swapped against its own bounds check, and is unused upstream. The doc now carries the span as a cite |
| `DepleteSpell(record)`        | 950–958                   | 6/1              | 22/5     | same merged body; span cited                                                                                                                                                                    |
| `ChargeSpell(record)`         | 931–936                   | 3/0              | 14/2     | merged body; span cited                                                                                                                                                                         |
| `ChargeSpell(resref,type)`    | 938–948                   | 8/1              | 14/2     | merged body; span cited                                                                                                                                                                         |
| `GetSpellInfo`                | 965–982                   | 15/3             | 11/3     | faithful; doc range started on the comment line (`964`) → corrected                                                                                                                             |
| `GetSpellInfoSize`            | 986–1003                  | 15/3             | 5/3      | faithful (equal branches; upstream declares locals); doc range started at `984` → corrected                                                                                                     |

## §3 Ledger

`depthPercent` for `core/Spellbook.cpp`: **63.9 → 64.8** (`npm run port:ledger`; the S-1 fix adds
the three branches upstream has). Rows: [`found-issues.md`](../../found-issues.md) r1781.

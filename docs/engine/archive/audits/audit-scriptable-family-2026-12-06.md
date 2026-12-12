# Audit — the small Scriptable family (plan §4 item 1.13)

Round r1783, 2026-12-06. Oracle: `_blobs_/gemrb-master/gemrb/core/Scriptable/` —
`Container.cpp` (…), `Door.cpp`, `Highlightable.cpp`, `InfoPoint.cpp`, `Movable.cpp`,
`Scriptable.cpp`. Ports: the matching `packages/engine/src/core/Scriptable/*.js`.
Tool: `scripts/port-depth.mjs`.

## Verdict

**Item 1.13 is done**, with two real (small) gaps found and one of them fully fixed, the other
recorded as an open row with the exact sites. Before → after:

| file                | rows | depth before → after | flags before → after                  |
| ------------------- | ---- | -------------------- | ------------------------------------- |
| `Container.cpp`     | 13   | 48.6 → 48.6          | 3 → 0                                 |
| `Door.cpp`          | 27   | 54.2 → 54.2          | 7 → 1 (merged-overload `OVERLOAD`)    |
| `Highlightable.cpp` | 12   | 61.3 → 61.3          | 2 → 0                                 |
| `InfoPoint.cpp`     | 12   | 51.2 → 51.2          | 6 → 2 (both faithful compactions, §2) |
| `Movable.cpp`       | 30   | 60.8 → **60.9**      | 9 → 1 (`OVERLOAD`), 1 unresolved → 0  |
| `Scriptable.cpp`    | 65   | 61.1 → **61.6**      | 8 → 1 (`OVERLOAD`)                    |

## §1 A missing engine helper — `MoveTag` (`Movable.cpp:21–24`)

Upstream's `MoveTag(who)` is the prefix every one of `Movable.cpp`'s 19 `LogDebugPathfinder` lines
carries: `[t=<game ticks>] <script name>`. The port had **neither the helper nor those traces** —
which is why the census could no longer resolve `MoveTag` to anything once its sibling-class fix
landed. Now:

- `moveTag(who)` lives in `Movable.js` with upstream's exact shape (a null `GetGame()` reads tick
  0), exported for its pin;
- the two scheduler traces it prefixes are ported as well — `Movable.cpp:342–344` ("request ID
  completed, taking calculated path from the scheduler") and `:348–350` ("vanished from the
  scheduler without a result"). The second one is not decoration: that branch is where the port
  resolves a stranded `FindPathScheduled` state, and the trace is what tells a reader it happened.

**Recorded open (MV-1):** the remaining **17** `LogDebugPathfinder` sites
(`:265`, `:301`, `:370`, `:404`, `:460`, `:466`, `:483`, `:489`, `:511`, `:609`, `:694`, `:701`,
`:796`, `:817`, `:829`, `:839`, `:952`) still need porting with their upstream format strings and
argument order. They are DEBUG-only observability, so nothing in normal play changes; the row
carries the list so the next round ports them in one pass.

## §2 A missing TRIGGERS trace — `SetLastTrigger` (`Scriptable.cpp:642–657`)

The port stored `objects.LastTrigger` and stopped there. Upstream also resolves the target
scriptable's name and emits `ScriptDebugLog(DebugMode::TRIGGERS, "Scriptable", "{}: Added
LastTrigger: {} ({}) for trigger {}", …)` before the store (`:649–655`), and it asserts the id is
below `MAX_TRIGGERS` (`:644`). Both are now in place:

- the TRIGGERS line, gated and formatted as upstream;
- the out-of-range guard logs an ERROR and refuses instead of asserting — a caller bug must not
  crash a running game (rule 12), and the doc says so.

`ScriptDebugLog` had to move: `Scriptable` cannot import `GameScript.js` (that file reaches
`Scriptable` for `IF`, and the cycle left `Selectable` uninitialized at module-eval time). The
helper now lives in `core/GameScript/ScriptDebugLog.js` as a leaf, and `GameScript.js`
re-exports it, so every existing importer is unchanged. That is the whole change: one moved
function plus a `//` note explaining why.

Pins: `r1783-movable-movetag-lasttrigger.test.js` (4) — the `[t=42] NAME` format and the null-game
zero, the saved-trigger store plus its exact TRIGGERS text, the bit gate (off then on), and the
out-of-range refusal.

## §3 The remaining flags are compactions, read

- `InfoPoint::GetCursor` (`:113–127`, 10 LOC / 3 branches → 2 / 3): the two-level ternary is
  upstream's two `if`s; branch count is identical.
- `InfoPoint::TriggerTrap` (`:130–149`, 13/4 → 5/3): upstream's `if (!Trapped) {…return true;}
else if (Highlightable::TriggerTrap(…)) return true; return false;` collapses to
  `if (this.Trapped) return super.triggerTrap(…)` + the harmless-entered push + `true`; every path
  answers what upstream answers.
- `Door::StatePolygon`, `Movable::SetOrientation`, `Scriptable::AddAction`: merged overload
  families, reported `OVERLOAD` by design.
- `Container`, `Highlightable`, `Door` (otherwise) and the rest of `Scriptable` were **cite
  hygiene**: 45 doc lines/cites added or corrected (the bare `File.cpp` mentions the census cannot
  read, plus exact spans), leaving no `UNCITED` row in the family.

## §4 Ledger

`Movable` 60.8 → 60.9 and `Scriptable` 61.1 → 61.6 (`npm run port:ledger`). The other four are
doc-only. Rows: [`found-issues.md`](../../found-issues.md) r1783.

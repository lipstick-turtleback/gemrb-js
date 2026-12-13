# Click interaction in the retired sim (to round 74)

Moved verbatim from [click interaction](../mechanics/interface/interaction.md)
on 2026-12-13 (AGENTS.md rule 25). These passages describe the retired
`@grb/sim` interaction layer (`packages/sim/src/interaction.js`) and the old
`apps/web` host: a right-click action menu with no BG2 equivalent, an
order-time range gate, demo-disc findings and the deferred-edge list of that
time. The engine ports `GameControl.cpp` itself (`core/GUI/GameControl.js`).

- `INTERACT_RANGE_PX = 48` + walk-then-act: click on an out-of-range target orders a walk with
  goal distance `INTERACT_RANGE_PX` (`Movable.walkTo(dest, goalPx)`), and the action executes
  when `destination === null` (arrival signal, `movable.js`). The range gate applies at **order
  time only**: on arrival the queued action runs unconditionally, because the nav grid parks only
  within one cell (12 px) of the requested circle and GemRB has no range gate at all
  (`GSUtils.cpp:1512–1560`) — a second strict re-check would fight the grid's quantization.
  Chosen because a walk sim on a web page wants touch-friendly, deterministic feedback.
- The right-click popup menu has no BG2 equivalent (BG2 uses cursor modes). Precedent:
  **PST's float menu** — an on-target action list. Menu content = `availableActions` (the same
  law), so the UI can never offer an action the sim would refuse.

## 5. Menu action law (`availableActions`)

Actor target: Move; Attack iff hostile (`isHostileTo`); Talk iff `isTalkable && has dialog
resref`; Steal iff NOT `allegiance > EA::EVILCUTOFF` — `Actions.cpp:4692` refuses steal only
for `> 200`, so even EA 200 enemies are stealable — otherwise the actor must pass
`FindStealableItem` (our probe: any equipped/`IE` slot item) and have `IE_PICKPOCKET` skill > 0
(CRE skill table u8 @ 0x64..0x6d, pickpocket = index 6, lockpicking = 3). Disabled entries carry
their refusal `reason` for gray-out (`IE_CURSOR_GRAY` analog).
Container target: disabled container → single disabled "Broken"; else Move, Open,
Pick lock (iff `lockDifficulty` — DC in `sltlock`, deferred), Remove traps (iff `trapped &&
!trapDetected || trapped`), Bash open. Door target: see §9 — Move, Open (never grayed),
Lock pick, Disarm, Bash open.

## 6. Findings from data (disc census, AR0602)

- **Journal**: all 23 dialog-carrying actors split 11 real DLGs / 12 literal `"None"` (quirk,
  below). The real ones — rielev, aataqah, idryad1–3, igolem1–2, iliyich, idjinni, igolfle1–2 —
  carry 313 transitions total and **13** `DLG_TR_JOURNAL`-flagged ones (Rielev ×3, dryads ×7,
  djinni ×2, golem ×1), so talking to them _can_ record entries (`chooseOption` records on
  `trans.flags & DLG_TR_JOURNAL` → `game.addJournalEntry`). The journal is empty in a fresh
  demo state because no such transition has run yet — correct behavior, not a bug.
- Some CRE dialog fields contain the literal `"None"` — a data quirk; `openDialog` then fails
  with "dialog … not found" (GemRB would hit the same missing-resource path).

## 7. Deferred edges

`TryPickLock`/`TryBashLock` d20 rolls vs `sltlock.2da` DCs, steal roll + `sltsteal.2da`, crime →
`Reputation`/guard aggro on theft/attack, attack execution (`Scriptable.processActions` stub —
APR/saving throws/moverate.2da), container item transfer window (`OpenContainer`
`GameControl.cpp:2040`), door `openText`/`unlockUI`, spellcasting-on-target cursor, party AI
follow-on-click.

From §9 Door targets, hover paragraph: Our
`hoverTarget` order: actor → **door** (hidden door → `point`, swallowing) →
container → point.

From §9 Door targets, click paragraph: In the browser, choosing **Open** from the door menu
issues this same order. The host `orderDoor` **bypasses `INTERACT_RANGE_PX`**:
the door is an engine target, ToggleDoor carries its own walk limb …

Menu (`availableActions` → `doorActions`): Move; **Open — never grayed**
(label from `describe()`: name → CRE longName → shortName → scriptName); Lock
pick iff `isLocked() && lockpicking skill > 0` (refusal reasons "it is not
locked" / "You have no lockpicking skill"); Disarm iff `trapped &&
trapDetected`; Bash open always. **Deviation:** upstream's `TryToPick` picks
exactly one of RemoveTraps/PickLock (`:1830–1836`); we show both, but since
round 74 each enabled verb queues the very opcode upstream would (Lock pick →
`picklock`, Remove traps → the real `removetraps` opcode, Actions.cpp:2439–2518
— law in [`doors.md`](../mechanics/world/doors.md) §12), so the queued-action stream matches
TryToPick's dispatch whenever the menu gate is open.

# Thieving law (lockpicking, bashing, traps, pickpocket)

**Status: dug, not yet ported.** Recorded round 31 from the oracle so the
implementation session cites this file, not C++. All cited lines are
GemRB master; BG2 branch means the `game->GetGameType()` non-IWD path.

## Lockpicking — `Container::PickLock` (`Containers/Container.cpp:133`) → `Highlightable::PickLock` (`Highlightables/Highlightable.cpp:171`)

- `difficulty == 100` → object is unpickable, instant fail.
- BG2: `stat = actor.GetStat(IE_LOCKPICKING)` (already ×10-scaled by CRE
  load; skills are u8 ×10 — see cre-format spec).
- Fail iff `stat < difficulty`: `LockpickFailed` sound, fire
  `TRIGGER_PICK_LOCKFAILED`, display `DS_PICKFAIL`.
- Success: `LockpickDone` sound, `DS_PICKLOCK`, fire
  `TRIGGER_UNLOCKED`, `ImmediateEvent()`, XP `SX_PICKLOCK` via
  `ShareXP(SX_DIVIDE)`.

## Bashing — `Container::BashLock` (`Container.cpp:140`)

- `bonus = GetStrengthBonus(2, IE_STR, IE_STREXTRA)`
  (`Interface.cpp:3955–3970`): `strmod[clamp(str)][col]` +
  (`str == 18 && !EE3E ? strmodex[clamp(strExtend)][col] : 0`).
  Column 2 = "bend bars/lift gates" (≈ +20 at STR 18/00, per
  `docs/refs/iesdp` `files/2da/2da_tob/strmod.txt`).
- `roll = actor.LuckyRoll(1, 10, bonus, 0)`; fail iff
  `roll < lockDifficulty || lockDifficulty == 100` → `ContBashFail` sound.
- Success: fire `TRIGGER_UNLOCKED`, `ImmediateEvent()`,
  `ResetTargetMode()`, `ContBashDone` sound.

## Trap detection — `Highlightable::DetectTrap` (`Highlightable.cpp:~200`)

- Bail unless `CanDetectTrap() && !TrapDetected && Scripts[0]` exists.
- `skill = GetStat(IE_TRAPS)`; `skill >= 100 && skill != 256 → 100`
  (256 = no-skill sentinel). `TrapDetectionDiff == 100` → undetectable.
- BG2 check: `check = skill/2 + Roll(1, skill/2, 0)`; success iff
  `check > TrapDetectionDiff` → `SetTrapDetected(1)`, fire
  `TRIGGER_TRAP_DETECTED`.

## Disarming — `Highlightable::RemoveTrap` (`Highlightable.cpp:270–317`)

- Bail unless `Trapped && TrapDetected`.
- `skill = GetStat(IE_TRAPS)`; BG2: `roll = Roll(1, skill/2, 0)`;
  `skill /= 2`; success iff `skill + roll > TrapRemovalDiff`.
- Success: fire `TRIGGER_TRAP_DISARMED`, `Trapped = 0`, `DisarmDone`
  sound, XP `SX_DISARM`, `DS_DISARMED`.
- **Fail: fire `TRIGGER_TRAP_DISARMFAILED` and `TriggerTrap(skill, actorID)`
  — disarming a trap you failed springs it on you.**
- `ImmediateEvent()` either way.

## Pickpocket — `Actions.cpp:4648–4790`

- Refuse if target is not an actor, or own `EA > 200` (`PickpocketEvil`);
  `EVILCUTOFF` guard mirrored in `interaction.js`.
- BG2 skill: `skill = own.GetStat(IE_PICKPOCKET)`,
  `tgt = victim.GetStat(IE_PICKPOCKET)`; if `tgt != 255`
  `skill = skill - tgt + LuckyRoll(1, 100, 0)`, else `skill = 0`.
- Fail iff `skill < checkDC` — DC defaults 50, per-slot from
  `sltsteal.2da` (`[slotRow][0]`; IESDP mirror at
  `docs/refs/iesdp/files/2da/2da_tob/sltsteal.txt`).
  Fail → `PickpocketFail` sound, `TRIGGER_PICKPOCKETFAILED`, DS.
- Success: steal the chosen item; gold path: `money = Random % gold + 1`
  (0 → `PickpocketNone`). XP `SX_PICKPOCKET`.
- Item choice: slot from `(RandomNumValue & 3)`; if unset or `gold <= 0`,
  `FindStealableItem()`.

## Cross-cutting

- `Actor::LuckyRoll` (`Actor.cpp:10866+`): plain roll unless the actor has
  `IE_LUCK`; BG2 demo actors mostly have none.
- CRE skill bytes: u8 ×10 at `0x64..0x6d` — `[3]` lockpicking, `[4]` traps?,
  `[6]` pickpocket (confirm offsets against `cre-format.md` when coding).
- Open tails to read during implementation: rest of `DetectTrap` (`> :235`),
  `RemoveTraps` action (`Actions.cpp:2439–2515`), `strmodex.txt`,
  IESDP `appendices/steal_pockets.txt`.

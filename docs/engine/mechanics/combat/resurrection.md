# Resurrection — Cure:Death (op 32) / Raise Dead

[Executable tests](../../../tests/combat/resurrection.test.js) · [Shipped BG2:EE effect table](../../../tests/combat/resurrection.bg2ee.test.js) · [Level drain and the raise](../../../tests/combat/resurrection.drain.test.js)

Oracle: `plugins/FXOpcodes/FXOpcodes.cpp` (`fx_cure_dead_state`, `Resurrect` helper),
`core/Scriptable/Actor.cpp` (`Actor::Resurrect`). Engine: `fxCureDead` and `Actor.resurrect` (see Port below), pinned in `fxopcodes.test.js`. The first port (round 254) lived in the retired sim.

## Opcode

**Cure:Death = 0x20 = 32** (`fx_cure_dead_state`, FXOpcodes.cpp:2128,
EFFECT_TAMING). The gap-review's earlier "57/58 raise dead" numbers were wrong
(0x39 = Alignment:Change, 0x3a = DispelEffects). Handler:

```
if STATE_GET(STATE_DEAD):
    Resurrect(Owner, target, fx, fx->Pos)   # :2133
return FX_NOT_APPLIED                        # :2135 (instant, does not stick)
```

"True seeing" has **no separate opcode** — it is a spell bundling op 193
see-invisible, and that opcode's whole body is `STAT_SET(IE_SEEINVISIBLE,
fx->Parameter2)` returning `FX_APPLIED` (`FXOpcodes.cpp:5717–5722`, registered as
`InvisibleDetection` at `:571`; ported as `fxSeeInvisible`, `handlers.js:3342–3345`,
registered `:6199`). It grants a _checking_ bonus only: `IsInvisibleTo` asks the
checker for `IE_SEEINVISIBLE` (`Actor.cpp:11503`, port `Actor.js:8171`), never for
`IE_DETECTILLUSIONS` — which occurs exactly once in `Actor.cpp`, the skill-column
refresh at `:3139` (port `Actor.js:9350`). The stat's only behavioural reader is the
`FindTraps` illusion sweep: `diSkill = target->GetStat(IE_DETECTILLUSIONS)`
(`FXOpcodes.cpp:4857–4858`, only under `Parameter2 == 1` and without
`GFFlags::RULES_3ED`) feeds the neighbour loop where
`diSkill < neighbour->LuckyRoll(1,100,0,LR_NEGATIVE)` skips the target and otherwise
`CureInvisibility()` plus `RemoveLevelEffects(level, RL_MATCHSCHOOL, 5, …)` strip
every illusion school-5 effect (`:4890–4912`; port `fxFindTraps`,
`handlers.js:5163–5234`, `diSkill` at `:5112`, the test at `:5159`). Op 150
`FindTraps` with Parameter2 = 1 is therefore the "see through illusions" mechanic,
and the see-invisible limb is pinned by the chapter test above.

## Actor::Resurrect — `Actor.cpp:5455–5508`

```
if not Modified[IE_STATE_ID] & STATE_DEAD: return   # :5457
InternalFlags &= IF_FROMGAME; |= IF_ACTIVE | IF_VISIBLE
SetBaseBit(IE_STATE_ID, STATE_DEAD, false)   # :5462
BaseStats[IE_GENERAL] = GEN_HUMANOID
SetBase(IE_STATE_ID, 0); SetBase(IE_AVATARREMOVAL, 0); deadArea.Reset()
if destPoint non-zero: SetPosition(destPoint, true)  # :5467–5468
if ShouldModifyMorale: SetBase(IE_MORALE, 10)        # :5470
SetBase(IE_HITPOINTS, 1)                     # :5473
Stop(); SetStance(IE_ANI_EMERGE)
# death variable afterwards: with HAS_KAPUTZ **and** APP_DEATHVAR decrement "{}_DEAD" (:5479-5493);
# with HAS_KAPUTZ clear, zero the local (:5494-5503) - that arm ignores APP_DEATHVAR
```

The liveness test reads the **modified** `IE_STATE_ID`, so a death-flagged actor with
a clean base stat is still a corpse; the revive clears both the base bit and the base
stat. **HP law:** Raise Dead leaves the target at **1 HP**; a Resurrect spell sets max
HP in a _separate_ effect (the comments at :5471–5472).

**What a raise does not charge.** There is no ability-score cost: neither
`Actor::Resurrect` (`:5455–5508`) nor `fx_cure_dead_state` (`FXOpcodes.cpp:2128–2136`)
reads or writes `IE_CON`, `IE_STR` or `IE_DEX`, so the pencil-and-paper rule that
a raise costs a point of Constitution has no implementation here and a revived
actor keeps all six scores. Nor is there a chapter or quest interaction: the
raise touches `IE_STATE_ID`, `IE_GENERAL`, `IE_AVATARREMOVAL`, `IE_HITPOINTS`,
`IE_MORALE` and the death variable, and nothing else — `grep CHAPTER` finds no
occurrence in `Actor.cpp` at all, and the only area bookkeeping is
`deadArea.Reset()` (`:5466`) plus the caster-area move in the shared helper
(`FXOpcodes.cpp:948–952`). No raise path writes XP or a class level either; the level-drain
consequence has its own section below.
[The chapter test](../../../tests/combat/resurrection.test.js) pins the absence: a
revive leaves `IE_CON`/`IE_STR`/`IE_DEX`/`IE_XP`/`IE_LEVELDRAIN` untouched.

## Level drain and the raise — `FXOpcodes.cpp:6197–6237,6353–6360`

A drain is a stat effect, not a level or XP write. `LevelDrainModifier` (op 216)
takes `x = min(4 × Parameter1, maxHP − 1)` off `IE_MAXHITPOINTS` and the same
`x` off current HP on FirstApply, adds `Parameter1` to `IE_LEVELDRAIN`, moves
each of the five saving-throw stats (`IE_SAVEVSDEATH`, `WANDS`, `POLY`,
`BREATH`, `SPELL` — in that order) through `HandleBonus(stat, −Parameter1,
timing)` (`:6213–6217`). The negation matters: `HandleBonus` subtracts its
argument under `REVERSE_TOHIT` and adds it otherwise (`FXOpcodes.cpp:876–891`),
so BG2's stored threshold grows by `Parameter1` (a drain makes the save harder)
while a profile without that flag subtracts. It costs `Parameter1 / 2` of to-hit
(`STAT_SUB(IE_TOHIT, mod / 2)`, so a one-level drain costs nothing),
`20 × Parameter1` of **exactly six** skills — `IE_STEALTH`, `IE_TRAPS`,
`IE_PICKPOCKET`, `IE_HIDEINSHADOWS`, `IE_DETECTILLUSIONS`, `IE_SETTRAPS`
(`:6223–6226`, the hard-coded `skillStats[]`; `IE_OPENLOCKS` is _not_ in it, so
lockpicking survives a drain) — and `Parameter1` of lore, and shows the
level-drain portrait icon. The saves move only while the record stays, whatever its
timing ([DRAIN-SAVES-1](../magic/effects.md#an-effect-that-stays-may-not-write-the-base-drain-saves-1)). `Cure:LevelDrain` (op 224) only removes those records; the stat
subtraction undoes itself when the effect leaves the queue, not when the opcode
runs. None of the three functions reads or writes XP or a class level, and
`Actor::Resurrect` does not either: the raise restores hit points, state and
stance, and the comment at `:5506–5508` records that the effect queue is
deliberately left alone (only `ResetCommentTime()` at `:5505` runs after the
death-variable block). A drained corpse therefore comes back at 1 HP with its
drain still live; only a Restoration removes it. There is no XP ordering to
state — [the level-drain test](../../../tests/combat/resurrection.drain.test.js)
pins the drained/raised stat table, the `min(4 × mod, max − 1)` cap, the
FirstApply-only current-HP drop, the opcode-only cure, and the untouched XP.

## Port

Op 32 is `fxCureDead` (`plugins/FXOpcodes/handlers.js`, `FXOpcodes.cpp:2128`),
which acts only on a dead target. It and the other raise-dead opcodes share
`resurrectCore` (`FXOpcodes.cpp:942–954`), which moves the target to the caster's area through `moveBetweenAreasCore` when the
areas differ, then calls `Actor.resurrect` (`core/Scriptable/Actor.js`,
`Actor.cpp:5455–5508`). That method ports the whole upstream body, all fifteen statements in upstream
order: the `InternalFlags` from-game mask and the `IF_ACTIVE | IF_VISIBLE` set,
the `STATE_DEAD` base bit, `IE_GENERAL` back to `GEN_HUMANOID`, `IE_STATE_ID`
and `IE_AVATARREMOVAL` to 0, `deadArea.Reset()`, the destination move when the
point is non-zero, morale 10 when `ShouldModifyMorale` allows it,
`IE_HITPOINTS` = 1, `Stop()`, `SetStance(IE_ANI_EMERGE)`, both death-variable
branches (`HAS_KAPUTZ` + `APP_DEATHVAR` → decrement `{}_DEAD`; without
`HAS_KAPUTZ` → zero the local), and `ResetCommentTime()`. The deviations recorded
for the retired sim (same-area only, the flag and morale limbs, a separate
`dead` flag) no longer apply.

The chapter test drives the real `Actor.prototype.resurrect` against a stat-only
fixture, so it pins the living-target early return, the flag/stat/stance/morale
writes in order, the 1-HP law and the zero-destination case; it also runs the
`Cure:Death` handler on a living and a dead target and pins
`FX_NOT_APPLIED` for both. The opcode _number_ is bound from `effects.ids` at
`Globals::Init`, so the BG2:EE test reads GemRB's shipped
`unhardcoded/bg2ee/effects.ids` and pins `0x20`/`0x39`/`0x3a`.

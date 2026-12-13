# BCS script execution: retired-sim port remarks

Archived verbatim from [`bcs-interpreter.md`](../mechanics/scripting/bcs-interpreter.md)
on 2026-12-13 (AGENTS.md rule 25). Each passage described the retired `@grb/sim`;
the live page now names the engine code that replaced it.

## §12 Weapon reach and AttackCore

AttackCore's "Weapon unusable" limb is unreachable for us. Our
sim boots the **raw** header value onto `actor.weapon.range`
(`area-boot.js loadWeapon`) and `getWeaponRange` applies the +1 and the
min-clamp, modeling the fist with `weapon ?? { range: 0 }`.

(:1546–1553, our Attack handler's
trigger_targetunreachable limb)

`trigger_unusable` — unreachable in our sim, see above)

which is why our `attackCore` is shared by the
`Attack`, `AttackOneRound` and `AttackReevaluate` handlers
(`script-actions.js`); the per-round swing gate stays in `beginAttack`
(`nextAttackTick`, mirroring `Actor::Attack`'s round check).

(the max
is moot for our single-hand sim — the right-hand check itself is gated on
`leftOrRight && IsDualWielding()` upstream)

**Deviations** (decisions.md 2026-11-09 round 65): door/container legs
(+10 ft, lock-bash), the cross-area leg of the walk predicate (no
`UseExit`/`MoveNearerTo` cross-area walk yet), `CanSee`
(the `IsVisibleLOS` ray leg landed in round 67, `movement-and-pathfinding.md`
§7 — and since round 68 the walk itself is `PF_SIGHT`-gated at its goal test,
so a blind approach routes to the first cell that can see the target,
`movement-and-pathfinding.md` §4; `CanSee` needs the map LOS bitmap — same
deviation as the See trigger),
"Weapon unusable", the
dual-wield left-hand max, and AC_NO_SOUND war-cry de-duplication (:1571–
1579, no audio). Disc pins (`weapon-range-real-disc.test.js`): AR0702
SW1H01 Range 1 ⇒ 2 ft, STAF01 and SPER01 Range 2 ⇒ 3 ft, WYVERN1 natural
attack 1 ⇒ 2 ft. Synthetic law tests: `weapon-range.test.js`.

## §10 Vision, time, identity and queue housekeeping

Our sim now mirrors this exactly — the old
"group leader" fallback in `resolveObject` case 2 was wrong and resurrected
the phantom dialog (fixed round 61; see area-activation.md §5 for the
full activation argument).

Sim keeps
`lastAttacker`/`attackers` (`script-triggers.js:198–206`) — equivalent for
the disc's usages now that the LeaderOf chain resolves honestly.

from the KEY fall back to the numeric-id handlers (sim binds
`value & 0x3fff` — the 0x4000 flag bit is never part of the opcode).
Handlers must look ids up by the **split name** (before `(`), matching
`bindTriggerIds`; a full-symbol-key lookup silently yields `undefined &
0x3fff = 0` = no handler (bit us in the pin tests).

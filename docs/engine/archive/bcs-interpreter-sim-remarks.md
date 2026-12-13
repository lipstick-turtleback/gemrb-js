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

## §13–14 Doors, ChangeAIScript and the operating distance

`Pos` = center of the
current-state polygon's outline bbox (`Door.cpp:70–74`; stand-in: ARE
`closedBBox` center);

Deviation: doors are upstream-ticked (`Map.cpp:424, 575`) but `Door.update()`
is a **no-op** here — the open/close/reset timer law is unported; the ARE
`script` slot is stored, not installed. `TRIGGER_UNLOCKED` (0x57) records
queue on the door itself (`addTrigger`) for that future script.

Tests: the retired sim's `doors.test.js` (fixture + synthetic + AR0700 census).

Deviations: the
running-script → `dead = true` lifecycle is not modeled — the swap is a
synchronous atomic `Scriptable.replaceScript(slot, compiled | null)`; the
`.bs` / `AI_SCRIPT_LEVEL` branch is out of scope (host AI level unmodeled).

This landed the sim's **script loader seam** (`sim/script-loader.js`; the engine instead loads synchronously through `Scriptable.setScript`, as `ChangeAIScript` does upstream): `createScriptLoader(scheduler)` caches
resRef→`CompiledScript | null`; an action holding on `peek() === undefined`
kicks `load()` and re-applies on the next pass (the `applySpellWaitRef`
pattern); a scheduler miss is **cached as null** — a silent inert slot, and
crucially the hold releases on the next pass instead of hanging.
`area-boot.js` shares the same loader instance (`game.scriptLoader`).

Deviations: the operating-distance release
**stops** the walk (upstream lets the blocked path stall; our collision
resolution cannot bump into the target, so a held `MoveToObject` would
retry-ping-pong forever); a cross-area target releases instead of
transitioning; the demo's `tiana.bcs` passes empty operands → the
`R_ERROR` release limb runs without interrupting. Tests:
`script-real-timers.test.js` +8 (clock, all three comparisons, the
dialog-freeze divergence, loader hold-and-release, miss caching, disc
binding of 268/60/208 + 0x40B5–7).

## §15–21 Inventory, objects, allegiance, overrides, gold, actions

The sim also checks `IF_REALLYDIED` because its death path uses that flag.

The sim keeps
compact fields 0/1 for script-text and synthetic callers.

The sim uses a loaded-map actor scan in
place of the global PC/NPC registry (`Matching.cpp:370–388`) and keeps
case-insensitive names.

The sim writes the actor's
existing allegiance field, read by `Allegiance()`, target selection,
and the web action menu. The web PC starts at `EA_PC`, following the
allegiance assignment in `JoinParty` (`Actions.cpp:3113`).

The sim applies the
same-area, living, visible and in-range checks, then ranks by pixel
distance. Its LOS query uses the available pixel-ray map method.
The direct port applies

The sim skips
the lock sound.

(`GetStat(IE_GOLD)`, Modified≡Base in our single-slot model, deviation
noted in code)

— our
`readScriptVariable` twin (unset key or invalid scope ≡ 0 → the silent
`AddGold` limb).

- **PlayDead (`Actions.cpp:3721–3752`)**: int0 is a **raw tick** duration
  (`SetWait(int0)`, not seconds — no ×tps), stance flips `ANI.DIE(5)` →
  `ANI.GET_UP(17)` → `ANI.READY(7)`; the "interruptible" twin is the same
  body (upstream ignores the difference). GemRB additionally refuses while
  `GetStance()==ANI.DIE`; our stance field mirrors it, deviation: the
  GET_UP window is the action itself, so a re-entrant call just restarts
  the countdown.

GemRB's version also consults the viewport for its
"run away from the camera" bias and the searchmap for validity; we roll
a plain disc (viewport-free deviation), and `RandomWalkContinuous`
re-arms by returning `undefined` (hold) instead of re-adding the action.

- **Presentation no-ops (all WARNING-free)**: `HideGUI`/`UnhideGUI` set
  `game.controlStatus` `CS_HIDEGUI 0x10` (`Game.h:73`; the web host is the
  consumer — rule 5), `FadeToColor`/`FadeFromColor`/`FadeToAndFromColor`
  and `MoveViewPoint`/`ScreenShake` are dbg-logged no-ops (upstream calls
  `Screen->`/the viewport; no sim state), `PlaySound` rides the
  `world.onPlaySound` seam (`Actions.cpp:5087–5093`, resref + type),
  `CreateVisualEffectObject`/`CreateVisualEffect` resolve the target
  (silent miss on failure, `Actions.cpp:1970` — GemRB's `AddSpriteEffect`
  would log nothing either) and drop the sprite (no visual layer).

## §18 Recruitment after the rescue

The sim keeps the live actor in the area, restamps
its footprint as a PC, and stores the join trigger on the game sender
(`Scriptable.h:120`, `Triggers.cpp:3515–3518`). The campaign roster is
placement data, so it does not need a separate live NPC deletion.
The browser names the recruit in the Game Log. Kit refresh, portrait
replacement, quickslots, expansion dialogue and `JoinPartyOverride`
remain pending.

## §21 Party XP

The sim uses the actor's
current CRE class until inactive dual classes are modeled.

## §8 Dialogue family

busy-target resolution simplified (we open on
the owner's talk target without GemRB's full `GetActorForTalk` search);
`talkCount++` runs before the async `openDialog`, so `NumTimesTalkedTo`
(trigger 0x39) counts openings, not completions — matches upstream's
increment at `StartDialogue`.

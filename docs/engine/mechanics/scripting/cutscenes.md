# Cutscenes and player control

[Specification](../index.md) · [BCS reader](bcs-interpreter.md) · [Action queues](action-queue.md) · [Dialogue](dialog.md) · [Executable cases](../../../tests/scripting/cutscenes.test.js) · [BG2:EE opening](../../../tests/scripting/cutscenes.bg2ee.test.js)

A cutscene script schedules work. Cutscene mode controls input and ordinary script evaluation. A third piece of state remembers the last selected runner. Store all three independently. In particular, starting a BCS does not set the mode, and reaching its last block does not restore control. If an end action sits behind a wait, the scene can still own the screen after dispatch returns.

## Control state

GemRB `core/GameScript/Actions.cpp:826–870`, `core/Interface.cpp:2429–2463`, `core/Interface.h:348,452–457`, `core/GUI/GameControl.cpp:2695–2707,2783–2787`, `core/GUI/GameControl.h:169`.

Keep the cutscene screen bit C, dialogue flag D (DF_IN_DIALOG), optional runner reference R and the views hidden under HIDE_CUT. C is a Boolean, with no stack or nesting count. Both a change to C and a change to dialogue flags recompute IgnoreEvents on GameControl. Keep cursor feedback separate from event acceptance.

| C   | D   | IgnoreEvents | InCutSceneMode() | InCutSceneMode(false) |
| --- | --- | ------------ | ---------------- | --------------------- |
| 0   | 0   | no           | false            | false                 |
| 0   | 1   | yes          | true             | false                 |
| 1   | 0   | yes          | true             | true                  |
| 1   | 1   | yes          | true             | true                  |

With no GameControl the query returns false. The interface still calls the view visibility and window or runner operations when setting mode. Hiding the `HIDE_CUT` views is also what raises `CS_HIDEGUI` on the game (`Interface.cpp:1841–1843`, [the visibility law](../interface/message-window-and-action-bar.md#hide_cut-visibility-law-alias-groups--cs_hidegui)); a mode change that reaches only the views leaves the bit clear and the next game-tick `EF_CONTROL` re-shows them (r2113 `SCENE23-F1`). The script trigger InCutSceneMode uses the default query where registered (`core/GameScript/Triggers.cpp:3066–3069`).

| Operation                             | Changes in execution order                                                                                                                                                                     |
| ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| StartCutSceneMode, 121                | Set C, reset viewport movement vector, disable cursor feedback, update IgnoreEvents, hide views tagged HIDE_CUT, invoke GUICommonWindows.CloseTopWindow. Preserve R and existing actor queues. |
| EndCutSceneMode, 122                  | Clear C, restore configured MouseFeedback, keep IgnoreEvents if D, restore HIDE_CUT views, clear R. A second entry followed by one exit leaves C clear.                                        |
| SetCutSceneLite, 338                  | GemRB maps this to SetCursorState. Set or clear CS_HIDEGUI on the game according to nonzero or zero integer zero, then disable or restore cursor feedback. This path does not touch C, D or R. |
| StartCutScene or StartCutSceneEx, 120 | Load and evaluate the named script using the caller as owner. No implicit enter, save of prior mode, or exit.                                                                                  |
| CutSceneId, 127                       | Its object operand commonly identifies the runner during default routing. When the action itself executes, it logs the sender's script name and performs no selection.                         |

**Script eligibility.** The [script pass](../runtime/tick-loop.md#5-scriptable-update-and-scheduling) checks C directly. When set, suppress normal script evaluation except for area and proximity scriptables with CUTSCENE_AREASCRIPTS. In the [profile matrix](../runtime/game-features.md) only classic BG1 has that flag among BG1, BG2, IWD, HoW, BG:EE, BG2:EE and the port's IWD:EE. Passing this check does not bypass other guards. Already queued actions can still execute. A mode change is not ClearAllActions or a stopped game clock. The [save gate](../persistence/campaign-state.md) uses the combined query and can therefore reject a save during a dialogue even when C is clear. See `core/Scriptable/Scriptable.cpp:264–369`, `core/SaveGameIterator.cpp:453–466`.

## Script dispatch

GemRB `core/GameScript/Actions.cpp:850–861`, `core/GameScript/GameScript.cpp:1804–1849,1936–1992,2095–2173`. Resolve action resref zero as BCS. A new script instance can share a compiled script from the cache. The constructor acquires it and the destructor releases its reference. A missing resource or an invalid SC header yields no script. EvaluateAllBlocks returns immediately for a missing owner, an owner without IF_ACTIVE or a missing script. It tests activity once on entry.

The first integer controls the branch even if both source names compile to the same number. Zero is default routing. Any nonzero value requests condition testing. This is a separate entry point from GameScript.Update. It neither refreshes the per-update random word nor applies ordinary busy-block suppression. A weighted response may still draw its own number.

### Default routing

For each block in file order do the following.

1. Skip an empty response set. Select response zero without consulting conditions, random weights or weightsAsCases. If that response has no actions skip the block, even if a later response contains actions.
2. Resolve **objects[1] of action zero** relative to the original owner. Index zero is reserved for overrides. There is no opcode 127 check. Use the raw object overload with flags zero and anyone false. A null selector with a current map goes through GetAllActors, which adds the sender at distance zero first. A failed named lookup is a different case. Follow [object selection](object-selectors.md), including non-actors and the global ID fallback. See `core/GameScript/Matching.h:33–36`, `core/GameScript/Matching.cpp:227–278,348–390`.
3. If resolution fails, log an error and continue. The debug path may dump the selector. Leave the prior runner and mode untouched.
4. Assign R to the target. For a non-actor, insert SetInterrupt(FALSE) at the front of the **shared** action array and append SetInterrupt(TRUE). This changes the stored response before execution. Actor targets get neither wrapper.
5. Execute the entire response on the target, including the first action. Apply normal [instant and queue rules](action-queue.md#from-response-to-queue). Ignore the continuation result. Then call ReleaseCurrentAction on the target unconditionally. This can drop preexisting current work or interrupt a blocking instant. It does not discard the rest of the queue.
6. Continue to the next block without waiting for any recipient to finish. R is a single reference. Later successful selections replace it, and an executed end action can clear it.

**Shared response edge case.** While a compiled response remains shared, a second evaluation sees the inserted SetInterrupt as action zero. A null object there now feeds the lookup. It can select the sender instead of the original named area. If the new target is also a non-actor, another pair is inserted. Do not assume that a completely unloaded and re-read script retains modifications. In the port see [GameScript.evaluateAllBlocks](../../../../packages/engine/src/core/GameScript/GameScript.js) and [cache lifetime tests](../../../../packages/engine/test/script-tick.test.js).

### Conditional routing

Scan every block. Skip a missing condition or response set. Evaluate the condition on the original sender. On success execute its ordinary response set on that sender, even if a preceding block already ran. Do not choose a runner, synthesize interrupt wrappers or release the current action as part of this branch. Action handlers can of course change those fields. A CutSceneId encountered here is still just the logging action. Continue is unnecessary for reaching another block.

- Zero responses do nothing. One executes regardless of weight and preserves a pending case byte.
- With multiple responses and a nonzero weightsAsCases, take the first exact weight match and consume the byte. A miss consumes it too, with no weighted fallback.
- Otherwise draw a uniform integer from 0 through total weight minus one when the total is positive. Take the first weight strictly greater than the residual draw, subtracting failed weights along the way. All-zero weights select nothing. See [random draws](../runtime/random-draws.md).

## Lifetime and failure cases

- The [boot binding](../../../../packages/engine/src/boot.js) at lines 5725–5730 creates a temporary instance, diagnoses a missing script, evaluates when present and disposes it on the ordinary return path. Neither a missing file nor a scene with no successful runners supplies an automatic end action. A host timeout would be an additional policy. No such rule is assumed here.
- Map.CanFree checks each actor against R. The matching actor can prevent disposal independently of C. A non-actor R does not match that actor loop. DestroySelf only switches off mode for the tracked actor when PST_STATE_FLAGS is active. Do not apply that cleanup indiscriminately to BG2 (`core/Map.cpp:2607–2637`, `core/GameScript/Actions.cpp:1991–2002`).
- The dialogue initiation path exits mode after checking for GameControl and unbroken prior dialogue, before final dialogue selection. A nonfinal dialogue transition also exits mode before following the next state. Check the [transition order](dialog.md#5-executing-a-transition-dialogchoosetransition-dialoghandlercpp259) and `core/GameScript/GSUtils.cpp:1199–1223`, `core/DialogHandler.cpp:295–311`. Ending mode alone never promises that another dialogue will open successfully.

### Enhanced Edition skipping

Escape skips a cutscene that allows it. In BG2:EE 31 scripts do, the opening scene among them. GemRB
has none of this: `SetCutSceneBreakable` only logs (`core/GameScript/Actions.cpp:863–870`) and
`CutSceneBroken` is always false (`core/GameScript/Triggers.cpp:4730–4734`). The port follows IESDP
(`_data/actions/387-bgee.yml`, `scripting/triggers/bgeetriggers.htm:1540–1543`) and the shipped
scripts (port deviation, owner directive 2026-12-23).

1. The scene puts `CUTSKIP2.BCS` into the area's OVERRIDE slot, writes its number to
   `BD_CUTSCENE_BREAKABLE` and calls `SetCutSceneBreakable(TRUE)`.
2. Escape marks the scene as broken (`GameControl.breakCutScene`). The driver lets that one key
   through while a scene is breakable; every other key stays blocked (`SDLVideo.cpp:130–141`).
3. BG2's area scripts rest during a cutscene (`Scriptable.cpp:276–286`). For a broken one the
   OVERRIDE slot alone runs.
4. The first block of `CUTSKIP2.BCS` calls `SetCutSceneBreakable(FALSE)` and continues. The second
   has the same condition, and [`Switch`](variables.md#conditions-and-side-effects) picks the response that puts the world into the
   scene's final state. So a break lasts until the end of the tick that closes it.

The effect of a break on actions that are already queued is the script's own business
(`ClearAllActions`). The [play-through](../../../../tests/integration/cutscene-skip.test.js) skips the opening
scene and finds Imoen where the played scene leaves her. The other scenes were not compared one by one.

## Conformance cases

### Two queues

Use active sender S, actor A with a running SmallWait and queued marker 9, and idle actor B. Disable instant metadata to observe insertion directly. Set S.weightsAsCases to 255. Give the first block a failing condition, first response of weight zero with actions 127 targeting A then 10, and a weight-255 alternative targeting B. Give block two an unresolved target. In block three use action 23 with object slot one pointing at B then action 11. Run the default path.

| After block | A pending  | B pending | R   | Observation                                            |
| ----------- | ---------- | --------- | --- | ------------------------------------------------------ |
| 1           | 9, 127, 10 | empty     | A   | A's old current holder is released. Its state is zero. |
| 2           | 9, 127, 10 | empty     | A   | One lookup error. The pending suffix survives.         |
| 3           | 9, 127, 10 | 23, 11    | B   | No trigger checks or draws. S still has case 255.      |

For a conditional comparison give S a running wait and three blocks. A false block offers 9. A true block offers 10 and 11 with weights 2 and 3. A final true block has one response of weight zero offering 12. Draw 2 from 0 through 4 with no case pending. Expect S to retain its wait and append 11 then 12. Repeat with case 2 and append 10 then 12 without a second draw. No target lookup occurs.

### Opening sequence on BG2:EE

The [installed-data test](../../../tests/scripting/cutscenes.bg2ee.test.js) loads stock resources and checks these observations. They are fixtures for the sampled data, not constants for an engine.

- AR0602 has calls to BDSODIMP with integer 1 and NEWGAME with integer 0 in that order. BDSODIMP has eleven condition-bearing blocks. Each has two Global triggers and trigger index 66. The conditional entry tests these on the sender.
- NEWGAME has four first responses of 119, 14, 12 and 8 actions. Each starts with 127. The first selector names a runner. The next three use filters 22, 23 and 24. With only the named runner available, three unresolved blocks need not invalidate the first queue. The test uses synthetic resolution and suppresses instant dispatch for this observation.
- The first response contains breakability arguments 1 then 0. CUTSKIP2 has two blocks. Their masked trigger indexes are [235] and [235, 229]. The data establishes the existence of the fallback, while the GemRB guard above explains why the positive condition cannot succeed there.

### Archive cross-check

Physical BCS record counts from the [audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-cutscenes-2026-12-13.md). Start columns partition opcode 120 by integer zero. Counts are static occurrences across all indexed scripts, including mutually exclusive paths.

| Installation | Start 0 | Start 1 | Enter 121 | Exit 122 | ID 127 | Breakable 387 | Broken 235 |
| ------------ | ------: | ------: | --------: | -------: | -----: | ------------: | ---------: |
| BG2 demo     |     131 |       0 |       140 |      194 |    540 |             0 |          0 |
| BG:EE        |      18 |       6 |        70 |       91 |    223 |            14 |          2 |
| BG2:EE       |     351 |       2 |       514 |      570 |  1,094 |            45 |          2 |
| IWD:EE       |     309 |       0 |       308 |      143 |    431 |             0 |          0 |

All four base INSTANT tables name 120, 121, 122 and 127. Only BG:EE and BG2:EE also name 387 there. In the BG2:EE fixture the final flag words for 120, 121, 122 and 387 are 0x3800, for 127 0xb800 and for 338 zero. Instant insertion still depends on queue state and map availability.

IESDP `_data/actions/120.yml`, `120-2-bgee.yml`, `121.yml`, `122.yml`, `127.yml` and `338.yml` describe the source calls. NearInfinity `resource/bcs/ScriptInfo.java:561–566` treats the cutscene parameter as BCS. WeiDU `src/bcs.ml:328–330` also maps action 120 to BCS. Neither resource annotation establishes who receives the response. The separation of mode, dispatch and runner follows GemRB, including its non-actor branch despite IESDP's narrower observation about creature scripts.

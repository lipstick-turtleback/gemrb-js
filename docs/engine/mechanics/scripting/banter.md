# Party banter, area comments and boredom

[BG2:EE tables](../../../tests/scripting/banter.bg2ee.test.js) · [Executable traces](../../../tests/scripting/banter.test.js) · [Scheduling gates](../../../tests/scripting/banter.laws.test.js) · [Signed words and the store](../../../tests/scripting/banter.signs.test.js) · [Clocks](../runtime/clocks.md) · [Random draws](../runtime/random-draws.md) · [Dialogue](dialog.md) · [Action queue](action-queue.md)

A party member can start a scripted conversation, trade one-line comments with another member or speak about the terrain. Separately, an idle party can complain. Keep the scheduling decision, the queued action and audible playback distinct. A selected interaction can produce no audible line and still suppress an area comment.

## One world tick

Inside the ordinary time branch of GlobalTimer.cpp:167–190, the current map updates fog, effects and projectiles. When thisTime is nonzero and the dialogue freeze gate allows it, perform these operations in order.

```text
advance game time by 1
if CheckPartyBanter() returns false:
    CheckAreaComment()
CheckBored()
```

The scheduler uses **post-increment GameTime**. An arbitrary jump through AdvanceTime alone does not replay checks for every skipped tick. RealTime and the subsequent Game::UpdateScripts pass are separate. Treat interval endpoints below as inclusive. A request for a singleton random interval need not consume a raw generator word.

## Party selection

GemRB Game.cpp:2496–2543 and [Game.js](../../../../packages/engine/src/core/Game.js) use the ordered PCs vector, including members who later fail eligibility. A failed gate returns false, enabling the area check.

1. Require N ≥ 2. Reject a set BanterBlockFlag, BanterBlockTime greater than GameTime, cutscene mode including dialogue, or nonzero CombatCounter. No random calls precede these checks.
2. Resolve BANTTIMG using the [2DA rules](../resources/2da-format.md). Query named **rows** in column VALUE. Require GameTime mod FREQUENCY = 0, then draw [1,100] and reject values above PROBABILITY. REPLAYDELAY is unused in this implementation.
3. Draw offset k in [1,N]. The originator is PCs[k−1]. Require its area to be the current area. At this step there is no GA_SELECT or exportable check on the originator.
4. Only when this is the previous originator, draw [1,100] and reject values above SPECIALPROBABILITY. Store this originator immediately, even if the target scan or interaction fails.
5. For j = 0 through N−1 inspect PCs[(k+j) mod N]. This starts **after** the originator and wraps. Skip the originator, anyone with MC_EXPORTABLE in base IE_MC_FLAGS, anyone on a different map and anyone failing ValidTarget(GA_SELECT). Return the first eligible pair's GetPartyComment result, including false. No distance or camera test is made. Exhaustion returns false.

The [scheduling-gates fixture](../../../tests/scripting/banter.laws.test.js) pins that each gate in this ladder returns before the first random draw, that the target scan starts after the originator and skips off-map, exportable and unselectable members, and that a repeat originator clears 25. For the shared values 600, 10 and 25, each fresh originator slot in the current area has probability 0.10/N of reaching the scan on an eligible tick under uniform draws. The previous slot has probability 0.025/N. Target availability and dialogue success can reduce actual conversations further. A nonpositive frequency is outside the verified tables. In particular zero is an invalid divisor in native code. GemRB asserts the table exists and the JS port returns false on a missing table.

### Script blocking has two tests

BanterBlockTime and BanterBlockFlag assign integer argument 0 directly (GameScript/Actions.cpp:7701–7709). The two native fields are unsigned 32-bit words (Game.h:241–242; nextBored below them is a signed int). Each applicable game script pass decrements a nonzero time by one (Game.cpp:1633–1634). This is separate from advancing GameTime. Neither assignment adds the current time. Compare IESDP actions 299 and 300 for the author-facing intent.

| Flag | Block time | GameTime | Automatic scheduler gate | Interact action gate |
| ---- | ---------: | -------: | ------------------------ | -------------------- |
| 0    |        601 |      600 | Reject                   | Reject               |
| 0    |        600 |      600 | Allow                    | Reject               |
| 0    |          1 |      600 | Allow                    | Reject               |
| 0    |          0 |      600 | Allow                    | Allow                |
| 1    |          0 |      600 | Reject                   | Reject               |

The action checks either field for **any nonzero value** (GameScript/GSUtils.cpp:1253–1271). Evaluate again at dispatch because the queue can span ticks. The assignment, the scheduler's compare and the per-pass decrement all treat the field as the unsigned 32-bit word it is, so −1 blocks like the native word ([fixture](../../../tests/scripting/banter.signs.test.js)).

### What GA_SELECT checks

With this flag alone, reject a nonzero UnselectableTimer or an immobile actor. Immobility includes caster hold, held, stunned, frozen, petrified or affected by Time Stop. Reject confused, feebleminded, helpless, sleeping or panicked actors. A charmed actor is rejected by the charm branch when EA equals EA_CHARMEDPC. Berserk rejects when IE_CHECKFORBERSERK is set. Other target masks such as GA_NO_DEAD, GA_NO_HIDDEN and GA_NO_UNSCHEDULED have their own tests. Do not silently add those masks to this call (Scriptable/Actor.cpp:6245–6308,6662–6679, includes/ie_stats.h:132–140).

## From pair to conversation or voice line

Follow Scriptable/Actor.cpp:3661–3741 (the interact decode and both branches). [RANDOM_BANTER_DIALOGS](../runtime/game-features.md) is set in one shipped profile only: `unhardcoded/bg1/gemrb.ini:143` reads `RandomBanterDialogs = 1`, while bg2, bg2ee, bgee, how, iwd, iwd2 and pst all read 0. In that branch set originator.LastTalker to the target's global ID, generate Interact with the target script name as a quoted argument, append to the ordinary queue and return true (`HandleInteractV1`, Scriptable/Actor.cpp:3703–3708; `GetPartyComment` is `:3710–3741`). Skip the interaction matrix.

The port vendors bg1's own setup, so a BG1 game takes this branch as GemRB does: `data/unhardcoded/bg1.js:1548` reads `RandomBanterDialogs = 1` against bg2's 0 (`data/unhardcoded/bg2.js:1323`), and `loadGemRBINI` selects it through `GEMRB_INI_BY_TYPE.bg1` (`boot.js:2589–2621`, the `GEMRB_INI_BY_TYPE` map at `:2512`). Only a game type with no vendored set falls back to bg2's setup, and the fallback logs which key was missing (`boot.js:2611–2620`) — that is the one case that reaches the matrix branch where GemRB would take V1. Both halves are pinned: the V1 branch by `packages/engine/test/r1582-actor-interact-cluster.test.js`, the profile selection by `packages/engine/test/bg1-profile.test.js`.

Otherwise read INTERACT using the originator script name as row and the target script name as column. A missing table returns false. Use the resolved field. A literal single asterisk cell returns the table default before decoding (plugins/2DAImporter/2DAImporter.cpp:102–114). With default 0 a raw star thus produces no interaction. A resolved star is still possible, for example when the default itself is a star.

| Resolved code       | Type | First verbal slot | Other actor                                                                       |
| ------------------- | ---: | ----------------: | --------------------------------------------------------------------------------- |
| 0, empty or unknown |    0 |              None | Return false                                                                      |
| i                   |    1 |                44 | Reply starting at 58                                                              |
| c                   |    2 |                47 | Reply starting at 55                                                              |
| s                   |    3 |                50 | No reply                                                                          |
| I                   |    4 |                58 | Response only, queue the sound                                                    |
| C                   |    5 |                55 | Response only, queue the sound                                                    |
| *                   |    6 |              None | Set LastTalker, bind the target directly to Interact([-1]), insert at queue front |

A dialogue request returns true upon queueing. For voice lines, dispatch the originator first. Only the exact unmodified types 1 and 2 dispatch a target response. Return true even if speech is suppressed. See Scriptable/Actor.h:160–166,382–418 and Scriptable/Actor.cpp:3514–3551.

For a multi-character cell of length L, select x = 2 × (roll one die with ceil(L/2) sides − 1). Decode character x. For a suffix digit 1, 2 or 3 in position x+1, add that digit shifted left eight bits to the voice type. This selects exactly one slot at base + digit − 1. Suffix 0 or a digit above 3 uses the ordinary three-slot range. A trailing star can occupy the last unpaired position and ignores the offset. The upstream implementation subtracts ASCII zero and only explicitly clears values above 3. Negative results from malformed suffixes have no established portable semantics. No such cells occurred in the four matrices below.

### Interact dispatch

GameScript/Actions.cpp:2328–2334 invokes BeginDialog with BD_INTERACT and BD_NOEMPTY. The source is the sender. Resolve a living actor target, require a visible source and reject a dead actor source. Determine whether to swap roles using the protagonist and party rules in [dialogue startup](dialog.md). Interact does not request BD_CHECKDIST or BD_INTERRUPT. An existing dialogue rejects it. After the game-control checks, clear cutscene mode before the block-field test above.

Look up the **pre-swap source** script name in INTERDIA. Use column 25FILE in ToB and FILE otherwise. A protected distinct target with no current action and a queued next action refuses the exchange. If swapping, exchange source and target. Without a swap, a distinct target with a current or next action also refuses. Apply the shared facing and listener handling, set DF_INTERACT and publish DialogChoose = −1. The initial choice increments the target actor's InteractCount when DF_TALKCOUNT has no priority. A failed opening omits NothingToSay. Release the sender's action (GameScript/GSUtils.cpp:1110–1170,1199–1220,1253–1361, DialogHandler.cpp:230–242).

## Area comments

Game.cpp:2545–2576 first rejects combat and cutscene mode, then requires GameTime divisible by 600. Draw [1,100] and proceed on 1 through 16. Draw [1,N] and select PCs[k−1]. If this is the previous area speaker, only a draw of 1 in [1,10] proceeds. Record the speaker before loading COMMENT. This is separate from party originator history. A missing table ends the attempt. The JS port guards an empty party before the probability draw. Native selection assumes a nonempty vector.

Scan COMMENT from the last row to the first. Use the chosen member's own area, even if different from the displayed area. For the first row with a nonzero bitwise intersection between AreaType and column 0, take column 1, increment at night if column 2 is nonzero, request that verbal constant and stop. No selection or exportable test is performed. Day spans hours 6 through 20 inclusive (Game.cpp:2241–2249).

| Priority in the shared table | Mask | Day slot | Night slot |
| ---------------------------- | ---: | -------: | ---------: |
| DAY                          | 0x02 |       24 |         25 |
| CITY                         | 0x08 |       22 |         22 |
| DUNGEON                      | 0x20 |       23 |         23 |
| FOREST                       | 0x10 |       21 |         21 |

For example 0x38 chooses city. Adding 0x02 makes the day/night row win. Both previous-speaker pointers in GemRB are function-local statics. The port stores them on each Game. A newly constructed game therefore starts with empty history in the port.

## Boredom

Game.cpp:2465–2494 caches the signed Bored Timeout setting on first use, default 3000. Zero disables the check. Cutscene mode suspends it — and because `CheckBored`
calls `InCutSceneMode()` with the default `checkDialog = true` (`Game.cpp:2469`;
`Interface.cpp:2452–2463`), an open dialogue suspends boredom too, exactly as it
suspends the banter ladder at `:2506`. Combat is absent from the checks here
(contrast the banter ladder's `CombatCounter` gate at `:2508`). Increment the signed nextBored counter. At or above integer division of timeout by two, draw k in [1,N]. Test PCs[(k+j) mod N] for j from 0 to N−1. For the first selectable actor request Bored slot 8 with SPECIAL_COUNT choices, reset the counter to zero and stop, regardless of playback success. If no one qualifies subtract one round_size from the counter. This can leave it negative.

`Actor::ResetCommentTime` is where that setting becomes a schedule (`Actor.cpp:11359–11368`): with a nonzero `CFGCache.boredTimeout` it sets `Timers.nextComment` to `GameTime + Roll(5,1000, boredTimeout/2)`; with zero it first zeroes `game->nextBored` and only then sets `GameTime + Roll(10,500,150)`. The key is cached twice with different lifetimes — `UpdateActorConfig` refreshes `CFGCache.boredTimeout` (`Actor.cpp:1583`), while `CheckBored`'s function-local static (`Game.cpp:2467`) is read once per process — so changing the option moves the comment timer and leaves the boredom threshold where it was. `Game::ResetPartyCommentTimes` loops the PCs (`Game.cpp:2456–2460`); the IWD2 `AdvanceTime` action calls it after advancing the clock (`Actions.cpp:5496–5500`), and the actor transitions at `Scriptable.cpp:1408` and `Actor.cpp:3853/3862/5505/8321/9348/9527` re-arm a single actor. The port keeps both caches (`Game.js:1778–1807`, `Actor.js:286`, `:2193–2204`); the wrap is pinned by `r1373-iedword-timer-wrap.test.js` and the `AdvanceTime` rearm by `batch274-game-simple-methods.test.js`.

With four members and k = 1, boredom begins at member index 1 while the party originator and area speaker would use index 0. At default settings the first attempt occurs on increment 1500. For a 90-tick round and no valid actor it returns to 1410. With timeout 5 integer division makes the first attempt on increment 2, and the setting is read once like the native function-static ([fixture](../../../tests/scripting/banter.signs.test.js)). The even-timeout ladder, the zero-timeout
early return and the cutscene return are pinned by the [scheduling-gates fixture](../../../tests/scripting/banter.laws.test.js);
an odd timeout stays unpinned until the port truncates the division.

An eligible party actor executing scripts with nextBored > 100 can reset the counter when it has a current action, BattleSong or ShamanDance and passes GA_SELECT (Scriptable/Scriptable.cpp:329–334). Actor::ResetCommentTime also clears it in the zero-timeout branch. That routine schedules a separate actor-local nextComment at GameTime + 10d500 + 150 for zero timeout, otherwise GameTime + 5d1000 + truncated half timeout (Scriptable/Actor.cpp:11359–11368). Do not use nextComment in place of the party counter.

## Verbal selection and playback

Initialize VCMap to identity. For each optional VCREMAP row, read a signed source index and unsigned destination, discard out-of-range values and replace that source mapping. Later rows can overwrite earlier assignments. In Actor::VerbalConstant require a positive count and remap the starting index. Except for mapped Die slot 19, reject STATE_CANTLISTEN. Toggle DS_CONSOLE, DS_SPEECH and DS_CIRCLE using XOR with the incoming flags. Response types 4 and 5 also request DS_QUEUE (Scriptable/Actor.cpp:2150–2164,3514–3611).

- **Creature references.** Count the consecutive valid references starting at the mapped slot, capped by the requested count. The first invalid reference terminates the range. If empty return false. Otherwise select uniformly from the prefix and send the reference to DisplayStringCore. For [101, INVALID, 103] only 101 can play. The JS port represents a missing verbal reference here as −1.
- **PCStats with SoundSet.** Probe possible sounds backwards from relative slot count−1 to 0. For the first k with a WAV or OGG resource, request a random relative slot in [0,k], pass DS_CONST and DS_RESOLVED and report success. The chosen lower slot is not checked a second time here. A missing middle sound may therefore be selected. If every probe fails, return false. Do not retry the creature reference branch.

GetVerbalConstantSound (Scriptable/Actor.cpp:9037–9079) handles the BG1 main set specially. The ordered slots [9,6,7,8,20,26,27,28,32,33,34,18,19] map respectively to suffixes [03,08,09,10,11,17,18,19,20,21,22,38,39]. Other main slots yield an empty reference. For other sets use the csound suffix if defined, otherwise append a minimum-two-digit decimal slot. In that last branch use the supplied index for resolved calls and VCMap[index] otherwise.

DisplayStringCore returns immediately for an invalid text reference and null sound path. With subtitles enabled, add DS_CONSOLE for ordinary lines or a visible DS_HEAD source. Then clear DS_CONSOLE for ONSCREEN_TEXT or for an actor without subtitles. An absent or empty sound path permits lookup of the tagged string block and its sound. Suppressing console text alone does not silence audio (GameScript/GSUtils.cpp:468–501). The port implements both sound-set and reference selection in Scriptable/Actor.js. The deterministic tests inspect slot requests without asserting audible output.

### Executable boundary checks

This excerpt models the native timer gates for a fixed setting, clear block flag and no cutscene. The first call observes the time field before a later script pass decrements it. A complaint attempt means eligibility to begin the search. It does not imply a selectable speaker.

```js
function blockGates(argument, gameTime) {
  const block = argument >>> 0;
  return {
    allowPair: block <= gameTime >>> 0,
    allowInteract: block === 0,
    afterScriptPass: block === 0 ? 0 : block - 1,
  };
}

function boredomDue(previousCount, cachedTimeout) {
  if (cachedTimeout === 0) return false;
  return previousCount + 1 >= Math.trunc(cachedTimeout / 2);
}

const same = blockGates(600, 600);
console.assert(same.allowPair && !same.allowInteract);
console.assert(same.afterScriptPass === 599);
console.assert(blockGates(0, 0).allowInteract);
console.assert(!blockGates(-1, 600).allowPair);
console.assert(blockGates(-1, 600).afterScriptPass === 4294967294);
console.assert(!boredomDue(1498, 3000));
console.assert(boredomDue(1499, 3000));
console.assert(boredomDue(1, 5));
console.assert(!boredomDue(3000, 0));
```

## Source and installation checks

The shared GemRB tables are unhardcoded/shared/banttimg.2da and comment.2da. The port provides both in [its shared defaults](../../../../packages/engine/src/data/unhardcoded/shared.js). Compare IESDP files/2da/2da_bgee/banttimg.htm:6–17 and interact.htm:6–40. Their descriptions and slot numbers agree with the common single-letter cases. NearInfinity check/StringUseChecker.java lists BANTTIMG and INTERDIA. No matching execution loop was found in the inspected NearInfinity or WeiDU source. GemRB's Game.cpp:2511 explicitly notes uncertainty in its replay timing. The formula above describes GemRB.

| Base data | BANTTIMG frequency / probability / replay delay / special probability | INTERACT | INTERDIA data rows and headings |
| --------- | --------------------------------------------------------------------- | -------- | ------------------------------- |
| BG2 demo  | Absent                                                                | 24 × 24  | 16, FILE                        |
| BG:EE     | 600 / 10 / 150 / 25                                                   | 24 × 24  | 28, FILE                        |
| BG2:EE    | 600 / 10 / 150 / 25                                                   | 24 × 24  | 21, FILE and 25FILE             |
| IWD:EE    | 600 / 0 / 150 / 0                                                     | 24 × 24  | 21, FILE and 25FILE             |

In each indexed matrix there are 358 zeros, 105 insults, 67 compliments and 46 specials. These are counts of raw fields, independent of whether any party can reach them. IWD:EE's indexed zero probability rejects every [1,100] draw **when that table wins resource resolution**. The BG2 demo contains INTERACT and INTERDIA even though it lacks its own timing table. None of these four KEYs supplied COMMENT or VCREMAP. Consult [resource search](../resources/resource-search.md) before inferring the effective tables. See the [audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-banter-2026-12-13.md) for reproduction.

## Deterministic trace

Take an eligible tick 600, four members on the current map, the shared timing values and no previous speakers. Set member 0 exportable, allow the others to be selected and make the first eligible pair return false. Give the map mask 0x3a and use night hours.

1. Draw 10 then 4. Originator 3 passes probability, skips member 0 and tries member 1. Store originator 3. No second target is tried.
2. Draw 16 then 2 for the area check. Member 1 selects night slot 25. Store area speaker 1.
3. At the next eligible party tick draw 10, 4 and 26. The repeat check fails because 26 exceeds 25. The area check remains eligible with its own separate history.

The [fixture](../../../tests/scripting/banter.test.js) verifies the seven random requests and their bounds, target order, fallback and chosen slot. Replays must also record any subsequent verbal or boredom draws.

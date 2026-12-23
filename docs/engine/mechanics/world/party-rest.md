# Party rest, recovery and dreams

[Executable tests](../../../tests/world/party-rest.test.js) · [Roster and dead slots](../../../tests/world/party-rest.roster.test.js) · [Interruption arms](../../../tests/world/party-rest.interrupt.test.js) · [Area eligibility](../../../tests/world/party-rest.area.test.js) · [Dreams and movies](../../../tests/world/party-rest.dreams.test.js) · [Partial-rest detox](../../../tests/world/party-rest.intox.test.js) · [INTOXCON census](../../../tests/world/party-rest.intoxcon.test.js) · [Specification](../index.md) · [Rest interruptions](rest-encounters.md) · [Time](../runtime/tick-loop.md#6-spawn-points-and-rest-interruptions) · [Inns](../items/commerce.md#rooms-and-rest) · [Game features](../runtime/game-features.md)

Track admission, hours credited, time advanced, recovery, and cutscene selection independently. A GUI response with Error false can include a fully interrupted rest. The return value of Game::RestParty reports the dream branch. False is also a normal result of uninterrupted recovery without a dream.

## Entry points

GemRB `GUIScripts/MenuWindow.py:307–333`, `GUIScripts/GameCheck.py:39–40`, `GUIScripts/GUISTORE.py:1935–1945`, `plugins/GUIScript/GUIScript.cpp:11536–11574,11597–11631`, `core/GameScript/Actions.cpp:5520–5570`.

| Caller                 |     Checks | Dream                                                      | HP                                 | Other effects                                                                                                     |
| ---------------------- | ---------: | ---------------------------------------------------------- | ---------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Field rest button      |         15 | 0 for bg2 and bg2ee, otherwise 2                           | 1                                  | Close the top window. Run rest scripts before scheduling the ordinary request.                                    |
| Inn confirmation       |         18 | 1                                                          | restheal.2da column 0 at RentIndex | Subtract the quoted price first. The shared GemRB table supplies 1, 2, 3, 4 for peasant through royal.            |
| Script RestParty       |          0 | int0                                                       | int1                               | Release the action                                                                                                |
| Script RestPartyEx     |          0 | 1 when fee is nonzero, otherwise −1 if int2 is set, else 0 | int1 + 1                           | Subtract int0 from party gold, even if the disable-movie argument is set. Release the action.                     |
| Script RestUntilHealed |          0 | 0                                                          | 0                                  | Release the action. Zero requests a full heal in one pass.                                                        |
| Script Rest            | Actor only | none                                                       | none                               | Charge all spells, remove FatigueModifier effects and set base fatigue to zero. No time advance.                  |
| Script RestNoSpells    | Actor only | none                                                       | none                               | Same actor fatigue changes without charging spells. Both actor actions return immediately for a non-actor sender. |

**Pre-rest scripts.** Cache the column index of DREAM_SCRIPT_FILE in pdialog.2da on first use. A missing column returns zero. Visit party slots backwards from living count minus one, asking GetPC with the living filter. For matching script-name rows use 25DREAM_SCRIPT_FILE in GAME_TOB and DREAM_SCRIPT_FILE otherwise. Create a script with the actor as sender, level 0 and the final constructor flag false. Call Update once. Accumulate any true result and continue scanning. A true aggregate suppresses automatic rest. A script that initiates dialogue can arrange rest itself. Otherwise schedule RealRestPress with delay 2 via SetTimedEvent. The [counter](../runtime/clocks.md#two-time-checks-per-frame) fires on its third eligible check.

**GUI result.** Call CanPartyRest with the supplied flags. On denial return Error true, the reason strref and Cutscene false. An invalid reason falls back to MayNotRest under AREA_OVERRIDE or NO_REST otherwise. On success return Error false, ErrorMsg −1 and the result of RestParty with only Area and NoRepeats preserved. That method calls CanPartyRest again. The field mask becomes 1 and the inn mask becomes 16. A refusal after the inn debit does not undo the payment in this handler.

### Script IDs and differing interpretations

GemRB `core/GameScript/GameScript.cpp:903–909,1448–1481,1571–1586` installs the first linked handler per ID, with a separate override pass. Scanning the indexed ACTION.IDS in each [installation](../resources/resource-archives.md#reproducible-installation-observations) showed 96 Rest, 230 RestParty and 243 RestNoSpells. All three EE files also list 230 RestPartyEx after RestParty. None of the four sampled files lists RestUntilHealed. A handler's existence does not guarantee its name resolves from stock data.

IESDP `_data/actions/230.yml` and `230-2-bgee.yml` support the extended parameters and inn override. The IWD entry `230-iwd1.yml` allows area interruption, unlike GemRB's NoCheck path. Entry `243.yml` describes party rest, while GemRB changes the actor alone. NearInfinity and WeiDU provide [ARE record evidence](rest-encounters.md#independent-format-checks). No independent implementation of these action bodies was established there.

The [port binder](../../../../packages/engine/src/core/GameScript/ScriptTables.js) explicitly allows a later action starting with restpartyex to replace an already linked handler. It checks the symbol in the collision branch, without a separate edition test. For a compiled ID 230 with all zero parameters this distinction changes HP from full heal to one. See the [binding census](../../../../packages/engine/test/r2065-script-bindings-census.test.js).

## Eligibility in evaluation order

GemRB `core/Game.h:100–107`, `core/Game.cpp:1282–1327,1533–1539,1743–1846`, `core/Map.cpp:1659–1682`, `core/Map.h:47–78`, `core/Scriptable/Scriptable.h:30`, `includes/ie_stats.h:37`. Stop at the first rejection. NoRepeats (16) changes later repetition, but by itself still enters the nonzero checks.

1. Exact zero succeeds immediately. Otherwise for every PC query DisableRest. A returned effect with Parameter2 other than 1 denies rest with Parameter1 as the reason. This scan does not first exclude dead PCs.
2. InControl (4) rejects STATE_MINDLESS or nonzero IE_CHECKFORBERSERK with CantRestNoControl.
3. GetPC(0, true) supplies the leader and current area. C++ asserts a valid leader. Scattered (2) calls EveryoneNearPoint with flags zero. Skip dead PCs and accept missing maps for this distance test. Reject a different map or distance above 400 with Scattered. No selected-only, ability-to-move or familiar option is requested.
4. Enemies (8) rejects nonzero CombatCounter, then scans the area. A threat must pass Schedule(time, true), have ShouldStopAttack false and IE_AVATARREMOVAL zero, be within distance 400 inclusive, and have IE_EA strictly above 200. Either rejection gives CantRestMonsters. An actor at 400 with EA 200 fails the threat test. Raising EA to 201 makes it pass if all other conditions hold.
5. Area (1) rejects AF_NOSAVE (1) with MayNotRest. Under AREA_OVERRIDE, area flags 2 and 4 together require permission, 2 alone rejects this location and 4 alone returns MayNotRest. Otherwise accept area types containing forest (0x10), dungeon (0x20) or indoor rest permission (0x80) for the next test. If none match, outdoor (1) with AREA_VISITED_VAR off returns success immediately. All remaining cases reject with MayNotRest.
6. Only on the Area path that reached this point, inspect NPCs with base EA_FAMILIAR. A familiar with a map must be outdoors, in a dungeon or in an area allowing indoor rest. Forest alone is insufficient here. This explains why an early outdoor return and the ordinary area success path can differ.

**Where the area's rest permission actually lives.** Not one flag but three different fields:

- `AF_NOSAVE` (1) is the prohibition (`Map.h:56`): set, the Area limb returns MayNotRest before
  anything else (`Game.cpp:1801–1804`).
- `AT_CAN_REST_INDOORS` (0x80, `Map.h:76`) is the permission the "can rest other" bit means; the
  `SetAreaRestFlag` action sets or clears it (`Actions.cpp:55–64`) and `AddAreaFlag` /
  `RemoveAreaFlag` OR/AND arbitrary flags such as `AF_NOSAVE` at runtime (`:66–76`). Both are
  ported (`core/GameScript/ActionLinks.js`). So eligibility is mutable after load.
- The EE **"Resting not allowed"** bit, `AF_NOREST` (32), is declared in a `TODO` block and never
  read (`Map.h:63`): `CanPartyRest` has no branch for it. A BG2:EE area authored with it is
  restable whenever its type bits allow it, in this oracle and in the
  [port](../../../../packages/engine/src/core/Game.js) alike. That is an unimplemented engine
  feature, not a port regression — do not "fix" it against the oracle.

The port adds one guard upstream does not have: when the leader has no current area it denies
MayNotRest (`core/Game.js:851–853`) instead of dereferencing the assert at `Game.cpp:1773–1775`.
[`party-rest.area.test.js`](../../../tests/world/party-rest.area.test.js) pins the three fields,
both actions, the PST flag reuse and the familiar limb (forest is not a familiar rest type, and
the outdoor early return skips that scan entirely).

## One pass of recovery

GemRB `core/Game.cpp:145–151,171–177,222–237,510–523,1849–1911`, `core/Scriptable/Actor.cpp:8162–8170,9290–9349`, `core/Inventory.cpp:2070–2091`, `core/Item.h:61`, `core/Spellbook.cpp:815–835`, `core/Interface.cpp:908`.

Begin with eight hours. Use [encounter resolution and HP scaling](rest-encounters.md#caller-interpretation) to obtain the credited duration and HP argument.

**The two interruption arms are not the same.** If the encounter reader reports that all H hours
were consumed, the pass bails before touching anyone (`Game.cpp:1869–1871`): a fully interrupted
rest restores **nothing** — no `ClearPath`, no `Heal`, no `Rest`, no `PartyRested`, no
`CastOnRest`, and `RestParty` returns before the dream, movie, healing summary, `PartyRested` and
the HOUR token. The port's private pass returns `{slept: 0}` before its loop
(`core/Game.js:874–875`) and the wrapper returns false on `slept !== 8` (`:971`). A **partial**
rest is the opposite arm: it heals `max(1, trunc(hp × slept / H))` (zero HP keeps its full-heal
meaning), calls `Rest(slept)` so detox and item recharge follow the partial rules, suppresses the
repeat, emits no `PartyRested`, and also returns without presentation
(`Game.cpp:1861–1872,1907–1909`). The zero-slept arm is the only one that is a no-op. Both are
pinned by [`party-rest.interrupt.test.js`](../../../tests/world/party-rest.interrupt.test.js),
including the floor at one and the absence of a healing summary on the partial limb. Otherwise process PCs in descending index order from living count minus one. For each, clear the path, set modal state to None with force false, then heal. A positive argument gives min(base current HP + argument, modified maximum HP). A nonpositive argument sets base current HP to the modified maximum.

Run CastOnRest once, directly after the first processed index's heal and **before** its Actor::Rest. Later actors have not received base healing yet. Save the returned repeat request. For each actor call Actor::Rest with the credited hours and emit actor PartyRested only for a complete pass. Then process NPCs with base EA_FAMILIAR in NPC order using the same operations except CastOnRest. A partial pass ends without requesting a repeat.

### Roster indexing

GetPartySize(true) counts actors without STATE_DEAD. GetPC(i, true) still addresses original position i and returns null for a dead occupant. FindPC(k) searches InParty for party ID k. Do not silently substitute a dense living roster for all three.

The C++ recovery loop dereferences the returned actor without a null check (`Game.cpp:1880–1881` reaches `tar->ClearPath()` straight after `GetPC(i, true)`). Behavior for a dead slot inside the visited prefix is unsafe. The pre-rest script loop has the same shape (`GUIScript.cpp:11557–11558` calls `tar->GetScriptName()` on the result), so upstream is unsafe there too. The [port](../../../../packages/engine/src/core/Game.js) skips nulls, and only calls CastOnRest when processing index count − 1. Its [pre-rest script loop](../../../../packages/engine/src/plugins/GUIScript/GUIScript.js) walks the entire roster with the living filter. These are observed JS traces for three slots under NoCheck, dream −1, HP 1, with all script rows supplied. The pre-rest script call was tested separately.

| Dead slot | Indices healed in order | Pre-rest script indices |
| --------- | ----------------------- | ----------------------- |
| none      | 2, 1, 0                 | 2, 1, 0                 |
| 0         | 1                       | 2, 1                    |
| 1         | 0                       | 2, 0                    |
| 2         | 1, 0                    | 1, 0                    |

The third column is the law the two share. `GetPartySize(true)` bounds upstream's
loop while `GetPC(i, true)` indexes the original array, so the loop is defined
only when the visited prefix holds no dead slot; there the visited set is exactly
the living PCs, which is what the port's whole-roster walk visits. With a dead
slot inside the prefix upstream dereferences null (`GUIScript.cpp:11557–11558`
calls `tar->GetScriptName()` on the result), and the port skips the null instead
of inventing a set for undefined input. REST-1 in the
[ledger](../../found-issues.md) records that as a documented divergence. The
[roster test](../../../tests/world/party-rest.roster.test.js) pins all four
placements, the equality with upstream's walk on the two defined ones (no dead
slot, dead slot 2) and the null on the other two. The
[main test](../../../tests/world/party-rest.test.js) pins the `DREAM_SCRIPT_FILE`
/ `25DREAM_SCRIPT_FILE` selection, the `*` and `NONE` skips and the backwards
walk.

### Actor recovery arithmetic

For 1 through 7 hours keep fatigue and fatigue timestamps. Without intoxcon.2da subtract 25 × hours from base intoxication using the additive stat operation. With the table, use the actor's current Constitution as decimal row label and RECOVERY_RATE as column. Set rate to min(100, cell) and subtract trunc(hours × hour_sec / rate). GemRB sets hour_sec to 300. The upstream division has no zero guard. The JS path uses the 25-per-hour fallback for nonpositive rates (**PRST-6**): a rate of 0 would divide by zero upstream and a negative rate would _raise_ intoxication. The [detox test](../../../tests/world/party-rest.intox.test.js) pins rate 12 (25 per hour), rate 40 (7), the 100 clamp, the missing-table fallback, the unsigned wrap of a detox larger than the pool, and a canary for the nonpositive-rate branch that has to flip if the guard is ever removed.

For eight or more hours set lastRested and lastFatigueCheck to current GameTime, clear base fatigue and intoxication, recharge items with argument zero and charge the full spellbook. Both paths reset the comment timer.

For item use slots with a valid extended header and RechargeFlags mask 0x800, let C be header Charges and U the stored usage. Pass A = 10 × hours for partial rest or zero for full rest. Compute increment = A ? min(A, C) : C. Store min(unsigned16(U + increment), C). Each slot gets its own increment. Missing item resources and ineligible headers are skipped. With two hours, U = 3 and C = 30, the result is 23. At full rest it is 30.

Partial spell recovery attempts to spend 10 × hours levels starting at level 1 and advancing on zero through level 15. RestoreSpellLevel(level, −1) chooses mask ~0. FindUnchargedSpell skips a book when its bit is set. Consequently every book is skipped, each call returns zero and no memorized spell is charged in this path. This surprising result follows the exclusion mask.

IESDP `files/2da/2da_tob/intoxcon.htm:7–23` distinguishes the intake and recovery columns. In the three retail KEY inventories (BG:EE, BG2:EE, IWD:EE — measured 2026-12-14) the
INTOXCON table has 25 data rows with RECOVERY_RATE 12 throughout, and the classic BG2
demo's copy (`_blobs_/bg2-demo/game`, re-measured 2026-12-14) is the same: 25 rows, 12 on
every one. All four are read back by
[`party-rest.intoxcon.test.js`](../../../tests/world/party-rest.intoxcon.test.js). The corresponding hourly reduction is 300 / 12 = 25. NearInfinity's StringUseChecker lists INTOXCON, but that does not verify the arithmetic. No matching recovery implementation was established in WeiDU.

## Automatic spell selection

GemRB `core/GameData.h:47–62,208`, `core/GameData.cpp:724–746`, `core/Game.cpp:39–65,2014–2134`. The special-spell cache uses splspec.2da row names as spell references and columns 0, 1 and 2 as flags, amount and bonus limit. CastOnRest reads the cache. An empty list returns false. The preference Heal Party on Rest controls repetition in the caller. The selection pass itself is reached before that decision.

1. For party IDs 1 through living count, append each FindPC hit with signed deficit = modified maximum HP − modified current HP. Sort ascending by deficit. Negative values are allowed. The upstream code assumes at least one target. The port returns false for an empty list.
2. Visit special rows backwards and ignore rows without Rest (8). For each row visit caster indices backwards using GetPC(i, true). Estimate healing as amount plus min(any active caster level, bonus limit) when the limit is positive. Otherwise use amount. This estimate guides selection independently of actual delayed spell effects.
3. For Rest plus HealAll (24), while the caster has the spell and the largest deficit is positive, cast on the caster with level 0, keep stance and deplete enabled. Subtract the estimate from **every** target on each cast. Re-sort after the caster. The port also bounds this loop by the initial sum of copies across book types to handle a cast service that fails to consume spells.
4. For other Rest rows require HaveSpell. Scan book types from zero and stop at the first positive CountSpells(ref, type, 0). Store caster, reference, copy count and estimate. Positive estimates go to the healing list, the rest to a separate list.
5. Sort healing resources by estimated amount ascending. While the largest deficit is positive and resources remain, cast the strongest available spell on the most injured target. Decrement copies and subtract the estimate even though the cast operation has no success return. Re-sort targets, popping depleted resources. Equal deficits or estimates have no explicit secondary ordering in the C++ comparators.
6. Consume nonhealing resources from the back. Start at target index zero of the sorted list, advance one per cast and wrap. Finally return whether the largest estimated deficit is still positive.

**Worked trace.** Start with deficits A = 19, B = 10, C = 1. C has one group spell with amount 4, limit 12 and level 2, one single-target heal of 12 and one of 6. The group spell targets C and leaves deficits 13, 4, −5. The strongest single spell goes to A, leaving 1, 4, −5. The last goes to B, leaving 1, −2, −5. The repeat request is true even if a later actor's base heal closes that final point. This trace was replayed against [Rest.js](../../../../packages/engine/src/core/Rest.js).

GemRB's unhardcoded splspec tables contain four flags-8 rows for bg1, five each for iwd and how, and eleven plus one flags-24 row each for bg2, bgee and bg2ee. In bg2 the group example SPPR514 has amount 4 and limit 12. Count flags in the effective table again after mod overlays.

## Repetition, dreams and completion

GemRB `core/Game.cpp:86–97,1694–1741,1920–2010,2241–2249`.

1. Read Heal Party on Rest (default zero) and test NoRepeats before the initial pass. A partial pass ends the wrapper. A full pass with HP zero or repetition disabled displays HealingRest. Otherwise repeat only if CastOnRest reported unmet need. When repetition is allowed and the first pass needs no repeat, neither healing summary branch runs. **Both summaries go through the `ieStrRef` overload** — `DisplayString(GetStringReference(idx), WHITE, STRING_FLAGS::NONE)` (`Game.cpp:1937–1938`, `:1952–1953`) — whose INVALID guard (`DisplayMessage.cpp:203`) drops the line. BG2:EE's `strings.2da` stores HEALING_REST and HEALING_REST_FULL (rows 193/194) as `-1`, so **a BG2:EE rest prints no healing summary at all**; classic profiles ship the strings and do print it. Using the HCStrings overload (`DisplayConstantString`) instead prints an empty line _and_ adds the SOUND flag there, which is what this port did until **R-02** (r2099); [the rest-message test](../../../../packages/engine/test/r2099-rest-healing-message.test.js) pins the INVALID drop, the absence of the sound flag, and the classic preservation case. The guard itself is **unsigned**: a `strings.2da` cell arrives through `Table.queryFieldAsStrRef` `= queryFieldUnsigned` (`TableMgr.h:72–77`) as `4294967295`, so a `=== -1` test never fires and the blank line returns — that was **REST30-1** (r2121), fixed by `isInvalidStrRef` (`core/DisplayMessage.js`) behind all four guards and pinned against a `-1`-answering table. The repeat passes read a private `#restHealOnly` flag instead of setting the `Heal Party on Rest` dictionary value to 99 as `Game.cpp:1945,1948` does; the only oracle reader of that value is `AdvanceTime`'s `healOnly` (`Game.cpp:1438`), which the flag reproduces, and nothing else reads it mid-rest, so the difference is unobservable and deliberate (**REST30-3**).
2. For repeats set the preference to 99, run unchecked eight-hour passes and add eight to the displayed duration only when an extra pass requests another pass. Restore the preference, subtract eight hours from the game clock and advance those hours again to present the final transition. Display HealingRestFull. Example with repeat results true then false gives 16 elapsed hours and a displayed count of 8. The port's private guard (`#restHealOnly`) only suppresses the clock and day/night transitions
   during those extra passes (`core/Game.js:1032–1038`, `:1074–1075`); it is **not** a pass bound. Neither
   the oracle nor the port counts repeats: the loop ends only when `CastOnRest` answers false, so a
   script that keeps answering true with unmet need never terminates — a termination risk in this
   source loop, inherited by the port verbatim. The
   [interrupt test](../../../tests/world/party-rest.interrupt.test.js) runs three extra passes and
   observes 24 displayed hours, four `advanceTime` calls and no cap, plus the rule that a first pass
   needing no repeat prints neither healing summary.
3. For each living index with a creatable effect, enqueue Protection:String for strref 14022, Parameter2 zero, instant limited timing and Duration set to GameTime + round_size. It suppresses delayed healing messages.
4. Negative dream skips the dream and movie block. Otherwise prefer player1d.bcs. When present, mark cutscene true and update that script once on GetPC(0, true) if available. Otherwise a nonempty drmtxt2.2da stream selects the text branch and marks cutscene true **before** its eligibility test. The C++ expression assumes a stream exists (`GetResourceStream(...)->Size() > 0`, `Game.cpp:1977`). The port tests table loadability instead (**PRST-4**): a file that exists but does not parse answers no branch. The [dreams test](../../../tests/world/party-rest.dreams.test.js) pins the movie selection, the player1d-before-drmtxt2 order, and a canary for that parse-vs-stream difference.
5. TextDream reads CHAPTER default 0 and DREAM default 1, and sets TextScreen to drmtxt followed by DREAM + 1. Require chapter greater than dream, then 1d100 ≤ 33, then existence of that table. C++ short-circuits in that order. The port draws only after the chapter limb passes, so an ineligible chapter leaves the [random stream](../runtime/random-draws.md) untouched, exactly as the C++ short-circuit does (`core/Game.js` `textDream`; pinned by [the draw-count test](../../../../packages/engine/test/rest-completion.test.js)). If eligible, choose GOOD_POWER at reputation ≥ 100, otherwise BAD_POWER. When that row exists, GetPC(0, false) learns and memorizes the spell in column zero. Even if table loading or row selection fails after the existence check, update local DREAM and signal EF_TEXTSCREEN.
6. Still inside the nonnegative dream branch, play a movie regardless of the previous result. Values 1 through 7 index restmovies directly. Zero or above 7 selects the area's Dream[IsDay()] if nonempty, else index (AreaType & 0x38) shifted right three bits. Here IsDay includes 06:00 through 20:59. The encounter day band begins one hour later. Initialize the eight rest, day and night names to eight asterisks, then read restmov.2da columns 0, 1 and 2 when available.
7. Emit PartyRested on the game and area, request the action bar update, and set HOUR to the displayed duration as decimal. If either Hours or Rested is invalid return the cutscene Boolean. Otherwise resolve Hours into DURATION and display Rested in white before returning that Boolean.

## Port entry points and tests

The [menu handler](../../../../packages/engine/src/GUIScripts/MenuWindow.js) implements the timed path. The [host shortcut](../../../../apps/game/main.js) at lines 1392–1395 closes the top view and calls eng.restParty directly. That [boot method](../../../../packages/engine/src/boot.js) defaults to checks 15, dream 0 and HP zero. It omits the pre-rest script and two-unit delay and passes the entire mask again. Its ok result reflects initial eligibility and its reported hours come from the clock delta. Testing that shortcut alone cannot verify field rest.

Compare the [party wrapper](../../../../packages/engine/test/r1594-game-rest-cluster.test.js), [spell selection](../../../../packages/engine/test/r1596-rest-castonrest.test.js), [completion](../../../../packages/engine/test/rest-completion.test.js), [encounters](../../../../packages/engine/test/rest-interrupt.test.js) and [inn confirmation](../../../../packages/engine/test/r1924-store-rent.test.js) tests. The specification-side [party-rest tests](../../../tests/world/party-rest.test.js) add the four things the engine suite leaves out: the item-recharge vector of a 2-hour partial rest (C = 30, U = 3, A = 20 → 23; a full rest → 30, with an ineligible header and a missing ITM skipped), the roster heal order for all four dead-slot placements together with the `CastOnRest`-before-`Rest` ordering, the Enemies boundary (400 px inclusive, EA strictly above 200), and the pre-rest script walk. The [dreams test](../../../tests/world/party-rest.dreams.test.js) pins the movie argument and the player1d/drmtxt2 branch order (PRST-4), and the [detox test](../../../tests/world/party-rest.intox.test.js) pins the partial-rest arithmetic (PRST-6); PRST-1's draw order is the engine test's, because it is a property of one expression and not of the roster. The [interrupt test](../../../tests/world/party-rest.interrupt.test.js) pins the two interruption
arms, the heal floor, the repeat accounting and the healing-summary rule; the
[area test](../../../tests/world/party-rest.area.test.js) pins the Area limb's flags and actions.
The [roster test](../../../tests/world/party-rest.roster.test.js) adds the REST-1 equivalence: the four dead-slot placements, upstream's null where its bound is undefined, and the shared living set where it is. Use the same initial roster and RNG state when comparing paths. See the [profile and rest audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-profiles-and-rest-2026-12-13.md) for reproduction cases.

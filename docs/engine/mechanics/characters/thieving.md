# Thieving law (lockpicking, bashing, traps, pickpocket)

[Executable tests](../../../tests/characters/thieving.test.js) · [Stock BG2:EE strength tables](../../../tests/characters/thieving.bg2ee.test.js) · [Actor-side skills](../../../tests/characters/thieving.skills.test.js) · [Message indices](../../../tests/characters/thieving.strings.test.js) · [Pickpocket flags and the gold quirk](../../../tests/characters/thieving.pickpocket.test.js) · [Modal states](modal-states.md)

The live engine routes the GUIW Thieving action through `core/GUI/GameControl.js`
and `core/GameScript/ActionLinks.js`. Locks and traps resolve in
`core/Scriptable/Highlightable.js` and its subclasses. The BG2 and BG2:EE
branches are the current gameplay targets. Source citations refer to the local
GemRB oracle under `_refs_/gemrb-master/gemrb/`.

The [executable test](../../../tests/characters/thieving.test.js) drives the real
`Highlightable`/`Container`/`Door` methods with every seam (`displaymsg`,
triggers, sounds, XP, `resetTargetMode`) recording into one ordered log, so it
pins the _order_ the sections below spell out, not just the outcome: the pick
equality, the unpickable-100 branch including the authored failure string, the
bash ceiling, DetectTrap's 100 cap and 256 sentinel with the strict `>`, the
disarm that springs the trap on failure, and the per-class `CanDetectTrap`
table. `Highlightable`'s `TrapResets()` is pure virtual upstream, so the disarm
case runs on a `Container`.

## Feedback gate (everything below inherits it)

`Interface::HasFeedback(type) { return FeedbackLevel & type; }`
(`Interface.cpp:3040–3042`); `int FeedbackLevel = 0` default
(`Interface.h:697`), set only from `UpdateActorConfig()` from the GUI option
"Effect Text Level" (`UpdateActorConfig`, `Actor.cpp:1570–1575`: the dictionary
read is `:1574`, the setter `:1575`). `DisplayMsgAtLocation` begins
`if (!HasFeedback(type)) return;` (`DisplayMessage.cpp:374–387`), so the
engine default 0 suppresses every `FT_ANY`-gated message. `FT_*` bitfield
(`Interface.h:243–252`): `FT_TOHIT=1 FT_COMBAT=2 FT_ACTIONS=4 FT_STATES=8
FT_SELECTION=16 FT_MISC=32 FT_CASTING=64 FT_ANY=0xffff`. Mirrored as
`Game.feedbackLevel` + `Game.hasFeedback()`; **documented deviation**: the
web host raises it to `FT_ACTIONS|FT_MISC` so thieving feedback is visible.

## Lockpicking — `Container::TryPickLock` (`core/Scriptable/Container.cpp:133–138`) → `Highlightable::TryPickLock` (`core/Scriptable/Highlightable.cpp:171–210`)

Select a single thief or bard and press Thieving on their action bar.
The browser tooltip shows the F-key for that slot and the button stays
selected until Pick mode ends. The button arms Pick mode with the authored
self, enemy, dead and hidden filters
(`ActionsWindow.py:1245–1250`). The hovered target chooses the operation.
A locked door or chest shows a lock cursor in Pick mode, a discovered trap
takes precedence, and an eligible creature shows the pickpocket cursor
(`GameControl.cpp:1479–1484`, `Door.cpp:327–341`, `Container.cpp:64–78`).
Left-clicking queues `PickLock`, `RemoveTraps`, or `PickPockets`
(`GameControl.cpp:1819–1850`). Search reveals traps before disarming them.
Escape or a stationary right-click cancels the mode. The port applies the
existing hover self-filter to Pick clicks as well, so clicking the selected
thief keeps the mode available (`GameControl.cpp:1335–1336,2352–2358,2580–2586`).

- The parameter is an **`ieWord`** (`Highlightable.h:57`), so C++ truncates the
  lock difficulty at the call (`Highlightable.cpp:171`): `0x10064` is difficulty
  **100** and `0x10000` is **0, a free pick**. The port narrows once with
  `const difficulty = lockDifficulty & 0xffff` at entry (THF34-3, fixed r2127); retail
  content never exceeds 150 (1 095 doors) / 101 (1 677 containers), so this only
  bites a modded or corrupted ARE.
- `difficulty == 100` → unpickable, instant fail: `ContNotpickable`
  (or the container's `openFailureText` custom string) `FT_ANY`.
- BG2: `stat = GetStat(IE_LOCKPICKING)`.
- Fail iff `stat < difficulty` (success on equal): `LockpickFailed`
  (`XPCHANGE`, `FT_ANY`), then ``trigger_picklockfailed` (0x60)`, then sound
  `DS_PICKFAIL` (`Highlightable.cpp:193–198`).
- Success, in upstream order: `ResetTargetMode()`, `LockpickDone` (default
  LIGHTGREY, `FT_ANY`), sound `DS_PICKLOCK`, ``trigger_unlocked` (0x57)`,
  `ImmediateEvent()`, then XP `GetXPBonus(XP_LOCKPICK, level)` →
  `ShareXP(xp, SX_DIVIDE)` (`Highlightable.cpp:200–209`; two arguments —
  `Game::ShareXP(int xp, int flags)`, `Game.h:411`).
  `Container::TryPickLock` finally clears `CONT_LOCKED`
  (`Container.cpp:133–138`).

## Bashing — `Container::TryBashLock` (`Container.cpp:140–146`) → `Highlightable::TryBashLock` (`Highlightable.cpp:134–169`)

The same **`ieWord lockDifficulty`** parameter (`Highlightable.h:56`), so the same
16-bit truncation at entry (THF34-3, fixed r2127): `0x10064` bashes as
difficulty 100 (the `lockDifficulty == 100` arm always fails) and `0x10000` as 0.

- `bonus = GetStrengthBonus(2, IE_STR, IE_STREXTRA)` (`Interface.cpp:3955–3970`):
  `strmod[col*26 + clamp(str,0,25)]` + (`str == 18 && !RULES_3ED ?
strmodex[col*101 + clamp(ex,0,100)] : 0`) — the stride is `MaximumAbility + 1`
  (25 + 1), not the 19 rows a BG ability score range suggests — `MaximumAbility`
  defaults to 25 from `resources`/`MaximumAbility` (`Interface.cpp:1581`); a column outside
  `0..3` → `-9999` (`:3958–3959`). Column 2 = bend bars / lift gates.
  On stock BG2:EE STRMOD row 18 is 20 and STRMODEX adds 0/5/25 at ex 0/50/100,
  so a human's bonus is STR 10→10, 17→18, 18/00→20, 18/50→25, 18/100→**45**
  ([thieving.bg2ee.test.js](../../../tests/characters/thieving.bg2ee.test.js)
  reads those very rows). Tables load via `ReadAbilityTable`
  (`Interface.cpp:140–164`); its "fix" loop duplicates row 0 into the
  first `fix` slots when row name 0 ≠ "0" — all real tables are named "0"
  so `fix=0`.
- `roll = LuckyRoll(1, 10, bonus, 0)`; fail iff `roll < adjLockDiff ||
lockDifficulty == 100`, where `adjLockDiff` starts as the lock difficulty
  (`:139`) and only the 3ED arm rescales it → `ContBashFail` (`FT_ANY`, `XPCHANGE`).
  The best a human can roll is 10 + 45 = 55 (STR 18/100), so difficulty 56+ is
  bash-proof; at 18/00 the ceiling is only 30.
- Success: ``trigger_unlocked` (0x57)`, `ImmediateEvent()`, then
  `ResetTargetMode()` (`Highlightable.cpp:165–167`). The container caller then
  displays `ContBashDone` (default LIGHTGREY) and clears `CONT_LOCKED`
  (`Container.cpp:142–145`).
- `Actor::LuckyRoll` (`Actor.cpp:10866–10919`, `Actor.h:45–47`
  `LR_CRITICAL=1 LR_DAMAGELUCK=2 LR_NEGATIVE=4`): a non-positive count or size
  short-circuits to `max(1, add+luck)`; otherwise every die gets `luck` added
  and is clamped to `[1, size]` — `LR_DAMAGELUCK` only folds `IE_DAMAGELUCK`
  into that `luck`, it does not gate the per-die addition. `LR_CRITICAL` then
  returns 1 for an all-1s roll, `size*dice` for an all-max roll, and caps an
  over-lucky `result+add` one below the critical total. `LR_NEGATIVE` negates
  `luck`, which is how the initiative 1d6−4 becomes a penalty.

## Trap detection — `Highlightable::DetectTrap` (`Highlightable.cpp:215–238`)

- The parameter is an **`int`** (`Highlightable.h:50`): a value whose signed form
  is negative is _not_ caught by the cap below — it stays negative, `check` stays
  ≤ 0 and nothing is detected (`Highlightable.cpp:215,222,231`). The port casts
  with `skill | 0` at entry (THF34-2, fixed r2127). Both live callers already pass
  a signed value (`FXOpcodes/handlers.js`, `GameControl.js`'s `256`), so the cast
  is a law, not a live rescue.
- Bail unless `CanDetectTrap() && !TrapDetected && Scripts[0]`.
  `CanDetectTrap` is **virtual** (base `Highlightable.h:21`: `return true`) —
  the overrides carry the law; see the section below.
- The caller supplies the modified trap-detection skill;
  `skill >= 100 && skill != 256 → 100` (256 = no-skill sentinel). There is no
  additional low-skill bail in `DetectTrap`.
- BG2: `half = skill/2; check = half + Roll(1, half, 0)`; success iff **strict**
  `check > TrapDetectionDifficulty`. `SetTrapDetected(1)` plays
  `DS_FOUNDSECRET` and autopauses first (`Highlightable.cpp:259–267`), then
  ``trigger_detected` (0x54)` is queued, then `TrapFound` is displayed
  (`WHITE`, `FT_ANY`; :233–237).

## The dice — `core->Roll`, and a seam nobody supplies reads as a constant (R17-TH-01, r2107)

Every check in this page is one law: a skill value plus a die compared against a difficulty.

| site            | oracle                      | shape                                                                   |
| --------------- | --------------------------- | ----------------------------------------------------------------------- |
| trap detect     | `Highlightable.cpp:231`     | `skill/2 + core->Roll(1, skill/2, 0)`, success on strict `>` difficulty |
| 3ed trap detect | `Highlightable.cpp:224–229` | `skill * 7` (no die — capped later by the table)                        |
| disarm, 2ed     | `Highlightable.cpp:288`     | `skill/2 + core->Roll(1, skill/2, 0) > TrapRemovalDiff`                 |
| disarm, 3ed     | `Highlightable.cpp:281`     | `Roll(1, 20, 0) + skill >= 20 + TrapRemovalDiff/5`                      |
| lockpick        | `Highlightable.cpp:143`     | `skill + Roll(1, 20, 0)` vs `LockDifficulty`, 100 always opens          |
| lock bash       | `Highlightable.cpp:157`     | `skill + Roll(1, 20, 0)` (3ed: `Roll` + STR table)                      |
| store steal     | `GUISTORE.py:1591–1600`     | `1d100 + StealFailureChance` vs Pick Pockets                            |

`core->Roll(dice, size, add)` itself is four arms (`Interface.cpp:2250–2265`): `dice < 1` and
`size < 1` answer `add`, `dice > 100` answers `add + dice*size/2`, otherwise one `RAND(1, size)`
per die. The port's one implementation is `core/RNG.js` `roll()` and every seam
(`mapServices.roll`, `StoreSession.sv.roll`, the `GemRB.Roll` binding) must delegate to it — the
binding used to re-implement only the looping arm (`R17-TH-03`).

**The failure this section exists for.** All four `Highlightable` call sites wrote
`services.roll?.(…) ?? 0`, and the production map-services bag supplied no `roll` at all. The
optional chain turned the wiring miss into a _plausible_ number: with `skill 60`, detect computed
`30 + 0`, never exceeded a difficulty of 30, and no trap in the game could be found; every disarm
roll was 0 as well, so every attempt failed and sprang the trap. Nothing logged. The ported
function was right and the game was broken — **a die, a timer and an audio channel are
`core->` calls, not optional services**: the live construction site must supply them, and a
missing one is a logged wiring miss rather than a zero. Pinned by
`r2107-round17-pins.test.js` (the seam changes the outcome, and `boot.js`'s `mapServices` literal
carries `roll`).

The same round moved the store's Pick Pockets read onto `GetCreatureStat`
(`GUIScript.cpp:214–215`): with `RULES_3ED` and a skill stat, that returns `actor->GetSkill`, so an
IWD2 thief steals against the skill rather than the raw stat (`R17-TH-02`).

## `CanDetectTrap` virtuals + `Door::TryDetectSecret` + the Ctrl+D cheat (`GameControl.js`, `Door.js`, `Container.js`, `InfoPoint.js`)

`Highlightable::TrapResets` (`Highlightable.h:20`) is **pure virtual**, so only
the four concrete classes are constructible upstream and each supplies its own
flag mask (`InfoPoint.h:27` `TRAP_RESET`, `Container.h:44` `CONT_RESET`,
`Door.h:109` `DOOR_RESET`) — the port keeps `trapResets()` on those classes and
none on the base.

`Highlightable::CanDetectTrap` (`Highlightable.h:21`, base `return true`) is
overridden per class — ported in round 75 as a duck-typed virtual
(`thieving.js canDetectTrap` calls `obj.canDetectTrap?.()` first):

| Class           | Body                                                                                                                                                                                                                                                                     | Cite                                                              |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------- |
| `Highlightable` | `return true`                                                                                                                                                                                                                                                            | `Highlightable.h:21`                                              |
| `Container`     | `Trapped && (RULES_3ED \|\| TrapDetectionDiff != 0)` — BG2 (no 3ED) reduces to `Trapped && diff != 0`                                                                                                                                                                    | `Container.cpp:175–177`                                           |
| `Door`          | `(Flags & DOOR_DETECTABLE) && Trapped` — the difficulty word is **ignored**; a trapped door flagged detectable is always detectable                                                                                                                                      | `Door.cpp:137–142`                                                |
| `InfoPoint`     | `PossibleToSeeTrap() = CanDetectTrap() && Type == ST_PROXIMITY`, where `CanDetectTrap() = (Flags & TRAP_DETECTABLE) && !(Flags & TRAP_DEACTIVATED)` — the flag test is the whole gate, so a deactivated or non-detectable region is invisible even as a proximity region | `InfoPoint.cpp:90–94`, `:96–101` (ported, `InfoPoint.js:174–182`) |

Earlier docs paraphrased the Container body as "TrapResets() or
never-detected (`Container.h:44`)" — that is a misquote; corrected here
(`Container.h:44` is `TrapResets()`, a different predicate consulted by
`TriggerTrap` at `Highlightable.cpp:68` and by the `Trapped` action at
`Actions.cpp:552`).

**`Door::TryDetectSecret(skill, actorID)`** (`Door.cpp:283–296`, ported
`doors.js tryDetectSecret`): bails unless the object is a door **and**
`Flags & DOOR_SECRET` (`:285` — `Type != ST_DOOR || !(Flags & DOOR_SECRET)`),
and again on `Visible()` (`:286` — a visible door bails; found doors are
visible);
success iff **strict** `skill > (signed) DiscoveryDiff` (`:287` — the u16
ARE word is cast **signed**, so any difficulty > 32767 wraps negative and
skill 0 beats it; quirk kept); on success `Flags |= DOOR_FOUND` (`:288`,
flips `Visible()`), plays `DS_FOUNDSECRET` on the Hits channel (`:289`, engine `playFoundSecret`), and queues `trigger_detected (0x54)` with the
**actorID** on the BG2 branch (`:293`); the `HAS_EE_EFFECTS` branch
(`:291`, `trigger_secreddoordetected` — upstream's typo'd name, absent from
`Scriptable.h`) is EE-only and dead on BG2.

**The only runtime callers are the Ctrl+D cheat key** (`GameControl.cpp`).
Key routing: `OnKeyRelease` routes any Ctrl-modified key to
`OnCheatKeyRelease` (`:1153–1157`), which bails unless
`core->CheatEnabled()` (`:886–888`). Case `'d'` (`:945–952`): `overMe =
area->TMap->GetDoor(gameMousePos)` — if a door is present, first
`overDoor->TryDetectSecret(256, lastActorID)` (`:949`), then
`overMe->DetectTrap(256, lastActorID)` (`:951`). Skill **256** is the
cheat sentinel: `half = 128`, `check ∈ [129,256]`, so it strictly beats
every 8-bit difficulty — cheat mode finds every detectable trap/door.
Cursor law (`:1382–1390`): an _invisible_ door under the cursor nulls
`overMe` (no fall-through to infopoints/containers below — same swallow we
port in `hoverTarget`), so `TryDetectSecret` via the cheat key is
effectively **dead upstream**: a hidden door is never `overDoor`, and a
found one bails at `Door.cpp:286`. Only the `DetectTrap` leg does anything
on doors. Ported (round 75) as the web host's Ctrl+D on `pickTarget
(lastMouse)` — our host has no `CheatEnabled` toggle and the debug web host
_is_ the cheat build (deviation, stated in code); a door under the cursor
gets `tryDetectSecret(256, pc.gid)` then `detectTrap(256, …)` with
trigger-stamping on the object.

**`FindTraps` BCS action** (`Actions.cpp:6025–6031`): non-Actor bail, else
`actor->SetModal(Modal::DetectTraps)` — a **pure modal-state setter**, no
detection anywhere in the action, and there is no opcode or other automatic
detector in the tree (`SetTrapDetected` is called only from
`Highlightable.cpp:234`). The modal itself (`Actor::SetModal`
`Actor.cpp:6557–6614`, `Modal::DetectTraps` passes validation as a no-op
case; `ModalSpellSkillCheck` `Actor.cpp:11009–11034` returns false when
`Modified[IE_TRAPS] <= 0` (`:11019–11021`); the `Modal.Spell` re-cast machinery
`SetModalSpell` `:6616–6631` + `ApplyModal` `:8062`, called at `:8038–8039`)
drives a GUI search cursor; the engine ports it
in `core/Scriptable/Actor.js` ([modal states](modal-states.md)). The gameplay
loop upstream is therefore: FindTraps = "enter search mode" cursor state, with
no per-tick detector behind it.

## Disarming — `Highlightable::TryDisarm` (`Highlightable.cpp:270–317`)

- Bail (silent) unless `Trapped && TrapDetected`.
- BG2: `roll = Roll(1, skill/2, 0); skill /= 2;` success iff **strict**
  `skill + roll > TrapRemovalDifficulty`.
- Success: ``trigger_disarmed` (0x56)`, `Trapped = 0`, `DisarmDone`
  (default LIGHTGREY), XP `XP_DISARM` shared, `ResetTargetMode()`, sound
  `DS_DISARMED`.
- **Fail: ``trigger_disarmfailed` (0x5f)`, `DisarmFail` (default LIGHTGREY) and
  the triggers of `TriggerTrap(skill, actorID)` are appended — failing a
  disarm springs the trap on you.**
- 3ED: `skill = GetSkill(IE_TRAPS)`, `roll = Roll(1,20,0)`, INT bonus is added,
  and `trapDC = TrapRemovalDiff/7 + 10`; a zero trained skill forces DC 100.
  The `ROLL6` message is emitted **inside each outcome branch**, after its
  trigger (and after `Trapped=0` on success), before `DisarmDone`/`DisarmFail`
  (`Highlightable.cpp:292–315`).

## Triggering — `Highlightable::TriggerTrap` (`Highlightable.cpp:53–79`)

- Requires `Trapped` and either script slot zero or a validated enter WAV.
- `TrapResets()` (`flags & CONT_RESET`, `Container.h:44`) →
  ``trigger_reset` (0x55)`. Otherwise clear `Trapped`, except for the
  classic `muck` lava trap. Third-edition rules clear it for `muck` too.
- Always: ``trigger_entered` (0x4c)` + ``trigger_traptriggered` (0x87)`.

## 3ED branches and engine verification corrections (2026-11-26)

- **Stored skill values:** lockpicking and classic disarming read the skill
  as signed. Find Traps also passes signed skill to doors and trap checks.
  The illusion branch compares an unsigned skill and an unsigned opposing
  roll (`Highlightable.cpp:182–193,274–293`, `FXOpcodes.cpp:4844–4864,4880–4903,4918–4929`).
- **Bashing:** the C++ local `roll` is `unsigned int`
  (`Highlightable.cpp:138`). Both assignments (:143, :149) therefore convert to
  uint32; the JS port uses `>>> 0` rather than preserving a negative signed
  total. Under 3ED, `roll = Roll(1,20,0) + STR ability bonus`,
  `adjLockDiff = lockDifficulty/6 + 9`, and `ROLL1` reports the unsigned roll.
  A negative pre-conversion total wraps to a large positive value and succeeds
  against an ordinary positive DC; difficulty 100 still always fails.
- **Lockpicking:** 3ED uses `GetSkill(IE_LOCKPICKING)` as the trained-skill gate,
  scales the legacy stat by 7, subtracts the DEX bonus for `ROLL11`, and forces
  failure when the trained skill is zero (`Highlightable.cpp:182–192`).
- **Detection:** 3ED reports `ROLL13` with the INT bonus, divides the displayed
  trap difficulty by 5, but compares `skill * 7` against the full
  `TrapDetectionDiff` (`Highlightable.cpp:225–233`).
- **Feedback identity:** `DisplayMsgAtLocation` takes positional `HCStrings`
  indices, not symbolic names: `LockpickDone=71`, `LockpickFailed=72`,
  `DisarmDone=86`, `DisarmFail=87`, `TrapFound=189`
  (`includes/strrefs.h`; `DisplayMessage.cpp:113–118`). The live port had passed
  names for five Highlightable messages, which resolved to nothing through the
  canonical `DisplayMessage`; those calls now pass the numeric constants.
- **Ordering:** detection runs sound/autopause inside `SetTrapDetected` before
  the detected trigger; pick success resets target mode before its message;
  disarm queues its outcome trigger before branch-local 3ED roll feedback.
  These orders are pinned with the real `DisplayMessage` resolver in
  `batch63-highlightable.test.js`.

## Walk-triggered traps — `InfoPoint::Entered` (`InfoPoint.cpp:151–211`)

The ST_PROXIMITY (type 1) trap-region arm, run each map tick after movement
(`Map`'s `#updateInfoPoints`, `Map.js:1125`). For each trap region whose polygon (or bbox
for the small clickable-radius regions) contains the actor:

- `IF_INTRAP` already set → skip (`:191`, prevents re-triggering while inside).
- the actor is disarming this very trap (`disarmingTrap == region.globalId`) →
  skip (`:196`, allow entering to disarm).
- `(Flags & TRAP_NPC) ^ IsInExtendedParty` (`:201`, verbatim bitwise XOR): a
  normal trap fires for extended-party actors; a `TRAP_NPC` (64) trap fires for
  everyone. `IsInExtendedParty` = EA ≤ FAMILIAR(3) || InParty.
- `TriggerTrap(0, globalID)` (`:205`); the triggers land on the region's
  scriptable (the BCS script fires the trap spell — the damage is script-driven).
- `IF_INTRAP` is set on a spring and cleared once the actor leaves every trap
  region.

The engine clears the latch at the start of actor-state bookkeeping when the specific
latched region lacks a polygon or the actor has left that polygon
(`Actor.cpp:7877–7881`, `Map.cpp:3386–3397`). It allows the authored use-point
distance fallback for proximity regions and sends `harmlessentered` when
the region is unarmed (`InfoPoint.cpp:131–149,171–184`). Armed payloads remain
script-driven. Releasing an actor's current action clears the disarming ID
to unsigned −1 (`Actor.cpp:11574–11578`).

## Opening — `UseContainer` tail (`GameScript/Actions.cpp:5820–5862`)

- Reach precondition (`PersonalDistance(Scriptable*, Scriptable*)`,
  `Core.cpp:84–97`, counting both feet circles / caller `MoveNearerTo`), then
  `Container::TryUnlock(actor)`
  (`Container.cpp:168–173`): **not locked → true**; locked →
  `Highlightable::TryUnlock(actor, false)` (`Highlightable.cpp:81–132`).
- `Highlightable::TryUnlock`: empty `KeyResRef` → false; a party actor searches
  every party member's inventory (`HasItemCore`), while a non-party actor checks
  only their own. **Container calls it with `removeKey = false` → the key is
  never consumed**, and no path clears `CONT_LOCKED` — a key-unlocked container
  stays locked to bashes/picks (law, not bug). No holder → `false` → caller
  shows `ContLocked` (`FT_MISC`) and aborts. Containers and doors share the
  live-inventory lookup, including case-insensitive resrefs and the
  party-member rule. The general `removeKey=true` path checks bags when the
  direct inventory removal returns `-1` (`Highlightable.cpp:110–127`).
- Unlocked: `Trapped ? `trigger_opened`(0x52) :`trigger_harmlessopened`
(0x9d)` (`Scriptable.h:173–174`), then `TriggerTrap(0, globalID)`, then
  `SetCurrentContainer` (trade window).

## Pickpocket — `Actions.cpp:4647–4789` (Pickpockets action)

- The action approaches until the actor-to-actor personal distance is at most
  10 (`Actions.cpp:4661–4671`). `Core.cpp:84–97` subtracts both feet circles.
- Three flags, and the prose that named only the first two was incomplete:
  `turnHostile` starts as `HasFeature(STEAL_IS_ATTACK)` — **true for BG2**
  (`globals.h:88`) — `reportFailure` starts as `HasFeedback(FT_MISC)` (both
  `static` locals, so the defaults are computed once per process), and
  `breakInvisibility` starts `true`. **`ppbehave.2da` then overrides all
  three on every call** (`Actions.cpp:4676–4681`): row `TURN_HOSTILE` col
  `VALUE` replaces `turnHostile`, `REPORT_FAILURE` is **ANDed** into
  `reportFailure` (`reportFailure &= …`), and `BREAK_INVISIBILITY` replaces
  `breakInvisibility` — which is what decides the `SetModal(None)` +
  `CureInvisibility` pair in the failure branch (`:4730–4733`). A profile
  shipping no `ppbehave` keeps the feature/feedback defaults.
  [The pickpocket file](../../../tests/characters/thieving.pickpocket.test.js)
  pins both the fallback and the override.
- `IE_EA > 200` aborts **before any roll**: `PickpocketEvil`
  (gated `reportFailure`).
- `RandomNumValue` is the shared draw from the most recent script update
  (`GameScript.cpp:1874`); `if ((RandomNumValue & 3) || victim.gold <= 0) slot =
FindStealableItem(victim)`. `FindStealableItem`
  (`Inventory.cpp:2094–2118`, `#define ITM_STEALING 0x442`): start
  `Roll(1, slotcnt, -1)`, direction `start&1 ? 1 : -1`, skip empty /
  non-container slots / equipped+shield slots / items whose
  `(flags & 0x442) != IE_INV_ITEM_MOVABLE (0x400)`.
- BG2 reads both pickpocket skills as signed. IWD2 reads its opposing target
  level as signed (`Actions.cpp:4701–4726`).
- BG2 skill: `tgt = victim.GetStat(IE_PICKPOCKET)`; `tgt != 255` →
  `skill = own - tgt + LuckyRoll(1, 100, 0)`, else `skill = 0`
  (victim unarmed in stealing). GemRB fails below DC 50 or uses an authored
  slot DC from `SLTSTEAL.2DA` when available. Its source describes the
  classic executable as comparing the skill difference against zero without
  the additional roll (`Actions.cpp:4718–4730`).
- Fail: `PickpocketFail` (gated `reportFailure`), then the split at
  `:4734–4738` — `turnHostile && !HAS_EE_EFFECTS` →
  `victim->AttackedBy(ours)` (victim turns hostile, **no trigger**: the BG2
  classic path), otherwise `trigger_pickpocketfailed` (0x5d) on the victim.
  The trigger is therefore not "EE-only": a classic profile whose
  `ppbehave.2da` sets `TURN_HOSTILE` to 0 takes it too.
- Success: steal `item` at slot; **gold quirk** — the gold branch is gated
  `if (ret == MIC::NoItem)` (`:4754`) and `ret` stays `NoItem` after a
  successful item steal, so gold **always** rolls afterwards:
  `money = (RandomNumValue % victim.gold) + 1`; `!money` →
  `PickpocketNone` (gated) and **return — no `PickedPocket` verbal, no XP —
  even after stealing an item from a goldless victim** (`:4757–4764`).
  Else `victim.gold -= money`, stolen amount reported.
- Then (only if gold rolled): `PickpocketDone` — gated by a **live**
  `core->HasFeedback(FT_MISC)` (`:4778`), _not_ by the cached `reportFailure`,
  so `ppbehave.2da`'s `REPORT_FAILURE` cannot suppress it — verbal
  `PickedPocket` ungated `DS_CONSOLE`, XP
  `GetXPBonus(XP_PICKPOCKET, victim level)` shared — `XP_PICKPOCKET` is 3
  (`Scriptable.h:101`), a row index, not one of the `SX_*` share flags
  (`Game.h:38–40`). **Demo: XPBONUS.2DA has no
  PICKPOCKET row → 0 XP.** When the thief's pack is full the item or gold
  drops at the thief's feet and a party thief receives inventory-full feedback.

## How the Pick-mode cursor reaches the pointer — the chain that arms the whole flow

The law above is invisible unless this chain is intact, because the mode never sets a
CSS/browser cursor — upstream draws the cursor sprite itself:

1. `Interface::EnterGameWorld` attaches the GameControl **as a subview of the game
   window**: `gamewin->AddSubviewInFrontOfView(gc)` then `SetDisabled(false)`,
   `SetVisible(true)`, `Focus()` (`Interface.cpp:878–882`); it is detached and deleted on
   world exit (`Interface.cpp:832`).
2. `WindowManager::NextEventWindow` walks the window list and, when nothing else is under
   the pointer, returns the game window ("we made it though with no takers… send it to the
   game win", `WindowManager.cpp:394–397`); `DispatchEvent` then records it as the hovered
   window (`:457–461`). Over the world `hoverWin` **is** the game window.
3. `WindowManager::DrawCursor` tries, in order: `gameWin->View::Cursor()` — a _qualified_
   call, deliberately bypassing `Window::Cursor()` so only the game window's own override
   (drag art, `Interface.cpp:3138,3155`) trumps everything — then `hoverWin->Cursor()`,
   then the `CursorMouseUp`/`CursorMouseDown` statics (`:503–517`).
4. `Window::Cursor()` (`Window.cpp:234–245`) returns drag art, else its own
   `View::Cursor()` (`View.h:253`, the `cursor` field — null on the game window), else
   **`hoverView->Cursor()`** — and the hovered view is the GameControl subview from step 1.
5. `GameControl::Cursor()` (`GameControl.cpp:1284–1295`) maps `lastCursor & ~IE_CURSOR_GRAY`
   (plus 1 while a button is held) to `core->Cursors[idx]`. `lastCursor` is the value
   `UpdateCursor` chose from the mode and the hovered target (`:1349–1487`; the Pick branch
   at `:1479–1485`, with the door/container overrides from `Door::GetCursor`
   (`Door.cpp:327–341`: trap → `IE_CURSOR_TRAP`, locked → `IE_CURSOR_LOCK`) and
   `Container::GetCursor` (`Container.cpp:64–78`: trap → `IE_CURSOR_TRAP`, locked →
   `IE_CURSOR_LOCK2`, pickable-but-nothing-to-take → `IE_CURSOR_STEALTH | IE_CURSOR_GRAY`).
6. The grey half of that value is what paints the "not a legal target" look:
   `Window::IsDisabledCursor()` (`Window.cpp:247–253`) ORs in
   `GameControl::IsDisabledCursor()` (`GameControl.cpp:1492–1499`), and `DrawCursor`
   responds with `BlitGameSprite(cur, pos, GREY | BLENDED, ColorGray)`.

`SetTargetMode` installs the _same_ sprite on the portrait window too
(`GameControl.cpp:2652–2658` → `GetTargetActionCursor` → `IE_CURSOR_PICK`), so the mode is
legible while the pointer sits over the party sheet; the two paths are independent and both
are required. The mode can also be entered without a button press: with no target mode
active and an actor under the pointer, the click arms the mode the hover cursor
already shows — talk, attack, cast, defend or pick (`:2279–2299`).

**Port status.** The law is ported and pinned — `updateCursor()` with its Pick branch,
`Door#getCursor` (`core/Scriptable/Door.js:220`), `Container#getCursor` (`core/Scriptable/Container.js:121`),
`getTargetActionCursor` + the `PORTWIN` install (`setTargetMode`), `tryToPick`/`tryToDisarm`
dispatch, and `WindowManager#drawCursor`'s three-step priority with the `GREY|BLENDED`
path (r1058). **Two links are still missing on the host side**: `GameControl` is not a
`View` subclass in this port and nothing performs the `Interface.cpp:879` attach, so
`Window#cursor()`/`#isDisabledCursor()` can never reach it and the world still shows the
default arrow instead of the pick/lock/trap/greyed cursor; and the mode cannot be armed from
the mouse — the CHUI action bar is composited by the HUD canvas (`apps/game/main.js:924`,
`bottomPane = hudCanvas` at `:1606`, refreshed as `updateActionBar` at `:1513`) but the host
routes no pointer events into the window manager, while the
interactive bar is the DOM one (`ui/gameui.jsx:968+`), which implements quick weapons, items
and spells only — no Thieving button. Wiring those two is the increment that makes thieving
playable, and it belongs with moving the GUI onto the engine's own surface rather than
patching the DOM.

## Shop theft — `GUISTORE.py:537–632,1041–1051,1584–1641`

Open a merchant that offers Steal and choose the Steal service in the
bottom toolbar. The authored window shows stock on the left and the
selected portrait's backpack on the right. Choose one item, then press
Steal. Right-click a row for item information. An empty backpack slot is
required, and stock cannot be selected without a positive base Pick Pockets
score (`GemRB_IsValidStoreItem`, `GUIScript.cpp:7206`; the gate is `:7249–7250`,
`if (actor->GetBase(IE_PICKPOCKET) <= 0) ret &= ~StoreActionFlags::Steal`).

The action rolls `1d100 + store StealFailure` against modified Pick Pockets.
The skill must strictly beat the roll. Success moves one copy and marks it
stolen. Failure applies `StealFailed` and closes the merchant
(`GUIScript.cpp:11996–12031`).

The skill is read with `GemRB.GetPlayerStat (pc, IE_PICKPOCKET)`
(`GUISTORE.py:1591`), and that binding reports anything **above** `0x8000'0000`
as its signed form (`int64_t StatValue` → `int32_t`, `GUIScript.cpp:6133–6136`;
exactly `0x8000'0000` stays unsigned, and `0`/a positive skill is untouched).
A pickpocket stat that wrapped negative — a `0x5C` "Pick Pockets Modifier" of
−12 on skill 5 stores `0xFFFFFFF9` — is therefore **−7** for the comparison, so
the store's `1d100` catches it. The port's `pickpocket` seam must be
`getPlayerStat`, never the raw stat read (THF34-1, fixed r2127): reading the
dword as 4 294 967 289 stole every time.

## XP + tables

- `XP_*` enum (`Scriptable.h:97–101`): `XP_LOCKPICK=0 XP_DISARM=1
XP_LEARNSPELL=2 XP_PICKPOCKET=3` (`XP_PICKPOCKET` is a GemRB extension).
- `GetXPBonus` (`GameData.cpp:1019–1038`): a level past the table width is
  clamped to the last column (`:1033–1035`); a row the table lacks (the demo's
  `PICKPOCKET`) reads the 2DA default 0; a missing table latches `ignore`
  (`:1021–1030`).
- `ShareXP` (`Game.cpp:1228–1271`): `SX_CR` converts the argument through
  `GetXPFromCR` (`:1232–1234`), `SX_DIVIDE` divides by the living party
  (`:1236–1241`), a **zero** share returns without awarding (`:1246–1248`) while a
  negative one is awarded as a loss (`:1253–1255`; [the progression test](../../../tests/characters/progression.test.js)
  pins the −1001 case), and
  the dead are skipped when the share is handed out (`:1266–1268`).
- Demo XPBONUS.2DA: 3 rows; PICK_LOCK L1=250 (L6–10=400, L11–15=950,
  L16–30=1550); DISARM_TRAP L1=**1000**; LEARN_SPELL unused here.
- `STRINGS.2DA` is POSITIONAL by `HCStrings` index (`DisplayMessage.cpp:45–74,
113–121`; enum `includes/strrefs.h:21–224`, values counted from `Scattered = 0`):
  `DoorLocked` 2, `ContLocked` 4, `DoorNotPickable` 67, `ContNotpickable` 68 (the
  enum's own spelling: capital N, lowercase p), `LockpickDone` 71,
  `LockpickFailed` 72, `PickpocketDone` 79, `PickpocketNone` 80,
  `PickpocketFail` 81, `PickpocketEvil` 82, `PickpocketArmor` 83,
  `DisarmDone` 86, `DisarmFail` 87, `DoorBashDone` 88, `DoorBashFail` 89,
  `ContBashDone` 90, `ContBashFail` 91, `InventoryFull` 110,
  `PickpocketInventoryFull` 185, `TrapFound` 189. There is no `HCStrings.None`,
  `.Fail`, `.BashDone` or bare `.NotPickable` — those names never existed, and
  [the strings test](../../../tests/characters/thieving.strings.test.js) pins the
  twenty literals above, the enum's contiguous 0–200 block and the absence of the
  old names. The TLK numbers a shipped `strings.2da` maps these indices to are
  **not** pinned: reading them needs a mounted game plus `TableMgr`, which no docs
  test builds, so the fourteen-number "demo map" this bullet used to print is
  gone — it did not cover the eighteen indices it claimed to.

## Equip-slot layout (FindStealableItem skip set)

`SLOTTYPE.2DA` demo header `SLOTTYPE,ID,RESREF,TOOLTIP,EFFECT,FLAGS,SAVEORDER`
— **EFFECT is column 4** (the round-31 sketch said 6; real-disc test caught
it). GemRB `SLOT_EFFECT_FIST=2 LEFT=6 MELEE=4` (`Interface.h:222/226`),
the stealable check is `QuerySlotFlags(slot) & 1` (`Inventory.cpp:2107` calls
that "bit 1"; the mask is the value 1, not 2). BG2 demo layout:
fist slot 10, left/shield 9, melee base 38; `GetEquippedSlot()` =
`IW_NO_EQUIPPED (1000, Inventory.h:62)` in the slot → fist.

The retired sim's thieving host seam (synthetic PC stats and stand-in slot
lookups) is [archived](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/thieving-sim-host-seam.md); the engine reads
the CRE skill stats and its own `Inventory`.

## Thieving-skill dex/race bonuses (ported round 294)

The 3ed `GetSkill` (`Actor.cpp:10397–10419`) answers through `skillsta.2da`,
built at init (`:2167–2190`): column 0 maps a stat to a skill row
(`stat2skill`, `:73`, a `std::map`, so a miss reads row **zero**, `:10401`). A
skill index past the loaded rows returns `-1` (`:10403`); otherwise the stat is
widened from `ieDword` into an int64 (`:10404`), the training gate is
`base > 0 || skillstats[skill][2]` (`:10410`) — an untrained gated skill answers
0 — the ability column is added unless it is `IE_DEX` (`:10411–10412`; DEX is
applied by `GetSkillBonus` instead), and a negative intermediate is floored at
zero (`:10417`). `GetSkillStat` (`:10391–10395`) returns just the stat column,
`-1` past the rows.

`RefreshPCStats` (Actor.cpp:3128–3143) adjusts each thieving skill by
`GetSkillBonus(col)`:

| col | skill           | stat                    |
| --- | --------------- | ----------------------- |
| 1   | pick pockets    | IE_PICKPOCKET(29)       |
| 2   | open locks      | IE_LOCKPICKING(26)      |
| 3   | find traps      | IE_TRAPS(28)            |
| 4   | move silently   | IE_STEALTH(27)          |
| 5   | hide in shadows | IE_HIDEINSHADOWS(135)   |
| 6   | detect illusion | IE_DETECTILLUSIONS(136) |
| 7   | set traps       | IE_SETTRAPS(137)        |

Columns 1, 2, 4 and 5 always apply; 3, 6 and 7 sit behind `!third` (`:3137–3141`)
— IWD2 governs find-traps and detect-illusion with INT and has no set-traps
skill.

`GetSkillBonus` (`Actor.cpp:11320–11351`) needs a non-empty `skilldex`
(`:11322`) and then sums two rows: the race row keyed by `GetSubRace()`
(`:11325`; `:11306–11316` — `IE_RACE` on BG2, the 3ed `race<<16|subrace` mangle
is dead there) and the DEX row keyed by `Modified[IE_DEX]` (`:11339`). Each
lookup is skipped when the first row is narrower than `col` (`:11329`, `:11342`),
and a missing key contributes nothing. A tiefling (`IE_RACE == 153`) gets a
hardcoded +20 pickpocket, off-3ed only (`:3132–3133`). The block is PC-only (the
`RefreshPCStats` `HasPlayerClass` gate). The skillrac/skilldex tables are retail
data — injected via `services.skillrac` / `services.skilldex` (`boot.js:4749`, read at
`Actor.js:7464`; arrays of rows, row[0] =
race/dex key). Pinned engine-side by `actor-refresh-pcstats.test.js` and
`r1543-actor-skill-feat-cluster.test.js`, page-side by
`thieving.skills.test.js`.

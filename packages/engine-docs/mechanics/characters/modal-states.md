# Modal ability state machine

[Executable tests](../../test/characters/modal-states.test.js) · [Enter/leave side effects](../../test/characters/modal-states.feedback.test.js) · [Turn undead](../../test/characters/modal-states.turn.test.js) · [Condition states](conditions.md) · [Stat modifiers](stat-modifiers.md)

Oracle: `core/Scriptable/Actor.cpp` (`SetModal` :6557–6614, `SetModalSpell`
:6616–6631), `core/Scriptable/Actor.h` (Modal enum :50–59, the live
`ModalState` struct :292–299 behind the `ModalState Modal` member :488, and the
`ModalStatesStruct` modal.2da row :282–290),
`plugins/FXOpcodes/FXOpcodes.cpp` (`fx_modal_movement_check` :8643, op 0x16b).
Status: **state machine ported round 279; SetModalSpell + the modal.2da table
ported round 280; ModalSpellSkillCheck + CheckSilenced ported round 281;
UpdateModalState + ApplyModal ported round 282; wired into the map tick round
283; TryToHide + SeeAnyOne + HideFailed + DisableButton ported round 284; turn
undead r288–289; LingeringSong r290** — the modal-ability layer (bard song / detect traps / stealth / turn undead /
shaman dance) is ported to `packages/engine/src/core/Scriptable/Actor.js`; see
§ Port. The first port lived in the retired `packages/sim`.

## The Modal enum (Actor.h:50–59)

| Value | Name        |
| ----- | ----------- |
| 0     | None        |
| 1     | BattleSong  |
| 2     | DetectTraps |
| 3     | Stealth     |
| 4     | TurnUndead  |
| 5     | ShamanDance |

The texts for the beginning and the end of an action are numbers in `modal.2da`. GemRB's table for BG1:EE has those of
BG2, so a thief who looked for traps said "Thanks, Kava."; the port vendors the game's own (BGEE-MODAL-1).

## SetModal law (Actor.cpp:6557–6614)

1. **Validate** (:6559–6574): the switch accepts only the six enum values;
   default → return (no-op).
2. **On a state change** (:6576–6586): `Modal.FirstApply = true`; if the new
   state is None, find the `ModalStateCheck` effect (op 363) and
   `RemoveAllEffects(fx->SourceRef)` — drop the whole source spell's effects. The
   argument is a **ResRef**, so upstream's `RemoveAllEffects(const ResRef&)`
   overload runs (`EffectQueue.cpp:1421–1470`), not the opcode one: the port
   calls `removeAllEffectsBySource`, and a [chapter test](../../test/characters/modal-states.test.js)
   pins that leaving the modal expires the `ModalStateCheck` effect and every
   other effect the same spell applied. Until 2026-12-13 the port passed the
   resref to the opcode overload, which resolved it to −1 and removed nothing;
   the limb was silent because a wrong symbol and an absent effect look the same.
3. **LingeringSong** (:6588–6591): leaving BattleSong with the LingeringSong feat
   sets `Modal.LingeringSpell = Modal.Spell`, `LingeringCount = 2`.
4. **Selected actor** (:6593–6610): the leaving message is printed only while a
   modal was on _and_ `HasFeedback(FT_MISC)` (:6595–6598), as a personalized
   strref with `SOUND|SPEECH`; the action-bar refresh is
   `EF_ACTION` iff `State != newstate || newstate != None` (:6601–6603) — so
   entering refreshes even on a forced same-state call, and a no-op leave from
   None does not. Then the **toggle law** — same state twice with `!force` →
   None, otherwise the new state.
5. **Not selected** (:6612): always set the new state (no toggle).

`SetModalSpell` (:6616–6631) resolves the modal spell: an explicit spell wins;
else BattleSong uses the actor's BardSong, otherwise `ModalStates[state].spell`.

## Port

`packages/engine/src/core/Scriptable/Actor.js` ports each upstream method at its
own name: `setModal` (`Actor.cpp:6557–6614`), `setModalSpell` (`:6616–6631`),
`updateModalState` and `applyModal` (the per-tick processing and the aoe-spell
routing), `modalSpellSkillCheck`, `checkSilenced`, `tryToHide`, `seeAnyOne` and
`hideFailed`. Selection and the action-bar refresh go through `isSelected` and
the engine's event flags, not host seams. Tests: `r1482-setmodal.test.js`,
`r1555-actor-modal-cluster.test.js`, `r1564-actor-trytohide.test.js`,
`r1586-actor-hibernate-modal.test.js` and `r1587-actor-copyself-modalcheck.test.js`.
The retired sim's port notes, deviations and tests are
[archived](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/modal-states-sim-port.md).

What the [executable test](../../test/characters/modal-states.test.js) pins:
the validate/toggle pair (only the selected actor toggles, `force` defaults to
true), the LingeringSong copy (spell + count 2), `SetModalSpell`'s
explicit→BardSong→`modal.2da` order and its out-of-range reset,
`ModalSpellSkillCheck`'s one-gate-per-state table, `UpdateModalState`'s
once-per-tick / once-per-round ordering (including that `STATE_DISABLED` does
_not_ block a round, upstream's own comment), the lingering song burning before
the state check, and the TryToHide fumble, the seen-button disable and the
light-scaled chance — including the wrap above. The
[enter/leave sibling](../../test/characters/modal-states.feedback.test.js)
pins the part a bare actor cannot show: the `FT_MISC` gate on the leaving
string (a personalized strref with `SOUND|SPEECH`), `EF_ACTION`'s exact
condition — a same-state forced call refreshes the bar, `None → None` does not
— and `UpdateModalState`'s two messages: `FirstApply` speaks once, and
`IsInExtendedParty()` plus `FT_MISC` gate both the entering and the failed
string (:8044, :8049).

## Modal processing law (dug round 280 — UpdateModalState + ApplyModal ported round 282)

The per-tick layer that turns the state machine into behavior. Three functions:

### UpdateModalState (Actor.cpp:7975–8060)

Called each tick with gameTime. Order:

1. `LastApplyTime == gameTime` → return (once per tick, :7977).
2. `roundFraction = (gameTime - LastApplyTime) % GetAdjustedTime(attack_round_size)`
   (:7982) — the combat round boundary.
3. AUTOSEARCH_HIDDEN (iwd2/3ed) → ApplySpell("detect") each second (:7987–7989) —
   dead on BG2.
4. The StopAttack hack (:7995–8005): if LastTarget + lastAttack stale and the
   target is dead/gone/walking-away, StopAttack; clear lastAttack.
5. `State == None && !LingeringCount` → return (:8007).
6. On `roundFraction == 0` (round start, :8015):
   - LingeringCount + LingeringSpell → decrement + ApplyModal(LingeringSpell)
     (:8017–8020).
   - State == None → return (:8021).
   - Immobile() or state & (CONFUSED|DEAD|HELPLESS|PANIC|BERSERK|SLEEP) → return
     (:8027) — note: NOT DISABLED/FROZEN/PETRIFIED (upstream quirk).
   - LastApplyTime = gameTime (:8032).
   - Modal.Spell empty → warn + set "*"; else if not star →
     ModalSpellSkillCheck() ? ApplyModal(Modal.Spell) + entering feedback
     (repeat_msg || FirstApply, then FirstApply=false) : failed feedback +
     State=None (:8034–8054). Both messages sit behind the same two gates as the
     leaving one — `IsInExtendedParty()` and `HasFeedback(FT_MISC)` (:8044
     entering, :8049 failed) — so an NPC modal and a player who turned the
     message channel off print neither.
   - ResetPartyCommentTimes() (:8058) — the r278 resetCommentTime per PC.

### ApplyModal (Actor.cpp:8062+)

`aoe = ModalStates[State].aoe_spell`: 1 → ApplySpellPoint at Pos; 2 → ApplySpell
to each actor in visualRange/2 (iwd2 songs) found with
`GA_NO_LOS|GA_NO_DEAD|GA_NO_UNSCHEDULED` (:8071); else (0) → ApplySpell on
self.

### ModalSpellSkillCheck (Actor.cpp:11009–11034)

| State        | Check                                             |
| ------------ | ------------------------------------------------- |
| BattleSong   | GetBardLevel() && !CheckSilenced() (silenced msg) |
| DetectTraps  | Modified[IE_TRAPS] (28) > 0                       |
| TurnUndead   | Modified[IE_TURNUNDEADLEVEL] (55) > 0             |
| Stealth      | TryToHide() (the hide-in-shadows skill check)     |
| ShamanDance  | true                                              |
| None/default | false                                             |

## Stealth roll arithmetic

The initial hide check stores its armor-adjusted roll as unsigned.
When the rules average Hide in Shadows and Stealth, the sum wraps
before division by two. IWD2's extra light penalty uses an unsigned
product before dividing by 10,000, and the final chance and
incremented roll remain unsigned
(`Actor.cpp:11112–11133,11143–11166`, `Actor.h:448–449`).

IWD2's continuing stealth check narrows each observer's level,
Wisdom, and Search sum to signed int. It adds that DC to the unsigned
roll and compares the resulting unsigned total with the unsigned
skill. The failure message receives the roll and skill as signed
ints (`Actor.cpp:11036–11058,11181–11231`).

## TryToHide law (dug round 283 — ported round 284)

`Actor::TryToHide` (Actor.cpp:11099–11168) — the Stealth modal's skill check.
BG2 (non-3ed) path:

1. `IE_DISABLEDBUTTON & (1 << ACT_STEALTH)` → HideFailed, return false (:11101).
2. continuation = `IE_STATE_ID & stateInvisible`; the 3ed continuation branch
   (TryToHideIWD2, :11171) is dead on BG2 (:11107–11110).
3. `roll = LuckyRoll(1, 100, GetArmorSkillPenalty(0))` (:11116); **critical
   failure** roll == 1 → HideFailed, return false (:11118).
4. `seen = SeeAnyOne(true, true)` (:11126) — an enemy sees the hider.
5. `skill = GetStat(IE_STEALTH)` (BG2; the HAS_HIDE_IN_SHADOWS average of
   IE_HIDEINSHADOWS+IE_STEALTH is EE-only, :11129–11133).
6. shadowdancer hide-in-plain-sight: `GetThiefLevel() && (BaseStats[IE_KIT] & 0xFFFFBFFF)==0x21`
   (:11136); if seen && !shadow → HideFailed(reason 1) (:11137).
7. lightness = `GetCurrentArea()->GetLightLevel(Pos)` (0–100, :11143);
   `light_diff = (lightness - ref_lightness)*100/(100-ref_lightness)/2`;
   `chance = (100 - light_diff)*skill/100` (:11146–11147). `light_diff` is signed
   since upstream `a8370210f`: with skill 25 the chance is 34 in pitch darkness,
   25 at `ref_lightness` (43, `Actor.cpp:53`) and 21 at 60. Before, a spot darker than
   43 wrapped around, and hiding there never failed (HIDEDARK-1).
8. `roll > chance` → HideFailed(reason 0, skill, roll), return false (:11158).
9. success: `VerbalConstant(Verbal::Hide)` if not continuation (:11162), return true.

Dependencies to port first: `SeeAnyOne` (:11067, enemy visibility/detection),
`GetLightLevel` (the area lightmap), `HideFailed` (:11036 — applies a 1-round
fx_disable_button ACT_STEALTH effect), IE_STEALTH stat, the kit check.
`ref_lightness` is a GemRB constant. The 3ed branches (crelight table, d20 roll,
TryToHideIWD2) are dead on BG2.

**BG2 simplification (dug round 283):** `GetArmorSkillPenalty`'s three-argument body
opens with `if (!third) return 0;` (Actor.cpp:11380–11382; the one-argument
entry at :11371–11375 only delegates) — on BG2 the armor check penalty is
**always 0**, so step 3's roll is just `LuckyRoll(1, 100, 0)`. No armor-penalty
port is needed for BG2 (the whole armor/shield weight-class feat machinery is
3ed-only).

### The 3e branch is a different formula, not a different constant

On a 3e game (`this.third`, IWD2) `TryToHide` replaces step 7 outright
(`Actor.cpp:11149–11156`, port `Actor.js:10566–10576`, pinned by
`packages/engine/test/r1564-actor-trytohide.test.js`):

```
hideMod = crelight.2da LIGHTMOD for the race            // 0–100, QueryFieldSigned
chance  = skill - (lightness * hideMod * skill) / 10000 + 10
skill   = chance                                        // upstream improves feedback in place
roll    = roll + 1
```

Three things make it behave unlike the BG2 arm above it. The light term
**multiplies** the skill instead of subtracting a light differential, so a bright
cell costs a percentage of the skill rather than a flat slice. The result gains
**`+ 10`** — the port's `(skill - lightPenalty + 10) >>> 0`. And every term is
`ieDword`, so `lightness * hideMod * skill` wraps as unsigned before the `/ 10000`
removes it; the port reproduces the wrap with `Math.imul(...) >>> 0` and cites it
(`Actor.js:10593`). Nothing here is shared with the BG2 arm — `light_diff` is not
computed, `ref_lightness` (43) is not used, and the `roll` increment means the
critical-failure test at step 3 no longer bisects the same window. `crelight` is
loaded non-silently (`:11167–11168`), so a 3e game without the table asserts
upstream and gets a logged miss here (rule 12).

## Turn undead resolution (ported round 288)

The level turned at is `level + 1 - TURNLEVEL` of each class (`Actor.cpp:10486–10492`).
Port deviation (rule 25; PALTURN-1): in the Enhanced Editions a paladin's `TURNLEVEL` is 3, not the 5 of
GemRB's own `clskills.2da`. The game's class text (string 9558) and its manual both say "as a Cleric two
levels lower, starting at level 3"; 5 made it four levels lower, from level 5.

The TURN modal spell's effect. `fxTurnUndead` (op 0x6e, `plugins/FXOpcodes/handlers.js`) ports
FXOpcodes.cpp:3683 — in BG2 the effect is `0x6e RetreatFrom2` (the PST opcode
reused for turning; the `0x118 TurnUndead` name is ForceSurgeModifier in BG2's
effects.ids, the round-267 numbering quirk). The IE_NOTURNABLE (187) + self-target
gate (:3685); Parameter1 overrides the turn level, else the caster's
IE_TURNUNDEADLEVEL (:3688–3695).

`Actor.turn(cleric, turnlevel)` ports `Actor::Turn`
(Actor.cpp:5387–5453):

- turnlevel 0 / dead cleric / cleric invisible to the target → return (the
  `!turnlevel` guard at :5394, then `CanSee(cleric, this, true, GA_NO_DEAD)` at
  :5399).
- evilcleric = `GameScript::ID_Alignment(cleric, AL_EVIL)` at :5404–5405 — the `IE_ALIGNMENT`
  law/chaos and good/evil nibbles, **not** an EA cutoff (`ID_Allegiance` is the EA test;
  `core/GameScript/Objects.cpp:1204–1216`); level = target level (:5408);
  turnlevel += RAND(0,3) (:5409).
- non-undead (GENERAL ≠ GEN_UNDEAD=4): only a **target** with a paladin level
  can be turned, and only by an evil cleric — `level = GetPaladinLevel()` runs on
  the target (:5413) and `if (!(evilcleric && level)) return;` follows (:5414);
  at/above that level + TURN_DEATH_LVL_MOD → panic (:5412–5426) — the **death**
  margin is this branch's panic threshold; TURN_PANIC_LVL_MOD is never read for a
  non-undead. The turn test pins both halves: a non-undead with no paladin level
  is never touched, and a paladin only panics under an evil cleric.
- undead: AddTrigger(TRIGGER_TURNEDBY=0x8); at/above level + TURN_DEATH_LVL_MOD(7)
  → an evil cleric controls (control_creature op 241, the charm handler, GEN_UNDEAD
  gate + dire-charm Parameter2=3, 10 rounds, :5434–5446 — landed round 289), a good
  cleric destroys (:5448); at/above level + TURN_PANIC_LVL_MOD(3) → panic (:5449–5451).

The death/panic modifiers are miscrule.2da TURN_DEATH_LVL_MOD=7 /
TURN_PANIC_LVL_MOD=3 (unhardcoded/shared). Panic reuses fx_set_panic_state
(op 24, declared `FXOpcodes.cpp:71`, registered as `State:Panic` at `:737`; port
`fxSetPanic`, `handlers.js:3475`, registered at `handlers.js:6351`). ControlCreature (op 241, effects.ids 0xf1)
maps to the same fx_set_charmed_state handler as op 5: `ControlCreature` is
registered at `FXOpcodes.cpp:476` with the comment "same as charm" and
`State:Charmed` at `:720` — the port registers both on `fxSetCharmed`
(`handlers.js:6214–6215`). The engine's `Actor.turn` uses the real `canSee` and `getPaladinLevel`;
`actor-verify.test.js` pins its gates.

[The turn test](../../test/characters/modal-states.turn.test.js) drives
`Actor.turn` on real Actors with a synthetic visible-area map and a stubbed
level, one case per branch: the `!turnlevel` no-op (no trigger at all), the
undead death margin, the evil cleric's `ControlCreature` effect (opcode 241,
`Parameter1` `GEN_UNDEAD`, `Parameter2` 3, `Duration` `round_sec × 10`), the
panic margin, the below-margin silence where only `TRIGGER_TURNEDBY` is written,
and the paladin branch in both alignments plus a paladin with no levels. Every
margin is chosen so all four `RAND(0,3)` values take the same branch, so the
real RNG needs no seeding. What it cannot reach: `fx_turn_undead`'s
`IE_NOTURNABLE`/self-target gate and its `Parameter1` override
(`FXOpcodes.cpp:3685–3696`) are a separate handler, and the visible-area map is a
stub — `CanSee`'s own range/LOS rules are pinned on the script pages, not here.

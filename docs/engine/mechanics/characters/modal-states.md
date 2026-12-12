# Spec: modal ability state machine

Oracle: `core/Scriptable/Actor.cpp` (`SetModal` :6557–6614, `SetModalSpell`
:6616–6631), `core/Scriptable/Actor.h` (Modal enum :50–58, Modal struct :293),
`plugins/FXOpcodes/FXOpcodes.cpp` (`fx_modal_movement_check` :8643, op 0x16b).
Status: **state machine ported round 279; SetModalSpell + the modal.2da table
ported round 280; ModalSpellSkillCheck + CheckSilenced ported round 281;
UpdateModalState + ApplyModal ported round 282; wired into the map tick round
283; TryToHide + SeeAnyOne + HideFailed + DisableButton ported round 284; turn
undead r288–289; LingeringSong r290** — the modal-ability layer (bard song / detect
traps / stealth / turn undead / shaman dance) runs in the sim, including the stealth
hide-in-shadows skill check, turn-undead destroy/control/panic, and the bard-song
lingering. The full feat system (IE_FEATS) is a follow-up (seams stand in).

## The Modal enum (Actor.h:50–58)

| Value | Name        |
| ----- | ----------- |
| 0     | None        |
| 1     | BattleSong  |
| 2     | DetectTraps |
| 3     | Stealth     |
| 4     | TurnUndead  |
| 5     | ShamanDance |

## SetModal law (Actor.cpp:6557–6614)

1. **Validate** (:6559–6574): the switch accepts only the six enum values;
   default → return (no-op).
2. **On a state change** (:6576–6586): `Modal.FirstApply = true`; if the new
   state is None, find the `ModalStateCheck` effect (op 363) and
   `RemoveAllEffects(fx->SourceRef)` — drop the whole source spell's effects.
3. **LingeringSong** (:6588–6591): leaving BattleSong with the LingeringSong feat
   sets `Modal.LingeringSpell = Modal.Spell`, `LingeringCount = 2`.
4. **Selected actor** (:6593–6610): display the leaving message + refresh the
   action bar; the **toggle law** — same state twice with `!force` → None,
   otherwise the new state.
5. **Not selected** (:6612): always set the new state (no toggle).

`SetModalSpell` (:6616–6631) resolves the modal spell: an explicit spell wins;
else BattleSong uses the actor's BardSong, otherwise `ModalStates[state].spell`.

## Port (packages/sim/src/modal.js)

- `MODAL` enum, `OPCODE_MODAL_STATE_CHECK = 363`, `makeModalState()` (the Modal
  struct: state / firstApply / spell / lingeringSpell / lingeringCount).
- `setModal(actor, newstate, {force, selected, game})` ports steps 1, 2, 4, 5.
  The None transition uses the new `EffectQueue.hasEffectByOpcode` +
  `removeAllEffectsBySource` (the latter tombstones live effects by SourceRef,
  EffectQueue.cpp `RemoveAllEffects(const ResRef&)`).
- `selected` is an option (selection is host-side); the leaving message /
  action-bar refresh ride the `onModalChange` host seam.
- **Round 280:** `ensureModalStates(game)` parses the vendored modal.2da
  (ReadModalStates, Actor.cpp:1634–1651) into `game.modalStates` indexed by the
  Modal enum (SPELL / ACTION / STR_ON / STR_OFF / STR_FAIL / AOESPELL /
  REPEAT_MSG). The table ships 5 rows (NONE..TURNUNDEAD); ShamanDance reads the
  "*" default. `setModalSpell(actor, state, spell, game)` ports SetModalSpell
  (:6616–6631): explicit spell wins; out-of-range state resets; BattleSong uses
  `actor.bardSong` when set; else the table row's SPELL. `makeModalState` carries
  `lastApplyTime` (the ModalState struct, Actor.h:292–299).

## Deviations / unported follow-ups

- **LingeringSong feat limb** (:6588–6591): ported round 290 — `HasFeat` reads the
  `actor.lingeringSong` seam (the full IE_FEATS feat system is a follow-up).
- **Per-tick modal processing**: ported rounds 282–283 (updateModalState +
  applyModal, wired into the map tick); the lingering-spell application is included.
- **RemoveAllEffects tail**: implemented and verified (r1282). After live
  source effects are tombstoned, `RemoveAllEffects(const ResRef&)` reads the
  source spell's first extended header and reverses each
  `INSTANT_PERMANENT`/`SPECIAL_UNDO` feature with an unsigned inverted
  `Parameter1` (`EffectQueue.cpp:1421–1470`).
- **IsSelected / display**: host seams (`selected` option, `onModalChange`).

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
     State=None (:8034–8054).
   - ResetPartyCommentTimes() (:8058) — the r278 resetCommentTime per PC.

### ApplyModal (Actor.cpp:8062+)

`aoe = ModalStates[State].aoe_spell`: 1 → ApplySpellPoint at Pos; 2 → ApplySpell
to each actor in visualRange/2 (iwd2 songs); else (0) → ApplySpell on self.

### ModalSpellSkillCheck (Actor.cpp:11009–11034)

| State        | Check                                             |
| ------------ | ------------------------------------------------- |
| BattleSong   | GetBardLevel() && !CheckSilenced() (silenced msg) |
| DetectTraps  | Modified[IE_TRAPS] (28) > 0                       |
| TurnUndead   | Modified[IE_TURNUNDEADLEVEL] (55) > 0             |
| Stealth      | TryToHide() (the hide-in-shadows skill check)     |
| ShamanDance  | true                                              |
| None/default | false                                             |

New stats needed: IE_TRAPS=28, IE_TURNUNDEADLEVEL=55 (ie_stats.h:248/277). The
Stealth limb needs TryToHide (Actor.cpp:11036+ HideFailed / SeeAnyOne), the
BattleSong limb needs GetBardLevel + CheckSilenced. The sim's thieving skill seam
(thievingOf) already reads IE_TRAPS for detect/disarm.

**Port (round 282):** `applyModal(actor, resRef, game)` ports the aoe_spell routing
(1 → at Pos via opts.position, 2 → living actors within visualRange/2, 0 → self);
the spell is read from the hot cache (a cold cache kicks the async load and skips,
the sim's async deviation). `updateModalState(actor, gameTime, game)` ports the
per-tick flow: once-per-tick guard, round-boundary gate, lingering application,
the immobility + blocking-state gate (CONFUSED|DEAD|HELPLESS|PANIC|BERSERK|SLEEP —
not DISABLED/FROZEN/PETRIFIED), the skill-check → apply / failed → None branch,
FirstApply/feedback, and ResetPartyCommentTimes (the r278 resetCommentTime per PC).
Deviations: AUTOSEARCH_HIDDEN (dead on BG2), the StopAttack hack (no
objects.LastTarget/Timers.lastAttack), GetAdjustedTime uses roundSize directly,
feedback rides onModalFeedback. Wiring updateModalState into the map tick is a
follow-up. 9 new pins in modal.test.js (29 total).

**Port (round 281):** `modalSpellSkillCheck(actor, game)` (modal.js) ports the
switch verbatim. Added `STAT.TRAPS=28`, `STAT.TURNUNDEADLEVEL=55`,
`STATE.SILENCED=0x1000`, `STATE.CONFUSED=0x80000000` (stats.js). `checkSilenced`
ports the STATE_SILENCED gate (the SubvocalCasting feat + SS_VOCALIZE spell-state
exemptions are follow-ups). Deviations: GetBardLevel reads the `actor.bardLevel`
seam (the class-level system is unported); the Stealth limb's `tryToHide` is a
follow-up seam (returns false until the hide-in-shadows skill check lands;
overridable via `actor.tryToHide`). The silenced message rides the
`onModalFeedback` host seam.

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

`Actor::TryToHide` (Actor.cpp:11099–11168) — the Stealth modal's skill check (the
`tryToHide` seam currently returns false). BG2 (non-3ed) path:

1. `IE_DISABLEDBUTTON & (1 << ACT_STEALTH)` → HideFailed, return false (:11101).
2. continuation = `IE_STATE_ID & stateInvisible`; the 3ed continuation branch
   (TryToHideIWD2, :11171) is dead on BG2 (:11107–11110).
3. `roll = LuckyRoll(1, 100, GetArmorSkillPenalty(0))` (:11116); **critical
   failure** roll == 1 → HideFailed, return false (:11118).
4. `seen = SeeAnyOne(true, true)` (:11126) — an enemy sees the hider.
5. `skill = GetStat(IE_STEALTH)` (BG2; the HAS_HIDE_IN_SHADOWS average of
   IE_HIDEINSHADOWS+IE_STEALTH is EE-only, :11129–11133).
6. shadowdancer hide-in-plain-sight: `GetThiefLevel() && (IE_KIT & 0xFFFFBFFF)==0x21`
   (:11136); if seen && !shadow → HideFailed(reason 1) (:11137).
7. lightness = `GetCurrentArea()->GetLightLevel(Pos)` (0–100, :11143);
   `light_diff = (lightness - ref_lightness)*100/(100-ref_lightness)/2`;
   `chance = (100 - light_diff)*skill/100` (:11146–11147).
8. `roll > chance` → HideFailed(reason 0, skill, roll), return false (:11158).
9. success: `VerbalConstant(Verbal::Hide)` if not continuation (:11162), return true.

Dependencies to port first: `SeeAnyOne` (:11067, enemy visibility/detection),
`GetLightLevel` (the area lightmap), `HideFailed` (:11036 — applies a 1-round
fx_disable_button ACT_STEALTH effect), IE_STEALTH stat, the kit check.
`ref_lightness` is a GemRB constant. The 3ed branches (crelight table, d20 roll,
TryToHideIWD2) are dead on BG2.

**BG2 simplification (dug round 283):** `GetArmorSkillPenalty` (Actor.cpp:11371)
opens with `if (!third) return 0;` (:11382) — on BG2 the armor check penalty is
**always 0**, so step 3's roll is just `LuckyRoll(1, 100, 0)`. No armor-penalty
port is needed for BG2 (the whole armor/shield weight-class feat machinery is
3ed-only).

**Port (round 284):** `tryToHide(actor, game)` (modal.js) ports the BG2 path
verbatim (the `actor.tryToHide` host override still wins). `seeAnyOne(actor,
enemy, seenby, game)` ports the detection with the ValidTarget EA filter
(GA_NO_ALLY/ENEMY/NEUTRAL, Actor.cpp:6264–6275); GA_NO_UNSCHEDULED is unported
(no schedule system). `hideFailed(actor, game)` applies a 1-round DisableButton
(op 144, ACT_STEALTH) effect — `fxDisableButton` (spells.js) ports
FXOpcodes.cpp:4669 (STAT_BIT_OR IE_DISABLEDBUTTON). New constants: STAT.STEALTH=27
/ DISABLEDBUTTON=204 / KIT=152, ACT_STEALTH=0, EA.CONTROLLABLE=15. Deviations:
GetLightLevel reads the `map.getLightLevel` seam (the lightmap is unported;
default ref_lightness=43 → no light penalty); GetThiefLevel reads the
`actor.thiefLevel` seam (no class-level system); the 3ed branches are dead on BG2;
the Hide verbal rides onModalFeedback. Effect duration is in SECONDS
(prepareDuration ×tps), so HideFailed uses roundSec (6), not roundSize. 12 pins
in stealth.test.js.

## Tests

`packages/sim/test/modal.test.js` — 8 pins: state set + FirstApply, invalid-state
no-op, the None transition removing the ModalStateCheck source spell (sibling
tombstoned, unrelated source survives), the selected toggle (off / force), the
not-selected no-toggle, FirstApply not re-armed on unchanged state, and
FirstApply armed on a state switch.

## Turn undead resolution (ported round 288)

The TURN modal spell's effect. `fxTurnUndead` (op 110, spells.js) ports
FXOpcodes.cpp:3683 — in BG2 the effect is `0x6e RetreatFrom2` (the PST opcode
reused for turning; the `0x118 TurnUndead` name is ForceSurgeModifier in BG2's
effects.ids, the round-267 numbering quirk). The IE_NOTURNABLE (187) + self-target
gate (:3685); Parameter1 overrides the turn level, else the caster's
IE_TURNUNDEADLEVEL (:3688–3695).

`turnUndead(target, cleric, baseTurn, game)` ports `Actor::Turn`
(Actor.cpp:5387–5453):

- turnlevel 0 / dead cleric / cleric invisible to the target → return (CanSee
  simplified, :5398).
- evilcleric = cleric EA ≥ EVILCUTOFF (:5403); level = target level (:5408);
  turnlevel += RAND(0,3) (:5409).
- non-undead (GENERAL ≠ GEN_UNDEAD=4): only an evil cleric with a paladin level
  turns; at/above paladinLevel + TURN_DEATH_LVL_MOD → panic (:5412–5424).
- undead: AddTrigger(TRIGGER_TURNEDBY=0x8); at/above level + TURN_DEATH_LVL_MOD(7)
  → an evil cleric controls (control_creature op 241, the charm handler, GEN_UNDEAD
  gate + dire-charm Parameter2=3, 10 rounds, :5434–5446 — landed round 289), a good
  cleric destroys (:5448); at/above level + TURN_PANIC_LVL_MOD(3) → panic (:5449).

The death/panic modifiers are miscrule.2da TURN_DEATH_LVL_MOD=7 /
TURN_PANIC_LVL_MOD=3 (unhardcoded/shared). Panic reuses fxSetPanicState (op 24).
ControlCreature (op 241, effects.ids 0xf1) maps to the same fxSetCharmedState handler
as op 5 (FXOpcodes.cpp:476 "same as charm"). Deviations: CanSee LOS/range legs
unported; GetPaladinLevel (paladinLevel seam) is a follow-up; control_undead (the
fallback when control_creature is absent) also maps to charm. 11 pins in
turn-undead.test.js.

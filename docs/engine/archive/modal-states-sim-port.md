# Modal states in the retired sim (rounds 279–290)

Moved verbatim from [modal states](../mechanics/characters/modal-states.md) on
2026-12-13 (AGENTS.md rule 25). These are the port notes, deviations and tests of
the retired `packages/sim/src/modal.js`. The engine ports the same methods in
`core/Scriptable/Actor.js`; the law stays on the mechanics page.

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

# Spec: modal ability state machine

Oracle: `core/Scriptable/Actor.cpp` (`SetModal` :6557–6614, `SetModalSpell`
:6616–6631), `core/Scriptable/Actor.h` (Modal enum :50–58, Modal struct :293),
`plugins/FXOpcodes/FXOpcodes.cpp` (`fx_modal_movement_check` :8643, op 0x16b).
Status: **state machine ported round 279; SetModalSpell + the modal.2da table
ported round 280** — the foundational layer the modal abilities (bard song /
detect traps / stealth / turn undead / shaman dance) build on. The per-tick
modal-spell processing (UpdateModalState) and the LingeringSong feat are
follow-ups.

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

- **LingeringSong feat limb** (:6588–6591): no feat system (`HasFeat` reads
  IE_FEATS1..3) — unported.
- **Per-tick modal processing**: the modal ability's recurring spell application
  (the `ApplyModalSpell` / modal state tick) is unported — the state machine is
  the foundation; stealth / turn undead / bard song behavior lands on top.
- **RemoveAllEffects tail**: the upstream re-undo of the source spell's
  non-persistent effects (the multi-header clab case) is unported (no clab).
- **IsSelected / display**: host seams (`selected` option, `onModalChange`).

## Tests

`packages/sim/test/modal.test.js` — 8 pins: state set + FirstApply, invalid-state
no-op, the None transition removing the ModalStateCheck source spell (sibling
tombstoned, unrelated source survives), the selected toggle (off / force), the
not-selected no-toggle, FirstApply not re-armed on unchanged state, and
FirstApply armed on a state switch.

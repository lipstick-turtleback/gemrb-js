// SPDX-License-Identifier: GPL-2.0-or-later
// The modal state machine of mechanics/characters/modal-states.md, pinned on real Actors:
// the SetModal toggle/validate law, the LingeringSong copy, SetModalSpell's resolution,
// ModalSpellSkillCheck's per-state gate, and the per-round ordering of UpdateModalState.
import assert from "node:assert/strict";
import test from "node:test";
import { FX_DURATION } from "../../../packages/engine/src/core/Effect.js";
import { Feat } from "../../../packages/engine/src/includes/ie_feats.js";
import {
	Actor,
	Effect,
	EffectQueue,
	FT,
	GFFlags,
	HCStrings,
	IE,
	Modal,
	OpcodeParams,
} from "../../../packages/engine/src/index.js";

const fxOf = (fields) => Object.assign(new Effect(), fields);

/** Modal spells as `modal.2da` would supply them; only the fields the law reads. */
const MODAL_STATES = [
	null,
	{
		spell: "bardsong",
		leaving_str: 1001,
		entering_str: 1002,
		failed_str: 1003,
		repeat_msg: 1,
		aoe_spell: 0,
	},
	{
		spell: "findtraps",
		leaving_str: 1011,
		entering_str: 1012,
		failed_str: 1013,
		repeat_msg: 0,
		aoe_spell: 0,
	},
	{
		spell: "hide",
		leaving_str: 1021,
		entering_str: 1022,
		failed_str: 1023,
		repeat_msg: 0,
		aoe_spell: 0,
	},
	{
		spell: "turnundead",
		leaving_str: 1031,
		entering_str: 1032,
		failed_str: 1033,
		repeat_msg: 1,
		aoe_spell: 1,
	},
	{
		spell: "shamandance",
		leaving_str: 1041,
		entering_str: 1042,
		failed_str: 1043,
		repeat_msg: 1,
		aoe_spell: 0,
	},
];

function actor(extra = {}) {
	const cast = [];
	const a = new Actor({
		rand: () => 1,
		hasFeedback: () => false,
		modalStates: MODAL_STATES,
		defaultTicksPerSec: 15,
		attackRoundSize: 100,
		resolveEffect: (ref) => (typeof ref === "number" ? ref : -1),
		...extra,
	});
	// every symbol resolves to a real opcode number, so CreateEffect/RemoveAllEffects
	// take their numeric branch (the names themselves are other pages' pins)
	a.fxqueue = new EffectQueue({ resolveEffect: (ref) => (typeof ref === "number" ? ref : 144) });
	a.fxqueue.setOwner(a);
	a.Selected = 0;
	a.applied = cast;
	a.applyModal = (spell) => cast.push(spell);
	a.getBardLevel = () => 0;
	a.checkSilenced = () => false;
	return a;
}

test("SetModal validates the enum and toggles only for the selected actor without force", () => {
	const a = actor();
	a.Selected = 1;
	a.setModal(Modal.BattleSong);
	assert.equal(a.Modal.State, Modal.BattleSong);
	// the same state twice with !force is the toggle-off law
	a.setModal(Modal.BattleSong, false);
	assert.equal(a.Modal.State, Modal.None);
	// ... but force (the default) keeps it on
	a.setModal(Modal.DetectTraps);
	a.setModal(Modal.DetectTraps);
	assert.equal(a.Modal.State, Modal.DetectTraps);
	// a value outside the six enum members is a silent no-op, and so is 6
	a.setModal(6);
	assert.equal(a.Modal.State, Modal.DetectTraps);
	a.setModal(Modal.TurnUndead);
	assert.equal(a.Modal.State, Modal.TurnUndead);

	// an unselected actor never toggles: the new state always wins
	const b = actor();
	b.setModal(Modal.Stealth);
	b.setModal(Modal.Stealth, false);
	assert.equal(b.Modal.State, Modal.Stealth);
});

test("a state change arms FirstApply; LingeringSong copies the leaving spell", () => {
	const a = actor();
	a.Modal.FirstApply = false;
	a.setModal(Modal.BattleSong);
	assert.equal(a.Modal.FirstApply, true);
	a.Modal.FirstApply = false;
	a.setModal(Modal.BattleSong); // no state change → no re-arm
	assert.equal(a.Modal.FirstApply, false);
	a.Modal.Spell = "bardsong2";
	// leaving BattleSong without the feat copies nothing
	a.hasFeat = () => false;
	a.setModal(Modal.None);
	assert.equal(a.Modal.LingeringSpell, "", "nothing copied without the feat");
	// with Feat::LingeringSong the leaving spell becomes the lingering one, for 2 rounds
	a.Modal.State = Modal.BattleSong;
	a.Modal.Spell = "bardsong2";
	a.hasFeat = (feat) => feat === Feat.LingeringSong;
	a.setModal(Modal.None);
	assert.equal(a.Modal.LingeringSpell, "bardsong2");
	assert.equal(a.Modal.LingeringCount, 2);
});

test("SetModalSpell resolves an explicit spell, the bard song, else the modal.2da row", () => {
	const a = actor();
	a.setModalSpell(Modal.DetectTraps, "explicit");
	assert.equal(a.Modal.Spell, "explicit");
	a.setModalSpell(Modal.DetectTraps, "");
	assert.equal(a.Modal.Spell, "findtraps");
	// BattleSong prefers the actor's own BardSong and returns early
	a.BardSong = "song1";
	a.setModalSpell(Modal.BattleSong, "");
	assert.equal(a.Modal.Spell, "song1");
	// an untyped BattleSong falls through to the table
	a.BardSong = "";
	a.setModalSpell(Modal.BattleSong, "");
	assert.equal(a.Modal.Spell, "bardsong");
	// an out-of-range state resets the spell instead of reading past the table
	a.setModalSpell(6, "");
	assert.equal(a.Modal.Spell, "");
});

test("ModalSpellSkillCheck is one stat per state, and Stealth is the hide check", () => {
	const a = actor();
	a.Modal.State = Modal.None;
	assert.equal(a.modalSpellSkillCheck(), false);
	a.Modal.State = Modal.ShamanDance;
	assert.equal(a.modalSpellSkillCheck(), true);
	a.Modal.State = Modal.DetectTraps;
	a.Modified[IE.IE_TRAPS] = 0;
	assert.equal(a.modalSpellSkillCheck(), false);
	a.Modified[IE.IE_TRAPS] = 1;
	assert.equal(a.modalSpellSkillCheck(), true);
	a.Modal.State = Modal.TurnUndead;
	a.Modified[IE.IE_TURNUNDEADLEVEL] = 0;
	assert.equal(a.modalSpellSkillCheck(), false);
	a.Modified[IE.IE_TURNUNDEADLEVEL] = 1;
	assert.equal(a.modalSpellSkillCheck(), true);
	// BattleSong needs a bard level, and is refused while silenced
	a.Modal.State = Modal.BattleSong;
	assert.equal(a.modalSpellSkillCheck(), false, "no bard levels");
	a.getBardLevel = () => 5;
	assert.equal(a.modalSpellSkillCheck(), true);
	a.checkSilenced = () => true;
	assert.equal(a.modalSpellSkillCheck(), false);
	a.checkSilenced = () => false;
	// Stealth delegates to the hide-in-shadows check
	a.Modal.State = Modal.Stealth;
	a.tryToHide = () => false;
	assert.equal(a.modalSpellSkillCheck(), false);
	a.tryToHide = () => true;
	assert.equal(a.modalSpellSkillCheck(), true);
});

test("UpdateModalState runs once per tick and once per round, in upstream order", () => {
	const a = actor({ game: { resetPartyCommentTimes: () => {} } });
	a.Modal.State = Modal.DetectTraps;
	a.Modal.Spell = "findtraps";
	a.Modal.LastApplyTime = 0;
	a.Modified[IE.IE_TRAPS] = 1; // DetectTraps' skill gate
	// the same gameTime twice is one application
	a.updateModalState(100);
	assert.deepEqual(a.applied, ["findtraps"]);
	a.updateModalState(100);
	assert.deepEqual(a.applied, ["findtraps"]);
	// mid-round: nothing, the modal only re-applies on a round boundary
	a.updateModalState(150);
	assert.deepEqual(a.applied, ["findtraps"]);
	a.updateModalState(200);
	assert.deepEqual(a.applied, ["findtraps", "findtraps"], "100 ticks = one attack round");
	// STATE_SLEEP and Immobile() both stop the round's application
	a.Modified[IE.IE_STATE_ID] = IE.STATE_SLEEP;
	a.updateModalState(300);
	assert.equal(a.applied.length, 2);
	a.Modified[IE.IE_STATE_ID] = 0;
	// STATE_DISABLED is *not* in the mask (upstream's own comment), so it still applies
	a.Modified[IE.IE_STATE_ID] = IE.STATE_DISABLED;
	a.updateModalState(400);
	assert.equal(a.applied.length, 3);
	// a failed skill check drops the state instead of re-applying it
	a.Modified[IE.IE_STATE_ID] = 0;
	a.Modified[IE.IE_TRAPS] = 0;
	a.updateModalState(500);
	assert.equal(a.Modal.State, Modal.None);
	assert.equal(a.applied.length, 3);
});

test("UpdateModalState burns the lingering song before it checks the state", () => {
	const a = actor({ game: { resetPartyCommentTimes: () => {} } });
	a.Modal.State = Modal.None;
	a.Modal.LingeringSpell = "bardsong2";
	a.Modal.LingeringCount = 2;
	a.Modal.LastApplyTime = 0;
	a.updateModalState(100);
	assert.equal(a.Modal.LingeringCount, 1);
	assert.deepEqual(a.applied, ["bardsong2"]);
	// with the count spent and no state, the function returns immediately
	a.updateModalState(200);
	assert.equal(a.Modal.LingeringCount, 0);
	assert.deepEqual(a.applied, ["bardsong2", "bardsong2"]);
	a.updateModalState(300);
	assert.deepEqual(a.applied, ["bardsong2", "bardsong2"]);
});

test("TryToHide: the 1-in-100 fumble, the seen check, then the light-scaled chance", () => {
	const mk = (lightness, roll) => {
		const applied = [];
		const a = actor({
			applyEffect: (fx) => applied.push(fx),
			// ref_lightness is 43 (Actor.cpp:53): the light term vanishes at 43
			game: { getCurrentArea: () => ({ getLightLevel: () => lightness }) },
		});
		a.Modified[IE.IE_STEALTH] = 80;
		a.luckyRoll = () => roll;
		a.seeAnyOne = () => false;
		return { a, applied };
	};
	// a natural 1 is the critical failure, whatever the skill
	assert.equal(mk(43, 1).a.tryToHide(), false);
	// chance = (100 − 0) × 80 / 100 = 80, and the comparison is strict
	assert.equal(mk(43, 80).a.tryToHide(), true);
	assert.equal(mk(43, 81).a.tryToHide(), false);
	// darker than ref_lightness the unsigned light term wraps huge, so a dark spot
	// hides unconditionally — an upstream quirk the port keeps on purpose
	assert.equal(mk(0, 100).a.tryToHide(), true);
	// being seen applies the one-round stealth-button disable, and does not itself
	// end the call: the light-scaled check still decides
	const seen = mk(43, 80);
	seen.a.seeAnyOne = () => true;
	assert.equal(seen.a.tryToHide(), true);
	assert.equal(seen.applied.length, 1, "hideFailed applies one DisableButton effect");
	assert.equal(seen.applied[0].Parameter2, 0, "ACT_STEALTH");
	assert.equal(seen.applied[0].Duration, 6, "core->Time.round_sec, BG2:EE 6 s");
});

test("leaving a modal expires every effect of the source spell, and only those", () => {
	// Actor.cpp:6584 passes `fx->SourceRef` (a ResRef), so `RemoveAllEffects(const ResRef&)`
	// runs (EffectQueue.cpp:1421–1470) — the port's `removeAllEffectsBySource`. Pinned here
	// because the two overloads look identical at the call site: the opcode one resolves a
	// resref to −1 and silently removes nothing (found-issues MODAL-1).
	const a = actor();
	// hasEffect resolves a symbol through the queue's own service, so the name has to
	// reach the real opcode (the harness maps every other name to 144)
	a.fxqueue.services.resolveEffect = (ref) =>
		ref === "ModalStateCheck" || ref?.name === "ModalStateCheck" ? 363 : 144;
	// the resref overload looks the spell up to undo its permanent effects; a synthetic
	// actor has no spell table, which is the legitimate "nothing to undo" path
	a.fxqueue.services.getSpell = () => null;
	const live = (opcode, sourceRef) =>
		fxOf({ Opcode: opcode, SourceRef: sourceRef, TimingMode: FX_DURATION.INSTANT_LIMITED });
	a.fxqueue.effects.push(live(363, "spin102"), live(25, "spin102"), live(25, "spin104"));
	a.Modal.State = Modal.ShamanDance;
	a.Modal.Spell = "spin102";
	a.hasFeat = () => false;
	a.setModal(Modal.None);
	const expired = a.fxqueue.effects.map((fx) => fx.TimingMode === FX_DURATION.JUST_EXPIRED);
	assert.deepEqual(expired, [true, true, false], "both spin102 effects expire, spin104 survives");
	// the same law from the other side: with no ModalStateCheck effect nothing is removed,
	// even though the state machine still leaves the modal
	const b = actor();
	b.fxqueue.services.resolveEffect = (ref) =>
		ref === "ModalStateCheck" || ref?.name === "ModalStateCheck" ? 363 : 144;
	b.fxqueue.services.getSpell = () => null;
	b.fxqueue.effects.push(live(25, "spin102"));
	b.Modal.State = Modal.ShamanDance;
	b.setModal(Modal.None);
	assert.equal(b.fxqueue.effects[0].TimingMode, FX_DURATION.INSTANT_LIMITED);
	assert.equal(b.Modal.State, Modal.None, "the state change itself is unconditional");
});

// SPDX-License-Identifier: GPL-2.0-or-later
// The selected-actor side effects of mechanics/characters/modal-states.md — the block of
// Actor::SetModal (:6593–6610) that the chapter test's actor deliberately silences:
//  - the leaving message is gated on a modal being on *and* HasFeedback(FT_MISC), and is
//    printed as a personalized strref with SOUND|SPEECH (:6595–6598);
//  - the action-bar refresh is EF_ACTION iff State != newstate || newstate != None
//    (:6601–6603), which is not the same thing as "the state changed";
//  - an unselected actor does neither (:6612).
// The Modal table is a two-row fixture; the law is which calls the branch makes.
import assert from "node:assert/strict";
import test from "node:test";
import {
	Actor,
	EffectQueue,
	FT,
	GUIColors,
	IE,
	Modal,
	STRING_FLAGS,
} from "../../../packages/engine/src/index.js";

const MODAL_STATES = [
	null,
	{ spell: "bardsong", leaving_str: 1001, entering_str: 1002, failed_str: 1003 },
	{ spell: "findtraps", leaving_str: 1011, entering_str: 1012, failed_str: 1013 },
];

function actor({ feedback = true, selected = true, ...extra } = {}) {
	const shown = [];
	const flags = [];
	const a = new Actor({
		rand: () => 1,
		hasFeedback: (type) => feedback && type === FT.MISC,
		modalStates: MODAL_STATES,
		resolveEffect: (ref) => (typeof ref === "number" ? ref : -1),
		...extra,
	});
	a.fxqueue = new EffectQueue({ resolveEffect: (ref) => (typeof ref === "number" ? ref : 144) });
	a.fxqueue.setOwner(a);
	a.Selected = selected ? 1 : 0;
	a.services.displaymsg = {
		displayStringNameRef: (...args) => shown.push(args),
	};
	a.services.setEventFlag = (flag) => flags.push(flag);
	return { a, shown, flags };
}

test("the leaving message needs a modal on and FT_MISC feedback, and carries SOUND|SPEECH", () => {
	const { a, shown } = actor();
	a.setModal(Modal.BattleSong);
	assert.equal(shown.length, 0, "entering says nothing here");

	a.setModal(Modal.DetectTraps);
	assert.equal(shown.length, 1, "BattleSong → DetectTraps prints the leaving string");
	const [ref, color, who, flags] = shown[0];
	assert.equal(ref, 1001, "ModalStates[leaving state].leaving_str, not the new state's");
	assert.equal(color, GUIColors.WHITE);
	assert.equal(who, a);
	assert.equal(flags, STRING_FLAGS.SOUND | STRING_FLAGS.SPEECH);

	// Leaving to None from a live modal still prints, from None it must not.
	a.setModal(Modal.None);
	assert.equal(shown.length, 2);
	a.setModal(Modal.None);
	assert.equal(shown.length, 2, "None → None has no leaving message");

	const quiet = actor({ feedback: false });
	quiet.a.setModal(Modal.BattleSong);
	quiet.a.setModal(Modal.DetectTraps);
	assert.equal(quiet.shown.length, 0, "HasFeedback(FT_MISC) is the gate, not the listener");
});

test("EF_ACTION follows State != newstate || newstate != None, not 'the state changed'", () => {
	const { a, flags } = actor();
	a.setModal(Modal.BattleSong); // None → BattleSong
	assert.deepEqual(flags, [8], "entering refreshes the bar");

	// Same state, forced: the state does not change, but newstate != None still refreshes.
	a.setModal(Modal.BattleSong);
	assert.deepEqual(flags, [8, 8]);

	// Same state, !force: this toggles to None, yet the check ran before the toggle with
	// newstate still non-None — so it refreshes as well.
	a.setModal(Modal.BattleSong, false);
	assert.equal(a.Modal.State, Modal.None);
	assert.deepEqual(flags, [8, 8, 8]);

	// None → None: the one case that must not touch the bar.
	a.setModal(Modal.None);
	assert.deepEqual(flags, [8, 8, 8], "a no-op leave refreshes nothing");

	// An unselected actor is not the action bar's subject: no message, no event flag.
	const idle = actor({ selected: false });
	idle.a.setModal(Modal.BattleSong);
	idle.a.setModal(Modal.DetectTraps);
	assert.equal(idle.a.Modal.State, Modal.DetectTraps, "an unselected actor still enters");
	assert.deepEqual(idle.flags, []);
	assert.equal(idle.shown.length, 0);
});

test("the entering and failed messages need an extended party and FT_MISC (:8044, :8049)", () => {
	const mk = (extra = {}) => {
		const made = actor({ attackRoundSize: 100, ...extra });
		made.a.applyModal = () => {};
		made.a.getBardLevel = () => 1;
		made.a.checkSilenced = () => false;
		made.a.Modal.State = Modal.BattleSong;
		made.a.Modal.Spell = "bardsong";
		made.a.Modal.LastApplyTime = 0;
		return made;
	};

	// FirstApply speaks once; BattleSong's fixture row has no repeat_msg, so the next
	// round is silent even though the modal applies again.
	const live = mk();
	live.a.updateModalState(100);
	assert.equal(live.shown.length, 1, "the entering message is printed on FirstApply");
	assert.equal(live.shown[0][0], 1002, "ModalStates[BattleSong].entering_str, not the leaving one");
	assert.equal(live.shown[0][3], STRING_FLAGS.SOUND | STRING_FLAGS.SPEECH);
	live.a.updateModalState(200);
	assert.equal(live.shown.length, 1, "FirstApply is spent and repeat_msg is unset");

	// FT_MISC off silences it without stopping the modal.
	const quiet = mk({ feedback: false });
	quiet.a.updateModalState(100);
	assert.equal(quiet.shown.length, 0, "HasFeedback(FT_MISC) gates the entering string");

	// An actor outside the extended party (EA past the familiar cutoff, no party slot)
	// prints nothing either — the second gate of the same conjunction.
	const npc = mk();
	npc.a.Modified[IE.IE_EA] = IE.EA_GOODCUTOFF;
	npc.a.InParty = 0;
	npc.a.updateModalState(100);
	assert.equal(npc.shown.length, 0, "IsInExtendedParty() gates it too");

	// The failed branch: the skill check says no, the state drops, failed_str speaks.
	const failed = mk();
	failed.a.getBardLevel = () => 0;
	failed.a.updateModalState(100);
	assert.equal(failed.a.Modal.State, Modal.None, "a failed check drops the modal");
	assert.equal(failed.shown.length, 1, "one failed message");
	assert.equal(failed.shown[0][0], 1003, "ModalStates[BattleSong].failed_str");
});

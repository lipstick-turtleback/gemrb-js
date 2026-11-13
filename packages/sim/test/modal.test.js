// Round 279: Actor::SetModal (Actor.cpp:6557–6614) + the Modal enum
// (Actor.h:50–58) — the foundational modal-ability state layer. Validates the
// state, arms FirstApply on a change, drops the ModalStateCheck source spell on
// the None transition, and applies the selected-actor toggle law. The
// LingeringSong feat / leaving-message / modal-spell processing are follow-ups.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	checkSilenced,
	ensureFxqueue,
	ensureModalStates,
	FX_DURATION,
	Game,
	MODAL,
	modalSpellSkillCheck,
	OPCODE_MODAL_STATE_CHECK,
	Scriptable,
	STAT,
	STATE,
	StatTable,
	setModal,
	setModalSpell,
} from "@grb/sim";

const liveFx = (opcode, sourceRef) => ({
	opcode,
	timingMode: FX_DURATION.INSTANT_LIMITED,
	sourceRef,
});

test("setModal sets the state and arms firstApply on a change", () => {
	const a = new Scriptable({});
	setModal(a, MODAL.STEALTH);
	assert.equal(a.modal.state, MODAL.STEALTH);
	assert.equal(a.modal.firstApply, true);
});

test("setModal rejects an invalid state (no-op, no modal created)", () => {
	const a = new Scriptable({});
	setModal(a, 99);
	assert.equal(a.modal, undefined);
	setModal(a, -1);
	assert.equal(a.modal, undefined);
});

test("setModal None removes the ModalStateCheck source spell's effects", () => {
	const a = new Scriptable({});
	const q = ensureFxqueue(a);
	q.effects.push(liveFx(OPCODE_MODAL_STATE_CHECK, "SPIN999"));
	q.effects.push(liveFx(12, "SPIN999")); // sibling from the same source
	q.effects.push(liveFx(12, "OTHER")); // unrelated source survives
	setModal(a, MODAL.STEALTH);
	setModal(a, MODAL.NONE);
	assert.equal(q.effects[0].timingMode & 0xff, FX_DURATION.JUST_EXPIRED);
	assert.equal(q.effects[1].timingMode & 0xff, FX_DURATION.JUST_EXPIRED);
	assert.notEqual(q.effects[2].timingMode & 0xff, FX_DURATION.JUST_EXPIRED);
});

test("selected toggle: same state twice turns it off (None)", () => {
	const a = new Scriptable({});
	setModal(a, MODAL.STEALTH, { selected: true });
	assert.equal(a.modal.state, MODAL.STEALTH);
	setModal(a, MODAL.STEALTH, { selected: true });
	assert.equal(a.modal.state, MODAL.NONE);
});

test("selected toggle: force keeps the state", () => {
	const a = new Scriptable({});
	setModal(a, MODAL.STEALTH, { selected: true });
	setModal(a, MODAL.STEALTH, { selected: true, force: true });
	assert.equal(a.modal.state, MODAL.STEALTH);
});

test("not selected: always sets the new state (no toggle)", () => {
	const a = new Scriptable({});
	setModal(a, MODAL.STEALTH);
	setModal(a, MODAL.STEALTH);
	assert.equal(a.modal.state, MODAL.STEALTH);
});

test("firstApply is not re-armed when the state is unchanged", () => {
	const a = new Scriptable({});
	setModal(a, MODAL.STEALTH);
	a.modal.firstApply = false;
	setModal(a, MODAL.STEALTH); // not selected → sets the same state
	assert.equal(a.modal.firstApply, false);
});

test("switching between two modal states arms firstApply", () => {
	const a = new Scriptable({});
	setModal(a, MODAL.STEALTH);
	a.modal.firstApply = false;
	setModal(a, MODAL.TURN_UNDEAD);
	assert.equal(a.modal.state, MODAL.TURN_UNDEAD);
	assert.equal(a.modal.firstApply, true);
});

// ── SetModalSpell + the modal.2da table (round 280) ─────────────────────────

test("ensureModalStates parses the vendored modal.2da (6 entries)", () => {
	const g = new Game({});
	ensureModalStates(g);
	assert.equal(g.modalStates.length, MODAL.SHAMAN_DANCE + 1);
	assert.equal(g.modalStates[MODAL.BATTLE_SONG].spell, "BARDSONG");
	assert.equal(g.modalStates[MODAL.STEALTH].spell, "SNEAK");
	assert.equal(g.modalStates[MODAL.TURN_UNDEAD].spell, "TURN");
	assert.equal(g.modalStates[MODAL.STEALTH].action, "Hide");
	// ShamanDance (row 5) is absent from the table → the "*" default.
	assert.equal(g.modalStates[MODAL.SHAMAN_DANCE].spell, "*");
});

test("setModalSpell: an explicit spell wins", () => {
	const a = new Scriptable({});
	setModalSpell(a, MODAL.STEALTH, "CUSTOM", new Game({}));
	assert.equal(a.modal.spell, "CUSTOM");
});

test("setModalSpell: an out-of-range state resets the spell", () => {
	const a = new Scriptable({});
	setModalSpell(a, 99, null, new Game({}));
	assert.equal(a.modal.spell, null);
});

test("setModalSpell: BattleSong uses the actor's BardSong when set", () => {
	const a = new Scriptable({});
	a.bardSong = "MYSONG";
	setModalSpell(a, MODAL.BATTLE_SONG, null, new Game({}));
	assert.equal(a.modal.spell, "MYSONG");
});

test("setModalSpell: BattleSong without BardSong falls back to the table", () => {
	const a = new Scriptable({});
	setModalSpell(a, MODAL.BATTLE_SONG, null, new Game({}));
	assert.equal(a.modal.spell, "BARDSONG");
});

test("setModalSpell: Stealth / TurnUndead resolve from the table", () => {
	const g = new Game({});
	const a = new Scriptable({});
	setModalSpell(a, MODAL.STEALTH, null, g);
	assert.equal(a.modal.spell, "SNEAK");
	setModalSpell(a, MODAL.TURN_UNDEAD, null, g);
	assert.equal(a.modal.spell, "TURN");
});

// ── ModalSpellSkillCheck (round 281) ────────────────────────────────────────

const skilled = (state, setup) => {
	const a = new Scriptable({});
	a.stats = new StatTable();
	setModal(a, state);
	setup?.(a);
	return a;
};

test("DetectTraps passes only with IE_TRAPS > 0", () => {
	assert.equal(modalSpellSkillCheck(skilled(MODAL.DETECT_TRAPS)), false);
	assert.equal(
		modalSpellSkillCheck(skilled(MODAL.DETECT_TRAPS, (a) => a.stats.setBase(STAT.TRAPS, 30))),
		true,
	);
});

test("TurnUndead passes only with IE_TURNUNDEADLEVEL > 0", () => {
	assert.equal(modalSpellSkillCheck(skilled(MODAL.TURN_UNDEAD)), false);
	assert.equal(
		modalSpellSkillCheck(
			skilled(MODAL.TURN_UNDEAD, (a) => a.stats.setBase(STAT.TURNUNDEADLEVEL, 5)),
		),
		true,
	);
});

test("BattleSong needs a bard level and no silence", () => {
	assert.equal(modalSpellSkillCheck(skilled(MODAL.BATTLE_SONG)), false, "no bard level");
	const bard = skilled(MODAL.BATTLE_SONG, (a) => {
		a.bardLevel = 3;
	});
	assert.equal(modalSpellSkillCheck(bard), true);
	bard.stats.setBase(STAT.STATE_ID, STATE.SILENCED);
	assert.equal(modalSpellSkillCheck(bard), false, "silenced");
});

test("checkSilenced reads STATE_SILENCED", () => {
	const a = new Scriptable({});
	a.stats = new StatTable();
	assert.equal(checkSilenced(a), false);
	a.stats.setBase(STAT.STATE_ID, STATE.SILENCED);
	assert.equal(checkSilenced(a), true);
});

test("ShamanDance always passes; None fails", () => {
	assert.equal(modalSpellSkillCheck(skilled(MODAL.SHAMAN_DANCE)), true);
	assert.equal(modalSpellSkillCheck(skilled(MODAL.NONE)), false);
});

test("Stealth runs the TryToHide seam (default false, overridable)", () => {
	assert.equal(modalSpellSkillCheck(skilled(MODAL.STEALTH)), false);
	const a = skilled(MODAL.STEALTH, (x) => {
		x.tryToHide = () => true;
	});
	assert.equal(modalSpellSkillCheck(a), true);
});

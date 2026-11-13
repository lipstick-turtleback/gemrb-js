// Round 279: Actor::SetModal (Actor.cpp:6557–6614) + the Modal enum
// (Actor.h:50–58) — the foundational modal-ability state layer. Validates the
// state, arms FirstApply on a change, drops the ModalStateCheck source spell on
// the None transition, and applies the selected-actor toggle law. The
// LingeringSong feat / leaving-message / modal-spell processing are follow-ups.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	ensureFxqueue,
	FX_DURATION,
	MODAL,
	OPCODE_MODAL_STATE_CHECK,
	Scriptable,
	setModal,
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

// Interface::Autopause (Interface.cpp:4076–4101): dictionary bit gate, quiet pause,
// red reason constant, and the center/selection tail. Canonical in core/Interface.js.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { AUTOPAUSE, autopause, BitOp, DF, GUIColors, ScriptableType } from "../src/index.js";

function gcStub({ frozen = false, screenFlags = 0 } = {}) {
	const moves = [];
	const ops = [];
	const gc = {
		frozen,
		screenFlags,
		getDialogueFlags: () => (gc.frozen ? DF.FREEZE_SCRIPTS : 0),
		setDialogueFlags(flag, op) {
			ops.push([flag, op]);
			if (op === BitOp.OR) gc.frozen = true;
			else if (op === BitOp.NAND) gc.frozen = false;
		},
		getScreenFlags: () => screenFlags,
		setDisplayText: (ref, t) => moves.push(`text:${ref}:${t}`),
		moveViewportTo: (p, center) => moves.push(`move:${p.x},${p.y}:${center}`),
	};
	return { gc, moves, ops };
}

function seams({ bits = 0, center = 0, gc, displaymsg, game }) {
	const dictionary = {
		get: (name, def = 0) =>
			name === "Auto Pause State" ? bits : name === "Auto Pause Center" ? center : def,
	};
	return { dictionary, getGameControl: () => gc, displaymsg, game };
}

test("unset bit refuses without pausing (:4078–4082)", () => {
	const { gc } = gcStub();
	const said = [];
	assert.equal(
		autopause(
			AUTOPAUSE.ENEMY,
			null,
			seams({
				bits: 0,
				gc,
				displaymsg: { displayConstantStringName: (i) => said.push(i) },
			}),
		),
		false,
	);
	assert.equal(gc.frozen, false, "no pause armed");
	assert.equal(said.length, 0, "nothing said");
});

test("armed bit pauses quietly and names the reason in red (:4084–4088)", () => {
	const { gc, moves, ops } = gcStub();
	const said = [];
	assert.equal(
		autopause(
			AUTOPAUSE.TRAP,
			null,
			seams({
				bits: 1 << AUTOPAUSE.TRAP,
				gc,
				displaymsg: {
					displayConstantStringName: (idx, color, target) => said.push([idx, color, target]),
				},
			}),
		),
		true,
	);
	assert.ok(gc.frozen, "scripts frozen");
	assert.deepEqual(ops, [[DF.FREEZE_SCRIPTS, BitOp.OR]]);
	assert.equal(moves.length, 0, "PF_QUIET: no display text (:4084 PF_QUIET)");
	assert.equal(said.length, 1, "the reason is named");
	// ApUnusable + flag, RED, target null (:4088)
	assert.equal(said[0][1], GUIColors.RED);
});

test("center moves the viewport and selects only friendly actors (:4090–4098)", () => {
	const { gc, moves } = gcStub();
	const selected = [];
	const game = { selectActor: (a, sel, mode) => selected.push([a.name, sel, mode]) };
	const friendly = {
		Type: ScriptableType.ST_ACTOR,
		Pos: { x: 40, y: 50 },
		name: "ally",
		getStat: () => 0,
	};
	assert.equal(
		autopause(
			AUTOPAUSE.ENEMY,
			friendly,
			seams({
				bits: 1 << AUTOPAUSE.ENEMY,
				center: 1,
				gc,
				displaymsg: { displayConstantStringName: () => {} },
				game,
			}),
		),
		true,
	);
	assert.deepEqual(moves, ["move:40,50:true"], "MoveViewportTo(center) (:4094)");
	assert.deepEqual(
		selected,
		[["ally", true, 0x01]],
		"SELECT_REPLACE for EA < GOODCUTOFF (:4096–4098)",
	);

	// a hostile actor moves the viewport but is never selected
	const moves2 = [];
	const gc2 = { ...gcStub().gc, moveViewportTo: (p, c) => moves2.push(`move:${p.x},${p.y}:${c}`) };
	const hostile = {
		Type: ScriptableType.ST_ACTOR,
		Pos: { x: 9, y: 9 },
		name: "ogre",
		getStat: () => 60, // EA_ENEMY (> EA_GOODCUTOFF 30)
	};
	autopause(
		AUTOPAUSE.ENEMY,
		hostile,
		seams({
			bits: 1 << AUTOPAUSE.ENEMY,
			center: 1,
			gc: gc2,
			displaymsg: { displayConstantStringName: () => {} },
			game,
		}),
	);
	assert.deepEqual(moves2, ["move:9,9:true"]);
	assert.equal(selected.length, 1, "hostile never selected");

	// a non-actor target moves the viewport only (Scriptable::As<Actor> :4095)
	const moves3 = [];
	const gc3 = { ...gcStub().gc, moveViewportTo: (p, c) => moves3.push(`move:${p.x},${p.y}:${c}`) };
	autopause(
		AUTOPAUSE.TRAP,
		{ Type: ScriptableType.ST_TRIGGER, Pos: { x: 5, y: 5 }, getStat: () => 0 },
		seams({
			bits: 1 << AUTOPAUSE.TRAP,
			center: 1,
			gc: gc3,
			displaymsg: { displayConstantStringName: () => {} },
			game,
		}),
	);
	assert.deepEqual(moves3, ["move:5,5:true"]);
	assert.equal(selected.length, 1, "trigger never selected");
});

test("an already-frozen game does not re-pause (:4084 SetPause returns false)", () => {
	const { gc, ops } = gcStub({ frozen: true });
	assert.equal(
		autopause(
			AUTOPAUSE.DEAD,
			null,
			seams({ bits: 1 << AUTOPAUSE.DEAD, gc, displaymsg: { displayConstantStringName: () => {} } }),
		),
		false,
	);
	assert.equal(ops.length, 0, "no flag write");
});

// Synthetic pins for the SpellCore/SpellPointCore failure law (GSUtils.cpp:2236–2517):
// the lost-spell WARNING mid-cast and the lost-target ERROR at the end.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { actionLinksBatch } from "../src/core/GameScript/ActionLinks.js";

const cast = actionLinksBatch.find(([n]) => n === "spell")[1];
const castPoint = actionLinksBatch.find(([n]) => n === "spellpoint")[1];

function mkDoor(logs) {
	return {
		Type: 4, // ST_DOOR — duration is forced to 0 (GSUtils.cpp:2366)
		SpellResRef: "OTHER",
		CurrentActionTicks: 5,
		CurrentActionState: 0,
		CurrentActionInterruptible: true,
		objects: { LastSpellTarget: null, LastTargetPos: { isInvalid: () => true } },
		released: false,
		res: null,
		trap: { x: 0, y: 0 },
		Pos: { x: 0, y: 0 },
		SMPos: { x: 0, y: 0 },
		getCurrentArea: () => ({ isVisibleLOS: () => true }),
		setSpellResRef(r) {
			this.res = r;
		},
		releaseCurrentAction() {
			this.released = true;
		},
		auraPolluted: () => false,
		castSpell: () => 0,
		castSpellPoint: () => 0,
		castSpellEnd: () => {},
		castSpellPointEnd: () => {},
	};
}

function mkRuntime(logs) {
	return {
		hasFeature: () => false,
		// 0x7fffffff casting distance: the spell needs no approach (Spell.cpp:151–163)
		gameData: {
			getSpell: () => ({ getCastingDistance: () => 0xffffffff, Flags: 0 }),
			freeSpell: () => {},
		},
		matching: { getStoredActorFromObject: () => ({ getGlobalID: () => 12 }) },
		log: (level, msg) => logs.push([level, msg]),
	};
}

test("SpellCore warns when a mid-cast action lost its spell (GSUtils.cpp:2263)", () => {
	const logs = [];
	const door = mkDoor(logs);
	cast(
		door,
		{
			actionID: 210,
			objects: [null, { objectNameVar: "" }],
			resref0Parameter: "SP0323",
			int2Parameter: 1,
		},
		mkRuntime(logs),
	);
	assert.equal(door.res, "SP0323", "spell ref restored");
	assert.ok(
		logs.some(([l, m]) => l === "warning" && m === "SpellCore: Action (210) lost spell somewhere!"),
	);
});

test("SpellCore logs ERROR when the cast lost its target (GSUtils.cpp:2398)", () => {
	const logs = [];
	const door = mkDoor(logs);
	cast(
		door,
		{
			actionID: 210,
			objects: [null, { objectNameVar: "" }],
			resref0Parameter: "SP0323",
			int2Parameter: 1,
		},
		mkRuntime(logs),
	);
	assert.ok(
		logs.some(([l, m]) => l === "error" && m === "SpellCore: Action (210) lost target somewhere!"),
	);
	assert.equal(door.released, true);
});

test("SpellPointCore warns and logs ERROR with its own owner text (GSUtils.cpp:2413, 2512)", () => {
	const logs = [];
	const door = mkDoor(logs);
	castPoint(
		door,
		{
			actionID: 205,
			objects: [null, { objectNameVar: "" }],
			resref0Parameter: "SP0323",
			pointParameter: { x: 10, y: 20 },
			int2Parameter: 1,
		},
		mkRuntime(logs),
	);
	assert.deepEqual(logs, [
		["warning", "SpellPointCore: Action (205) lost spell somewhere!"],
		["error", "SpellPointCore: Action (205) lost target somewhere!"],
	]);
});

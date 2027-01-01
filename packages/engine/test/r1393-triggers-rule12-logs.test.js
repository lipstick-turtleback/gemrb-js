// r1393 — rule-12: dropped upstream logs restored in StatTriggerLinks triggers:
//  - Dead (Triggers.cpp:1837–1838): ieVariable::Format fails past 32 chars
//    (CString.h:155–165), upstream logs ERROR "Scriptname {} (sender: {}) is too long
//    for generating death globals!" and queries the truncated name. deathVar now
//    emulates that; the "dead" handler routes through deathVar (also picking up
//    Interface::GetDeathVarFormat instead of a hardcoded SPRITE_IS_DEAD).
//  - OpenState (Triggers.cpp:2649–2654 debug-gated / :2659): "Couldn't find
//    door/container" / "OpenState: Not a door/container" were silent.
//  - IsLocked (Triggers.cpp:2677 / :2676): "Couldn't find door/container 2" /
//    "IsLocked: Not a door/container" were silent.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { DebugMode, setDebugMode } from "@gemrb-js/formats/core/Debug.js";
import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { statTriggerLinks } from "../src/core/GameScript/StatTriggerLinks.js";
import { defaultTimeStruct, ScriptableType } from "../src/index.js";

const handlers = Object.fromEntries(statTriggerLinks.map(([name, fn]) => [name, fn]));

function rt({ target = null, vars = {}, features = [], logs } = {}) {
	return {
		matching: {
			getScriptableFromObject: () => target,
			game: { gameTime: 0 },
		},
		variables: { checkVariable: (_s, name, ctx) => vars[`${ctx}:${name}`] ?? null },
		hasFeature: (f) => features.includes(f),
		timeStruct: defaultTimeStruct(),
		log: (level, msg) => logs?.push(`${level} ${msg}`),
	};
}

const trig = (o = {}) => ({
	int0Parameter: 0,
	int1Parameter: 0,
	string0Parameter: "",
	resref0Parameter: "",
	flags: 0,
	objectParameter: null,
	...o,
});

test("r1393 dead: over-long scriptname logs the death-globals ERROR and truncates (Triggers.cpp:1837–1838)", () => {
	const sender = { getScriptName: () => "SENDER" };
	const longName = "X".repeat(40); // SPRITE_IS_DEAD (14) + 40 = 54 > 32
	const truncated = `SPRITE_IS_DEAD${"X".repeat(18)}`; // 32 chars
	const logs = [];
	const r = rt({ vars: { [`GLOBAL:${truncated}`]: 1 }, logs });
	const res = handlers.dead(sender, trig({ string0Parameter: longName }), r);
	assert.equal(res, 1, "truncated death var is queried (value 1 -> dead)");
	assert.ok(
		logs.some(
			(l) =>
				l.startsWith("error") &&
				l.includes(
					`Scriptname ${longName} (sender: SENDER) is too long for generating death globals!`,
				),
		),
		`got: ${JSON.stringify(logs)}`,
	);
	// control: short name, no log, value 0 -> not dead
	const logs2 = [];
	const r2 = rt({ vars: { "GLOBAL:SPRITE_IS_DEADBOB": 0 }, logs: logs2 });
	assert.equal(handlers.dead(sender, trig({ string0Parameter: "BOB" }), r2), 0);
	assert.equal(logs2.length, 0);
});

test("r1393 openstate: wrong-type target logs 'Not a door/container'; missing target logs only in trigger-debug mode (Triggers.cpp:2649/2659)", () => {
	const sender = {};
	const actorTar = { Type: ScriptableType.ST_ACTOR, getScriptName: () => "ACT1" };
	const logs = [];
	const r = rt({ target: actorTar, logs });
	assert.equal(handlers.openstate(sender, trig(), r), 0);
	assert.ok(
		logs.some((l) => l.startsWith("error") && l.includes("OpenState: Not a door/container: ACT1")),
		`got: ${JSON.stringify(logs)}`,
	);
	// no target, debug off -> silent
	const logs2 = [];
	assert.equal(
		handlers.openstate(
			sender,
			trig({ objectParameter: { objectName: "DOOR1" } }),
			rt({ target: null, logs: logs2 }),
		),
		0,
	);
	assert.equal(logs2.length, 0);
	// no target, TRIGGERS debug on -> "Couldn't find door/container"
	setDebugMode(DebugMode.TRIGGERS, BitOp.OR);
	try {
		const logs3 = [];
		assert.equal(
			handlers.openstate(
				sender,
				trig({ objectParameter: { objectName: "DOOR1" } }),
				rt({ target: null, logs: logs3 }),
			),
			0,
		);
		assert.ok(
			logs3.some((l) => l.includes("Couldn't find door/container: DOOR1")),
			`got: ${JSON.stringify(logs3)}`,
		);
	} finally {
		setDebugMode(DebugMode.TRIGGERS, BitOp.UNSET);
	}
	// door target works, silently: open door + int0=1 -> !isOpen() === !1 -> 1
	const door = { Type: ScriptableType.ST_DOOR, isOpen: () => true };
	const logs4 = [];
	assert.equal(
		handlers.openstate(sender, trig({ int0Parameter: 1 }), rt({ target: door, logs: logs4 })),
		1,
	);
	assert.equal(logs4.length, 0);
});

test("r1393 islocked: missing/non-highlightable target logs the upstream ERRORs (Triggers.cpp:2677/2676)", () => {
	const sender = {};
	const logs = [];
	assert.equal(
		handlers.islocked(
			sender,
			trig({ objectParameter: { objectName: "GONE" } }),
			rt({ target: null, logs }),
		),
		0,
	);
	assert.ok(
		logs.some((l) => l.includes("Couldn't find door/container 2: GONE")),
		`got: ${JSON.stringify(logs)}`,
	);
	const actorTar = { Type: ScriptableType.ST_ACTOR, getScriptName: () => "ACT2" };
	const logs2 = [];
	assert.equal(handlers.islocked(sender, trig(), rt({ target: actorTar, logs: logs2 })), 0);
	assert.ok(
		logs2.some((l) => l.includes("IsLocked: Not a door/container: ACT2")),
		`got: ${JSON.stringify(logs2)}`,
	);
	// highlightable target: value, silent
	const logs3 = [];
	assert.equal(
		handlers.islocked(sender, trig(), rt({ target: { isLocked: () => true }, logs: logs3 })),
		1,
	);
	assert.equal(logs3.length, 0);
});

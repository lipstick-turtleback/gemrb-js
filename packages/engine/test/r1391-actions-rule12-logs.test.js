// r1391 — rule-12: dropped upstream log lines restored in GameScript action handlers
// (ActionLinks.js). Each case pins the upstream log text + level and the unchanged
// control path:
//  - TriggerActivation (Actions.cpp:545–547): WARNING 'Script error: No Trigger
//    Named "{}"' + action dump when the named object isn't a trigger.
//  - SetPlayerSound (Actions.cpp:951–953): WARNING "Invalid index {} in SetPlayerSound."
//  - SetCutSceneBreakable (Actions.cpp:868): ERROR "not implemented yet!" (still a no-op).
//  - StaticStart/StaticStop (Actions.cpp:2088/2098): WARNING 'No Animation Named "{}"'.
//  - DisplayStringHead (Actions.cpp:1661): WARNING "got no target, assuming Sender!"
//    (plain DisplayString's fallback at :1626–1628 stays silent upstream).
//  - FloatMessageRnd (Actions.cpp:1729/1733): ERROR on fallback / "Cannot display resource!"
//    for an empty SRC list (FloatMessageFixedRnd :1716 same).
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { actionLinksBatch } from "../src/core/GameScript/ActionLinks.js";
import { LogLevel } from "../src/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	setMainLogLevel,
	toggleLogging,
} from "../src/core/Logging/Logging.js";
import { Actor, Point, ScriptableType } from "../src/index.js";

const { ST_ACTOR } = ScriptableType;
const handlers = Object.fromEntries(actionLinksBatch.map(([name, fn]) => [name, fn]));

function capture(fn) {
	const lines = [];
	toggleLogging(true);
	addLogWriter({
		writeLogMessage(m) {
			const levelName = Object.keys(LogLevel).find((k) => LogLevel[k] === m.level) ?? m.level;
			lines.push(typeof m === "string" ? m : `${levelName} [${m.owner ?? ""}] ${m.message ?? ""}`);
		},
		flush() {},
	});
	const previous = getMainLogLevel();
	setMainLogLevel(LogLevel.INTERNAL);
	try {
		return { lines, result: fn() };
	} finally {
		setMainLogLevel(previous);
	}
}

const act = (o = {}) => ({
	int0Parameter: 0,
	int1Parameter: 0,
	int2Parameter: 0,
	string0Parameter: "",
	string1Parameter: "",
	resref0Parameter: "",
	pointParameter: new Point(0, 0),
	flags: 0,
	objects: [null, null, null],
	actionID: 1,
	...o,
});

const mkSender = () => {
	const a = new Actor({});
	a.Type = ST_ACTOR;
	return a;
};

const rt = ({ target = null, srcList = null } = {}) => {
	const displayed = [];
	return {
		matching: {
			getScriptableFromObject: () => target,
			game: { gameTime: 0, services: {} },
		},
		gameData: srcList ? { SrcManager: { getSrc: () => srcList } } : undefined,
		hasFeature: () => false,
		displayString: (t, s, f) => displayed.push([t, s, f]),
		displayStringCore: (t, s, f) => displayed.push([t, s, f]),
		_displayed: displayed,
	};
};

test("r1391 triggeractivation: non-trigger object logs 'No Trigger Named' + dump (Actions.cpp:545–547)", () => {
	const sender = mkSender();
	const action = act({
		string0Parameter: "NOTRIG",
		objects: [null, { objectName: "NOTRIG" }, null],
	});
	// objects[1] resolves to a non-trigger scriptable -> warn + dump + bail
	const r = rt({ target: { Type: 99 } });
	const { lines } = capture(() => handlers.triggeractivation(sender, action, r));
	assert.ok(
		lines.some(
			(l) =>
				l.startsWith("WARNING [Actions]") && l.includes('Script error: No Trigger Named "NOTRIG"'),
		),
		`expected the upstream warning, got: ${JSON.stringify(lines)}`,
	);
	assert.ok(
		lines.some((l) => l.includes("String0: NOTRIG")),
		"parameters->dump() should log the action body",
	);
	// control: a real trigger type proceeds without the warning
	const r2 = rt({ target: { Type: ScriptableType.ST_TRIGGER, Flags: 0, trapResets: () => false } });
	const ok = capture(() =>
		handlers.triggeractivation(
			sender,
			act({ int0Parameter: 0, objects: [null, { objectName: "T" }, null] }),
			r2,
		),
	);
	assert.ok(!ok.lines.some((l) => l.includes("No Trigger Named")));
});

test("r1391 setplayersound: index >= 100 logs 'Invalid index' (Actions.cpp:951–953)", () => {
	const actor = mkSender();
	const r = rt({ target: actor });
	const bad = capture(() =>
		handlers.setplayersound(actor, act({ int0Parameter: 5, int1Parameter: 100 }), r),
	);
	assert.ok(
		bad.lines.some(
			(l) =>
				l.startsWith("WARNING [GameScript]") && l.includes("Invalid index 100 in SetPlayerSound."),
		),
		`got: ${JSON.stringify(bad.lines)}`,
	);
	assert.equal(actor.StrRefs[100], undefined, "out-of-range slot untouched");
	const good = capture(() =>
		handlers.setplayersound(actor, act({ int0Parameter: 5, int1Parameter: 3 }), r),
	);
	assert.equal(actor.StrRefs[3], 5);
	assert.ok(!good.lines.some((l) => l.includes("Invalid index")));
});

test("r1391 setcutscenebreakable: logs the upstream not-implemented ERROR (Actions.cpp:868)", () => {
	const { lines } = capture(() => handlers.setcutscenebreakable(mkSender(), act(), rt()));
	assert.ok(
		lines.some(
			(l) =>
				l.startsWith("ERROR [GameScript]") &&
				l.includes("SetCutSceneBreakable is not implemented yet!"),
		),
		`got: ${JSON.stringify(lines)}`,
	);
});

test("r1391 staticstart/staticstop: missing animation logs 'No Animation Named' (Actions.cpp:2088/2098)", () => {
	const sender = {
		Type: ST_ACTOR,
		getCurrentArea: () => ({ getAnimation: () => null }),
	};
	const action = act({ objects: [null, { objectNameVar: "ANIM1", objectName: "ANIM1" }, null] });
	for (const name of ["staticstart", "staticstop"]) {
		const { lines } = capture(() => handlers[name](sender, action, rt()));
		assert.ok(
			lines.some(
				(l) =>
					l.startsWith("WARNING [Actions]") &&
					l.includes('Script error: No Animation Named "ANIM1"'),
			),
			`${name} got: ${JSON.stringify(lines)}`,
		);
	}
});

test("r1391 displaystringhead: target fallback logs WARNING; plain displaystring stays silent (Actions.cpp:1661 vs :1626)", () => {
	const sender = mkSender();
	const r = rt({ target: null });
	const head = capture(() => handlers.displaystringhead(sender, act({ int0Parameter: 7 }), r));
	assert.deepEqual(head.result, undefined);
	assert.equal(r._displayed.length, 1, "still displays on the sender");
	assert.ok(
		head.lines.some(
			(l) =>
				l.startsWith("WARNING [Actions]") &&
				l.includes("DisplayStringHead/FloatMessage got no target, assuming Sender!"),
		),
		`got: ${JSON.stringify(head.lines)}`,
	);
	const plain = capture(() =>
		handlers.displaystring(sender, act({ int0Parameter: 7 }), rt({ target: null })),
	);
	assert.ok(
		!plain.lines.some((l) => l.includes("got no target")),
		"upstream DisplayString (:1626–1628) does not log the fallback",
	);
});

test("r1391 floatmessagernd: fallback ERROR + empty SRC 'Cannot display resource!' (Actions.cpp:1729/1733)", () => {
	const sender = mkSender();
	const emptySrc = { isEmpty: () => true, randomRef: () => 0 };
	const r = rt({ target: null, srcList: emptySrc });
	const { lines } = capture(() =>
		handlers.floatmessagernd(sender, act({ resref0Parameter: "SRC01" }), r),
	);
	assert.ok(
		lines.some(
			(l) => l.startsWith("ERROR [GameScript]") && l.includes("got no target, assuming Sender!"),
		),
		`got: ${JSON.stringify(lines)}`,
	);
	assert.ok(
		lines.some((l) => l.startsWith("ERROR [GameScript]") && l.includes("Cannot display resource!")),
		`got: ${JSON.stringify(lines)}`,
	);
	// control: real target + non-empty src list -> silent, displays
	const fullSrc = { isEmpty: () => false, randomRef: () => 4242 };
	const r2 = rt({ target: sender, srcList: fullSrc });
	const ok = capture(() =>
		handlers.floatmessagernd(sender, act({ resref0Parameter: "SRC01" }), r2),
	);
	assert.equal(r2._displayed.length, 1);
	assert.ok(!ok.lines.some((l) => l.includes("GameScript")));
});

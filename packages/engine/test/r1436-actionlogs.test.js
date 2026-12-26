// r1436 — rule-12: seven Actions.cpp guard logs that the port dropped or rephrased
// are restored verbatim (owner + message, File.cpp:NNNN cites in ActionLinks.js):
// ClearActions target WARNING + objects[1] dump (Actions.cpp:3647–3648),
// SetGabber else WARNING (:4045), SetItemFlags item-not-found ERROR (:4325),
// UseContainer "No container selected!" / "Could not get close enough!" (:5817/:5822),
// SetNoOneOnTrigger no-trigger WARNING + dump (:6564–6566),
// SetToken2DA "Cannot find {}.2da." (:7669), AddStoreItem store ERROR (:7820).
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	setMainLogLevel,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { actionLinksBatch } from "../src/core/GameScript/ActionLinks.js";
import { Actor, Point, ScriptableType } from "../src/index.js";

const { ST_ACTOR } = ScriptableType;
const handlers = Object.fromEntries(actionLinksBatch.map(([name, fn]) => [name, fn]));

function capture(fn) {
	const lines = [];
	toggleLogging(true);
	addLogWriter({
		writeLogMessage(m) {
			const levelName = Object.keys(LogLevel).find((k) => LogLevel[k] === m.level) ?? m.level;
			lines.push(`${levelName} [${m.owner ?? ""}] ${m.message ?? ""}`);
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

function mkActor() {
	const a = new Actor({});
	a.activate();
	a.released = 0;
	const orig = a.releaseCurrentAction.bind(a);
	a.releaseCurrentAction = () => {
		a.released++;
		return orig();
	};
	return a;
}

const act = (o = {}) => ({
	int0Parameter: 0,
	int1Parameter: 0,
	int2Parameter: 0,
	string0Parameter: "",
	string1Parameter: "",
	resref0Parameter: "",
	resref1Parameter: "",
	pointParameter: new Point(0, 0),
	actionID: 0,
	flags: 0,
	objects: [null, null, null],
	...o,
});

test("r1436 clearactions logs Couldn't find target + dumps objects[1] (Actions.cpp:3647-3648)", () => {
	const sender = mkActor();
	const rt = { matching: { getScriptableFromObject: () => null, game: {} } };
	const { lines } = capture(() =>
		handlers.clearactions(sender, act({ objects: [null, { objectName: "Foo" }, null] }), rt),
	);
	assert.ok(
		lines.some((l) => l === "WARNING [GameScript] Couldn't find target for ClearActions!"),
		JSON.stringify(lines),
	);
	assert.ok(
		lines.some((l) => l.startsWith("DEBUG [GameScript] Object: Foo")),
		"objects[1]->dump() logged",
	);
});

test("r1436 setgabber logs Can't set gabber! when not in dialog (Actions.cpp:4045)", () => {
	const sender = mkActor();
	const tar = mkActor();
	const spoken = [];
	const rt = {
		matching: { getScriptableFromObject: () => tar, game: {} },
		gameControl: {
			inDialog: () => false,
			dialogHandler: { setSpeaker: (a) => spoken.push(a) },
		},
	};
	const { lines } = capture(() => handlers.setgabber(sender, act(), rt));
	assert.deepEqual(lines, ["WARNING [GameScript] Can't set gabber!"]);
	assert.equal(spoken.length, 0);

	// in dialog: SetSpeaker runs, no log
	rt.gameControl.inDialog = () => true;
	const ok = capture(() => handlers.setgabber(sender, act(), rt));
	assert.deepEqual(ok.lines, []);
	assert.deepEqual(spoken, [tar]);
});

test("r1436 setitemflags logs Item not found in inventory (Actions.cpp:4325)", () => {
	const sender = mkActor();
	const tar = mkActor();
	tar.inventory = { findItem: () => -1, changeItemFlag: () => {} };
	const rt = { matching: { getScriptableFromObject: () => tar, game: {} } };
	const { lines } = capture(() =>
		handlers.setitemflags(
			sender,
			act({
				resref0Parameter: "ITEM01",
				string0Parameter: "ITEM01",
				objects: [null, { objectName: "T" }, null],
			}),
			rt,
		),
	);
	assert.ok(
		lines.some(
			(l) =>
				l === `ERROR [GameScript] Item ITEM01 not found in inventory of ${tar.getScriptName()}`,
		),
		JSON.stringify(lines),
	);
});

test("r1436 usecontainer logs No container selected! / Could not get close enough! (Actions.cpp:5817,5822)", () => {
	const sender = mkActor();
	const rt = {
		matching: { game: {} },
		inCutSceneMode: () => false,
		getCurrentContainer: () => null,
	};
	const none = capture(() => handlers.usecontainer(sender, act(), rt));
	assert.ok(
		none.lines.some((l) => l === "WARNING [GameScript] No container selected!"),
		JSON.stringify(none.lines),
	);
	assert.equal(sender.released, 1, "ReleaseCurrentAction ran");

	const far = capture(() =>
		handlers.usecontainer(sender, act({ int2Parameter: 21 }), {
			...rt,
			getCurrentContainer: () => ({ containerType: 0, getScriptName: () => "C" }),
		}),
	);
	assert.ok(
		far.lines.some((l) => l === "WARNING [GameScript] Could not get close enough to container!"),
		JSON.stringify(far.lines),
	);
	assert.equal(sender.released, 2);
});

test("r1436 setnooneontrigger logs Script error: No trigger named (Actions.cpp:6564-6566)", () => {
	const sender = mkActor();
	sender.getCurrentArea = () => ({ getTileMap: () => ({ getInfoPoint: () => null }) });
	const rt = { matching: { game: {} } };
	const { lines } = capture(() =>
		handlers.setnooneontrigger(
			sender,
			act({ objects: [null, { objectName: "TRAP01", objectFields: [], objectFilters: [] }, null] }),
			rt,
		),
	);
	assert.ok(
		lines.some((l) => l === 'WARNING [Actions] Script error: No trigger named "TRAP01"'),
		JSON.stringify(lines),
	);
	assert.ok(
		lines.some((l) => l.startsWith("DEBUG [GameScript] Int0:")),
		"parameters->dump() logged",
	);
});

test("r1436 settoken2da logs Cannot find {}.2da. (Actions.cpp:7669)", () => {
	const sender = mkActor();
	const rt = {
		matching: { game: {} },
		gameData: { loadTable: () => null },
	};
	const { lines } = capture(() =>
		handlers.settoken2da(
			sender,
			act({ resref0Parameter: "TOKENS", string0Parameter: "TOKENS" }),
			rt,
		),
	);
	assert.deepEqual(lines, ["ERROR [Actions] Cannot find TOKENS.2da."]);
});

test("r1436 addstoreitem logs AddStoreItem: store cannot be opened! (Actions.cpp:7820)", () => {
	const sender = mkActor();
	const rt = {
		matching: { game: {} },
		gameData: { getStore: () => null },
	};
	const { lines } = capture(() =>
		handlers.addstoreitem(sender, act({ resref0Parameter: "STORE01" }), rt),
	);
	assert.deepEqual(lines, ["ERROR [GameScript] AddStoreItem: store STORE01 cannot be opened!"]);
});

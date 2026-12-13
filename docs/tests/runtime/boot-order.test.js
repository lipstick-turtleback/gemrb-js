// SPDX-License-Identifier: GPL-2.0-or-later
// docs/engine/mechanics/runtime/boot-order.md — the order inside one `HandleFlags`
// pass (`core/Interface.cpp:816–894`), the queue-only `SetupLoadGame` (:2500–2504)
// and the `clearNextScript` seam boot-order.md §3 rule 5 keeps for headless drivers.
//
// `packages/engine/test/interface-handleflags.test.js` pins each branch on its own;
// this file pins the *sequence* the page lists in §1.4, which no engine test asserts:
// EF_CONTROL first, then detach + timer reset, LOADGAME, ENTERGAME, CHANGESCRIPT.
import assert from "node:assert/strict";
import test from "node:test";
import {
	clearNextScript,
	EventFlags,
	getEventFlag,
	getNextScript,
	getQuitFlag,
	handleFlags,
	QuitFlags,
	setEventFlagValue,
	setNextScript,
	setQuitFlag,
	setupLoadGame,
} from "../../../packages/engine/src/core/Interface.js";

/** Every test starts from a quiet Interface: no flags, no armed script, no events. */
function reset() {
	setQuitFlag(QuitFlags.NORMAL);
	clearNextScript();
	setEventFlagValue(0);
}

test("SetupLoadGame only queues: the load happens in the next flag pass (:845–851, :2500–2504)", () => {
	reset();
	const loads = [];
	setupLoadGame("save9");
	assert.equal(getQuitFlag() & QuitFlags.LOADGAME, QuitFlags.LOADGAME, "the flag is raised");
	assert.deepEqual(loads, [], "nothing loads at queue time");

	handleFlags({
		loadGame: (save) => loads.push(save),
		resetTimer: () => {},
		detachGameControl: () => {},
	});
	assert.deepEqual(loads, ["save9"], "the pass hands the queued save to LoadGame");
	assert.equal(getQuitFlag() & QuitFlags.LOADGAME, 0, "and the flag drains");

	handleFlags({ loadGame: (save) => loads.push(save) });
	assert.deepEqual(loads, ["save9"], "the holder was reset, so a second pass loads nothing");
});

test("one pass runs detach → timer → load → enter → script, and clears EF_CONTROL first (:817–894)", () => {
	reset();
	setEventFlagValue(EventFlags.SELECTION | EventFlags.ACTION); // stale queued events
	setupLoadGame("save9");
	setNextScript("Start2");
	setQuitFlag(getQuitFlag() | QuitFlags.ENTERGAME);

	const order = [];
	handleFlags({
		game: {},
		detachGameControl: () => order.push("detach"),
		resetTimer: () => order.push("timer"),
		loadGame: (save) => order.push(`load:${save}`),
		closeAllWindows: () => order.push("closeAll"),
		enterGame: () => order.push("enterGame"),
		guiscript: {
			loadScript: (script) => order.push(`loadScript:${script}`),
			runFunction: (script, fn) => order.push(`run:${script}.${fn}`),
		},
	});
	assert.deepEqual(order, [
		"detach",
		"timer",
		"load:save9",
		"closeAll",
		"enterGame",
		"loadScript:Start2",
		"run:Start2.OnLoad",
	]);
	// the pass began with `EventFlag = EF_CONTROL`, which wipes every queued event
	assert.equal(getEventFlag() & EventFlags.CONTROL, EventFlags.CONTROL);
	assert.equal(
		getEventFlag() & (EventFlags.SELECTION | EventFlags.ACTION),
		0,
		"stale events were cleared before the handlers ran",
	);
});

test("clearNextScript disarms the armed Start so no script runs (:889–893, boot-order §3 rule 5)", () => {
	reset();
	setNextScript("Start");
	assert.equal(getNextScript(), "Start");
	clearNextScript();
	assert.equal(getNextScript(), "");
	assert.equal(getQuitFlag() & QuitFlags.CHANGESCRIPT, 0, "the flag goes with the name");

	const calls = [];
	handleFlags({
		guiscript: {
			loadScript: (script) => calls.push(`loadScript:${script}`),
			runFunction: (script, fn) => calls.push(`run:${script}.${fn}`),
		},
	});
	assert.deepEqual(calls, [], "an empty pass runs no OnLoad");
});

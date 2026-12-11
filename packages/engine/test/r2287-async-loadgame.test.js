// SPDX-License-Identifier: GPL-2.0-or-later
// r2287 (BO-6): upstream's HandleFlags runs LoadGame synchronously and enters the loaded
// game in the same pass (Interface.cpp:845–884). The port's load is async, so the pass
// must stop after QF_LOADGAME and resume — QF_ENTERGAME and QF_CHANGESCRIPT included —
// only once the load settles; meanwhile the frame only draws windows.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
	destroyInterface,
	getQuitFlag,
	handleFlags,
	isLoadPending,
	mainLoopFrame,
	QuitFlags,
	setNextScript,
	setQuitFlag,
	setTimer,
	setTimerClock,
	setupLoadGame,
} from "../src/core/Interface.js";

const tick = () => new Promise((r) => setImmediate(r));

function frame(seams, calls) {
	return mainLoopFrame({
		getMilliseconds: () => 0,
		flagsSeams: {
			game: {},
			resetTimer: () => calls.push("reset"),
			detachGameControl: () => calls.push("detach"),
			...seams,
		},
		drawWindows: () => calls.push("draw"),
		gameLoopSeams: {},
		frameClock: { now: 100 },
	});
}

test("QF_ENTERGAME resumes the suspended flag pass without another timer sweep or detach", async (t) => {
	t.after(() => destroyInterface());
	const calls = [];
	let loaded = false;
	let finish;
	const seams = {
		loadGame: () => {
			calls.push("load");
			return new Promise((resolve) => {
				finish = () => {
					loaded = true;
					resolve();
				};
			});
		},
		enterGame: () => calls.push(`enter loaded=${loaded}`),
		guiscript: { loadScript: () => {}, runFunction: (m, f) => calls.push(`${m}.${f}`) },
	};
	setQuitFlag(QuitFlags.NORMAL);
	setupLoadGame({ name: "x" });
	setQuitFlag(getQuitFlag() | QuitFlags.ENTERGAME);
	setNextScript("GUIWORLD"); // a pending CHANGESCRIPT waits too

	frame(seams, calls);
	assert.equal(isLoadPending(), true);
	assert.deepEqual(calls, ["detach", "reset", "load", "draw"]);
	setTimerClock(() => 0);
	setTimer(() => calls.push("timer"), 10, 0);
	frame(seams, calls);
	handleFlags({ game: {}, enterGame: () => calls.push("early enter") });
	assert.deepEqual(calls, ["detach", "reset", "load", "draw", "draw"]);
	assert.ok(getQuitFlag() & QuitFlags.ENTERGAME, "QF_ENTERGAME is still queued");

	finish();
	await tick();
	assert.equal(isLoadPending(), false);
	frame(seams, calls);
	assert.deepEqual(calls.slice(5), ["enter loaded=true", "GUIWORLD.OnLoad", "draw"]);
	assert.equal(getQuitFlag() & (QuitFlags.ENTERGAME | QuitFlags.CHANGESCRIPT), 0);
	frame(seams, calls);
	assert.deepEqual(calls.slice(8), ["timer", "draw"]);
});

test("a failed async LoadGame drops QF_ENTERGAME instead of entering an empty game", async () => {
	const calls = [];
	const seams = {
		loadGame: () => Promise.reject(new Error("bad save")),
		enterGame: () => calls.push("enter"),
	};
	setQuitFlag(QuitFlags.NORMAL);
	setupLoadGame({ name: "x" });
	setQuitFlag(getQuitFlag() | QuitFlags.ENTERGAME);
	frame(seams, calls);
	await tick();
	assert.equal(isLoadPending(), false);
	assert.equal(getQuitFlag() & QuitFlags.ENTERGAME, 0);
	frame(seams, calls);
	assert.equal(calls.includes("enter"), false);
});

test("a synchronous LoadGame keeps upstream's single pass", () => {
	const calls = [];
	setQuitFlag(QuitFlags.NORMAL);
	setupLoadGame({ name: "x" });
	setQuitFlag(getQuitFlag() | QuitFlags.ENTERGAME);
	frame({ loadGame: () => calls.push("load"), enterGame: () => calls.push("enter") }, calls);
	assert.deepEqual(calls, ["detach", "reset", "load", "enter", "draw"]);
	assert.equal(isLoadPending(), false);
});

test("a rejected load from a destroyed Interface cannot clear the next session's enter flag", async () => {
	let failOldLoad;
	setupLoadGame({ name: "old save" });
	frame(
		{
			loadGame: () =>
				new Promise((_resolve, reject) => {
					failOldLoad = reject;
				}),
		},
		[],
	);
	assert.equal(isLoadPending(), true);
	destroyInterface();
	const pendingAfterDestroy = isLoadPending();

	setQuitFlag(QuitFlags.ENTERGAME);
	failOldLoad(new Error("old save failed"));
	await tick();
	assert.equal(pendingAfterDestroy, false);
	assert.equal(getQuitFlag(), QuitFlags.ENTERGAME);
	const calls = [];
	frame({ enterGame: () => calls.push("enter new game") }, calls);
	assert.deepEqual(calls, ["detach", "reset", "enter new game", "draw"]);
});

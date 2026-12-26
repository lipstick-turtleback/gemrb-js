// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { fakePage } from "../testing/fake-page.js";

const DONE = 0;
const IN_COMBAT = 3;

/** A running game whose saves end when the test says so. */
async function playing(t, { result = DONE, storage = true, canSave = 0, travels = false } = {}) {
	const page = fakePage(t, {
		phase: "playing",
		address: "http://host/?area=AR0700&save=save/old&shader=off",
	});
	const { createSaving } = await import("./saving.js");
	const calls = [];
	const game = {
		travels,
		eng: {
			guiHooks: {},
			canSave: () => canSave,
			reportSaved: (quick) => calls.push(`reported ${quick}`),
		},
		hud: {
			openSaveWindow: () => calls.push("save window"),
			openLoadWindow: () => calls.push("load window"),
		},
		focus: () => calls.push("focus"),
		preview: () => "picture",
	};
	const saves = storage && {
		commitNow: async (write) => {
			await write();
			return typeof result === "function" ? result() : result;
		},
		whenIdle: async () => calls.push("idle"),
	};
	const saving = createSaving(game, {
		saves: saves || null,
		unavailable: "no storage here",
		source: { game: "/other" },
	});
	return { ...page, game, eng: game.eng, saving, calls };
}

test("one save at a time, and the buttons rest meanwhile", async (t) => {
	const { byId, saving } = await playing(t);
	let finish;
	const first = saving.gate(
		() =>
			new Promise((resolve) => {
				finish = resolve;
			}),
	);
	assert.equal(saving.busy, true);
	assert.ok(byId("save-game").disabled && byId("load-game").disabled);
	assert.equal(await saving.gate(() => assert.fail("a second writer")), null);
	finish("slot");
	assert.equal(await first, "slot");
	assert.equal(saving.busy, false);
	assert.ok(!byId("save-game").disabled && !byId("load-game").disabled);

	await assert.rejects(
		saving.gate(() => Promise.reject(new Error("full"))),
		/full/,
	);
	assert.equal(saving.busy, false, "a failed save does not block the next");
});

test("without storage nothing is saved, and the button says why", async (t) => {
	const { byId, saving, eng } = await playing(t, { storage: false });
	assert.equal(byId("save-game").disabled, true);
	assert.equal(byId("save-game").title, "no storage here");
	assert.equal(await saving.save(() => assert.fail("must not write"), "yes", "no"), false);
	assert.equal(eng.onSaveRequested, undefined);
	assert.equal(byId("load-game").disabled, false, "saves of the game's folder can still be loaded");
});

test("the status line tells how a save ended", async (t) => {
	const good = await playing(t);
	assert.equal(await good.saving.save(() => {}, "Saved", "Not saved"), true);
	assert.equal(good.byId("status").textContent, "Saved");

	const refused = await playing(t, { result: IN_COMBAT });
	assert.equal(await refused.saving.save(() => {}, "Saved", "Not saved"), false);
	assert.notEqual(refused.byId("status").textContent, "Saved");

	const broken = await playing(t, {
		result() {
			throw new Error("disk full");
		},
	});
	assert.equal(await broken.saving.save(() => {}, "Saved", "Not saved"), false);
	assert.equal(broken.byId("status").textContent, "Not saved (disk full)");
	assert.equal(broken.saving.busy, false);
});

test("the Save button asks the game before it opens the window", async (t) => {
	const free = await playing(t);
	free.byId("save-game").click();
	assert.deepEqual(free.calls, ["focus", "save window"]);

	const fighting = await playing(t, { canSave: IN_COMBAT });
	fighting.byId("save-game").click();
	assert.deepEqual(fighting.calls, ["focus"], "no name is typed for nothing");
	assert.ok(fighting.byId("status").textContent);

	const leaving = await playing(t, { travels: true });
	leaving.byId("save-game").click();
	assert.deepEqual(leaving.calls, ["focus"]);
	assert.equal(leaving.byId("status").textContent, "Wait for the area to finish loading");
});

test("the engine's quick save and autosave go into the browser with a picture", async (t) => {
	const { eng, calls, byId } = await playing(t);
	const write = (picture, options) => calls.push([picture, options]);
	eng.onSaveRequested(write, "quicksave");
	await new Promise(setImmediate);
	assert.deepEqual(calls, [["picture", { displaySuccess: false }], "reported true"]);
	eng.onSaveRequested(write, "autosave");
	await new Promise(setImmediate);
	assert.equal(calls.length, 3, "an autosave is not reported to the player's log");
	assert.equal(byId("status").textContent, "Autosaved in browser storage");
});

test("a load goes to a new page with that save, wherever it was asked for (ONEENGINE-1)", async (t) => {
	const { eng, saving, calls, went } = await playing(t);
	assert.equal(eng.guiHooks.loadGame, saving.load, "the game's own Options and a death");
	void saving.load({ getName: () => "Slums", getPath: () => "save/000000007-Slums" });
	await new Promise(setImmediate);
	assert.deepEqual(calls, ["idle"], "a save that is being written is finished first");
	const [[how, address]] = went;
	assert.equal(how, "assign");
	const { searchParams } = new URL(address);
	assert.deepEqual(Object.fromEntries(searchParams), {
		shader: "off",
		game: "/other",
		save: "save/000000007-Slums",
	});
	assert.equal(JSON.parse(sessionStorage.getItem("grb.restart")).to, "game", "and it opens itself");
});

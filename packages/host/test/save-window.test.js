// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { createCharacterExportServices, createSaveWindowServices } from "../src/windows.js";

test("save-window writes and deletes run only inside the storage transaction", async () => {
	const slot = { getName: () => "Auto-Save" };
	const preview = { Frame: { w: 1, h: 1 } };
	const calls = [];
	let inTransaction = false;
	let reported = 0;
	const eng = {
		reportSaved: () => reported++,
		saveGame(...args) {
			assert.equal(inTransaction, true);
			calls.push(["save", ...args]);
			return 0;
		},
		deleteSaveGame(value) {
			assert.equal(inTransaction, true);
			calls.push(["delete", value]);
			return true;
		},
	};
	const runSave = async (write, _success, _failure, saved) => {
		assert.equal(inTransaction, false);
		inTransaction = true;
		try {
			const stored = (await write()) === 0;
			if (stored) saved?.();
			return stored;
		} finally {
			inTransaction = false;
		}
	};
	const services = createSaveWindowServices(eng, {}, runSave);

	assert.equal(await services.saveGame(slot, "Auto-Save", preview), true);
	assert.deepEqual(calls.pop(), ["save", "Auto-Save", slot, preview, { displaySuccess: false }]);
	assert.equal(await services.deleteSaveGame(slot), true);
	assert.deepEqual(calls.pop(), ["delete", slot]);
	assert.equal(reported, 1); // the game says so for a save, not for a deletion
	assert.deepEqual(calls, []);
});

test("save-window services refuse writes when browser save storage is unavailable", async () => {
	let called = false;
	const services = createSaveWindowServices(
		{
			saveGame() {
				called = true;
			},
			deleteSaveGame() {
				called = true;
			},
		},
		null,
		() => {
			called = true;
		},
	);
	assert.equal(await services.saveGame(null, "New", null), false);
	assert.equal(await services.deleteSaveGame({ getName: () => "Old" }), false);
	assert.equal(called, false);
});

test("character files share one save draft and return the engine result synchronously", async () => {
	const files = [];
	let exports = 0;
	let draft = false;
	const saves = {
		async commitNow(write) {
			exports++;
			draft = true;
			try {
				return write();
			} finally {
				draft = false;
			}
		},
		makeDirectorySync() {
			assert.ok(draft);
			return true;
		},
		writeFileSync(path) {
			assert.ok(draft);
			files.push(path);
			return true;
		},
	};
	const { runCharacterExport, writeCharacterFile } = createCharacterExportServices(saves);
	const result = runCharacterExport(() => {
		assert.ok(writeCharacterFile("gemrb/characters/Hero.chr", new Uint8Array([1])));
		assert.ok(writeCharacterFile("gemrb/characters/Hero.bio", new Uint8Array([2])));
		return 0;
	}, "Hero");
	assert.equal(result, 0);
	assert.equal(exports, 1);
	assert.deepEqual(files, ["gemrb/characters/Hero.chr", "gemrb/characters/Hero.bio"]);
});

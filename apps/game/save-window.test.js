// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { createSaveWindowServices } from "./gui-window.js";

test("save-window writes and deletes run only inside the storage transaction", async () => {
	const slot = { getName: () => "Auto-Save" };
	const preview = { Frame: { w: 1, h: 1 } };
	const calls = [];
	let inTransaction = false;
	const eng = {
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
	const runSave = async (write) => {
		assert.equal(inTransaction, false);
		inTransaction = true;
		try {
			return (await write()) === 0;
		} finally {
			inTransaction = false;
		}
	};
	const services = createSaveWindowServices(eng, {}, runSave);

	assert.equal(await services.saveGame(slot, "Auto-Save", preview), true);
	assert.deepEqual(calls.pop(), ["save", "Auto-Save", slot, preview, { displaySuccess: false }]);
	assert.equal(await services.deleteSaveGame(slot), true);
	assert.deepEqual(calls.pop(), ["delete", slot]);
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

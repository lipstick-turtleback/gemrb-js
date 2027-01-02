// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { fakeDir } from "@gemrb-js/test-kit/fake-folder";
import { installationOf, SaveFilesystem } from "../src/save-filesystem.js";
import { openSaveShelf, slotsOf, withoutSlot } from "../src/save-shelf.js";

test("the saves of a game are listed by slot, the newest first", () => {
	const file = (path, mtime) => ({ path, id: path, mtime });
	const slots = slotsOf({
		files: [
			file("save/000000004-In the Docks/BALDUR.gam", 10),
			file("save/000000004-In the Docks/BALDUR.bmp", 11),
			file("save/000000004-In the Docks/PORTRT0.bmp", 11),
			file("mpsave/000000001-Quick-Save/icewind2.gam", 20),
			file("save/000000005-Hell/WORLDM25.wmp", 5),
			file("characters/HERO.chr", 99),
		],
	});
	assert.deepEqual(slots, [
		{
			path: "mpsave/000000001-Quick-Save",
			name: "Quick-Save",
			time: 20,
			preview: null,
			expansion: false,
		},
		{
			path: "save/000000004-In the Docks",
			name: "In the Docks",
			time: 11,
			preview: "save/000000004-In the Docks/BALDUR.bmp",
			expansion: false,
		},
		{ path: "save/000000005-Hell", name: "Hell", time: 5, preview: null, expansion: true },
	]);
});

test("taking one slot out leaves those with a similar name", () => {
	const manifest = {
		revision: "one",
		files: [{ path: "save/000000001-A/x" }, { path: "save/000000001-AB/x" }],
		dirs: ["save", "save/000000001-A", "save/000000001-AB"],
		deleted: [],
	};
	const after = withoutSlot(manifest, "save/000000001-A");
	assert.deepEqual(after.files, [{ path: "save/000000001-AB/x" }]);
	assert.deepEqual(after.dirs, ["save", "save/000000001-AB"]);
	assert.deepEqual(after.deleted, ["save/000000001-a"]);
	assert.notEqual(after.revision, "one", "a window with the old list does not write over it");
});

test("the shelf shows and deletes what a game has saved, and another game's saves are not there", async () => {
	const disk = fakeDir();
	const root = async () => disk;
	const quiet = () => {};
	const files = (key) => ({
		openSync: () => ({
			size: key.length,
			readSync: () => new TextEncoder().encode(key),
			close() {},
		}),
		existsSync: () => false,
	});
	const open = (key) => new SaveFilesystem(files(key), { root, log: quiet });
	const bytes = new Uint8Array([1, 2, 3]);
	const first = open("one");
	await first.importSave([
		{ path: "save/000000001-Camp/baldur.gam", bytes },
		{ path: "save/000000001-Camp/baldur.bmp", bytes },
		{ path: "save/000000002-Inn/baldur.gam", bytes },
	]);
	await open("two").prepareSync();
	const shelf = async (key) =>
		openSaveShelf((await installationOf(files(key))).slice(0, 16), { root, log: quiet });
	const own = await shelf("one");
	assert.deepEqual(await (await shelf("two")).list(), []);
	const saves = await own.list();
	assert.deepEqual(saves.map(({ name }) => name).sort(), ["Camp", "Inn"]);
	const camp = saves.find(({ name }) => name === "Camp");
	assert.deepEqual(new Uint8Array(await (await own.preview(camp)).arrayBuffer()), bytes);
	await own.remove(camp);
	assert.deepEqual(
		(await own.list()).map(({ name }) => name),
		["Inn"],
	);
	const again = open("one");
	await again.prepareSync();
	assert.equal(again.existsSync("save/000000001-Camp"), false, "the engine does not find it");
	assert.equal(again.existsSync("save/000000002-Inn/baldur.gam"), true);
});

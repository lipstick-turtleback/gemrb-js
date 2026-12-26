// SPDX-License-Identifier: GPL-2.0-or-later
// Pins the two save-storage seams the Debug drawer needs (port additions, host tooling):
// `captureSave` runs the engine's save writer into a throwaway draft so a debug export can
// hand the produced slot files to a file on disk without touching browser storage, and
// `importSave` installs a ready-made `save/<slot>/…` tree so SaveGameIterator finds it.
// The storage invariants the ordinary save path relies on (published revisions only, no
// writes outside the save tree, no overwriting a slot) are asserted here too.

import assert from "node:assert/strict";
import test from "node:test";
import { MemoryFilesystem } from "@gemrb-js/formats/core/Resources/memory-fs.js";
import { fakeDir } from "@gemrb-js/test-kit/fake-folder";
import { SaveFilesystem } from "../src/save-filesystem.js";

const bytes = (text) => new TextEncoder().encode(text);

function game() {
	return new MemoryFilesystem()
		.addFile("chitin.key", "KEY")
		.addFile("save/000000001-Old/BALDUR.gam", "old game");
}

const text = (fs, path) => {
	const file = fs.openSync(path);
	return new TextDecoder().decode(file.readSync(0, file.size));
};

async function openStorage(opfs) {
	const fs = new SaveFilesystem(game(), { root: async () => opfs });
	await fs.prepareSync();
	return fs;
}

test("captureSave returns the files the save wrote and publishes nothing", async () => {
	const opfs = fakeDir();
	const fs = await openStorage(opfs);
	const { result, files } = fs.captureSave(() => {
		assert.equal(fs.makeDirectorySync("save/000000012-Export"), true);
		assert.equal(fs.writeFileSync("save/000000012-Export/BALDUR.gam", bytes("exported")), true);
		assert.equal(fs.writeFileSync("save/000000012-Export/BALDUR.sav", bytes("areas")), true);
		return 0;
	});

	assert.equal(result, 0);
	assert.deepEqual(
		[...files].map(([path, data]) => [path, new TextDecoder().decode(data)]),
		[
			["save/000000012-Export/BALDUR.gam", "exported"],
			["save/000000012-Export/BALDUR.sav", "areas"],
		],
		"only the new slot's files, never the inherited save or the installation",
	);
	// The capture is abandoned: the overlay, the manifest and a freshly opened instance all
	// still see exactly what they saw before it ran.
	assert.equal(fs.existsSync("save/000000012-Export"), false);
	assert.deepEqual(fs.listSync("save"), ["000000001-Old"]);
	assert.equal(text(fs, "save/000000001-Old/BALDUR.gam"), "old game");
	const later = await openStorage(opfs);
	assert.deepEqual(later.listSync("save"), ["000000001-Old"]);
});

test("captureSave reports a refused save instead of handing back a partial slot", async () => {
	const fs = await openStorage(fakeDir());
	const { result, files } = fs.captureSave(() => {
		fs.makeDirectorySync("save/000000012-Export");
		fs.writeFileSync("save/000000012-Export/BALDUR.gam", bytes("half written"));
		return 3; // CanSave refusal code, as the engine returns it
	});
	assert.equal(result, 3);
	assert.deepEqual([...files.keys()], ["save/000000012-Export/BALDUR.gam"]);
	assert.equal(fs.existsSync("save/000000012-Export"), false, "a refused save publishes nothing");
});

test("importSave installs a bundle's slot so the engine's slot scan finds it", async () => {
	const opfs = fakeDir();
	const base = game();
	const fs = new SaveFilesystem(base, { root: async () => opfs });
	await fs.prepareSync();
	const result = await fs.importSave([
		{ path: "save/000000012-Imported/BALDUR.gam", bytes: bytes("imported game") },
		{ path: "save/000000012-Imported/BALDUR.bmp", bytes: bytes("preview") },
	]);

	assert.deepEqual(result, { slots: ["000000012-Imported"], files: 2, refusal: null });
	assert.equal(text(fs, "save/000000012-Imported/BALDUR.gam"), "imported game");
	assert.deepEqual(fs.listSync("save").sort(), ["000000001-Old", "000000012-Imported"]);
	assert.equal(fs.isDirectorySync("save/000000012-Imported"), true, "the slot folder exists");
	assert.equal(typeof fs.modificationTimeSync("save/000000012-Imported/BALDUR.gam"), "number");
	// Case-insensitive VFS reads, like every save path the engine builds.
	assert.equal(text(fs, "save/000000012-imported/baldur.gam"), "imported game");

	// It is a real published revision: another tab and an untouched installation both see it.
	const later = await openStorage(opfs);
	assert.equal(text(later, "save/000000012-Imported/BALDUR.gam"), "imported game");
	assert.throws(() => base.openSync("save/000000012-Imported/BALDUR.gam"), { code: "ENOENT" });
});

test("importSave refuses to overwrite a slot, leave the save tree or write nothing", async () => {
	const fs = await openStorage(fakeDir());
	await fs.importSave([{ path: "save/000000012-Imported/BALDUR.gam", bytes: bytes("first") }]);

	const overwrite = await fs.importSave([
		{ path: "save/000000012-Imported/BALDUR.gam", bytes: bytes("second") },
	]);
	assert.deepEqual(overwrite.slots, []);
	assert.match(overwrite.refusal, /no usable save file/u);
	assert.equal(text(fs, "save/000000012-Imported/BALDUR.gam"), "first", "the slot is untouched");

	for (const [path, data] of [
		["gemrb/characters/Hero.chr", bytes("nope")],
		["save/BALDUR.gam", bytes("nope")],
		["save/000000013-Empty/BALDUR.gam", new Uint8Array(0)],
	]) {
		const result = await fs.importSave([{ path, bytes: data }]);
		assert.equal(result.files, 0, `${path} is refused`);
		assert.equal(result.refusal, "no usable save file in the bundle", `${path} is refused by name`);
	}
	// `..` is resolved lexically by the one path helper every filesystem shares
	// (audit-platform-portability UNI-1), so an archive cannot climb out of `save/`.
	const climb = await fs.importSave([
		{ path: "../save/000000013-Escape/BALDUR.gam", bytes: bytes("escaped") },
	]);
	assert.deepEqual(climb.slots, ["000000013-Escape"]);
	assert.equal(text(fs, "save/000000013-Escape/BALDUR.gam"), "escaped");
	assert.deepEqual(fs.listSync("save").sort(), [
		"000000001-Old",
		"000000012-Imported",
		"000000013-Escape",
	]);
});

test("importSave keeps the files it writes when one entry of the batch is refused", async () => {
	const fs = await openStorage(fakeDir());
	const result = await fs.importSave([
		{ path: "save/000000014-Partly/BALDUR.gam", bytes: bytes("gam") },
		{ path: "elsewhere/000000014-Partly/BALDUR.sav", bytes: bytes("outside the save tree") },
	]);
	assert.deepEqual(result, { slots: ["000000014-Partly"], files: 1, refusal: null });
	assert.deepEqual(fs.listSync("save").sort(), ["000000001-Old", "000000014-Partly"]);
	assert.equal(fs.existsSync("elsewhere"), false);
});

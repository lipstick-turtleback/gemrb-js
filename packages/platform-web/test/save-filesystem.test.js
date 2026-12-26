// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { MemoryFilesystem } from "@gemrb-js/formats/core/Resources/memory-fs.js";
import { fakeDir } from "@gemrb-js/test-kit/fake-folder";
import { SaveFilesystem } from "../src/save-filesystem.js";
import { testSaveRoundTrip } from "./save-filesystem-fixtures.js";

const text = (fs, path) => {
	const file = fs.openSync(path);
	return new TextDecoder().decode(file.readSync(0, file.size));
};

function game(key = "KEY") {
	return new MemoryFilesystem()
		.addFile("chitin.key", key)
		.addFile("save/000000001-Old/BALDUR.gam", "old game")
		.addFile("save/000000001-Old/BALDUR.bmp", "old bmp");
}

test("a stored name is found in the game's files and in the saves over them (NAMELIST-1)", async () => {
	const base = game();
	base.realNameSync = (path) => {
		const [name, ...dirs] = path.split("/").reverse();
		const names = base.listSync(dirs.reverse().join("/"));
		return names.find((stored) => stored.toLowerCase() === name.toLowerCase()) ?? null;
	};
	const fs = new SaveFilesystem(base, { root: async () => fakeDir() });
	await fs.prepareSync();
	await fs.commit(() => {
		fs.makeDirectorySync("save/000000007-New");
		fs.writeFileSync("save/000000007-New/BALDUR.gam", Uint8Array.of(1));
		fs.unlinkSync("save/000000001-Old/BALDUR.bmp");
		return 0;
	});
	const names = {
		"CHITIN.key": "chitin.key",
		"save/000000001-old/baldur.GAM": "BALDUR.gam",
		"save/000000001-old/baldur.bmp": null,
		"SAVE/000000007-new": "000000007-New",
		"save/000000007-new/baldur.gam": "BALDUR.gam",
		"save/none": null,
	};
	for (const [path, name] of Object.entries(names)) assert.equal(fs.realNameSync(path), name, path);
	delete base.realNameSync;
	assert.equal(fs.realNameSync("CHITIN.key"), undefined, "this one has to be asked for a listing");
});

test("browser saves share a store by installation KEY and overlay original data", async () => {
	const base = game();
	const opfs = fakeDir();
	const fs = new SaveFilesystem(base, { root: async () => opfs });
	await fs.prepareSync();
	assert.equal(
		await fs.commit(() => {
			assert.equal(fs.makeDirectorySync("save/000000007-New"), true);
			assert.equal(
				fs.writeFileSync("save/000000007-New/BALDUR.gam", new TextEncoder().encode("new game")),
				true,
			);
			assert.equal(text(fs, "save/000000007-new/baldur.gam"), "new game");
			assert.deepEqual(fs.listSync("save").sort(), ["000000001-Old", "000000007-New"]);
			assert.equal(fs.writeFileSync("nowhere/x.bin", Uint8Array.of(1)), false);
			assert.equal(fs.makeDirectorySync("a/b"), false);

			assert.equal(fs.unlinkSync("save/000000001-Old/BALDUR.gam"), true);
			assert.equal(fs.unlinkSync("save/000000001-Old/BALDUR.bmp"), true);
			assert.equal(fs.removeDirectorySync("save/000000001-Old"), true);
			assert.equal(fs.removeDirectorySync("save"), false);
			// A subsequent overwrite can recreate the slot while unrelated base files stay hidden.
			assert.equal(fs.makeDirectorySync("save/000000001-Old"), true);
			assert.equal(
				fs.writeFileSync("save/000000001-Old/BALDUR.gam", new TextEncoder().encode("replacement")),
				true,
			);
			return 0;
		}),
		0,
	);
	assert.equal(text(base, "save/000000001-Old/BALDUR.gam"), "old game");
	assert.equal(text(fs, "chitin.key"), "KEY");

	const later = new SaveFilesystem(game(), { root: async () => opfs });
	await later.prepareSync();
	assert.equal(text(later, "save/000000007-New/BALDUR.gam"), "new game");
	assert.equal(text(later, "save/000000001-Old/BALDUR.gam"), "replacement");
	assert.throws(() => later.openSync("save/000000001-Old/BALDUR.bmp"), { code: "ENOENT" });

	const other = new SaveFilesystem(game("OTHER KEY"), { root: async () => opfs });
	await other.prepareSync();
	assert.deepEqual(other.listSync("save"), ["000000001-Old"]);
});

test("save metadata persists across publication, rewrites and slot renames", async (t) => {
	let now = 1000;
	t.mock.method(Date, "now", () => now);
	const opfs = fakeDir();
	const open = async () => {
		const fs = new SaveFilesystem(game(), { root: async () => opfs });
		await fs.prepareSync();
		return fs;
	};
	const fs = await open();
	const original = "save/000000008-Dated/BALDUR.gam";
	const renamed = "save/000000009-Renamed/BALDUR.gam";
	const write = (value) =>
		fs.commit(() => {
			assert.equal(fs.makeDirectorySync("save/000000008-Dated"), true);
			assert.equal(fs.writeFileSync(original, new TextEncoder().encode(value)), true);
			return 0;
		});
	await write("first");
	assert.equal(fs.modificationTimeSync(original), 1000);
	assert.equal((await open()).modificationTimeSync(original), 1000);

	now = 2000;
	await write("second");
	assert.equal(fs.modificationTimeSync(original), 2000);
	now = 3000;
	await fs.commit(() => {
		assert.equal(fs.renameDirectorySync("save/000000008-Dated", "save/000000009-Renamed"), true);
		return 0;
	});
	assert.equal(fs.modificationTimeSync(renamed), 2000, "renaming preserves the file timestamp");
	const reloaded = await open();
	assert.equal(reloaded.modificationTimeSync(renamed), 2000);
	assert.equal(reloaded.modificationTimeSync(original), null);
});

test("a failed engine save or OPFS commit preserves the previous slot and permits retries", async () => {
	let failOnManifest = false;
	const opfs = fakeDir((name) => {
		if (failOnManifest && name === "__saves.json") throw new Error("quota exceeded");
	});
	const open = async () => {
		const fs = new SaveFilesystem(game(), { root: async () => opfs });
		await fs.prepareSync();
		return fs;
	};
	const fs = await open();
	const path = "save/000000008-Two/BALDUR.sav";
	const write = (value, result = 0) =>
		fs.commit(() => {
			fs.makeDirectorySync("save/000000008-Two");
			assert.equal(fs.writeFileSync(path, new TextEncoder().encode(value)), true);
			return result;
		});
	failOnManifest = true;
	await assert.rejects(write("failed first save"), /quota exceeded/);
	assert.equal(fs.existsSync(path), false);
	failOnManifest = false;
	assert.equal(await write("first"), 0);
	assert.equal(await write("refused", 3), 3);
	assert.equal(text(fs, path), "first");

	failOnManifest = true;
	await assert.rejects(write("failed"), /quota exceeded/);
	assert.equal(text(fs, path), "first");
	const secondTab = await open();
	assert.equal(text(secondTab, path), "first");

	failOnManifest = false;
	await write("retry");
	await secondTab.commit(() => {
		assert.equal(text(secondTab, path), "retry");
		assert.equal(secondTab.writeFileSync("save/000000008-Two/BALDUR.gam", Uint8Array.of(42)), true);
		return 0;
	});
	const reloaded = await open();
	assert.equal(text(reloaded, path), "retry");
	assert.deepEqual(
		reloaded.openSync("save/000000008-Two/BALDUR.gam").readSync(0, 1),
		Uint8Array.of(42),
	);
});

test("autosave captures now, publishes in order, and detects changes from another tab", async () => {
	const opfs = fakeDir();
	const create = () => new SaveFilesystem(game(), { root: async () => opfs });
	const fs = create();
	await fs.prepareSync();
	const slot = "save/000000000-Auto-Save";
	const path = `${slot}/BALDUR.gam`;
	let gameTime = 1;
	const capture = () => {
		assert.equal(fs.makeDirectorySync(slot), true);
		assert.equal(fs.writeFileSync(path, Uint8Array.of(gameTime)), true);
		return 0;
	};
	const first = fs.commitNow(capture);
	gameTime = 2;
	assert.equal(fs.existsSync(path), false, "a captured slot stays private until publication");
	const second = fs.commitNow(capture);
	gameTime = 3;
	assert.deepEqual(await Promise.all([first, second]), [0, 0]);
	assert.deepEqual(fs.openSync(path).readSync(0, 1), Uint8Array.of(2));

	const other = create();
	await other.commit(() => {
		assert.equal(other.writeFileSync(path, Uint8Array.of(4)), true);
		return 0;
	});
	await assert.rejects(fs.commitNow(capture), /Save slots changed/);
	assert.deepEqual(fs.openSync(path).readSync(0, 1), Uint8Array.of(4));
	assert.equal(await fs.commitNow(capture), 0);
	assert.deepEqual(fs.openSync(path).readSync(0, 1), Uint8Array.of(3));
});

test("aging a slot moves its files without touching the mounted installation", async () => {
	const nativeSlot = "save/000000001-Quick-Save";
	const originalFile = `${nativeSlot}/extra/state`;
	const sourceMtime = new Date("2024-02-03T04:05:06.000Z").getTime();
	const base = game().addFile(originalFile, "installed", sourceMtime);
	let rejectManifest = false;
	const opfs = fakeDir((name) => {
		if (rejectManifest && name === "__saves.json") throw new Error("publish failed");
	});
	const open = () => new SaveFilesystem(base, { root: async () => opfs });
	const saved = open();
	const ageTwo = "save/000000002-Quick-Save";
	const ageThree = "save/000000003-Quick-Save";
	assert.equal(
		await saved.commit(() => {
			assert.equal(saved.renameDirectorySync(nativeSlot, ageTwo), true);
			return 0;
		}),
		0,
	);
	assert.equal(text(base, originalFile), "installed");
	assert.equal(saved.existsSync(originalFile), false);
	assert.equal(text(saved, `${ageTwo}/extra/state`), "installed");
	assert.equal(saved.modificationTimeSync(`${ageTwo}/extra/state`), sourceMtime);

	const age = () =>
		saved.commitNow(() => {
			assert.equal(saved.renameDirectorySync(ageTwo, ageThree), true);
			return 0;
		});
	rejectManifest = true;
	await assert.rejects(age(), /publish failed/);
	assert.equal(text(saved, `${ageTwo}/extra/state`), "installed");
	assert.equal(saved.existsSync(ageThree), false);
	rejectManifest = false;
	await age();
	const reloaded = open();
	await reloaded.prepareSync();
	assert.equal(text(reloaded, `${ageThree}/extra/state`), "installed");
	assert.equal(reloaded.modificationTimeSync(`${ageThree}/extra/state`), sourceMtime);
	assert.equal(reloaded.existsSync(ageTwo), false);
});

testSaveRoundTrip({
	label: "BG2:EE",
	flag: "GRB_TEST_EE",
	folder: "Baldur's Gate II Enhanced Edition",
	enhancedEdition: true,
});

test("the save overlay logs captured changes, publication and refused writes", async () => {
	const lines = [];
	const saved = new SaveFilesystem(game(), {
		root: async () => fakeDir(),
		log: (level, message, data) => lines.push({ level, message, data }),
	});
	await saved.prepareSync();
	assert.equal(saved.writeFileSync("save/x", new Uint8Array(1)), false);
	assert.deepEqual(lines.at(-1), {
		level: "error",
		message: "writeFile refused: save/x",
		data: { reason: "no save in progress" },
	});
	const result = await saved.commitNow(() => {
		saved.makeDirectorySync("save/000000007-New");
		saved.writeFileSync("save/000000007-New/BALDUR.gam", new Uint8Array([1]));
		return 0;
	});
	assert.equal(result, 0);
	const captured = lines.find((line) => line.message === "Engine save finished with 0");
	assert.equal(captured.data.changedFiles, 1);
	assert.equal(captured.data.rejectedWrites, 0);
	assert.deepEqual(captured.data.slotsAfter, ["save/000000007-New"]);
	const published = lines.find((line) => line.message.startsWith("Published save revision"));
	assert.equal(published.data.newFiles, 1);
	assert.equal(await saved.commitNow(() => 3), 3);
	assert.equal(lines.at(-1).message, "Engine save returned 3; nothing published");
});

test("a refusal outside the save tree is a warning, inside it an error (r1759b, read-only install)", async () => {
	const lines = [];
	const saved = new SaveFilesystem(game(), {
		root: async () => fakeDir(),
		log: (level, message, data) => lines.push({ level, message, data }),
	});
	await saved.prepareSync();
	// The engine's boot-time GemRB.log attempt (Logging.cpp:100–117) against a read-only
	// installation is an expected fallback, not a fault: the console must not go red for it.
	assert.equal(saved.writeFileSync("GemRB.log", new Uint8Array(0)), false);
	assert.deepEqual(lines.at(-1), {
		level: "warning",
		message: "writeFile refused: GemRB.log",
		data: { reason: "no save in progress" },
	});
	assert.equal(saved.appendFileSync("GemRB.log", new Uint8Array(1)), false);
	assert.equal(lines.at(-1).level, "warning");
	// A save file written outside a draft stays an error: the save pipeline lost its capture.
	assert.equal(saved.writeFileSync("save/x", new Uint8Array(1)), false);
	assert.equal(lines.at(-1).level, "error");
});

test("slot deletes outside a draft are allowed for save paths (DeleteSaveGame)", async () => {
	const lines = [];
	const saved = new SaveFilesystem(game(), {
		root: async () => fakeDir(),
		log: (level, message, data) => lines.push({ level, message, data }),
	});
	await saved.prepareSync();
	await saved.commitNow(() => {
		saved.makeDirectorySync("save/000000007-A");
		saved.writeFileSync("save/000000007-A/BALDUR.gam", new Uint8Array(1));
		return 0;
	});
	assert.ok(saved.isDirectorySync("save/000000007-A"));

	// no draft: DeleteSaveGame's DelTree + RemoveDirectory must still work
	assert.equal(saved.unlinkSync("save/000000007-A/BALDUR.gam"), true);
	assert.equal(saved.existsSync("save/000000007-A/BALDUR.gam"), false);
	assert.equal(saved.removeDirectorySync("save/000000007-A"), true);
	assert.equal(saved.isDirectorySync("save/000000007-A"), false);
	await saved.whenIdle(); // the queued manifest publish
	assert.equal(await saved.refresh().then(() => saved.isDirectorySync("save/000000007-A")), false);
	assert.ok(!lines.some((line) => line.message.startsWith("unlink refused")));

	// writes and deletes outside the save tree stay refused
	assert.equal(saved.unlinkSync("data/anything.txt"), false);
	assert.equal(lines.at(-1).message, "unlink refused: data/anything.txt");
});

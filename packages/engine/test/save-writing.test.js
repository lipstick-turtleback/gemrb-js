// SPDX-License-Identifier: GPL-2.0-or-later
// Save writing foundations: the platform write seam under VFS/PosixFile, BMPWriter,
// and SaveGameIterator's slot creation (SaveGameIterator.cpp:385–446,547–714).

import assert from "node:assert/strict";
import test from "node:test";
import { GEM_ERROR, GEM_OK } from "../src/core/errors.js";
import { MemoryFilesystem } from "../src/core/Resources/memory-fs.js";
import { doSaveGame, SaveGameIterator } from "../src/core/SaveGameIterator.js";
import { Sprite2D } from "../src/core/Sprite2D.js";
import { FileStream } from "../src/core/Streams/FileStream.js";
import {
	delTree,
	dirExists,
	fileExists,
	makeDirectories,
	makeDirectory,
	removeDirectory,
	setPlatformFilesystem,
	unlinkFile,
} from "../src/core/System/VFS.js";
import { setVideoDriver, Video } from "../src/core/Video/Video.js";
import { HCStrings } from "../src/includes/strrefs.js";
import { BMPImporter } from "../src/plugins/BMPImporter/BMPImporter.js";
import { BMPWriter } from "../src/plugins/BMPWriter/BMPWriter.js";

function bmp(width, height, pixel) {
	const row = (width * 3 + 3) & ~3;
	const bytes = new Uint8Array(54 + row * height);
	const header = new DataView(bytes.buffer);
	header.setUint16(0, 0x4d42, true);
	header.setUint32(2, bytes.length, true);
	header.setUint32(10, 54, true);
	header.setUint32(14, 40, true);
	header.setUint32(18, width, true);
	header.setUint32(22, height, true);
	header.setUint16(26, 1, true);
	header.setUint16(28, 24, true);
	for (let y = 0; y < height; y++)
		for (let x = 0; x < width; x++) bytes.set(pixel(x, y), 54 + y * row + x * 3);
	return bytes;
}

function mount(t) {
	const fs = new MemoryFilesystem();
	setPlatformFilesystem(fs);
	setVideoDriver(
		new Video({
			createSprite: (frame, pixels, format) => new Sprite2D(frame, pixels, format, frame.w * 4),
		}),
	);
	t.after(() => {
		setPlatformFilesystem(null);
		setVideoDriver(null);
	});
	return fs;
}

function sprite(bytes) {
	const importer = new BMPImporter();
	assert.ok(importer.import({ name: "TEST", bytes }));
	return importer.getSprite2D();
}

test("VFS writes go through the platform seam like mkdir/unlink/rmdir", (t) => {
	const fs = mount(t);
	assert.equal(makeDirectory("save/slot"), false, "mkdir needs the parent");
	assert.equal(makeDirectories("save/slot"), true);
	assert.equal(dirExists("save/slot"), true);
	assert.equal(makeDirectory("save/slot"), true, "EEXIST counts as success");

	const out = new FileStream();
	assert.equal(out.create("save/slot/baldur.gam"), true);
	out.writeDword(0x454d4147);
	out.writeWord(7);
	assert.equal(fileExists("save/slot/baldur.gam"), true, "fopen wb creates the file at once");
	out.close();
	assert.deepEqual([...fs.files.get("save/slot/baldur.gam").bytes], [0x47, 0x41, 0x4d, 0x45, 7, 0]);

	// r+b keeps the bytes and rewrites in place (FileStream::Modify).
	const rw = new FileStream();
	assert.equal(rw.modify("save/slot/baldur.gam"), true);
	rw.seek(4, 0);
	rw.writeWord(0x0102);
	rw.close();
	assert.deepEqual([...fs.files.get("save/slot/baldur.gam").bytes].slice(4), [2, 1]);

	fs.addFile("save/slot/keep/inner.txt", "x");
	delTree("save/slot", true, (name) => name.toLowerCase().endsWith(".gam"));
	assert.equal(fileExists("save/slot/baldur.gam"), false, "onlySave removes saved extensions");
	delTree("save/slot", false);
	assert.equal(fileExists("save/slot/keep/inner.txt"), true, "DelTree does not descend");
	assert.equal(removeDirectory("save/slot"), false, "rmdir refuses a non-empty directory");
	assert.equal(unlinkFile("save/slot/keep/inner.txt"), true);
	assert.equal(removeDirectory("save/slot/keep"), true);
	assert.equal(removeDirectory("save/slot"), true);
	assert.equal(removeDirectory("save/slot"), true, "ENOENT counts as removed");
	assert.equal(dirExists("save/slot"), false);
});

test("a read-only host cannot open files for writing", (t) => {
	mount(t);
	setPlatformFilesystem({
		existsSync: () => false,
		isDirectorySync: () => false,
		listSync: () => [],
		openSync() {
			throw new Error("missing");
		},
	});
	assert.equal(new FileStream().create("save/x.bmp"), false);
	assert.equal(makeDirectory("save"), false);
});

test("BMPWriter writes 24-bit bottom-up rows padded to four bytes", (t) => {
	const fs = mount(t);
	fs.makeDirectorySync("out");
	const write = (name, spr) => {
		const out = new FileStream();
		assert.ok(out.create(`out/${name}.bmp`));
		new BMPWriter().putImage(out, spr);
		out.close();
		return fs.files.get(`out/${name}.bmp`).bytes;
	};
	// No padding: the writer reproduces the importer's input byte for byte.
	const even = bmp(4, 2, () => [64, 64, 64]);
	assert.deepEqual([...write("even", sprite(even))], [...even]);

	// Three pixels are nine bytes, padded to twelve; colours and row order survive.
	const odd = bmp(3, 2, (x, y) => [10 * x, 100 + y, 200]);
	const bytes = write("odd", sprite(odd));
	assert.equal(bytes.length, 54 + 12 * 2);
	assert.equal(new DataView(bytes.buffer).getUint32(2, true), bytes.length);
	assert.deepEqual([...bytes], [...odd]);
});

function slotServices(overrides = {}) {
	const messages = [];
	const saved = [];
	return {
		messages,
		saved,
		services: {
			prefix: "baldur",
			worldMapName: ["worldmap"],
			enhancedEdition: true,
			time: { hour_sec: 300 },
			tokens: new Map(),
			getString: () => "",
			getStringReference: (ref) => ref,
			loadTable: () => ({ getRowCount: () => 6 }),
			displayMsgCentered: (ref) => messages.push(ref),
			doSaveGame(path) {
				saved.push(path);
				const out = new FileStream();
				out.create(`${path}/BALDUR.bmp`);
				out.writeDword(0);
				out.close();
				return true;
			},
			...overrides,
		},
	};
}

test("CreateSaveGame numbers new slots after savegame.2da and existing saves", (t) => {
	const fs = mount(t);
	const { services, messages, saved } = slotServices();
	const iterator = new SaveGameIterator(services);

	// savegame.2da has six rows, so the first free index is 7.
	assert.equal(iterator.createSaveGame(null, "Chapter One", null), GEM_OK);
	assert.deepEqual(saved, ["save/000000007-Chapter One"]);
	assert.deepEqual(messages, [HCStrings.SaveSuccess]);

	fs.makeDirectorySync("save/000000012-Old");
	fs.addFile("save/000000012-Old/BALDUR.BMP", new Uint8Array(1));
	assert.equal(iterator.createSaveGame(null, "Next", null), GEM_OK);
	assert.equal(saved.at(-1), "save/000000013-Next");

	// Overwriting reuses the index and replaces the folder's files.
	fs.addFile("save/000000012-Old/STALE.ARE", "x");
	const old = iterator.getSaveGames().find((s) => s.getSaveID() === 12);
	assert.equal(iterator.createSaveGame(old, "Renamed", null), GEM_OK);
	assert.equal(saved.at(-1), "save/000000012-Renamed");
	assert.equal(dirExists("save/000000012-Old"), false);
	assert.equal(fileExists("save/000000012-Renamed/BALDUR.bmp"), true);
	assert.deepEqual(
		iterator.getSaveGames().map((s) => s.getSaveID()),
		[7, 12, 13],
	);
});

test("CreateSaveGame reports refusals and failures", (t) => {
	mount(t);
	const refused = slotServices({ canSave: () => 3 });
	const iterator = new SaveGameIterator(refused.services);
	assert.equal(iterator.createSaveGame(null, "Fight", null), 3, "CanSave code returned");
	assert.equal(iterator.createSaveGame(null, "", null, true), GEM_ERROR, "empty name");
	assert.equal(iterator.createSaveGame(null, "Forced", null, true), GEM_OK, "force overrides");

	const failing = slotServices({ doSaveGame: () => false });
	assert.equal(new SaveGameIterator(failing.services).createSaveGame(null, "Bad", null), GEM_ERROR);
	assert.deepEqual(failing.messages, [HCStrings.CantSave]);
});

test("DoSaveGame swaps areas out, writes state, then portraits and the preview", (t) => {
	const fs = mount(t);
	fs.makeDirectorySync("slot");
	const image = sprite(bmp(2, 2, () => [1, 2, 3]));
	const calls = [];
	const pc = (portrait) => ({ copyPortrait: (small) => (small ? portrait : null) });
	const game = {
		getLoadedMapCount: () => 2,
		getMap: (i) => `map${i}`,
		getPartySize: () => 3,
		getPC: (i) => [pc(image), pc(null), pc(image)][i],
	};
	const services = {
		game,
		gameNameResRef: "BALDUR",
		cachePath: "cache",
		swapoutArea: (map) => calls.push(`swap ${map}`) && false,
		saveAllStores: () => calls.push("stores"),
		writeWorldMap: (path) => calls.push(`wmp ${path}`) && false,
		compressSave: (path, running) => calls.push(`sav ${path} ${running}`) && false,
		writeGame: (path) => calls.push(`gam ${path}`) && false,
	};
	assert.equal(doSaveGame("slot", true, image, services), true);
	assert.deepEqual(calls, [
		"swap map1",
		"swap map0",
		"stores",
		"wmp slot",
		"sav slot true",
		"gam slot",
	]);
	assert.deepEqual(fs.listSync("slot").sort(), ["BALDUR.bmp", "PORTRT0.bmp", "PORTRT2.bmp"]);

	// The EEs write the world map into the cache for the SAV; a failure stops the save.
	calls.length = 0;
	const ee = { ...services, hasEEEffects: true, compressSave: () => calls.push("sav") };
	assert.equal(doSaveGame("slot", false, image, ee), false);
	assert.deepEqual(calls, ["swap map1", "swap map0", "stores", "wmp cache", "sav"]);
});

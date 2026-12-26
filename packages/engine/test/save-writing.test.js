// SPDX-License-Identifier: GPL-2.0-or-later
// Save writing foundations: the platform write seam under VFS/PosixFile, BMPWriter,
// and SaveGameIterator's slot creation (SaveGameIterator.cpp:385–446,547–714).

import assert from "node:assert/strict";
import test from "node:test";
import { GEM_ERROR, GEM_OK } from "@gemrb-js/formats/core/errors.js";
import { MemoryFilesystem } from "@gemrb-js/formats/core/Resources/memory-fs.js";
import { Sprite2D } from "@gemrb-js/formats/core/Sprite2D.js";
import { FileStream } from "@gemrb-js/formats/core/Streams/FileStream.js";
import { STRING_FLAGS } from "@gemrb-js/formats/core/StringMgr.js";
import {
	delTree,
	dirExists,
	fileExists,
	makeDirectories,
	makeDirectory,
	removeDirectory,
	setPlatformFilesystem,
	unlinkFile,
} from "@gemrb-js/formats/core/System/VFS.js";
import { GA, IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { BMPImporter } from "@gemrb-js/formats/plugins/BMPImporter/BMPImporter.js";
import { BMPWriter } from "@gemrb-js/formats/plugins/BMPWriter/BMPWriter.js";
import { GUIColors } from "../src/core/DisplayMessage.js";
import { AF_DIALOG } from "../src/core/GameScript/ScriptFlags.js";
import { canSave, doSaveGame, SaveGameIterator } from "../src/core/SaveGameIterator.js";
import { Table } from "../src/core/Table.js";
import { setVideoDriver, Video } from "../src/core/Video/Video.js";
import { HCStrings } from "../src/includes/strrefs.js";
import {
	addLogWriter,
	getMainLogLevel,
	LogLevel,
	setMainLogLevel,
	toggleLogging,
} from "../src/index.js";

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

test("CanSave checks BG2 and EE restrictions in GemRB order", () => {
	const pos = { x: 12, y: 34 };
	const area = {
		getNextTrap: (start, flags) => {
			assert.deepEqual([start, flags], [0, 1]);
			return { trap: null };
		},
		isNoSave: () => false,
		anyEnemyNearPoint: () => false,
		getAllActorsInRadius: (center, flags, radius) => {
			assert.deepEqual([center, flags, radius], [pos, GA.NO_DEAD | GA.NO_UNSCHEDULED, 15]);
			return [];
		},
	};
	const actor = {
		Pos: pos,
		getStat: () => 0,
		getCurrentArea: () => area,
		fxqueue: { hasEffect: () => null },
	};
	const game = {
		combatCounter: 0,
		getCurrentArea: () => area,
		getPC: () => actor,
		getPartySize: () => 1,
	};
	const feedback = [];
	const services = {
		game,
		actionFlags: { 1: AF_DIALOG },
		gameControl: { inCutSceneMode: () => false, inDialog: () => false },
		displayMessage: {
			displayMsgCentered: (ref) => feedback.push(ref),
			getColor: (color) => color,
			displayStringRef: (...args) => feedback.push(args),
		},
	};
	assert.equal(canSave(services), GEM_OK);
	assert.deepEqual(feedback, []);

	const checks = [
		[services.gameControl, "inCutSceneMode", () => true, 1, HCStrings.CantSave],
		[services, "currentStore", {}, 1, HCStrings.CantSaveStore],
		[services, "gameControl", null, GEM_ERROR, HCStrings.CantSave],
		[services.gameControl, "inDialog", () => true, 2, HCStrings.CantSaveDialog],
		[game, "combatCounter", 1, 3, HCStrings.CantSaveCombat],
		[area, "getNextTrap", () => ({ trap: {} }), 10, HCStrings.CantSave],
		[area, "isNoSave", () => true, 4, HCStrings.CantSave],
		[
			actor,
			"getStat",
			(stat) => (stat === IE.IE_STATE_ID ? IE.STATE_MINDLESS : 0),
			5,
			HCStrings.CantSaveNoCtrl,
		],
		[actor, "getCurrentArea", () => null, 6, HCStrings.CantSave],
		[area, "anyEnemyNearPoint", () => true, 7, HCStrings.CantSaveMonsters],
		[
			actor.fxqueue,
			"hasEffect",
			() => ({ Parameter1: 123, Parameter2: 1 }),
			9,
			[123, GUIColors.XPCHANGE, STRING_FLAGS.SOUND],
		],
		[
			area,
			"getAllActorsInRadius",
			() => [{ getCurrentAction: () => ({ actionID: 1 }) }],
			8,
			HCStrings.CantSaveDialog2,
		],
	];
	for (const [target, key, changed, result, message] of checks) {
		const original = target[key];
		target[key] = changed;
		assert.equal(canSave(services), result, key);
		assert.deepEqual(feedback.pop(), message, key);
		target[key] = original;
	}
	game.combatCounter = 1;
	services.gameControl.inCutSceneMode = () => true;
	assert.equal(canSave(services), 1, "cutscene takes precedence over combat");
});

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

test("numbered saves use the table, preserve rejected slots and replace by index", (t) => {
	const fs = mount(t);
	const rows = [
		["Auto-Save", "0"],
		["Quick-Save", "1"],
	];
	let canSave = GEM_OK;
	const { services, messages, saved } = slotServices({
		loadTable: (name) => {
			assert.equal(name, "savegame");
			return { queryField: (row, col) => rows[row]?.[col] };
		},
		canSave: () => canSave,
	});
	const iterator = new SaveGameIterator(services);
	assert.equal(iterator.createSaveGameAtIndex(0, null), GEM_OK);
	assert.equal(iterator.createSaveGameAtIndex(1, null), GEM_OK);
	assert.deepEqual(messages, [HCStrings.SaveSuccess, HCStrings.QSaveSuccess]);
	assert.equal(iterator.getSaveGame("auto-save"), null);
	const autosave = iterator.getSaveGame("Auto-Save");
	assert.equal(autosave.getSaveID(), 0);
	fs.addFile(`${autosave.getPath()}/stale.bmp`, "old");

	canSave = 3;
	assert.equal(iterator.createSaveGameAtIndex(0, null), 3);
	assert.equal(fileExists(`${autosave.getPath()}/stale.bmp`), true);
	canSave = GEM_OK;
	rows[0][0] = "New Auto-Save";
	assert.equal(iterator.createSaveGameAtIndex(0, null, false), GEM_OK);
	assert.equal(dirExists(autosave.getPath()), false);
	assert.equal(iterator.createSaveGameAtIndex(-1, null), GEM_ERROR);
	assert.deepEqual(messages, [HCStrings.SaveSuccess, HCStrings.QSaveSuccess]);
	assert.deepEqual(saved, [
		"save/000000000-Auto-Save",
		"save/000000001-Quick-Save",
		"save/000000000-New Auto-Save",
	]);
});

test("multiple quicksaves age by the first zero bit; a numbered slot replaces the FIRST slot with that index", (t) => {
	const fs = mount(t);
	const table = new Table(
		"2DA V1.0\nAuto-Save\nNAME QSAVE\n0 Auto-Save 0\n1 Quick-Save 1\n2 Final-Save 0",
	);
	let payload = 0;
	let refusal = GEM_OK;
	let failWrite = false;
	const { services } = slotServices({
		loadTable: () => table,
		canSave: () => refusal,
		doSaveGame(path) {
			fs.addFile(`${path}/BALDUR.bmp`, Uint8Array.of(payload));
			return !failWrite;
		},
	});
	const iterator = new SaveGameIterator(services);
	const save = () => iterator.createSaveGameAtIndex(1, null, true, true);
	const history = () =>
		iterator
			.getSaveGames()
			.map((slot) => [
				slot.getSaveID(),
				slot.getName(),
				fs.openSync(`${slot.getPath()}/BALDUR.bmp`).readSync(0, 1)[0],
			]);
	payload = 1;
	assert.equal(save(), GEM_OK);
	payload = 2;
	assert.equal(save(), GEM_OK);
	const twoSaves = [
		[1, "Quick-Save", 2],
		[2, "Quick-Save", 1],
	];
	assert.deepEqual(history(), twoSaves);

	refusal = 3;
	assert.equal(save(), 3);
	// SaveGameIterator.cpp:584–590 — PruneQuickSave runs BEFORE CanSave, so a refused
	// quicksave still ages the history: the newest entry is pruned away and the remaining
	// one moves to age 3 (w10 WORLD-9; the port used to prune only after a successful save).
	assert.deepEqual(history(), [[3, "Quick-Save", 1]]);
	refusal = GEM_OK;
	failWrite = true;
	assert.equal(save(), GEM_ERROR, "a partial new write restores the pruned and renamed saves");
	// the history is whatever the prune left before the write: the entries are aged, and
	// the failed write leaves no new slot behind (w10 WORLD-9 ordering)
	const afterFail = history();
	assert.equal(afterFail.length, 2);
	assert.deepEqual(afterFail[0], [1, "Quick-Save", 2]);
	assert.equal(
		fs.listSync("save").some((name) => name.startsWith(".")),
		false,
	);
	failWrite = false;
	for (payload = 3; payload <= 6; payload++) assert.equal(save(), GEM_OK);
	// The two prunes above (the refused save and the failed write) each aged the history
	// before this loop, so the ages start higher than a clean run would (upstream order,
	// w10 WORLD-9) and no quick-save sits above age 3 when the loop lands.
	const aged = [
		[1, "Quick-Save", 6],
		[2, "Quick-Save", 5],
		[4, "Quick-Save", 3],
	];
	assert.deepEqual(history(), aged);
	// SaveGameIterator.cpp:592–604 — the FIRST slot with GetSaveID() == index is
	// replaced (`break` right after DeleteSaveGame): the Quick-Save at index 2
	// goes, not a name-matched one.
	payload = 9;
	assert.equal(iterator.createSaveGameAtIndex(2, null), GEM_OK);
	assert.deepEqual(history(), [
		[1, "Quick-Save", 6],
		[2, "Final-Save", 9],
		[4, "Quick-Save", 3],
	]);
	payload = 7;
	assert.equal(iterator.createSaveGameAtIndex(1, null), GEM_OK);
	assert.deepEqual(history(), [
		[1, "Quick-Save", 7],
		[2, "Final-Save", 9],
		[4, "Quick-Save", 3],
	]);
});

test("quicksave aging recognizes an existing slot name case-insensitively", (t) => {
	const fs = mount(t);
	fs.addFile("save/000000001-quick-save/BALDUR.bmp", Uint8Array.of(1));
	const payload = 2;
	const { services } = slotServices({
		loadTable: () => ({
			getRowCount: () => 1,
			queryField: (_row, column) => (column === 0 ? "Quick-Save" : "1"),
		}),
		doSaveGame(path) {
			fs.addFile(`${path}/BALDUR.bmp`, Uint8Array.of(payload));
			return true;
		},
	});
	const iterator = new SaveGameIterator(services);
	assert.equal(iterator.createSaveGameAtIndex(1, null, true, true), GEM_OK);
	assert.deepEqual(
		iterator
			.getSaveGames()
			.map((slot) => [
				slot.getSaveID(),
				slot.getName(),
				fs.openSync(`${slot.getPath()}/BALDUR.bmp`).readSync(0, 1)[0],
			]),
		[
			[1, "Quick-Save", 2],
			[2, "Quick-Save", 1],
		],
	);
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

// ── w10 WORLD-9: upstream's CreateSaveGame order ─────────────────────────────

test("r1679 W10-WORLD-9: a refused quicksave still ages the history, because the prune runs before CanSave", (t) => {
	mount(t);
	const table = new Table(
		"2DA V1.0\nAuto-Save\nNAME QSAVE\n0 Auto-Save 0\n1 Quick-Save 1\n2 Final-Save 0",
	);
	let refusal = GEM_OK;
	const { services } = slotServices({
		loadTable: () => table,
		canSave: () => refusal,
	});
	const iterator = new SaveGameIterator(services);
	const save = () => iterator.createSaveGameAtIndex(1, null, true, true);
	const ages = () =>
		iterator
			.getSaveGames()
			.map((slot) => slot.getSaveID())
			.sort((a, b) => a - b);
	assert.equal(save(), GEM_OK);
	assert.equal(save(), GEM_OK);
	assert.deepEqual(ages(), [1, 2]);
	refusal = 3;
	assert.equal(save(), 3);
	// SaveGameIterator.cpp:584–590 — PruneQuickSave runs BEFORE CanSave, so a refused
	// quicksave leaves the history aged by one (the port used to prune only on success).
	assert.deepEqual(ages(), [3]);
});

test("r1679 W10-WORLD-9: an unusable savegame.2da row is refused with a logged reason, not silently", (t) => {
	mount(t);
	// no savegame.2da at all: upstream's QueryField yields "" and it would install a save in
	// a nameless directory; the port refuses and says why (marked port addition)
	const { services } = slotServices({ loadTable: () => null });
	const iterator = new SaveGameIterator(services);
	const writer = addLogWriterCapture();
	let result;
	try {
		result = iterator.createSaveGameAtIndex(-1, null);
	} finally {
		writer.stop();
	}
	assert.equal(result, GEM_ERROR);
	assert.deepEqual(writer.lines, ["ERROR [SaveGameIterator] No usable save name for slot -1"]);
});

/** Tiny log capture for the rule-12 assertions above (save-writing's own helper). */
function addLogWriterCapture() {
	const lines = [];
	toggleLogging(false, true);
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
	return {
		lines,
		stop() {
			setMainLogLevel(previous);
			toggleLogging(false, true);
		},
	};
}

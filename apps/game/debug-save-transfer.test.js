// SPDX-License-Identifier: GPL-2.0-or-later
// Pins the Debug drawer's save transfer: the export runs the engine's own save writer and
// hands the resulting slot files to the host's file seam, and the import installs a picked
// bundle into save storage and loads it through the ordinary slot path. Everything the
// browser owns is faked here, so the whole flow is exercised headlessly (rule 8).

import assert from "node:assert/strict";
import test from "node:test";
import { packZip } from "../../packages/platform-web/src/zip.js";
import { createDebugSaveTransfer } from "./debug-save-transfer.js";
import { buildSaveBundle, readSaveBundle } from "./save-bundle.js";

const STAMP = new Date("2026-01-02T13:45:01Z");
const SLOT = "000000012-Export 2026-01-02 13-45-01";
const bytesOf = (text) => new TextEncoder().encode(text);

function slotFiles(folder = SLOT) {
	return new Map([
		[`save/${folder}/BALDUR.gam`, bytesOf("game state")],
		[`save/${folder}/BALDUR.sav`, bytesOf("areas")],
		[`save/${folder}/BALDUR.bmp`, bytesOf("preview")],
	]);
}

function fakeLog() {
	const lines = [];
	/** The line as the real logger would render it (`{}` placeholders filled). */
	const render = (line) => {
		let next = 0;
		return String(line.format).replaceAll("{}", () => String(line.args[next++]));
	};
	const push =
		(level) =>
		(owner, format, ...args) =>
			lines.push({ level, owner, format, args });
	const matches = (line, pattern) => pattern.test(`${line.owner}: ${render(line)}`);
	return {
		lines,
		render,
		message: push("message"),
		warning: push("warning"),
		error: push("error"),
		event: (level, owner, _data, format, ...args) =>
			lines.push({ level: "event", owner, format, args }),
		has: (level, pattern) => lines.some((line) => line.level === level && matches(line, pattern)),
	};
}

function fakeEngine({ results = [0], slots = [] } = {}) {
	const calls = [];
	return {
		game: { currentArea: "AR0700" },
		gameType: "bg2",
		calls,
		getSaveGames: () => slots,
		saveGame(name, save, preview, options) {
			calls.push({ name, save, preview, options });
			return results.length > 1 ? results.shift() : results[0];
		},
	};
}

function fakeSaves({ files = slotFiles(), taken = [], importResult = null } = {}) {
	const captured = [];
	const imported = [];
	return {
		captured,
		imported,
		files,
		listSync: () => [...taken],
		captureSave(save) {
			const result = save();
			captured.push(result);
			return { result, files: result === 0 ? files : new Map() };
		},
		async importSave(entries) {
			imported.push(entries);
			if (importResult) return importResult;
			return {
				slots: [...new Set(entries.map(({ path }) => path.split("/")[1]))],
				files: entries.length,
				refusal: null,
			};
		},
	};
}

const slotObject = (folder = SLOT) => ({
	getName: () => folder.slice(10),
	getPath: () => `save/${folder}`,
});

test("the export writes the engine's own save files into one bundle", async () => {
	const log = fakeLog();
	const saves = fakeSaves();
	const eng = fakeEngine();
	const written = [];
	const statuses = [];
	const transfer = createDebugSaveTransfer({
		eng,
		saves,
		runSave: (task) => Promise.resolve(task()),
		screenshotPreview: () => "preview-sprite",
		setStatus: (text) => statuses.push(text),
		log,
		now: () => STAMP,
		writeFile: async (bytes, name) => {
			written.push({ bytes, name });
			return `/downloads/${name}`;
		},
	});

	assert.equal(await transfer.exportSave(), true);
	assert.equal(eng.calls.length, 1, "the engine save runs once");
	assert.equal(eng.calls[0].name, `Export ${"2026-01-02 13-45-01"}`);
	assert.equal(eng.calls[0].preview, "preview-sprite");
	assert.deepEqual(eng.calls[0].options, { displaySuccess: false, force: false });
	assert.equal(written.length, 1);
	assert.equal(written[0].name, "gemrb-debug-save-2026-01-02-13-45-01.zip");
	const { entries, meta } = await readSaveBundle(written[0].bytes);
	assert.deepEqual(
		entries.map(({ path }) => path),
		[...saves.files.keys()],
		"every file the save wrote is in the bundle, under its engine path",
	);
	assert.equal(meta.area, "AR0700");
	assert.equal(meta.game, "bg2");
	assert.equal(meta.slot, `save/${SLOT}`);
	assert.match(statuses.at(-1), /Exported 3 save files/u);
	assert.ok(log.has("message", /Debug export wrote/u));
});

test("a save refused by CanSave is retried past it, and the retry says so", async () => {
	const log = fakeLog();
	const eng = fakeEngine({ results: [3, 0] });
	const saves = fakeSaves();
	const written = [];
	const transfer = createDebugSaveTransfer({
		eng,
		saves,
		runSave: (task) => Promise.resolve(task()),
		log,
		now: () => STAMP,
		writeFile: async (bytes, name) => {
			written.push(name);
			return name;
		},
	});

	assert.equal(await transfer.exportSave(), true);
	assert.deepEqual(
		eng.calls.map(({ options }) => options.force),
		[false, true],
		"the faithful attempt runs first, the forced one only after the refusal",
	);
	assert.ok(log.has("warning", /CanSave refused the debug export \(3\); retrying past it/u));
	assert.equal(written.length, 1);
});

test("a failed engine save writes no file and names the result", async () => {
	const log = fakeLog();
	const eng = fakeEngine({ results: [-1] });
	const written = [];
	const statuses = [];
	const transfer = createDebugSaveTransfer({
		eng,
		saves: fakeSaves(),
		runSave: (task) => Promise.resolve(task()),
		setStatus: (text) => statuses.push(text),
		log,
		writeFile: async (bytes, name) => {
			written.push(name);
			return name;
		},
	});

	assert.equal(await transfer.exportSave(), false);
	assert.deepEqual(written, [], "a failed save never reaches the download shelf");
	assert.ok(log.has("error", /the engine's save returned -1/u));
	assert.deepEqual(statuses, ["Could not capture the game state"]);
});

test("the export refuses by name when browser save storage is missing", async () => {
	const log = fakeLog();
	const statuses = [];
	const transfer = createDebugSaveTransfer({
		eng: fakeEngine(),
		saves: null,
		setStatus: (text) => statuses.push(text),
		log,
	});
	assert.equal(await transfer.exportSave(), false);
	assert.ok(log.has("warning", /browser save storage is not available/u));
	assert.match(statuses[0], /Debug save unavailable/u);
});

test("a host save guard that refuses the capture leaves no trace", async () => {
	const log = fakeLog();
	const eng = fakeEngine();
	const written = [];
	const transfer = createDebugSaveTransfer({
		eng,
		saves: fakeSaves(),
		// The host's exclusive runner answers null when another save is in flight.
		runSave: async () => null,
		log,
		writeFile: async (bytes, name) => {
			written.push(name);
			return name;
		},
	});
	assert.equal(await transfer.exportSave(), false);
	assert.deepEqual(written, []);
	assert.equal(eng.calls.length, 0);
});

test("the import installs the picked bundle into save storage and loads the slot", async () => {
	const log = fakeLog();
	const saves = fakeSaves();
	const slots = [slotObject()];
	const loaded = [];
	const statuses = [];
	const bundle = buildSaveBundle({ entries: bundleEntries(), date: STAMP });
	const transfer = createDebugSaveTransfer({
		eng: { ...fakeEngine(), getSaveGames: () => slots },
		saves,
		loadFromSlot: async (slot) => loaded.push(slot.getPath()),
		setStatus: (text) => statuses.push(text),
		log,
		readFile: async () => ({ name: "export.zip", bytes: bundle }),
	});

	assert.equal(await transfer.importSave(), true);
	assert.equal(saves.imported.length, 1);
	assert.deepEqual(
		saves.imported[0].map(({ path }) => path),
		[`save/${SLOT}/BALDUR.gam`, `save/${SLOT}/BALDUR.sav`],
	);
	assert.deepEqual(loaded, [`save/${SLOT}`]);
	assert.deepEqual(statuses, ["Loading Export 2026-01-02 13-45-01…"]);
	assert.ok(log.has("message", /Imported 'export.zip'/u));
});

function bundleEntries(folder = SLOT) {
	return [
		{ path: `save/${folder}/BALDUR.gam`, bytes: bytesOf("game state") },
		{ path: `save/${folder}/BALDUR.sav`, bytes: bytesOf("areas") },
	];
}

test("the import never overwrites a slot that already exists", async () => {
	const saves = fakeSaves({ taken: [SLOT] });
	const loaded = [];
	const transfer = createDebugSaveTransfer({
		eng: {
			...fakeEngine(),
			getSaveGames: () => [slotObject("000000013-Export 2026-01-02 13-45-01")],
		},
		saves,
		loadFromSlot: async (slot) => loaded.push(slot.getPath()),
		log: fakeLog(),
		readFile: async () => ({
			name: "export.zip",
			bytes: buildSaveBundle({ entries: bundleEntries(), date: STAMP }),
		}),
	});

	assert.equal(await transfer.importSave(), true);
	assert.deepEqual(
		saves.imported[0].map(({ path }) => path),
		[
			"save/000000013-Export 2026-01-02 13-45-01/BALDUR.gam",
			"save/000000013-Export 2026-01-02 13-45-01/BALDUR.sav",
		],
	);
	assert.deepEqual(loaded, ["save/000000013-Export 2026-01-02 13-45-01"]);
});

test("an imported slot the engine will not list is reported, not loaded", async () => {
	const log = fakeLog();
	const loaded = [];
	const statuses = [];
	const transfer = createDebugSaveTransfer({
		eng: { ...fakeEngine(), getSaveGames: () => [] },
		saves: fakeSaves(),
		loadFromSlot: async (slot) => loaded.push(slot.getPath()),
		setStatus: (text) => statuses.push(text),
		log,
		readFile: async () => ({
			name: "export.zip",
			bytes: buildSaveBundle({ entries: bundleEntries(), date: STAMP }),
		}),
	});

	assert.equal(await transfer.importSave(), false);
	assert.deepEqual(loaded, []);
	assert.ok(log.has("error", /does not list it as a slot/u));
	assert.match(statuses[0], /cannot be loaded/u);
});

test("a bundle with no game state, a non-zip file and a cancelled picker all refuse cleanly", async () => {
	const log = fakeLog();
	const transfer = (readFile) =>
		createDebugSaveTransfer({
			eng: fakeEngine(),
			saves: fakeSaves(),
			loadFromSlot: async () => {},
			log,
			readFile,
		});

	assert.equal(
		await transfer(async () => ({
			name: "areas-only.zip",
			bytes: buildSaveBundle({
				entries: [{ path: `save/${SLOT}/BALDUR.sav`, bytes: bytesOf("areas") }],
				date: STAMP,
			}),
		})).importSave(),
		false,
	);
	assert.ok(log.has("error", /no <GameName>\.gam file/u));

	assert.equal(
		await transfer(async () => ({ name: "notes.txt", bytes: bytesOf("just text") })).importSave(),
		false,
	);
	assert.ok(log.has("error", /not a save bundle/u));

	assert.equal(await transfer(async () => null).importSave(), false);
	assert.ok(log.has("event", /cancelled/u));
});

test("a bundle edited after its export still imports, and says what changed", async () => {
	const log = fakeLog();
	const saves = fakeSaves();
	const loaded = [];
	const exported = buildSaveBundle({ entries: bundleEntries(), date: STAMP });
	const tampered = Uint8Array.from(exported);
	// Flip a byte of the GAM payload: the archive still unpacks, the manifest CRC no longer fits.
	const needle = bytesOf("game state");
	const at = tampered.findIndex((_, index) =>
		needle.every((byte, offset) => tampered[index + offset] === byte),
	);
	tampered[at] ^= 0xff;
	const transfer = createDebugSaveTransfer({
		eng: { ...fakeEngine(), getSaveGames: () => [slotObject()] },
		saves,
		loadFromSlot: async (slot) => loaded.push(slot.getPath()),
		log,
		readFile: async () => ({ name: "edited.zip", bytes: tampered }),
	});

	assert.equal(await transfer.importSave(), true);
	assert.ok(log.has("warning", /was changed after it was exported/u));
	assert.deepEqual(loaded, [`save/${SLOT}`]);
});

test("a bundle whose manifest is damaged still imports, and the log says so", async () => {
	const log = fakeLog();
	const loaded = [];
	const bundle = packZip([
		{ path: `save/${SLOT}/BALDUR.gam`, bytes: bytesOf("game state") },
		{ path: "debug-export.json", bytes: bytesOf("{ not json") },
	]);
	const transfer = createDebugSaveTransfer({
		eng: { ...fakeEngine(), getSaveGames: () => [slotObject()] },
		saves: fakeSaves(),
		loadFromSlot: async (slot) => loaded.push(slot.getPath()),
		log,
		readFile: async () => ({ name: "damaged.zip", bytes: bundle }),
	});

	assert.equal(await transfer.importSave(), true);
	assert.ok(log.has("warning", /unreadable debug-export\.json/u));
	assert.deepEqual(loaded, [`save/${SLOT}`]);
});

test("two transfers cannot run at once", async () => {
	let release;
	const pending = new Promise((resolve) => {
		release = resolve;
	});
	const transfer = createDebugSaveTransfer({
		eng: fakeEngine(),
		saves: fakeSaves(),
		runSave: (task) => Promise.resolve(task()),
		log: fakeLog(),
		now: () => STAMP,
		writeFile: async (_bytes, name) => {
			await pending;
			return name;
		},
	});
	const first = transfer.exportSave();
	assert.equal(await transfer.exportSave(), false, "the second click is refused, not interleaved");
	release();
	assert.equal(await first, true);
	assert.equal(transfer.isBusy(), false);
});

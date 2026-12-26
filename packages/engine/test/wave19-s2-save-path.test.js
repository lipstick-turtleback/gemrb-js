// Wave 19 W19-S2-01 — the save root is PathJoin(config.SavePath, SaveDir()).
//
// All four slot-path sites in SaveGameIterator read `services.savePath ?? ""` and no builder in
// the tree supplied that key, so every slot path was `PathJoin("", SaveDir())` — the bare
// relative "save". A configured `Save Path=` was therefore ignored (saves landed in the game
// install), and on a read-only GamePath every save failed at `makeDirectory`. Upstream joins
// `core->config.SavePath` at each site (`SaveGameIterator.cpp:267, 323, 345, 553, 674`), a value
// `InterfaceConfig.cpp:297` / `InterfaceConfig.js:265` computes.
//
// The seam is the `savePath` service key. `boot.js` must carry `savePath: config.SavePath`
// (the coordinator owns that file); this pin supplies the key directly.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { GEM_OK } from "@gemrb-js/formats/core/errors.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	removeLogWriter,
	setMainLogLevel,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { MemoryFilesystem } from "@gemrb-js/formats/core/Resources/memory-fs.js";
import { FileStream } from "@gemrb-js/formats/core/Streams/FileStream.js";
import { dirExists, setPlatformFilesystem } from "@gemrb-js/formats/core/System/VFS.js";
import { SaveGameIterator } from "../src/core/SaveGameIterator.js";
import { Table } from "../src/core/Table.js";

function mount(t) {
	const filesystem = new MemoryFilesystem();
	setPlatformFilesystem(filesystem);
	t.after(() => setPlatformFilesystem(null));
	return filesystem;
}

/** Engine Log capture (the rule-12 half of the pin). */
function captureLogs(fn) {
	const lines = [];
	const writer = {
		writeLogMessage(m) {
			lines.push(m.message ?? "");
		},
		flush() {},
	};
	toggleLogging(true);
	addLogWriter(writer);
	const previous = getMainLogLevel();
	setMainLogLevel(LogLevel.INTERNAL);
	try {
		return { lines, result: fn() };
	} finally {
		setMainLogLevel(previous);
		removeLogWriter(writer); // rule 21: the writer does not outlive the test
	}
}

function slotServices(overrides = {}) {
	const saved = [];
	return {
		saved,
		services: {
			prefix: "baldur",
			enhancedEdition: true,
			tokens: new Map(),
			loadTable: () => ({ getRowCount: () => 6 }),
			displayMsgCentered() {},
			doSaveGame(path) {
				saved.push(path);
				// the preview IsSaveGameSlot (:214–260) wants before it lists a folder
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

test("W19-S2-01: a supplied SavePath roots every slot path (rescan, prune, create)", (t) => {
	const fs = mount(t);
	fs.addFile("custom/save/000000004-Old/BALDUR.BMP", new Uint8Array(1));
	// A slot at the host root, where the rootless join used to look: with a configured
	// SavePath it is a different directory and must not be listed.
	fs.addFile("save/000000005-GameRoot/BALDUR.BMP", new Uint8Array(1));
	const { services, saved } = slotServices({ savePath: "custom" });
	const iterator = new SaveGameIterator(services);

	// RescanSaveGames (SaveGameIterator.cpp:267) — the slots are under <SavePath>/<SaveDir>.
	assert.deepEqual(
		iterator.getSaveGames().map((save) => [save.getSaveID(), save.getPath()]),
		[[4, "custom/save/000000004-Old"]],
	);

	// CreateSavePath (SaveGameIterator.cpp:553) — the new slot folder is created inside the root.
	assert.equal(iterator.createSavePath(9, "Direct"), "custom/save/000000009-Direct");
	assert.equal(dirExists("custom/save/000000009-Direct"), true);

	// CreateSaveGame (SaveGameIterator.cpp:674) — the free-index scan and the write agree.
	assert.equal(iterator.createSaveGame(null, "Chapter One", null), GEM_OK);
	assert.deepEqual(saved, ["custom/save/000000007-Chapter One"]);
	assert.equal(dirExists("save/000000007-Chapter One"), false);
});

test("W19-S2-01: PruneQuickSave ages the history inside the SavePath root", (t) => {
	mount(t);
	const table = new Table(
		"2DA V1.0\nAuto-Save\nNAME QSAVE\n0 Auto-Save 0\n1 Quick-Save 1\n2 Final-Save 0",
	);
	const { services, saved } = slotServices({ savePath: "custom", loadTable: () => table });
	const iterator = new SaveGameIterator(services);

	assert.equal(iterator.createSaveGameAtIndex(1, null, true, true), GEM_OK);
	assert.equal(iterator.createSaveGameAtIndex(1, null, true, true), GEM_OK);
	assert.deepEqual(saved, ["custom/save/000000001-Quick-Save", "custom/save/000000001-Quick-Save"]);
	// FormatQuickSavePath (SaveGameIterator.cpp:345) — the aged folder lands in the root too.
	assert.deepEqual(
		iterator
			.getSaveGames()
			.map((slot) => [slot.getSaveID(), slot.getPath()])
			.sort((a, b) => a[0] - b[0]),
		[
			[1, "custom/save/000000001-Quick-Save"],
			[2, "custom/save/000000002-Quick-Save"],
		],
	);
	assert.equal(dirExists("save"), false, "the prune never touches the host root");
});

test("W19-S2-01: a bag without savePath keeps the old root, and says so once (rule 12)", (t) => {
	const fs = mount(t);
	fs.addFile("save/000000004-Old/BALDUR.BMP", new Uint8Array(1));
	const { services, saved } = slotServices();
	const iterator = new SaveGameIterator(services);

	const { lines, result } = captureLogs(() => {
		const slots = iterator.getSaveGames();
		iterator.getSaveGames(); // a second rescan must not repeat the warning
		iterator.createSaveGame(null, "Chapter One", null);
		return slots;
	});
	assert.deepEqual(
		result.map((save) => save.getPath()),
		["save/000000004-Old"],
		"the documented fallback is the bare SaveDir, exactly as before",
	);
	assert.deepEqual(saved, ["save/000000007-Chapter One"]);
	const misses = lines.filter((line) => line.includes("No config SavePath supplied"));
	assert.equal(misses.length, 1, `logged once, got ${JSON.stringify(lines)}`);
	assert.ok(
		misses[0].includes("services.savePath"),
		"the warning names the seam the boot bag must carry",
	);
});

// The row is a GAP of duplication as much as of wiring: four hand-written copies of one join is
// how the missing key stayed invisible. One seam, as upstream has one `config.SavePath`.
test("W19-S2-01: SaveGameIterator has exactly one SaveDir join — the seam all four sites use", () => {
	const source = readFileSync(new URL("../src/core/SaveGameIterator.js", import.meta.url), "utf8");
	const joins = source.match(/saveDir\(this\.services\.tokens\)/gu) ?? [];
	assert.equal(joins.length, 1, "one PathJoin(config.SavePath, SaveDir()), not four copies");
	assert.equal(
		source.includes('savePath ?? ""'),
		false,
		"no site may fall back to a rootless join on its own",
	);
	for (const cite of ["267", "345", "553", "674"]) {
		assert.ok(
			source.includes(`#saveRoot(); // SaveGameIterator.cpp:${cite}`),
			`the seam carries the upstream cite at :${cite}`,
		);
	}
});

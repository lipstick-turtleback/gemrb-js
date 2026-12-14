// SPDX-License-Identifier: GPL-2.0-or-later
// Pins docs/engine/mechanics/persistence/save-files.md §1 ("What a save slot is"):
// the slot root is PathJoin(config.SavePath, SaveDir()) with SaveDir() the game's
// `SaveDir` token, default "save" (core/SaveGameIterator.cpp:175–178,267,553), and a
// written slot folder is `{index:09d}-{slotname}` with the slotname read from column 0
// of the SAVEGAME row `index` (SaveGameIterator.cpp:345,573–590).
//
// The label comes from the vendored GemRB bg2 pack, so the example directory the page
// quotes (000000000-Auto-Save) is checked against the table that really ships it
// rather than against a literal repeated in this file.
import assert from "node:assert/strict";
import test from "node:test";
import { GEM_ERROR, GEM_OK } from "../../../packages/engine/src/core/errors.js";
import { LogLevel } from "../../../packages/engine/src/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	removeLogWriter,
	setMainLogLevel,
	toggleLogging,
} from "../../../packages/engine/src/core/Logging/Logging.js";
import { MemoryFilesystem } from "../../../packages/engine/src/core/Resources/memory-fs.js";
import {
	isSaveGameSlot,
	SaveGameIterator,
} from "../../../packages/engine/src/core/SaveGameIterator.js";
import { FileStream } from "../../../packages/engine/src/core/Streams/FileStream.js";
import { setPlatformFilesystem } from "../../../packages/engine/src/core/System/VFS.js";
import { Table } from "../../../packages/engine/src/core/Table.js";
import { UNHARDCODED_BG2 } from "../../../packages/engine/src/data/unhardcoded/bg2.js";

/** Run fn with a throwaway log writer attached; returns the rendered lines. */
function captureLogs(fn) {
	const lines = [];
	const writer = { writeLogMessage: (m) => lines.push(m), flush() {} };
	toggleLogging(true);
	addLogWriter(writer);
	const previous = getMainLogLevel();
	setMainLogLevel(LogLevel.INTERNAL);
	try {
		fn();
	} finally {
		setMainLogLevel(previous);
		removeLogWriter(writer); // rule 21: the writer does not outlive the test
	}
	return lines.map((m) => `${m.owner ?? ""} ${m.message ?? m}`);
}

function mount(t) {
	const filesystem = new MemoryFilesystem();
	setPlatformFilesystem(filesystem);
	t.after(() => setPlatformFilesystem(null));
	return filesystem;
}

/** The stock `savegame.2da`, parsed by the real 2DA reader. */
const SAVEGAME = new Table(UNHARDCODED_BG2["savegame.2da"], "savegame");

function slotServices(overrides = {}) {
	const saved = [];
	return {
		saved,
		services: {
			prefix: "baldur",
			enhancedEdition: true,
			tokens: new Map(),
			loadTable: () => SAVEGAME,
			displayMsgCentered() {},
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

test("the stock bg2 savegame table labels slot 0 Auto-Save and flags the two quicksaves", () => {
	assert.equal(SAVEGAME.getRowCount(), 6, "six authored slots");
	assert.deepEqual([SAVEGAME.getColumnName(0), SAVEGAME.getColumnName(1)], ["SLOTNAME", "QSAVE"]);
	assert.equal(SAVEGAME.queryField(0, 0), "Auto-Save", "column 0 of row 0 is the slotname");
	// QSAVE is the column the iterator reads to select quicksave feedback (:578–582).
	assert.deepEqual(
		[0, 1, 2, 3, 4, 5].map((row) => SAVEGAME.queryField(row, 1)),
		["0", "1", "0", "0", "1", "0"],
	);
});

test("a slot folder is {index:09d}-{slotname} under <SavePath>/<SaveDir token>", (t) => {
	mount(t);
	// The leaf is a token, not a constant: a mission pack overrides it.
	const { services } = slotServices({
		savePath: "custom",
		tokens: new Map([["SaveDir", "mpsave"]]),
	});
	const iterator = new SaveGameIterator(services);
	iterator.getSaveGames(); // RescanSaveGames creates the root (:267) before anything writes
	assert.equal(
		iterator.createSavePath(0, SAVEGAME.queryField(0, 0)),
		"custom/mpsave/000000000-Auto-Save",
	);

	// Without the token the leaf is "save" (SaveGameIterator.cpp:175–178).
	const plain = new SaveGameIterator(slotServices({ savePath: "custom" }).services);
	plain.getSaveGames();
	assert.equal(plain.createSavePath(0, "Auto-Save"), "custom/save/000000000-Auto-Save");

	// The writer path agrees with the folder builder (`CreateSaveGame` → `CreateSavePath`).
	const writer = slotServices({ savePath: "custom" });
	assert.equal(
		new SaveGameIterator(writer.services).createSaveGameAtIndex(1, null, true, true),
		GEM_OK,
	);
	assert.deepEqual(writer.saved, ["custom/save/000000001-Quick-Save"]);
});

test("the reader still accepts a folder the game wrote without nine-digit padding", (t) => {
	const fs = mount(t);
	fs.addFile("custom/save/1 - Unpadded/BALDUR.BMP", new Uint8Array(1));
	const { services } = slotServices({ savePath: "custom" });
	// sscanf("%d - %[^\n\\/]") — SaveGameIterator.h:16.
	assert.equal(isSaveGameSlot("custom/save", "1 - Unpadded", services), true);
	// A folder that does not match the matcher is refused and logged.
	assert.equal(isSaveGameSlot("custom/save", "no number here", services), false);
});

test("a named save whose slot name cannot be a folder is refused with a logged reason", (t) => {
	// SAVE-1 (2026-12-14, rule 12): `CreateSaveGame`'s upstream refusal is only the empty
	// StringView (SaveGameIterator.cpp:629–631); the port's `validSlotName` guard is an
	// addition, so it must say what it refused and why — a bare `return GEM_ERROR` left the
	// GUI's Save button doing nothing after it had already closed the dialog.
	mount(t);
	const { services, saved } = slotServices({ savePath: "custom" });
	const iterator = new SaveGameIterator(services);
	const lines = captureLogs(() => {
		assert.equal(iterator.createSaveGame(null, "A\\B", null), GEM_ERROR, "a backslash");
		assert.equal(iterator.createSaveGame(null, "A\u0007B", null), GEM_ERROR, "a control char");
		assert.equal(iterator.createSaveGame(null, "", null), GEM_ERROR, "an empty name");
	});
	assert.deepEqual(saved, [], "nothing is written for a refused name");
	const refused = lines.filter((l) => l.includes("No usable save name"));
	assert.equal(refused.length, 3, lines.join("\n"));
	assert.ok(
		refused[0]?.includes("A\\B") && refused[0]?.includes("path separator U+005C"),
		refused[0],
	);
	assert.ok(
		refused[1]?.includes("control character U+0007"),
		refused[1],
		"the reason names the offending code point, not just 'invalid'",
	);
	assert.ok(refused[2]?.includes("the name is empty"), refused[2]);
	// A legal name keeps writing (the guard is the only thing under test here).
	const legal = slotServices({ savePath: "custom" });
	assert.equal(
		new SaveGameIterator(legal.services).createSaveGame(null, "Chapter One", null),
		GEM_OK,
	);
	assert.deepEqual(legal.saved, ["custom/save/000000007-Chapter One"]);
});

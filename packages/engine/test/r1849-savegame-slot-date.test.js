// r1849 — SaveGameIterator's slot filter, quick-save match and date format
// (SaveGameIterator.cpp:113–126, 197–209, 214–260). The iterator's public paths are
// pinned by save-writing.test.js; these three helpers had no receipt of their own,
// and the slot filter's four rejection branches are unreachable from a clean save
// directory, so isSaveGameSlot/isQuickSaveSlot are exported as test seams (rule 8).
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	setMainLogLevel,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { MemoryFilesystem } from "@gemrb-js/formats/core/Resources/memory-fs.js";
import { setPlatformFilesystem } from "@gemrb-js/formats/core/System/VFS.js";
import { formatSaveDate, isQuickSaveSlot, isSaveGameSlot } from "../src/core/SaveGameIterator.js";

function mount(t) {
	const fs = new MemoryFilesystem();
	setPlatformFilesystem(fs);
	t.after(() => setPlatformFilesystem(null));
	fs.makeDirectorySync("save");
	return fs;
}

function captureLogs(fn) {
	const lines = [];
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
	try {
		return { lines, result: fn() };
	} finally {
		setMainLogLevel(previous);
	}
}

test("formatSaveDate renders upstream's {:%a %Od %b %T %EY} (SaveGameIterator.cpp:113–126)", () => {
	assert.equal(
		formatSaveDate({
			tm_year: 126,
			tm_wday: 3,
			tm_mday: 4,
			tm_mon: 11,
			tm_hour: 5,
			tm_min: 6,
			tm_sec: 7,
		}),
		"Wed 04 Dec 05:06:07 2026",
	);
	// Every field is zero-padded, and tm_year is an offset from 1900.
	assert.equal(
		formatSaveDate({
			tm_year: 0,
			tm_wday: 0,
			tm_mday: 1,
			tm_mon: 0,
			tm_hour: 0,
			tm_min: 0,
			tm_sec: 0,
		}),
		"Sun 01 Jan 00:00:00 1900",
	);
});

test("isSaveGameSlot rejects dot names and non-slot directory names (SaveGameIterator.cpp:214–260)", (t) => {
	mount(t);
	const services = { prefix: "baldur", worldMapName: ["worldmap"], enhancedEdition: true };
	assert.equal(isSaveGameSlot("save", ".hidden", services), false, "dot-prefixed");
	// No "id-Name" match → ERROR; upstream names the directory and the root.
	const bad = captureLogs(() => isSaveGameSlot("save", "notaslot", services));
	assert.equal(bad.result, false);
	assert.ok(
		bad.lines.some(
			(m) => m.includes("ERROR") && m.includes("Invalid savegame directory 'notaslot'"),
		),
		`missing invalid-directory log in ${JSON.stringify(bad.lines)}`,
	);
});

test("isSaveGameSlot requires GetPreview (SaveGameIterator.cpp:144)", (t) => {
	const fs = mount(t);
	const services = { prefix: "baldur", worldMapName: ["worldmap"], enhancedEdition: true };
	fs.makeDirectorySync("save/000000002-NoPreview");
	const miss = captureLogs(() => isSaveGameSlot("save", "000000002-NoPreview", services));
	assert.equal(miss.result, false);
	assert.ok(
		miss.lines.some(
			(m) => m.includes("WARNING") && m.includes("Ignoring slot save/000000002-NoPreview"),
		),
		`missing preview log in ${JSON.stringify(miss.lines)}`,
	);
	fs.addFile("save/000000002-NoPreview/BALDUR.BMP", new Uint8Array(1));
	assert.equal(
		isSaveGameSlot("save", "000000002-NoPreview", services),
		true,
		"EE needs only the preview",
	);
});

test("isSaveGameSlot's non-EE world-map gates (SaveGameIterator.cpp:230–260)", (t) => {
	const fs = mount(t);
	const services = { prefix: "baldur", worldMapName: [], enhancedEdition: false };
	fs.makeDirectorySync("save/000000003-Classic");
	fs.addFile("save/000000003-Classic/BALDUR.BMP", new Uint8Array(1));
	// No campaign world map configured → DEBUG skip.
	const none = captureLogs(() => isSaveGameSlot("save", "000000003-Classic", services));
	assert.equal(none.result, false);
	assert.ok(
		none.lines.some((m) => m.includes("DEBUG") && m.includes("no appropriate worldmap")),
		`missing worldmap DEBUG in ${JSON.stringify(none.lines)}`,
	);

	const first = { ...services, worldMapName: ["worldmap"] };
	const missFirst = captureLogs(() => isSaveGameSlot("save", "000000003-Classic", first));
	assert.equal(missFirst.result, false);
	fs.addFile("save/000000003-Classic/WORLDMAP.WMP", new Uint8Array(1));
	assert.equal(isSaveGameSlot("save", "000000003-Classic", first), true);

	// A configured second world map is mandatory once it is listed.
	const second = { ...services, worldMapName: ["worldmap", "worldmap2"] };
	const missSecond = captureLogs(() => isSaveGameSlot("save", "000000003-Classic", second));
	assert.equal(missSecond.result, false);
	assert.ok(
		missSecond.lines.some(
			(m) => m.includes("WARNING") && m.includes("no appropriate second worldmap"),
		),
		`missing second-worldmap log in ${JSON.stringify(missSecond.lines)}`,
	);
	fs.addFile("save/000000003-Classic/WORLDMAP2.WMP", new Uint8Array(1));
	assert.equal(isSaveGameSlot("save", "000000003-Classic", second), true);
});

test("isQuickSaveSlot matches the name case-insensitively and answers its number (SaveGameIterator.cpp:197–209)", () => {
	assert.equal(isQuickSaveSlot("QUICK", "000000001-QUICK"), 1);
	assert.equal(isQuickSaveSlot("QUICK", "000000007-quick"), 7, "strnicmp compare (C locale)");
	assert.equal(isQuickSaveSlot("QUICK", "000000007-QuickSave"), 0, "prefix is not enough");
	assert.equal(isQuickSaveSlot("QUICK", "000000007-OTHER"), 0);
	assert.equal(isQuickSaveSlot("QUICK", "notaslot"), 0, "unparseable");
	assert.equal(isQuickSaveSlot("QUICK", "  12 - Quick"), 12, "the regex tolerates whitespace");
});

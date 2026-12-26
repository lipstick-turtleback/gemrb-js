// r1639 pins (report: docs/engine/archive/audits/audit-wave9-report.md, wave-7 report):
//  - w9-SERVICES-1 / wave-7 #10: `ResourceManager.exists` merged upstream's two overloads
//    and logged the TypeID arm as "'x.'" with no candidate list (ResourceManager.cpp:112–163);
//  - w9-SERVICES-2: the empty-directory guard tested "a first entry" while upstream's
//    `if (!++it)` wants a SECOND one (ResourceManager.cpp:86–92, VFS.cpp:764–775);
//  - w9-SERVICES-6 / wave-6 W6-5: every game-override source passed RM_SILENT, so upstream's
//    "Invalid path"/"Empty directory" warnings never appeared (Interface.cpp:221–278);
//  - wave-7 F-11: `PROImporter.open`'s `catch {` discarded the decoder's message.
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
import { ResourceManager } from "@gemrb-js/formats/core/ResourceManager.js";
import { MemoryFilesystem } from "@gemrb-js/formats/core/Resources/memory-fs.js";
import { getPlatformFilesystem, setPlatformFilesystem } from "@gemrb-js/formats/core/System/VFS.js";
import { SClassID } from "@gemrb-js/formats/includes/SClassID.js";
import { DirectoryImporter } from "@gemrb-js/formats/plugins/DirectoryImporter/DirectoryImporter.js";
import { initializeSearchPath } from "../src/core/Interface.js";
import { PROImporter } from "../src/plugins/PROImporter/PROImporter.js";

/** A ResourceDesc stand-in — `exists` only needs GetExt (ResourceDesc.h). */
const desc = (ext) => ({ getExt: () => ext });

/** Run `fn` with a ResourceManager that records every log line. */
function withManager(fn) {
	const lines = [];
	const rm = new ResourceManager({
		log: (level, owner, message) => lines.push(`${level} ${owner}: ${message}`),
	});
	try {
		fn(rm, lines);
	} finally {
		setPlatformFilesystem(previousFs);
	}
}

const previousFs = getPlatformFilesystem();

test("r1639 w9-SERVICES-1: the TypeID arm of exists() lists the extensions it tried", () => {
	withManager((rm, lines) => {
		assert.equal(rm.exists("ar0601", [desc("are")], false), false);
		assert.deepEqual(lines, [
			"WARNING ResourceManager: Couldn't find 'ar0601'... Tried ar0601.are",
		]);

		// PrintPossibleFiles appends one "<resref>.<ext> " per descriptor (ResourceManager.cpp:112–118)
		lines.length = 0;
		rm.exists("ar0601", [desc("are"), desc("wed")], false);
		assert.deepEqual(lines, [
			"WARNING ResourceManager: Couldn't find 'ar0601'... Tried ar0601.are ar0601.wed",
		]);
	});
});

test("r1639 w9-SERVICES-1: the SClass_ID arm names the single extension (no candidate list)", () => {
	withManager((rm, lines) => {
		assert.equal(rm.exists("missing", SClassID.IE_BCS_CLASS_ID, false), false);
		assert.deepEqual(lines, ["WARNING ResourceManager: 'missing.bcs' not found..."]);
		lines.length = 0;
		rm.exists("missing", SClassID.IE_BCS_CLASS_ID, true); // silent short-circuit
		assert.deepEqual(lines, []);
	});
});

test("r1639 w9-SERVICES-2: a one-entry plain directory is refused, two entries are fine", () => {
	const one = "override";
	const two = "override2";
	const fs = new MemoryFilesystem()
		.addFile(`${one}/only.bcs`, new Uint8Array([1]))
		.addFile(`${two}/a.bcs`, new Uint8Array([1]))
		.addFile(`${two}/b.bcs`, new Uint8Array([1]));
	setPlatformFilesystem(fs);
	withManager((rm, lines) => {
		// upstream: DirectoryIterator's ctor lands on entry 1, `++it` wants entry 2
		assert.equal(
			rm.addSource(one, "Override", () => new DirectoryImporter(), 0, true),
			false,
		);
		assert.deepEqual(lines, [`WARNING ResourceManager: Empty directory given: ${one} (Override)`]);

		lines.length = 0;
		assert.equal(
			rm.addSource(two, "Override2", () => new DirectoryImporter(), 0, true),
			true,
		);
		assert.deepEqual(lines, [], "two entries is not empty");

		// RM_SILENT still suppresses the same warning (ResourceManager.cpp:88)
		lines.length = 0;
		assert.equal(
			rm.addSource(one, "Override3", () => new DirectoryImporter(), 4, true),
			false,
		);
		assert.deepEqual(lines, []);
	});
});

test("r1639 w9-SERVICES-6: initializeSearchPath reports the folders it could not open", () => {
	const fs = new MemoryFilesystem().addFile(
		"override/fonts.2da",
		"2DA V1.0\n0\nRESREF FONT_NAME PX_SIZE STYLE BACKGRND FLAGS\n",
	);
	setPlatformFilesystem(fs);
	const lines = [];
	// boot builds the manager with a log sink (Resources/game-sources.js) — the same here.
	const rm = new ResourceManager({
		log: (level, owner, message) => lines.push(`${level} ${owner}: ${message}`),
	});
	const config = {
		GamePath: "",
		GameType: "bg2",
		GameLanguagePath: "lang/en_US",
		GameMoviesPath: "movies",
		GameSoundsPath: "sounds",
		GamePortraitsPath: "portraits",
		GameScriptsPath: "scripts",
		GameOverridePath: "override",
		GameDataPath: "data",
	};
	// The port's own log sink for the manager is Interface's `Log`; keep it explicit.
	try {
		initializeSearchPath(rm, config, {
			log: (level, owner, message) => lines.push(`${level} ${owner}: ${message}`),
		});
	} finally {
		setPlatformFilesystem(previousFs);
	}
	const joined = lines.join("\n");
	// Interface.cpp:221–278 passes flags = 0 for the game folders, so each unopenable one
	// warns; before r1639 every source passed RM_SILENT and this was silent (wave-6 W6-5).
	for (const dir of ["movies", "sounds", "portraits", "scripts"]) {
		assert.match(joined, new RegExp(`Invalid path given: .*${dir} \\(`), `no warning for ${dir}`);
	}
	assert.match(joined, /Failed to load "chitin.key"/);
});

test("r1639 wave-7 F-11: a bad PRO file logs the decoder's own reason, not just the name", () => {
	const lines = [];
	toggleLogging(true);
	addLogWriter({
		writeLogMessage(m) {
			lines.push(`${m.level} ${m.owner}: ${m.message}`);
		},
		flush() {},
	});
	const previous = getMainLogLevel();
	setMainLogLevel(LogLevel.INTERNAL);
	try {
		const importer = new PROImporter();
		assert.equal(importer.open({ name: "bad", bytes: new Uint8Array(4) }), false);
	} finally {
		setMainLogLevel(previous);
		toggleLogging(false, true);
	}
	const joined = lines.join("\n");
	assert.match(joined, /This file is not a valid PRO File: bad \(/);
	// the parse error itself ("truncated header, 4 bytes…") reached the log
	assert.match(joined, /truncated header/);
});

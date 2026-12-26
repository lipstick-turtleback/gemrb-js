// r1385 — rule-12: upstream ERROR logs found missing by a Log(ERROR/WARNING)
// message-diff of core cpp↔js pairs, now restored: MemoryStream/SlicedStream/
// FileStream past-buffer seek (MemoryStream.cpp:78, SlicedStream.cpp:76,
// FileStream.cpp:178), VEFObject bad signature (VEFObject.cpp:242),
// ScriptedAnimation bad VVC signature / BAM load failure / not-initialised
// (ScriptedAnimation.cpp:202/:283/:438), Spell missing ext header
// (Spell.cpp:295), WorldMap invalid area / no such area (WorldMap.cpp:259/:366),
// PCStatsStruct illegal favourite (PCStatStruct.cpp:233).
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
import { Spell } from "@gemrb-js/formats/core/Spell.js";
import { MemoryStream } from "@gemrb-js/formats/core/Streams/MemoryStream.js";
import { WorldMap } from "@gemrb-js/formats/core/WorldMap.js";
import { PCStatsStruct } from "../src/core/Scriptable/PCStatStruct.js";
import { VEFObject } from "../src/core/VEFObject.js";

function capture(fn) {
	const lines = [];
	toggleLogging(true);
	addLogWriter({
		writeLogMessage(m) {
			lines.push(typeof m === "string" ? m : `${m.owner ?? ""} ${m.message ?? ""}`);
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

test("r1385 MemoryStream past-buffer seek logs ERROR (MemoryStream.cpp:78)", () => {
	const ms = new MemoryStream("t", new Uint8Array(10));
	const { lines, result } = capture(() => ms.seek(50, 1)); // GEM_STREAM_START
	assert.equal(result, -1); // InvalidPos
	assert.ok(
		lines.some((l) => l.includes("Invalid seek position")),
		lines.join(" | "),
	);
});

test("r1385 VEFObject bad signature logs ERROR (VEFObject.cpp:242)", () => {
	const vef = new VEFObject(null, { game: { gameTime: 0 } });
	const { lines } = capture(() => vef.loadVEF(new MemoryStream("bad.vef", new Uint8Array(16))));
	assert.ok(
		lines.some((l) => l.includes("Not a valid VEF File")),
		lines.join(" | "),
	);
});

test("r1385 Spell getProjectile with missing header logs ERROR (Spell.cpp:295)", () => {
	const spl = new Spell();
	const { lines, result } = capture(() => spl.getProjectile(null, 5, 1, { x: 0, y: 0 }, {}));
	assert.equal(result, null);
	assert.ok(
		lines.some((l) => l.includes("Cannot retrieve spell header")),
		lines.join(" | "),
	);
});

test("r1385 PCStatsStruct illegal favourite logs ERROR (PCStatStruct.cpp:233)", () => {
	const pcs = new PCStatsStruct();
	const { lines } = capture(() => pcs.registerFavourite("X", 99));
	assert.ok(
		lines.some((l) => l.includes("Illegal RegisterFavourite call")),
		lines.join(" | "),
	);
});

test("r1385 WorldMap invalid area logs ERROR on both paths (WorldMap.cpp:259/:366)", () => {
	const wm = new WorldMap({});
	const { lines, result } = capture(() => {
		const r1 = wm.calculateDistances("NOPE", 1);
		const r2 = wm.getEncounterLink("NOPE");
		return [r1, r2];
	});
	assert.deepEqual(result, [-1, { link: null, encounter: false }]);
	assert.ok(
		lines.some((l) => l.includes("CalculateDistances for invalid Area")),
		lines.join(" | "),
	);
	assert.ok(
		lines.some((l) => l.includes("No such area")),
		lines.join(" | "),
	);
});

test("r1385 in-range seek stays quiet", () => {
	const ms = new MemoryStream("t", new Uint8Array(10));
	const { lines, result } = capture(() => ms.seek(5, 1));
	assert.equal(result, 0);
	assert.ok(!lines.some((l) => l.includes("Invalid seek position")), lines.join(" | "));
});

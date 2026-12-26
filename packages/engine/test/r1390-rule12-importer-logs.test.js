// r1390 — rule-12/fidelity: three upstream log behaviors restored in the importers.
//  1. 2DAImporter.cpp:25–30: a signature other than "2DA V1.0" WARNS but the table
//     still parses (upstream's `return false` is commented out) — the port threw.
//  2. CREImporter.cpp:918–920: ReadEffects is guarded on IsAvailable(IE_EFF_CLASS_ID);
//     when the EFF importer is unavailable upstream logs ERROR "Effect importer is
//     unavailable!" — the port applied saved effects unconditionally and silently.
//  3. AREImporter.cpp:1366–1370: a trap whose effect size isn't a whole number of
//     0x108 records logs ERROR "TrapEffectSize in game: {} != {}. Clearing it" and
//     drops the trap — the port dropped it silently.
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
import { parse2da } from "@gemrb-js/formats/plugins/2DAImporter/2DAImporter.js";
import { parseAre, parseAreEntities, serializeAre } from "../src/plugins/AREImporter/AREFormat.js";
import { importCreature } from "../src/plugins/CREImporter/CREImporter.js";

/** Capture global Log() output while fn runs (r1380 pattern). */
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

test("r1390 2DA: bad signature warns but still parses the table (2DAImporter.cpp:25–30)", () => {
	const text = "NOT2DA X\n0\nCOL\nrow 1\n";
	const { lines, result } = capture(() => parse2da(text, "bogus.2da"));
	assert.ok(
		lines.some(
			(l) =>
				l.includes("2DAImporter") &&
				l.includes("Bad signature (bogus.2da)! Complaining, but not ignoring..."),
		),
		`expected the upstream warning, got: ${JSON.stringify(lines)}`,
	);
	// the parse continues: default "0", one column, one row — no throw
	assert.equal(result.rowCount, 1);
	assert.equal(result.rowIndex("row"), 0);
	assert.equal(result.queryField(0, 0), "1");

	// a proper "2DA V1.0" header stays silent
	const ok = capture(() => parse2da("2DA V1.0\n0\nCOL\nrow 2\n", "good.2da"));
	assert.equal(ok.result.queryField(0, 0), "2");
	assert.ok(!ok.lines.some((l) => l.includes("Bad signature")), "V1.0 must not warn");

	// "2DA V2.0" warns upstream too (compare is the first 8 chars vs "2DA V1.0") but parses
	const v2 = capture(() => parse2da("2DA V2.0\n0\nCOL\nrow 3\n", "v2.2da"));
	assert.equal(v2.result.queryField(0, 0), "3");
	assert.ok(v2.lines.some((l) => l.includes("Bad signature (v2.2da)!")));
});

test("r1390 CRE: unavailable EFF importer logs ERROR and skips saved effects (CREImporter.cpp:918–920)", () => {
	const parsed = {
		scripts: [],
		items: [],
		itemSlots: [],
		hp: 5,
		maxHp: 5,
		effects: [{ version: 2, bytes: new Uint8Array(264).fill(0x41) }],
	};

	// unavailable: ERROR logged, no effect queue created
	const offLines = [];
	const offActor = importCreature(parsed, {
		isAvailable: () => false,
		log: (level, msg) => offLines.push(`${level} ${msg}`),
	});
	assert.ok(offActor, "actor still imports");
	assert.ok(
		offLines.some((l) => l.startsWith("ERROR") && l.includes("Effect importer is unavailable!")),
		`expected the upstream ERROR, got: ${JSON.stringify(offLines)}`,
	);
	assert.equal(
		offActor.fxqueue?.effects?.length ?? 0,
		0,
		"no effects applied when EFF is unavailable",
	);

	// available: effects load, no ERROR (the engine build always registers EFF)
	const onLines = [];
	const onActor = importCreature(parsed, {
		isAvailable: () => true,
		log: (level, msg) => onLines.push(`${level} ${msg}`),
	});
	assert.equal(onActor.fxqueue?.effects?.length, 1, "saved effect applied when EFF is available");
	assert.ok(!onLines.some((l) => l.includes("Effect importer is unavailable!")));
});

test("r1390 ARE: trap effect size not a multiple of 0x108 logs ERROR and drops the trap (AREImporter.cpp:1366–1370)", () => {
	const entities = {
		vertices: [],
		exploredBitmap: new Uint8Array(0),
		actors: [],
		infoPoints: [],
		spawns: [],
		entrances: [],
		containers: [],
		doors: [],
		items: [],
		animations: [],
		ambients: [],
		notes: [],
		variables: [],
		traps: [
			{
				resref: "TRAPBOOM",
				projectileId: 7,
				frequency: 1,
				duration: 12,
				pos: { x: 900, y: -4 },
				z: 3,
				targetType: 2,
				owner: 1,
				effects: [Uint8Array.from({ length: 264 }, (_, i) => i & 0xff)],
			},
		],
	};
	const bytes = serializeAre({ wedResRef: "AR9000", areaType: 7, scriptName: "AR9000", entities });

	// control: the well-formed trap parses, silently
	const good = capture(() => parseAreEntities(bytes, parseAre({ name: "rt", bytes })));
	assert.equal(good.result.traps.length, 1);
	assert.ok(!good.lines.some((l) => l.includes("TrapEffectSize")));

	// tamper the record's effectSize word (resref 8 + effectOffset 4 = +12) to 0x109
	const idx = Buffer.from(bytes).indexOf("TRAPBOOM");
	assert.ok(idx > 0, "trap record found in serialized bytes");
	const tampered = Uint8Array.from(bytes);
	tampered[idx + 12] = 0x09; // 265 = 0x109, not a multiple of 0x108 (264)
	tampered[idx + 13] = 0x01;
	const bad = capture(() => parseAreEntities(tampered, parseAre({ name: "rt", bytes: tampered })));
	assert.equal(bad.result.traps.length, 0, "malformed trap is cleared");
	assert.ok(
		bad.lines.some(
			(l) =>
				l.includes("AREImporter") && l.includes("TrapEffectSize in game: 265 != 264. Clearing it"),
		),
		`expected the upstream ERROR, got: ${JSON.stringify(bad.lines)}`,
	);
});

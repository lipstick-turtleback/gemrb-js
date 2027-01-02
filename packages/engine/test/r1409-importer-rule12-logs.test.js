// r1409 — rule-12: importer-side upstream logs restored after the plugins scanner
// pass (grb-tmp/log-diff4.mjs + fragment grep):
//  - AREImporter actor load: ERROR "Couldn't read actor: {}!" (AREImporter.cpp:1100) —
//    the port silently skipped the actor.
//  - CREImporter::SetupColor: ERROR "Missing random color index in randcolr.2da: {}"
//    (CREImporter.cpp:792) before the brown fallback — was silent.
//  - GAMImporter::SanityCheck: ERROR "Invalid Slot Enabler caught: {}!"
//    (GAMImporter.cpp:316) when a present quick slot carries a 0xffff header.
//  - INIImporter::Open: WARNING "Skipping empty section in '{}', entry: '{}'"
//    (:39) and ERROR "Bad Line in file: {}, Section: [{}], Entry: '{}'" (:53).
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
import { parseIni } from "@gemrb-js/formats/plugins/INIImporter/INIImporter.js";
import { Game } from "../src/core/Game.js";
import { Actor } from "../src/core/Scriptable/Actor.js";
import { importArea } from "../src/plugins/AREImporter/AREImporter.js";
import {
	Cre,
	importCreature,
	parseCre,
	serializeCre,
} from "../src/plugins/CREImporter/CREImporter.js";
import { importSavedGame, parseGam, serializeGam } from "../src/plugins/GAMImporter/GAMImporter.js";

function capture(fn) {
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

test("r1409 AREImporter logs Couldn't read actor when the CRE fails to load (AREImporter.cpp:1100)", () => {
	const record = {
		name: "RTEST",
		header: {},
		entities: {
			actors: [{ creResRef: "NOCRE", pos: { x: 1, y: 2 }, orientation: 0 }],
		},
	};
	const { lines, result } = capture(() =>
		importArea(record, {
			gameData: { getCreature: () => null },
			hasFeature: () => false,
			tileMap: null,
		}),
	);
	assert.ok(result, "the area still imports");
	assert.ok(
		lines.some(
			(l) => l.startsWith("ERROR [AREImporter]") && l.includes("Couldn't read actor: NOCRE!"),
		),
		`got: ${JSON.stringify(lines)}`,
	);
});

test("r1409 CREImporter SetupColor logs a missing randcolr index before the brown fallback (CREImporter.cpp:792)", () => {
	const cre = new Cre();
	cre.colors = [201, 0, 0, 0, 0, 0, 0]; // metal byte 201: >= 200, not in the fake table
	const randcolr = {
		getRowCount: () => 2,
		getColumnCount: () => 2,
		queryFieldSigned: (_r, c) => (c === 1 ? 200 : 0),
		queryFieldUnsigned: (r, c) => (c === 1 ? 0x112233 + r : 0),
	};
	const { lines } = capture(() =>
		importCreature(parseCre({ name: "C", bytes: serializeCre(cre) }), {
			gameData: { loadTable: () => randcolr },
		}),
	);
	assert.ok(
		lines.some(
			(l) =>
				l.startsWith("ERROR [CREImporter]") &&
				l.includes("Missing random color index in randcolr.2da: 201"),
		),
		`got: ${JSON.stringify(lines)}`,
	);
});

/** GAM quick slots in the BG2 layout (GAMImporter.cpp:893–944), one bad header. */
function badQuickData() {
	const bytes = new Uint8Array(0xc0 - 0x2a);
	const view = new DataView(bytes.buffer);
	view.setInt16(0, 0, true); // happiness
	for (let i = 0; i < 24; i++) view.setUint32(2 + i * 4, 0, true); // interact
	const weapons = [10, 0xffff, 0xffff, 0xffff];
	let at = 98;
	for (let i = 0; i < 4; i++, at += 2) view.setUint16(at, weapons[i], true);
	const headers = [0xffff, 0xffff, 0xffff, 0xffff]; // header 0 under a present slot 0 -> SanityCheck ERROR
	for (let i = 0; i < 4; i++, at += 2) view.setUint16(at, headers[i], true);
	for (let i = 0; i < 3; i++, at += 8) {} // spells
	for (let i = 0; i < 3; i++, at += 2) view.setUint16(at, 0xffff, true);
	for (let i = 0; i < 3; i++, at += 2) view.setUint16(at, 0xffff, true);
	return bytes;
}

test("r1409 GAMImporter SanityCheck logs Invalid Slot Enabler (GAMImporter.cpp:316)", () => {
	const cre = new Cre();
	const bytes = serializeGam({
		version: "GAMEV2.0",
		gameTimeSeconds: 1,
		realTime: 1,
		whichFormation: 0,
		formations: [0, 0, 0, 0, 0],
		partyGold: 0,
		party: [
			{
				selected: 1,
				partyOrder: 0,
				name: "WARD",
				area: "AR0700",
				pos: { x: 100, y: 100 },
				viewPos: { x: -220, y: -140 },
				orientation: 0,
				quickData: badQuickData(),
				statistics: new Uint8Array(0x160 - 0xe4),
				embeddedCre: serializeCre(cre),
			},
		],
		npcs: [],
		globals: new Map(),
		journal: [],
		familiar: { resRefs: ["", "", "", "", "", "", "", ""] },
		savedLocations: [],
		planeLocations: [],
	});
	const gam = parseGam({ name: "BALDUR", bytes });
	const game = new Game();
	const party = gam.party.map(() => new Actor({ getString: () => "" }));
	const { lines } = capture(() => importSavedGame(game, gam, party, [], "AR0700"));
	assert.ok(
		lines.some(
			(l) =>
				l.startsWith("ERROR [GAMImporter]") && l.includes("Invalid Slot Enabler caught: weapon!"),
		),
		`got: ${JSON.stringify(lines)}`,
	);
});

test("r1409 INIImporter (INIImporter.cpp:39,53) logs an empty section as a note (QUIETLOG-1) and Bad-Line ERROR", () => {
	const { lines } = capture(() => parseIni("[A]\nk=1\n[B]\n[C]\nx=2\nnoequals\n", "test.ini"));
	assert.ok(
		lines.some(
			(l) =>
				l.startsWith("MESSAGE [INIImporter]") &&
				l.includes("Skipping empty section in 'test.ini', entry: 'B'"),
		),
		`got: ${JSON.stringify(lines)}`,
	);
	assert.ok(
		lines.some(
			(l) =>
				l.startsWith("ERROR [INIImporter]") &&
				l.includes("Bad Line in file: test.ini, Section: [C], Entry: 'noequals'"),
		),
		`got: ${JSON.stringify(lines)}`,
	);
});

// SPDX-License-Identifier: GPL-2.0-or-later
// Interface::WriteGame / GAMImporter::PutGame: a loaded BG2 game written back from live state.

import assert from "node:assert/strict";
import test from "node:test";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	removeLogWriter,
	setMainLogLevel,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { MemoryFilesystem } from "@gemrb-js/formats/core/Resources/memory-fs.js";
import { MemoryStream } from "@gemrb-js/formats/core/Streams/MemoryStream.js";
import { setPlatformFilesystem } from "@gemrb-js/formats/core/System/VFS.js";
import { Game } from "../src/core/Game.js";
import { writeGame } from "../src/core/Interface.js";
import { Actor } from "../src/core/Scriptable/Actor.js";
import { GAMVersion } from "../src/core/versions.js";
import { Cre, serializeCre } from "../src/plugins/CREImporter/CREImporter.js";
import {
	exportGame,
	gamStoredFileSize,
	importSavedGame,
	parseGam,
	putGame,
	serializeGam,
} from "../src/plugins/GAMImporter/GAMImporter.js";

/** GAM quick slots in the BG2 layout (GAMImporter.cpp:893–944). */
// Slot 0 holds a weapon: SetPersistent refills an empty first slot on load (Actor.cpp:5770–5774).
function quickData({ happiness = 0, weapons = [10, 0xffff, 0xffff, 0xffff], spells = [] } = {}) {
	const bytes = new Uint8Array(0xc0 - 0x2a);
	const view = new DataView(bytes.buffer);
	view.setInt16(0, happiness, true);
	for (let i = 0; i < 24; i++) view.setUint32(2 + i * 4, i * 3, true);
	let at = 98;
	for (let i = 0; i < 4; i++, at += 2) view.setUint16(at, weapons[i], true);
	// SanityCheck clears the header of an empty slot and enables a present one (:309–318).
	for (let i = 0; i < 4; i++, at += 2) view.setUint16(at, weapons[i] === 0xffff ? 0xffff : i, true);
	for (let i = 0; i < 3; i++, at += 8)
		new TextEncoder().encodeInto((spells[i] ?? "").padEnd(0), bytes.subarray(at, at + 8));
	for (let i = 0; i < 3; i++, at += 2) view.setUint16(at, 0xffff, true);
	for (let i = 0; i < 3; i++, at += 2) view.setUint16(at, 0xffff, true);
	return bytes;
}

function statistics(seed) {
	const bytes = new Uint8Array(0x160 - 0xe4);
	const view = new DataView(bytes.buffer);
	for (let i = 0; i < 9; i++) view.setUint32(i * 4, seed + i, true);
	const text = new TextEncoder();
	for (let i = 0; i < 4; i++) text.encodeInto(`SPWI10${i}`, bytes.subarray(36 + i * 8));
	for (let i = 0; i < 4; i++) view.setUint16(68 + i * 2, seed + i, true);
	for (let i = 0; i < 4; i++) text.encodeInto(`SW1H0${i}`, bytes.subarray(76 + i * 8));
	for (let i = 0; i < 4; i++) view.setUint16(108 + i * 2, i, true);
	text.encodeInto("CUSTOM", bytes.subarray(116));
	return bytes;
}

function campaign(version = "GAMEV2.0") {
	const cre = new Cre();
	const pcCre = serializeCre(cre);
	cre.hp = 9;
	const npcCre = serializeCre(cre);
	// The view position is what GemRB writes back: Pos minus half of 640x480.
	const at = (x, y) => ({ pos: { x, y }, viewPos: { x: x - 320, y: y - 240 } });
	return serializeGam({
		version,
		gameTimeSeconds: 7200,
		realTime: 3311,
		whichFormation: 3,
		formations: [2, 4, 6, 8, 10],
		partyGold: 2047,
		npcAreaViewed: 1,
		weatherBits: 5,
		controlStatus: 0x20,
		expansion: 1,
		reputation: 120,
		currentLink: 7,
		worldMapArea: "AR0700",
		lastMasterArea: "AR0700",
		party: [
			{
				selected: 1,
				partyOrder: 0,
				name: "Gorion's Ward",
				area: "AR0700",
				...at(1200, 900),
				orientation: 6,
				modalState: 1,
				quickData: quickData({
					happiness: -2,
					weapons: [10, 11, 0xffff, 0xffff],
					spells: ["SPWI112"],
				}),
				statistics: statistics(100),
				talkCount: 4,
				embeddedCre: pcCre,
			},
			{
				partyOrder: 1,
				creResRef: "IMOEN2",
				area: "AR0700",
				...at(1240, 930),
				quickData: quickData(),
				statistics: statistics(200),
				embeddedCre: npcCre,
			},
		],
		npcs: [
			{
				partyOrder: 0xffff,
				creResRef: "JAHEIR7",
				area: "AR0602",
				...at(400, 500),
				quickData: quickData(),
				statistics: statistics(300),
				embeddedCre: npcCre,
			},
		],
		globals: new Map([
			["CHAPTER", 2],
			["SPRITE_IS_DEADIMOEN", 0],
			["MOD_FLAG", 0xfffffffe],
		]),
		journal: [{ strRef: 3927, gameTime: 54000, chapter: 2, unknown09: 0, section: 1, group: 0 }],
		familiar: { resRefs: ["FAMCAT", "", "", "", "", "", "", "", ""] },
		savedLocations: [{ area: "AR0700", pos: { x: 10, y: 20 } }],
		planeLocations: [{ area: "AR0601", pos: { x: 30, y: 40 } }],
	});
}

/** Assert byte equality, reporting the first differing offset. */
function sameBytes(actual, expected) {
	const n = Math.max(actual.length, expected.length);
	for (let i = 0; i < n; i++) {
		if (actual[i] !== expected[i])
			assert.fail(
				`byte 0x${i.toString(16)}: ${actual[i]} !== ${expected[i]} (lengths ${actual.length}/${expected.length})`,
			);
	}
}

function load(bytes) {
	const gam = parseGam({ name: "BALDUR", bytes });
	const game = new Game();
	const actor = () => new Actor({ getString: () => "" });
	const party = gam.party.map(actor);
	const npcs = gam.npcs.map(actor);
	importSavedGame(game, gam, party, npcs, "AR0700");
	const embedded = new Map(
		[...party, ...npcs].map((a, i) => [a, [...gam.party, ...gam.npcs][i].embeddedCre]),
	);
	return { game, putActor: (a) => embedded.get(a) };
}

test("a loaded BG2 game writes back to the same GAM bytes from live state", () => {
	const bytes = campaign();
	const { game, putActor } = load(bytes);
	assert.equal(
		game.version,
		GAMVersion.BG2,
		"LoadGame keeps the original version (SaveAsOriginal)",
	);
	const out = new MemoryStream("BALDUR.gam", new Uint8Array(bytes.length + 64));
	assert.equal(putGame(out, game, { putActor }), 0);
	sameBytes(out.data.subarray(0, out.Pos), bytes);

	// Live changes reach the file through the same fields.
	game.partyGold = 9;
	game.locals.set("chapter", 3);
	game.getPC(1, false).Selected = 1;
	const record = parseGam({ name: "x", bytes: serializeGam(exportGame(game, { putActor })) });
	assert.equal(record.partyGold, 9);
	assert.equal(record.globals.get("CHAPTER"), 3);
	assert.equal(record.party[1].selected, 1);
	assert.equal(record.npcs[0].partyOrder, 0xffff);
});

test("ToB keeps GAMEV2.1; other versions are refused; WriteGame names the file", (t) => {
	const tob = load(campaign("GAMEV2.1"));
	assert.equal(tob.game.version, GAMVersion.TOB);
	assert.equal(exportGame(tob.game, tob).version, "GAMEV2.1");

	const fresh = new Game(); // GemRB's own layout is not ported
	assert.equal(putGame(new MemoryStream("x", new Uint8Array(4096)), fresh, tob), -1);

	const fs = new MemoryFilesystem();
	setPlatformFilesystem(fs);
	t.after(() => setPlatformFilesystem(null));
	fs.makeDirectorySync("slot");
	const logs = [];
	const services = { ...tob, gameNameResRef: "BALDUR", log: (...args) => logs.push(args) };
	assert.equal(writeGame("slot", tob.game, services), 0);
	sameBytes(fs.files.get("slot/baldur.gam").bytes, campaign("GAMEV2.1"));
	assert.deepEqual(logs, [], "a written game reaches no failure log");

	// A game the writer cannot size is upstream's "internal error, game cannot be saved"
	// branch (Interface.cpp:3826–3828, 3838–3841): refused before any stream is created, so
	// no empty .gam is left behind and PutGame's own refusal never runs.
	fs.makeDirectorySync("slot2");
	const lines = captureLogs(() => {
		assert.equal(writeGame("slot2", fresh, services), -1);
	});
	assert.equal(fs.files.has("slot2/baldur.gam"), false, "nothing was created");
	assert.deepEqual(logs, []);
	assert.ok(
		lines.some((m) => /Internal error, game cannot be saved: slot2/.test(m?.message ?? String(m))),
		"the refusal is logged as upstream logs it",
	);

	// GetStoredFileSize is the byte count PutGame writes (GAMImporter.cpp:568–677).
	assert.equal(gamStoredFileSize(tob.game, tob), campaign("GAMEV2.1").length);
	// An injected importer that sizes the game as 0 takes the same refusal.
	fs.makeDirectorySync("slot3");
	assert.equal(writeGame("slot3", tob.game, { ...services, getStoredFileSize: () => 0 }), -1);
	assert.equal(fs.files.has("slot3/baldur.gam"), false);
});

/** Interface.cpp:3838–3841 names the folder; capture the engine Log line that carries it. */
function captureLogs(fn) {
	const lines = [];
	const writer = {
		writeLogMessage(m) {
			lines.push(m);
		},
		flush() {},
	};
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
	return lines;
}

test("the EE header carries the live zoom and encounter fields", () => {
	const { game, putActor } = load(campaign("GAMEV2.1"));
	game.randomEncounterArea = "AR0041";
	game.currentWorldMap = "WORLDMAP";
	game.FamiliarOwner = 1;
	const record = exportGame(game, { putActor, hasEEEffects: true, scalePercent: 125 });
	assert.deepEqual(record.enhancedHeader, {
		zoomLevel: 125,
		randomEncounterArea: "AR0041",
		currentWorldMap: "WORLDMAP",
		currentCampaign: "",
		familiarOwner: 1,
		randomEncounterEntry: "",
	});
	assert.equal(exportGame(game, { putActor }).enhancedHeader, undefined);
});

test("WriteGame embeds each actor through CREImporter::PutActor by default", async () => {
	const { importCreature, parseCre, putActor } = await import(
		"../src/plugins/CREImporter/CREImporter.js"
	);
	const bytes = campaign();
	const gam = parseGam({ name: "BALDUR", bytes });
	const actors = [...gam.party, ...gam.npcs].map((record) =>
		importCreature(parseCre({ name: record.creResRef || "PC", bytes: record.embeddedCre })),
	);
	const game = new Game();
	importSavedGame(game, gam, actors.slice(0, 2), actors.slice(2), "AR0700");
	const written = parseGam({ name: "x", bytes: serializeGam(exportGame(game, {})) });
	for (const [i, record] of [...written.party, ...written.npcs].entries())
		sameBytes(record.embeddedCre, putActor(actors[i]));
});

test("PST-SAVE-4: exportGame carries the PST bestiary into the familiar block", () => {
	// GAMImporter.cpp:1161–1172 — the bestiary is written inside the familiar block when the
	// install has beasts.ini. `exportGame` used to drop `game.beasts`, so every PST save wrote
	// 260 zero bytes and the journal's Beasts page emptied on reload (found-issues PST-SAVE-4).
	const game = new Game();
	game.beasts[7] = 1;
	game.beasts[259] = 1;
	const record = exportGame(game, {});
	assert.equal(record.beasts.length, 260);
	assert.equal(record.beasts[7], 1);
	assert.equal(record.beasts[259], 1);
});

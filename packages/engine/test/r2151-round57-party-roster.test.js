// SPDX-License-Identifier: GPL-2.0-or-later
// Round 57, party-roster lane — a load is all-or-none (PR57-1) and an empty `PCs`
// list is not a refusal (PR57-2).
//
// Audit: docs/engine/archive/audits/audit-round57-party-roster-2026-12-16.md
//
// Both laws are measured on the retail BG2:EE data: a live session is built, saved,
// then made to load a *broken* slot. Upstream would keep the running game
// (`Interface.cpp:2607–2620`: the new Game is published at the end and `cleanup:`
// leaves the old one alive), so the assertion is that the party is still there.
import assert from "node:assert/strict";
import {
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

const ENABLED = process.env.GRB_TEST_EE === "1";
const skip = ENABLED ? false : "set GRB_TEST_EE=1 to check against the BG2:EE disc";
const EE = decodeURIComponent(
	new URL("../../../_blobs_/Baldur's Gate II Enhanced Edition", import.meta.url).pathname,
);

function makeLogger(errors) {
	const fmt = (f, a) => {
		let i = 0;
		return String(f).replace(/\{\}/g, () => String(a[i++]));
	};
	return {
		warning() {},
		debug() {},
		message() {},
		once() {},
		error: (origin, f, ...a) => errors.push(`[${origin}] ${fmt(f, a)}`),
		getLevel: () => 0,
	};
}

async function bootEE(root, errors) {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const { bootEngine } = await import("../src/boot.js");
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(root),
		compression: nodeCompression,
		config: { gamePath: root, MultipleQuickSaves: true },
		logger: makeLogger(errors),
	});
	eng.guiScriptSvc().setMasterScript("BALDUR", "WORLDMAP");
	return eng;
}

const roster = (eng) => eng.game.pcs.map((pc) => pc.getName?.());

/** HandleFlags consumes QF_LOADGAME over a few pumps (Interface.cpp:845–884). */
async function loadSlot(eng, name) {
	const slot = eng.getSaveGames().find((s) => s.getName() === name);
	assert.ok(slot, `save slot ${name} is listed`);
	eng.queueLoadGame(slot);
	for (let i = 0; i < 6; i++) await eng.pumpFlags();
}

function slotDir(root, name) {
	const saveDir = join(root, "save");
	const dir = readdirSync(saveDir).find((entry) => entry.includes(name));
	assert.ok(dir, `the slot folder for ${name} exists`);
	return join(saveDir, dir);
}

function gamPath(root, name) {
	const dir = slotDir(root, name);
	const file = readdirSync(dir).find((entry) => entry.toLowerCase().endsWith(".gam"));
	assert.ok(file, `the slot ${name} carries a GAM`);
	return join(dir, file);
}

/** A live two-member session in one engine, then a slot saved from it. */
async function liveSession(root, errors, slotName = "Alpha") {
	const eng = await bootEE(root, errors);
	await eng.loadCampaignTemplate("BALDUR", "WORLDMAP");
	const hero = eng.createPartyMember({ name: "HERO" });
	hero.AreaName = "AR0602";
	hero.setPos({ x: 3700, y: 2800 });
	eng.game.joinParty(hero, 1 | 2);
	eng.game.currentArea = "AR0602";
	const map = eng.game.getMap("AR0602", true);
	map.addActor(hero);
	const imoen = eng.game.npcs.find((n) => n.getName?.() === "Imoen");
	assert.ok(imoen, "the shipped roster carries an Imoen");
	imoen.AreaName = "AR0602";
	imoen.setPos({ x: 3750, y: 2800 });
	eng.game.joinParty(imoen, 1 | 2);
	map.addActor(imoen);
	eng.game.partyGold = 111;
	assert.equal(eng.saveGame(slotName), 0, `the ${slotName} slot is written`);
	return { eng, hero, imoen };
}

test("PR57-1: a slot whose GAM cannot be read leaves the running party alive", {
	skip,
}, async (t) => {
	const errors = [];
	const root = mkdtempSync(join(tmpdir(), "grb-roster-a-"));
	t.after(() => rmSync(root, { recursive: true, force: true }));
	for (const name of readdirSync(EE))
		if (!["save", "keymap.ini"].includes(name.toLowerCase()))
			symlinkSync(join(EE, name), join(root, name));
	mkdirSync(join(root, "save"));

	const { eng } = await liveSession(root, errors, "Alpha");
	// A second slot, then a GAM truncated inside its header: `parseGam` throws before the
	// destructive prologue runs, because the reset moved after every archive-local read.
	assert.equal(eng.saveGame("Broken"), 0);
	const gam = gamPath(root, "Broken");
	writeFileSync(gam, readFileSync(gam).subarray(0, 64));

	const before = roster(eng);
	assert.deepEqual(before, ["HERO", "Imoen"], "the session holds its party");
	const area = eng.game.currentArea;
	const gold = eng.game.partyGold;

	await loadSlot(eng, "Broken");

	assert.deepEqual(roster(eng), before, "a failed load does not cost the player the party");
	assert.equal(eng.game.currentArea, area, "and does not move them");
	assert.equal(eng.game.partyGold, gold, "and does not touch the purse");
	assert.ok(eng.game.maps.length > 0, "the area graph is still there");
	assert.ok(
		errors.some((line) => /Unable to load game/i.test(line)),
		"the failure is on the console (rule 12)",
	);
	// The session keeps working: a save after the failed load still succeeds.
	assert.equal(eng.saveGame("After"), 0, "the engine is still usable");
});

test("PR57-2: a GAM with no PC records loads its NPC roster instead of refusing", {
	skip,
}, async (t) => {
	const errors = [];
	const root = mkdtempSync(join(tmpdir(), "grb-roster-b-"));
	t.after(() => rmSync(root, { recursive: true, force: true }));
	for (const name of readdirSync(EE))
		if (!["save", "keymap.ini"].includes(name.toLowerCase()))
			symlinkSync(join(EE, name), join(root, name));
	mkdirSync(join(root, "save"));

	const { eng } = await liveSession(root, errors, "Alpha");
	assert.equal(eng.saveGame("NoPcs"), 0);

	// Rewrite the slot's GAM with zero PC records: `GAMImporter.cpp:174–189` imports
	// nothing and `ConsolidateParty`'s loop is a no-op at size 0 (`Game.cpp:305`).
	const { parseGam, serializeGam } = await import("../src/plugins/GAMImporter/GAMImporter.js");
	const path = gamPath(root, "NoPcs");
	const gam = parseGam({ name: "NoPcs.gam", bytes: readFileSync(path) }, { enhancedEdition: true });
	assert.ok(gam.party.length > 0, "the saved slot starts with a party");
	gam.party = [];
	writeFileSync(path, serializeGam(gam));

	await loadSlot(eng, "NoPcs");

	assert.deepEqual(roster(eng), [], "no PCs were invented");
	assert.ok(eng.game.npcs.length > 0, "the NPC roster the GAM carries was imported");
	assert.equal(
		errors.filter((line) => /no party|Unable to load game/i.test(line)).length,
		0,
		"nothing was refused (the oracle has no such guard)",
	);
});

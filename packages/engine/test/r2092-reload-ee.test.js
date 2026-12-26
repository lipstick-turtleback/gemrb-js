// r2092 — the reported "second game load breaks, Imoen leaves the party" path, pinned on the
// retail BG2:EE disc: two loads inside ONE engine (no page reload) must leave exactly the
// game a fresh boot of the second slot has — same party roster with the campaign NPC still in
// it, same gold, no stale tokens — and the reloaded game must still save. Also pins
// Interface::QuitGame's `game.reset()` seam (:2491), which had no supplier before this round.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readdirSync, rmSync, symlinkSync } from "node:fs";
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

const roster = (eng) =>
	eng.game.pcs.map((pc) => ({ name: pc.getName?.(), cre: pc.creResRef, inParty: pc.InParty }));

/** HandleFlags consumes QF_LOADGAME over a few pumps (Interface.cpp:845–884). */
async function loadSlot(eng, name) {
	const slot = eng.getSaveGames().find((s) => s.getName() === name);
	assert.ok(slot, `save slot ${name} is listed`);
	eng.queueLoadGame(slot);
	for (let i = 0; i < 6; i++) await eng.pumpFlags();
	// EnterGame's ChangeMap half, which the host performs through the GUI.
	eng.game.getMap(eng.game.currentArea, true);
}

test("r2092 EE: a second load in one engine restores the same game as a fresh boot", {
	skip,
}, async (t) => {
	const errors = [];
	const root = mkdtempSync(join(tmpdir(), "grb-reload-ee-"));
	t.after(() => rmSync(root, { recursive: true, force: true }));
	for (const name of readdirSync(EE))
		if (!["save", "keymap.ini"].includes(name.toLowerCase()))
			symlinkSync(join(EE, name), join(root, name));
	mkdirSync(join(root, "save"));

	// author two saves that differ: Alpha = 111 gold, Beta = 999 gold, both with Imoen
	const first = await bootEE(root, errors);
	await first.loadCampaignTemplate("BALDUR", "WORLDMAP");
	const hero = first.createPartyMember({ name: "HERO" });
	hero.AreaName = "AR0602";
	hero.setPos({ x: 3700, y: 2800 });
	first.game.joinParty(hero, 1 | 2);
	first.game.currentArea = "AR0602";
	const map = first.game.getMap("AR0602", true);
	map.addActor(hero);
	const imoen = first.game.npcs.find((n) => n.getName?.() === "Imoen");
	assert.ok(imoen, "the shipped roster carries an Imoen");
	imoen.AreaName = "AR0602";
	imoen.setPos({ x: 3750, y: 2800 });
	first.game.joinParty(imoen, 1 | 2);
	map.addActor(imoen);
	first.game.partyGold = 111;
	assert.equal(first.saveGame("Alpha"), 0);
	first.game.partyGold = 999;
	assert.equal(first.saveGame("Beta"), 0);

	// reference: a *fresh* engine loading Beta
	const ref = await bootEE(root, errors);
	await loadSlot(ref, "Beta");
	const wantRoster = roster(ref);
	assert.deepEqual(
		wantRoster.map((pc) => pc.name),
		["HERO", "Imoen"],
		"the reference game has the party and the campaign NPC",
	);

	// the reported path: ONE engine, load Alpha then Beta
	const eng = await bootEE(root, errors);
	await loadSlot(eng, "Alpha");
	assert.deepEqual(
		roster(eng).map((pc) => pc.name),
		["HERO", "Imoen"],
		"the first load restores its own slot",
	);
	eng.getTokenDictionary().set("RELOAD_MARK", "stale"); // GUIScript SetToken
	await loadSlot(eng, "Beta");

	assert.deepEqual(roster(eng), wantRoster, "the second load equals a fresh-boot load");
	assert.equal(
		eng.game.pcs.filter((pc) => /Imoen/i.test(pc.getName?.() ?? "")).length,
		1,
		"Imoen stays in the party exactly once",
	);
	assert.equal(eng.game.partyGold, ref.game.partyGold, "same party gold as the reference game");
	assert.equal(
		eng.getTokenDictionary().get("RELOAD_MARK"),
		undefined,
		"tokens.clear() (Interface.cpp:2517) drops the previous game's tokens",
	);
	assert.equal(
		errors.filter((e) => /requires a fresh game|Unable to load game/i.test(e)).length,
		0,
		"no load was refused",
	);
	// and the reloaded game still saves (load → play → save in one session)
	assert.equal(eng.saveGame("Gamma"), 0, "a save after the second load succeeds");
});

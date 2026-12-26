// r2135 — SL39-F2: a save's EE zoom level is applied when the game is entered, so a reload keeps
// the player's zoom and the next save writes it back instead of the control's default.
//
// Oracle: `Game.h:264` (`zoomLevel = 100`, "ee-style zoom"), read by `GAMImporter.cpp:146–155`
// (0 means the default), written back from the live control by `GAMImporter.cpp:837–840`
// (`stream->WriteDword(gc->GetScalePercent())`) and applied on entry at `Interface.cpp:876`
// (`gc->SetScalePercent(GetGame()->zoomLevel)`), between ChangeMap (`:872–875`) and the game-window
// attach (`:878–882`). The port parsed and re-wrote the field but never applied it, so a save made
// at 175 % reloaded at 100 % and the *next* save recorded 100 (round-39 measurement: 175 → 100).
//
// Pinned here: the default of a new game, the live-control write, the applied reload, the second
// save keeping the value, the control's clamp, and the 0 → 100 rule on the read side.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync } from "node:fs";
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

/** GemRB.EnterGame (GUIScript.cpp:355–359) — what the load screen script calls after LoadGame. */
async function enterGame(eng) {
	eng.guiScriptSvc().enterGame();
	for (let i = 0; i < 4; i++) await eng.pumpFlags();
}

async function loadSlot(eng, name) {
	const slot = eng.getSaveGames().find((s) => s.getName() === name);
	assert.ok(slot, `save slot ${name} is listed`);
	eng.queueLoadGame(slot);
	for (let i = 0; i < 6; i++) await eng.pumpFlags();
	eng.game.getMap(eng.game.currentArea, true);
}

/** The saved slot's GAM, parsed — the same bytes GemRB reads on load. */
async function slotGam(root, slotName) {
	const { parseGam } = await import("../src/plugins/GAMImporter/GAMImporter.js");
	const dir = readdirSync(join(root, "save")).find((d) => d.endsWith(`-${slotName}`));
	assert.ok(dir, `save folder of ${slotName}`);
	const gam = new Uint8Array(readFileSync(join(root, "save", dir, "BALDUR.gam")));
	return parseGam(
		{ name: "BALDUR.gam", bytes: gam },
		{ enhancedEdition: true, hasFeature: () => false },
	);
}

test("r2135 EE: the saved EE zoom is applied on entry and survives the next save", {
	skip,
}, async (t) => {
	const errors = [];
	const root = mkdtempSync(join(tmpdir(), "grb-f2-zoom-"));
	t.after(() => rmSync(root, { recursive: true, force: true }));
	for (const name of readdirSync(EE))
		if (!["save", "keymap.ini"].includes(name.toLowerCase()))
			symlinkSync(join(EE, name), join(root, name));
	mkdirSync(join(root, "save"));

	const eng = await bootEE(root, errors);
	await eng.loadCampaignTemplate("BALDUR", "WORLDMAP");
	const hero = eng.createPartyMember({ name: "HERO" });
	hero.AreaName = "AR0602";
	hero.setPos({ x: 3700, y: 2800 });
	eng.game.joinParty(hero, 1 | 2);
	eng.game.currentArea = "AR0602";
	eng.game.getMap("AR0602", true).addActor(hero);

	const gc = eng.gameControl;
	assert.equal(gc.getScalePercent(), 100, "a new game starts at the default zoom (Game.h:264)");
	// the clamp: Clamp(level, 25, 160) then (value - 20) / 5 (GameControl.cpp:2904–2907)
	gc.setScalePercent(400);
	assert.equal(gc.getScalePercent(), 160, "the percent is clamped to 160");
	gc.setScalePercent(1);
	assert.equal(gc.getScalePercent(), 25, "…and to 25");
	gc.setScalePercent(150);
	assert.equal(gc.getScalePercent(), 150, "zoomed in a step (GameControl.cpp:2902–2908)");

	assert.equal(eng.saveGame("Z0"), 0, "the save at 150 % succeeds");
	assert.equal(
		(await slotGam(root, "Z0")).enhancedHeader.zoomLevel,
		150,
		"the save records the live control (GAMImporter.cpp:837–840)",
	);

	// the reported path: a fresh engine loads Z0 — the enter-game pass must apply the saved zoom
	const ref = await bootEE(root, errors);
	await loadSlot(ref, "Z0");
	await enterGame(ref);
	assert.equal(ref.game.zoomLevel, 150, "the GAM's zoom is imported (GAMImporter.cpp:146–155)");
	assert.equal(
		ref.gameControl.getScalePercent(),
		150,
		"Interface.cpp:876 applies it to the game control on entry",
	);

	// and the next save keeps it rather than writing the control's 100 (the F2 defect)
	assert.equal(ref.saveGame("Z1"), 0);
	assert.equal(
		(await slotGam(root, "Z1")).enhancedHeader.zoomLevel,
		150,
		"the reloaded game re-saves the same zoom",
	);

	assert.equal(
		errors.filter((e) => /Unable to load game|not a valid GAM/i.test(e)).length,
		0,
		"no load was refused",
	);
});

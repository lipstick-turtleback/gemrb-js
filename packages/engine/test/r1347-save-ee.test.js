// r1347 — native save round trip on the retail BG2:EE disc (P1 save-writing "audit the
// remaining edition-specific save state"): a fresh EE campaign saves GAM+SAV into a
// numbered slot, the files parse with the native importers, and a rebooted engine
// restores party gold, the PC, the current area, an area local and the actor from the
// SAV — then saves again from the loaded game. Mirrors save-pipeline-real.test.js
// (demo) with the EE game folder, symlink-mounted into a temp root so _blobs_ stays
// pristine.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { parseSav } from "@gemrb-js/formats/plugins/SAVImporter/SAVImporter.js";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import { getAmbientManager } from "../src/core/Interface.js";
import { parseGam } from "../src/plugins/GAMImporter/GAMImporter.js";

const ENABLED = process.env.GRB_TEST_EE === "1";
const skip = ENABLED ? false : "set GRB_TEST_EE=1 to check against the BG2:EE disc";
const EE = gameFolder("Baldur's Gate II Enhanced Edition");

// "Unable to open save game directory" is the fresh-install condition (empty save dir
// on first boot) — not a save-path failure. Upstream returns silently there
// (SaveGameIterator.cpp:278–280); the log is the port's rule-12 addition.
const BENIGN =
	/LoadScreen|LoadProgress|Video Driver|worldmap pair|random item|Unable to open save game directory|no window manager attached/i;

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

test("r1347 EE: save → parse → reboot → load restores party, area, locals and actors (BG2:EE disc)", {
	skip,
}, async (t) => {
	const errors = [];
	const root = mkdtempSync(join(tmpdir(), "grb-eesave-"));
	t.after(() => rmSync(root, { recursive: true, force: true }));
	for (const name of readdirSync(EE))
		if (!["save", "keymap.ini"].includes(name.toLowerCase()))
			symlinkSync(join(EE, name), join(root, name));
	mkdirSync(join(root, "save")); // the fresh-install save dir exists but is empty
	const read = (slot, name) => new Uint8Array(readFileSync(join(root, "save", slot, name)));

	const eng = await bootEE(root, errors);
	await eng.loadCampaignTemplate("BALDUR", "WORLDMAP");
	const pc = eng.createPartyMember({ name: "EEHERO" });
	pc.AreaName = "AR0602";
	pc.setPos({ x: 3700, y: 2800 });
	eng.game.joinParty(pc, 1 | 2); // JP_JOIN | JP_SELECT
	eng.game.currentArea = "AR0602";
	const source = eng.game.getMap("AR0602", true);
	source.addActor(pc);
	source.locals.set("EE_SAVE_MARK", 4242);
	eng.game.partyGold = 777;

	assert.equal(eng.saveGame("EEFirst"), 0);
	assert.deepEqual(readdirSync(join(root, "save")), ["000000007-EEFirst"]);
	const gam = parseGam({ name: "g", bytes: read("000000007-EEFirst", "BALDUR.gam") });
	assert.equal(gam.partyGold, 777, "GAM carries the party gold");
	assert.equal(gam.party.length, 1);
	assert.equal(gam.party[0].area, "AR0602", "GAM party member area");
	const sav = parseSav({ name: "BALDUR.sav", bytes: read("000000007-EEFirst", "BALDUR.sav") });
	assert.ok(sav.has("ar0602.are"), "SAV carries the current area");
	assert.ok(sav.has("worldmap.wmp"), "EE SAV carries the world map");

	// reboot into the same root and restore from the slot files
	const next = await bootEE(root, errors);
	const slots = next.getSaveGames();
	assert.deepEqual(
		slots.map((s) => [s.getSaveID(), s.getName()]),
		[[7, "EEFirst"]],
		"the save iterator lists the EE slot",
	);
	const slotDir = join(root, "save", "000000007-EEFirst");
	const files = readdirSync(slotDir);
	const pick = (re) =>
		new Uint8Array(
			readFileSync(
				join(
					slotDir,
					files.find((f) => re.test(f)),
				),
			),
		);
	// M3 (r2092): Interface.cpp:2604–2605 — "rarely caused crashes while loading, so stop the
	// ambients" runs right before the loaded objects are published, so a load cannot leave the
	// previous game's ambient bed playing under the loading screen.
	const ambient = getAmbientManager();
	assert.ok(ambient, "the boot installs an ambient manager even with the null sound driver");
	let ambientResets = 0;
	const originalReset = ambient.reset.bind(ambient);
	ambient.reset = () => {
		ambientResets++;
		return originalReset();
	};
	await next.loadSavedGame({ gam: pick(/\.gam$/i), sav: pick(/\.sav$/i) });
	ambient.reset = originalReset;
	assert.equal(
		ambientResets,
		1,
		"LoadGame stops the ambients before the swap (Interface.cpp:2604–2605)",
	);
	assert.equal(next.game.partyGold, 777, "gold restored from the EE GAM");
	assert.equal(next.game.pcs.length, 1, "party restored");
	assert.equal(next.game.currentArea, "AR0602", "current area restored");
	const restored = next.game.getPC(0, true);
	assert.ok(restored.InParty > 0, "the restored PC is in the party");
	const map = next.game.getMap("AR0602", true);
	assert.equal(map.locals.get("EE_SAVE_MARK"), 4242, "area local restored from the SAV ARE");
	assert.ok(
		map.actors.some((a) => a === restored || a.InParty),
		"the PC is present in the restored area",
	);

	// save again from the loaded game: the running save's areas ride along
	const goldAtSave = next.game.partyGold;
	assert.equal(next.saveGame("EESecond"), 0);
	assert.deepEqual(readdirSync(join(root, "save")).sort(), [
		"000000007-EEFirst",
		"000000008-EESecond",
	]);
	const second = parseSav({ name: "BALDUR.sav", bytes: read("000000008-EESecond", "BALDUR.sav") });
	assert.ok(second.has("ar0602.are"), "the visited area is written into the second SAV");
	assert.equal(
		parseGam({ name: "g", bytes: read("000000008-EESecond", "BALDUR.gam") }).partyGold,
		goldAtSave,
		"the second GAM carries the live party gold",
	);

	const saveErrors = errors.filter((e) => !BENIGN.test(e));
	assert.deepEqual(saveErrors, [], "no save-path ERROR logs (rule 12)");
});

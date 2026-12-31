// SPDX-License-Identifier: GPL-2.0-or-later
// An IWD:EE save carries its party portraits, and the load screen reads them back.
//
// The save writer copies each PC's portrait through `CopyPortrait(true)` and writes `PORTRT<i>.bmp`
// when a sprite comes back (SaveGameIterator.cpp:426–435); both halves need a video driver, because
// `BMPImporter.getSprite2D` asks it for the pixels (r2136 pins the BG2:EE arms). IWD:EE's portraits
// are ordinary 420×660 BMPs in the KEY (`HAMT_L`, `DFF_L`, `HFW2_L`), so the same path must answer —
// this pins it against the real install, which is what the save/list screen of the picture set shows.
//
// Enable with GRB_TEST_IWDEE=1 (game data is local-only, rule 2).

import assert from "node:assert/strict";
import {
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	statSync,
	symlinkSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";

const ENABLED = process.env.GRB_TEST_IWDEE === "1";
const skip = ENABLED ? false : "set GRB_TEST_IWDEE=1 to check against IWD:EE data";
const GAME = gameFolder("Icewind Dale Enhanced Edition/");

function makeRoot(t) {
	const root = mkdtempSync(join(tmpdir(), "grb-iwdee-save-"));
	t.after(() => rmSync(root, { recursive: true, force: true }));
	for (const name of readdirSync(GAME)) {
		if (name.toLowerCase() === "save") continue;
		symlinkSync(join(GAME, name), join(root, name));
	}
	mkdirSync(join(root, "save"));
	return root;
}

function makeLogger(said) {
	const fmt = (f, a) => {
		let i = 0;
		return String(f).replace(/\{\}/g, () => String(a[i++]));
	};
	return {
		warning: (origin, f, ...a) => said.push(`[W ${origin}] ${fmt(f, a)}`),
		error: (origin, f, ...a) => said.push(`[E ${origin}] ${fmt(f, a)}`),
		debug() {},
		message() {},
		once() {},
		getLevel: () => 0,
	};
}

async function bootEE(root, said) {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const { bootEngine } = await import("../src/boot.js");
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(root),
		compression: nodeCompression,
		config: { gamePath: root, MultipleQuickSaves: true },
		logger: makeLogger(said),
	});
	eng.guiScriptSvc().setMasterScript("BALDUR", "WORLDMAP");
	return eng;
}

test("iwdee EE: a save carries PORTRT0.bmp and the load screen reads it", { skip }, async (t) => {
	const said = [];
	const root = makeRoot(t);
	const { Video, Sprite2D, setVideoDriver } = await import("../src/index.js");
	// the page's driver, in essence: a sprite factory over the pixels the importer hands it
	setVideoDriver(
		new Video({
			createSprite: (frame, pixels, format) =>
				new Sprite2D(frame, pixels, format, frame.w * format.Bpp),
		}),
	);
	t.after(() => setVideoDriver(null));

	const eng = await bootEE(root, said);
	await eng.loadCampaignTemplate("BALDUR", "WORLDMAP");
	const hero = eng.createPartyMember({ name: "HERO" });
	// the recipe's own pair: IWD:EE ships `_L` and `_M` only, so the small name resolves to nothing
	hero.SmallPortrait = "HMF_S";
	hero.LargePortrait = "HMF_L";
	eng.game.joinParty(hero, 1 | 2);
	const map = eng.game.getMap("AR2100", true); // Easthaven
	eng.game.currentArea = "AR2100";
	map.addActor(hero, true); // the init half is what sets the actor's map (Map.cpp:2578)
	assert.equal(hero.getCurrentArea(), eng.game.getCurrentArea(), "the hero is in the current area");

	// upstream's own call answers nothing here — the reason the slot was empty (IWDPORT-1)
	assert.equal(hero.copyPortrait(true), null, "IWD:EE has no small portrait to copy");
	assert.ok(hero.copyPortrait(false), "the large one is there (HMF_L)");
	assert.equal(eng.saveGame("P0"), 0, "the engine saved");

	const dir = readdirSync(join(root, "save")).find((d) => d.endsWith("-P0"));
	assert.ok(dir, "a slot folder was made");
	const slot = join(root, "save", dir);
	const files = readdirSync(slot).map((f) => f.toUpperCase());
	assert.ok(files.includes("PORTRT0.BMP"), `the slot carries PORTRT0.bmp: ${files.join(",")}`);
	assert.ok(statSync(join(slot, "PORTRT0.bmp")).size > 1000, "the portrait has image bytes");
	// saved at its true size `_L`, as upstream asks of whatever portrait it writes (:437–440)
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const { BMPImporter } = await import("@gemrb-js/formats/plugins/BMPImporter/BMPImporter.js");
	const imp = new BMPImporter({ compression: nodeCompression });
	assert.ok(
		imp.import({ name: "PORTRT0", bytes: new Uint8Array(readFileSync(join(slot, "PORTRT0.bmp"))) }),
	);
	assert.deepEqual([imp.size.w, imp.size.h], [420, 660], "the saved portrait is the large one");
	// the preview is empty here (no screenshot passed), and stays listed — upstream's own result
	assert.ok(files.includes("BALDUR.BMP"), "the preview file exists even without a picture");

	const entry = eng.getSaveGames().find((s) => s.getName() === "P0");
	assert.ok(
		entry,
		`the slot is listed (${said.filter((l) => l.includes("Ignoring")).join(" | ")})`,
	);
	assert.equal(entry.PortraitCount, 1, "one portrait counted (SaveGameIterator.js:561)");
	assert.ok(entry.getPortrait(0), "SaveGame.getPortrait(0) answers a sprite");
});

// r2136 — SL39-F4, re-measured: the saved portraits are gated on the video driver, not broken.
//
// `SaveGameIterator::DoSaveGame` writes one `PORTRT<i>` per PC from `Actor::CopyPortrait(true)`
// (`SaveGameIterator.cpp:421–435` → `Actor.cpp:6478–6485` → `ImageMgr::GetSprite2D`). In the port
// that last step is `BMPImporter.getSprite2D`, which asks for `services.videoDriver ?? VideoDriver`
// (`BMPImporter.js:260–282`); `VideoDriver` is the engine-wide binding that `Interface::InitVideo`
// (`Interface.cpp:1086` → `initVideo`) installs, so a headless boot leaves it null and *every*
// image answers null. The round-39 lane read that null as a defect; it is the harness.
//
// Pinned here, both halves:
// - with a `Video` stub (what the browser host's driver is), a save carries `PORTRT0.bmp` with the
//   portrait's own size and the slot's `SaveGame` entry reports it — the reader side of
//   `SaveGameIterator.cpp:131–141` (`SaveGame.getPortrait`);
// - without a driver, `copyPortrait` answers null and no `PORTRTn.bmp` is written, which is the
//   measurement the old row mistook for a bug;
// - `Actor.copyPortrait`'s "none" guard compares caselessly (`ResRef`, `Actor.cpp:6481`), so the
//   shipped `"None"` spelling hits it.
// SPDX-License-Identifier: GPL-2.0-or-later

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

const ENABLED = process.env.GRB_TEST_EE === "1";
const skip = ENABLED ? false : "set GRB_TEST_EE=1 to check against the BG2:EE disc";
const EE = gameFolder("Baldur's Gate II Enhanced Edition");

function makeLogger(errors) {
	const fmt = (f, a) => {
		let i = 0;
		return String(f).replace(/\{\}/g, () => String(a[i++]));
	};
	return {
		// warnings too: the headless boot's "No Video Driver Available" is a WARNING (Interface.cpp:1091)
		warning: (origin, f, ...a) => errors.push(`[W ${origin}] ${fmt(f, a)}`),
		debug() {},
		message() {},
		once() {},
		error: (origin, f, ...a) => errors.push(`[${origin}] ${fmt(f, a)}`),
		getLevel: () => 0,
	};
}

/** A new root with the retail install symlinked in and an empty save folder. */
function makeRoot(t) {
	const root = mkdtempSync(join(tmpdir(), "grb-portrait-"));
	t.after(() => rmSync(root, { recursive: true, force: true }));
	for (const name of readdirSync(EE))
		if (!["save", "keymap.ini"].includes(name.toLowerCase()))
			symlinkSync(join(EE, name), join(root, name));
	mkdirSync(join(root, "save"));
	return root;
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

/** A PC in AR0602 with a real shipped portrait, saved under `slot`. */
async function saveWithPortrait(eng, root, slot) {
	await eng.loadCampaignTemplate("BALDUR", "WORLDMAP");
	const hero = eng.createPartyMember({ name: "HERO" });
	hero.SmallPortrait = "NIMOENS"; // shipped in the install as NIMOENS.bmp
	hero.AreaName = "AR0602";
	eng.game.joinParty(hero, 1 | 2);
	eng.game.currentArea = "AR0602";
	eng.game.getMap("AR0602", true).addActor(hero);
	assert.equal(eng.saveGame(slot), 0, `save ${slot}`);
	const dir = readdirSync(join(root, "save")).find((d) => d.endsWith(`-${slot}`));
	assert.ok(dir, `slot folder of ${slot}`);
	return { hero, dir };
}

test("r2136 EE: a save carries PORTRTn.bmp when a video driver exists (the browser's case)", {
	skip,
}, async (t) => {
	const errors = [];
	const root = makeRoot(t);
	const { Video, Sprite2D, setVideoDriver } = await import("../src/index.js");
	// the stub the platform-web save tests use; the browser host installs the real driver
	setVideoDriver(
		new Video({
			createSprite: (frame, pixels, format) =>
				new Sprite2D(frame, pixels, format, frame.w * format.Bpp),
		}),
	);
	t.after(() => setVideoDriver(null));

	const eng = await bootEE(root, errors);
	const { hero, dir } = await saveWithPortrait(eng, root, "P0");
	const slotPath = join(root, "save", dir);

	assert.ok(hero.copyPortrait(true), "CopyPortrait(true) answers a sprite (Actor.cpp:6478–6485)");
	const written = readdirSync(slotPath).find((f) => f.toUpperCase() === "PORTRT0.BMP");
	assert.ok(
		written,
		`the slot carries PORTRT0.bmp (SaveGameIterator.cpp:421–435): ${readdirSync(slotPath).join(",")}`,
	);
	assert.ok(statSync(join(slotPath, written)).size > 1000, "the portrait file has image bytes");

	// what was written is the portrait, at its own size (the oracle keeps the true size, :426–431)
	const { BMPImporter } = await import("@gemrb-js/formats/plugins/BMPImporter/BMPImporter.js");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const imp = new BMPImporter({ compression: nodeCompression });
	assert.ok(
		imp.import({ name: "PORTRT0", bytes: new Uint8Array(readFileSync(join(slotPath, written))) }),
		"the written portrait decodes as a BMP",
	);
	const { extToType } = await import("@gemrb-js/formats/core/Resources/resource-types.js");
	const source = eng.scheduler.getBytesSync("NIMOENS", extToType("bmp"));
	assert.ok(source?.length, "NIMOENS.bmp exists in the install");
	const src = new BMPImporter({ compression: nodeCompression });
	assert.ok(src.import({ name: "NIMOENS", bytes: source }));
	assert.deepEqual(
		[imp.size.w, imp.size.h],
		[src.size.w, src.size.h],
		"the saved portrait keeps the source size",
	);

	// the reader side: the slot lists the portrait and hands back a sprite (:131–141)
	const ref = await bootEE(root, errors);
	const entry = ref.getSaveGames().find((s) => s.getName() === "P0");
	assert.ok(entry, "the slot is listed");
	assert.equal(entry.PortraitCount, 1, "one portrait counted (SaveGameIterator.js:532)");
	assert.ok(entry.getPortrait(0), "SaveGame.getPortrait(0) answers a sprite");
});

test("r2136 EE: headless, the same save writes no portrait — the driver is the gate", {
	skip,
}, async (t) => {
	const errors = [];
	const root = makeRoot(t);
	const { setVideoDriver } = await import("../src/index.js");
	setVideoDriver(null);
	t.after(() => setVideoDriver(null));

	const eng = await bootEE(root, errors);
	const { hero, dir } = await saveWithPortrait(eng, root, "H0");
	const files = readdirSync(join(root, "save", dir));
	assert.equal(
		hero.copyPortrait(true),
		null,
		"no driver → ImageMgr::GetSprite2D has no video to draw with",
	);
	assert.equal(
		files.filter((f) => f.toUpperCase().startsWith("PORTRT")).length,
		0,
		`the headless save writes no portrait (the round-39 row read this as a defect): ${files.join(",")}`,
	);
	// and the reason is logged, not silent (rule 12): the boot says it has no driver
	assert.ok(
		errors.some((e) => /No Video Driver Available/i.test(e)),
		`the headless boot names the missing driver: ${errors.join(" | ")}`,
	);
});

test("r2136: copyPortrait's 'none' guard is caseless (Actor.cpp:6480–6481)", async () => {
	const { Actor } = await import("../src/core/Scriptable/Actor.js");
	const actor = new Actor({});
	const sprite = { kind: "sprite" };
	actor.services = {
		gameData: { services: { getImageMgr: () => ({ getSprite2D: () => sprite }) } },
	};

	for (const spelling of ["None", "NONE", "none", "NoNe"]) {
		actor.SmallPortrait = spelling;
		assert.equal(
			actor.copyPortrait(true),
			null,
			`"${spelling}" is the ResRef "none" (skip our fallback)`,
		);
	}
	actor.SmallPortrait = "NIMOENS";
	assert.equal(
		actor.copyPortrait(true),
		sprite,
		"a real portrait resolves through the image manager",
	);
	actor.SmallPortrait = "NIMOENS";
	actor.LargePortrait = "none";
	assert.equal(actor.copyPortrait(false), null, "the large arm uses the same guard");
});

// SPDX-License-Identifier: GPL-2.0-or-later
// The Debug drawer's save transfer against real game data: capture the running BG2:EE game
// with the engine's own save writer, wrap it in the debug bundle, import that bundle into a
// fresh save store, and load it with a fresh boot. Everything in between is the engine's own
// save/load path (SaveGameIterator.cpp:387–450, Interface.cpp:3895–3948), so a passing run
// means the file the Export button writes is a real, loadable save — not a summary of one.

import assert from "node:assert/strict";
import test from "node:test";
import { bootEngine, PixelFormat, Region, Sprite2D, setVideoDriver, Video } from "@gemrb-js/engine";
import { NodeFilesystem } from "@gemrb-js/platform-node/filesystem";
import { webCompression } from "@gemrb-js/platform-web/compression";
import { SaveFilesystem } from "@gemrb-js/platform-web/save-filesystem";
import { fakeDir } from "@gemrb-js/test-kit/fake-folder";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import { buildSaveBundle, planSaveImport, readSaveBundle } from "./save-bundle.js";

const FOLDER = "Baldur's Gate II Enhanced Edition";
const quiet = { warning() {}, debug() {}, message() {}, error() {}, getLevel: () => 0 };

function createVideo() {
	const createSprite = (frame, pixels, format) =>
		new Sprite2D(frame, pixels, format, frame.w * format.Bpp);
	const video = new Video({ createSprite });
	setVideoDriver(video);
	const pixels = new Uint8Array(400);
	for (let i = 0; i < pixels.length; i += 4) pixels.set([12, 200, 90, 255], i);
	const preview = video.spriteScaleDown(
		createSprite(new Region(0, 0, 10, 10), pixels, PixelFormat.rgba32Bit()),
		5,
	);
	return { video, preview };
}

test("a live BG2:EE debug export imports into a fresh save store and loads", {
	skip: process.env.GRB_TEST_EE !== "1" && "set GRB_TEST_EE=1 to check against BG2:EE",
}, async (t) => {
	const root = gameFolder(`${FOLDER}`);
	const base = new NodeFilesystem(root);
	const { video, preview } = createVideo();
	t.after(() => setVideoDriver(null));
	const openStorage = async () => {
		const opfs = fakeDir();
		const fs = new SaveFilesystem(base, { root: async () => opfs });
		await fs.prepareSync();
		return fs;
	};
	const boot = (filesystem) =>
		bootEngine({ filesystem, compression: webCompression, logger: quiet, config: {} });

	// 1. A running game at an arbitrary moment: a party member, gold, an area.
	const source = await openStorage();
	const engine = await boot(source);
	await engine.loadCampaignTemplate();
	const pc = engine.createPartyMember();
	pc.AreaName = "AR0602";
	pc.setPos({ x: 3700, y: 2800 });
	engine.game.joinParty(pc, 3);
	engine.game.partyGold = 4242;
	assert.ok(engine.game.getMap("AR0602", true));

	// 2. The export: the engine's save writer into a throwaway draft, then the bundle.
	const { result, files } = source.captureSave(() =>
		engine.saveGame("Export test", null, preview, { displaySuccess: false }),
	);
	assert.equal(result, 0, "the engine saved the running game");
	const captured = [...files.keys()];
	assert.ok(
		captured.some((path) => path.endsWith("/BALDUR.GAM") || path.endsWith("/BALDUR.gam")),
		`the capture holds the GAM: ${captured.join(", ")}`,
	);
	assert.equal(
		source.listSync("save").includes(captured[0].split("/")[1]),
		false,
		"a debug export leaves browser storage alone",
	);
	const bundle = buildSaveBundle({
		entries: [...files].map(([path, bytes]) => ({ path, bytes })),
		meta: { area: engine.game.currentArea },
	});
	assert.ok(bundle.length > 1024, "the bundle carries a real save, not an empty shell");

	// 3. The import: read the file back and install it into a fresh store.
	const { entries, meta } = await readSaveBundle(bundle);
	assert.equal(meta.area, engine.game.currentArea);
	const plan = planSaveImport({ entries, taken: [] });
	assert.equal(plan.refusal, null);
	const target = await openStorage();
	const installed = await target.importSave(plan.files);
	assert.deepEqual(installed.slots, [plan.folder]);
	assert.deepEqual(target.listSync("save"), [plan.folder]);

	// 4. A fresh boot finds the imported slot through the ordinary scan and loads it.
	const next = await boot(target);
	const slot = next.getSaveGames().find((save) => save.getPath() === `save/${plan.folder}`);
	assert.ok(slot, `the engine lists the imported slot ${plan.folder}`);
	const read = async (name) => {
		const file = await target.open(`${slot.getPath()}/${name}`);
		try {
			return file.readSync(0, file.size);
		} finally {
			await file.close();
		}
	};
	const sav = await read("baldur.sav");
	await next.loadSavedGame({
		gam: await read("baldur.gam"),
		sav,
		wmp: target.existsSync(`${slot.getPath()}/worldmap.wmp`)
			? await read("worldmap.wmp")
			: undefined,
	});
	assert.equal(next.game.partyGold, 4242, "the exported world state came back");
	const restored = next.game.getPC(0, true);
	assert.equal(restored.AreaName.toUpperCase(), "AR0602", "the exported character came back");
});

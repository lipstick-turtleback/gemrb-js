// SPDX-License-Identifier: GPL-2.0-or-later
// r2147 — round-53 options-window pins (OPT53-1…5).
//
// One shape, five faces: the port kept a *second* store for a value the oracle keeps in one place.
// `Actor::UpdateActorConfig` writes "Difficulty Level" into the GUI dictionary (`Actor.cpp:1595`,
// `:1605` — "also set it for GUIOPT"), the port's callback moved only `Game.difficulty`, so the
// slider, the persisted ini and `LUCommon`'s HP-roll gate all read the pre-clamp value. The option
// pages alias their window `SUB_WIN` and set `WF_BORDERLESS` (`GUIOPT.py:135–136` and five siblings),
// which the port's shared module had dropped; and `GUIOPT*.py` sets **no** tooltip at all, so the
// four the port invented put a hover hint on 74 controls.

import assert from "node:assert/strict";
import test from "node:test";
import {
	bootEngine,
	createWindowFromChu,
	extToType,
	parseChu,
	WindowFlags,
	WindowManager,
} from "@gemrb-js/engine";
import { updateActorConfig } from "../src/core/Scriptable/Actor.js";
import { openVideoOptions } from "../src/GUIScripts/GUIOPT.js";

const EE = "_blobs_/Baldur's Gate II Enhanced Edition/";
const SKIP = process.env.GRB_TEST_EE !== "1" && "set GRB_TEST_EE=1 to use local BG2:EE data";

const quiet = {
	warning() {},
	debug() {},
	message() {},
	error() {},
	once() {},
	getLevel: () => 0,
};

async function eeBoot() {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const path = decodeURIComponent(new URL(`../../../${EE}`, import.meta.url).pathname);
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(path),
		compression: nodeCompression,
		config: { gamePath: path },
		logger: quiet,
	});
	await eng.loadCampaignTemplate();
	return eng;
}

test("OPT53-1: UpdateActorConfig writes Difficulty Level into the dictionary (Actor.cpp:1595,1605)", () => {
	const written = {};
	const seen = [];
	const run = (dict) =>
		updateActorConfig({
			game: { hofMode: false, getPartySize: () => 0 },
			getDictionaryValue: (name, def) => dict[name] ?? def,
			setDictionaryValue: (name, value) => {
				written[name] = value;
				seen.push([name, value]);
			},
			applySpell: () => {},
		});

	// Nightmare Mode forces Difficulty::Hard (4) into the dictionary, whatever the slider says.
	run({ "Nightmare Mode": 1, "Difficulty Level": 0 });
	assert.deepEqual(seen, [["Difficulty Level", 4]]);

	// Story Mode turning on forces Difficulty::Default (0).
	seen.length = 0;
	run({ "Nightmare Mode": 0, "Story Mode": 1, "Difficulty Level": 3 });
	assert.deepEqual(seen, [["Difficulty Level", 0]]);
});

test("OPT53-1: the boot's dictionary callback writes both stores, so the slider and SaveConfig see it", {
	skip: SKIP,
}, async () => {
	const eng = await eeBoot();
	eng.setGameplayOption("Story Mode", 0, { startup: true });
	eng.setGameplayOption("Nightmare Mode", 0, { startup: true });
	eng.setGameplayOption("Difficulty Level", 0, { startup: true });

	eng.setGameplayOption("Nightmare Mode", 1);
	assert.equal(eng.dictionary.get("Difficulty Level"), 4, "the GUI dictionary carries the clamp");
	assert.equal(eng.game.difficulty, 4, "and the port's mirror agrees");

	// Story Mode overrides it back to Default, again in both stores.
	eng.setGameplayOption("Nightmare Mode", 0);
	eng.setGameplayOption("Difficulty Level", 3);
	eng.setGameplayOption("Story Mode", 1);
	assert.equal(eng.dictionary.get("Difficulty Level"), 0, "Story Mode resets the slider face");
});

test("OPT53-2: GemRB.SaveConfig refreshes the actor config before dumping (GUIScript.cpp:4294–4298)", {
	skip: SKIP,
}, async () => {
	const eng = await eeBoot();
	// A write that bypasses the GUI helpers: only `SaveConfig`'s own UpdateActorConfig can turn
	// this into the clamped value the core would have derived.
	eng.dictionary.set("Nightmare Mode", 1);
	eng.dictionary.set("Difficulty Level", 0);
	eng.guiScriptSvc().saveConfig();
	assert.equal(eng.dictionary.get("Difficulty Level"), 4, "the pre-save refresh ran");
});

test("OPT53-3/4: every options sub-page aliases SUB_WIN and draws borderless (GUIOPT.py:135–136 and siblings)", {
	skip: SKIP,
}, async () => {
	const eng = await eeBoot();
	const chu = parseChu(eng.scheduler.getBytesSync("GUIOPT", extToType("chu")), "GUIOPT");
	const manager = new WindowManager();
	const loadWindow = (id, _pack) =>
		createWindowFromChu(
			chu,
			chu.windows.findIndex((w) => w.windowId === id),
			{
				windowManager: manager,
				getString: eng.getString,
				getFont: eng.cache.peekBamFont,
				getBackgroundSprite: eng.cache.peekMosSprite,
				getAnimationFactory: eng.cache.peekBamFactory,
			},
		);
	openVideoOptions({
		loadWindow,
		gs: eng.guiScript,
		GetView: (name, id = 0) => eng.guiScriptSvc().getView(name, id),
		isEE: true,
		getString: eng.getString,
		getOption: (name) => eng.dictionary.get(name) ?? 0,
		setOption: (name, value) => eng.setGameplayOption(name, value),
	});
	const video = manager.modalWindow();
	assert.equal(video.windowId, 6);
	assert.equal(
		eng.guiScriptSvc().getView("SUB_WIN", 0),
		video,
		"GUIOPT.py:135 aliases the page SUB_WIN/0",
	);
	assert.ok(video.flags & WindowFlags.Borderless, "GUIOPT.py:136 sets WF_BORDERLESS with OP_OR");
});

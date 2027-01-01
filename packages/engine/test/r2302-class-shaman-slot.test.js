// SPDX-License-Identifier: GPL-2.0-or-later
// r2302 (IWE-9): the EE class step creates the missing Shaman button (control 18,
// GUICG2.py:45–49) one pixel below the shifted control 17. On BG2:EE that is upstream's
// literal (22, 416, 340, 32); on IWD:EE, whose GUICG window 2 is laid out differently,
// the literal put Shaman under Barbarian.

import assert from "node:assert/strict";
import test from "node:test";
import {
	bootEngine,
	charGenOnLoad,
	createPlayer,
	createWindowFromChu,
	extToType,
	parseChu,
	WindowManager,
} from "@gemrb-js/engine";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { nodeCompression } from "@gemrb-js/platform-node/compression";
import { NodeFilesystem } from "@gemrb-js/platform-node/filesystem";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import { getGuiDictionary, setGuiDictionary } from "../src/core/GUI/GUIScriptInterface.js";
import { resetCharGenCommon } from "../src/GUIScripts/CharGenCommon.js";
import { loadCommonTables, resetCommonTables } from "../src/GUIScripts/CommonTables.js";
import { onLoad as openClass } from "../src/GUIScripts/GUICG2.js";

const quiet = () => {};
const classControlIds = [2, 3, 4, 5, 6, 7, 8, 9, 15, 16, 17, 18];
const overlaps = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

for (const [game, install, literal] of [
	["BG2:EE", "Baldur's Gate II Enhanced Edition", true],
	["IWD:EE", "Icewind Dale Enhanced Edition", false],
]) {
	test(`${game}: the created Shaman class button has its own slot`, {
		skip: process.env.GRB_TEST_EE !== "1" && "set GRB_TEST_EE=1 to use local game data",
	}, async (t) => {
		const { existsSync } = await import("node:fs");
		const path = gameFolder(`${install}/`);
		if (!existsSync(`${path}chitin.key`)) return t.skip(`no local ${game} install`);
		const prior = getGuiDictionary();
		const eng = await bootEngine({
			filesystem: new NodeFilesystem(path),
			compression: nodeCompression,
			config: { gamePath: path },
			logger: {
				warning: quiet,
				debug: quiet,
				message: quiet,
				error: quiet,
				once: quiet,
				getLevel: () => 0,
			},
		});
		const vars = getGuiDictionary();
		vars.set("Slot", 1);
		loadCommonTables(eng.gameData);
		const chu = parseChu(eng.scheduler.getBytesSync("GUICG", extToType("chu")), "GUICG");
		const manager = new WindowManager();
		const tokens = new Map();
		const svc = {
			gameType: eng.gameType,
			gameData: eng.gameData,
			getString: eng.getString,
			getVar: (name) => vars.get(name),
			setVar: (name, value) => vars.set(name, value),
			GetToken: (name) => tokens.get(name) ?? null,
			SetToken: (name, value) => tokens.set(name, value),
			setNextScript: () => {},
			getPlayer: (slot) => eng.game.findPC(slot),
			createPlayer: (ref, slot, imp, version) =>
				createPlayer(eng.game, eng.gameData, ref, slot, imp, version),
			loadWindow: (id, pack) =>
				createWindowFromChu(
					chu,
					chu.windows.findIndex((entry) => entry.windowId === id && pack === "GUICG"),
					{
						windowManager: manager,
						getString: eng.getString,
						getFont: eng.cache.peekBamFont,
						getBackgroundSprite: eng.cache.peekMosSprite,
						getAnimationFactory: eng.cache.peekBamFactory,
					},
				),
		};
		const overview = charGenOnLoad(svc);
		t.after(() => {
			overview.close();
			setGuiDictionary(prior);
			resetCharGenCommon();
			resetCommonTables();
		});
		eng.game.findPC(1).setBase(IE.IE_RACE, 1); // human: Shaman allowed in both games
		const cls = openClass(svc);
		assert.ok(cls);
		const frames = classControlIds.map((id) => [id, cls.getControl(id)?.frame]);
		for (const [id, f] of frames) assert.ok(f, `class button ${id} exists`);
		const shaman = cls.getControl(18);
		const plate = (button) => button.buttonImages.slice(0, 4);
		assert.ok(plate(shaman)[0]);
		assert.deepEqual(
			plate(shaman),
			plate(cls.getControl(17)),
			"the plate of the page (SHAMANPLATE-1)",
		);
		if (literal) {
			const f = shaman.frame;
			assert.deepEqual([f.x, f.y, f.w, f.h], [22, 416, 340, 32], "upstream's literal slot");
		}
		for (const [a, fa] of frames)
			for (const [b, fb] of frames)
				if (a < b) assert.equal(overlaps(fa, fb), false, `buttons ${a} and ${b} overlap`);
	});
}

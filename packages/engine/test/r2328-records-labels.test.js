// SPDX-License-Identifier: GPL-2.0-or-later
// GUIREC.py:316–390 and GUIRECCommon.py:308–400.

import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import test from "node:test";
import {
	bootEngine,
	createWindowFromChu,
	extToType,
	parseChu,
	WindowManager,
} from "@gemrb-js/engine";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import { ButtonState } from "../src/core/GUI/Button.js";
import { ControlAction } from "../src/core/GUI/Control.js";
import { Verbal } from "../src/core/Scriptable/Actor.js";
import { customizeChar } from "../src/GUIScripts/CharGenEnd.js";
import { loadCommonTables, resetCommonTables } from "../src/GUIScripts/CommonTables.js";
import { getStatOverview } from "../src/GUIScripts/GUIREC.js";
import { openCustomizeWindow } from "../src/GUIScripts/GUIRECCommon.js";
import { quiet } from "./helpers/boot-item-arena.js";

for (const install of [
	"bg2-demo/game",
	"Baldur's Gate II Enhanced Edition",
	"Baldur's Gate Enhanced Edition",
	"Icewind Dale Enhanced Edition",
]) {
	const path = gameFolder(`${install}/`);
	const classic = install === "bg2-demo/game";
	test(`Level drain and biography controls in ${install}`, {
		skip:
			process.env[classic ? "GRB_TEST_DATA" : "GRB_TEST_EE"] !== "1" ||
			!existsSync(path + "chitin.key"),
	}, async (t) => {
		const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
		const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
		resetCommonTables();
		t.after(resetCommonTables);
		const eng = await bootEngine({
			filesystem: new NodeFilesystem(path),
			compression: nodeCompression,
			config: { gamePath: path },
			logger: quiet,
		});
		const chu = parseChu(eng.scheduler.getBytesSync("GUIREC", extToType("chu")), "GUIREC");
		const manager = new WindowManager();
		const loadWindow = (id) =>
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
		const svc = { ...eng.guiScriptSvc(), loadWindow };
		loadCommonTables(svc);
		const make = () => {
			const pc = eng.createPartyMember({
				classId: 2,
				level: 3,
				race: 1,
				alignment: 0x22,
				name: "TEST",
				abilities: { str: 18, int: 18 },
			});
			eng.game.joinParty(pc);
			return pc;
		};
		await t.test("a drained level replaces the next threshold with a warning", async () => {
			const pc = make();
			const header = (actor = pc) => getStatOverview(actor, undefined, svc).split("[/p]")[0];
			assert.doesNotMatch(header(), /LEVEL DRAINED/);
			pc.setBase(IE.IE_LEVELDRAIN, 1);
			assert.match(header(), /Level 2[\s\S]*LEVEL DRAINED/);
			pc.setBase(IE.IE_LEVELDRAIN, 0);
			assert.equal((await eng.dualClass(pc, "MAGE")).ok, true);
			pc.setBase(IE.IE_LEVEL2, 2);
			pc.setBase(IE.IE_LEVELDRAIN, 1);
			assert.match(header(), /Level 1[\s\S]*LEVEL DRAINED[\s\S]*Inactive/);
			const multi = make();
			multi.setBase(IE.IE_CLASS, 7);
			multi.setBase(IE.IE_LEVEL2, 3);
			multi.setBase(IE.IE_LEVELDRAIN, 2);
			assert.equal(header(multi).match(/LEVEL DRAINED/g)?.length, 2);
		});
		// The BG2 character creation flow is shared with BG:EE.
		if (install === "Icewind Dale Enhanced Edition") return;
		await t.test("Clear and Revert restore the stock biography without a custom override", () => {
			const pc = make();
			const ref = install === "Baldur's Gate Enhanced Edition" ? 24415 : 33347;
			assert.equal(pc.getVerbalConstant(Verbal.Bio), ref);
			customizeChar(pc, { gameType: svc.gameType, fillPlayerInfo: () => {} });
			assert.equal(pc.getVerbalConstant(Verbal.Bio), ref);
			const custom = openCustomizeWindow(pc, {
				...svc,
				createString: () => assert.fail("stock text must not be overwritten"),
			});
			custom.getControl(9).performAction(ControlAction.Click);
			const editor = manager.modalWindow();
			const revert = editor.getControl(3),
				clear = editor.getControl(5),
				area = editor.getControl(4);
			assert.equal(revert.text, "revert");
			assert.equal(clear.text, "clear");
			assert.equal(revert.state, ButtonState.DISABLED);
			const original = area.queryText();
			assert.match(original, /Your history is nearly/);
			clear.performAction(ControlAction.Click);
			assert.equal(area.queryText(), "");
			assert.equal(revert.state, ButtonState.UNPRESSED);
			revert.performAction(ControlAction.Click);
			assert.equal(area.queryText(), original);
			editor.getControl(1).performAction(ControlAction.Click);
			assert.equal(pc.getVerbalConstant(Verbal.Bio), ref);
			custom.close();
		});
	});
}

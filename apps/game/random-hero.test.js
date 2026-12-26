// SPDX-License-Identifier: GPL-2.0-or-later
// Dev tool: a random hero built through the ported chargen laws enters the game.

import assert from "node:assert/strict";
import test from "node:test";
import {
	bootEngine,
	getScriptingView,
	IE,
	loadCommonTables,
	resetCommonTables,
} from "@gemrb-js/engine";
import { nodeCompression } from "@gemrb-js/platform-node/compression";
import { NodeFilesystem } from "@gemrb-js/platform-node/filesystem";
import { loadHudWindows, prepareHudWindowManager } from "./gui-window.js";
import { createRandomHero } from "./random-hero.js";

const quiet = { warning() {}, debug() {}, message() {}, error() {}, once() {}, getLevel: () => 0 };

/** mulberry32 — a small seeded [0,1) source so failures reproduce. */
function seeded(seed) {
	let a = seed >>> 0;
	return () => {
		a = (a + 0x6d2b79f5) >>> 0;
		let t = a;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

for (const [edition, install, env] of [
	["classic", "bg2-demo/game", "GRB_TEST_DATA"],
	["EE", "Baldur's Gate II Enhanced Edition", "GRB_TEST_EE"],
]) {
	test(`BG2 ${edition} random heroes are legal and enter the game`, {
		skip: process.env[env] !== "1" && `set ${env}=1 to use local game data`,
	}, async (t) => {
		t.after(() => resetCommonTables());
		const path = decodeURIComponent(new URL(`../../_blobs_/${install}/`, import.meta.url).pathname);
		for (let seed = 1; seed <= 6; seed++) {
			resetCommonTables();
			const eng = await bootEngine({
				filesystem: new NodeFilesystem(path),
				compression: nodeCompression,
				config: { gamePath: path },
				logger: quiet,
			});
			const result = await createRandomHero(eng, { rand: seeded(seed) });
			assert.ok(result, `seed ${seed}: a hero was created`);
			const { pc, choices } = result;
			const tables = loadCommonTables(eng.gameData);
			assert.equal(pc, eng.game.findPC(1), `seed ${seed}`);
			assert.ok(pc.AreaName, `seed ${seed}: InitActorPos placed the hero`);
			assert.ok([1, 2].includes(pc.getBase(IE.IE_SEX)));
			const clsrcreq = eng.gameData.loadTable("clsrcreq");
			assert.notEqual(
				clsrcreq.queryFieldSigned(choices.class, choices.race),
				0,
				`seed ${seed}: class allowed`,
			);
			assert.equal(pc.getBase(IE.IE_EA), 2, "CharGenEnd made it a PC");
			assert.ok(pc.getBase(IE.IE_MAXHITPOINTS) > 0, `seed ${seed}: CharGenEnd rolled HP`);
			assert.ok(pc.getBase(IE.IE_LEVEL) >= 1);
			for (let i = 0; i < 6; i++) {
				const stat = pc.getBase(tables.Ability.queryFieldSigned(i, 3));
				assert.ok(stat >= 1 && stat <= 25, `seed ${seed}: ability ${i} = ${stat}`);
			}
			assert.equal(eng.getTokenDictionary().get("CHARNAME"), choices.name);
		}
	});
}

test("BG2:EE campaign entry keeps the Console, GameControl and one set of HUD panes", {
	skip: process.env.GRB_TEST_EE !== "1" && "set GRB_TEST_EE=1 to use local game data",
}, async (t) => {
	const root = decodeURIComponent(
		new URL("../../_blobs_/Baldur's Gate II Enhanced Edition/", import.meta.url).pathname,
	);
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(root),
		compression: nodeCompression,
		config: { gamePath: root, Width: 1024, Height: 768 },
		logger: quiet,
	});
	const prepared = prepareHudWindowManager(eng, {
		gameControl: eng.control,
		deferGameWindow: true,
		getScreenSize: () => ({ w: 1024, h: 768 }),
	});
	t.after(() => prepared.manager.dispose());
	eng.guiHooks.windowPack = () => "GUIW10";
	const campaignMenu = prepared.manager.loadWindow(0, "START");
	assert.ok(campaignMenu);
	const entry = await createRandomHero(eng, { rand: seeded(1) });
	assert.ok(entry?.pc);
	assert.ok(!prepared.manager.isOpenWindow(campaignMenu), "EnterGame closes the pregame window");
	const consoleWindow = getScriptingView("WIN_CON", 0);
	assert.ok(consoleWindow && !consoleWindow.isVisible(), "the authored console starts hidden");
	assert.ok(eng.control.getWindow() === prepared.manager.gameWin, "GameControl is attached");
	assert.ok(getScriptingView("GC", 0) === eng.control, "the GameControl scripting alias survives");
	const message = getScriptingView("MSGWIN", 0);
	assert.ok(message, "the entry script loads the campaign message pane");
	const hud = await loadHudWindows(eng, "GUIW10", prepared);
	assert.ok(hud.msgWin === message, "the HUD reuses the script-opened message pane");
	assert.ok(getScriptingView("WIN_CON", 0) === consoleWindow, "mounting the HUD preserves Console");
	// MWIN-ART-1: the frame art belongs to the pack and ends inside the window. The host used to
	// bind the log without its pack, which drew the wide packs' 1170 px art, cut at the right edge.
	const art = hud.msgWin.background?.Frame;
	assert.ok(art && art.w <= hud.msgWin.frame.w, `frame art ${art?.w} px in ${hud.msgWin.frame.w}`);
	const windows = prepared.manager.windows;
	assert.equal(windows.length, 5, "four gameplay panes and the hidden console");
	for (const window of [hud.menuWin, hud.partyWin, hud.actWin, hud.msgWin, consoleWindow]) {
		assert.ok(windows.includes(window), "each authored window lives on the same manager");
	}
});

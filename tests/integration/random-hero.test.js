// SPDX-License-Identifier: GPL-2.0-or-later
// Dev tool: a random hero built through the ported chargen laws enters the game.

import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import test from "node:test";
import {
	ButtonState,
	bootEngine,
	charGenSetClass,
	getScriptingView,
	IE,
	loadCommonTables,
	resetCommonTables,
} from "@gemrb-js/engine";
import { getAbilityLimits } from "@gemrb-js/engine/core/CharGen.js";
import { onLoad as openClasses } from "@gemrb-js/engine/GUIScripts/GUICG2.js";
import { calcLimits, onLoad as openAbilities } from "@gemrb-js/engine/GUIScripts/GUICG4.js";
import { onLoad as openMulti } from "@gemrb-js/engine/GUIScripts/GUICG10.js";
import { onLoad as openKits } from "@gemrb-js/engine/GUIScripts/GUICG22.js";
import { loadHudWindows, prepareHudWindowManager } from "@gemrb-js/host";
import { nodeCompression } from "@gemrb-js/platform-node/compression";
import { NodeFilesystem } from "@gemrb-js/platform-node/filesystem";
import { createRandomHero } from "@gemrb-js/scenarios";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";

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
	["BG2 classic", "bg2-demo/game", "GRB_TEST_DATA"],
	["BG2:EE", "Baldur's Gate II Enhanced Edition", "GRB_TEST_EE"],
	["IWD:EE", "Icewind Dale Enhanced Edition", "GRB_TEST_IWDEE"],
]) {
	test(`${edition} random heroes are legal and enter the game`, {
		skip: process.env[env] !== "1" && `set ${env}=1 to use local game data`,
	}, async (t) => {
		t.after(() => resetCommonTables());
		const path = gameFolder(`${install}/`);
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
	const root = gameFolder("Baldur's Gate II Enhanced Edition/");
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

// ORCRACE-1: open the shipped CHU pages. The game's own race text must stay
// available even though character rules use the RACE.IDS spelling instead.
for (const [type, install] of [
	["bgee", "Baldur's Gate Enhanced Edition"],
	["bg2ee", "Baldur's Gate II Enhanced Edition"],
	["iwdee", "Icewind Dale Enhanced Edition"],
]) {
	test(`${type} half-orcs can select their classes, kits and racial ability limits`, {
		skip: process.env.GRB_TEST_EE !== "1" || !existsSync(gameFolder(install + "/chitin.key")),
	}, async (t) => {
		resetCommonTables();
		const eng = await bootEngine({
			filesystem: new NodeFilesystem(gameFolder(install)),
			compression: nodeCompression,
			logger: quiet,
			config: { Width: 1366, Height: 768 },
		});
		t.after(() => {
			eng.close?.();
			resetCommonTables();
		});
		assert.equal(eng.gameType, type);
		const { manager } = prepareHudWindowManager(eng, {
			getScreenSize: () => ({ w: 1366, h: 768 }),
		});
		t.after(() => manager.dispose());
		const svc = eng.guiScriptSvc();
		await svc.prepareCampaign();
		svc.setVar("Slot", 1);
		svc.setVar("oldgame", 1);
		svc.setVar("PlayMode", 0);
		assert.ok(svc.createPlayer("charbase", 1 | 0x8000, 0, 11) >= 0);
		const pc = eng.game.findPC(1);
		pc.setBase(IE.IE_RACE, 7);
		const tables = loadCommonTables(eng.gameData);
		assert.equal(tables.Races.getRowName(tables.Races.findTableValue("ID", 7)), "HALF_ORC");
		const classes = openClasses(svc);
		assert.ok(classes);
		assert.notEqual(classes.getControl(2).state, ButtonState.DISABLED, "fighter");
		assert.equal(classes.getControl(3).state, ButtonState.DISABLED, "ranger");
		assert.notEqual(classes.getControl(10).state, ButtonState.DISABLED, "multiclass");
		classes.close();
		const multi = openMulti(svc);
		assert.ok(multi);
		assert.notEqual(multi.getControl(2).state, ButtonState.DISABLED, "fighter/thief");
		assert.equal(multi.getControl(4).state, ButtonState.DISABLED, "fighter/mage");
		multi.close();
		svc.setVar("Class", tables.Classes.getRowIndex("FIGHTER") + 1);
		charGenSetClass(pc, svc);
		const kits = openKits(svc);
		assert.ok(kits);
		assert.notEqual(kits.getControl(2).state, ButtonState.DISABLED, "berserker");
		assert.equal(kits.getControl(9).state, ButtonState.DISABLED, "dwarven defender");
		kits.close();
		const abilities = openAbilities(svc);
		assert.ok(abilities);
		for (const [index, add] of [
			[0, 1],
			[2, 1],
			[3, -2],
		]) {
			const bounds = calcLimits(index);
			assert.equal(bounds.add, add);
			assert.equal(bounds.maximum, 18 + add);
			assert.deepEqual(
				getAbilityLimits(eng.gameData, index, { raceName: "HALF_ORC", className: "FIGHTER" }),
				bounds,
			);
		}
		abilities.close();
	});
}

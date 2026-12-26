// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { bootEngine } from "@gemrb-js/engine";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { nodeCompression } from "@gemrb-js/platform-node/compression";
import { NodeFilesystem } from "@gemrb-js/platform-node/filesystem";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import { ProtagonistMode } from "../src/core/Game.js";
import {
	EventFlags,
	getWorldMap,
	getWorldMapNames,
	setEventFlagValue,
} from "../src/core/Interface.js";
import { IE_INV_ITEM } from "../src/core/Inventory.js";
import { SCR } from "../src/core/Scriptable/Scriptable.js";
import { CREVersion } from "../src/core/versions.js";
import { resetCommonTables } from "../src/GUIScripts/CommonTables.js";

async function loadGame(t) {
	t.after(resetCommonTables);
	const path = gameFolder("Baldur's Gate II Enhanced Edition/");
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(path),
		compression: nodeCompression,
		config: { gamePath: path },
		logger: {
			warning() {},
			debug() {},
			message() {},
			error() {},
			once() {},
			getLevel: () => 0,
		},
	});
	// This harness drives a game directly instead of running the start flow, so it drops the
	// script Interface::Init armed (Interface.cpp:408) the way the host's dev entries do:
	// HandleFlags would otherwise run Start.OnLoad on the first frame and clear EventFlag.
	eng.clearNextScript();
	await eng.loadCampaignTemplate();
	return eng;
}

const requireEE = {
	skip: process.env.GRB_TEST_EE !== "1" && "set GRB_TEST_EE=1 to use BG2:EE",
};

test(
	"BG2:EE expansion dispatch grants one authored ToB kit to the protagonist",
	requireEE,
	async (t) => {
		const eng = await loadGame(t);
		const svc = eng.guiScriptSvc();
		svc.setVar("oldgame", 0);
		svc.setVar("PlayMode", 2);
		svc.setVar("MaxPartySize", 4);
		eng.guiScriptEngine.runFunction("Game", "EnterGame");
		assert.equal(eng.game.protagonistMode, ProtagonistMode.Yes);
		assert.equal(eng.game.partySizeLimit, 4);
		assert.ok(svc.createPlayer("charbase", 1, 0, CREVersion.V1_1) >= 0);
		const pc = eng.game.findPC(1);
		assert.equal(pc.getScriptName().toUpperCase(), "NONE");
		svc.setPlayerStat(pc, IE.IE_CLASS, 2);
		svc.setPlayerStat(pc, IE.IE_LEVEL, 18);
		svc.setPlayerStat(pc, IE.IE_ALIGNMENT, 0x11);
		svc.setPlayerStat(pc, IE.IE_STR, 17);
		svc.gameSetExpansion(4);
		setEventFlagValue(EventFlags.EXPANSION);
		eng.updateGameLoop();
		assert.equal(eng.game.expansion, 5);
		assert.equal(eng.game.getGlobal("INTOB"), 1);
		assert.equal(eng.game.Scripts[SCR.OVERRIDE]?.getName().toUpperCase(), "BALDUR25");
		assert.equal(getWorldMapNames()[0], "WORLDM25");
		assert.ok(getWorldMap()?.getWorldMap(0)?.getEntryCount() > 0);
		for (const ref of ["CHAN09", "HELM07", "BAG20", "RING06", "RING31", "STAF08"]) {
			const slot = pc.inventory.findItem(ref, IE_INV_ITEM.UNDROPPABLE);
			assert.ok(slot >= 0, ref);
			assert.ok(pc.inventory.getItemFlag(slot) & IE_INV_ITEM.IDENTIFIED, ref);
		}
		const arrows = pc.inventory.findItem("AROW11", IE_INV_ITEM.UNDROPPABLE);
		assert.equal(pc.inventory.getSlotItem(arrows).Usages[0], 40);
		assert.equal(pc.spellbook.knowSpell("SPIN822"), true);
		const items = pc.inventory.Slots.filter(Boolean).length;
		eng.guiScriptEngine.runFunction("Game", "GameExpansion");
		assert.equal(pc.inventory.Slots.filter(Boolean).length, items);
	},
);

test(
	"BG2:EE SoA expansion links the authored new area without switching to ToB",
	requireEE,
	async (t) => {
		const eng = await loadGame(t);
		const svc = eng.guiScriptSvc();
		svc.setVar("oldgame", 1);
		svc.setVar("PlayMode", 0);
		const map = getWorldMap().getWorldMap(0);
		const entries = map.getEntryCount();
		const links = map.getLinkCount();
		eng.guiScriptEngine.runFunction("Game", "GameExpansion");
		assert.equal(eng.game.expansion, 4);
		assert.equal(map.getEntryCount(), entries + 1);
		assert.equal(map.getEntry(entries).AreaResRef.toUpperCase(), "AR3000");
		assert.equal(map.getLinkCount() - links, 22);
		assert.equal(getWorldMapNames()[0].toUpperCase(), "WORLDMAP");
		assert.equal(eng.game.getGlobal("INTOB", 0), 0);
		eng.guiScriptEngine.runFunction("Game", "GameExpansion");
		assert.equal(map.getEntryCount(), entries + 1);
	},
);

test(
	"BG2:EE ToB tops up an imported character without giving the full fresh kit",
	requireEE,
	async (t) => {
		const eng = await loadGame(t);
		const svc = eng.guiScriptSvc();
		svc.setVar("oldgame", 0);
		svc.setVar("ImportedChar", 1);
		assert.ok(svc.createPlayer("charbase", 1, 0, CREVersion.V1_1) >= 0);
		const pc = eng.game.findPC(1);
		svc.setPlayerStat(pc, IE.IE_CLASS, 2);
		svc.setPlayerStat(pc, IE.IE_ALIGNMENT, 0x11);
		svc.setPlayerStat(pc, IE.IE_XP, 90000);
		const minimum = eng.gameData.loadTable("clskills").queryFieldSigned("FIGHTER", "STARTXP2");
		assert.ok(minimum > pc.getStat(IE.IE_XP));
		eng.guiScriptEngine.runFunction("Game", "GameExpansion");
		assert.equal(pc.getStat(IE.IE_XP), minimum);
		assert.equal(eng.game.getGlobal("XPGIVEN"), minimum - 90000);
		for (const ref of ["AMUL27", "BAG19A"]) {
			const slot = pc.inventory.findItem(ref, IE_INV_ITEM.UNDROPPABLE);
			assert.ok(slot >= 0, ref);
			assert.ok(pc.inventory.getItemFlag(slot) & IE_INV_ITEM.IDENTIFIED, ref);
		}
		assert.equal(pc.inventory.findItem("CHAN09", IE_INV_ITEM.UNDROPPABLE), -1);
	},
);

// SPDX-License-Identifier: GPL-2.0-or-later
// r2168 — INV-36 part 2: the GUIScripts read GemRB.GetItem's dict, and every binding that
// takes an item resref frees what it loads. Upstream GemRB_GetItem builds its dict and calls
// `gamedata->FreeItem(item, resref, false)` (GUIScript.cpp:9200); GemRB_CanUseItemType does
// the same after the check (:8967). The port's CanUseItemType kept the reference, and the
// slot redraw read the live cached Item, so on real BG2:EE data every repaint raised the
// RCCache count of each item it showed. That count is what `FreeItem(…, true)` waits on.

import assert from "node:assert/strict";
import test from "node:test";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import { Button } from "../src/core/GUI/Button.js";
import { SLOT } from "../src/core/Inventory.js";
import { updateInventorySlot } from "../src/GUIScripts/InventoryCommon.js";
import { bootEngine } from "../src/index.js";
import { getItemDict, PY_BINDINGS } from "../src/plugins/GUIScript/GUIScript.js";

const quiet = { warning() {}, debug() {}, message() {}, error() {}, once() {}, getLevel: () => 0 };
const ee = {
	skip: process.env.GRB_TEST_EE !== "1" && "set GRB_TEST_EE=1 to use local BG2:EE data",
};

async function boot() {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const path = gameFolder("Baldur's Gate II Enhanced Edition/");
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(path),
		compression: nodeCompression,
		config: { gamePath: path },
		logger: quiet,
	});
	await eng.loadCampaignTemplate();
	const pc = eng.createPartyMember({ classId: 2, level: 1, name: "FIGHTER" });
	eng.game.joinParty(pc);
	return { eng, pc };
}

test("INV-36: CanUseItemType frees the item it loads (GUIScript.cpp:8967)", ee, async () => {
	const { eng, pc } = await boot();
	const gs = eng.guiScript;
	// one resident reference to measure against, as an open inventory would hold none
	assert.ok(eng.gameData.getItem("SW1H01", true), "BG2:EE ships the long sword");
	const before = eng.gameData.ItemCache.refCount("SW1H01");
	for (let i = 0; i < 5; i++) {
		assert.ok(PY_BINDINGS.CanUseItemType(gs, SLOT.WEAPON, "SW1H01", pc), "a fighter can wield it");
	}
	assert.equal(eng.gameData.ItemCache.refCount("SW1H01"), before, "five checks, no reference kept");
});

test(
	"INV-36: the inventory slot redraw keeps no cache reference (InventoryCommon.py:1099, :1126)",
	ee,
	async () => {
		const { eng, pc } = await boot();
		const gs = eng.guiScript;
		assert.ok(eng.gameData.getItem("SW1H01", true));
		const before = eng.gameData.ItemCache.refCount("SW1H01");
		const svc = { gs, getString: eng.getString, gameType: "bg2ee", isPST: false, isAnyEE: true };
		const button = new Button(new Region(0, 0, 32, 32));
		const slot = { ItemResRef: "SW1H01", Flags: 0, Usages0: 1 };
		for (let i = 0; i < 5; i++) updateInventorySlot(svc, button, slot, "inventory", pc, false);
		assert.equal(
			eng.gameData.ItemCache.refCount("SW1H01"),
			before,
			"five repaints, no reference kept",
		);
		// and the redraw shows what the dict publishes: the unidentified name is ItemName
		const dict = getItemDict(gs, "SW1H01");
		assert.equal(button.tooltip, eng.getString(dict.ItemName));
	},
);

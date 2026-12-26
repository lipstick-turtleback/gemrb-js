// SPDX-License-Identifier: GPL-2.0-or-later
// Item resource diagnostics and store updates on the classic BG2 demo.
import assert from "node:assert/strict";
import test from "node:test";
import { bootEngine } from "../src/boot.js";
import { bootItemArena, ENABLED, GAME, quiet } from "./helpers/boot-item-arena.js";

test("a silent GetItem probe logs nothing; a bad random item logs upstream's error (Interface.cpp:3427)", {
	skip: !ENABLED && "set GRB_TEST_DATA=1 to check against BG2 demo data",
}, async () => {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const lines = [];
	const capture = {
		...quiet,
		warning: (owner, ...a) => lines.push(["warning", owner, a.join(" ")]),
		error: (owner, ...a) => lines.push(["error", owner, a.join(" ")]),
		message: (owner, ...a) => lines.push(["message", owner, a.join(" ")]),
	};
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(GAME),
		compression: nodeCompression,
		config: { gamePath: GAME },
		logger: capture,
	});
	lines.length = 0;
	assert.equal(eng.gameData.getItem("NOSUCH01", true), null);
	assert.equal(lines.filter((l) => /NOSUCH01/.test(l[2])).length, 0, "silent probe was reported");
	eng.gameData.getItem("NOSUCH02", false);
	assert.ok(
		lines.some((l) => /NOSUCH02/.test(l[2])),
		"a normal miss still reports",
	);
	lines.length = 0;
	const map = eng.game.getMap("AR0602");
	const skeleton = map.actors.find((actor) => actor.creResRef === "SKELDED");
	assert.ok(skeleton);
	const cre = eng.cache.peekCreature(skeleton.creResRef);
	const itemIndex = cre.items.findIndex((item) => item.resRef === "RNDMAG03");
	assert.ok(itemIndex >= 0);
	const fileSlot = cre.itemSlots.indexOf(itemIndex);
	assert.ok(fileSlot >= 0 && fileSlot < 38);
	assert.equal(skeleton.inventory.getSlotItem(eng.game.slotTable.querySlot(fileSlot + 1)), null);
	assert.equal(
		lines.filter(([level, , text]) => level === "error" && /RNDMAG03/.test(text)).length,
		1,
	);
	assert.equal(
		lines.some(([, , text]) => /Invalid item index \(0\)/.test(text)),
		false,
	);
});

test("ChangeStoreMarkup changes the real cached Store (Interface.cpp:3517–3546, Actions.cpp:6408)", {
	skip: !ENABLED && "set GRB_TEST_DATA=1 to check against BG2 demo data",
}, async () => {
	const { eng } = await bootItemArena();
	const rt = eng.game.services.scriptRuntime;
	const store = rt.setCurrentStore("TEMPLE", 7);
	assert.equal(store, eng.gameData.getStore("TEMPLE"), "was a {Name, owner} stand-in");
	assert.equal(store.getOwnerID(), 7);
	// Interface.cpp:3534 — opening the store sets BARTER_PC (set once, not updated
	// when changing PC); PortraitWindow.SetIcons (:335) keys the shopping icon on it.
	// Interface.cpp:3534 — `vars.Set("BARTER_PC", game->GetSelectedPCSingle())` is the int
	// overload (`Game::SelectedSingle`, a party slot), which is the same number the selected
	// actor's `InParty` holds (party20-F1, r2110).
	assert.equal(
		eng.guiScript.getVar("BARTER_PC"),
		eng.game.selectedSingle,
		"SetCurrentStore sets BARTER_PC to the party slot (:3534)",
	);
	assert.equal(eng.game.getSelectedPCSingle()?.InParty, eng.game.selectedSingle);
	rt.closeCurrentStore();
	assert.equal(eng.guiScript.getVar("BARTER_PC"), 0, "CloseCurrentStore clears it (:3514)");
	const { defineStringUnion } = await import("../src/core/GameScript/ActionParams.js");
	const act = defineStringUnion({
		string0Parameter: "TEMPLE",
		int0Parameter: 150,
		int1Parameter: 40,
		int2Parameter: 5,
	});
	const { actionLinksBatch } = await import("../src/core/GameScript/ActionLinks.js");
	actionLinksBatch.find(([n]) => n === "changestoremarkup")[1]({}, act, rt);
	const s = eng.gameData.getStore("TEMPLE");
	assert.deepEqual([s.SellMarkup, s.BuyMarkup, s.DepreciationRate], [150, 40, 5]);
	assert.equal(rt.getCurrentStore(), null, "closed again");
	assert.equal(eng.guiScript.getVar("BARTER_PC"), 0, "the batch's close clears it (:3514)");
	assert.equal(rt.setCurrentStore("NOPESTORE", 7), null, "a missing store opens nothing");
	assert.equal(eng.guiScript.getVar("BARTER_PC"), 0, "a failed open clears it (:3530)");
});

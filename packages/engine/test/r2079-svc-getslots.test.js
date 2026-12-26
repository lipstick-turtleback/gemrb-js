// r2079 pins: FA-23 slice 13 — `getBackpack` was an invented name with a real TypeError behind it.
//
// Upstream's store windows ask `GemRB.GetSlots(pc, SLOT_INVENTORY[, flag])` (GUISTORE.py:451,524,616
// and `:1239` with flag -1 for the empty slots). `GetSlots` (GUIScript.cpp:8993–9050) returns the
// slot-TABLE rows whose type matches the mask, ordered by table row, with `flag > 0` filled (default),
// `0` all and `< 0` empty. The port read `svc.getBackpack()` at all four sites — a name no facade
// defines, so every store/shopping/identify refresh threw on a real boot. Its callers also disagreed
// about the flag semantics (two wanted the filled list, one the empty list, one needed both).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const ENABLED = process.env.GRB_TEST_EE === "1";
const skip = ENABLED ? false : "set GRB_TEST_EE=1 to check against BG2:EE data";
const GAME = decodeURIComponent(
	new URL("../../../_blobs_/Baldur's Gate II Enhanced Edition/", import.meta.url).pathname,
);
const SLOT_INVENTORY = 32768; // Inventory.h:37–55, GUISTORE.py's SLOT_INVENTORY

async function boot() {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const { bootEngine } = await import("../src/boot.js");
	const quiet = () => {};
	return bootEngine({
		filesystem: new NodeFilesystem(GAME),
		compression: nodeCompression,
		config: { gamePath: GAME, gameType: "bg2ee" },
		logger: {
			warning: quiet,
			error: quiet,
			message: quiet,
			debug: quiet,
			once: quiet,
			getLevel: () => 0,
		},
		getMilliseconds: () => 0,
	});
}

test("GETSLOTS-1: the three flag arms partition the backpack", { skip }, async () => {
	const eng = await boot();
	const svc = eng.guiScriptSvc();
	const pc = eng.createPartyMember({ classId: 2, level: 7, name: "SLOTS" });
	assert.equal(typeof svc.GetSlots, "function", "GemRBMethods[] carries GetSlots");
	const all = svc.GetSlots(pc, SLOT_INVENTORY, 0);
	const filled = svc.GetSlots(pc, SLOT_INVENTORY);
	const empty = svc.GetSlots(pc, SLOT_INVENTORY, -1);
	assert.ok(Array.isArray(all) && all.length > 0, "the backpack rows exist");
	assert.deepEqual(
		[...filled, ...empty].sort((a, b) => a - b),
		[...all].sort((a, b) => a - b),
		"flag 1 + flag -1 partition flag 0 (GUIScript.cpp:9010–9013)",
	);
	// rows are slot-TABLE rows; Inventory.getSlotItem takes the id, which is the translation
	// GemRB.GetSlotItem itself performs (GUIScript.cpp:8851 — `core->QuerySlot(idx)`)
	const idOf = (row) => eng.game.slotTable.querySlot(row);
	for (const row of filled) assert.ok(pc.inventory.getSlotItem(idOf(row)), `row ${row} is filled`);
	for (const row of empty)
		assert.equal(pc.inventory.getSlotItem(idOf(row)), null, `row ${row} is empty`);
});

test("GETSLOTS-2: a party slot and a live actor answer the same rows", { skip }, async () => {
	const eng = await boot();
	const svc = eng.guiScriptSvc();
	const pc = eng.createPartyMember({ classId: 2, level: 7, name: "SLOTS2" });
	pc.globalID = 4002;
	eng.game.pcs.push(pc);
	pc.InParty = 1;
	assert.deepEqual(
		svc.GetSlots(pc, SLOT_INVENTORY, 0),
		svc.GetSlots(pc.getGlobalID(), SLOT_INVENTORY, 0),
		"GET_ACTOR_GLOBAL's id law (GUIScript.cpp:123–130) reaches the same actor",
	);
});

test("GETSLOTS-3: the four store sites use the binding and its own flags", async () => {
	const source = readFileSync(new URL("../src/GUIScripts/GUISTORE.js", import.meta.url), "utf8");
	assert.equal(source.includes("getBackpack"), false, "the invented name is gone");
	const calls = [...source.matchAll(/svc\.GetSlots\(/g)].length;
	// four upstream sites: :451 refresh (filled list + the :1239 empty count), :524 identify,
	// :616 steal, :1239 free-slot count
	assert.equal(calls, 5, `GUISTORE.py:451,524,616,1239 — found ${calls}`);
	assert.ok(source.includes("svc.GetSlots(pc, SLOT.INVENTORY, -1).length > 0"), ":1239 bag state");
	assert.ok(
		source.includes("svc.GetSlots(storePC(svc).pc, SLOT.INVENTORY, -1).length"),
		":1239 free",
	);
});

test("GETSLOTS-4: the facade never defined the invented name", { skip }, async () => {
	const eng = await boot();
	const svc = eng.guiScriptSvc();
	assert.equal(typeof svc.getBackpack, "undefined", "so the old store path was a TypeError");
});

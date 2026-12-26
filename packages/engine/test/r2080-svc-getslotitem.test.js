// r2080 pins: FA-35 — GetSlotItem's two index spaces (slot-table ROW vs slot ID).
//
// `GemRB.GetSlots` answers slot-TABLE ROWS (GUIScript.cpp:9029 pushes the loop index), the inventory
// is keyed by slot ID, and `GemRB.GetSlotItem(globalID, idx[, translated])` translates through
// `core->QuerySlot` unless the caller says the index is already translated (`:8851`). With real
// BG2:EE data the two spaces differ for essentially every row (39 rows; row 0 → id 10, row 22 → id
// 18), so a seam that skips the translation reads the wrong slot. The port's facade seam did skip
// it, and also answered the raw CREItem instead of upstream's dict.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

const ENABLED = process.env.GRB_TEST_EE === "1";
const skip = ENABLED ? false : "set GRB_TEST_EE=1 to check against BG2:EE data";
const GAME = decodeURIComponent(
	new URL("../../../_blobs_/Baldur's Gate II Enhanced Edition/", import.meta.url).pathname,
);
const SLOT_INVENTORY = 32768;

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

/** A party member with one potion in the first backpack row. */
async function withPotion() {
	const eng = await boot();
	const svc = eng.guiScriptSvc();
	const pc = eng.createPartyMember({ classId: 2, level: 7, name: "SLOTITEM" });
	// GET_ACTOR_GLOBAL (GUIScript.cpp:123–130): ids above 1000 are global, the rest are party
	// slots, so give the harness PC a global id and put it on the roster the lookup searches.
	pc.globalID = 4001;
	eng.game.pcs.push(pc);
	const row = svc.GetSlots(pc, SLOT_INVENTORY, 0)[0];
	const id = eng.game.slotTable.querySlot(row);
	pc.inventory.addSlotItemRes("POTN08", id, 1, 0, 0);
	return { eng, svc, pc, row, id };
}

test("SLOTITEM-1: a row and the translated id answer the same item", { skip }, async () => {
	const { svc, pc, row, id } = await withPotion();
	assert.notEqual(row, id, "real BG2:EE data really does separate the spaces");
	const byRow = svc.GetSlotItem(pc, row); // translated=0 → row in
	const byId = svc.GetSlotItem(pc, id, 1); // translated=1 → id in
	assert.equal(byRow?.ItemResRef, "POTN08", "the row is translated (:8851)");
	assert.equal(byId?.ItemResRef, "POTN08");
	assert.equal(byRow.Slot, row, "Slot echoes the index as passed (:8871)");
	assert.equal(byId.Slot, id);
});

test("SLOTITEM-2: reading a row as an id (or vice versa) misses — the translation matters", {
	skip,
}, async () => {
	const { svc, pc, row } = await withPotion();
	// the row, claimed to be already translated, is looked up as an id: no item sits there
	assert.equal(svc.GetSlotItem(pc, row, 1), null);
});

test("SLOTITEM-3: the answer is upstream's dict, not the raw CREItem", { skip }, async () => {
	const { svc, pc, row } = await withPotion();
	const item = svc.GetSlotItem(pc, row);
	for (const key of [
		"ItemResRef",
		"Usages0",
		"Usages1",
		"Usages2",
		"Flags",
		"Slot",
		"Header",
		"LauncherSlot",
	]) {
		assert.ok(key in item, `GetSlotItem dict carries ${key} (GUIScript.cpp:8862–8872)`);
	}
	assert.ok(item.Usages0 >= 1, "the usages come from the CREItem (POTN08 carries charges)");
});

test("SLOTITEM-4: a global id resolves like a party slot, and a stranger logs and answers None", {
	skip,
}, async () => {
	const { eng, svc, pc, row, id } = await withPotion();
	const other = eng.createPartyMember({ classId: 2, level: 7, name: "OTHER" });
	other.globalID = 4004;
	eng.game.pcs.push(other);
	// the two PCs hold their own CHARBASE kit: the dict must come from the actor the id names
	other.inventory.Slots[id] = null;
	assert.equal(svc.GetSlotItem(other.getGlobalID(), row), null, "that row is empty for OTHER");
	assert.equal(svc.GetSlotItem(pc.getGlobalID(), row)?.ItemResRef, "POTN08");
	assert.equal(svc.GetSlotItem(99999, row), null, "no actor → logged null (rule 12)");
});

// The thieving tables exactly as the BG2 demo disc stores them: STRINGS
// positional HC→strref map, SLOTTYPE.2DA slot layout, STRMOD/STRMODEX
// strength bonuses, XPBONUS.2DA (with its famous missing PICKPOCKET row).
// Skipped unless GRB_TEST_DATA=1.
//
//   GRB_TEST_DATA=1 npm test
//
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

const ENABLED = process.env.GRB_TEST_DATA === "1";
const GAME_PATH = new URL("../../../_blobs_/bg2-demo/game/", import.meta.url).pathname;
const skip = ENABLED ? false : "set GRB_TEST_DATA=1 to check against BG2 demo data";

const load = async (scheduler, TYPE_BY_EXT, name) => {
	const bytes = await scheduler.getBytes(name, TYPE_BY_EXT["2da"]);
	const { parse2da } = await import("@grb/core");
	return parse2da(new TextDecoder().decode(bytes), name);
};

test("demo tables: thieving prep loads and matches the captured values", { skip }, async () => {
	const { NodeFilesystem } = await import("@grb/platform-node/filesystem");
	const { nodeCompression } = await import("@grb/platform-node/compression");
	const { createGameSources, TYPE_BY_EXT } = await import("@grb/core");
	const { HC, prepareThievingTables, strengthBonus, xpBonus } = await import("@grb/sim");

	const { scheduler } = await createGameSources(
		new NodeFilesystem(GAME_PATH),
		{ gamePath: GAME_PATH },
		{ compression: nodeCompression },
	);
	const parsed = {
		strings: await load(scheduler, TYPE_BY_EXT, "STRINGS"),
		strmod: await load(scheduler, TYPE_BY_EXT, "STRMOD"),
		strmodex: await load(scheduler, TYPE_BY_EXT, "STRMODEX"),
		xpbonus: await load(scheduler, TYPE_BY_EXT, "XPBONUS"),
		slottype: await load(scheduler, TYPE_BY_EXT, "SLOTTYPE"),
	};
	const { tables, strings, slot } = prepareThievingTables(parsed);

	// STRINGS.2DA is positional by HCStrings index (DisplayMessage.cpp:45–75)
	assert.equal(strings(HC.LockpickDone), 16517);
	assert.equal(strings(HC.LockpickFailed), 16518);
	assert.equal(strings(HC.ContLocked), 15874);
	assert.equal(strings(HC.TrapFound), 16519);
	assert.equal(strings(HC.DisarmDone), 16520);

	// STRMOD col2 BEND_BARS: 10→10, 17→18, 18/00→20; STRMODEX ex50→5, ex100→25
	assert.equal(strengthBonus(tables, 2, 10, 0), 10);
	assert.equal(strengthBonus(tables, 2, 17, 0), 18);
	assert.equal(strengthBonus(tables, 2, 18, 0), 20);
	assert.equal(strengthBonus(tables, 2, 18, 50), 25);
	assert.equal(strengthBonus(tables, 2, 18, 100), 45);

	// XPBONUS: lockpick L1 = 250; only 3 rows exist (PICK_LOCK/DISARM_TRAP/
	// LEARN_SPELL) — the gemrb-extension PICKPOCKET row is absent
	assert.equal(xpBonus(tables, 0, 1), 250);
	assert.equal(xpBonus(tables, 1, 1), 1000); // DISARM_TRAP L1 on the demo disc
	assert.equal(xpBonus(tables, 3, 1), 0);

	// SLOTTYPE.2DA (BG2): rows named 0..38; fist=10, left (shield)=9,
	// melee band 35..38 → SLOT_MELEE=38 (last row wins, Inventory.cpp:1080–1110)
	assert.equal(parsed.slottype.rowNames.length, 39);
	assert.equal(slot.fist, 10);
	assert.equal(slot.left, 9);
	assert.equal(slot.melee, 38);
});

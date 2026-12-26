// r2227 — the two `Setup*` families agree for a KITTED character too.
//
// `R20-TEST-04`'s dual-class caveat died in r2226, but its parity pin (`r2217-levelup-facade-parity`)
// only ever built unkitted classes (2 FIGHTER, 7 FIGHTER_MAGE, 9 FIGHTER_THIEF) plus one fighter→mage
// dual. Kits are where this codebase's divergences have actually lived: r1648 found that a kit gained
// its base class's die on every level-up because the EE `kitlist.2da CLASS` arm of `LUCommon.py:389–404`
// was missing, so a Dwarven Defender rolled d10 instead of d12 forever.
//
// The two implementations resolve that arm differently on purpose:
//   - `core/CharGen.js setupHP` (the LevelUp facade) asks `getKitRow` for the kit's `CLASS` and compares
//     it with `classIdOf(className)` — the class row's own CLASSID column;
//   - `GUIScripts/LUCommon.js setupHP` (the authored pages) asks `tables.KitList` for the kit's `CLASS`
//     row and compares it with `classes[i]`, i.e. the raw `IE_CLASS` the level loop carries.
// Those are two different number spaces (`CLASSID` in clastext.2da vs the 1-based `IE_CLASS`), and
// whether they answer the same is a measurement, not an argument. This pin measures it on retail
// BG2:EE for three fighter kits — the plain one (BERSERKER), the one whose hpclass row is shared with
// the barbarian (DWARVEN_DEFENDER → HPBARB) and one with a to-hit/damage specialisation (KENSAI).
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";

const ENABLED = process.env.GRB_TEST_EE === "1";
const skip = ENABLED ? false : "set GRB_TEST_EE=1 to check against BG2:EE data";
const GAME = decodeURIComponent(
	new URL("../../../_blobs_/Baldur's Gate II Enhanced Edition", import.meta.url).pathname,
);

test("a kitted fighter levels up the same through the facade and the pages", { skip }, async () => {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const { bootEngine } = await import("../src/boot.js");
	const { IE } = await import("../src/index.js");
	const { getKitRow, initActorTables } = await import("../src/core/CharGen.js");
	const { prepareLevelUpActor } = await import("../src/core/LevelUp.js");
	const {
		setupHP: pageHP,
		setupLore: pageLore,
		setupSavingThrows: pageSaves,
		setupThaco: pageThaco,
	} = await import("../src/GUIScripts/LUCommon.js");
	const quiet = () => {};
	const eng = await bootEngine({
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
	const svc = eng.guiScriptSvc();
	// the deterministic branch both sides take instead of rolling dice
	svc.setVar("Difficulty Level", 1);
	svc.setVar("Maximum HP", 0);
	const tables = initActorTables(eng.gameData);
	const kitList = eng.gameData.loadTable("kitlist", true);
	const SAVES = [
		IE.IE_SAVEVSDEATH,
		IE.IE_SAVEVSWANDS,
		IE.IE_SAVEVSPOLY,
		IE.IE_SAVEVSBREATH,
		IE.IE_SAVEVSSPELL,
	];
	const STATS = [...SAVES, IE.IE_TOHIT, IE.IE_LORE, IE.IE_MAXHITPOINTS];
	const read = (pc) => [
		...SAVES.map((s) => pc.getBase(s)),
		pc.getBase(IE.IE_TOHIT),
		pc.getBase(IE.IE_LORE),
		pc.getBase(IE.IE_MAXHITPOINTS),
	];
	const make = (kitRow, kitIndex, xp) => {
		const pc = eng.createPartyMember({
			classId: 2,
			level: 5,
			name: "K",
			abilities: { con: 16 },
		});
		// the saved-kit encoding GUICommon.py:308–310 reads: 0x4000 | row index
		pc.setBase(IE.IE_KIT, 0x4000 | kitIndex);
		pc.setBase(IE.IE_XP, xp);
		for (const s of STATS) pc.setBase(s, 20);
		assert.equal(
			getKitRow(pc, eng.gameData)?.name,
			kitRow,
			`${kitRow}: the fixture carries the kit`,
		);
		return pc;
	};

	// fighter 5→6 is 32 000 total XP (the same figure r2217 measures unkitted). `die` is the level's
	// hpclass value the kit must gain: BERSERKER and KENSAI have their own hpclass rows that still
	// read d10, while DWARVEN_DEFENDER's row is HPBARB — the r1648 arm, d12. If that arm ever stops
	// being taken the kit silently rolls the base class's die, which is exactly the bug r1648 fixed.
	for (const [kitRow, die] of [
		["BERSERKER", 10],
		["DWARVEN_DEFENDER", 12],
		["KENSAI", 10],
	]) {
		const kitIndex = kitList.findTableValue("ROWNAME", kitRow);
		assert.ok(kitIndex > 0, `${kitRow} is a kitlist row on this install`);
		const facade = make(kitRow, kitIndex, 32000);
		const result = prepareLevelUpActor(facade, eng.gameData, tables, {
			getVar: (name) => svc.getVar?.(name) ?? 0,
			isAnyEE: true,
			isBG1: false,
		});
		assert.equal(result.ok, true, `${kitRow}: the facade can level the character`);
		const newLevels = result.classes.map((cl) => cl.newLevel);
		const diffs = result.classes.map((cl) => cl.newLevel - cl.level);
		assert.equal(newLevels[0], 6, `${kitRow}: fighter 5→6`);

		const page = make(kitRow, kitIndex, 32000);
		pageHP(page, svc, newLevels, diffs);
		pageSaves(page, svc, newLevels);
		pageThaco(page, svc, newLevels);
		pageLore(page, svc, diffs);

		assert.deepEqual(
			read(facade),
			read(page),
			`${kitRow}: HP, saves, THAC0 and lore agree between the facade and the pages`,
		);
		assert.equal(
			facade.getBase(IE.IE_MAXHITPOINTS) - 20,
			die,
			`${kitRow}: the level's hpclass die (${die}) is what the kit gains`,
		);
	}
});

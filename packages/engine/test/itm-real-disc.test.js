// The mephit claws off the real BG2 demo disc: CRE slot 9 ("Weapon 1")
// points at an ITM whose melee extended header (Item::GetWeaponHeaderNumber,
// Item.cpp:119–138) holds the dice GemRB swings with (air/fire mephit 1d3,
// smoke mephit 1d2). Skipped unless GRB_TEST_DATA=1.
//
//   GRB_TEST_DATA=1 npm test
//
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";

const ENABLED = process.env.GRB_TEST_DATA === "1";
const GAME_PATH = gameFolder("bg2-demo/game/");
const skip = ENABLED ? false : "set GRB_TEST_DATA=1 to check against BG2 demo data";

const CLAWS = [
	["MEPAIR01", "S1-3", { diceThrown: 1, diceSides: 3, damageBonus: 0 }],
	["MEPFIR01", "MEPFIR", { diceThrown: 1, diceSides: 3, damageBonus: 0 }],
	["MEPSMO01", "S1-2", { diceThrown: 1, diceSides: 2, damageBonus: 0 }],
];

test("mephit CREs equip claws whose ITM dice match the CRE weapon slot", { skip }, async () => {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const { createGameSources, TYPE_BY_EXT } = await import("@gemrb-js/engine");
	const { parseCre } = await import("../src/plugins/CREImporter/CREImporter.js");
	const { findWeaponExtHeader, parseItm } = await import(
		"@gemrb-js/formats/plugins/ITMImporter/ITMImporter.js"
	);
	const { scheduler } = await createGameSources(
		new NodeFilesystem(GAME_PATH),
		{ gamePath: GAME_PATH },
		{ compression: nodeCompression },
	);

	for (const [creRef, itmRef, expected] of CLAWS) {
		const cre = parseCre({
			bytes: (await scheduler.getBytes(creRef, TYPE_BY_EXT.cre)).slice(),
			name: creRef,
		});
		// Slot 9 of the BG2 CRE slot array is "Weapon 1" (cre_v1.txt).
		assert.equal(cre.itemSlots[9], 0, `${creRef} weapon slot points at item 0`);
		assert.equal(cre.items[0].resRef, itmRef);
		const itm = parseItm({
			bytes: (await scheduler.getBytes(itmRef, TYPE_BY_EXT.itm)).slice(),
			name: itmRef,
		});
		assert.equal(itm.extHeaders.length, 1, `${itmRef} has the single claw header`);
		const header = findWeaponExtHeader(itm);
		assert.ok(header, `${itmRef} claw header is the melee weapon header (Item.cpp:119–138)`);
		const { diceThrown, diceSides, damageBonus } = header;
		assert.deepEqual({ diceThrown, diceSides, damageBonus }, expected, `${creRef} claw dice`);
	}
});

// Stock weapons' melee extended headers, read straight off the disc. These
// pin the 56-byte record layout (ITMImporter.cpp GetExtHeader, :267–330):
// the mace's 1d6 and the dagger's 1d4 sit at DiceSides u16@0x16 /
// DiceThrown u16@0x18 exactly as GemRB reads them, and "+N" items carry
// POSITIVE thac0Bonus/damageBonus in the file (BLUN17: +2/+2) — GemRB sums
// them as to-hit bonuses (Actor.cpp:6994–6996), so sim/combat.js subtracts
// thac0Bonus from its THAC0 threshold to keep "higher bonus = easier hit".
test("stock weapon headers carry the combat dice and bonuses", { skip }, async () => {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const { createGameSources, TYPE_BY_EXT } = await import("@gemrb-js/engine");
	const { findWeaponExtHeader, parseItm } = await import(
		"@gemrb-js/formats/plugins/ITMImporter/ITMImporter.js"
	);
	const { scheduler } = await createGameSources(
		new NodeFilesystem(GAME_PATH),
		{ gamePath: GAME_PATH },
		{ compression: nodeCompression },
	);
	const WEAPONS = [
		// [ref, { thac0Bonus, damageBonus, diceThrown, diceSides, damageType, speed }]
		[
			"BLUN01",
			{ thac0Bonus: 0, damageBonus: 0, diceThrown: 1, diceSides: 6, damageType: 2, speed: 4 },
		], // mace 1d6
		[
			"DAGG01",
			{ thac0Bonus: 0, damageBonus: 0, diceThrown: 1, diceSides: 4, damageType: 1, speed: 2 },
		], // dagger 1d4
		[
			"BLUN17",
			{ thac0Bonus: 2, damageBonus: 2, diceThrown: 2, diceSides: 4, damageType: 2, speed: 5 },
		], // +2, 2d4+2
	];
	for (const [ref, expected] of WEAPONS) {
		const itm = parseItm({
			bytes: (await scheduler.getBytes(ref, TYPE_BY_EXT.itm)).slice(),
			name: ref,
		});
		const header = findWeaponExtHeader(itm);
		assert.ok(header, `${ref} has a melee weapon header`);
		const got = {
			thac0Bonus: header.thac0Bonus,
			damageBonus: header.damageBonus,
			diceThrown: header.diceThrown,
			diceSides: header.diceSides,
			damageType: header.damageType,
			speed: header.speed,
		};
		assert.deepEqual(got, expected, `${ref} weapon header`);
	}
});

test("mephit CREs carry the combat stats the sim mounts", { skip }, async () => {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const { createGameSources, TYPE_BY_EXT } = await import("@gemrb-js/engine");
	const { parseCre } = await import("../src/plugins/CREImporter/CREImporter.js");
	const { scheduler } = await createGameSources(
		new NodeFilesystem(GAME_PATH),
		{ gamePath: GAME_PATH },
		{ compression: nodeCompression },
	);
	const air = parseCre({
		bytes: (await scheduler.getBytes("MEPAIR01", TYPE_BY_EXT.cre)).slice(),
		name: "MEPAIR01",
	});
	assert.equal(air.effectiveAc, 4); // cre_v1.txt 0x46
	assert.equal(air.thac0, 17); // 0x52
	assert.equal(air.numAttacks, 2); // 0x53
});

test("real items carry inventory+ground icons that resolve as BAMs", { skip }, async () => {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const { createGameSources, TYPE_BY_EXT } = await import("@gemrb-js/engine");
	const { parseItm } = await import("@gemrb-js/formats/plugins/ITMImporter/ITMImporter.js");
	const { scheduler } = await createGameSources(
		new NodeFilesystem(GAME_PATH),
		{ gamePath: GAME_PATH },
		{ compression: nodeCompression },
	);
	// Short sword +1, header fields verified by hand against the disc.
	const sword = parseItm({
		bytes: (await scheduler.getBytes("SW1H20", TYPE_BY_EXT.itm)).slice(),
		name: "SW1H20",
	});
	assert.equal(sword.inventoryIcon, "ISW1H20"); // itm_v1.txt 0x3a
	assert.equal(sword.groundIcon, "GSW1H01"); // 0x44
	assert.equal(sword.weight, 4); // 0x4c
	assert.equal(sword.price, 55); // 0x34
	// Non-stackable items on disc carry stackAmount == 1, which the GemRB
	// importer maps to 0 ("not stackable", ITMImporter.cpp:171–173).
	assert.equal(sword.stackAmount, 1);
	for (const ref of [sword.inventoryIcon, sword.groundIcon]) {
		const bam = await scheduler.getBytes(ref, TYPE_BY_EXT.bam);
		assert.ok(bam && bam.length > 0, `${ref} resolves as a BAM`);
	}
	const misc = parseItm({
		bytes: (await scheduler.getBytes("MISC01", TYPE_BY_EXT.itm)).slice(),
		name: "MISC01",
	});
	assert.equal(misc.inventoryIcon, "IMISC01");
	assert.equal(misc.groundIcon, "GMISC01");
});

test("production item loading preserves table-backed fields from real ITM bytes", {
	skip,
}, async () => {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const { createGameSources, TYPE_BY_EXT } = await import("@gemrb-js/engine");
	const { createGameDataServices, createResourceCache } = await import("../src/boot.js");
	const { scheduler, key } = await createGameSources(
		new NodeFilesystem(GAME_PATH),
		{ gamePath: GAME_PATH },
		{ compression: nodeCompression },
	);
	assert.ok(key, "the demo chitin.key indexes candidate items");
	const quiet = { warning() {}, debug() {}, message() {}, error() {}, getLevel: () => 0 };
	const cache = createResourceCache(scheduler, { logger: quiet });
	const services = createGameDataServices(cache, { logger: quiet });
	const itemexcl = services.loadTable("itemexcl");
	const proftype = services.loadTable("proftype");
	assert.ok(itemexcl && proftype, "the demo provides ItemMgr and proficiency tables");

	let fallbackRef = null;
	let exclusionRef = null;
	for (const { resRef, type } of key.resources.values()) {
		if (type !== TYPE_BY_EXT.itm) continue;
		if (fallbackRef && exclusionRef) break;
		const bytes = scheduler.getBytesSync(resRef, type);
		if (!bytes || bytes.length < 0x44) continue;
		const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
		if (!fallbackRef && bytes[0x31] === 0) {
			const itemType = view.getUint16(0x1c, true);
			if (
				itemType < proftype.getRowCount() &&
				(proftype.queryFieldSigned(itemType, 0) & 0xff) !== 0
			) {
				fallbackRef = resRef;
			}
		}
		if (!exclusionRef) {
			const row = itemexcl.getRowIndex(resRef);
			if (row >= 0 && itemexcl.queryFieldUnsigned(row, 0) !== 0) exclusionRef = resRef;
		}
	}
	assert.ok(fallbackRef, "the demo has an item needing proftype.2da fallback");
	assert.ok(exclusionRef, "the demo has an item with a nonzero itemexcl row");

	for (const ref of new Set([fallbackRef, exclusionRef])) {
		const bytes = await scheduler.getBytes(ref, TYPE_BY_EXT.itm);
		const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
		const fixedString = (offset, length) => {
			const field = bytes.subarray(offset, offset + length);
			const nul = field.indexOf(0);
			const end = nul === -1 ? field.length : nul;
			return String.fromCharCode(...field.subarray(0, end)).replace(/[\n\t\r ]+$/, "");
		};
		const itemType = view.getUint16(0x1c, true);
		const proficiency =
			bytes[0x31] ||
			(itemType < proftype.getRowCount() ? proftype.queryFieldSigned(itemType, 0) & 0xff : 0);
		const exclusionRow = itemexcl.getRowIndex(ref);
		const exclusion = exclusionRow >= 0 ? itemexcl.queryFieldUnsigned(exclusionRow, 0) : 0;

		await cache.prefetchItem(ref);
		const item = services.loadItem(ref);
		assert.equal(item.Name, ref, "GameData's resref reaches the importer before itemexcl lookup");
		assert.equal(item.ReplacementItem, fixedString(0x10, 8), `${ref} replacement resref`);
		assert.equal(item.AnimationType, fixedString(0x22, 2), `${ref} animation type`);
		assert.equal(item.WeaProf, proficiency, `${ref} explicit or table-backed proficiency`);
		assert.equal(item.LoreToID, view.getUint16(0x42, true), `${ref} lore requirement`);
		assert.equal(item.ItemExcl, exclusion, `${ref} itemexcl flags`);
	}
});

test("vampreg and blun17 carry equipping feature blocks (ITMImporter.cpp:245–252)", {
	skip,
}, async () => {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const { createGameSources, TYPE_BY_EXT } = await import("@gemrb-js/engine");
	const { parseItm } = await import("@gemrb-js/formats/plugins/ITMImporter/ITMImporter.js");
	const { scheduler } = await createGameSources(
		new NodeFilesystem(GAME_PATH),
		{ gamePath: GAME_PATH },
		{ compression: nodeCompression },
	);
	// vampreg.ITM — the demo's regeneration ring: 11 equipping effects, the
	// first being op 98 (regeneration) p1=2 p2=3 = "1 HP every 2 s"
	// (RPD_SECONDS), the only equipping opcode the sim currently runs.
	const ring = parseItm({
		bytes: (await scheduler.getBytes("VAMPREG", TYPE_BY_EXT.itm)).slice(),
		name: "VAMPREG",
	});
	assert.equal(ring.equippingOffset, 0);
	assert.equal(ring.equippingCount, 11);
	assert.equal(ring.equippingEffects.length, 11);
	const regen = ring.equippingEffects[0];
	assert.deepEqual(
		{
			opcode: regen.opcode,
			target: regen.target,
			parameter1: regen.parameter1,
			parameter2: regen.parameter2,
			timingMode: regen.timingMode,
		},
		{ opcode: 98, target: 1, parameter1: 2, parameter2: 3, timingMode: 2 },
	);
	// Every record of an equipping block carries timing 2
	// (INSTANT_WHILE_EQUIPPED, fx_equipped[] in EffectQueue.cpp:251–257);
	// some of vampreg's also fire spells (op 101/206 carry resrefs).
	assert.ok(
		ring.equippingEffects.every((f) => f.timingMode === 2),
		"equipping records all carry timing 2",
	);
	// ReadResRef keeps the file's own case (ReadRTrimString, no uppercasing —
	// DataStream.cpp:107–145 / IB-7); the demo stores "SpPr704".
	assert.equal(ring.equippingEffects[9].resource, "SpPr704");
	assert.equal(ring.equippingEffects[10].opcode, 206);
	assert.equal(ring.equippingEffects[10].duration, 100);
	// blun17.ITM — the +2 hammer's equipping block is three op-7 records,
	// which bg2 effects.ids:8 names Color:SetPalette (palette tints on the
	// wielder); the sim treats palette tints as unimplemented (backlog),
	// while the weapon's +2/+2 bonuses ride the extended header above.
	const mace = parseItm({
		bytes: (await scheduler.getBytes("BLUN17", TYPE_BY_EXT.itm)).slice(),
		name: "BLUN17",
	});
	assert.equal(mace.equippingCount, 3);
	assert.deepEqual(
		mace.equippingEffects.map((f) => [f.opcode, f.parameter1, f.parameter2]),
		[
			[7, 7, 21],
			[7, 7, 20],
			[7, 7, 16],
		],
	);
});

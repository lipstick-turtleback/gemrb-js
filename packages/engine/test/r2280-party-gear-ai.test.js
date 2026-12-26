// SPDX-License-Identifier: GPL-2.0-or-later
// r2280: createPartyMember's starting gear goes through the chargen gear law (GiveEquipment's
// rows, CharGenEnd.py:170–227 → giveStartingItem), its AI script is set as
// GemRB.SetPlayerScript does (SCR_CLASS, ai — GUIScript.cpp:6235–6245), and every EE
// profile reads upstream's override/bg2ee/itemtype.2da instead of the game's EE-format
// ITEMTYPE.2DA, whose SLOT column admitted only shields to equipment slots.
// Real-data checks: GRB_TEST_EE=1 with the local BG2:EE / IWD:EE installs.

import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import test from "node:test";
import { nodeCompression } from "@gemrb-js/platform-node/compression";
import { NodeFilesystem } from "@gemrb-js/platform-node/filesystem";
import { bootEngine } from "../src/boot.js";
import { SLOT } from "../src/core/Inventory.js";
import { SCR } from "../src/core/Scriptable/Scriptable.js";
import { IE } from "../src/includes/ie_stats.js";

const quiet = { warning() {}, debug() {}, message() {}, error() {}, once() {}, getLevel: () => 0 };

const installs = [
	["BG2:EE", "Baldur's Gate II Enhanced Edition", "bg2ee"],
	["IWD:EE", "Icewind Dale Enhanced Edition", "iwdee"],
];

for (const [label, dir, gameType] of installs) {
	const path = decodeURIComponent(new URL(`../../../_blobs_/${dir}/`, import.meta.url).pathname);
	const skip =
		process.env.GRB_TEST_EE !== "1"
			? "set GRB_TEST_EE=1 to use local EE data"
			: !existsSync(path) && `${dir} is not installed`;
	test(`${label}: a debug party member is geared by slot kind and runs its class AI script`, {
		skip,
	}, async () => {
		const eng = await bootEngine({
			filesystem: new NodeFilesystem(path),
			compression: nodeCompression,
			config: { gamePath: path },
			logger: quiet,
		});
		assert.equal(eng.gameType ?? gameType, gameType);
		const pc = eng.createPartyMember({
			classId: 2,
			race: 4,
			level: 7,
			name: "Brogan",
			alignment: 0x11,
			abilities: { str: 18, strextra: 76, dex: 15, con: 17 },
			items: [
				{ ref: "HAMM01", slot: "WEAPON" },
				{ ref: "PLAT01", slot: "ARMOUR" },
				{ ref: "SHLD05", slot: "SHIELD" },
				{ ref: "HELM01", slot: "HELM" },
				{ ref: "BOW05", slot: "WEAPON" },
				{ ref: "AROW01", slot: "QUIVER", count: 40 },
				{ ref: "POTN08", slot: "ITEM" },
			],
			spells: [],
			script: "FIGHTER1",
		});
		const slots = eng.game.slotTable;
		const kindOf = (ref) => {
			const id = pc.inventory.Slots.findIndex((item) => item?.ItemResRef === ref);
			assert.notEqual(id, -1, `${ref} was given`);
			return slots.querySlotType(id);
		};
		assert.ok(kindOf("PLAT01") & SLOT.ARMOUR, "plate mail is worn");
		assert.ok(kindOf("HELM01") & SLOT.HELM, "the helmet is worn");
		assert.ok(kindOf("SHLD05") & SLOT.SHIELD, "the shield is in the off hand");
		assert.ok(kindOf("HAMM01") & SLOT.WEAPON, "the hammer is in a weapon slot");
		assert.ok(kindOf("BOW05") & SLOT.WEAPON, "the bow is in a weapon slot");
		assert.ok(kindOf("AROW01") & SLOT.QUIVER, "arrows are in the quiver");
		assert.ok(kindOf("POTN08") & SLOT.ITEM, "the potion is a quick item");
		const arrows = pc.inventory.Slots.find((item) => item?.ItemResRef === "AROW01");
		assert.equal(arrows.Usages[0], 40);
		assert.equal(pc.inventory.getEquipped(), 0, "the first weapon slot is equipped");
		assert.equal(pc.Scripts[SCR.CLASS]?.getName(), "FIGHTER1");
		assert.equal(pc.getBase(IE.IE_ALIGNMENT), 0x11);
	});
}

test("IWD:EE: a debug cleric memorizes the requested priest spells", {
	skip:
		process.env.GRB_TEST_EE !== "1"
			? "set GRB_TEST_EE=1 to use local EE data"
			: !existsSync(
					decodeURIComponent(
						new URL("../../../_blobs_/Icewind Dale Enhanced Edition/", import.meta.url).pathname,
					),
				) && "IWD:EE is not installed",
}, async () => {
	const path = decodeURIComponent(
		new URL("../../../_blobs_/Icewind Dale Enhanced Edition/", import.meta.url).pathname,
	);
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(path),
		compression: nodeCompression,
		config: { gamePath: path },
		logger: quiet,
	});
	const pc = eng.createPartyMember({
		classId: 3,
		level: 7,
		name: "Aelis",
		abilities: { wis: 18 },
		items: [{ ref: "BLUN04", slot: "WEAPON" }],
		spells: ["SPPR101", "SPPR103", "SPPR201", "SPPR401"],
		script: "CLERIC1",
	});
	const memorized = [];
	const sb = pc.spellbook;
	for (let level = 0; level < 9; level++) {
		const count = sb.getMemorizedSpellsCount(0, level, false);
		for (let i = 0; i < count; i++) memorized.push(sb.getMemorizedSpell(0, level, i).SpellResRef);
	}
	assert.deepEqual(memorized.sort(), ["SPPR101", "SPPR103", "SPPR201", "SPPR401"]);
	assert.equal(pc.Scripts[SCR.CLASS]?.getName(), "CLERIC1");
});

// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { Table } from "../src/core/Table.js";
import {
	getActorClassTitle,
	getClassRowName,
	getKitIndex,
	getKitRowName,
	getRaceRowName,
	hasMultiClassBits,
	isDualClassed,
	isDualClassedDetailed,
	isDualSwap,
	isMultiClassed,
	isNamelessOne,
	namelessOneClass,
} from "../src/GUIScripts/GUICommon.js";

const tables = {
	Classes: new Table(
		"2DA V1.0\n*\nMULTI MC_WAS_ID\nMAGE 0 16\nFIGHTER 0 8\nFIGHTER_MAGE 3 0\nCLERIC 0 32\nFIGHTER_CLERIC 3 0\nSORC 1 16",
	),
	ClassText: new Table(
		"2DA V1.0\n*\nCLASSID MIXED\nMAGE 1 3001\nFIGHTER 2 3002\nFIGHTER_MAGE 3 3003\nCLERIC 4 3004\nFIGHTER_CLERIC 5 3005\nSORC 6 3006",
	),
	Races: new Table("2DA V1.0\n*\nID\nHUMAN 1\nELF 2"),
	KitList: new Table(
		"2DA V1.0\n*\nROWNAME LOWER MIXED UNUSABLE CLASS\n0 NONE 0 0 16384 0\n1 KIT 4000 4001 2147483648 2\n2 MKIT 4000 4002 2147483649 1",
	),
};

function makeActor(stats = {}) {
	return { getStat: (key) => stats[key] ?? 0 };
}

test("GetRaceRowName resolves the racetext row, explicit races and misses", () => {
	assert.equal(getRaceRowName(makeActor({ [IE.IE_RACE]: 2 }), -1, tables), "ELF");
	assert.equal(getRaceRowName(makeActor(), 1, tables), "HUMAN");
	assert.equal(getRaceRowName(makeActor({ [IE.IE_RACE]: 99 }), -1, tables), null);
	// the IDLUCommon.GetRace path is not ported: IWD2 without a race id answers null
	assert.equal(getRaceRowName(makeActor({ [IE.IE_RACE]: 2 }), -1, tables, true), null);
	assert.equal(getRaceRowName(makeActor(), 1, tables, true), "HUMAN");
});

test("GetClassRowName supports actor, class-id and index modes", () => {
	assert.equal(getClassRowName(makeActor({ [IE.IE_CLASS]: 2 }), -1, tables), "FIGHTER");
	assert.equal(getClassRowName(3, "class", tables), "FIGHTER_MAGE");
	assert.equal(getClassRowName(1, "index", tables), "FIGHTER");
	assert.equal(getClassRowName(99, "class", tables), "");
	assert.throws(() => getClassRowName(1, "bogus", tables), /Bad type parameter/);
});

test("HasMultiClassBits reads the MULTI mask and treats wildcards as single-class", () => {
	assert.equal(hasMultiClassBits(makeActor({ [IE.IE_CLASS]: 2 }), tables), 0);
	assert.equal(hasMultiClassBits(makeActor({ [IE.IE_CLASS]: 3 }), tables), 3);
	assert.equal(hasMultiClassBits(makeActor({ [IE.IE_CLASS]: 99 }), tables), 0);
});

test("GetKitIndex resolves indexed, usability-flag and no-kit encodings", () => {
	assert.equal(getKitIndex(makeActor({ [IE.IE_KIT]: 0 }), tables), 0);
	assert.equal(getKitIndex(makeActor({ [IE.IE_KIT]: 0x4000 }), tables), 0);
	assert.equal(getKitIndex(makeActor({ [IE.IE_KIT]: 0x4001 }), tables), 1);
	assert.equal(getKitIndex(makeActor({ [IE.IE_KIT]: 0x4002 }), tables), 2);
	assert.equal(getKitIndex(makeActor({ [IE.IE_KIT]: 0x80000000 }), tables), 1);
	assert.equal(getKitIndex(makeActor({ [IE.IE_KIT]: 0x80000001 }), tables), 2);
});

test("GetKitRowName answers the kit row or the class row for unkitted actors", () => {
	assert.equal(
		getKitRowName(makeActor({ [IE.IE_CLASS]: 2, [IE.IE_KIT]: 0x4001 }), true, -1, tables),
		"KIT",
	);
	assert.equal(
		getKitRowName(makeActor({ [IE.IE_CLASS]: 2, [IE.IE_KIT]: 0x4001 }), false, -1, tables),
		"FIGHTER",
	);
	assert.equal(getKitRowName(makeActor({ [IE.IE_CLASS]: 2 }), true, 2, tables), "MKIT");
	assert.equal(getKitRowName(makeActor({ [IE.IE_CLASS]: 2 }), true, 0, tables), "FIGHTER");
});

test("IsDualClassedDetailed separates plain, kitted-old and kitted-new duals", () => {
	const dual = (flags, kit = 0x4000) =>
		isDualClassedDetailed(
			makeActor({ [IE.IE_CLASS]: 3, [IE.IE_KIT]: kit, [IE.IE_MC_FLAGS]: flags }),
			true,
			tables,
		);

	assert.deepEqual(dual(0), [0, -1, -1, -1, -1, -1], "plain multiclass is not dual-classed");
	assert.deepEqual(dual(IE.MC_WAS_FIGHTER), [2, "FIGHTER", "MAGE", "", null, "0"]);
	assert.deepEqual(
		isDualClassedDetailed(
			makeActor({ [IE.IE_CLASS]: 3, [IE.IE_KIT]: 0x4000, [IE.IE_MC_FLAGS]: IE.MC_WAS_FIGHTER }),
			false,
			tables,
		),
		[1, -1, -1, -1, -1, -1],
		"verbose false carries only the status",
	);
	assert.deepEqual(dual(IE.MC_WAS_FIGHTER, 0x4001), [1, "FIGHTER", "MAGE", "KIT", null, "1"]);
	assert.deepEqual(dual(IE.MC_WAS_FIGHTER, 0x4002), [3, "FIGHTER", "MAGE", "MKIT", null, "2"]);
	assert.equal(
		isDualClassed(makeActor({ [IE.IE_CLASS]: 3, [IE.IE_MC_FLAGS]: IE.MC_WAS_FIGHTER }), tables),
		true,
	);
	assert.equal(isDualClassed(makeActor({ [IE.IE_CLASS]: 3 }), tables), false);
});

test("IsDualClassedDetailed rejects an unresolvable combination", () => {
	// SORC's MULTI bit only ever names the class it dualed from
	const actor = makeActor({ [IE.IE_CLASS]: 6, [IE.IE_MC_FLAGS]: IE.MC_WAS_MAGE });
	assert.deepEqual(isDualClassedDetailed(actor, true, tables), [0, -1, -1, -1, -1, -1]);
});

test("IsDualSwap flags an old class stored first, with the override path", () => {
	const dual = makeActor({ [IE.IE_CLASS]: 3, [IE.IE_MC_FLAGS]: IE.MC_WAS_FIGHTER });
	assert.equal(isDualSwap(dual, null, tables), 1);
	assert.equal(isDualSwap(makeActor({ [IE.IE_CLASS]: 2 }), null, tables), 0, "not dual classed");
	assert.equal(isDualSwap(dual, { old: 2, new: 1, mc: 3 }, tables), 1);
	assert.equal(isDualSwap(dual, { old: 1, new: 2, mc: 3 }, tables), 0);
});

test("IsMultiClassed orders classes by name and answers the IWD2/dual/verbose cases", () => {
	const fighterMage = makeActor({ [IE.IE_CLASS]: 3 });
	assert.deepEqual(isMultiClassed(fighterMage, 1, tables), [2, 2, 1, 0]);
	assert.deepEqual(isMultiClassed(fighterMage, 0, tables), [3, -1, -1, -1]);
	assert.deepEqual(isMultiClassed(fighterMage, 1, tables, true), [0, -1, -1, -1]);
	assert.deepEqual(
		isMultiClassed(makeActor({ [IE.IE_CLASS]: 3, [IE.IE_MC_FLAGS]: IE.MC_WAS_FIGHTER }), 1, tables),
		[0, -1, -1, -1],
		"dual-class chars look like multi-class chars",
	);
	assert.deepEqual(isMultiClassed(makeActor({ [IE.IE_CLASS]: 2 }), 1, tables), [0, -1, -1, -1]);
});

test("IsNamelessOne and NamelessOneClass only answer on PST", () => {
	const tno = makeActor({ [IE.IE_CLASS]: 2, [IE.IE_SPECIFIC]: 2 });
	assert.equal(isNamelessOne(tno, true), true);
	assert.equal(isNamelessOne(tno, false), false);
	assert.equal(isNamelessOne(makeActor({ [IE.IE_SPECIFIC]: 1 }), true), false);
	assert.equal(namelessOneClass(tno, true, tables), "FIGHTER");
	assert.equal(namelessOneClass(tno, false, tables), null);
});

test("GetActorClassTitle reads the same helpers from explicit tables", () => {
	const title = (stats) => getActorClassTitle(makeActor(stats), null, (strref) => strref, tables);
	assert.equal(
		title({ [IE.IE_CLASS]: 3, [IE.IE_MC_FLAGS]: IE.MC_WAS_FIGHTER, [IE.IE_KIT]: 0x4001 }),
		"4001 / 3001",
	);
	assert.equal(title({ [IE.IE_CLASS]: 2, [IE.IE_KIT]: 0x4002 }), 4002);
	assert.equal(title({ [IE.IE_CLASS]: 3 }), 3003);
});

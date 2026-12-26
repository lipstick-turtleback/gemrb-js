// r1880 — GUICommonWindows.UpdateAnimation (GUICommonWindows.py:32–66), the PST
// EF_UPDATEANIM callback. It had no pin at all, and its disguise read was aimed at
// the wrong dictionary: `GemRB.GetGameVar ("APPEARANCE")` (`:40`) is the GAME GLOBAL
// store (`GemRB_GetGameVar` → `game->GetGlobal`, GUIScript.cpp:4175–4182), while
// `GetVar` is the GUI dictionary (GUIScript.cpp:4053–4065). The writers are
// `GemRB.SetGlobal ("APPEARANCE", "GLOBAL", …)` calls (InventoryCommon.py:111, 148,
// 153), so the port's `getVar` read could never see a disguise.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { updateAnimation } from "../src/GUIScripts/GUICommonWindows.js";

const RES_2DA = "2DA";

/** A 2DA stub: `row` names, one avatar-name column, signed cells per row. */
function anims(rows, values, column = "HUMAN_M") {
	return {
		getColumnIndex: (name) => (name === column ? 0 : -1),
		getRowIndex: (name) => rows[name] ?? -1,
		queryFieldSigned: (row) => values[row] ?? -1,
	};
}

const bios = (names) => ({ getRowName: (index) => names[index] ?? "" });

/** The `svc` seam UpdateAnimation reads, with every call recorded. */
function makeSvc(over = {}) {
	const calls = [];
	const svc = {
		hasResource: (ref, type) => ref === "ANIMS" && type === RES_2DA,
		gameGetSelectedPCSingle: () => ({ getStat: (id) => (id === IE.IE_SPECIFIC ? 5 : 0) }),
		GetGameVar: () => 0,
		getVar: () => 0,
		getEquippedQuickSlot: (pc) => {
			calls.push(["quickSlot", pc]);
			return 0;
		},
		getSlotItem: (pc, slot) => {
			calls.push(["slotItem", pc, slot]);
			return null;
		},
		getItem: (ref) => {
			calls.push(["item", ref]);
			return null;
		},
		gameData: {
			loadTable: (name) => {
				if (name === "BIOS") return bios({ 5: "HUMAN_M" });
				if (name === "ANIMS")
					return anims(
						{ DR: 0, ZO: 1, "*": 2, SW1H01: 3 },
						{ 0: 0x2000, 1: 0x2100, 2: 0x100, 3: 0x300 },
					);
				return null;
			},
		},
		setPlayerStat: (pc, id, value) => calls.push(["setStat", id, value]),
		...over,
	};
	return { svc, calls };
}

test("UpdateAnimation: no ANIMS table means no work at all (:32–35)", () => {
	const { svc, calls } = makeSvc({ hasResource: () => false });
	updateAnimation(svc);
	assert.deepEqual(calls, []);
});

test("UpdateAnimation: the dustman and zombie disguises pick the DR/ZO rows (:40–43)", () => {
	const dustman = makeSvc({ GetGameVar: (name) => (name === "APPEARANCE" ? 2 : 0) });
	updateAnimation(dustman.svc);
	assert.deepEqual(dustman.calls.at(-1), ["setStat", IE.IE_ANIMATION_ID, 0x2000], "row DR");
	assert.equal(
		dustman.calls.some(([kind]) => kind === "quickSlot"),
		false,
		"a disguise never consults the quick slot",
	);

	const zombie = makeSvc({ GetGameVar: (name) => (name === "APPEARANCE" ? 1 : 0) });
	updateAnimation(zombie.svc);
	assert.deepEqual(zombie.calls.at(-1), ["setStat", IE.IE_ANIMATION_ID, 0x2100], "row ZO");
});

test("UpdateAnimation: without a disguise the quick-slot item's AnimationType is the row (:44–52)", () => {
	const seen = [];
	const { svc, calls } = makeSvc({
		getSlotItem: () => ({ ItemResRef: "SW1H01" }),
		getItem: (ref) => {
			seen.push(ref);
			return { AnimationType: "SW1H01" };
		},
	});
	updateAnimation(svc);
	assert.deepEqual(calls.at(-1), ["setStat", IE.IE_ANIMATION_ID, 0x300]);
	assert.deepEqual(seen, ["SW1H01"], "the slot item's ItemResRef is resolved");
});

test('UpdateAnimation: an empty slot or item type falls back to the "*" row (:54–59)', () => {
	for (const over of [{}, { getSlotItem: () => ({ ItemResRef: "SW1H01" }) }]) {
		const { svc, calls } = makeSvc(over); // no item in the slot / no header
		updateAnimation(svc);
		assert.deepEqual(calls.at(-1), ["setStat", IE.IE_ANIMATION_ID, 0x100], "* row");
	}
});

test("UpdateAnimation: APPEARANCE is a GAME GLOBAL, not a GUI-dictionary variable (:40)", () => {
	// The GUI dictionary says "dustman"; the global (the store SetGlobal writes)
	// says none. Reading the dictionary — the old bug — would answer 0x2000.
	const { svc, calls } = makeSvc({
		getVar: (name) => (name === "APPEARANCE" ? 2 : 0),
		GetGameVar: () => 0,
	});
	updateAnimation(svc);
	assert.deepEqual(
		calls.at(-1),
		["setStat", IE.IE_ANIMATION_ID, 0x100],
		"the quick slot decides, so the disguise was not read from GetVar",
	);

	// And the converse: the global is honoured even when the dictionary is empty.
	const global = makeSvc({ getVar: () => 0, GetGameVar: () => 2 });
	updateAnimation(global.svc);
	assert.deepEqual(global.calls.at(-1), ["setStat", IE.IE_ANIMATION_ID, 0x2000]);
});

test("UpdateAnimation: a negative table cell is refused (:60–63)", () => {
	const { svc, calls } = makeSvc({
		gameData: {
			loadTable: (name) =>
				name === "BIOS"
					? bios({ 5: "HUMAN_M" })
					: anims({ DR: 0, ZO: 1, "*": 2 }, { 0: 0x2000, 1: 0x2100, 2: -1 }),
		},
	});
	updateAnimation(svc);
	assert.deepEqual(
		calls.filter(([kind]) => kind === "setStat"),
		[],
		"GetValue answered < 0 → the animation id is left alone",
	);
});

test("UpdateAnimation: a missing single selection or a BIOS name stops the callback", () => {
	const noPC = makeSvc({ gameGetSelectedPCSingle: () => null });
	updateAnimation(noPC.svc);
	assert.deepEqual(noPC.calls, [], "no PC → nothing is read (a logged port addition, rule 12)");

	const noName = makeSvc({
		gameData: {
			loadTable: (name) => (name === "BIOS" ? bios({}) : anims({ "*": 2 }, { 2: 0x100 })),
		},
	});
	updateAnimation(noName.svc);
	assert.deepEqual(
		noName.calls.filter(([kind]) => kind === "setStat"),
		[],
		"an unknown Specific leaves the animation id alone",
	);
});

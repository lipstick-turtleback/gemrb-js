// SPDX-License-Identifier: GPL-2.0-or-later
// r2153 — round-59 pins from `audit-previous-50-commits-2026-12-17.md` (the 50 commits before
// round 36, read end to end).
//
// RV59-1: upstream reads the IWD2 stealing/taming gates and every identify check through
// `GemRB.GetPlayerStat`, which answers `Actor::GetSkill` for a skill id in a RULES_3ED game
// (`GUIScript.cpp:186–216`) — ability bonus and the untrained rule included — and narrows a
// bit-31 value (`:6132–6136`). The port read the raw stat, i.e. the trained ranks only.
//
// RV59-2: `min(6, MAX_PARTY_SIZE)` has one home (`GameCheck.portraitStride`); bg2's load page
// spelled its own `|| 6` copy after round 56 consolidated the others.
//
// RV59-3: `bg2/GUIJRNL.py:30` seeds `StartTime` with Python's floor division; the bg2 port still
// truncated it (JRN30-1 fixed `hours`, round 36 the iwd2 seed).
import assert from "node:assert/strict";
import test from "node:test";
import { GFFlags } from "@gemrb-js/formats/core/globals.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { ACT } from "../src/core/Scriptable/PCStatStruct.js";
import { canUseActionButton } from "../src/GUIScripts/ActionsWindow.js";
import { portraitStride, portraitsPerRow } from "../src/GUIScripts/GameCheck.js";
import { getGameTime, initJournalWindow } from "../src/GUIScripts/GUIJRNL.js";
import { tryAutoIdentification } from "../src/GUIScripts/InventoryCommon.js";

const rules3ed = (flag) => flag === GFFlags.RULES_3ED;

/** A pc whose raw stats and `GetSkill` answers differ, as an IWD2 character's do. */
function mkPc({ raw = {}, skills = {} } = {}) {
	return {
		getStat: (stat) => raw[stat] ?? 0,
		getBase: (stat) => raw[stat] ?? 0,
		getSkill: (stat) => skills[stat] ?? 0,
		getClassLevel: () => 0,
		inventory: { changeItemFlag: () => {} },
	};
}

test("RV59-1: IWD2's Stealth and Thieving gates ask GetSkill, not the trained ranks", () => {
	const svc = { gameType: "iwd2", hasFeature: rules3ed };
	// no ranks, but a Dex bonus the skill applies to an untrained-usable skill
	const untrainedDex = mkPc({ skills: { [IE.IE_STEALTH]: 2, [IE.IE_HIDEINSHADOWS]: 2 } });
	assert.equal(canUseActionButton(untrainedDex, ACT.STEALTH, svc), true);
	// ranks on paper, but GetSkill answers -1 for a trained-only skill without them (Actor.cpp:10413)
	const lockless = mkPc({
		raw: { [IE.IE_LOCKPICKING]: 1 },
		skills: { [IE.IE_LOCKPICKING]: -1, [IE.IE_PICKPOCKET]: 0 },
	});
	assert.equal(canUseActionButton(lockless, ACT.THIEVING, svc), false);
	// without RULES_3ED, GetPlayerStat is the plain stat (GUIScript.cpp:213–216)
	assert.equal(
		canUseActionButton(lockless, ACT.THIEVING, { gameType: "iwd2", hasFeature: () => false }),
		true,
	);
});

test("RV59-1: IWD2's identify check compares the lore *skill* (Int included) with the DC", () => {
	const svc = {
		gameType: "iwd2",
		getString: () => "",
		gs: { getVar: () => 0, hasFeature: rules3ed },
	};
	const pc = mkPc({ raw: { [IE.IE_LORE]: 2, [IE.IE_INT]: 18 }, skills: { [IE.IE_LORE]: 6 } });
	const slotItem = { ItemResRef: "RING01", Flags: 0, Usages: [0, 0, 0] };
	// InventoryCommon.py:614–616 — lore 6 >= DC 5 identifies; the raw rank 2 did not
	assert.equal(tryAutoIdentification(svc, pc, { LoreToID: 5, ItemType: 0 }, 3, slotItem), true);
});

test("RV59-1: a non-IWD2 lore read takes GetPlayerStat's signed narrowing", () => {
	const svc = { gameType: "bg2ee", getString: () => "", gs: { getVar: () => 0 } };
	// a lore an effect pushed below zero is stored 0xFFFFFFFE; GetPlayerStat answers -2
	const pc = mkPc({ raw: { [IE.IE_LORE]: 0xfffffffe } });
	const slotItem = { ItemResRef: "SW1H01", Flags: 0, Usages: [0, 0, 0] };
	assert.equal(tryAutoIdentification(svc, pc, { LoreToID: 0, ItemType: 0 }, 3, slotItem), false);
});

test("RV59-2: the portrait stride has one home, and the load page uses it", () => {
	for (const [value, want] of [
		[0, 0],
		[undefined, 0],
		[4, 4],
		[6, 6],
		[10, 6],
	]) {
		assert.equal(portraitStride(value), want, `MaxPartySize ${value}`);
	}
	assert.equal(portraitsPerRow({ getVar: () => 4 }), portraitStride(4));
});

test("RV59-3: the bg2 journal seeds StartTime with Python's floor division", () => {
	const tokens = {};
	const svc = {
		gameData: {
			loadTable: () => ({
				queryFieldSigned: (row) => (row === "STARTTIME" ? -4501 : 0),
			}),
		},
		SetToken: (name, value) => {
			tokens[name] = value;
		},
		setVar: (name, value) => {
			tokens[name] = value;
		},
		getString: () => "",
		getVar: () => 0,
	};
	const window = { getControl: () => null, assignScriptingRef: () => null };
	try {
		initJournalWindow(window, svc);
	} catch {
		// the stub window has no controls; the seed is written before any of them is touched
	}
	getGameTime(0, svc);
	// `-4501 // 4500` is -2 in Python; Math.trunc gave -1
	assert.equal(tokens.DAYANDMONTH, -2);
});

// SPDX-License-Identifier: GPL-2.0-or-later
// docs/engine/mechanics/scripting/object-selectors.md §"Identifier predicates" — the CLASS
// *_ALL column for RULES_3ED (IWD2). The page's table has two columns and only the BG one was
// pinned (object-selectors.test.js:92–111 drives the default profile). Oracle:
// core/GameScript/Objects.cpp:1244–1310 — `all_bg_classes = { 206, 204, 208, 203, 202, 207, 209,
// 205 }` and `all_iwd2_classes = { 202, 203, 204, 205, 209, 206, 207, 208 }` are the *same eight
// class groups in a different query order*, so the meaning of a query id moves with the profile.
import assert from "node:assert/strict";
import test from "node:test";
import { idClass } from "../../../packages/engine/src/core/GameScript/StatTriggerLinks.js";

/** Each query's IWD2 members (Objects.cpp:1251–1310, the `all_iwd2_classes` order). */
const IWD2 = [
	[202, ["getBardLevel"]], // classes[0]
	[203, ["getClericLevel", "getDruidLevel"]], // classes[1]
	[204, ["getDruidLevel", "getShamanLevel"]], // classes[2]
	[205, ["getFighterLevel", "getPaladinLevel", "getRangerLevel"]], // classes[3]
	[209, ["getMageLevel", "getSorcererLevel"]], // classes[4]
	[206, ["getPaladinLevel"]], // classes[5]
	[207, ["getRangerLevel"]], // classes[6]
	[208, ["getThiefLevel"]], // classes[7]
];

/** The BG member of the same query id — the one that must NOT satisfy it under RULES_3ED. */
const BG_MEMBER = [
	[202, "getMageLevel"], // BG: Mage + Sorcerer
	[203, "getFighterLevel"], // BG: Fighter + Monk
	[204, "getClericLevel"], // BG: Cleric
	[205, "getThiefLevel"], // BG: Thief
	[206, "getBardLevel"], // BG: Bard
	[207, "getPaladinLevel"], // BG: Paladin
	[208, "getDruidLevel"], // BG: Druid + Shaman
	[209, "getRangerLevel"], // BG: Ranger
];

const ALL_LEVELS = [...new Set(IWD2.flatMap(([, l]) => l))];

/** An actor holding exactly the named level accessors at 1; `third` is the RULES_3ED flag. */
function actor(levels, third) {
	const a = { third, getActiveClass: () => 1 };
	for (const method of ALL_LEVELS) a[method] = () => 0;
	for (const method of levels) a[method] = () => 1;
	return a;
}

test("under RULES_3ED every *_ALL query is satisfied by each of its IWD2 members alone", () => {
	// one member at a time: a query whose member list loses an entry must fail here
	for (const [query, levels] of IWD2) {
		for (const member of levels) {
			assert.ok(idClass(actor([member], true), query), `${member} alone must answer ${query}`);
		}
	}
});

test("the BG member of each query id does not satisfy that id under RULES_3ED", () => {
	for (const [query, method] of BG_MEMBER) {
		assert.ok(!idClass(actor([method], true), query), `${method} must not answer ${query} on IWD2`);
		// positive control: the same actor does satisfy it on the default (BG) profile
		assert.ok(idClass(actor([method], false), query), `${method} answers ${query} on BG`);
	}
});

test("a group needs a positive summed level, and a specific class reads the active class", () => {
	const empty = actor([], true);
	for (const [query] of IWD2) {
		assert.ok(!idClass(empty, query), `no levels cannot satisfy ${query}`);
	}
	// outside 202…209 the query is compared against GetActiveClass() (Objects.cpp:1256–1258)
	const active = { third: true, getActiveClass: () => 15 };
	assert.ok(idClass(active, 15));
	assert.ok(!idClass(active, 14));
	// a group query ignores the active class and sums the levels instead
	active.getMageLevel = () => 1;
	assert.ok(idClass(active, 209), "209 is Mage + Sorcerer on IWD2");
	assert.ok(!idClass(active, 202), "202 is Bard on IWD2, and no bard level is held");
});

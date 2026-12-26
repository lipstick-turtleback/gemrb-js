// SPDX-License-Identifier: GPL-2.0-or-later
// r1596 — Game::CastOnRest (Game.cpp:2027–2134, ported as core/Rest.js) pins.
// The fix this round: DirectlyCastSpell is void upstream (Scriptable.cpp:1241) and
// CastOnRest applies its healing estimate UNCONDITIONALLY (:2057–2062, :2107–2109) —
// the port previously gated the decrement on the cast's return value, which is always
// undefined, so heal-on-rest never credited healing and always reported "still injured".
// These tests pin the unconditional law plus the targeting order, the estimate clamp
// (CastOnRestHealingAmount :2014–2024), and the round-robin for non-healing rest spells.

import assert from "node:assert/strict";
import test from "node:test";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { SpecialSpell } from "../src/core/GameData.js";
import { castOnRest } from "../src/core/Rest.js";

// A minimal book: memorized[ref] = charges left; HaveSpell = charged copies exist.
const mkBook = (memorized = {}) => ({
	memorized,
	haveSpell(ref) {
		return (this.memorized[ref] ?? 0) > 0;
	},
	countSpells(ref, type) {
		return type === 0 ? (this.memorized[ref] ?? 0) : 0;
	},
	getTypes: () => 4,
});

const mkActor = (name, maxHp, hp, level, memorized = {}) => ({
	name,
	spellbook: mkBook(memorized),
	getStat: (s) => (s === IE.IE_MAXHITPOINTS ? maxHp : s === IE.IE_HITPOINTS ? hp : 0),
	getAnyActiveCasterLevel: () => level,
});

const mkGame = (pcs) => ({
	getPartySize: () => pcs.length,
	findPC: (i) => pcs[i - 1] ?? null, // 1-based, used for the injured list
	getPC: (i) => pcs[i] ?? null, // 0-based, used for casters (Game.cpp:2050/2077 GetPC(ps,true))
});

// cast spy: mimics DirectlyCastSpell(target, ref, level, keepStance, deplete=true)
// depleting one memorized charge, and records every call.
const mkCast = () => {
	const calls = [];
	const cast = (caster, target, ref, level, keepStance, deplete) => {
		calls.push({ from: caster.name, to: target.name, ref, level, keepStance, deplete });
		if (deplete) caster.spellbook.memorized[ref]--;
	};
	cast.calls = calls;
	return cast;
};

const mkData = (specials) => ({ getSpecialSpells: () => specials });

test("r1596 CastOnRest: no special spells → false (:2033–2036)", () => {
	const g = mkGame([mkActor("a", 10, 10, 1)]);
	assert.equal(castOnRest(g, mkData([]), mkCast()), false);
});

test("r1596 CastOnRest: HealAll spell casts on each caster while anyone is injured, estimate applied unconditionally (:2051–2066)", () => {
	const healer = mkActor("healer", 30, 30, 5, { SPWI999: 2 }); // 2 charges of a HealAll
	const hurt = mkActor("hurt", 20, 5, 1); // needs 15
	const g = mkGame([healer, hurt]);
	const data = mkData([
		{
			resref: "SPWI999",
			flags: SpecialSpell.Rest | SpecialSpell.HealAll,
			amount: 10,
			bonus_limit: 0,
		},
	]);
	const cast = mkCast();
	const ret = castOnRest(g, data, cast);
	// each cast heals everyone by 10: hurt needs 15 → after 1 cast needs 5, after 2 casts needs -5 (clamped by loop cond)
	assert.equal(cast.calls.length, 2, "cast until nobody is injured or charges run out");
	assert.ok(
		cast.calls.every((c) => c.from === "healer" && c.to === "healer"),
		"HealAll casts on the caster (:2057)",
	);
	assert.equal(ret, false, "everyone fully healed → no repeat");
});

test("r1596 CastOnRest: single-target healing — most potent spell on the most injured, count decrements, pop at 0 (:2069–2114)", () => {
	const caster = mkActor("c", 30, 30, 1, { SPPR101: 2 });
	const veryHurt = mkActor("v", 20, 2, 1); // needs 18
	const lessHurt = mkActor("l", 20, 15, 1); // needs 5
	const g = mkGame([caster, veryHurt, lessHurt]);
	const data = mkData([{ resref: "SPPR101", flags: SpecialSpell.Rest, amount: 8, bonus_limit: 0 }]);
	const cast = mkCast();
	const ret = castOnRest(g, data, cast);
	assert.equal(cast.calls.length, 2, "both charges spent");
	assert.ok(
		cast.calls.every((c) => c.to === "v"),
		"always the most injured (:2107 mostInjured = back after sort)",
	);
	// 18 - 8 - 8 = 2 still needed → repeat requested
	assert.equal(ret, true, "most injured still needs HP → wholeparty.back().hpneeded > 0 (:2133)");
});

test("r1596 CastOnRest: CastOnRestHealingAmount clamps the caster-level bonus (:2014–2024)", () => {
	const caster = mkActor("c", 30, 30, 10, { SPPR202: 1 }); // level 10, bonus_limit 3
	const hurt = mkActor("h", 30, 22, 1); // needs 8
	const g = mkGame([caster, hurt]);
	// amount 2 + min(level 10, bonus_limit 3) = 5 per cast → 8 - 5 = 3 still needed
	const data = mkData([{ resref: "SPPR202", flags: SpecialSpell.Rest, amount: 2, bonus_limit: 3 }]);
	const cast = mkCast();
	const ret = castOnRest(g, data, cast);
	assert.equal(cast.calls.length, 1);
	assert.equal(ret, true, "8 - 5 = 3 still needed (clamped bonus)");
	// and with bonus_limit 0 there is no level bonus at all
	const caster2 = mkActor("c", 30, 30, 10, { SPPR203: 1 });
	const hurt2 = mkActor("h", 30, 28, 1); // needs 2
	const data2 = mkData([
		{ resref: "SPPR203", flags: SpecialSpell.Rest, amount: 2, bonus_limit: 0 },
	]);
	const cast2 = mkCast();
	const ret2 = castOnRest(mkGame([caster2, hurt2]), data2, cast2);
	assert.equal(ret2, false, "2 - 2 = 0 → fully healed, no level bonus when bonus_limit == 0");
});

test("r1596 CastOnRest: healing resources sorted ascending, back() = most potent first (:2068–2069)", () => {
	const weak = mkActor("w", 30, 30, 1, { SPWI101: 5 }); // amount 3
	const strong = mkActor("s", 30, 30, 1, { SPWI909: 1 }); // amount 9
	const hurt = mkActor("h", 30, 10, 1); // needs 20
	const g = mkGame([weak, strong, hurt]);
	const data = mkData([
		{ resref: "SPWI101", flags: SpecialSpell.Rest, amount: 3, bonus_limit: 0 },
		{ resref: "SPWI909", flags: SpecialSpell.Rest, amount: 9, bonus_limit: 0 },
	]);
	const cast = mkCast();
	castOnRest(g, data, cast);
	assert.equal(
		cast.calls[0].ref,
		"SPWI909",
		"the 9-point spell is cast first (back of the ascending sort)",
	);
	assert.equal(cast.calls[1].ref, "SPWI101");
	assert.equal(cast.calls[2].ref, "SPWI101");
});

test("r1596 CastOnRest: non-healing rest spells round-robin over the party (:2116–2131)", () => {
	const buffer = mkActor("b", 30, 30, 1, { SPIN101: 4 }); // amount 0 → non-healing, 4 charges over 3 targets
	const a = mkActor("a", 20, 20, 1); // needs 0 — least injured first after sort
	const b2 = mkActor("b2", 20, 18, 1); // needs 2
	const g = mkGame([buffer, a, b2]);
	const data = mkData([{ resref: "SPIN101", flags: SpecialSpell.Rest, amount: 0, bonus_limit: 0 }]);
	const cast = mkCast();
	const ret = castOnRest(g, data, cast);
	assert.equal(cast.calls.length, 4, "all 4 charges cast");
	// targets sorted ascending by needed (stable): buffer(0), a(0), b2(2) — party order among equals
	const order = cast.calls.map((c) => c.to);
	assert.deepEqual(order, ["b", "a", "b2", "b"], "spelltarget++ wraps at party size (:2127–2130)");
	assert.equal(ret, true, "non-healing spells don't change hpneeded → still injured");
});

test("r1596 Game.castOnRest delegates to the CastOnRest port via the castRestSpell service (Game.js:793–798)", async () => {
	const { Game } = await import("../src/core/Game.js");
	const g = new Game({
		gameData: mkData([{ resref: "SPPR101", flags: SpecialSpell.Rest, amount: 8, bonus_limit: 0 }]),
		castRestSpell: (caster, target, ref, level, keepStance, deplete) => {
			g._casts.push([caster.name, target.name, ref, deplete]);
			if (deplete) caster.spellbook.memorized[ref]--;
		},
	});
	g._casts = [];
	g.getPartySize = () => 2;
	g.findPC = (i) => [caster, hurt][i - 1] ?? null;
	g.getPC = (i) => [caster, hurt][i] ?? null;
	const caster = mkActor("c", 30, 30, 1, { SPPR101: 1 });
	const hurt = mkActor("h", 20, 10, 1); // needs 10
	const ret = g.castOnRest();
	assert.equal(ret, true, "10 - 8 = 2 still needed");
	assert.deepEqual(
		g._casts,
		[["c", "h", "SPPR101", true]],
		"delegated with (caster, target, ref, 0, true, true)",
	);
});

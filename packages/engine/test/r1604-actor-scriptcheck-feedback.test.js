// SPDX-License-Identifier: GPL-2.0-or-later
// r1604 — two Actor methods audited 1:1 and pinned (both were only audit-verified
// before, no unit test):
//   - ForceScriptCheck (Actor.cpp:8390–8400): first call seeds
//     lastScriptCheck = Ticks, then it must advance 3 ticks ahead of Ticks
//     before firing true (and resetting to Ticks).
//   - DisplayCombatFeedback (Actor.cpp:4583–4680): zero damage+resist short-
//     circuit, in-dialog skip, ONSCREEN_TEXT party-red "Damage N" overhead
//     (cpp:4635–4641), detailed resisted<0 → DamageDetail3, DR_IMMUNE with a
//     damager → immunity path, hit sound always played at the end.

import assert from "node:assert/strict";
import test from "node:test";
import { GFFlags } from "@gemrb-js/formats/core/globals.js";
import { ieStrRef } from "@gemrb-js/formats/core/ie_types.js";
import { ScriptableType } from "../src/core/Core.js";
import { FT, GUIColors } from "../src/core/DisplayMessage.js";
import { Actor, DR_IMMUNE } from "../src/core/Scriptable/Actor.js";
import { HCStrings } from "../src/includes/strrefs.js";

const mkActor = (svc = {}) => {
	const a = new Actor({ hasPCStats: true });
	const calls = { overhead: [], constStr: [], strName: [], hitSounds: 0 };
	a.services = {
		gameControl: { inDialog: () => false },
		hasStringReference: () => false,
		damageInfo: () => new Map(),
		getTokenDictionary: () => new Map(),
		hasFeedback: () => false,
		hasFeature: () => false,
		getString: (ref) => (ref === ieStrRef.DAMAGE ? "Damage" : `str${ref}`),
		getHCString: (ref) => `hc${ref}`,
		displaymsg: {
			displayConstantStringName: (ref, color, who) => calls.constStr.push([ref, color, who]),
			displayStringName: (msg, color, who) => calls.strName.push([msg, color, who]),
			getColor: (c) => c,
		},
		getResDataINI: () => null,
		...svc,
	};
	a.overHead = { setText: (...args) => calls.overhead.push(args) };
	a.playHitSound = () => calls.hitSounds++;
	a._calls = calls;
	return a;
};

test("r1604 ForceScriptCheck (Actor.cpp:8390–8400): fires only when lastScriptCheck runs 3 ahead of Ticks", () => {
	const a = mkActor();
	a.Ticks = 100;
	assert.equal(a.forceScriptCheck(), false, "first call seeds at Ticks, 1 ahead");
	assert.equal(a.Timers.lastScriptCheck, 101);
	assert.equal(a.forceScriptCheck(), false, "2 ahead");
	assert.equal(a.forceScriptCheck(), true, "3 ahead → fires and resets");
	assert.equal(a.Timers.lastScriptCheck, 100, "reset to Ticks");
	// pre-seeded counter far ahead of Ticks: (1001 - 5) >>> 0 = 996 ≥ 3 → fires
	// (C++ unsigned tick_t arithmetic, Actor.cpp:10631)
	const b = mkActor();
	b.Ticks = 5;
	b.Timers.lastScriptCheck = 1000;
	assert.equal(b.forceScriptCheck(), true, "unsigned diff 996 ≥ 3 → fires");
	assert.equal(b.Timers.lastScriptCheck, 5, "reset to Ticks");
});

test("r1604 DisplayCombatFeedback: zero damage+resist shortcircuit and in-dialog skip (Actor.cpp:4585–4591)", () => {
	const a = mkActor();
	a.displayCombatFeedback(0, 0, 0, null);
	assert.equal(a._calls.overhead.length + a._calls.constStr.length + a._calls.strName.length, 0);
	assert.equal(a._calls.hitSounds, 0, "shortcircuit returns before the hit sound");
	const b = mkActor({ gameControl: { inDialog: () => true } });
	b.displayCombatFeedback(5, 0, 0, null);
	assert.equal(b._calls.overhead.length + b._calls.constStr.length + b._calls.strName.length, 0);
	assert.equal(b._calls.hitSounds, 0, "dialog skip returns before the hit sound");
});

test("r1604 DisplayCombatFeedback: ONSCREEN_TEXT party member gets red overhead 'Damage N' (Actor.cpp:4635–4641)", () => {
	const a = mkActor({
		hasFeedback: (f) => f === FT.STATES,
		hasFeature: (f) => f === GFFlags.ONSCREEN_TEXT,
	});
	a.InParty = 3;
	a.displayCombatFeedback(5, 0, 0, null);
	assert.equal(a._calls.overhead.length, 1);
	const [text, , , color] = a._calls.overhead[0];
	assert.equal(text, "Damage 5");
	assert.equal(color, GUIColors.RED, "party → red (cpp:4635–4641)");
	assert.equal(a._calls.hitSounds, 1, "hit sound plays at the end (cpp:4678)");
	// non-party: white
	const b = mkActor({
		hasFeedback: (f) => f === FT.STATES,
		hasFeature: (f) => f === GFFlags.ONSCREEN_TEXT,
	});
	b.InParty = 0;
	b.displayCombatFeedback(7, 0, 0, null);
	assert.equal(b._calls.overhead[0][3], GUIColors.WHITE);
});

test("r1604 DisplayCombatFeedback: detailed resisted<0 → DamageDetail3 with RESISTED token (Actor.cpp:4607–4633)", () => {
	const tokens = new Map();
	const a = mkActor({
		hasStringReference: (ref) => ref === HCStrings.DamageDetail1,
		damageInfo: () => new Map([[0, { strref: 777 }]]),
		getString: (ref) => (ref === 777 ? "Slashing" : `str${ref}`),
		getTokenDictionary: () => tokens,
		hasFeedback: (f) => f === FT.STATES,
	});
	const damager = {
		Type: ScriptableType.ST_ACTOR,
		getName: () => "Hitter",
		getScriptName: () => "HIT",
	};
	a.displayCombatFeedback(9, -2, 0, damager);
	assert.equal(a._calls.constStr.length, 1);
	assert.equal(a._calls.constStr[0][0], HCStrings.DamageDetail3, "resisted < 0 → Detail3");
	assert.equal(tokens.get("TYPE"), "Slashing");
	assert.equal(tokens.get("DAMAGER"), "Hitter");
	assert.ok(tokens.has("AMOUNT") && tokens.has("RESISTED"), "tokens set");
});

test("r1604 DisplayCombatFeedback: DR_IMMUNE with damager → immunity path, no damage text (Actor.cpp:4658–4676)", () => {
	const a = mkActor({
		hasStringReference: () => false,
		hasFeedback: (f) => f === FT.STATES,
	});
	const damager = {
		Type: ScriptableType.ST_ACTOR,
		getName: () => "Hitter",
		getScriptName: () => "HIT",
	};
	a.displayCombatFeedback(0, DR_IMMUNE, 0, damager);
	assert.equal(
		a._calls.overhead.length + a._calls.strName.length,
		0,
		"no damage overhead for immunity",
	);
	assert.equal(a._calls.constStr.length, 0, "not detailed and no DamageImmunity strref → nothing");
	assert.equal(a._calls.hitSounds, 1);
	// DR_IMMUNE without a damager → only the log line, still hit sound
	const b = mkActor({ hasFeedback: (f) => f === FT.STATES });
	b.displayCombatFeedback(0, DR_IMMUNE, 0, null);
	assert.equal(b._calls.constStr.length + b._calls.strName.length + b._calls.overhead.length, 0);
	assert.equal(b._calls.hitSounds, 1);
	// detailed immunity with a damager → DamageImmunity constant string (cpp:4663–4668)
	const c = mkActor({
		hasStringReference: (ref) => ref === HCStrings.DamageDetail1,
		damageInfo: () => new Map([[0, { strref: 777 }]]),
		getString: () => "Slashing",
		hasFeedback: (f) => f === FT.STATES,
	});
	c.displayCombatFeedback(0, DR_IMMUNE, 0, damager);
	assert.equal(c._calls.constStr.length, 1);
	assert.equal(
		c._calls.constStr[0][0],
		HCStrings.DamageImmunity,
		"detailed immunity → DamageImmunity strref",
	);
});

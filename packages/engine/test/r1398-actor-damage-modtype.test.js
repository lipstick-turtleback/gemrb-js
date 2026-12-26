// r1398 — Actor::Damage's modtype switch was unported (Actor.cpp:4316–4336): the
// port's damage() took `_modType` and ignored it, so fx_damage's ABSOLUTE/PERCENT
// modtypes applied raw damage. Now mirrored: ADDITIVE adds the hitter's
// DamageVsCreature bonus, ABSOLUTE sets HP to the given value (base HP - damage),
// PERCENT is maxHP*dmg/100 with the ieDword product wrap (r1389 law), and any other
// modtype logs ERROR "Invalid damage modifier type!" and returns 0.
// Also in this round: CheckPuppet's "Unknown puppet type" (:2662) and SetAnimationID's
// "Missing animation for" (:377) / movement-rate (:427) / real-colored (:369) logs.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	setMainLogLevel,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { Actor, MOD_TYPE } from "../src/core/Scriptable/Actor.js";

function capture(fn) {
	const lines = [];
	toggleLogging(true);
	addLogWriter({
		writeLogMessage(m) {
			const levelName = Object.keys(LogLevel).find((k) => LogLevel[k] === m.level) ?? m.level;
			lines.push(typeof m === "string" ? m : `${levelName} [${m.owner ?? ""}] ${m.message ?? ""}`);
		},
		flush() {},
	});
	const previous = getMainLogLevel();
	setMainLogLevel(LogLevel.INTERNAL);
	try {
		return { lines, result: fn() };
	} finally {
		setMainLogLevel(previous);
	}
}

function mkTarget(hp, maxHp) {
	const t = new Actor({});
	t.maximumValues[IE.IE_HITPOINTS] = 0; // lift the clamp to observe raw HP
	t.BaseStats[IE.IE_HITPOINTS] = hp; // getBase reads BaseStats
	t.Modified[IE.IE_HITPOINTS] = hp;
	t.Modified[IE.IE_MAXHITPOINTS] = maxHp;
	t.Modified[IE.IE_EA] = 30; // below EA_GOODCUTOFF: no difficulty mod (and none configured)
	return t;
}

test("r1398 Damage MOD_TYPE.PERCENT: maxHP*dmg/100 with ieDword product wrap (Actor.cpp:4329)", () => {
	const t = mkTarget(200, 200);
	const ret = t.damage(50, 0, null, MOD_TYPE.PERCENT);
	assert.equal(ret, 100, "trunc(200*50/100)");
	assert.equal(t.Modified[IE.IE_HITPOINTS], 100, "HP 200 - 100");

	// wrap: maxHP 0x40000000 * 8 = 2^33 -> >>>0 = 0 -> zero damage
	const w = mkTarget(500, 0x40000000);
	const retW = w.damage(8, 0, null, MOD_TYPE.PERCENT);
	assert.equal(retW, 0, "product wraps mod 2^32 before /100");
	assert.equal(w.Modified[IE.IE_HITPOINTS], 500);
});

test("r1398 Damage MOD_TYPE.ABSOLUTE sets HP to the given value (Actor.cpp:4328)", () => {
	const t = mkTarget(80, 80);
	const ret = t.damage(10, 0, null, MOD_TYPE.ABSOLUTE);
	assert.equal(ret, 70, "damage = baseHP - 10");
	assert.equal(t.Modified[IE.IE_HITPOINTS], 10, "HP ends at the absolute value");
});

test("r1398 Damage invalid modtype logs ERROR and returns 0 (Actor.cpp:4331–4334)", () => {
	const t = mkTarget(50, 50);
	const { lines, result } = capture(() => t.damage(10, 0, null, 7));
	assert.equal(result, 0);
	assert.equal(t.Modified[IE.IE_HITPOINTS], 50, "no HP change");
	assert.ok(
		lines.some((l) => l.startsWith("ERROR [Actor]") && l.includes("Invalid damage modifier type!")),
		`got: ${JSON.stringify(lines)}`,
	);
});

test("r1398 Damage MOD_TYPE.ADDITIVE without hitter is unchanged (Actor.cpp:4323)", () => {
	const t = mkTarget(100, 100);
	const ret = t.damage(30, 0, null, MOD_TYPE.ADDITIVE);
	assert.equal(ret, 30);
	assert.equal(t.Modified[IE.IE_HITPOINTS], 70);
});

test("r1398 CheckPuppet: unknown type logs 'Unknown puppet type' (Actor.cpp:2662)", () => {
	const a = new Actor({});
	const puppet = new Actor({});
	const { lines } = capture(() => a.checkPuppet(puppet, 99));
	assert.ok(
		lines.some((l) => l.startsWith("ERROR [Actor]") && l.includes("Unknown puppet type: 99!")),
		`got: ${JSON.stringify(lines)}`,
	);
	// known types stay silent; 3 is a simulacrum (port addition, upstream logs it each refresh)
	const ok = capture(() => {
		a.checkPuppet(puppet, 1);
		a.checkPuppet(puppet, 3);
	});
	assert.ok(!ok.lines.some((l) => l.includes("Unknown puppet type")));
});

test("r1398 SetAnimationID: missing animation logs ERROR (Actor.cpp:377)", () => {
	const a = new Actor({ createCharAnimations: () => null });
	const { lines } = capture(() => a.setAnimationID(0x1234));
	assert.equal(a.anims, null);
	assert.ok(
		lines.some((l) => l.startsWith("ERROR [Actor]") && l.includes("Missing animation for")),
		`got: ${JSON.stringify(lines)}`,
	);
});

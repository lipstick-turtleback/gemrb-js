// r1408 — rule-12: five more upstream logs restored after a scanner pass
// (grb-tmp/log-diff3.mjs + fragment grep):
//  - ProjectileServer::PrepareSymbols: WARNING "Too high projectilenumber"
//    (ProjectileServer.cpp:203–206); AddSymbols' identical guard stays silent
//    upstream (:220–222) and here.
//  - Projectile::Payload: WARNING "Payload: Caster not found, using target!"
//    (Projectile.cpp:457–460) — the owner fallback was silent.
//  - DisplayMessage::StrRefs::LoadTable: ERROR "Unable to initialize
//    DisplayMessage::StrRefs" (DisplayMessage.cpp:56) on a missing table.
//  - GSUtils displayStringCoreVC non-actor: ERROR message aligned to upstream
//    "Verbal constant not supported for non actors!" (GSUtils.cpp:448).
//  - ModifyDamage / Item::GetDamageOpcodesDetails: ERROR "Unhandled
//    damagetype: {}" (Actor.cpp:7821 owner "ModifyDamage", Item.cpp:276 owner
//    "Combat") — both were comment-only notes.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { Item } from "@gemrb-js/formats/core/Item.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	setMainLogLevel,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { StrRefs } from "../src/core/DisplayMessage.js";
import { displayStringCoreVC } from "../src/core/GameScript/GSUtils.js";
import { Projectile } from "../src/core/Projectile.js";
import { ProjectileServer } from "../src/core/ProjectileServer.js";
import { Actor } from "../src/index.js";

function capture(fn) {
	const lines = [];
	toggleLogging(true);
	addLogWriter({
		writeLogMessage(m) {
			const levelName = Object.keys(LogLevel).find((k) => LogLevel[k] === m.level) ?? m.level;
			lines.push(`${levelName} [${m.owner ?? ""}] ${m.message ?? ""}`);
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

test("r1408 ProjectileServer::PrepareSymbols logs Too high projectilenumber; AddSymbols stays silent (ProjectileServer.cpp:204 vs :220)", () => {
	const sym = {
		getSize: () => 2,
		getValueIndex: (i) => (i === 1 ? 0x2000 : 0),
		getStringIndex: (i) => (i === 1 ? "TOOHIGH" : "PRO0"),
	};
	const ps = new ProjectileServer({ loadSymbol: () => null });
	const { lines, result } = capture(() => ps.prepareSymbols(sym));
	assert.equal(result, 0, "the too-high entry is ignored for the count");
	assert.ok(
		lines.some(
			(l) => l.startsWith("WARNING [ProjectileServer]") && l.includes("Too high projectilenumber"),
		),
		`got: ${JSON.stringify(lines)}`,
	);
	const second = capture(() => ps.addSymbols(sym));
	assert.ok(
		!second.lines.some((l) => l.includes("Too high projectilenumber")),
		`AddSymbols must stay silent like upstream :220: ${JSON.stringify(second.lines)}`,
	);
});

test("r1408 Projectile::Payload logs Caster not found when the owner falls back to the target (Projectile.cpp:458)", () => {
	const p = new Projectile();
	const target = { touchAttack: () => true };
	p.area = {
		getActorByGlobalID: () => target,
		getScriptableByGlobalID: () => null, // caster missing
	};
	p.services = {};
	p.Caster = 123;
	p.Target = 0;
	p.FakeTarget = 0;
	p.successSpell = "";
	p.failureSpell = "";
	p.effects = { services: {}, setOwner() {} };
	p.failedIDS = () => false;
	p.processEffects = () => {};
	const { lines } = capture(() => p.payload());
	assert.ok(
		lines.some(
			(l) =>
				l.startsWith("WARNING [Projectile]") &&
				l.includes("Payload: Caster not found, using target!"),
		),
		`got: ${JSON.stringify(lines)}`,
	);
});

test("r1408 StrRefs.loadTable logs the StrRefs init ERROR when the table is missing (DisplayMessage.cpp:56)", () => {
	const srefs = new StrRefs();
	const { lines, result } = capture(() => srefs.loadTable("strings", () => null));
	assert.equal(result, false);
	assert.ok(
		lines.some(
			(l) =>
				l.startsWith("ERROR [DisplayMessage]") &&
				l.includes("Unable to initialize DisplayMessage::StrRefs"),
		),
		`got: ${JSON.stringify(lines)}`,
	);
});

test("r1408 displayStringCoreVC on a non-actor logs the upstream verbal-constant ERROR (GSUtils.cpp:448)", () => {
	const sender = {
		Type: 1, // not ST_ACTOR (0)
		getCurrentArea: () => ({}),
		getScriptName: () => "TRAP1",
	};
	const { lines } = capture(() => displayStringCoreVC(sender, 1));
	assert.ok(
		lines.some(
			(l) =>
				l.startsWith("ERROR [GameScript]") &&
				l.includes("Verbal constant not supported for non actors!"),
		),
		`got: ${JSON.stringify(lines)}`,
	);
});

test("r1408 ModifyDamage logs Unhandled damagetype for an unknown type (Actor.cpp:7821)", () => {
	const actor = new Actor({ damageInfo: () => new Map() });
	const { lines, result } = capture(() => actor.handleDamageTypeMods(0x9999, null, 10));
	assert.deepEqual(result, { damage: 10, resisted: 0 });
	assert.ok(
		lines.some(
			(l) => l.startsWith("ERROR [ModifyDamage]") && l.includes("Unhandled damagetype: 39321"),
		),
		`got: ${JSON.stringify(lines)}`,
	);
});

test("r1408 Item::GetDamageOpcodesDetails logs Unhandled damagetype (Item.cpp:276)", () => {
	const item = new Item();
	const header = {
		features: [
			{
				Opcode: 12,
				Parameter2: 0x1234 << 16,
				DiceThrown: 1,
				DiceSides: 6,
				DiceBonus: 0,
				ProbabilityRangeMin: 0,
				ProbabilityRangeMax: 100,
			},
		],
	};
	const { lines, result } = capture(() =>
		item.getDamageOpcodesDetails(header, { resolveEffect: () => 12, damageInfo: () => new Map() }),
	);
	assert.deepEqual(result, [], "unknown damagetype yields no detail row");
	assert.ok(
		lines.some((l) => l.startsWith("ERROR [Combat]") && l.includes("Unhandled damagetype: 4660")),
		`got: ${JSON.stringify(lines)}`,
	);
});

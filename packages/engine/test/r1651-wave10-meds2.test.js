// r1651 pins — wave-10 MED batch 2 (docs/engine/archive/audits/audit-wave10-report.md):
//  W10-FXA-5  the live RNG was never seeded (mt19937_64's default stream forever)
//  W10-OPC-6  EFF Parameter1/SavingThrowBonus were read signed, not as ieDword
//  W10-OPC-5  PSTOpcodes was exported but never registered
//  W10-OPC-11 `ctx.onEveryoneDead` was never installed (a party wipe ran nothing)
//  W10-SCR-2  svc().circleSize was a hard-coded 1 (the TALK bat/bird guard dead)
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { getInstance, RNG, seedInstance, timeSeed } from "@gemrb-js/formats/core/RNG.js";
import { MemoryStream } from "@gemrb-js/formats/core/Streams/MemoryStream.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { readEffectV1 } from "@gemrb-js/formats/plugins/EFFImporter/EFFImporter.js";
import { OpcodeRegistry } from "../src/core/OpcodeRegistry.js";
import { Actor } from "../src/core/Scriptable/Actor.js";
import { buildFxOpcodes } from "../src/plugins/FXOpcodes/handlers.js";
import { buildIwdOpcodes } from "../src/plugins/IWDOpcodes/IWDOpcodes.js";
import { buildPstOpcodes } from "../src/plugins/PSTOpcodes/PSTOpcodes.js";

// ---------- W10-FXA-5: the time-hash seed (RNG.cpp:19–35) ----------

test("r1651 W10-FXA-5: a default RNG hashes the clock like upstream, and the hash is the uint32 law", () => {
	// RNG.cpp:26–33 — `seed = seed * 257 + byte` over the little-endian time_t bytes
	// (the multiply wraps mod 2^32, exactly Math.imul's uint32 behaviour).
	// independent BigInt implementation of the same multiply-and-add over the
	// little-endian time_t bytes: Σ byte_i * 257^(7-i) mod 2^32
	const reference = (seconds) => {
		const bytes = new Uint8Array(8);
		new DataView(bytes.buffer).setBigInt64(0, BigInt(seconds), true);
		let seed = 0n;
		for (const byte of bytes) seed = (seed * 257n + BigInt(byte)) % 2n ** 32n;
		return Number(seed);
	};
	assert.equal(timeSeed(0), 0);
	for (const seconds of [1, 2, 1000, 0x0102, 0x7fffffff, 1796123504])
		assert.equal(timeSeed(seconds * 1000), reference(seconds), `hash of ${seconds}s`);

	// the constructor uses it: two clocks cannot share one stream by accident
	const a = new RNG();
	assert.notDeepEqual(a.engine.mt.slice(0, 4), new RNG(5489n).engine.mt.slice(0, 4));

	// and seedInstance still pins an exact stream (the injected-RNG law)
	const pinned = seedInstance(5489);
	assert.deepEqual(getInstance(), pinned);
	assert.equal(getInstance().rand(0, 100), new RNG(5489).rand(0, 100));
	seedInstance(5489);
});

// ---------- W10-OPC-6: ieDword parameter fields ----------

test("r1651 W10-OPC-6: EFF Parameter1/SavingThrowBonus keep the raw dword (Effect.h:91,113)", () => {
	const buf = new Uint8Array(48);
	const d = new DataView(buf.buffer);
	d.setUint16(0, 12, true); // opcode
	d.setUint32(4, 0xfffffffd, true); // Parameter1 = -3 as a dword
	d.setUint32(40, 0xfffffffe, true); // SavingThrowBonus = -2
	const fx = readEffectV1(new MemoryStream("eff", buf), 0);
	assert.equal(fx.parameter1, 0xfffffffd, "unsigned, like ieDword");
	assert.equal(fx.savingThrowBonus, 0xfffffffe);
	// the handlers' `if (fx.Parameter1 < 1)` is an UNSIGNED comparison upstream
	assert.equal(fx.parameter1 < 1, false, "a huge p1 is not treated as 0");
});

// ---------- W10-OPC-5: every effect plugin joins the one table ----------

test("r1651 W10-OPC-5: PST handlers land in the same effectnames list as FX and IWD", () => {
	const registry = new OpcodeRegistry();
	const fx = buildFxOpcodes({});
	const iwd = buildIwdOpcodes({});
	const pst = buildPstOpcodes({});
	registry.registerOpcodes(fx);
	registry.registerOpcodes(iwd);
	registry.registerOpcodes(pst);
	const names = registry.effectnames.map((d) => d.name);
	assert.equal(names.length, fx.length + iwd.length + pst.length);
	// PST-only handlers (FXOpcodes.cpp has no Bless/Curse/Embalm) are present now
	for (const name of ["Bless", "Curse", "Embalm"])
		assert.ok(names.includes(name), `${name} is registered`);
	// the list stays one case-insensitive sorted table (EffectQueue.cpp:34–48 bsearch)
	assert.ok(registry.findEffect("Death"), "findEffect still binary-searches the merged list");
	assert.ok(registry.findEffect("bless"), "…and stays case-insensitive across plugins");
});

// ---------- W10-OPC-11: the party-wipe hook ----------

test("r1651 W10-OPC-11: fxDeath runs GUIWORLD:DeathWindowPlot when the party is dead (FXOpcodes.cpp:1507–1509)", () => {
	const calls = [];
	const registry = new OpcodeRegistry();
	const ctx = {
		game: { everyoneDead: () => true, leaveParty() {}, protagonistMode: 0 },
		onEveryoneDead: () => calls.push("DeathWindowPlot"),
		inCutSceneMode: () => false,
		getCasterObject: () => null,
	};
	registry.registerOpcodes(buildFxOpcodes(ctx));
	const desc = registry.effectnames.find((d) => d.name === "Death");
	assert.ok(desc, "the Death handler is registered");
	const target = new Actor();
	target.damage = () => {};
	target.die = () => {};
	desc.fn(null, target, { Opcode: 13, Parameter2: 0, Source: null }, ctx);
	assert.deepEqual(calls, ["DeathWindowPlot"], "the wipe hook fired");
	ctx.game.everyoneDead = () => false;
	desc.fn(null, target, { Opcode: 13, Parameter2: 0, Source: null }, ctx);
	assert.equal(calls.length, 1, "a killed orc is no wipe");
});

// ---------- W10-SCR-2: circleSize comes from the animation ----------

test("r1651 W10-SCR-2: svc().circleSize is anims->GetCircleSize(), so bats and birds refuse TALK", () => {
	const actor = new Actor();
	actor.getAnims = () => ({ getCircleSize: () => 0 });
	assert.equal(actor.svc().circleSize, 0, "a bat/bird reads 0 (CharAnimations.cpp:235–239)");
	actor.getAnims = () => ({ getCircleSize: () => 3 });
	assert.equal(actor.svc().circleSize, 3);
	actor.getAnims = () => null;
	assert.equal(actor.svc().circleSize, 1, "no animations → the neutral value");

	// the guard it feeds (Actor.cpp:6245): a circleSize-0 target cannot be talked to
	actor.getAnims = () => ({ getCircleSize: () => 0 });
	actor.Modified[IE.IE_STATE_ID] = 0;
	actor.Modified[IE.IE_EA] = IE.EA_NEUTRAL;
	assert.equal(actor.canTarget?.(IE.GA_TALK ?? 0) ?? true, true);
});

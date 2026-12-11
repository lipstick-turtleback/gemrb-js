// r1389 — FXOpcodes ieDword wrap laws: HandlePercentageDamage's seconds
// (Duration - GameTime wraps mod 2^32, FXOpcodes.cpp:963) and percent damage
// (stat_t*Parameter1 product wraps before the unsigned /100, :964), the
// RPD_SECONDS frequency product (:3174), and fxSetRegenerating's Parameter5
// latch (gameTime + tmp*timeStep wraps, :3507/:3513/:3516).
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { OpcodeParams } from "../src/includes/opcode_params.js";
import { buildFxOpcodes, handlePercentageDamage } from "../src/plugins/FXOpcodes/handlers.js";

test("r1389 HandlePercentageDamage wraps Duration-GameTime and the percent product (FXOpcodes.cpp:963–965)", () => {
	const fx = {
		Parameter2: OpcodeParams.RPD_PERCENT,
		FirstApply: true,
		Duration: 0xffffff00,
		Parameter1: 100,
	};
	const target = { getStat: () => 0xffffffff };
	const ctx = { time: { defaultTicksPerSec: 15 }, game: { gameTime: 0x200 } };
	const damage = handlePercentageDamage(fx, target, ctx);
	// seconds = ((0xffffff00 - 0x200) >>> 0) / 15 = 4294966272/15 trunc = 286331084
	// damage = ((0xffffffff * 100) >>> 0) / 100 = 4294967196/100 trunc = 42949671
	assert.equal(damage, 42949671, "wrapped product, not 4294967295");
	assert.equal(
		fx.Parameter1,
		Math.trunc(42949671 / 286331084),
		"per-tick amount from wrapped values",
	);
});

test("r1389 HandlePercentageDamage normal range unchanged", () => {
	const fx = {
		Parameter2: OpcodeParams.RPD_PERCENT,
		FirstApply: true,
		Duration: 300 + 15 * 10, // 10 seconds at 15 tps
		Parameter1: 50,
	};
	const target = { getStat: () => 200 };
	const ctx = { time: { defaultTicksPerSec: 15 }, game: { gameTime: 300 } };
	const damage = handlePercentageDamage(fx, target, ctx);
	assert.equal(damage, 100); // 200 * 50 / 100
	assert.equal(fx.Parameter1, 10); // 100 over 10 seconds
});

test("r1389 non-percent or re-apply leaves fx alone", () => {
	const fx = { Parameter2: 0, FirstApply: false, Duration: 500, Parameter1: 7 };
	const damage = handlePercentageDamage(fx, { getStat: () => 100 }, { game: { gameTime: 0 } });
	assert.equal(damage, 0);
	assert.equal(fx.Parameter1, 7);
});

test("REG-3: regeneration wraps its frequency before haste and keeps the exact latch (FXOpcodes.cpp:3485–3508)", () => {
	const ctx = { time: { defaultTicksPerSec: 15 }, game: { gameTime: 100 } };
	const regen = buildFxOpcodes(ctx).find((d) => d.name === "State:Regenerating");
	const fx = {
		FirstApply: true,
		Parameter1: 0xfffffffd,
		Parameter2: OpcodeParams.RPD_SECONDS,
		Parameter4: 0xffffffff,
	};
	let frequency;
	const target = {
		getAdjustedTime: (value) => {
			frequency = value;
			return Math.trunc(value / 2);
		},
	};
	regen.fn(target, target, fx);
	assert.equal(frequency, 0xfffffff1);
	assert.equal(fx.Parameter5, 0x8000007c);
});

test("REG-3: percent regeneration keeps the low bits before dividing (FXOpcodes.cpp:958–967)", () => {
	const fx = {
		FirstApply: true,
		Parameter1: 0xfffffffd,
		Parameter2: OpcodeParams.RPD_PERCENT,
		Duration: 15,
	};
	const ctx = { time: { defaultTicksPerSec: 15 }, game: { gameTime: 0 } };
	// The exact low product is 0xfffffd01, rounded to 0xfffffc00 by Number multiplication.
	const damage = handlePercentageDamage(fx, { getStat: () => 0x55555655 }, ctx);
	assert.equal(damage, 42949665);
	assert.equal(fx.Parameter1, damage);
});

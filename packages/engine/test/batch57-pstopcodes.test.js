// Batch 57 PSTOpcodes stage 1 (round 433): fx_bless (82), fx_curse (cb),
// fx_embalm (ce) — the PST-specific effect opcodes riding the Actor state/stat
// engine. Non-cumulative state gates, save-throw subtraction, embalm healing.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { buildPstOpcodes, FX_DURATION, FX_RESULT, IE } from "../src/index.js";

// A minimal Actor-like target with the state/stat/combat surface the handlers use.
const mkTarget = () => {
	const stats = {
		[IE.IE_STATE_ID]: 0,
		[IE.IE_SAVEVSDEATH]: 10,
		[IE.IE_MAXHITPOINTS]: 20,
		[IE.IE_HITPOINTS]: 20,
	};
	const bases = { [IE.IE_HITPOINTS]: 20 };
	return {
		stats,
		bases,
		toHitArgs: null,
		acArgs: null,
		colorMod: null,
		stateGet(mod) {
			return stats[IE.IE_STATE_ID] & mod;
		},
		stateSet(mod) {
			stats[IE.IE_STATE_ID] |= mod;
		},
		getStat(s) {
			return stats[s] ?? 0;
		},
		setStat(s, v) {
			stats[s] = v;
		},
		getBase(s) {
			return bases[s] ?? 0;
		},
		setBase(s, v) {
			bases[s] = v;
		},
		setColorMod(...args) {
			this.colorMod = args;
		},
		ToHit: {
			HandleFxBonus(mod, perm) {
				this.args = [mod, perm];
			},
		},
		AC: {
			HandleFxBonus(mod, perm) {
				this.args = [mod, perm];
			},
		},
	};
};
const getDesc = (name) => buildPstOpcodes().find((d) => d.name === name);
const mkFx = (p1 = 2, p2 = 0) => ({
	Parameter1: p1,
	Parameter2: p2,
	CasterLevel: 3,
	TimingMode: FX_DURATION.INSTANT_PERMANENT,
});

test("PST opcode registration (PSTOpcodes.cpp:53–)", () => {
	const descs = buildPstOpcodes();
	assert.equal(descs.find((d) => d.name === "Bless").opcode, 0x82);
	assert.equal(descs.find((d) => d.name === "Curse").opcode, 0xcb);
	assert.equal(descs.find((d) => d.name === "Embalm").opcode, 0xce);
});

test("fx_bless sets state + subtracts saves (PSTOpcodes.cpp:1027–1048)", () => {
	const t = mkTarget();
	const res = getDesc("Bless").fn(null, t, mkFx(2));
	assert.equal(res, FX_RESULT.APPLIED);
	assert.ok(t.stateGet(IE.STATE_BLESS));
	assert.equal(t.getStat(IE.IE_SAVEVSDEATH), 8, "10 - 2");
	assert.deepEqual(t.ToHit.args, [-2, true]);
	assert.ok(t.colorMod, "SetColorMod called");
	// non-cumulative
	assert.equal(getDesc("Bless").fn(null, t, mkFx(2)), FX_RESULT.NOT_APPLIED);
});

test("fx_curse sets state + subtracts saves (PSTOpcodes.cpp:1050–1071)", () => {
	const t = mkTarget();
	const res = getDesc("Curse").fn(null, t, mkFx(1));
	assert.equal(res, FX_RESULT.APPLIED);
	assert.ok(t.stateGet(IE.STATE_PST_CURSE));
	assert.equal(t.getStat(IE.IE_SAVEVSDEATH), 9);
	assert.equal(getDesc("Curse").fn(null, t, mkFx(1)), FX_RESULT.NOT_APPLIED);
});

test("fx_embalm heals + AC bonus (PSTOpcodes.cpp:1119–1141)", () => {
	const t = mkTarget();
	const fx = mkFx(0, 1); // Parameter1=0, Parameter2=1 → CasterLevel*2
	const res = getDesc("Embalm").fn(null, t, fx);
	assert.equal(res, FX_RESULT.APPLIED);
	assert.equal(fx.Parameter1, 6, "CasterLevel 3 * 2");
	assert.equal(t.getStat(IE.IE_MAXHITPOINTS), 26);
	assert.equal(t.getBase(IE.IE_HITPOINTS), 26);
	assert.deepEqual(t.AC.args, [2, true], "Parameter2 → AC bonus 2");
	assert.equal(getDesc("Embalm").fn(null, t, mkFx(0, 1)), FX_RESULT.NOT_APPLIED);
});

test("fx_embalm rolls when no Parameter2 (PSTOpcodes.cpp:1127–1131)", () => {
	const t = mkTarget();
	const fx = mkFx(0, 0);
	getDesc("Embalm").fn(null, t, fx);
	assert.equal(fx.Parameter1, 2, "ctx.roll(1,6,1) default = 1+1");
	assert.deepEqual(t.AC.args, [1, true], "no Parameter2 → AC bonus 1");
});

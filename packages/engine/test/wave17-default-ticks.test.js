// Wave 17 W17-S4-05 — `core->Time.defaultTicksPerSec` is a VALUE, not a call.
//
// Ten handler sites in the PST/IWD opcode plugins read it as a function while boot
// supplied the number 15 (boot/effect-context.js:132, :3084, :5068 — `timeStruct.defaultTicksPerSec`,
// Core.js:208). With the real builder ctx, convertTiming, Overlay and AreaEffect threw
// `TypeError: ctx.defaultTicksPerSec is not a function`, and EffectQueue.applyEffect has
// no try/catch (EffectQueue.js:1266), so a PST Overlay effect took the whole apply down.
// The unit pins hid it by supplying `() => 15` themselves (batch57-pstopcodes.test.js:342,
// batch58-iwdopcodes.test.js:777,791) — a fixture that agreed with the bug instead of with
// boot. Upstream reads `core->Time.defaultTicksPerSec` as a value everywhere
// (PSTOpcodes.cpp:738, IWDOpcodes.cpp:2454/2449/2409/1218), so the ctx carries a number
// and this pin drives the handlers with exactly what boot supplies.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { buildIwdOpcodes } from "../src/plugins/IWDOpcodes/IWDOpcodes.js";
import { buildPstOpcodes } from "../src/plugins/PSTOpcodes/PSTOpcodes.js";

const SRC = new URL("../src/", import.meta.url).pathname;
const PLUGINS = ["plugins/PSTOpcodes/PSTOpcodes.js", "plugins/IWDOpcodes/IWDOpcodes.js"];

/** The two seams the affected handlers need besides the tick value. */
function ctx(overrides = {}) {
	return {
		defaultTicksPerSec: 15,
		getGameTime: () => 0,
		gameTime: 0,
		...overrides,
	};
}

test("no opcode handler calls defaultTicksPerSec as a function", () => {
	// A static guard when the behavioural one below cannot reach every branch: upstream's
	// struct field is never invoked, so a `defaultTicksPerSec(` read is always the bug.
	for (const rel of PLUGINS) {
		const text = readFileSync(join(SRC, rel), "utf8");
		for (const line of text.split("\n")) {
			if (line.trim().startsWith("//")) continue;
			assert.ok(
				!line.includes("defaultTicksPerSec("),
				`${rel}: defaultTicksPerSec is a value, not a call — ${line.trim()}`,
			);
		}
	}
});

test("PST Overlay bakes seconds × defaultTicksPerSec into Duration", () => {
	const descs = buildPstOpcodes(ctx());
	const overlay = descs.find((d) => d.name === "Overlay");
	assert.ok(overlay, "Overlay (opcode 0xc9) is registered");
	// fx_overlay dispatches on Parameter2 (PSTOpcodes.cpp:745–1018). Arms 3 (pain mirror)
	// and 4 (guardian mantle) only convert timing — 5×CasterLevel and 50+5×CasterLevel
	// seconds — so they pin the multiplication exactly: 25 s and 75 s at 15 ticks/s.
	// The FirstApply pass bakes the duration; the tail then looks for VVC cells and
	// answers NOT_APPLIED when there are none (PSTOpcodes.cpp:745–1018), so an empty cell
	// list keeps the pin on the timing law instead of on the animation law.
	const target = {
		applyEffectCopy() {},
		fxqueue: { removeAllEffectsWithProjectile() {} },
		hasVVCCell: () => true,
		getVVCCells: () => [],
	};
	const run = (p2) => {
		const fx = {
			Opcode: 0xc9,
			Parameter1: 0,
			Parameter2: p2,
			CasterLevel: 5,
			FirstApply: 1,
			Duration: 0,
		};
		overlay.fn(null, target, fx, ctx());
		return fx.Duration;
	};
	assert.equal(run(3), 25 * 15, "pain mirror: 5 × CasterLevel seconds in ticks");
	assert.equal(run(4), 75 * 15, "guardian mantle: 50 + 5 × CasterLevel seconds in ticks");
});

test("IWD AreaEffect multiplies by the tick value instead of throwing", () => {
	const descs = buildIwdOpcodes(ctx());
	const area = descs.find((d) => d.name === "AreaEffect");
	assert.ok(area, "AreaEffect is registered");
	const fx = { Opcode: 0x1d9, Parameter1: 0, Parameter2: 0, TimingMode: 0, Duration: 0 };
	assert.doesNotThrow(() => area.fn(null, null, fx, ctx()), "AreaEffect");
	assert.ok(Number.isFinite(fx.Duration), `Duration is a finite number (${fx.Duration})`);
});

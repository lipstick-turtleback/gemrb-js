// r2197 — W17-S4-10: the opcode handlers' `playSound` calls name a position, a preset and a
// channel. The seam is `ctx.playSound(ref, pos, preset, channel)` (boot's opcode services map it
// onto `playSoundRes(ref, { pos, preset, channel })`), and upstream spells all four at every call
// (`AudioPreset::Spatial` + a `SFXChannel`, FXOpcodes.cpp:1453,1467,1472,934–939,4602). Seven port
// sites passed the Actor where the Point belongs and dropped the preset/channel; this pin reads
// them back so a future edit cannot quietly drop one again.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const source = (rel) => readFileSync(new URL(`../src/${rel}`, import.meta.url), "utf8");

test("W17-S4-10: every fixed playSound call passes a position, a preset and a channel", () => {
	const fx = source("plugins/FXOpcodes/handlers.js");
	const pst = source("plugins/PSTOpcodes/PSTOpcodes.js");
	const iwd = source("plugins/IWDOpcodes/IWDOpcodes.js");
	for (const [label, text, needle] of [
		["GORE", fx, 'ctx.playSound?.("GORE", target?.Pos, "spatial", "hits")'],
		["GORE2", fx, 'ctx.playSound?.("GORE2", target?.Pos, "spatial", "hits")'],
		["remove-effect sound", fx, 'ctx.playSound?.(sound, target?.Pos, "spatial", "actions")'],
		[
			"remove-effect resource",
			fx,
			'ctx.playSound?.(fx.Resource, target?.Pos, "spatial", "actions")',
		],
		["PST magic02", pst, 'ctx.playSound?.("magic02", target?.Pos, "spatial", "magic")'],
		["IWD Resource2", iwd, 'ctx.playSound(fx.Resource2, target.Pos, "spatial", "monster")'],
	]) {
		assert.ok(text.includes(needle), `${label}: ${needle}`);
	}
	// the actor must not reach the position slot anywhere any more
	for (const text of [fx, pst, iwd]) {
		assert.doesNotMatch(text, /playSound\??\.\([^)]*,\s*target\)/, "no Actor in the Point slot");
	}
});

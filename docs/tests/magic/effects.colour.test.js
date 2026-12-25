// SPDX-License-Identifier: GPL-2.0-or-later
// docs/engine/mechanics/magic/effects.md §"The colour writes — opcode 8, 9 and 50",
// §"`Protection:Animation` — opcode 296" and §"`VisualSpellHit` — opcode 141 (display-only)".
//  - Colour writes: `fx_set_color_rgb` (FXOpcodes.cpp:1304–1312), `fx_set_color_pulse_rgb`
//    (`:1324–1332`), `fx_brief_rgb` (`:2491–2500`) decode `Parameter1` as BGRA
//    (`includes/RGBAColor.h:73–76`) and `Parameter2` as location `& 0xff` (+ speed `>> 16 & 0xff`),
//    then call `Actor::SetColorMod` (`core/Scriptable/Actor.cpp:8120–8152`): `0xff` is the global
//    slot, anything with `location & 0xffffffc8` is refused, and the rest is remapped
//    `00xx0yyy → 000xxyyy` by `(loc & 7) | ((loc >> 1) & 0x18)`. `HackColorEffects`
//    (`core/EffectQueue.cpp:2173–2183`) rewrites gradient nibble 0x10 → 0x20 on the shield slot only.
//  - 296 (`fx_generic_effect`, `FXOpcodes.cpp:3558–3562`) is read by `PlayVisualEffect`'s
//    `HasEffectWithResource` scan (`:6136–6139`): a matching Resource suppresses the VVC and the
//    effect stays APPLIED.
//  - 141 (`:4610–4646`) spawns one `shtable` cell and returns NOT_APPLIED; its four arms are driven
//    here with a synthetic table (no map, type out of range, missing animation, spawn arguments).
// Not pinned: the palette substitution (`SetupRGBModification`/`applyMod`, CharAnimations.cpp) and the
// rendered cell — both live behind the driver.
import assert from "node:assert/strict";
import test from "node:test";
import {
	Actor,
	buildFxOpcodes,
	Color,
	Effect,
	EffectQueue,
	FX_DURATION,
	FX_RESULT,
	IE,
} from "../../../packages/engine/src/index.js";

const IDS = {
	"Color:SetRGB": 8,
	"Color:PulseRGB": 9,
	"Color:BriefRGB": 50,
	"Protection:Animation": 296,
	VisualSpellHit: 141,
};
const resolve = (ref) =>
	typeof ref === "number" ? ref : (IDS[typeof ref === "string" ? ref : ref.name] ?? -1);

/** The real FX table; only `resolveEffect` is bound to the five ids above. */
const handlers = (ctx = {}) =>
	new Map(buildFxOpcodes({ resolveEffect: resolve, ...ctx }).map((d) => [d.name, d.fn]));

const record = (opcode, fields = {}) => Object.assign(new Effect(), { Opcode: opcode, ...fields });

/** An actor double that records every `setColorMod` call and keeps a real CharAnimations shape. */
function paintTarget(shieldSlot = 3) {
	const calls = [];
	const anims = {
		ColorMods: Array.from({ length: 64 }, () => ({ type: 0, speed: 0, rgb: null, phase: 0 })),
		GlobalColorMod: { type: 0, speed: 0, rgb: null, phase: 0, locked: false },
	};
	const target = {
		calls,
		anims,
		getAnims: () => anims,
		inventory: { getShieldSlot: () => shieldSlot },
		fxqueue: null,
		setColorMod: (...args) => calls.push(args),
	};
	return target;
}

test("op 9 decodes Parameter2 into location and speed and Parameter1 into a BGRA colour", () => {
	const h = handlers();
	const target = paintTarget();
	// Parameter2 = 0x0014_0003 → location 3, speed 0x14; Parameter1 = 0x00332211.
	const fx = record(IDS["Color:PulseRGB"], { Parameter1: 0x00332211, Parameter2: 0x00140003 });
	assert.equal(h.get("Color:PulseRGB")(null, target, fx), FX_RESULT.APPLIED);
	assert.equal(target.calls.length, 1);
	const [location, type, speed, color] = target.calls[0];
	assert.equal(location, 3, "location is the low byte");
	assert.equal(speed, 0x14, "speed is the second byte above the location");
	assert.equal(type, 1, "RGBModifier::ADD (core/Palette.h:19–30)");
	// FromBGRA: r = p>>8, g = p>>16, b = p>>24, a = p.
	assert.deepEqual([color.r, color.g, color.b, color.a], [0x22, 0x33, 0x00, 0x11]);
});

test("op 8 is the steady form (speed -1) and op 50 is one global flash (phase 0, NOT_APPLIED)", () => {
	const h = handlers();
	const steady = paintTarget();
	h.get("Color:SetRGB")(
		null,
		steady,
		record(IDS["Color:SetRGB"], { Parameter1: 0x00010203, Parameter2: 0x2a }),
	);
	assert.equal(steady.calls.length, 1);
	assert.equal(steady.calls[0][0], 0x2a, "no speed byte is read by op 8");
	assert.equal(steady.calls[0][2], -1, "steady write");
	const flash = paintTarget();
	const fx = record(IDS["Color:BriefRGB"], { Parameter1: 0x00010203, Parameter2: 0x001400ff });
	assert.equal(h.get("Color:BriefRGB")(null, flash, fx), FX_RESULT.NOT_APPLIED);
	assert.deepEqual(flash.calls[0].slice(0, 3), [0xff, 1, 0x14], "always the global slot");
	assert.equal(flash.calls[0][4], 0, "explicit phase 0 restarts the flash");
});

test("HackColorEffects moves gradient 0x10 to the off-hand only on the shield slot", () => {
	const q = new EffectQueue({ resolveEffect: resolve });
	const fx = record(IDS["Color:SetRGB"], { Parameter2: 0x0010, InventorySlot: 5 });
	q.hackColorEffects({ inventory: { getShieldSlot: () => 5 } }, fx);
	assert.equal(fx.Parameter2 & 0xf0, 0x20, "shield slot → off-hand nibble");
	const other = record(IDS["Color:SetRGB"], { Parameter2: 0x0010, InventorySlot: 4 });
	q.hackColorEffects({ inventory: { getShieldSlot: () => 5 } }, other);
	assert.equal(other.Parameter2 & 0xf0, 0x10, "any other slot keeps the nibble");
});

test("SetColorMod refuses illegal locations, remaps legal ones, and locks the global slot", () => {
	const target = paintTarget();
	const call = (location, speed = 10, phase = -1) =>
		Actor.prototype.setColorMod.call(target, location, 1, speed, new Color(1, 2, 3, 4), phase);
	// 0x08 has bit 3 set → `location & 0xffffffc8` (:8140) refuses it.
	call(0x08);
	assert.equal(target.anims.ColorMods.filter((m) => m.rgb).length, 0);
	call(0x07);
	assert.deepEqual(
		target.anims.ColorMods[7].rgb,
		new Color(1, 2, 3, 4),
		"bit 2 survives as slot 7",
	);
	// 00xx0yyy → 000xxyyy: 33 = 0b100001 → (33 & 7) | ((33 >> 1) & 0x18) = 1 | 16 = 17.
	call(33);
	assert.equal(target.anims.ColorMods[17].rgb.a, 4, "the remapped slot is written");
	// The global slot: an explicit phase 0 LOCKS it (`locked = !phase`), and a phase past
	// 2*speed wraps back to 0.
	call(0xff, 5, 0);
	assert.equal(target.anims.GlobalColorMod.locked, true, "the flash locks the slot");
	assert.equal(target.anims.GlobalColorMod.phase, 0);
	// While locked, a pulse (phase -1) is refused outright — the port's own comment on
	// handlers.js:2621 says "unlocks", the oracle says `locked = !phase`.
	target.anims.GlobalColorMod.rgb = null;
	call(0xff, 5, -1);
	assert.equal(target.anims.GlobalColorMod.rgb, null, "locked → the pulse is dropped");
	target.anims.GlobalColorMod.locked = false;
	target.anims.GlobalColorMod.phase = 11;
	call(0xff, 5, -1);
	assert.equal(target.anims.GlobalColorMod.phase, 0, "11 > 2*5 wraps");
});

test("op 296 suppresses op 215 by Resource, and the suppressed effect stays APPLIED", () => {
	const spawned = [];
	const sca = {
		XOffset: 0,
		YOffset: 0,
		setPos: (p) => spawned.push(["pos", p.x, p.y]),
		playOnce: () => spawned.push(["play"]),
	};
	const map = { addVVCell: (cell) => spawned.push(["cell", cell]) };
	const ctx = { gameData: { getScriptedAnimation: () => sca }, game: { gameTime: 100 } };
	const h = handlers(ctx);
	const target = {
		stateGet: () => false,
		Pos: { x: 10, y: 20 },
		getCurrentArea: () => map,
		hasVVCCells: () => [],
	};
	const fx = record(215, { Resource: "SPMINDAT", TimingMode: FX_DURATION.INSTANT_PERMANENT });
	target.fxqueue = {
		hasEffectWithResource: (opcode, resource) =>
			opcode === IDS["Protection:Animation"] && resource === "SPMINDAT",
	};
	assert.equal(h.get("PlayVisualEffect")(null, target, fx), FX_RESULT.APPLIED);
	assert.deepEqual(spawned, [], "a live 296 with the same resref blocks the cell");
	target.fxqueue = { hasEffectWithResource: () => false };
	assert.equal(h.get("PlayVisualEffect")(null, target, fx), FX_RESULT.NOT_APPLIED);
	assert.deepEqual(spawned, [["pos", 10, 20], ["play"], ["cell", sca]], "unblocked it spawns");
});

test("op 141: no map, an out-of-range type and a missing animation are silent drops", () => {
	const h = handlers();
	const spawned = [];
	const map = { addVVCell: (cell) => spawned.push(cell) };
	const base = { Pos: { x: 5, y: 6 }, stateGet: () => false };
	const fx = record(IDS.VisualSpellHit, { Parameter1: 0, Parameter2: 0 });
	// No current area → NOT_APPLIED and nothing spawned.
	const homeless = { ...base, getCurrentArea: () => null };
	assert.equal(h.get("VisualSpellHit")(null, homeless, fx), FX_RESULT.NOT_APPLIED);
	// An empty table (the retail BG2:EE case) → the Unhandled Type arm.
	const table = (rows, sca = () => ({})) => ({
		spellHits: [],
		readResRefTable: (_name, into) => into.push(...rows),
		getScriptedAnimation: sca,
	});
	const empty = handlers({ gameData: table([]) });
	const home = { ...base, getCurrentArea: () => map };
	assert.equal(empty.get("VisualSpellHit")(null, home, fx), FX_RESULT.NOT_APPLIED);
	assert.deepEqual(spawned, []);
	// A table without this type.
	const oneRow = handlers({
		gameData: { spellHits: ["SPWIHIT"], getScriptedAnimation: () => ({}) },
	});
	assert.equal(
		oneRow.get("VisualSpellHit")(null, home, record(IDS.VisualSpellHit, { Parameter2: 1 })),
		FX_RESULT.NOT_APPLIED,
	);
	// A row whose animation cannot be built.
	const noAnim = handlers({
		gameData: {
			spellHits: ["SPWIHIT"],
			exists: () => false,
			getScriptedAnimation: () => null,
		},
	});
	assert.equal(noAnim.get("VisualSpellHit")(null, home, fx), FX_RESULT.NOT_APPLIED);
	assert.deepEqual(spawned, []);
});

test("op 141's spawn: anchor, +45 Z, palette above type 4 and below 32, blend, one shot", () => {
	const cells = [];
	const makeSca = () => ({
		ZOffset: 0,
		pos: null,
		palette: null,
		blended: false,
		played: false,
		setPos(p) {
			this.pos = [p.x, p.y];
		},
		setFullPaletteIdx(i) {
			this.palette = i;
		},
		setBlend() {
			this.blended = true;
		},
		playOnce() {
			this.played = true;
		},
	});
	const ROWS = Array.from({ length: 40 }, () => "SPWIHIT");
	const gameData = {
		spellHits: [...ROWS],
		readResRefTable: () => {},
		exists: () => false, // a plain picture, not a record with a height of its own (SPELLHIT-1)
		getScriptedAnimation: () => {
			const c = makeSca();
			cells.push(c);
			return c;
		},
	};
	const h = handlers({ gameData });
	const map = { addVVCell: () => {} };
	const target = { Pos: { x: 5, y: 6 }, stateGet: () => false, getCurrentArea: () => map };
	// Parameter1 == 0 → the effect's own point (FXOpcodes.cpp:4622–4626); type 8 → palette 2.
	h.get("VisualSpellHit")(
		null,
		target,
		record(IDS.VisualSpellHit, { Parameter1: 0, Parameter2: 8, Pos: { x: 1, y: 2 } }),
	);
	assert.deepEqual(cells[0].pos, [1, 2], "zero anchors the cell at the effect point");
	assert.equal(cells[0].ZOffset, 45);
	assert.equal(cells[0].palette, 2, "Parameter2 >> 2");
	assert.ok(cells[0].blended && cells[0].played);
	// Parameter1 != 0 anchors at the target instead; type 33 is past the palette arm.
	h.get("VisualSpellHit")(
		null,
		target,
		record(IDS.VisualSpellHit, { Parameter1: 1, Parameter2: 33, Pos: { x: 1, y: 2 } }),
	);
	assert.deepEqual(cells[1].pos, [5, 6], "the target's position");
	assert.equal(cells[1].palette, null, "no palette at type >= 32");
});

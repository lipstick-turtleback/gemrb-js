// SPDX-License-Identifier: GPL-2.0-or-later
// r2104 — round 14 (audit: docs/engine/archive/audits/audit-round14-saveload-chargen-combat-2026-12-16.md).
// CBT14-1 (the blinding orb's ieDword doubling), CBT14-2 (the effect sound's channel enum) and CGR14-1
// (the BG:EE start theme). SVL-1 lives in its r1665 GUIOPT/load-door pin; SVL-2/SVL-3 are pinned by the
// audit's measured probe.

import assert from "node:assert/strict";
import test from "node:test";
import { AudioPreset, SFXChannel } from "@gemrb-js/formats/core/Audio/AudioSettings.js";
import { runStartBG1EE } from "../src/GUIScripts/Start.js";
import { buildIwdOpcodes, FX_RESULT, IE } from "../src/index.js";

// --- CBT14-1 ---------------------------------------------------------------------------------

test("CBT14-1: the blinding orb doubles in ieDword (IWDOpcodes.cpp:806–810)", () => {
	const mk = (general, damage) => {
		const t = {
			dmg: null,
			damage: (amount) => (t.dmg = amount),
			getSavingThrow: () => true, // the save halves it
			getStat: (stat) => (stat === IE.IE_GENERAL ? general : 0),
		};
		return { t, damage };
	};
	const descs = buildIwdOpcodes({
		resolveEffect: () => 74,
		roll: () => 4,
		getGameTime: () => 50,
		hasFeature: () => false,
	});
	const blinding = descs.find((d) => d.name === "BlindingOrb");
	// 0xFFFFFFFB doubled wraps to 0xFFFFFFF6, then the save's unsigned / 2 = 0x7FFFFFFB.
	const undead = mk(IE.GEN_UNDEAD);
	assert.equal(
		blinding.fn({}, undead.t, { Parameter1: 0xfffffffb, IsVariable: 0, SavingThrowType: 0 }),
		FX_RESULT.NOT_APPLIED,
	);
	assert.equal(undead.t.dmg, 2147483643, "0xFFFFFFFB → 0xFFFFFFF6 → 0x7FFFFFFB");
	// a living target keeps the plain unsigned halving: 0xFFFFFFFB / 2 = 0x7FFFFFFD.
	const alive = mk(0);
	blinding.fn({}, alive.t, { Parameter1: 0xfffffffb, IsVariable: 0, SavingThrowType: 0 });
	assert.equal(alive.t.dmg, 2147483645, "0xFFFFFFFB / 2 = 0x7FFFFFFD");
});

// --- CBT14-2 ---------------------------------------------------------------------------------

test("CBT14-2: the harpy wail passes audio enums, so the channel volume applies (IWDOpcodes.cpp:1894)", () => {
	const played = [];
	const descs = buildIwdOpcodes({ playSound: (...args) => played.push(args) });
	const wail = descs.find((d) => d.name === "HarpyWail");
	const target = {
		Pos: { x: 1, y: 2 },
		stateGet: () => 0,
		getCurrentArea: () => null, // the port returns once the sound is out
	};
	assert.equal(wail.fn({}, target, { Resource2: "EFF_P111" }), FX_RESULT.NOT_APPLIED);
	assert.equal(played.length, 1);
	const [resref, pos, preset, channel] = played[0];
	assert.equal(resref, "EFF_P111");
	assert.deepEqual(pos, { x: 1, y: 2 });
	assert.equal(preset, AudioPreset.SPATIAL, 'the enum, not the name "spatial"');
	assert.equal(channel, SFXChannel.MONSTER, 'the enum, not the name "monster"');
});

// --- CGR14-1 ---------------------------------------------------------------------------------

test("CGR14-1: the BG:EE start window loads its own theme (bg2/Start.py:113)", () => {
	const music = [];
	const labels = [];
	const controls = new Map();
	const control = (id) => {
		if (!controls.has(id)) {
			controls.set(id, {
				setText() {},
				setState() {},
				setAction() {},
				makeEscape() {},
				setPicture() {},
			});
		}
		return controls.get(id);
	};
	const svc = {
		gameType: "bgee",
		loadWindow: (id) =>
			id === 7
				? { getControl: (cid) => control(cid), addSubview: (label) => labels.push(label) }
				: null,
		getString: (ref) => `[${ref}]`,
		loadMusicPL: (name) => music.push(name),
	};
	const built = runStartBG1EE(svc);
	assert.ok(built, "window 7 was built");
	assert.deepEqual(music, ["oldthm.mus"], "Start.py:113 — the start screen's theme");
	// STARTVER-1: upstream's 100 px cut the name of the engine; the middle, 690–696, stays.
	const { x, y, w, h } = labels[0].frame;
	assert.deepEqual([x + w / 2, y + h / 2], [696, 47]);
	assert.ok(w >= 241 && h >= 30);
});

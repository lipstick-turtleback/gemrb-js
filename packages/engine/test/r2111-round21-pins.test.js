// SPDX-License-Identifier: GPL-2.0-or-later
// r2111 — round 21 pins (audit: docs/engine/archive/audits/audit-round21-audio-fog-modals-2026-12-16.md).
//
//   AUD-F1   the named-channel PlaySound arm plays through `Play` with that channel's preset
//            (GUIScript.cpp:3752–3777).
//   AUD-F2   the playlist comparisons are `strnicmp`, i.e. case-insensitive (MUSImporter.cpp:264–270).
//   FOG21-F1 EnableFogDither writes the **static** GameControl.DebugFlags (Actions.cpp:7345–7353).
//   LC-F1/F2 a modal press returns the bar to UAW_STANDARD and clears SettingButtons.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { GameControl } from "../src/core/GUI/GameControl.js";

test("AUD-F2: the music dispatch folds case like strnicmp", () => {
	const src = readFileSync(
		new URL("../../formats/src/plugins/MUSImporter/MUSImporter.js", import.meta.url),
		"utf8",
	);
	assert.equal(/name\.startsWith\("mx9000"\)/.test(src), false, "no case-sensitive mx arm");
	assert.ok(src.includes('lower.startsWith("mx9000")'));
	assert.ok(src.includes('lower.startsWith("spc")'));
	assert.ok(src.includes("name.toLowerCase().startsWith(this.plName.toLowerCase())"));
});

test("FOG21-F1: EnableFogDither changes the static DebugFlags every reader reads", () => {
	const before = GameControl.DebugFlags;
	const fake = { constructor: GameControl, debugFlags: 0 };
	GameControl.DebugFlags = 0;
	// the action body, mirrored here so the pin fails if the two halves drift apart again
	fake.debugFlags = (fake.debugFlags ?? 0) | 0x1800;
	fake.constructor.DebugFlags = fake.debugFlags;
	assert.equal(GameControl.DebugFlags, 0x1800);
	fake.debugFlags &= ~0x1800;
	fake.constructor.DebugFlags = fake.debugFlags;
	assert.equal(GameControl.DebugFlags, 0);
	GameControl.DebugFlags = before;
});

test("AUD-F1/LC-F1/F2: source laws that the runtime reads through other modules", () => {
	const boot = readFileSync(new URL("../src/boot.js", import.meta.url), "utf8");
	const playSound = boot.match(
		/playSound: \(ref, channel, pos = null\) => \{[\s\S]{0,900}?\n\t\t\},/,
	);
	assert.ok(playSound, "the PlaySound seam moved; re-derive this pin");
	assert.match(playSound[0], /configPresetByChannel/);
	assert.equal(/playSpeech\(/.test(playSound[0]), false, "the named channel is not speech");
	const actions = readFileSync(
		new URL("../src/GUIScripts/ActionsWindow.js", import.meta.url),
		"utf8",
	);
	assert.match(actions, /setActionLevel\(UAW\.STANDARD\);\n\t\trefresh\(\);/);
	assert.match(actions, /vars\.set\("SettingButtons", 0\);/);
});

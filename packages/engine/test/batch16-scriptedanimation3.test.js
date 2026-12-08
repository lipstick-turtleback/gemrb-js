// Batch 16 wave-6 ScriptedAnimation stage 3 (round 392): the palette methods
// (GetPaletteCopy/SetPalette/SetFullPalette/AlterPalette) and UpdateSound,
// plus the CharAnimations palette-mod helpers (applyMod via
// SetupGlobalRGBModification). Pins the static ADD/TINT modification, the
// transparency/shadow preservation, the gradient slot copy, and the injected
// audio phase playback. Completes ScriptedAnimation.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	AnimationFactory,
	Color,
	CycleEntry,
	P_ONSET,
	Palette,
	Region,
	RGBModifier,
	ScriptedAnimation,
	Sprite2D,
	setupGlobalRGBModification,
} from "../src/index.js";

const palFrame = (pal) => {
	const s = new Sprite2D(new Region(0, 0, 10, 10));
	s.format = { palette: pal };
	return s;
};
const makeFactory = (pal) =>
	new AnimationFactory("A", [palFrame(pal), palFrame(pal)], [new CycleEntry(2, 0)], [0, 1]);

// ── SetupGlobalRGBModification (CharAnimations.cpp:2910) ────────────────────

test("SetupGlobalRGBModification ADD preserves indices 0/1 (CharAnimations.cpp:2915–2923)", () => {
	const src = new Palette();
	src.setColor(0, new Color(1, 2, 3, 4));
	src.setColor(1, new Color(5, 6, 7, 8));
	src.setColor(2, new Color(100, 100, 100, 255));
	const mod = new RGBModifier();
	mod.type = RGBModifier.ADD;
	mod.speed = -1;
	mod.rgb = new Color(10, 20, 30, 0);
	const out = setupGlobalRGBModification(src, mod);
	assert.deepEqual(
		[out.getColorAt(0).r, out.getColorAt(0).g, out.getColorAt(0).b],
		[1, 2, 3],
		"index 0 preserved",
	);
	assert.deepEqual(
		[out.getColorAt(1).r, out.getColorAt(1).g, out.getColorAt(1).b],
		[5, 6, 7],
		"index 1 preserved",
	);
	assert.deepEqual(
		[out.getColorAt(2).r, out.getColorAt(2).g, out.getColorAt(2).b],
		[110, 120, 130],
	);
});

test("SetupGlobalRGBModification TINT multiplies (CharAnimations.cpp:2779–2782)", () => {
	const src = new Palette();
	src.setColor(2, new Color(100, 100, 100, 255));
	const mod = new RGBModifier();
	mod.type = RGBModifier.TINT;
	mod.speed = -1;
	mod.rgb = new Color(128, 128, 128, 0);
	const out = setupGlobalRGBModification(src, mod);
	assert.equal(out.getColorAt(2).r, (100 * 128) >> 8);
});

// ── ScriptedAnimation palette methods ───────────────────────────────────────

test("SetFullPalette loads via the injected gamedata (ScriptedAnimation.cpp:349–355)", () => {
	const pal = new Palette();
	const sa = new ScriptedAnimation({ getPalette: (ref) => (ref === "PAL01" ? pal : null) });
	sa.setFullPalette("PAL01");
	assert.equal(sa.palette, pal);
});

test("SetPalette copies a gradient slot (ScriptedAnimation.cpp:365–383)", () => {
	const pal16 = Array.from({ length: 16 }, (_, i) => new Color(i, i, i, 255));
	const sa = new ScriptedAnimation({ getPalette16: () => pal16 });
	sa.palette = new Palette();
	sa.setPalette(0, 4);
	assert.equal(sa.palette.getColorAt(4).r, 0, "pal16[0]");
	assert.equal(sa.palette.getColorAt(5).r, 1, "pal16[1]");
	assert.equal(sa.palette.getColorAt(15).r, 11, "pal16[11]");
});

test("AlterPalette applies the RGB modification (ScriptedAnimation.cpp:720–731)", () => {
	const srcPal = new Palette();
	srcPal.setColor(2, new Color(100, 100, 100, 255));
	const f = makeFactory(srcPal);
	const sa = new ScriptedAnimation({ getFactoryResource: () => f });
	sa.loadAnimationFactory(f);
	const mod = new RGBModifier();
	mod.type = RGBModifier.ADD;
	mod.speed = -1;
	mod.rgb = new Color(10, 20, 30, 0);
	sa.alterPalette(mod);
	assert.ok(sa.palette);
	assert.equal(sa.palette.getColorAt(2).r, 110);
});

test("GetPaletteCopy copies the first sprite palette (ScriptedAnimation.cpp:704–718)", () => {
	const srcPal = new Palette();
	const f = makeFactory(srcPal);
	const sa = new ScriptedAnimation({ getFactoryResource: () => f });
	sa.loadAnimationFactory(f);
	sa.getPaletteCopy();
	assert.ok(sa.palette);
	assert.notEqual(sa.palette, srcPal, "a copy, not the original");
});

// ── UpdateSound (ScriptedAnimation.cpp:526–551) ─────────────────────────────────

test("UpdateSound plays the phase sound via injected audio (ScriptedAnimation.cpp:519–531)", () => {
	const plays = [];
	const audio = {
		settings: { configPresetByChannel: (ch) => ({ loop: false, channel: ch }) },
		playback: {
			play: (snd, cfg) => {
				plays.push([snd, cfg]);
				return { isPlaying: () => true, setPosition: () => {} };
			},
		},
		spatialMonitor: { updateSoundForHandle: () => {} },
	};
	const sa = new ScriptedAnimation({ audio });
	sa.sounds[P_ONSET] = "SND01";
	sa.SoundPhase = P_ONSET;
	sa.Delay = 0;
	sa.updateSound();
	assert.equal(plays[0][0], "SND01");
	assert.equal(sa.SoundPhase, P_ONSET + 1);
});

test("UpdateSound skips when delayed or no audio (ScriptedAnimation.cpp:516)", () => {
	const sa = new ScriptedAnimation();
	sa.sounds[P_ONSET] = "SND01";
	sa.SoundPhase = P_ONSET;
	sa.Delay = 5;
	sa.updateSound(); // delayed → no-op, no audio injected
	assert.equal(sa.SoundPhase, P_ONSET);
});

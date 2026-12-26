// §7.2 item 5, closing slice (r1870): the VVC constructor's phase-fixup and sound-layout
// rules, UpdateSound's phase walk and reposition branch, StopSound, and the four palette
// helpers' twin/edge behaviour. batch15/batch16 pinned the happy paths; these are the
// branches they left unasserted — the loops are the point, since a wrong phase walk shows
// up as a VEF that plays the onset sound forever or never loops its hold.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	removeLogWriter,
	setMainLogLevel,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { MAX_ORIENT } from "@gemrb-js/formats/core/Orientation.js";
import { Palette, RGBModifier } from "@gemrb-js/formats/core/Palette.js";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { Color } from "@gemrb-js/formats/core/RGBAColor.js";
import { Sprite2D } from "@gemrb-js/formats/core/Sprite2D.js";
import { MemoryStream } from "@gemrb-js/formats/core/Streams/MemoryStream.js";
import {
	IE_VVC,
	P_HOLD,
	P_ONSET,
	P_RELEASE,
	ScriptedAnimation,
} from "../src/core/ScriptedAnimation.js";

/** Collect every log line the callback emits (rule 12 assertions). */
const captureLogs = (fn) => {
	const lines = [];
	const writer = {
		writeLogMessage(m) {
			lines.push(typeof m === "string" ? m : `${m.owner ?? ""} ${m.message ?? ""}`);
		},
		flush() {},
	};
	toggleLogging(true);
	addLogWriter(writer);
	const previous = getMainLogLevel();
	setMainLogLevel(LogLevel.INTERNAL);
	try {
		return { lines, result: fn() };
	} finally {
		setMainLogLevel(previous);
		removeLogWriter(writer);
	}
};

const frame = (pal) => {
	const s = new Sprite2D(new Region(0, 0, 10, 10));
	if (pal) s.format = { palette: pal };
	return s;
};

/**
 * An AnimationFactory stub whose cycles are tagged with the index they came from, so a slot
 * reveals which VVC sequence filled it (the r1869 shape).
 */
const factoryStub = (cycles = 8) => {
	const asked = [];
	const af = {
		resRef: "ANIM",
		getCycleCount: () => cycles,
		getCycleSize: () => 1,
		getCycle: (c) => {
			asked.push(c);
			return {
				fromCycle: c,
				frameIdx: 9,
				gameAnimation: false,
				flags: 0,
				mirrored: null,
				mirrorAnimation(bits) {
					this.mirrored = bits;
				},
			};
		},
	};
	return { af, asked };
};

/** The VVC V1.0 byte layout of ScriptedAnimation.cpp:196–256. */
const buildVVC = (opts = {}) => {
	const bytes = [];
	const str = (s, n) => {
		for (let i = 0; i < n; i++) bytes.push(i < s.length ? s.charCodeAt(i) : 0);
	};
	const u32 = (v) => bytes.push(v & 0xff, (v >>> 8) & 0xff, (v >>> 16) & 0xff, (v >>> 24) & 0xff);
	const skip = (n) => {
		for (let i = 0; i < n; i++) bytes.push(0);
	};
	str("VVC V1.0", 8);
	str(opts.anim ?? "ANIM", 8);
	skip(8);
	u32(opts.transparency ?? 0);
	skip(4);
	u32(opts.sequenceFlags ?? 0);
	skip(4);
	u32(opts.xOffset ?? 0);
	u32(opts.yOffset ?? 0);
	skip(4);
	u32(opts.frameRate ?? 15);
	u32(opts.numOrientations ?? 0);
	u32(opts.orientation ?? 0);
	u32(opts.orientationFlags ?? 0);
	skip(8);
	u32(opts.zOffset ?? 0);
	u32(opts.lightX ?? 0);
	u32(opts.lightY ?? 0);
	u32(opts.lightZ ?? 0);
	u32(opts.duration ?? 0xffffffff);
	skip(8);
	u32(opts.seq1 ?? 0);
	u32(opts.seq2 ?? 1);
	skip(8);
	str(opts.soundOnset ?? "", 8);
	str(opts.soundHold ?? "", 8);
	skip(8);
	u32(opts.seq3 ?? 0);
	str(opts.soundRelease ?? "", 8);
	return new MemoryStream("test.vvc", Uint8Array.from(bytes));
};

// ── loadVVC (ScriptedAnimation.cpp:191–307) ─────────────────────────────────

test("loadVVC: a VVC with no separate phases moves its single sequence into HOLD (:262–266, :294)", () => {
	// m_nLoopSequence <= 0 AND m_nEndSequence <= 0 → seq2 = max(seq1, 0), seq1 = -1
	const { af, asked } = factoryStub();
	const sa = new ScriptedAnimation({ getFactoryResource: () => af });
	assert.equal(
		sa.loadVVC(buildVVC({ sequenceFlags: IE_VVC.BAM, seq1: 1, seq2: 0, seq3: 0 })),
		true,
	);
	assert.ok(sa.anims[P_HOLD * MAX_ORIENT], "the sole sequence lands in HOLD");
	assert.equal(sa.anims[P_ONSET * MAX_ORIENT], null, "onset stays empty");
	assert.equal(sa.anims[P_RELEASE * MAX_ORIENT], null, "release stays empty");
	assert.deepEqual(asked.slice(0, 1), [0], "seq2 = max(seq1 - 1, 0) = cycle 0");
});

test("loadVVC: an end sequence with 0-indexed start/loop walks all three up until none is negative (:267–274)", () => {
	// SPBLDTOP.VVC shape: m_nStartSequence 0xFFFFFFFF, m_nLoopSequence 1, m_nEndSequence 3.
	// After the -1 shift that is seq1 -2, seq2 -1, seq3 2 — so the fix-up loop must run twice,
	// ending at seq1 0, seq2 1, seq3 4.
	const { af, asked } = factoryStub();
	const sa = new ScriptedAnimation({ getFactoryResource: () => af });
	sa.loadVVC(buildVVC({ sequenceFlags: IE_VVC.BAM, seq1: 0xffffffff, seq2: 1, seq3: 3 }));
	const slots = (phase) => sa.anims[phase * MAX_ORIENT];
	assert.equal(slots(P_ONSET).fromCycle, 0, "onset: seq1 walked -2 → 0");
	assert.equal(slots(P_HOLD).fromCycle, 2, "hold: seq2 walked 0 → 2");
	assert.equal(slots(P_RELEASE).fromCycle, 4, "release: seq3 walked 2 → 4");
	assert.deepEqual(asked.slice(0, 3), [0, 2, 4], "and each slot asked the factory once");
});

test("loadVVC: a LOOP VVC with no hold/release sound reuses the onset sound as the hold (:275–279)", () => {
	const { af } = factoryStub();
	const sa = new ScriptedAnimation({ getFactoryResource: () => af });
	sa.loadVVC(
		buildVVC({
			sequenceFlags: IE_VVC.BAM | IE_VVC.LOOP,
			soundOnset: "ONSET",
			soundHold: "",
			soundRelease: "",
		}),
	);
	assert.equal(sa.sounds[P_HOLD], "ONSET", "the onset sound becomes the hold sound");
	assert.equal(sa.sounds[P_ONSET], "", "and the onset slot is reset");
});

test("loadVVC: a non-looping VVC keeps its onset sound in place (:275)", () => {
	const { af } = factoryStub();
	const sa = new ScriptedAnimation({ getFactoryResource: () => af });
	sa.loadVVC(
		buildVVC({ sequenceFlags: IE_VVC.BAM, soundOnset: "ONSET", soundHold: "", soundRelease: "" }),
	);
	assert.equal(sa.sounds[P_ONSET], "ONSET");
	assert.equal(sa.sounds[P_HOLD], "");
});

test("loadVVC: a hold sound is left alone even when the VVC loops (:275)", () => {
	const { af } = factoryStub();
	const sa = new ScriptedAnimation({ getFactoryResource: () => af });
	sa.loadVVC(
		buildVVC({
			sequenceFlags: IE_VVC.BAM | IE_VVC.LOOP,
			soundOnset: "ONSET",
			soundHold: "HOLD",
			soundRelease: "",
		}),
	);
	assert.equal(sa.sounds[P_HOLD], "HOLD");
	assert.equal(sa.sounds[P_ONSET], "ONSET");
});

test("loadVVC: an unloadable animation is refused and logged (ScriptedAnimation.cpp:283)", () => {
	const sa = new ScriptedAnimation({ getFactoryResource: () => null });
	const { lines, result } = captureLogs(() => sa.loadVVC(buildVVC({ sequenceFlags: IE_VVC.BAM })));
	assert.equal(result, false);
	assert.equal(sa.Phase, -1, "no SetPhase happened — the object stays uninitialised");
	assert.ok(
		lines.some((l) => l.includes("Failed to load animation")),
		"the refusal names the animation",
	);
});

test("loadVVC: the dictionary supplies TranslucentShadows, applied by GetPaletteCopy (:304, :717)", () => {
	const pal = new Palette();
	pal.setColor(1, new Color(9, 9, 9, 255));
	const sprite = frame(pal);
	const sa = new ScriptedAnimation({
		getDictionary: () => ({ get: (key) => (key === "Translucent Shadows" ? 1 : 0) }),
	});
	sa.anims[0] = { getFrame: () => sprite };
	assert.equal(sa.loadVVC(buildVVC({ sequenceFlags: 0 })), true);
	sa.getPaletteCopy();
	assert.ok(sa.palette, "a palette copy exists");
	assert.equal(sa.palette.getColorAt(1).a, 128, "index 1 became the translucent shadow colour");
});

// ── UpdateSound / StopSound (ScriptedAnimation.cpp:518–551) ─────────────────

/** An audio layer that records what it is asked to do. */
const audioStub = ({ playing = true } = {}) => {
	const plays = [];
	const positions = [];
	const spatial = [];
	const handle = {
		alive: true,
		playing,
		isPlaying() {
			return this.playing;
		},
		setPosition(p) {
			positions.push(p);
		},
		stop() {
			this.alive = false;
			this.playing = false;
		},
	};
	return {
		plays,
		positions,
		spatial,
		handle,
		seam: {
			settings: { configPresetByChannel: (ch, p) => ({ loop: false, channel: ch, at: p }) },
			playback: {
				play: (snd, cfg) => {
					plays.push([snd, cfg]);
					return handle;
				},
			},
			spatialMonitor: { updateSoundForHandle: (h) => spatial.push(h) },
		},
	};
};

test("UpdateSound: the hold sound loops only when the VVC itself loops (:539)", () => {
	const a = audioStub();
	const sa = new ScriptedAnimation({ audio: a.seam });
	sa.SequenceFlags = IE_VVC.LOOP;
	sa.sounds[P_HOLD] = "HOLD";
	sa.SoundPhase = P_HOLD;
	sa.updateSound();
	assert.equal(a.plays[0][0], "HOLD");
	assert.equal(a.plays[0][1].loop, true, "a looping VVC loops its hold sound");
	assert.equal(a.plays[0][1].channel, 18, "SFXChannel::Hits (AudioSettings.h:33)");

	sa.stopSound();
	sa.SoundPhase = P_HOLD;
	sa.SequenceFlags = 0;
	sa.updateSound();
	assert.equal(a.plays[1][1].loop, false, "a one-shot VVC does not");
});

test("UpdateSound: the phase walk skips empty slots and stops at P_RELEASE (:534–546)", () => {
	const a = audioStub();
	const sa = new ScriptedAnimation({ audio: a.seam });
	sa.sounds[P_RELEASE] = "RELEASE";
	sa.SoundPhase = P_ONSET;
	sa.updateSound();
	assert.equal(a.plays.length, 1, "one sound, from the last non-empty slot");
	assert.equal(a.plays[0][0], "RELEASE");
	assert.equal(sa.SoundPhase, P_RELEASE + 1, "and the walk ends past the last phase");

	// nothing left to play: the walk runs off the end and no further sound starts
	sa.stopSound();
	sa.sounds[P_RELEASE] = "";
	sa.SoundPhase = P_ONSET;
	sa.updateSound();
	assert.equal(a.plays.length, 1, "no sound for an all-empty phase list");
	assert.equal(sa.SoundPhase, P_RELEASE + 1, "the walk terminated (bounded by P_RELEASE)");
});

test("UpdateSound: SoundPhase past P_RELEASE returns before touching the audio seam (:527)", () => {
	let touched = false;
	const sa = new ScriptedAnimation({
		audio: {
			get settings() {
				touched = true;
				return null;
			},
		},
	});
	sa.sounds[P_ONSET] = "ONSET";
	sa.SoundPhase = P_RELEASE + 1;
	sa.Delay = 0;
	sa.updateSound();
	assert.equal(touched, false, "the guard fires before any seam access");
	assert.equal(sa.SoundPhase, P_RELEASE + 1);
});

test("UpdateSound: a playing handle follows the animation's new position (:547–551)", () => {
	const a = audioStub({ playing: true });
	const sa = new ScriptedAnimation({ audio: a.seam });
	sa.XOffset = 3;
	sa.YOffset = -2;
	sa.sounds[P_ONSET] = "ONSET";
	sa.SoundPhase = P_ONSET;
	sa.updateSound(); // starts the handle at Pos + offsets
	assert.equal(a.plays.length, 1);
	sa.soundPos = { x: 0, y: 0 }; // pretend it played at the origin so the move is visible
	sa.Pos = { x: 100, y: 200 };
	sa.updateSound();
	const moved = a.positions.at(-1);
	assert.deepEqual([moved.x, moved.y], [103, 198], "the handle is re-positioned");
	assert.equal(a.spatial.length, 1, "and the spatial monitor is told");
	assert.deepEqual(
		[sa.soundPos.x, sa.soundPos.y],
		[103, 198],
		"soundPos records where it now sits",
	);
});

test("UpdateSound: no movement means no reposition call (:547)", () => {
	const a = audioStub({ playing: true });
	const sa = new ScriptedAnimation({ audio: a.seam });
	sa.sounds[P_ONSET] = "ONSET";
	sa.SoundPhase = P_ONSET;
	sa.updateSound();
	sa.updateSound();
	assert.equal(a.positions.length, 0, "the handle already sits at the animation");
	assert.equal(a.spatial.length, 0);
});

test("UpdateSound: no audio seam plays nothing and says so once (rule 12 port addition)", () => {
	const { lines } = captureLogs(() => {
		const sa = new ScriptedAnimation();
		sa.sounds[P_ONSET] = "ONSET";
		sa.SoundPhase = P_ONSET;
		sa.updateSound();
		sa.SoundPhase = P_ONSET;
		sa.updateSound();
	});
	assert.equal(
		lines.filter((l) => l.includes("no audio playback seam")).length,
		1,
		"exactly one warning per animation, not one per frame",
	);
});

test("StopSound: the handle is stopped and dropped, but SoundPhase is kept (:518–524)", () => {
	const a = audioStub();
	const sa = new ScriptedAnimation({ audio: a.seam });
	sa.sounds[P_ONSET] = "ONSET";
	sa.SoundPhase = P_ONSET;
	sa.updateSound();
	const handle = sa.soundHandle;
	assert.ok(handle);
	sa.stopSound();
	assert.equal(handle.alive, false, "the handle was stopped");
	assert.equal(sa.soundHandle, null, "and released");
	assert.equal(sa.SoundPhase, P_ONSET + 1, "the phase pointer is untouched");
	sa.stopSound(); // no handle → no-op, no throw
});

test("SetPhase: the sound phase resets and the twin follows (:314–326)", () => {
	const a = audioStub();
	const sa = new ScriptedAnimation({ audio: a.seam });
	sa.twin = new ScriptedAnimation();
	sa.sounds[P_HOLD] = "HOLD";
	sa.SoundPhase = P_ONSET;
	sa.updateSound();
	sa.setPhase(P_HOLD);
	assert.equal(sa.SoundPhase, P_HOLD, "SoundPhase = the new phase");
	assert.equal(sa.soundHandle, null, "and its sound was stopped");
	assert.equal(sa.twin.Phase, P_HOLD, "the twin takes the parent's phase");
});

// ── the palette helpers (ScriptedAnimation.cpp:349–383, 704–731) ────────────

test("GetPaletteCopy: the colour comes from the first phase frame that has one (:708–718)", () => {
	const src = new Palette();
	src.setColor(2, new Color(100, 100, 100, 255));
	const sa = new ScriptedAnimation();
	// an animation whose frames have no palette comes first; the copy must skip it
	sa.anims[0] = { getFrame: () => frame(null) };
	sa.anims[1] = { getFrame: () => frame(src) };
	sa.getPaletteCopy();
	assert.ok(sa.palette, "the palette was found in the second slot");
	assert.equal(sa.palette.getColorAt(2).r, 100);
	assert.notEqual(sa.palette, src, "a copy, never the sprite's own palette");
});

test("GetPaletteCopy: an existing palette is never replaced (:705–706)", () => {
	const marker = new Palette();
	const sa = new ScriptedAnimation();
	sa.palette = marker;
	sa.getPaletteCopy();
	assert.equal(sa.palette, marker);
});

test("GetPaletteCopy: no frame palette leaves the copy unset and logs once (rule 12)", () => {
	const { lines } = captureLogs(() => {
		const sa = new ScriptedAnimation();
		sa.anims[0] = { getFrame: () => frame(null) };
		sa.getPaletteCopy();
		assert.equal(sa.palette, null);
		sa.getPaletteCopy();
	});
	assert.equal(lines.filter((l) => l.includes("has no palette")).length, 1);
});

test("SetPalette: the default start slot is 4 (:370–373)", () => {
	const pal16 = Array.from({ length: 16 }, (_, i) => new Color(i + 1, i + 1, i + 1, 255));
	const sa = new ScriptedAnimation({ getPalette16: () => pal16 });
	sa.palette = new Palette();
	sa.setPalette(0);
	assert.equal(sa.palette.getColorAt(4).r, 1, "pal16[0] landed at 4");
	assert.equal(
		sa.palette.getColorAt(15).r,
		12,
		"12 PAL16 entries are copied, so 15 takes the twelfth",
	);
	assert.equal(sa.palette.getColorAt(16).r, 0, "and the copy stops there — slot 16 is untouched");
});

test("SetPalette: no palette after the copy returns without touching the gradient (:369–370)", () => {
	let asked = 0;
	const sa = new ScriptedAnimation({
		getPalette16: () => {
			asked++;
			return [];
		},
	});
	sa.setPalette(3);
	assert.equal(asked, 0, "GetPalette16 is not reached when there is no palette");
});

test("SetFullPalette: the twin recurses, and SetFullPalette(int) builds 7-char name + idx (:349–363)", () => {
	const asked = [];
	const pal = new Palette();
	const sa = new ScriptedAnimation({ getPalette: (ref) => (asked.push(ref), pal) });
	sa.twin = new ScriptedAnimation({ getPalette: (ref) => (asked.push(ref), pal) });
	sa.ResName = "SPBLDTOP"; // 8 chars: the format truncates to 7
	sa.setFullPaletteIdx(3);
	assert.deepEqual(asked, ["SPBLDTO3", "SPBLDTO3"], "{:.7}{} drops the eighth character");
	assert.equal(sa.palette, pal);
	assert.equal(sa.twin.palette, pal);
});

test("AlterPalette: no palette means no modification, and the twin recurses (:722–731)", () => {
	const mod = new RGBModifier();
	mod.type = RGBModifier.ADD;
	mod.speed = -1;
	mod.rgb = new Color(10, 20, 30, 0);
	const sa = new ScriptedAnimation();
	assert.doesNotThrow(() => sa.alterPalette(mod));
	assert.equal(sa.palette, null);

	const src = new Palette();
	src.setColor(2, new Color(100, 100, 100, 255));
	const withPal = new ScriptedAnimation();
	withPal.anims[0] = { getFrame: () => frame(src) };
	withPal.twin = new ScriptedAnimation();
	withPal.twin.anims[0] = { getFrame: () => frame(src) };
	withPal.alterPalette(mod);
	assert.equal(withPal.palette.getColorAt(2).r, 110, "the parent was modified");
	assert.equal(withPal.twin.palette.getColorAt(2).r, 110, "and so was the twin");
});

test("SetPalette: the twin gets the same gradient slot (:380–382)", () => {
	const pal16 = Array.from({ length: 16 }, (_, i) => new Color(i + 1, i + 1, i + 1, 255));
	const sa = new ScriptedAnimation({ getPalette16: () => pal16 });
	sa.palette = new Palette();
	sa.twin = new ScriptedAnimation({ getPalette16: () => pal16 });
	sa.twin.palette = new Palette();
	sa.setPalette(0, 4);
	assert.equal(sa.twin.palette.getColorAt(4).r, 1);
	assert.equal(sa.twin.palette.getColorAt(15).r, 12);
});

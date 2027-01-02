// r1855 — DisplayMessage.GetSpeakerColor (DisplayMessage.cpp:151–192), the §7.2 item 8 law
// that had no test. The too-dark fix-up must not write through the palette cache: upstream's
// `auto pal16 = GetPalette16(...)` copies the ColorPal because GetPalette16 returns a
// const reference (Interface.h:402).
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { Color, DisplayMessage, ScriptableType } from "../src/index.js";

// GetPalette16 answers one ColorPal<16>: an array of sixteen colours whose entry 4
// is the "major color" GetSpeakerColor reads (DisplayMessage.cpp:169–176).
function palette(r, g, b) {
	const rows = Array.from({ length: 16 }, () => new Color(0, 0, 0, 0xff));
	rows[4] = new Color(r, g, b, 0xff);
	return rows;
}

const messenger = (over = {}) =>
	new DisplayMessage({
		getPalette16: () => palette(10, 10, 10),
		getString: (ref) => `string ${ref}`,
		...over,
	});

test("GetSpeakerColor returns the actor's default name and major color (DisplayMessage.cpp:151–178)", () => {
	const dm = messenger();
	const speaker = {
		Type: ScriptableType.ST_ACTOR,
		getDefaultName: () => "Imoen",
		getBase: (stat) => (stat === 5 ? 3 : 0),
	};
	const { name, color } = dm.getSpeakerColor(speaker);
	assert.equal(name, "Imoen");
	// NAMEDARK-1: a dark colour is made light enough to read
	assert.deepEqual([color.r, color.g, color.b, color.a], [120, 120, 120, 0xff]);
});

test("GetSpeakerColor does not mutate the cached palette entry (r1855, Interface.h:402)", () => {
	const rows = palette(1, 2, 3);
	const dm = messenger({ getPalette16: () => rows });
	const speaker = {
		Type: ScriptableType.ST_ACTOR,
		getDefaultName: () => "Dark",
		getBase: () => 0,
	};
	const first = dm.getSpeakerColor(speaker);
	assert.deepEqual([first.color.r, first.color.g, first.color.b], [120, 120, 121]);
	// The service's palette entry is untouched, so a second speaker of the same major
	// color is adjusted from the original values, not from a mutated cache.
	assert.deepEqual([rows[4].r, rows[4].g, rows[4].b], [1, 2, 3]);
	const second = dm.getSpeakerColor(speaker);
	assert.deepEqual([second.color.r, second.color.g, second.color.b], [120, 120, 121]);
	assert.notEqual(second.color, first.color, "each call answers its own Color");
});

test("GetSpeakerColor keeps a bright major color as-is and falls back without one", () => {
	const bright = messenger({ getPalette16: () => palette(200, 150, 10) });
	const speaker = {
		Type: ScriptableType.ST_ACTOR,
		getDefaultName: () => "Bright",
		getBase: () => 0,
	};
	const { color } = bright.getSpeakerColor(speaker);
	assert.deepEqual([color.r, color.g, color.b], [200, 150, 10]);

	// No palette service at all → the upstream default 0x80,0,0.
	const bare = messenger({ getPalette16: undefined });
	const fallback = bare.getSpeakerColor(speaker);
	assert.deepEqual(
		[fallback.color.r, fallback.color.g, fallback.color.b, fallback.color.a],
		[0x80, 0, 0, 0xff],
	);
});

test("GetSpeakerColor names trigger/proximity/travel speakers from DialogName (DisplayMessage.cpp:179–184)", () => {
	const dm = messenger();
	for (const Type of [
		ScriptableType.ST_TRIGGER,
		ScriptableType.ST_PROXIMITY,
		ScriptableType.ST_TRAVEL,
	]) {
		const { name, color } = dm.getSpeakerColor({ Type, DialogName: 421 });
		assert.equal(name, "string 421");
		assert.deepEqual([color.r, color.g, color.b, color.a], [0xc0, 0xc0, 0xc0, 0xff]);
	}
});

test("GetSpeakerColor answers an empty name for other scriptables, and a zero colour for none", () => {
	const dm = messenger();
	const other = dm.getSpeakerColor({ Type: ScriptableType.ST_AREA, getDefaultName: () => "x" });
	assert.equal(other.name, "");
	assert.deepEqual(
		[other.color.r, other.color.g, other.color.b, other.color.a],
		[0x80, 0, 0, 0xff],
	);
	const none = dm.getSpeakerColor(null);
	assert.equal(none.name, "");
	assert.deepEqual([none.color.r, none.color.g, none.color.b, none.color.a], [0, 0, 0, 0]);
});

test("NAMEDARK-1: a dark name keeps its tint, and a light one is left alone", () => {
	const speaker = { Type: ScriptableType.ST_ACTOR, getDefaultName: () => "X", getBase: () => 0 };
	const of = (r, g, b) =>
		messenger({ getPalette16: () => palette(r, g, b) }).getSpeakerColor(speaker).color;
	const green = of(20, 70, 20);
	assert.ok(green.g > green.r && green.r === green.b, "still green");
	assert.ok(Math.abs(0.3 * green.r + 0.59 * green.g + 0.11 * green.b - 120) <= 1);
	const light = of(200, 160, 90);
	assert.deepEqual([light.r, light.g, light.b], [200, 160, 90]);
});

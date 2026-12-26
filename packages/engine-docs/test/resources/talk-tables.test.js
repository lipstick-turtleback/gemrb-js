// SPDX-License-Identifier: GPL-2.0-or-later
// Pins the byte contract of packages/engine-docs/mechanics/resources/talk-tables.md: the 18-byte header,
// the 26-byte directory stride, the pool arithmetic (B + start/length), the decoder choice, the
// opening refusals, and the result law that turns caller masks into text, prefix, trimming and
// playback. The sound-only row at the end pins a documented port deviation, not the C++ law.
import assert from "node:assert/strict";
import test from "node:test";
import {
	getAudioPlayback,
	getAudioSettings,
	getStrrefHandle,
	setAudioPlayback,
	setAudioSettings,
	setStrrefHandle,
} from "@gemrb-js/engine/core/Interface.js";
import { SFXChannel } from "@gemrb-js/formats/core/Audio/AudioSettings.js";
import { STRING_FLAGS as F } from "@gemrb-js/formats/core/StringMgr.js";
import { parseTlkSync, TLKImporter } from "@gemrb-js/formats/plugins/TLKImporter/TLKImporter.js";

const encoder = new TextEncoder();

function build(entries, { language = 0, count, base } = {}) {
	const pool = 18 + 26 * entries.length;
	const texts = entries.map((e) => encoder.encode(e.text ?? ""));
	const bytes = new Uint8Array(pool + texts.reduce((sum, t) => sum + t.length, 0));
	bytes.set(encoder.encode("TLK V1  "));
	const view = new DataView(bytes.buffer);
	view.setUint16(8, language, true);
	view.setUint32(10, count ?? entries.length, true);
	view.setUint32(14, base ?? pool, true);
	let at = pool;
	entries.forEach((e, i) => {
		const p = 18 + 26 * i;
		view.setUint16(p, e.flags ?? 1, true);
		bytes.set(encoder.encode((e.sound ?? "").padEnd(8, "\0")), p + 2);
		view.setUint32(p + 18, at - pool, true);
		view.setUint32(p + 22, texts[i].length, true);
		bytes.set(texts[i], at);
		at += texts[i].length;
	});
	return bytes;
}

const fileOf = (bytes) => ({
	name: "dialog.tlk",
	size: bytes.length,
	readSync: (offset, length) => bytes.slice(offset, offset + length),
});

test("header, 26-byte directory stride and pool-relative spans", () => {
	const bytes = build([
		{ text: "one" },
		{ text: "two", flags: 1 | 2, sound: "AMBIENT1" },
		{ text: "A\u00e9", flags: 1 | 4 },
	]);
	const tlk = parseTlkSync(fileOf(bytes));
	assert.deepEqual([tlk.count, tlk.stringsOffset, tlk.language], [3, 18 + 26 * 3, 0]);
	// Row 2 starts at 18 + 2 * 26 = 70; its span is the last three bytes of the pool.
	assert.deepEqual(tlk.getEntrySync(2), {
		flags: 1 | 4,
		soundRef: "",
		offset: 6,
		length: 3,
	});
	assert.equal(tlk.getEntrySync(1).soundRef, "AMBIENT1");
	// The default decoder is Windows-1252, so the two UTF-8 bytes stay two characters.
	assert.deepEqual(
		[tlk.getStringSync(0), tlk.getStringSync(1), tlk.getStringSync(2)],
		["one", "two", "A\u00c3\u00a9"],
	);
	assert.equal(parseTlkSync(fileOf(bytes), { encoding: "utf-8" }).getStringSync(2), "A\u00e9");
	assert.equal(tlk.getEntrySync(3), null);
	assert.equal(tlk.getStringSync(-1), "");
});

test("opening refuses a wrong signature, an oversized count and out-of-file bounds", () => {
	const good = build([{ text: "x" }]);
	const bad = good.slice();
	bad[6] = 0x00; // "TLK V1  " needs both trailing spaces
	assert.throws(() => parseTlkSync(fileOf(bad)), /TLK V1/);
	const many = build([{ text: "x" }], { count: 450000 });
	assert.throws(() => parseTlkSync(fileOf(many)), /too many strings/i);
	const poolLate = build([{ text: "x" }], { base: 4096 });
	assert.throws(() => parseTlkSync(fileOf(poolLate)), /string data offset/i);
	const shortTable = build([{ text: "x" }], { count: 5 });
	assert.throws(() => parseTlkSync(fileOf(shortTable)), /entry table/i);
});

function importer(entries, services = {}) {
	return new TLKImporter({ getEntry: (ref) => entries[ref] ?? null, ...services });
}

test("caller masks select text, prefix, trimming and playback order", () => {
	const entries = [
		{ text: "zero", flags: 1 },
		{ text: "line\n", flags: 1 },
		{ text: "", flags: 1 },
		{ text: "hidden", flags: 0 },
		{ text: "voiced", flags: 1 | 2, soundRef: "ERROR01" },
	];
	const tlk = importer(entries);
	// Zero without ALLOW_ZERO is the auxiliary branch: no row is read, but the caller's
	// STRREFON prefix still applies (step 3, "this branch still reaches formatting").
	assert.equal(tlk.getString(0), "");
	assert.equal(tlk.getString(0, F.STRREFON | F.SOUND | F.SPEECH), "0: ");
	assert.equal(tlk.getString(0, F.ALLOW_ZERO), "zero");
	assert.equal(tlk.getString(0, F.ALLOW_ZERO | F.STRREFON), "0: zero");
	assert.equal(tlk.getString(2, F.STRREFON | F.SOUND), "", "zero length returns before the prefix");
	assert.equal(tlk.getString(3, F.SOUND), "", "row flag 1 clear suppresses the text");
	assert.equal(tlk.getString(4, F.STRREFON), "4: voiced");

	tlk.probeEndingNewline();
	assert.equal(tlk.hasEndingNewline, true);
	assert.equal(tlk.getString(1), "line");
	const crlf = importer([{}, { text: "line\r\n", flags: 1 }]);
	crlf.probeEndingNewline();
	assert.equal(crlf.getString(1), "line\r", "a CR before the LF survives the trim");
});

test("audio obeys row flag 2, SOUND, ERROR naming, SPEECH and the stored handle", () => {
	const calls = [];
	setAudioSettings({ configPresetDialog: (channel) => ({ channel }) });
	setAudioPlayback({
		play: (sound, config) => {
			calls.push(["play", sound, config.channel]);
			return { sound };
		},
		playSpeech: (sound, config, interrupt) =>
			calls.push(["speech", sound, config.channel, interrupt]),
	});
	const tlk = importer(
		[
			{ text: "zero", flags: 1 },
			{ text: "voiced", flags: 1 | 2, soundRef: "ERROR01" },
			{ text: "plain", flags: 1 | 2, soundRef: "GORION1" },
			{ text: "silent", flags: 1, soundRef: "GORION1" },
		],
		{ audio: { getAudioPlayback, getAudioSettings, setStrrefHandle } },
	);
	setStrrefHandle(null);
	assert.equal(tlk.getString(3, F.SOUND), "silent", "row flag 2 clear");
	assert.equal(tlk.getString(1, F.STRREFON), "1: voiced", "SOUND not requested");
	tlk.getString(1, F.SOUND);
	assert.deepEqual(calls, [["play", "ERROR01", SFXChannel.NARRATOR]]);
	assert.deepEqual(getStrrefHandle(), { sound: "ERROR01" });
	calls.length = 0;
	tlk.getString(2, F.SOUND);
	assert.deepEqual(calls, [["play", "GORION1", SFXChannel.DIALOG]]);
	calls.length = 0;
	tlk.getString(2, F.SOUND | F.SPEECH);
	tlk.getString(2, F.SOUND | F.SPEECH | F.ALLOW_ZERO);
	assert.deepEqual(calls, [
		["speech", "GORION1", SFXChannel.DIALOG, true],
		["speech", "GORION1", SFXChannel.DIALOG, false],
	]);
	assert.equal(getStrrefHandle(), null, "SPEECH clears the stored handle");
	setAudioPlayback(null);
	setAudioSettings(null);
});

test("documented deviation: a sound-only row never reaches the audio branch", () => {
	// TLKImporter.cpp:382–398 reads the span for a positive length and then plays when
	// (type & 2) && SOUND && SoundResRef is set, even with the text bit clear. The port
	// returns at `!entry?.text` first, so this row stays silent (talk-tables.md port boundaries).
	const calls = [];
	setAudioSettings({ configPresetDialog: (channel) => ({ channel }) });
	setAudioPlayback({ play: (sound) => calls.push(sound) });
	const tlk = importer([
		{ text: "x", flags: 1 },
		{ text: "", flags: 2, soundRef: "AMBIENT1" },
	]);
	assert.equal(tlk.getString(1, F.SOUND | F.STRREFON), "");
	assert.deepEqual(calls, []);
	setAudioPlayback(null);
	setAudioSettings(null);
});

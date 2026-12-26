// SPDX-License-Identifier: GPL-2.0-or-later
// r1630 — sound container dispatch (the live-boot "ACM decode failed … Invalid ACM
// signature" lines for AM0604/AM0604B were real, legitimately-Ogg BG2:EE sounds).
//
//  - isAcmSound: ACMReader::Import's signature test (ACMReader.cpp:18–27)
//  - oggSoundInfo: OGGReader::Import header/ov_pcm_total port (OGGReader.cpp:61–110)
//  - soundDurationMs: ResourceManager's try-each-reader dispatch
//    (ResourceManager.cpp:207–220) now covers Ogg, so EE voice waits are not 0
//  - real-data pin on BG2:EE AM0604/AM0604B (Ogg bytes inside .wav resources)

import assert from "node:assert/strict";
import test from "node:test";
import { isAcmSound } from "@gemrb-js/formats/plugins/ACMReader/ACMReader.js";
import { isOggSound, oggSoundInfo } from "@gemrb-js/formats/plugins/OGGReader/OGGReader.js";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import { soundDurationMs } from "../src/boot.js";

const ACM_SIGNATURE = 0x01032897;
const bytesOf = (...values) => new Uint8Array(values);
const ascii = (text) => [...text].map((c) => c.charCodeAt(0));

/** One Ogg page: header + lacing table + body (the fields OGGReader reads). */
function oggPage(body, { granule = 0, segments = null } = {}) {
	const lacing = segments ?? [body.length];
	const out = new Uint8Array(27 + lacing.length + body.length);
	out.set(ascii("OggS"), 0);
	out[4] = 0; // stream structure version
	out[5] = 0; // header type
	const view = new DataView(out.buffer);
	view.setUint32(6, granule % 4294967296, true); // granule position, low half
	view.setUint32(10, Math.floor(granule / 4294967296), true); // high half
	out[26] = lacing.length;
	out.set(lacing, 27);
	out.set(body, 27 + lacing.length);
	return out;
}

/** Vorbis identification packet: 0x01 "vorbis", version, channels, rate, … */
function vorbisIdHeader({ channels = 2, sampleRate = 22050 } = {}) {
	const head = new Uint8Array(16);
	head[0] = 0x01;
	head.set(ascii("vorbis"), 1); // :1–6
	const view = new DataView(head.buffer);
	view.setUint32(7, 0, true); // vorbis_version
	head[11] = channels;
	view.setUint32(12, sampleRate, true);
	return head;
}

function oggStream({ channels = 2, sampleRate = 22050, frames = 22050 } = {}) {
	const head = oggPage(vorbisIdHeader({ channels, sampleRate }), { granule: 0 });
	const body = new Uint8Array([0xde, 0xad, 0xbe, 0xef]);
	const data = oggPage(body, { granule: frames });
	const out = new Uint8Array(head.length + data.length);
	out.set(head, 0);
	out.set(data, head.length);
	return out;
}

test("isAcmSound: WAVC wrapper and raw IP_ACM signature only", () => {
	assert.equal(isAcmSound(bytesOf(...ascii("WAVC"), 0, 0, 0)), true, "WAVC wrapper");
	assert.equal(
		isAcmSound(
			bytesOf(
				ACM_SIGNATURE & 0xff,
				(ACM_SIGNATURE >>> 8) & 0xff,
				(ACM_SIGNATURE >>> 16) & 0xff,
				(ACM_SIGNATURE >>> 24) & 0xff,
			),
		),
		true,
		"raw ACM",
	);
	assert.equal(isAcmSound(bytesOf(...ascii("RIFF"), 0, 0, 0)), false, "PCM WAV is WAVReader's");
	assert.equal(isAcmSound(bytesOf(...ascii("OggS"), 0, 0, 0)), false, "Ogg is OGGReader's");
	assert.equal(isAcmSound(undefined), false, "no bytes");
	assert.equal(isAcmSound(bytesOf(0x57, 0x41)), false, "short buffer");
});

test("isOggSound: page capture pattern, case-insensitive like strnicmp (OGGReader.cpp:63–67)", () => {
	assert.equal(isOggSound(bytesOf(...ascii("OggS"), 0)), true);
	assert.equal(isOggSound(bytesOf(...ascii("OGGS"), 0)), true);
	assert.equal(isOggSound(bytesOf(...ascii("RIFF"), 0)), false);
	assert.equal(isOggSound(bytesOf(0x4f)), false);
});

test("oggSoundInfo: identification header + last-page granule → SoundMgr length law", () => {
	const bytes = oggStream({ channels: 2, sampleRate: 22050, frames: 44100 });
	const info = oggSoundInfo({ name: "test.ogg", bytes });
	assert.equal(info.channels, 2);
	assert.equal(info.sampleRate, 22050);
	assert.equal(info.frames, 44100);
	assert.equal(info.samples, 88200, "samples counts every channel (OGGReader.cpp:107)");
	assert.equal(info.lengthMs, 2000, "(frames * 1000) / rate, truncated (SoundMgr.h:29–35)");
});

test("oggSoundInfo: unset (-1) granule pages are skipped, a set one wins", () => {
	const id = oggPage(vorbisIdHeader(), { granule: 0 });
	const unset = oggPage(new Uint8Array([1, 2]), { granule: 4294967296 * 4294967295 + 4294967295 });
	const data = oggPage(new Uint8Array([3, 4]), { granule: 11025 });
	const bytes = new Uint8Array(id.length + unset.length + data.length);
	bytes.set(id, 0);
	bytes.set(unset, id.length);
	bytes.set(data, id.length + unset.length);
	assert.equal(oggSoundInfo({ bytes }).frames, 11025);
});

test("oggSoundInfo: truncated body and missing identification header fail loudly", () => {
	const bytes = oggStream({ frames: 100 });
	assert.throws(
		() => oggSoundInfo({ bytes: bytes.subarray(0, bytes.length - 2) }),
		/Truncated OGG page body/,
	);
	const notVorbis = oggPage(new Uint8Array(20), { granule: 0 });
	notVorbis[27] = 0x05; // not the identification packet
	assert.throws(() => oggSoundInfo({ bytes: notVorbis }), /Missing OGG identification header/);
	assert.throws(
		() => oggSoundInfo({ bytes: bytesOf(...ascii("RIFF"), 0, 0) }),
		/Invalid OGG signature/,
	);
});

test("soundDurationMs: dispatch prefers Ogg over the ACM/WAV branches", () => {
	const bytes = oggStream({ channels: 1, sampleRate: 22050, frames: 8820 });
	assert.equal(soundDurationMs(bytes), 400, "(8820 / 1) * 1000 / 22050");
	// a stream with no set granule is 0 frames, not a crash (OV_EINVAL → 0)
	const idOnly = oggPage(vorbisIdHeader());
	assert.equal(soundDurationMs(idOnly), 0);
});

test("soundDurationMs: an unclaimed container stays 0 (no reader accepts it)", () => {
	assert.equal(soundDurationMs(bytesOf(...ascii("MP3!"), 0, 0, 0, 0)), 0);
});

const EE_ENABLED = process.env.GRB_TEST_EE === "1";
const EE_GAME = gameFolder("Baldur's Gate II Enhanced Edition");

test("BG2:EE AM0604/AM0604B are Ogg bytes in .wav resources and report real lengths", {
	skip: EE_ENABLED ? false : "set GRB_TEST_EE=1 to use local BG2:EE data",
}, async () => {
	const { createGameSources } = await import("../src/core/Resources/game-sources.js");
	const { extToType } = await import("@gemrb-js/formats/core/Resources/resource-types.js");
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const filesystem = new NodeFilesystem(EE_GAME);
	const { scheduler } = await createGameSources(
		filesystem,
		{ gamePath: filesystem.root },
		{ compression: nodeCompression },
	);
	for (const [res, ms] of [
		["AM0604", 18240],
		["AM0604B", 7888],
	]) {
		const bytes = scheduler.getBytesSync(res, extToType("wav"));
		assert.ok(bytes?.length, `${res}.wav present`);
		assert.equal(isOggSound(bytes), true, `${res}.wav is an Ogg stream (OGGReader.cpp:161–166)`);
		assert.equal(isAcmSound(bytes), false, `${res}.wav is not ACM`);
		assert.equal(soundDurationMs(bytes), ms, `${res} length from the Ogg granule`);
	}
});

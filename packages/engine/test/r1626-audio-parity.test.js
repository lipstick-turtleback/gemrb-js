// r1626 audio parity fixes — pins for docs/engine/audit-r1625-audio-report.md
//  EA-D1 playSpeech interrupt default · SD-1/SD-2 soundDurationMs WAV law ·
//  SD-6 RIFF case-sensitive · D3 re-enqueue halts previous node · D9 refusal log ·
//  D5 setVolume composes channelVolume · EA-D3 isEqualTo by value ·
//  EA-D4 music volume default 100 · MP-D2 count cap + EOF break · MP-D6 fillVar consumed
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { createHostAudioBackend, soundDurationMs } from "../src/boot.js";
import { Ambient } from "../src/core/Audio/Ambient.js";
import { MusicLoop } from "../src/core/Audio/MusicLoop.js";
import { AudioPlayback } from "../src/core/Audio/Playback.js";
import { setAudioDriver, setAudioSettings, setAudioSpatialMonitor } from "../src/core/Interface.js";
import { LogLevel } from "../src/core/Logging/Logger.js";
import { MUSImporter } from "../src/plugins/MUSImporter/MUSImporter.js";
import { parseWavHeader } from "../src/plugins/WAVReader/WAVReader.js";

// ---------- EA-D1: PlaySpeech default interrupt = true (Playback.h:50) ----------

test("r1626 EA-D1: playSpeech defaults interrupt=true — the playing speech is stopped (Actions.cpp:1939)", () => {
	const calls = [];
	const speechSource = {
		stop: () => calls.push("stop"),
		reconfigure: () => {},
		enqueue: () => {},
		hasFinishedPlaying: () => false,
	};
	setAudioDriver({
		createPlaybackSource: (config, persistent) => (persistent ? speechSource : {}),
		loadSound: (sound) => ({
			bytes: sound.bytes,
			length: 10,
			name: sound.name,
			disposable: () => true,
		}),
	});
	setAudioSettings(null);
	const playback = new AudioPlayback([], {
		loadSoundResource: (ref) => ({ bytes: new Uint8Array([1]), getLengthMs: () => 10, name: ref }),
		currentAreaName: () => "AR0000",
	});
	setAudioSpatialMonitor(null);
	playback.playSpeech("sp1", {}); // first play — creates the speech source
	calls.length = 0;
	playback.playSpeech("sp2", {}); // no third arg — upstream default interrupt=true
	assert.deepEqual(calls, ["stop"], "interrupt defaulted to true → previous speech halted");
});

// ---------- SD-1/SD-2/SD-3: soundDurationMs WAV law ----------

function wavFile({ channels = 1, rate = 8000, bits = 16, dataLen = 1600, fmtLen = 16 }) {
	const fmt = new Uint8Array(18);
	const v = new DataView(fmt.buffer);
	v.setUint16(0, 1, true);
	v.setUint16(2, channels, true);
	v.setUint32(4, rate, true);
	v.setUint16(14, bits, true);
	const head = new Uint8Array(12 + 8 + fmtLen + 8 + dataLen);
	const w = (o, s) => {
		for (let i = 0; i < s.length; i++) head[o + i] = s.charCodeAt(i);
	};
	w(0, "RIFF");
	head.set(new Uint8Array(new Uint32Array([4 + 8 + fmtLen + 8 + dataLen]).buffer), 4);
	w(8, "WAVE");
	w(12, "fmt ");
	head.set(new Uint8Array(new Uint32Array([fmtLen]).buffer), 16);
	head.set(fmt.subarray(0, fmtLen), 20);
	const d = 20 + fmtLen;
	w(d, "data");
	head.set(new Uint8Array(new Uint32Array([dataLen]).buffer), d + 4);
	return head;
}

test("r1626 SD-1: 8-bit stereo WAV duration divides by channels exactly once (SoundMgr.h:34)", () => {
	// dataLen 1600 bytes, 8-bit stereo → samples = 1600, /2 channels = 800, ×1000/8000 = 100 ms
	const ms = soundDurationMs(wavFile({ channels: 2, bits: 8, dataLen: 1600 }));
	assert.equal(ms, 100, "oracle: samples=dataLength (8-bit), single /channels");
});

test("r1626 SD-2: channels=0 / rate=0 → 0, never Infinity (SoundMgr.h:31–33)", () => {
	const fmt = new Uint8Array(16);
	const v = new DataView(fmt.buffer);
	v.setUint16(0, 1, true);
	v.setUint16(2, 0, true); // zero channels (short-fmt zero-fill can produce this)
	v.setUint32(4, 8000, true);
	v.setUint16(14, 0, true); // zero bits
	const head = wavFile({ channels: 0, bits: 0, dataLen: 100 });
	head.set(fmt.subarray(0, 16), 20); // force zeroed fields into a full fmt chunk
	assert.equal(soundDurationMs(head), 0, "guarded, not Infinity/NaN");
});

test("r1626 SD-6 disproven: RIFF check stays case-INsensitive — oracle uses strnicmp (WAVReader.cpp:120)", () => {
	const lower = wavFile({});
	lower[0] = "r".charCodeAt(0); // lowercase riff
	assert.equal(
		parseWavHeader(lower).sampleRate,
		8000,
		"strnicmp is case-insensitive; the :134 memcmp re-reads identical bytes",
	);
	assert.equal(parseWavHeader(wavFile({})).sampleRate, 8000);
});

// ---------- EA-D3: Ambient operator== compares origin by value (Ambient.h:26) ----------

test("r1626 EA-D3: Ambient.isEqualTo compares origin by value", () => {
	const a = new Ambient();
	a.origin = { x: 3, y: 4 };
	a.name = "amb";
	const b = new Ambient();
	b.origin = { x: 3, y: 4 };
	b.name = "amb";
	assert.equal(a.isEqualTo(b), true, "same coordinates, distinct objects");
	b.origin = { x: 3, y: 5 };
	assert.equal(a.isEqualTo(b), false);
});

// ---------- EA-D4: music volume default 100 (AudioSettings.cpp:87) ----------

test("r1626 EA-D4: MusicLoop volume falls back to 100, not 0, when settings lack it", () => {
	const volumes = [];
	setAudioDriver({
		createStreamable: () => ({
			feed: () => true,
			hasProcessed: () => false,
			pause() {},
			resume() {},
			reclaim() {},
			stop() {},
			setVolume: (v) => volumes.push(v),
		}),
		getStreamMode: () => 0,
	});
	setAudioSettings({ configPresetMusic: () => ({}) }); // no getMusicVolume
	const loop = new MusicLoop();
	loop.updateVolume();
	assert.deepEqual(volumes, [100], "AudioSettings.cpp:87 Get(name, 100) default");
});

// ---------- seam: D3 re-enqueue halts previous node, D9 refusal logged, D5 volume compose ----------

function fakeHost({ refuse = false } = {}) {
	const calls = { playSound: [], stopSound: [], setVolume: [], fadeOut: [] };
	let seq = 100;
	const audio = {
		playSound: (bytes, opts) => {
			calls.playSound.push({ bytes, opts });
			return refuse ? 0 : seq++;
		},
		stopSound: (h) => calls.stopSound.push(h),
		setVolume: (h, v) => calls.setVolume.push([h, v]),
		setPlaybackRate: () => {},
		setPosition: () => {},
		fadeOut: (h, ms) => calls.fadeOut.push([h, ms]),
		createMusicStream: () => null,
	};
	return { audio, calls };
}

test("r1626 D3: re-enqueue on a live source halts the previous host node (SDLAudio.cpp:101–128)", () => {
	const { audio, calls } = fakeHost();
	const logs = [];
	const backend = createHostAudioBackend({
		audio,
		getMilliseconds: () => 0,
		log: (l, m) => logs.push([l, m]),
	});
	const buf = backend.loadSound({ bytes: new Uint8Array([9]), getLengthMs: () => 5000, name: "a" });
	const src = backend.createPlaybackSource({ loop: true });
	src.enqueue(buf);
	assert.equal(calls.playSound.length, 1);
	src.enqueue(buf); // re-enqueue without stop — speech path (Playback.cpp:170–175)
	assert.deepEqual(
		calls.stopSound,
		[100],
		"previous host node halted (Mix_PlayChannel on owned channel)",
	);
	assert.equal(calls.playSound.length, 2);
	assert.equal(buf.disposable(), false, "new buffer in use");
});

test("r1626 D9: host play refusal (handle 0) logs an ERROR naming the buffer (SDLAudio.cpp:113–116)", () => {
	const { audio } = fakeHost({ refuse: true });
	const logs = [];
	const backend = createHostAudioBackend({
		audio,
		getMilliseconds: () => 0,
		log: (l, m) => logs.push([l, m]),
	});
	const src = backend.createPlaybackSource({ loop: false });
	src.enqueue(
		backend.loadSound({ bytes: new Uint8Array([1]), getLengthMs: () => 10, name: "mysnd" }),
	);
	assert.ok(
		logs.some(([l, m]) => l === LogLevel.ERROR && m.includes("mysnd")),
		"refusal logged with the buffer name",
	);
});

test("r1626 D5: setVolume composes the enqueue-time channelVolume (SDLAudio.cpp:108,193–196)", () => {
	const { audio, calls } = fakeHost();
	const backend = createHostAudioBackend({ audio, getMilliseconds: () => 0, log: () => {} });
	const src = backend.createPlaybackSource({ loop: false, channelVolume: 50, masterVolume: 100 });
	src.enqueue(
		backend.loadSound({ bytes: new Uint8Array([1]), getLengthMs: () => 1000, name: "v" }),
	);
	assert.equal(calls.playSound[0].opts.volume, 0.5, "enqueue gain = master*channel");
	src.setVolume(80); // SetVolume percent applies to the channel; chunk factor persists
	assert.ok(
		Math.abs(calls.setVolume.at(-1)[1] - 0.4) < 1e-9,
		"0.8 * 0.5 channelVolume, not 0.8 alone",
	);
});

// ---------- MP-D2 / MP-D6: MUSImporter count cap, EOF break, fillVar consumed ----------

function musReader(lines) {
	let i = 0;
	return { readLine: () => (i < lines.length ? lines[i++] : null) };
}

test("r1626 MP-D2: count line capped at 4 chars (ReadLine(line,5), DataStream.cpp:120) and EOF breaks the loop", () => {
	const mus = new MUSImporter({
		services: {
			openPlaylist: () => musReader(["My Playlist", "2000000000", "song1", "song2"]), // truncated file
			getSound: () => null,
			audioDriverName: "sdl",
		},
		gamePath: "game",
	});
	mus.plName = "zzz"; // isCurrentPlayList matches empty plName (MUSImporter.cpp:267–268 quirk)
	assert.equal(mus.openPlaylist("test"), true);
	assert.equal(
		mus.playlist.length,
		2,
		"EOF after 2 entries stops despite count=2000 (capped from 2000000000)",
	);
	assert.equal(mus.playlist[0].PLFile, "song1");
	assert.equal(mus.playlist[1].PLFile, "song2");
});

test("r1626 MP-D6: >9-char token — value capped at 9, parse index advances past the whole token", () => {
	const mus = new MUSImporter({
		services: {
			openPlaylist: () => musReader(["P", "1", "longfiletoken12345 tag loop end"]),
			getSound: () => null,
			audioDriverName: "sdl",
		},
		gamePath: "game",
	});
	mus.plName = "zzz";
	assert.equal(mus.openPlaylist("t"), true);
	const e = mus.playlist[0];
	assert.equal(e.PLFile, "longfilet", "MUSString cap at 9 chars (:53–60)");
	// with the old capped-length advance, i landed mid-token and PLTag became "oken12345"
	assert.equal(e.PLTag, "tag", "index advanced by the RAW token length (:55–63)");
	assert.equal(e.PLLoop, "loop");
});

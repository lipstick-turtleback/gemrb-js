// MusicLoop + MUSImporter law pins — MusicLoop.cpp, MUSImporter.cpp.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { MUSImporter } from "@gemrb-js/formats/plugins/MUSImporter/MUSImporter.js";
import { MusicLoop } from "../src/core/Audio/MusicLoop.js";
import { setAudioDriver, setAudioSettings, setMusicMgr } from "../src/core/Interface.js";

function streamStub() {
	return {
		chunks: [],
		volumes: [],
		reclaims: 0,
		pauses: 0,
		stops: 0,
		processed: false,
		feed(format, pcm) {
			this.chunks.push({ format, pcm });
			return true;
		},
		hasProcessed() {
			return this.processed;
		},
		reclaim() {
			this.reclaims++;
		},
		pause() {
			this.pauses++;
		},
		resume() {},
		stop() {
			this.stops++;
		},
		setVolume(v) {
			this.volumes.push(v);
		},
	};
}

function musicStub(sampleRate = 44100, frames = 1000) {
	let offset = 0;
	return {
		ready: true,
		getSampleRate: () => sampleRate,
		// r1626 MP-D1: cnt is in flat interleaved shorts (SoundMgr.h:29 read_samples
		// contract; MusicLoop.cpp:115 passes loadBuffer.size() in shorts). The stub
		// holds frames*2 shorts.
		readSamples(dst, cnt) {
			const total = frames * 2;
			const n = Math.min(cnt, total - offset);
			if (n <= 0) return 0;
			for (let i = 0; i < n; i++) dst[i] = 7;
			offset += n;
			return n;
		},
	};
}

function loopStub(stream) {
	setAudioDriver({
		createStreamable: () => stream,
		getStreamMode: () => 0, // POLLING (AudioBackend.h:78)
	});
	setAudioSettings({
		configPresetMusic: () => ({ channelVolume: 80, masterVolume: 100 }),
		getMusicVolume: () => 70,
	});
	return new MusicLoop();
}

test("Load sets the fixed 16-bit stereo format and an even chunk buffer (:40–49)", () => {
	const stream = streamStub();
	const loop = loopStub(stream);
	loop.load(musicStub(22050));
	assert.equal(loop.currentFormat.bits, 16, ":40");
	assert.equal(loop.currentFormat.channels, 2, ":41 garbage guard");
	assert.equal(loop.currentFormat.sampleRate, 22050, ":42");
	// bytes for 125ms = 22050*2*2*125/1000 = 11025 shorts? no: bytes; /2 → 5512 (odd-adjust :45-48)
	assert.equal(loop.loadBuffer.length, 5512, ":44–49 even half-size");
	assert.equal(stream.reclaims, 1, ":54");
	assert.equal(loop.rampUp, true, ":52");
});

test("ramp-up primes eight buffers; polling pacing honored (:86–101)", () => {
	const stream = streamStub();
	const loop = loopStub(stream);
	loop.load(musicStub(44100, 20000));
	loop.tick(0); // volume + ramp 8 (:96–100)
	// 20000 frames = 40000 shorts; chunks of 11025 → 3 full + 1 short → stop (:128–130)
	assert.equal(stream.chunks.length, 4, ":99 ramp until exhausted (shorts law, r1626 MP-D1)");
	assert.equal(stream.volumes[0], 70, ":96 music volume percent");
	assert.equal(loop.rampUp, false, ":100");
	// too soon: no work (:87 30ms poll)
	loop.tick(10);
	assert.equal(stream.chunks.length, 4);
	loop.tick(30);
	assert.equal(stream.chunks.length, 4, "not processed → no refill (:103)");
});

test("exhausted stream hands the playlist to MusicMgr::PlayNext (:103–107)", () => {
	const stream = streamStub();
	const loop = loopStub(stream);
	loop.load(musicStub(44100, 30)); // tiny track
	loop.tick(30); // ramp: first read lands short (:128–130)
	assert.equal(stream.chunks.length, 1, "ramp stops on a short read");
	let nextCount = 0;
	setMusicMgr({ playNext: () => nextCount++ }); // Interface holder (:1109)
	stream.processed = true;
	loop.tick(60);
	assert.equal(nextCount, 1, ":104 MusicMgr::PlayNext on exhaustion");
	loop.tick(90);
	assert.equal(nextCount, 2, ":104 again once the queue drains");
});

test("Stop clears the current track (:71–77)", () => {
	const stream = streamStub();
	const loop = loopStub(stream);
	loop.load(musicStub());
	loop.stop();
	assert.equal(stream.stops, 1, ":73");
	assert.equal(loop.currentMusic, null, ":74–76");
});

// --- MUSImporter ---

function playlistText(body) {
	const lines = (Array.isArray(body) ? body : body.split("\n")).flatMap((l) => l.split("\n"));
	let i = 0;
	return { readLine: () => (i < lines.length ? lines[i++] : null) };
}

function importerStub(opts = {}) {
	const played = [];
	const loop = {
		loads: [],
		stops: 0,
		load(m) {
			this.loads.push(m);
		},
		stop() {
			this.stops++;
		},
	};
	const importer = new MUSImporter({
		gamePath: "/game",
		services: {
			openPlaylist: opts.openPlaylist ?? (() => null),
			getSound:
				opts.getSound ??
				((name) => {
					played.push(name);
					return { name };
				}),
			musicLoop: loop,
			audioDriverName: opts.audioDriverName ?? "webaudio",
		},
	});
	return { importer, played, loop };
}

test("music cut off by a film goes on after it, and only then (FILMMUSIC-1)", () => {
	const { importer, played } = importerStub({
		openPlaylist: () => playlistText("THEME\n2\nA\nB"),
	});
	importer.switchPlayList("THEME.mus", true);
	importer.hardEnd(); // Interface.cpp:2134–2136
	importer.start(); // Interface.cpp:2244–2246
	assert.deepEqual(played, ["THEME/THEMEA", "THEME/THEMEA"], "not '/A'");
	assert.equal(importer.isCurrentPlayList("THEME.mus"), true);
	// a second film, in a place whose music had been stopped before
	importer.hardEnd();
	importer.hardEnd();
	importer.start();
	assert.equal(played.length, 2);
	assert.equal(importer.isPlaying(), false);
	importer.switchPlayList("THEME.mus", true);
	assert.equal(played.length, 3, "and the playlist opens again when it is asked for");
});

test("OpenPlaylist parses fields per the cpp token walk (cpp:78–137)", () => {
	const { importer } = importerStub({
		openPlaylist: () =>
			playlistText(
				[
					"AR0601 ",
					"3",
					"mx0000 some_tag end", // tag=some_tag, loop=end, plend="" (:97–128)
					"mx0001@mx0000 end", // '@' glued: file absorbs it (:97–102)
					"mx0002 end", // tag=end
				].join("\n"),
			),
	});
	assert.equal(importer.openPlaylist("AR0601.mus"), true);
	assert.equal(importer.plName, "AR0601", "trailing blanks trimmed (:79–86)");
	assert.equal(importer.playlist.length, 3);
	assert.equal(importer.playlist[0].PLFile, "mx0000");
	assert.equal(importer.playlist[0].PLTag, "some_tag"); // :106
	assert.equal(importer.playlist[0].PLLoop, "end", "loop taken from the third token (:112)");
	assert.equal(importer.playlist[0].PLEnd, "", ":128 — no fourth token");
	assert.equal(importer.playlist[1].PLFile, "mx0001@mx", "MUSString caps at 9 chars (:53–60)");
	assert.equal(importer.playlist[2].PLTag, "end");
});

test("Start: unmatched loop leaves plNext unset; sequential wraps (:141–158)", () => {
	const { importer, played } = importerStub({
		openPlaylist: () => playlistText("PL\n2\nMX0000 MX0001 MX0001 end\nMX0001"),
	});
	importer.openPlaylist("PL.mus");
	// entry0: loop="MX0001" matches entry1 (:146–151)
	importer.start();
	assert.equal(importer.plNext, 1, "loop tag points at entry 1");
	// AUD-F2 (r2111): `PlayMusic` takes an `ieVariable` (MUSImporter.h:44), whose CMP is
	// `strnicmp` — so "MX0000" matches the **iwd** arm, not the bg2 fallback the old
	// expectation pinned (case-sensitive `startsWith`).
	assert.deepEqual(played, ["mx0000/MX0000"], "ieVariable BeginsWith is case-insensitive");
	assert.equal(importer.isPlaying(), true);
	// sequential case: entry0 loop empty → next wraps (:152–155)
	const { importer: imp2 } = importerStub({
		openPlaylist: () => playlistText(["PL\n1\nMX0000"]),
	});
	imp2.openPlaylist("PL.mus");
	imp2.start();
	assert.equal(imp2.plNext, 0, "single-entry wrap (:154–155)");
});

test("a playlist finds its loop in any case, and repeats a piece whose loop is missing (MUSLOOP-1)", () => {
	const play = (text) => {
		const { importer, played } = importerStub({ openPlaylist: () => playlistText(text) });
		importer.openPlaylist("PL.mus");
		importer.start();
		for (let i = 0; i < 3; i++) importer.playNext();
		return played;
	};
	const chants = play("chants\n1\nA chants a"); // as BG1:EE has it
	assert.deepEqual(chants, Array(4).fill("chants/chantsA"));
	assert.deepEqual(play("PL\n2\nA PL Z\nB"), Array(4).fill("PL/PLA"));
});

test("PlayNext: sequential advance, end→-1, then the pending playlist restart (:204–235)", () => {
	const { importer, played } = importerStub({
		openPlaylist: (name) =>
			name === "PL.mus"
				? playlistText(["PL\n2\nMX0000 MX0001 MX0001 end\nMX0001"])
				: playlistText(["NEW\n1\nmx9000"]),
	});
	importer.openPlaylist("PL.mus");
	importer.start(); // plPos 0, plNext 1 (loop law)
	importer.playNext(); // plays MX0001 (:210)
	// only the "mx0000" prefix is an iwd path; MX0001 still takes the bg2 fallback, but the
	// prefix match itself is case-insensitive (AUD-F2, r2111).
	assert.deepEqual(played, ["mx0000/MX0000", "PL/PLMX0001"]);
	// entry1 has no loop → playlist[plNext].PLEnd check (:219): plNext was 1, entry1 PLEnd=""
	// → plNext = plPos+1 = 2 → wrap 0 (:222–224)
	assert.equal(importer.plNext, 0, "wrap after last entry");
	importer.playNext(); // back to MX0000
	assert.equal(played.length, 3);

	// switch while playing (different playlist): end() hard-stops PLEnd-less entry?
	// entry0 PLEnd="" → End plays PLEnd? empty → HardEnd (:163–167) → not playing → opens now
	const { importer: imp2, played: p2 } = importerStub({
		openPlaylist: (name) =>
			name === "PL.mus" ? playlistText(["PL\n1\nMX0000"]) : playlistText(["NEW\n1\nmx9000"]),
	});
	imp2.openPlaylist("PL.mus");
	imp2.start();
	assert.equal(imp2.switchPlayList("NEW.mus", false), 0);
	assert.deepEqual(p2, ["mx0000/MX0000", "mx9000/mx9000"]);
	assert.equal(imp2.isPlaying(), true);
});

test("a second change of area lets the ending play on, and the last music asked for follows it (ENDTWICE-1)", () => {
	const { importer, played } = importerStub({
		openPlaylist: (name) =>
			name === "B1.mus" ? playlistText("B1\n1\nA1 @TAG ENDA1") : playlistText("NEW\n1\nA"),
	});
	importer.openPlaylist("B1.mus");
	importer.start();
	importer.switchPlayList("B2.mus", false);
	importer.switchPlayList("B3.mus", false);
	assert.deepEqual(played, ["B1/B1A1", "B1/B1ENDA1"]);
	importer.playNext();
	assert.equal(played.length, 3);
	assert.equal(importer.isPlaying(), true);
});

test("SPC names pass through, mx9000/mx0000 get subfolders (:242–256)", () => {
	const { importer, played } = importerStub({
		openPlaylist: () => playlistText(["PL\n3\nSPCMUSIC end\nmx9000 end\nmx0000 end"]),
	});
	importer.openPlaylist("PL.mus");
	importer.start();
	assert.deepEqual(played, ["SPCMUSIC"]);
	importer.playNext(); // MX-less entries advance (:219-224)
	assert.equal(played[1], "mx9000/mx9000", "iwd2 subfolder (:244-246)");
	importer.playNext();
	assert.equal(played[2], "mx0000/mx0000", "iwd subfolder (:247-249)");
});

test("missing playlist or star names fail OpenPlaylist (:68–76, :202)", () => {
	const { importer } = importerStub();
	assert.equal(importer.openPlaylist("nope.mus"), false);
	assert.equal(importer.openPlaylist("*"), false, ":68 IsStar");
	assert.equal(importer.openPlaylist("MX0000.mus"), false, "the blank row of IWD2");
	assert.equal(importer.switchPlayList("nope.mus", true), -1, ":202 error");
});

test("IsCurrentPlayList ignores the .mus suffix (:265–269)", () => {
	const { importer } = importerStub({
		openPlaylist: () => playlistText(["AR0601\n1\nmx0000 end"]),
	});
	importer.openPlaylist("AR0601.mus");
	assert.equal(importer.isCurrentPlayList("AR0601.mus"), true);
	assert.equal(importer.isCurrentPlayList("AR0602.mus"), false);
});

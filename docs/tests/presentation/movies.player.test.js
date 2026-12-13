// SPDX-License-Identifier: GPL-2.0-or-later
// Pins presentation/movies.md §1, §4 and §5 that docs/tests/presentation/movies.test.js does
// not reach — the ones about the *player base* and the *dispatch*, not the codec internals:
//   1. the clock law of MoviePlayer::timer_wait (MoviePlayer.cpp:113–126): the gap is compared
//      with a strict `>`, each pass subtracts one interval and bumps video_frameskip, the sleep
//      is the remainder, and timer_start runs *after* the sleep;
//   2. the non-positive frame-wait refusal, a marked port addition (rule 21) that reads no clock;
//   3. the extension→plugin declaration table (VLCPlayer.cpp:159–160, MVEPlayer.cpp:447,
//      BIKPlayer.cpp:1467) including the port's added "bik" extension;
//   4. the first-success walk ResourceManager::GetResource performs over the descriptors of one
//      type (ResourceManager.cpp:192–212), and the byte consumption that the page's §5 note
//      about the shared stream rests on (BIKPlayer.cpp:190–202).
// Every expected number below is hand-computed from those lines, not read back from the port.
import assert from "node:assert/strict";
import test from "node:test";
import {
	createMoviePlayer,
	MOVIE_PLAYER_PLUGINS,
	MoviePlayer,
	moviePlayerTypeFor,
	movieRefExtension,
	registerMoviePlayerResource,
} from "../../../packages/engine/src/core/MoviePlayer.js";
import { MemoryStream } from "../../../packages/engine/src/core/Streams/MemoryStream.js";
import { TypeID } from "../../../packages/engine/src/core/TypeID.js";
import { BIKPlayer } from "../../../packages/engine/src/plugins/BIKPlayer/BIKPlayer.js";
import { MVEPlayer } from "../../../packages/engine/src/plugins/MVEPlayer/MVEPlayer.js";

/**
 * A `MoviePlayer` with an injected clock reading from `reads` in call order (an empty queue is
 * a test bug, not a silent 0) and a sleep that records into `slept`.
 */
function timerPlayer(reads, slept) {
	return new MoviePlayer({
		getMicroseconds: () => {
			assert.ok(reads.length > 0, "the clock was read more often than the vector allows");
			return reads.shift();
		},
		sleep: (us) => slept.push(us),
	});
}

test("timer_wait skips only a strictly greater gap, sleeps the remainder, then restarts", () => {
	const reads = [0, 25, 26];
	const slept = [];
	const player = timerPlayer(reads, slept);
	player.timerStart();
	assert.equal(player.lastTime, 0); // :108–111 — lastTime = get_current_time()

	player.timerWait(10);
	// 25 - 0 = 25 > 10 → time 15, skip 1; 15 - 0 = 15 > 10 → time 5, skip 2;
	// 5 - 0 = 5 is NOT > 10, so the loop stops with the local time below lastTime.
	assert.equal(player.video_frameskip, 2);
	assert.deepEqual(slept, [5]); // to_sleep = 10 - (5 - 0)
	assert.equal(player.lastTime, 26); // timer_start() ran after the sleep (:125)

	// A second call keeps the counter (upstream never resets video_frameskip) and carries the
	// new lastTime: 49 - 26 = 23 > 10 → 39 (skip 3); 39 - 26 = 13 > 10 → 29 (skip 4); 3 is not.
	reads.push(49, 49);
	player.timerWait(10);
	assert.equal(player.video_frameskip, 4);
	assert.deepEqual(slept, [5, 7]); // 10 - (29 - 26)
	assert.equal(player.lastTime, 49);
});

test("at equality no frame is skipped; a whole multiple sleeps zero", () => {
	const slept = [];
	const player = timerPlayer([0, 10, 10], slept);
	player.timerStart();
	player.timerWait(10); // 10 - 0 = 10, and `10 > 10` is false
	assert.equal(player.video_frameskip, 0);
	assert.deepEqual(slept, [0]); // 10 - (10 - 0)
	assert.equal(player.lastTime, 10);

	// 30 µs behind a 10 µs wait: two skips, then the local time *is* the last one → no sleep.
	const multiple = timerPlayer([0, 30, 30], []);
	multiple.timerStart();
	multiple.timerWait(10);
	assert.equal(multiple.video_frameskip, 2);
});

test("a non-positive frame wait is refused before the clock is read (port addition)", () => {
	for (const wait of [0, -5]) {
		let clockReads = 0;
		const slept = [];
		const player = new MoviePlayer({
			getMicroseconds: () => {
				clockReads++;
				return 1000;
			},
			sleep: (us) => slept.push(us),
		});
		player.lastTime = 1000;
		player.video_frameskip = 0;

		player.timerWait(wait);

		// MoviePlayer.cpp:117–120 subtracts `frameWait` forever when it is 0 (`time -= 0`), so
		// upstream hangs; the port refuses before touching the clock or the counter.
		assert.equal(clockReads, 0, `frameWait ${wait}`);
		assert.deepEqual(slept, [], `frameWait ${wait}`);
		assert.equal(player.video_frameskip, 0);
		assert.equal(player.lastTime, 1000);
	}
});

test("the declaration table is the extension dispatch, and .mve has two claimants", () => {
	assert.deepEqual(
		MOVIE_PLAYER_PLUGINS.map(({ ext, className }) => [ext, className]),
		[
			["wbm", "VLCPlayer"], // VLCPlayer.cpp:160 — EE movies, the default path
			["mov", "VLCPlayer"], // VLCPlayer.cpp:159
			["mve", "MVEPlayer"], // MVEPlayer.cpp:447 — IE_MVE_CLASS_ID
			["mve", "BIKPlayer"], // BIKPlayer.cpp:1467 — Bink streams that carry the MVE extension
			["bik", "BIKPlayer"], // port addition: the extension Bink files carry outside IWD2
		],
	);
	// The table only names classes; the extension is what a ref contributes.
	assert.equal(movieRefExtension("INTRO.MVE"), "mve");
	assert.equal(movieRefExtension("intro.wbm"), "wbm");
	assert.equal(movieRefExtension("credits"), "", "a bare ResRef names no extension");
	assert.equal(movieRefExtension("trailing."), "", "a trailing dot is not an extension");
	assert.equal(movieRefExtension(undefined), "");
});

test("the walk takes the first candidate that opens, in registration order", () => {
	const tried = [];
	class RefusingPlayer extends MoviePlayer {
		static ID = new TypeID("RefusingPlayer");
		import(stream) {
			tried.push("refuse");
			stream.read(4); // a real refusal still consumes what it looked at
			return false;
		}
	}
	class OpeningPlayer extends MoviePlayer {
		static ID = new TypeID("OpeningPlayer");
		import() {
			tried.push("open");
			return true;
		}
	}
	// A test-only extension, so the shipped players are untouched in this process.
	assert.equal(registerMoviePlayerResource(RefusingPlayer, "zzz"), true);
	assert.equal(registerMoviePlayerResource(OpeningPlayer, "zzz"), true);
	// A class without a static ID is refused loudly instead of registering a factory (rule 12).
	assert.equal(
		registerMoviePlayerResource(() => {}, "zzz"),
		false,
	);

	const player = createMoviePlayer(
		"movie.zzz",
		new MemoryStream("movie.zzz", Uint8Array.from([1, 2, 3, 4, 5, 6, 7, 8])),
	);
	assert.ok(player instanceof OpeningPlayer, "the second candidate opened the stream");
	assert.deepEqual(tried, ["refuse", "open"]);
	assert.equal(createMoviePlayer("movie.yyyy", null), null, "no plugin claims .yyyy");
	assert.equal(createMoviePlayer("credits", null), null, "no extension to dispatch on");
});

test("a refusing codec consumes what it read, and the walk rewinds for the next candidate", () => {
	// The smallest importable MVE container (MVEPlayer.cpp:38–52): the 26-byte signature plus two
	// setup chunks whose only segment is an ignored chunk end (type 0x01, size 0).
	const signature = [
		...Array.from("Interplay MVE File", (c) => c.charCodeAt(0)),
		0x1a,
		0x00,
		0x1a,
		0x00,
		0x00,
		0x01,
		0x11,
		0x33,
	];
	const setupChunk = [0x04, 0x00, 0xaa, 0xbb, 0x00, 0x00, 0x01, 0x00];
	const bytes = Uint8Array.from([...signature, ...setupChunk, ...setupChunk]);

	// On its own the stream is a playable movie …
	assert.equal(new MVEPlayer().import(new MemoryStream("ok.mve", bytes)), true);
	// … and the Bink decoder — registered first for ".mve" (BIKPlayer.js: PLUGIN_RESOURCE(BIKPlayer,
	// "mve")) — reads its 4-byte signature before refusing (BIKPlayer.cpp:190–202).
	const shared = new MemoryStream("ok.mve", bytes);
	assert.equal(new BIKPlayer().import(shared), false);
	assert.equal(shared.Pos, 4, "a refusal is not a read-only look");

	// Upstream opens the resource per (path, type) inside the walk (ResourceManager.cpp:207–212),
	// so each candidate sees byte 0; `createMoviePlayer` has to rewind for the same reason. Without
	// it the MVE decoder read "rplay MVE File" and a playable movie answered null (MOVIE-1).
	const player = createMoviePlayer("ok.mve", new MemoryStream("ok.mve", bytes));
	assert.ok(player instanceof MVEPlayer, "the MVE decoder still gets the whole file");
});

test("two plugins on one extension: the reported name follows the descriptor the walk returns", () => {
	// BIKPlayer and MVEPlayer both claim ".mve" (BIKPlayer.js PLUGIN_RESOURCE, MVEPlayer.cpp:447).
	// A map keyed by the extension alone holds the *last* registrant, so the helper could report
	// MVEPlayer while `create` closed over the Bink descriptor the walk tries first (MOVIE-2).
	class FirstPlayer extends MoviePlayer {
		static ID = new TypeID("FirstPlayer");
		import(stream) {
			stream.read(2);
			return false;
		}
	}
	class SecondPlayer extends MoviePlayer {
		static ID = new TypeID("SecondPlayer");
		import() {
			return true;
		}
	}
	assert.equal(registerMoviePlayerResource(FirstPlayer, "qqq"), true);
	assert.equal(registerMoviePlayerResource(SecondPlayer, "qqq"), true);
	const type = moviePlayerTypeFor("movie.qqq");
	assert.equal(
		type.className,
		"FirstPlayer",
		"the first descriptor in the walk, not the last registrant",
	);
	const player = createMoviePlayer(
		"movie.qqq",
		new MemoryStream("movie.qqq", Uint8Array.from([1, 2, 3, 4])),
	);
	assert.ok(player instanceof SecondPlayer, "the walk still falls through to the second candidate");
});

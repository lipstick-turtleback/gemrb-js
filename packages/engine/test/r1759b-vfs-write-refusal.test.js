// SPDX-License-Identifier: GPL-2.0-or-later
// r1759b — the live `error [other:SaveStorage] appendFile refused: GemRB.log` line
// (wave-15 ledger row W15-04 is the same defect, found independently by the review).
//
// A host adapter answers a refused write with `false` (the GameFilesystem contract in
// contracts.js; node's filesystem.js and platform-web's save-filesystem.js both do). The VFS
// wrappers turned that `false` into `true`, so `openLogFileSink` believed its `fopen("wb")` had
// succeeded on the read-only web installation: it kept a sink for a file that never opened,
// every flush appended nowhere, and the log text was dropped. These pins fail on the pre-fix
// wrappers (`writeFileSync`/`appendFileSync` returning true over an adapter false).

import assert from "node:assert/strict";
import test from "node:test";
import { addGemRBLog } from "@gemrb-js/formats/core/Logging/Logging.js";
import { mainLogger } from "@gemrb-js/formats/core/Logging/MainLogger.js";
import {
	appendFileSync,
	getPlatformFilesystem,
	pathJoin,
	setPlatformFilesystem,
	writeFileSync,
} from "@gemrb-js/formats/core/System/VFS.js";
import { openLogFileSink } from "../src/boot.js";

/** Run fn with the host filesystem installed, then put the previous one back. */
function withFilesystem(fs, fn) {
	const previous = getPlatformFilesystem();
	setPlatformFilesystem(fs);
	try {
		return fn();
	} finally {
		setPlatformFilesystem(previous);
	}
}

/** Collect the host logger's emitted events while fn runs. */
function captureMainLog(fn) {
	const events = [];
	const stop = mainLogger.subscribe((entry) => events.push(entry));
	try {
		fn(events);
	} finally {
		stop();
	}
	return events;
}

test("a refusing adapter's false is a failed write, not a successful one (VFS.js)", () => {
	withFilesystem({ writeFileSync: () => false }, () => {
		assert.equal(writeFileSync("GemRB.log", new Uint8Array(0)), false, "the refusal is relayed");
	});
	// A host that returns nothing has not refused anything (an fwrite that succeeded).
	withFilesystem({ writeFileSync: () => undefined }, () => {
		assert.equal(writeFileSync("GemRB.log", new Uint8Array(0)), true);
	});
	// A throwing adapter stays a logged false.
	withFilesystem(
		{
			writeFileSync() {
				throw new Error("EACCES: permission denied");
			},
		},
		() => {
			assert.equal(writeFileSync("GemRB.log", new Uint8Array(0)), false);
		},
	);
});

test("a refused append is not mistaken for a written chunk (VFS.js)", () => {
	const bytes = new TextEncoder().encode("line\n");
	withFilesystem({ appendFileSync: () => false }, () => {
		assert.equal(appendFileSync("GemRB.log", bytes), false);
	});
	withFilesystem({ appendFileSync: () => undefined }, () => {
		assert.equal(appendFileSync("GemRB.log", bytes), true);
	});
});

test("a read-only host yields no GemRB.log sink, so nothing is appended nowhere (the reported line)", () => {
	const attempts = [];
	const readOnly = {
		listSync: () => [],
		writeFileSync(path) {
			attempts.push(["write", path]);
			return false; // the web save overlay: writes need a save draft
		},
		appendFileSync(path) {
			attempts.push(["append", path]);
			return false;
		},
	};
	withFilesystem(readOnly, () => {
		assert.equal(openLogFileSink("GemRB.log"), null, 'fopen "wb" was refused');
		assert.deepEqual(attempts, [["write", "GemRB.log"]], "no sink exists, so no append is tried");
	});

	// addGemRBLog takes upstream's refusal path instead of holding a dead writer
	// (Logging.cpp:100–117): GamePath first, then CachePath, then the WARNING.
	attempts.length = 0;
	const events = captureMainLog((collected) => {
		const writer = withFilesystem(readOnly, () =>
			addGemRBLog({
				gamePath: "game",
				cachePath: "Cache",
				pathJoin,
				openWrite: openLogFileSink,
			}),
		);
		assert.equal(writer, null, "neither path opened, so no writer is attached");
		assert.ok(
			collected.some((e) => e.message === "Could not create a log file, skipping!"),
			`expected upstream's warning, got ${JSON.stringify(collected.map((e) => e.message))}`,
		);
	});
	assert.ok(events.length > 0);
	assert.deepEqual(
		attempts.map(([, path]) => path),
		["game/GemRB.log", "Cache/GemRB.log"],
		"GamePath first, CachePath as the fallback, never an append",
	);
});

test("the retry buffer is bounded when the host opens the log then refuses every append (rule 21)", () => {
	const CAP = 1024 * 1024;
	const SIZE = 8192; // one maximum-size formatted line (Logging.js caps a message at 8192)
	const KEPT = CAP / SIZE;
	const chunk = (i) => `${String(i).padStart(5, "0")}${"x".repeat(SIZE - 5)}`;
	const accepted = [];
	let accepting = false;
	const host = {
		writeFileSync: () => true,
		appendFileSync: (_path, bytes) => {
			if (!accepting) return false;
			accepted.push(new TextDecoder().decode(bytes));
			return true;
		},
	};
	withFilesystem(host, () => {
		const sink = openLogFileSink("GemRB.log");
		assert.ok(sink, "the fopen succeeded");

		// Under the cap: a refused flush keeps the chunk for the retry and drops nothing.
		let events = captureMainLog(() => {
			sink("short line\n");
			sink.flush();
		});
		assert.equal(
			events.some((e) => e.message.includes("retry cap")),
			false,
			"no drop report while the buffer is under the cap",
		);
		// Let the retained chunk drain so the flood below starts from an empty buffer.
		accepting = true;
		sink.flush();
		assert.deepEqual(accepted, ["short line\n"]);
		accepted.length = 0;
		accepting = false;

		// Over the cap: 200 chunks are enqueued, the flush is refused, the oldest are dropped.
		events = captureMainLog(() => {
			for (let i = 0; i < 200; i++) sink(chunk(i));
			sink.flush();
		});
		const dropped = events.find((e) => e.message.includes("retry cap"));
		assert.ok(dropped, `expected the bounded-buffer warning, got ${JSON.stringify(events)}`);
		assert.equal(dropped.levelName, "warning");
		assert.match(
			dropped.text,
			/dropped 589824 bytes of buffered log text past the 1048576 byte retry cap \(reported once\)/,
		);

		// The retention holds: another over-cap flood trims again instead of growing, and the
		// loss is not re-reported per message (the spam this fix removes).
		const again = captureMainLog(() => {
			for (let i = 0; i < 200; i++) sink(chunk(i));
			sink.flush();
		});
		assert.equal(
			again.some((e) => e.message.includes("retry cap")),
			false,
			"one drop report per sink",
		);

		// A host that starts accepting writes the retained tail, never the whole session.
		accepting = true;
		sink.flush();
		assert.equal(accepted.length, 1);
		assert.equal(accepted[0].length, CAP, "the buffer stays at the cap, not at the session size");
		assert.ok(
			accepted[0].startsWith(chunk(200 - KEPT)),
			"the last flood's oldest chunks were the ones dropped",
		);
		assert.ok(accepted[0].endsWith(chunk(199)), "the newest line survived");
	});
});

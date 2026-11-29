// r1380 — rule-12: ZLibManager's guard/short-read/short-write GEM_ERROR returns
// (upstream-silent, ZLibManager.cpp:19–80/:82–120) now log as marked port
// additions, matching the r1356 inflate-catch log.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { GEM_ERROR } from "../src/core/errors.js";
import { LogLevel } from "../src/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	setMainLogLevel,
	toggleLogging,
} from "../src/core/Logging/Logging.js";
import { StreamError } from "../src/core/Streams/DataStream.js";
import { MemoryStream } from "../src/core/Streams/MemoryStream.js";
import { setZLibCodec, ZLibManager } from "../src/plugins/ZLibManager/ZLibManager.js";

function capture(fn) {
	const lines = [];
	toggleLogging(true);
	addLogWriter({
		writeLogMessage(m) {
			lines.push(typeof m === "string" ? m : `${m.owner ?? ""} ${m.message ?? ""}`);
		},
		flush() {},
	});
	const previous = getMainLogLevel();
	setMainLogLevel(LogLevel.INTERNAL);
	try {
		return { lines, result: fn() };
	} finally {
		setMainLogLevel(previous);
	}
}

const failingSource = () => {
	const s = new MemoryStream("mem", new Uint8Array([1, 2, 3]));
	s.filename = "test.bif";
	s.read = () => StreamError; // force the short-read guard
	return s;
};

test("r1380 compress logs when no deflateSync codec is installed", () => {
	setZLibCodec({ inflateSync: (b) => b }); // no deflateSync
	const { lines, result } = capture(() =>
		new ZLibManager().compress(
			new MemoryStream("mem", new Uint8Array(0)),
			new MemoryStream("mem", new Uint8Array(0)),
		),
	);
	assert.equal(result, GEM_ERROR);
	assert.ok(
		lines.some((l) => l.includes("compress refused")),
		`logged: ${lines.join(" | ")}`,
	);
});

test("r1380 compress logs on short read", () => {
	setZLibCodec({ deflateSync: (b) => b });
	const { lines, result } = capture(() =>
		new ZLibManager().compress(new MemoryStream("mem", new Uint8Array(0)), failingSource()),
	);
	assert.equal(result, GEM_ERROR);
	assert.ok(
		lines.some((l) => l.includes("compress refused") && l.includes("test.bif")),
		`logged: ${lines.join(" | ")}`,
	);
});

test("r1380 decompress logs on short read", () => {
	setZLibCodec({ inflateSync: (b) => b });
	const { lines, result } = capture(() =>
		new ZLibManager().decompress(new MemoryStream("mem", new Uint8Array(0)), failingSource()),
	);
	assert.equal(result, GEM_ERROR);
	assert.ok(
		lines.some((l) => l.includes("decompress refused")),
		`logged: ${lines.join(" | ")}`,
	);
});

test("r1380 decompress logs on short write", () => {
	setZLibCodec({ inflateSync: (b) => new Uint8Array(64) });
	const dest = new MemoryStream("mem", new Uint8Array(0));
	dest.filename = "cache.bif";
	dest.write = () => 0; // short write
	const { lines, result } = capture(() =>
		new ZLibManager().decompress(dest, new MemoryStream("mem", new Uint8Array([1, 2, 3]))),
	);
	assert.equal(result, GEM_ERROR);
	assert.ok(
		lines.some((l) => l.includes("decompress failed") && l.includes("cache.bif")),
		`logged: ${lines.join(" | ")}`,
	);
});

test("r1380 happy path still GEM_OK and quiet about failures", () => {
	setZLibCodec({ inflateSync: (b) => b, deflateSync: (b) => b });
	const src = new MemoryStream("mem", new Uint8Array([9, 9]));
	const { lines, result } = capture(() =>
		new ZLibManager().compress(new MemoryStream("out", new Uint8Array(16)), src),
	);
	assert.equal(result, 0);
	assert.ok(!lines.some((l) => l.includes("ZLibManager")), `no failure log: ${lines.join(" | ")}`);
});

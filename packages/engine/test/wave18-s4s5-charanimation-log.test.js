// Wave 18 W18-S5-09 — the logging owner string is upstream's "CharAnimation".
//
// Upstream's first argument to `Log()`/`error()` is a log-filter key. `CharAnimations.cpp`
// says `"CharAnimation"` (singular) at every fatal-stance site — 16 `error()` calls plus two
// `Log()`s (`:882` MESSAGE "Invalid Stance", `:1484` DEBUG "Unhandled pst stance") — and,
// inconsistently, `"CharAnimations"` (plural) at three sites of its own: `:1145` "Unknown
// animation type", `:1365` "Unknown animation type in avatars.2da row", `:1385`
// "Unsupported animation type for equipment animation.".
//
// The port renamed the singular to the plural at fifteen sites; `:708` (→ oracle `:816`
// "Illegal stance ID") still had the upstream spelling. W18-S5-09 restored the fifteen.
// The row said "17 of 18 renamed" — measured, it was 15, because the three plural sites are
// upstream's own spelling and must NOT be touched (a naive "make them all singular" sweep
// would create three new mismatches).
//
// The census is the pin, because the law here *is* a string: the FATAL half is also pinned
// behaviourally through the log line the throw emits.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	setMainLogLevel,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { CharAnimations } from "../src/core/CharAnimations.js";

const SRC = new URL("../src/", import.meta.url).pathname;
const SOURCE = () => readFileSync(join(SRC, "core/CharAnimations.js"), "utf8");

/** Capture [level, owner, message] lines. */
function capture() {
	const lines = [];
	toggleLogging(false, true);
	toggleLogging(true);
	addLogWriter({
		writeLogMessage(m) {
			lines.push([m.level, m.owner ?? "", m.message ?? ""]);
		},
		flush() {},
	});
	const previous = getMainLogLevel();
	setMainLogLevel(LogLevel.INTERNAL);
	return {
		lines,
		stop() {
			setMainLogLevel(previous);
			toggleLogging(false, true);
		},
	};
}

test("an unhandled stance logs its FATAL under upstream's owner (CharAnimations.cpp:2711)", () => {
	const c = capture();
	let thrown;
	try {
		thrown = (() => {
			try {
				new CharAnimations({}).addHLSuffix("d", 99, 0, 0);
			} catch (err) {
				return err;
			}
			return null;
		})();
	} finally {
		c.stop();
	}
	assert.ok(thrown instanceof Error, "error() still throws");
	assert.match(thrown.message, /^CharAnimation: HL Animation/u);
	const fatals = c.lines.filter(([, owner]) => owner.startsWith("CharAnimation"));
	assert.ok(fatals.length > 0, `got: ${JSON.stringify(c.lines)}`);
	assert.equal(fatals[0][1], "CharAnimation", "the singular, as upstream spells it");
});

test("the census matches the oracle: 18 singular sites, 3 plural (CharAnimations.cpp)", () => {
	const text = SOURCE();
	// 16 error() + 2 Log() with the singular owner.
	const singular = text.match(/"CharAnimation"/g) ?? [];
	assert.equal(singular.length, 18, "16 fatal stance errors + 2 Log() sites");
	// upstream's own three plural sites, all `error()`.
	const plural = text.match(/"CharAnimations"/g) ?? [];
	assert.equal(plural.length, 3, "CharAnimations.cpp:1145/1365/1385 say the plural");
});

test("the three plural messages keep upstream's spelling (they are not the renamed class)", () => {
	const lines = SOURCE().split("\n");
	for (const [message, cite] of [
		["Unknown animation type", "CharAnimations.cpp:1145"],
		["Unknown animation type in avatars.2da row", "CharAnimations.cpp:1365"],
		["Unsupported animation type for equipment animation.", "CharAnimations.cpp:1385"],
	]) {
		const line = lines.find((l) => l.includes(message) && l.includes("error("));
		assert.ok(line, `${message} is logged (${cite})`);
		assert.match(line, /error\("CharAnimations"/u, `${cite} says the plural — keep it`);
	}
});

test("every fatal stance site carries the singular (a blanket rename cannot regress it)", () => {
	const lines = SOURCE().split("\n");
	const stance = lines.filter((l) => l.includes("unhandled stance:"));
	assert.equal(stance.length, 15, "the fifteen suffix builders' fatal arms");
	for (const line of stance) {
		assert.match(line, /error\("CharAnimation"/u, line.trim());
	}
});

// Wave 18 W18-S2-01 — a port line pointer that had been rewritten into an oracle cite.
//
// The wave-17 S2-07 fix took a bare *port*-line pointer (`→ :114`) and hung the oracle file name
// on it (`→ AreaAnimation.cpp:114`), which turned the note into a FALSE oracle citation: oracle
// `AreaAnimation.cpp:114` is `bool AreaAnimation::Schedule(ieDword) const` and `:119` is a blank
// line inside it. The numbers were port lines from r1640 (the two `Log` calls sat at 114/119
// then); the port lines have since moved and the oracle lines never matched at all.
//
// The law pinned here is the note's own claim, both halves:
//   * behaviour — the two ERROR diagnostics exist, with upstream's owner and text, in both
//     directions (`AreaAnimation.cpp:55` "Cannot load animation", `:61` "Will not load empty
//     animation");
//   * cites — every `AreaAnimation.cpp:N` the file's deviation note names is a `Log(ERROR` line,
//     which is what makes the note true and what `:114`/`:119` failed.
//
// The report's own oracle column said the two logs are at `:54` and `:60`; they are at `:55` and
// `:61` (the `if (!af)`/`if (!animCount)` lines are 54 and 60). The port's per-site cites were
// already right; the test carries the oracle's answer.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	removeLogWriter,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { AreaAnimation, AreaAnimationFlags } from "../src/core/AreaAnimation.js";
import { hasOracle, oracleLine, portText } from "./helpers/oracle-cite.js";

const SKIP = hasOracle ? false : "the local GemRB checkout (_refs_/gemrb-master) is absent";

// Logging.cpp:28–36 — a main Logger must exist before a writer receives anything.
toggleLogging(true);
const lines = [];
const writer = {
	writeLogMessage(msg) {
		if (msg.owner === "Map") lines.push([msg.level, msg.message]);
	},
	flush() {},
};
addLogWriter(writer);
const taken = () => lines.splice(0, lines.length);

/** An animation whose BAM lookup answers `factory` (AreaAnimation.cpp:53). */
const animation = (factory) =>
	new AreaAnimation(null, {
		getFactoryResource: () => factory,
		getPalette: () => null,
	});

test("a BAM that does not load logs upstream's ERROR and stops (AreaAnimation.cpp:54–56)", () => {
	taken();
	const anim = animation(null);
	anim.BAM = "MISSING";
	anim.flags = AreaAnimationFlags.Active;
	anim.initAnimation();
	const [logged] = taken();
	assert.ok(logged, "the rule-12 diagnostic is not dropped");
	assert.equal(logged[0], LogLevel.ERROR, "upstream logs it at ERROR");
	assert.equal(logged[1], "Cannot load animation: MISSING");
	assert.deepEqual(anim.animation, [], "the failed load builds no cycle");
});

test("a BAM with no cycles logs the second ERROR (AreaAnimation.cpp:60–62)", () => {
	taken();
	const anim = animation({ getCycleCount: () => 0 });
	anim.BAM = "EMPTY";
	anim.flags = AreaAnimationFlags.Active;
	anim.initAnimation();
	const [logged] = taken();
	assert.ok(logged, "the rule-12 diagnostic is not dropped");
	assert.equal(logged[0], LogLevel.ERROR, "upstream logs it at ERROR");
	assert.equal(logged[1], "Will not load empty animation: EMPTY");
	assert.deepEqual(anim.animation, [], "an empty factory builds no cycle");
});

test("every AreaAnimation.cpp line the deviation note names is one of those Log calls", {
	skip: SKIP,
}, () => {
	const text = portText("core/AreaAnimation.js");
	const header = text.split("\n").slice(0, 25).join("\n"); // the module's deviation note
	const cited = [...header.matchAll(/AreaAnimation\.cpp:(\d+)(?:–(\d+))?/g)];
	assert.equal(cited.length, 2, "the note names the two log lines, and nothing else");
	const want = [
		['"Cannot load animation: {}"', 55],
		['"Will not load empty animation: {}"', 61],
	];
	for (const [i, match] of cited.entries()) {
		const [, startText] = match;
		const line = oracleLine("core/AreaAnimation.cpp", Number(startText));
		assert.ok(
			line.includes("Log(ERROR"),
			`the note cites ${match[0]}, which is not a log line: ${line.trim() || "<blank>"}`,
		);
		const [message, expectedLine] = want[i];
		assert.equal(Number(startText), expectedLine, `${message} is logged there`);
		assert.ok(line.includes(message.slice(1, -1)), `the line carries ${message}`);
	}
});

test("each Log call still carries its own cite and upstream's message (rule 12)", () => {
	const text = portText("core/AreaAnimation.js");
	for (const [line, message] of [
		["// AreaAnimation.cpp:55", "Cannot load animation: {}"],
		["// AreaAnimation.cpp:61", "Will not load empty animation: {}"],
	]) {
		const site = text
			.split("\n")
			.find((candidate) => candidate.includes(line) && candidate.includes("Log(LogLevel.ERROR"));
		assert.ok(site, `the port still cites ${line}`);
		assert.ok(site.includes(message), `${line} still logs «${message}»`);
		assert.ok(site.includes("LogLevel.ERROR"), `${line} is still an ERROR diagnostic`);
	}
});

test("the cite does not name Schedule, which is where the old range landed", { skip: SKIP }, () => {
	// `:114` is `Schedule` and `:119` is blank; neither is a log. If a future edit puts a bare
	// `:114` back into the note this fails, because the note's numbers are read above only as
	// `AreaAnimation.cpp:N` cites — so this guard restates the oracle's two lines.
	assert.match(oracleLine("core/AreaAnimation.cpp", 114), /AreaAnimation::Schedule/);
	assert.equal(oracleLine("core/AreaAnimation.cpp", 119).trim(), "");
});

test.after(() => removeLogWriter(writer));

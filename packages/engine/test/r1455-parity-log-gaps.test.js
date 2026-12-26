// r1455 — parity gap sweep (rule-12 verbatim logs + missed error paths found by the
// cpp↔js Log-diff scanner and method census):
//  - CharAnimations::GetAnimation stance >= MAX_ANIMS now calls error() (FATAL+throw)
//    like upstream (CharAnimations.cpp:815–817) instead of a silent null;
//    the stance-switch default logs "Invalid Stance: {}" (:882) and AddPSTSuffix's
//    default logs "Unhandled pst stance: {}" (:1484).
//  - PathFinder::FindPath's timeout logs the verbatim "Abandoning path of {}, it was
//    executing for {}ms which exceeds the threshold." at DEBUG owner "FindPath"
//    (PathFinder.cpp:432–442) instead of a paraphrased WARNING.
//  - fx_hostile_image logs "fx_hostile_image: not implemented! Source: {}"
//    (PSTOpcodes.cpp:1172); TlkOverride's bad-TOH path logs "Not a valid TOH file."
//    (TlkOverride.cpp:37) before the BinaryFormatError throw.
//  - TranslateStat logs "Cannot translate symbol: {}" and returns ~0 (0xffffffff)
//    on an unknown name, exactly like upstream (Interface.cpp:4167–4169).
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { BinaryFormatError } from "@gemrb-js/formats/core/errors.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	setMainLogLevel,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { TlkOverride } from "@gemrb-js/formats/plugins/TLKImporter/TlkOverride.js";
import { parseAvatarTables } from "../src/core/Avatars.js";
import { CharAnimations, Stance } from "../src/core/CharAnimations.js";
import { translateStat } from "../src/core/GameData.js";
import { findPath, PF } from "../src/core/PathFinder.js";
import { PATH_MAP_FLAGS as F } from "../src/core/Searchmap.js";
import { buildPstOpcodes, FX_RESULT, Point, SearchmapPoint, Size } from "../src/index.js";
import { makeTileProps } from "./helpers/tileprops.js";

function capture(fn) {
	const lines = [];
	toggleLogging(true);
	addLogWriter({
		writeLogMessage(m) {
			const levelName = Object.keys(LogLevel).find((k) => LogLevel[k] === m.level) ?? m.level;
			lines.push(`${levelName} [${m.owner ?? ""}] ${m.message ?? ""}`);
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

test("r1455 GetAnimation with stance >= MAX_ANIMS is fatal, not a silent null (CharAnimations.cpp:815–817)", () => {
	const ca = new CharAnimations();
	const { lines, result } = capture(() => {
		try {
			ca.getAnimation(19, 0);
			return "no-throw";
		} catch (err) {
			return err;
		}
	});
	assert.ok(result instanceof Error, "error() throws in JS (upstream exit(1))");
	assert.ok(
		lines.some((l) => l.startsWith("FATAL [CharAnimation]") && l.includes("Illegal stance ID")),
		`got: ${JSON.stringify(lines)}`,
	);
});

test("r1455 AddPSTSuffix default logs the verbatim DEBUG line (CharAnimations.cpp:1484)", () => {
	const ca = new CharAnimations();
	ca.ResRefBase = "ab";
	// Stance.SHOOT (8) has no case in AddPSTSuffix → default → "Unhandled pst stance"
	const { lines, result } = capture(() => ca.addPSTSuffix("", Stance.SHOOT, 0, 0));
	assert.equal(result.dest, "astcb", "default prefix stc spliced into ResRefBase (:1481–1483)");
	assert.ok(
		lines.some(
			(l) => l.startsWith("DEBUG [CharAnimation]") && l.includes("Unhandled pst stance: 8"),
		),
		`got: ${JSON.stringify(lines)}`,
	);
});

test("r1455 FindPath timeout logs verbatim upstream message at DEBUG/FindPath (PathFinder.cpp:432–442)", () => {
	const w = 30;
	const h = 30;
	const flags = new Uint8Array(w * h).fill(F.PASSABLE);
	// wall in the goal so the search keeps expanding and never reaches it
	for (let dx = -1; dx <= 1; dx++)
		for (let dy = -1; dy <= 1; dy++) flags[(15 + dy) * w + (15 + dx)] = F.SIDEWALL;
	flags[15 * w + 15] = F.PASSABLE; // goal cell itself passable (no early return)
	const props = makeTileProps({ width: w, height: h, flags });
	const source = new SearchmapPoint(2, 2).toNavmapCenter();
	const goal = new SearchmapPoint(15, 15).toNavmapCenter();
	const tokens = new Uint8Array(w * h);
	let calls = 0;
	const { lines, result } = capture(() =>
		findPath(tokens, props, source, goal, { circleSize: 1, scriptName: "testpc" }, 0, PF.SIGHT, {
			randomFlip: () => true,
			getMilliseconds: () => (calls++ === 0 ? 0 : 20000), // start=0, then 20s elapsed
		}),
	);
	assert.deepEqual(result, [], "timeout abandons the path (return {})");
	assert.ok(
		lines.some(
			(l) =>
				l.startsWith("DEBUG [FindPath]") &&
				l.includes(
					"Abandoning path of testpc, it was executing for 20000ms which exceeds the threshold.",
				),
		),
		`got: ${JSON.stringify(lines)}`,
	);
});

test("r1455 fx_hostile_image logs the upstream ERROR and returns NOT_APPLIED (PSTOpcodes.cpp:1170–1174)", () => {
	const desc = buildPstOpcodes().find((d) => d.name === "HostileImage");
	assert.equal(desc.opcode, -1); // EffectDesc seeds -1; bound from effects.ids at init
	const { lines, result } = capture(() => desc.fn(null, null, { Source: "SPWI905" }));
	assert.equal(result, FX_RESULT.NOT_APPLIED);
	assert.ok(
		lines.some(
			(l) =>
				l.startsWith("ERROR [PSTOpcodes]") &&
				l.includes("fx_hostile_image: not implemented! Source: SPWI905"),
		),
		`got: ${JSON.stringify(lines)}`,
	);
});

test("r1455 TlkOverride bad-TOH signature logs verbatim and fails Init (TlkOverride.cpp:37)", () => {
	const { lines, result } = capture(
		() => new TlkOverride(new Uint8Array([0x41, 0x42, 0x43, 0x44]), null),
	);
	// Upstream logs and returns false — `bool CTlkOverride::Init()` (TlkOverride.cpp:19–48).
	// r1705: the constructor used to throw BinaryFormatError here, which no Init caller expects.
	assert.equal(result.initialized, false);
	assert.ok(
		lines.some((l) => l.startsWith("ERROR [TLKImporter]") && l.includes("Not a valid TOH file.")),
		`got: ${JSON.stringify(lines)}`,
	);
});

test("r1455 missing avatars table is fatal (CharAnimations.cpp:58–60)", () => {
	const { lines, result } = capture(() => {
		try {
			parseAvatarTables({ avatarsText: null });
			return "no-throw";
		} catch (err) {
			return err;
		}
	});
	assert.ok(result instanceof Error);
	assert.ok(
		lines.some(
			(l) =>
				l.startsWith("FATAL [CharAnimations]") &&
				l.includes("A critical animation file is missing!"),
		),
		`got: ${JSON.stringify(lines)}`,
	);
});

test("r1455 TranslateStat unknown name logs and returns ~0 (Interface.cpp:4167–4169)", () => {
	const { lines, result } = capture(() => translateStat("NOT_A_STAT"));
	assert.equal(result, 0xffffffff, "ieDword ~0 on miss");
	assert.ok(
		lines.some(
			(l) => l.startsWith("WARNING [Core]") && l.includes("Cannot translate symbol: NOT_A_STAT"),
		),
		`got: ${JSON.stringify(lines)}`,
	);
	// numeric and known-name arms unchanged
	assert.equal(translateStat("42"), 42);
	assert.equal(translateStat("hitpoints"), translateStat("IE_HITPOINTS"));
	assert.notEqual(translateStat("hitpoints"), 0xffffffff);
});

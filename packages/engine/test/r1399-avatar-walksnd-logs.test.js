// r1399 — avatars table fidelity (CharAnimations.cpp:109–180, :641):
//  - walksnd.2da merge was entirely unported (WalkSound/WalkSoundCount always empty);
//    now wired through parseAvatarTables + avatarTablesFromUnhardcoded + boot's
//    AVATARS/STANCES/BLOODCLR/WALKSND ladder, with the "Invalid walksnd entry" ERROR
//    (:144) on rmin>rmax / rmax>0xffff and the IsStar "*" clear (:140–143).
//  - "Invalid bloodclr entry" (:114) and "Invalid stances entry" (:168) restored in
//    the merges (were silent continues).
//  - createCharAnimationsFactory logs "Invalid or nonexistent avatar entry: 0x…"
//    (:641) on a floor-lookup miss (SetAnimationID then logs "Missing animation", r1398).
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	setMainLogLevel,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { findAvatarRow, parseAvatarTables } from "../src/core/Avatars.js";
import { IE_ANI, MAX_ANIMS } from "../src/core/CharAnimations.js";

function capture(fn) {
	const lines = [];
	toggleLogging(true);
	addLogWriter({
		writeLogMessage(m) {
			const levelName = Object.keys(LogLevel).find((k) => LogLevel[k] === m.level) ?? m.level;
			lines.push(typeof m === "string" ? m : `${levelName} [${m.owner ?? ""}] ${m.message ?? ""}`);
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

const AVATARS = `2DA V1.0\n*\n\tAT_1\tAT_2\tAT_3\tAT_4\tTYPE\tSPACE\tPALETTE\tSIZE\n0x10\tA\tA\tA\tA\t0\t0\t0\t*\n0x20\tB\tB\tB\tB\t0\t0\t0\t*\n`;

test("r1399 walksnd.2da merge applies sound+range, '*' clears, invalid logs (CharAnimations.cpp:128–154)", () => {
	const walksnd = `2DA V1.0\n*\n\tSOUND\tRMIN\tRMAX\tRANGE\n1\tWLK1\t0x10\t0x1f\t3\n2\t*\t0x10\t0x2f\t9\n3\tWLK2\t0x30\t0x10\t5\n`;
	const { lines, result } = capture(() =>
		parseAvatarTables({ avatarsText: AVATARS, walksndText: walksnd }),
	);
	const r10 = findAvatarRow(result, 0x10);
	assert.equal(r10.walkSound, "", "the '*' row clears the sound (:140–143)");
	assert.equal(r10.walkSoundCount, 0);
	assert.equal(
		findAvatarRow(result, 0x20).walkSound,
		"",
		"0x20 outside [0x10,0x1f]... cleared by the star row [0x10,0x2f]",
	);
	// invalid row (rmin 0x30 > rmax 0x10) logs the upstream ERROR
	assert.ok(
		lines.some(
			(l) =>
				l.startsWith("ERROR [CharAnimations]") &&
				l.includes("Invalid walksnd entry: 0x5 0x30-0x10"),
		),
		`got: ${JSON.stringify(lines)}`,
	);
	// control: a valid-only table merges silently
	const ok = capture(() =>
		parseAvatarTables({
			avatarsText: AVATARS,
			walksndText: `2DA V1.0\n*\n\tSOUND\tRMIN\tRMAX\tRANGE\n1\tWLK1\t0x10\t0x1f\t3\n`,
		}),
	);
	assert.equal(findAvatarRow(ok.result, 0x10).walkSound, "WLK1");
	assert.equal(findAvatarRow(ok.result, 0x10).walkSoundCount, 3);
	assert.equal(findAvatarRow(ok.result, 0x20).walkSound, "");
	assert.ok(!ok.lines.some((l) => l.includes("Invalid walksnd")));
});

test("r1399 bloodclr/stances invalid entries log the upstream ERRORs (CharAnimations.cpp:114/:168)", () => {
	const bloodclr = `2DA V1.0\n*\n\tVALUE\tRMIN\tRMAX\tFLAGS\n1\t5\t0x30\t0x10\t0x9\n`;
	const bc = capture(() => parseAvatarTables({ avatarsText: AVATARS, bloodclrText: bloodclr }));
	assert.ok(
		bc.lines.some(
			(l) =>
				l.startsWith("ERROR [CharAnimations]") &&
				l.includes("Invalid bloodclr entry: 0x5 0x30-0x10"),
		),
		`got: ${JSON.stringify(bc.lines)}`,
	);
	const stances = `2DA V1.0\n*\n\tFROM\tTO\n0x10\t${MAX_ANIMS + 5}\t${IE_ANI.READY}\n`;
	const st = capture(() => parseAvatarTables({ avatarsText: AVATARS, stancesText: stances }));
	assert.ok(
		st.lines.some(
			(l) =>
				l.startsWith("ERROR [CharAnimations]") &&
				l.includes(`Invalid stances entry: 0x10 ${MAX_ANIMS + 5} ${IE_ANI.READY}`),
		),
		`got: ${JSON.stringify(st.lines)}`,
	);
});

test("r1399 avatar factory floor-miss logs 'Invalid or nonexistent avatar entry' (CharAnimations.cpp:641)", async () => {
	const { createCharAnimationsFactory } = await import("../src/boot.js");
	const rows = parseAvatarTables({ avatarsText: AVATARS });
	const factory = createCharAnimationsFactory(rows, {});
	const miss = capture(() => factory(0x05)); // below the smallest row 0x10
	assert.ok(
		miss.lines.some(
			(l) =>
				l.startsWith("ERROR [CharAnimations]") &&
				l.includes("Invalid or nonexistent avatar entry: 0x5"),
		),
		`got: ${JSON.stringify(miss.lines)}`,
	);
	const hit = capture(() => factory(0x10));
	assert.ok(!hit.lines.some((l) => l.includes("Invalid or nonexistent avatar entry")));
});

test("STEPCOUNT-1: small folk and the familiar have as many step sounds as BG2:EE ships", async () => {
	const { UNHARDCODED_BG2EE } = await import("../src/data/unhardcoded/index.js");
	const rows = new Map(
		UNHARDCODED_BG2EE["walksnd.2da"]
			.split("\n")
			.map((line) => line.trim().split(/\s+/))
			.filter((f) => f.length === 5)
			.map(([name, sound, , , count]) => [name, `${sound} ${count}`]),
	);
	assert.equal(rows.get("KOBOLD"), "WAL_26 2", "as the xvart and the goblin");
	assert.equal(rows.get("XVART"), "WAL_26 2");
	assert.equal(rows.get("FAMILIAR"), "WAL_PS 1");
});

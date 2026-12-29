// r1630 wave-9 pins (report: grb-tmp/audit-w9-charanims.md) — the three medium
// CharAnimations/Avatars divergences: bloodclr flags merge (A1), resdata.ini
// walkscale/runscale/bestiary (A2), PST ONE_BYTE_ANIMID floor-lookup mask (A3).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { GFFlags } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	setMainLogLevel,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { createCharAnimationsFactory } from "../src/boot.js";
import { parseAvatarTables } from "../src/core/Avatars.js";

/** Capture engine Log lines as "LEVEL [owner] message" (rule 12 pins). */
function captureLog(lines) {
	toggleLogging(false, true);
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
	return () => {
		setMainLogLevel(previous);
		toggleLogging(false, true);
	};
}

const AVATARS = `2DA V1.0
*								A		0		1	1			0xF000
DEFAULT															
0x0023		PC														
0x1000		PA														
0x2000		PB														
`;

// --- A2: resdata.ini merge, keyed by PRE-SORT file row index -------------------

test("r1630 w9-A2: resdata.ini walkscale/runscale/bestiary land on the pre-sort row (CharAnimations.cpp:96–108)", () => {
	const resdata = {
		getKeyAsFloat: (tag, key, def) => (tag === "1" && key === "walkscale" ? 2.5 : def),
		getKeyAsInt: (tag, key, def) => (tag === "2" && key === "bestiary" ? 7 : def),
	};
	const rows = parseAvatarTables({ avatarsText: AVATARS, resdata });
	// file row order: 0x1000 (i=0), 0x2000 (i=1), 0x6023 (i=2) — resdata keys are file indexes
	const byId = new Map(rows.map((r) => [r.animId, r]));
	// file row order after the A3 fixture edit: 0x0023 (i=0), 0x1000 (i=1), 0x2000 (i=2)
	assert.equal(byId.get(0x1000).walkScale, 400, "Math.trunc(1000/2.5) on file row 1");
	assert.equal(byId.get(0x1000).runScale, 0, "no runscale key → unset");
	assert.equal(byId.get(0x2000).bestiary, 7, "bestiary on file row 2");
	assert.equal(byId.get(0x23).walkScale, 0, "no section 0 → defaults (missing section is skipped)");
	assert.equal(byId.get(0x23).bestiary, -1);
});

// --- A1 + A2 mapping + A3 mask in the factory ----------------------------------

function mkFactory(rows, hasFeature = () => false) {
	return createCharAnimationsFactory(rows, {
		getFactoryResource: () => null,
		getPalette16: () => null,
		getPalette32: () => null,
		getPalette: () => null,
		getMilliseconds: () => 0,
		hasFeature,
		log: () => {},
	});
}

test("r1630 w9-A1: AvatarStruct.Flags = bloodclr flags | wingbuff flags (CharAnimations.cpp:162–163,223)", () => {
	const rows = parseAvatarTables({
		avatarsText: AVATARS,
		bloodclrText: "2DA V1.0\n*\n\tVALUE\tRMIN\tRMAX\tFLAGS\nname\t254\t0x1000\t0x1000\t1\n", // FLAGS=AV_NO_BODY_HEAT
		wingbuffText: "2DA V1.0\n*\n\tFLAGS\n0x2000\t4096\n", // row name = animId, col0 = flags = AV_BUFFET_IMMUNITY
	});
	const factory = mkFactory(rows);
	const structFor = (animId) => {
		const n = factory.getAvatarsCount();
		for (let i = 0; i < n; i++) {
			const s = factory.getAvatarStruct(i);
			if (s.AnimID === animId) return s;
		}
		return null;
	};
	assert.equal(structFor(0x1000).Flags & 1, 1, "bloodclr bit survives into Flags");
	assert.equal(structFor(0x2000).Flags & 0x1000, 0x1000, "wingbuff bit OR-ed in");
	assert.equal(structFor(0x23).Flags, 0, "untouched row keeps Flags 0");
});

test("r1630 w9-A2: factory maps WalkScale/RunScale/Bestiary into AvatarStruct (CharAnimations.h:120)", () => {
	const resdata = {
		getKeyAsFloat: (tag, key, def) => (tag === "0" && key === "runscale" ? 4 : def),
		getKeyAsInt: (tag, key, def) => (tag === "0" && key === "bestiary" ? 3 : def),
	};
	const rows = parseAvatarTables({ avatarsText: AVATARS, resdata });
	const factory = mkFactory(rows);
	const s0 = factory.getAvatarStruct(0);
	assert.equal(s0.RunScale, 250, "Math.trunc(1000/4)");
	assert.equal(s0.WalkScale, 0);
	assert.equal(s0.Bestiary, 3);
});

test("r1630 w9-A3: ONE_BYTE_ANIMID collapses 0x6xxx/0xExxx to the low byte before the floor lookup (CharAnimations.cpp:726–731)", () => {
	const rows = parseAvatarTables({ avatarsText: AVATARS });
	const oneByte = (f) => f === GFFlags.ONE_BYTE_ANIMID;
	const factory = mkFactory(rows, oneByte);
	// 0x6023 → masked to 0x23 → floor row 0x0023
	const anims = factory(0x6023);
	assert.equal(
		anims.AvatarTable[anims.AvatarsRowNum].AnimID,
		0x23,
		"0x6023 & 0xff = 0x23 → floor 0x0023",
	);
	// without the feature flag the same id floors at 0x2000 (largest row ≤ 0x6023)
	const plain = mkFactory(parseAvatarTables({ avatarsText: AVATARS }));
	const a2 = plain(0x6023);
	assert.equal(
		a2.AvatarTable[a2.AvatarsRowNum].AnimID,
		0x2000,
		"no ONE_BYTE_ANIMID → plain 0xffff floor",
	);
	// 0xe000-class ids also collapse
	const a3 = factory(0xe023);
	assert.equal(
		a3.AvatarTable[a3.AvatarsRowNum].AnimID,
		0x23,
		"0xe023 & 0xff = 0x23 → floor 0x0023",
	);
	// non-PST nibble untouched: 0x5023 floors at 0x2000
	const a4 = factory(0x5023);
	assert.equal(a4.AvatarTable[a4.AvatarsRowNum].AnimID, 0x2000);
});

// --- w9 lows: A4 ctor init, A11 paperdoll warning -------------------------------

import { CharAnimations, getPaperdollImages, PaletteType } from "../src/core/CharAnimations.js";

test("r1630 w9-A4: ctor inits change[] all-true and ColorMods phase = 5*i (CharAnimations.cpp:713–720)", () => {
	const ca = new CharAnimations({});
	assert.ok(
		ca.change.every((c) => c === true),
		"change starts all-true",
	);
	assert.equal(ca.ColorMods.length, PaletteType.MAX * 8);
	assert.equal(ca.ColorMods[0].phase, 0);
	assert.equal(ca.ColorMods[1].phase, 5);
	assert.equal(ca.ColorMods[7].phase, 35);
});

test("r1630 w9-A11: getPaperdollImages logs the upstream warning on a missing BAM/PLT (CharAnimations.cpp:3100–3102, rule 12)", () => {
	// The one owning site of the line (w9 MG-4): owner "GetPaperdollImage", message
	// "BAM/PLT not found for ref: {}", naming the requested resref — and only for a
	// missing *factory* (w10 SCR-10: a loaded BAM with a short cycle is not a
	// resource-not-found event).
	const lines = [];
	const stop = captureLog(lines);
	try {
		assert.deepEqual(getPaperdollImages(null, null, 0, null, false, "NOPE"), []);
		assert.deepEqual(
			getPaperdollImages(
				{ getFrameCount: () => 0, getFrame: () => null, getCycleSize: () => 0 },
				null,
				0,
				null,
				false,
				"NOPE",
			),
			[],
		);
	} finally {
		stop();
	}
	assert.deepEqual(lines, ["WARNING [GetPaperdollImage] BAM/PLT not found for ref: NOPE"]);
});

// SPDX-License-Identifier: GPL-2.0-or-later
// Actor.js's rule-1 cites must point at the `Actor.cpp` limb they name (wave-13 S3-03: 27 of
// them pointed at neighbouring functions, e.g. `GetHighestLevel (Actor.cpp:2469–2477)` landed
// inside PlayDamageAnimation). The oracle checkout is local-only; the test skips without it.

import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";

const SRC = new URL(
	"../../../_blobs_/gemrb-master/gemrb/core/Scriptable/Actor.cpp",
	import.meta.url,
);
const PORT = new URL("../src/core/Scriptable/Actor.js", import.meta.url);

/** The cites repaired in r1719: [name, start, end]. */
const REPAIRED = [
	["ForceScriptCheck", 8390, 8400],
	["UpdatePosCounter", 11844, 11851],
	["GetHighestLevel", 10803, 10813],
	["GetSubRace", 11306, 11316],
	["GetCGGender", 2625, 2636],
	["GetSkillStat", 10391, 10395],
	["GetBaseCasterLevel", 5218, 5247],
	["CastingLevelBonus", 5276, 5294],
	["GetCasterLevel", 5296, 5300],
	["GetStars", 6852, 6857],
	["GetArmorWeightClass", 11435, 11450],
	["GetSpellFailure", 2339, 2362],
	["GetElevation", 8563, 8566],
	["GetScript", 6529, 6540],
	["MeleePenalty", 7062, 7067],
	["GetRacialEnemyBonus", 10984, 11007],
	["GetMaxEncumbrance", 10368, 10379],
	["GetEncumbranceFactor", 5313, 5331],
	["GetArmorFailure", 11459, 11475],
	["GetTotalArmorFailure", 11452, 11457],
	["GetKitName", 11722, 11734],
	["GetClassName", 11716, 11719],
	["GetRaceName", 11835, 11842],
	["GetVerbalConstant", 3553, 3560],
	["GetSoundFolder", 9217, 9239],
	["GetAnims", 435, 438],
];

test("every repaired Actor cite points at the definition it names", {
	skip: existsSync(SRC) ? false : "the local GemRB checkout (_blobs_/gemrb-master) is absent",
}, () => {
	const lines = readFileSync(SRC, "utf8").split("\n");
	for (const [name, start, end] of REPAIRED) {
		const def = lines[start - 1] ?? "";
		assert.ok(
			def.includes(`Actor::${name}`),
			`Actor.cpp:${start} should define ${name}, got: ${def.trim()}`,
		);
		assert.ok(!/^\s*$/.test(lines[end - 1] ?? ""), `the range ${start}–${end} ends on code`);
	}
});

test("the port cites those exact ranges", {
	skip: existsSync(SRC) ? false : "the local GemRB checkout (_blobs_/gemrb-master) is absent",
}, () => {
	const port = readFileSync(PORT, "utf8");
	for (const [name, start, end] of REPAIRED) {
		assert.ok(
			port.includes(`${name} (Actor.cpp:${start}–${end})`),
			`Actor.js should cite ${name} (Actor.cpp:${start}–${end})`,
		);
	}
});

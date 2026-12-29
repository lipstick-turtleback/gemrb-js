// SPDX-License-Identifier: GPL-2.0-or-later
// Actor.js's rule-1 cites must point at the `Actor.cpp` limb they name (wave-13 S3-03: 27 of
// them pointed at neighbouring functions, e.g. `GetHighestLevel (Actor.cpp:10877)` landed
// inside PlayDamageAnimation). The oracle checkout is local-only; the test skips without it.

import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";

const SRC = new URL(
	"../../../_refs_/gemrb-master/gemrb/core/Scriptable/Actor.cpp",
	import.meta.url,
);
const PORT = new URL("../src/core/Scriptable/Actor.js", import.meta.url);

/** The cites repaired in r1719: [name, start, end]. */
const REPAIRED = [
	["ForceScriptCheck", 8430, 8440],
	["GetBlurStep", 8704, 8725], // UpdatePosCounter was removed upstream.
	["GetHighestLevel", 10877, 10887],
	["GetSubRace", 11380, 11390],
	["GetCGGender", 2628, 2639],
	["GetSkillStat", 10465, 10469],
	["GetBaseCasterLevel", 5256, 5285],
	["CastingLevelBonus", 5314, 5332],
	["GetCasterLevel", 5334, 5338],
	["GetStars", 6892, 6897],
	["GetArmorWeightClass", 11509, 11524],
	["GetSpellFailure", 2342, 2365],
	["GetElevation", 8603, 8606],
	["GetScript", 6569, 6580],
	["MeleePenalty", 7102, 7107],
	["GetRacialEnemyBonus", 11058, 11081],
	["GetMaxEncumbrance", 10442, 10453],
	["GetEncumbranceFactor", 5351, 5369],
	["GetArmorFailure", 11533, 11549],
	["GetTotalArmorFailure", 11526, 11531],
	["GetKitName", 11796, 11808],
	["GetClassName", 11790, 11793],
	["GetRaceName", 11909, 11916],
	["GetVerbalConstant", 3563, 3570],
	["GetSoundFolder", 9291, 9313],
	["GetAnims", 437, 440],
];

test("every repaired Actor cite points at the definition it names", {
	skip: existsSync(SRC) ? false : "the local GemRB checkout (_refs_/gemrb-master) is absent",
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
	skip: existsSync(SRC) ? false : "the local GemRB checkout (_refs_/gemrb-master) is absent",
}, () => {
	const port = readFileSync(PORT, "utf8");
	for (const [name, start, end] of REPAIRED) {
		assert.ok(
			port.includes(`${name} (Actor.cpp:${start}–${end})`),
			`Actor.js should cite ${name} (Actor.cpp:${start}–${end})`,
		);
	}
});

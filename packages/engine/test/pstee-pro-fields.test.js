// SPDX-License-Identifier: GPL-2.0-or-later
// PSTEE-15 (docs/engine/archive/audits/audit-pstee-pro-fields-2026-12-14.md): PST:EE's own .PRO
// words at 0x54–0x63 (IESDP pro_v1 "[PSTEE]"; NearInfinity ProResource.java:276–284) are read, and
// the THAC0 bonus feeds the PEF_TOUCH roll (Actor.cpp:11853–11896). Port deviation, owner directive
// 2026-12-14, AGENTS.md rule 25.
import assert from "node:assert/strict";
import test from "node:test";
import { Actor } from "../src/index.js";
import { PRO_BASE_SIZE, parsePro } from "../src/plugins/PROImporter/PROImporter.js";

const PEF_TOUCH = 0x1000000; // Projectile.h:91

/** A bare PRO V1.0 base record with the eight PST:EE words at 0x54. */
function proWithWords(words) {
	const bytes = new Uint8Array(PRO_BASE_SIZE);
	const dv = new DataView(bytes.buffer);
	for (let i = 0; i < 8; i++) dv.setUint8(i, "PRO V1.0".charCodeAt(i));
	dv.setUint16(0x08, 2, true); // single target
	for (let i = 0; i < words.length; i++) dv.setInt16(0x54 + i * 2, words[i], true);
	return bytes;
}

test("parsePro reads PST:EE's eight signed words at 0x54–0x63", () => {
	// SPWI101 (chromatic orb) as shipped: angle 15,15 · curve 2,2 · THAC0 3,-127 · radius 0,0
	const r = parsePro(proWithWords([15, 15, 2, 2, 3, -127, 0, 0]), "SPWI101");
	assert.deepEqual(
		{ ...r.psteeFields },
		{
			angleMin: 15,
			angleMax: 15,
			curveMin: 2,
			curveMax: 2,
			thac0Bonus: 3,
			thac0BonusNonActor: -127,
			radiusMin: 0,
			radiusMax: 0,
		},
	);
	// GHOST's negative angle and wide radius keep their signs.
	const ghost = parsePro(proWithWords([-60, 60, 4, 7, 0, 0, 1, 400]), "GHOST").psteeFields;
	assert.deepEqual([ghost.angleMin, ghost.radiusMax], [-60, 400]);
	assert.ok(Object.isFrozen(ghost), "shared by reference across projectile copies");
});

test("parsePro gives zeros for a file that does not set them (every non-PST:EE file measured)", () => {
	const r = parsePro(proWithWords([0, 0, 0, 0, 0, 0, 0, 0]), "ARROW");
	assert.ok(Object.values(r.psteeFields).every((v) => v === 0));
});

/** A touch-roll context: roll 10 on d20, caster to-hit 0, defense 13 (needs +3 to hit). */
function touchCtx() {
	const caster = { luckyRoll: () => 10, getStat: () => 0, getToHit: () => 0 };
	return {
		services: {
			game: { getActorByGlobalID: () => caster },
			gameData: { getMiscRule: () => 20 },
		},
		getStat: () => 0,
		getDefense: () => 13,
		isReverseToHit: () => false,
	};
}
const touchPro = (psteeFields) => ({
	ExtFlags: PEF_TOUCH,
	form: 0,
	getCaster: () => 7,
	psteeFields,
});

test("TouchAttack adds the projectile's THAC0 bonus to the caster's to-hit", () => {
	// toHit + roll < defense fails (Actor.cpp:11890–11894): 0 + 10 < 13 misses, 3 + 10 < 13 hits.
	assert.equal(
		Actor.prototype.touchAttack.call(touchCtx(), touchPro(null)),
		false,
		"no fields: GemRB's roll",
	);
	assert.equal(Actor.prototype.touchAttack.call(touchCtx(), touchPro({ thac0Bonus: 0 })), false);
	assert.equal(Actor.prototype.touchAttack.call(touchCtx(), touchPro({ thac0Bonus: 2 })), false);
	assert.equal(Actor.prototype.touchAttack.call(touchCtx(), touchPro({ thac0Bonus: 3 })), true);
});

test("the non-actor bonus (-127 wherever set) changes nothing: a non-actor caster already misses", () => {
	const ctx = touchCtx();
	ctx.services.game.getActorByGlobalID = () => null;
	assert.equal(
		Actor.prototype.touchAttack.call(ctx, touchPro({ thac0Bonus: 3, thac0BonusNonActor: -127 })),
		false,
	);
});

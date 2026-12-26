// r1584 — verify CalculateSpeedFromRate (Actor.cpp:5343–5358) and CalculateSpeedFromINI
// (:5360–5385) in Actor.js against upstream (CalculateSpeed dispatch itself is already
// verified). FromRate: movementRate = GetStat(IE_MOVEMENTRATE); encumbranceFactor =
// GetEncumbranceFactor; EA > EA_GOODCUTOFF(30) && !third → no slowdown (drow cheat);
// else movementRate /= factor (int truncation); 0 → 0, else int(1500 / rate).
// FromINI: animid = BaseStats[IE_ANIMATION_ID] (& 0xff with ONE_BYTE_ANIMID); avatar =
// GetAvatarStruct(animid); RunScale if set && IF_RUNNING, else WalkScale, else 0;
// encumbranceFactor <= 2 → newSpeed *= factor, else 0 (speeds are pre-inverted).
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { GFFlags } from "@gemrb-js/formats/core/globals.js";
import { IF } from "../src/core/Scriptable/Scriptable.js";
import { Actor, IE } from "../src/index.js";

function mkActor({
	features = [],
	third = false,
	ea = 10,
	movementRate = 9,
	encumbrance = 1,
	animid = 0x6400,
	avatar = { WalkScale: 6, RunScale: 4 },
	running = false,
} = {}) {
	const a = new Actor({ hasFeature: (f) => features.includes(f) });
	a.third = third;
	a.BaseStats = { [IE.IE_EA]: ea, [IE.IE_ANIMATION_ID]: animid };
	a.getStat = (s) => (s === IE.IE_MOVEMENTRATE ? movementRate : 0);
	a.getEncumbranceFactor = () => encumbrance;
	a.getInternalFlag = () => (running ? IF.RUNNING : 0);
	a.services.getAvatarStruct = () => avatar;
	return a;
}

test("r1584: CalculateSpeedFromRate — encumbrance divide, drow cheat, int 1500/rate (:5343–5358)", () => {
	// rate 9, factor 1 → 1500/9 = 166 (int)
	assert.equal(mkActor({ movementRate: 9, encumbrance: 1 }).calculateSpeedFromRate(false), 166);
	// rate 10, factor 2 → 10/2=5 → 300
	assert.equal(mkActor({ movementRate: 10, encumbrance: 2 }).calculateSpeedFromRate(false), 300);
	// truncation: rate 7, factor 2 → floor(7/2)=3 → 500
	assert.equal(
		mkActor({ movementRate: 7, encumbrance: 2 }).calculateSpeedFromRate(false),
		500,
		"int truncation on both divides",
	);
	// rate 0 → 0
	assert.equal(mkActor({ movementRate: 0 }).calculateSpeedFromRate(false), 0);
	// EA > 30 (goodcutoff) && !third → no encumbrance divide: rate 10, factor 2 → 150
	assert.equal(
		mkActor({ movementRate: 10, encumbrance: 2, ea: 31 }).calculateSpeedFromRate(false),
		150,
		"EA>EA_GOODCUTOFF && !third → skip slowdown (:5349–5351)",
	);
	// same but third (iwd2) → slowdown applies
	assert.equal(
		mkActor({ movementRate: 10, encumbrance: 2, ea: 31, third: true }).calculateSpeedFromRate(
			false,
		),
		300,
		"third → divide still applies (:5349)",
	);
	// EA == 30 exactly → NOT > cutoff → divide applies
	assert.equal(
		mkActor({ movementRate: 10, encumbrance: 2, ea: 30 }).calculateSpeedFromRate(false),
		300,
		"EA == GOODCUTOFF → still divides",
	);
});

test("r1584: CalculateSpeedFromINI — avatar walk/run scale, ONE_BYTE_ANIMID, encumbrance (:5360–5385)", () => {
	// walk: WalkScale 6, not running → 6 * factor 1 = 6
	assert.equal(mkActor({ avatar: { WalkScale: 6, RunScale: 4 } }).calculateSpeedFromINI(false), 6);
	// running + RunScale → RunScale * 1 = 4
	assert.equal(
		mkActor({ avatar: { WalkScale: 6, RunScale: 4 }, running: true }).calculateSpeedFromINI(false),
		4,
		"IF_RUNNING && RunScale → RunScale (:5372–5373)",
	);
	// running but no RunScale → WalkScale
	assert.equal(
		mkActor({ avatar: { WalkScale: 6 }, running: true }).calculateSpeedFromINI(false),
		6,
	);
	// neither scale → 0 (3 pst immobile anims)
	assert.equal(mkActor({ avatar: {} }).calculateSpeedFromINI(false), 0);
	// encumbrance 2 → doubles (slows): 6*2 = 12
	assert.equal(
		mkActor({ avatar: { WalkScale: 6 }, encumbrance: 2 }).calculateSpeedFromINI(false),
		12,
		"factor<=2 → newSpeed *= factor (:5382–5383)",
	);
	// encumbrance 3 → 0
	assert.equal(
		mkActor({ avatar: { WalkScale: 6 }, encumbrance: 3 }).calculateSpeedFromINI(false),
		0,
		"factor>2 → 0 (:5384)",
	);
	// ONE_BYTE_ANIMID masks animid & 0xff before the avatar lookup
	let seen = -1;
	const a = mkActor({
		features: [GFFlags.ONE_BYTE_ANIMID],
		animid: 0x1e123,
		avatar: { WalkScale: 5 },
	});
	a.services.getAvatarStruct = (id) => {
		seen = id;
		return { WalkScale: 5 };
	};
	a.calculateSpeedFromINI(false);
	assert.equal(seen, 0x23, "animid & 0xff = 35 (:5366–5368)");
	// dispatch: RESDATA_INI → INI path, else rate path
	const ini = mkActor({
		features: [GFFlags.RESDATA_INI],
		movementRate: 9,
		avatar: { WalkScale: 6 },
	});
	assert.equal(ini.calculateSpeed(false), 6, "RESDATA_INI → CalculateSpeedFromINI (:5335)");
	const rate = mkActor({ movementRate: 9 });
	assert.equal(rate.calculateSpeed(false), 166, "else → CalculateSpeedFromRate (:5338)");
});

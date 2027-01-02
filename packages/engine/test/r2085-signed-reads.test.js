// Signed/unsigned read and comparison law (r2085 SIGN-1…SIGN-5).
//
// DataStream's readers are typed the way GemRB's are: `ReadPoint` is two SIGNED
// words, `ReadSize` is two UNSIGNED words (core/Streams/DataStream.cpp:76–108).
// Five port sites had the wrong half of that pair, or compared a stat as a JS
// signed number where C++ compares an `ieDword`. Each case below is a synthetic
// input on which the two laws disagree, so a regression fails the test and not
// just a reviewer. See docs/engine/archive/audits/audit-signed-unsigned-2026-12-15.md.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { FX_RESULT } from "../src/core/EffectQueue.js";
import { Actor } from "../src/core/Scriptable/Actor.js";
import { parseAre, parseAreEntities } from "../src/plugins/AREImporter/AREFormat.js";
import { buildFxOpcodes } from "../src/plugins/FXOpcodes/handlers.js";
import { leaveParty } from "../src/plugins/GUIScript/GUIScript.js";
import {
	PRO_AREA_EXTENSION,
	PRO_EXTENSION_SIZE,
	parsePro,
} from "../src/plugins/PROImporter/PROImporter.js";

const FIXTURE = new URL(
	"../../formats/test/fixtures/gemrb-demo/override/ar0100.are",
	import.meta.url,
);

/** A copy of the demo's AR0100 with two little-endian words overwritten. */
function patchedArea(patches) {
	const bytes = Uint8Array.from(readFileSync(FIXTURE));
	const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	for (const [offset, value] of patches) view.setUint16(offset, value, true);
	const are = parseAre({ name: "ar0100.are", bytes });
	return { are, ents: parseAreEntities(bytes, are) };
}

// Field offsets inside a record, summed from the parse order in AREFormat.js.
const IP_BBOX_MAX = 38; // info point stride 0xC4
const CONT_BBOX_MAX = 60; // container stride 0xC0
const DOOR_OPEN_W_MAX = 60; // door stride 0xC8: open x@56 y@58, then w/h max
const DOOR_OPEN_H_MAX = 62;
const DOOR_CLOSED_W_MAX = 68; // closed x@64 y@66, then w/h max
const DOOR_CLOSED_H_MAX = 70;

test("SIGN-1: an info point's second bbox corner is a ReadSize (unsigned)", () => {
	const base = parseAre({ name: "ar0100.are", bytes: readFileSync(FIXTURE) });
	const origin = parseAreEntities(readFileSync(FIXTURE), base).infoPoints[0].bbox;
	const { ents } = patchedArea([
		[base.infoPointsOffset + IP_BBOX_MAX, 0xffff],
		[base.infoPointsOffset + IP_BBOX_MAX + 2, 0xffff],
	]);
	const bbox = ents.infoPoints[0].bbox;
	// DataStream.cpp:99–108: the corner is ReadScalar<int, ieWord> → 65535, not -1.
	assert.equal(bbox.x, origin.x);
	assert.equal(bbox.w, 0xffff - origin.x);
	assert.equal(bbox.h, 0xffff - origin.y);
});

test("SIGN-2: a container's second bbox corner is a ReadSize (unsigned)", () => {
	const base = parseAre({ name: "ar0100.are", bytes: readFileSync(FIXTURE) });
	const origin = parseAreEntities(readFileSync(FIXTURE), base).containers[0].bbox;
	const { ents } = patchedArea([
		[base.containersOffset + CONT_BBOX_MAX, 0xffff],
		[base.containersOffset + CONT_BBOX_MAX + 2, 0xffff],
	]);
	const bbox = ents.containers[0].bbox;
	assert.equal(bbox.w, 0xffff - origin.x);
	assert.equal(bbox.h, 0xffff - origin.y);
});

test("SIGN-3: door bboxes read the corner unsigned and fold w -= x signed", () => {
	const base = parseAre({ name: "ar0100.are", bytes: readFileSync(FIXTURE) });
	const origin = parseAreEntities(readFileSync(FIXTURE), base).doors[0];
	const { ents } = patchedArea([
		[base.doorsOffset + DOOR_OPEN_W_MAX, 0xffff],
		[base.doorsOffset + DOOR_OPEN_H_MAX, 0xffff],
		[base.doorsOffset + DOOR_CLOSED_W_MAX, 0xffff],
		[base.doorsOffset + DOOR_CLOSED_H_MAX, 0xffff],
	]);
	const door = ents.doors[0];
	assert.equal(door.openedBBox.w, 0xffff - origin.openedBBox.x);
	assert.equal(door.openedBBox.h, 0xffff - origin.openedBBox.y);
	assert.equal(door.closedBBox.w, 0xffff - origin.closedBBox.x);
	assert.equal(door.closedBBox.h, 0xffff - origin.closedBBox.y);
	// AREImporter.cpp:842–843 → DataStream.cpp:99–108 + the `r.w -= r.x` fold:
	// a max corner below the origin stays a negative extent in both laws, so the
	// signed subtraction is pinned too (Region::w is an int).
	const under = patchedArea([[base.doorsOffset + DOOR_OPEN_W_MAX, 1]]);
	assert.equal(under.ents.doors[0].openedBBox.w, 1 - origin.openedBBox.x);
});

test("SIGN-4: a projectile's tileCoord is a ReadPoint (signed)", () => {
	const bytes = new Uint8Array(PRO_EXTENSION_SIZE);
	const view = new DataView(bytes.buffer);
	for (let i = 0; i < "PRO V1.0".length; i++) bytes[i] = "PRO V1.0".charCodeAt(i);
	view.setUint16(0x08, PRO_AREA_EXTENSION, true); // 3 → the block is read
	view.setUint16(0x200 + 0x48, 0xffff, true); // tileCoord.x
	view.setUint16(0x200 + 0x4a, 0xffff, true); // tileCoord.y
	const pro = parsePro(bytes, "signed.pro");
	// PROImporter.cpp:132 → DataStream.cpp:76–82 (two signed words). The zero
	// default (64/64) must not swallow this: -1 is a real authored value.
	assert.deepEqual(pro.extension.tileCoord, { x: -1, y: -1 });
});

/** A bare actor whose HP bookkeeping matches a live one. */
function actorWithHp(hp, maxHp = 100) {
	const actor = new Actor({});
	actor.setBase(IE.IE_MAXHITPOINTS, maxHp);
	// The death path writes a signed JS number into the stat (pcf_hitpoint), which
	// is exactly the representation every SIGN-5 comparison has to fold.
	actor.setBaseHP(hp);
	actor.Modified[IE.IE_HITPOINTS] = hp;
	return actor;
}

test("SIGN-5a: healing a downed member restores it to full (unsigned newHp)", () => {
	const actor = actorWithHp(-10);
	actor.heal(5); // Actor.cpp:8208–8209 — 0xFFFFFFF6 + 5 wraps, std::min picks max
	assert.equal(actor.getBase(IE.IE_HITPOINTS), 100);

	const alive = actorWithHp(40, 100);
	alive.heal(5); // the ordinary arm is untouched
	assert.equal(alive.getBase(IE.IE_HITPOINTS), 45);
	assert.equal(alive.getStat(IE.IE_HITPOINTS), 45);
});

test("SIGN-5b: the GetHpAdjustment guard leaves the downed alone", () => {
	const mk = () => {
		const a = actorWithHp(-10, 100);
		a.InParty = true;
		a.hasPlayerClass = () => true;
		a.isWarrior = () => true;
		a.services.getConstitutionBonus = () => -5;
		a.services.statConHpWarrior = 1;
		a.services.statConHpNormal = 0;
		return a;
	};
	// Actor.cpp:6208: BaseStats (ieDword) + int wraps, so `<= 0` only matches 0.
	// A downed member must therefore get the plain constitution adjustment.
	assert.equal(mk().getHpAdjustment(1), -5);

	// The one reachable arm: an exactly-zero sum keeps its 1hp/level floor.
	const zero = actorWithHp(5, 100);
	zero.hasPlayerClass = () => true;
	zero.isWarrior = () => true;
	zero.services.getConstitutionBonus = () => -5;
	assert.equal(zero.getHpAdjustment(1), 1 - 5); // multiplier - BaseStats
	assert.equal(zero.getHpAdjustment(1, true, false), -5, "the bonus alone, as RefreshHP needs it");

	// One who is alive is spared below zero too: one hit point and eight levels at -1 each (CONHP-1).
	const prisoner = actorWithHp(1, 56);
	prisoner.hasPlayerClass = () => true;
	prisoner.services.getConstitutionBonus = () => -1;
	assert.equal(prisoner.getHpAdjustment(8), 8 - 1);
});

test("SIGN-5c: MaximumHpModifier still lands on a downed member", () => {
	// The handler is registered by name, so reach it through the real table.
	const desc = buildFxOpcodes({}).find((d) => d.name === "MaximumHPModifier");
	assert.ok(desc, "MaximumHPModifier is registered");
	const fx = { Parameter1: 10, Parameter2: 3, TimingMode: 2, IsVariable: 0, FirstApply: 1 };
	// FXOpcodes.cpp:1661 — BASE_GET is an ieDword, so `<= 0` is only 0.
	const downed = actorWithHp(-10, 100);
	assert.notEqual(desc.fn(null, downed, fx), FX_RESULT.NOT_APPLIED);
	// A member at exactly 0 is the refused case upstream.
	const dead = actorWithHp(0, 100);
	assert.equal(desc.fn(null, dead, fx), FX_RESULT.NOT_APPLIED);
});

test("SIGN-5d: LeaveParty runs the farewell for a downed member", () => {
	const calls = [];
	const actor = actorWithHp(-10);
	actor.stop = () => calls.push("stop");
	actor.addAction = (a) => calls.push(a);
	const game = {
		findPC: () => actor,
		leaveParty: (_a, b) => calls.push(["leave", b]),
	};
	const gs = {
		getGame: () => game,
		generateAction: (s) => ({ src: s }),
	};
	leaveParty(gs, 1, 1);
	// GUIScript.cpp:10466 — GetBase is an ieDword; -10 as stored still means "> 0".
	assert.deepEqual(calls[0], "stop");
	assert.equal(calls[1].src, "Dialogue([PC])");
	assert.deepEqual(calls[2], ["leave", false]);
});

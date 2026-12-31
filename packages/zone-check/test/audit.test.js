// SPDX-License-Identifier: GPL-2.0-or-later
// The parts of a zone sweep that do not need a game: which zones an install has, what counts as a
// floor that drew, and what the report says about them.

import assert from "node:assert/strict";
import test from "node:test";
import { areaRefs, DAYNIGHT, EXTENDED_NIGHT, zonesWithType } from "../src/areas.js";
import { auditZone, checkFloor, sameSurface } from "../src/audit.js";
import { json, summary, table } from "../src/report.js";

/** An engine whose scheduler answers with whatever the test put in it. */
const engineOf = (byType) => ({
	scheduler: {
		async getBytes(name, type) {
			return byType.get(`${name}:${type}`) ?? null;
		},
	},
});

/** A floor of one colour: the smallest thing that is a whole RGBA picture. */
const floor = (width, height, rgba) => {
	const data = new Uint8Array(width * height * 4);
	for (let i = 0; i < data.length; i += 4) data.set(rgba, i);
	return { width, height, data };
};

test("a key's ARE entries are the zone list, read from the entry and not from the map key", () => {
	// The map key is deliberately unparseable: the port once read it and emptied the picker.
	const key = {
		resources: new Map([
			["\u0000not-a-resref", { resRef: "AR0300", type: 1010 }],
			["whatever", { resRef: "ar0100", type: 1010 }],
			["x", { resRef: "AR0100", type: 1010 }], // the same zone twice: the key carries synonyms
			["y", { resRef: "MAGIC", type: 1010 + 1 }], // another kind of zone
		]),
	};
	assert.deepEqual(areaRefs(key), ["AR0100", "AR0300"], "sorted, upper case, unique");
	assert.deepEqual(areaRefs(key, 1011), ["MAGIC"], "the ARE id is a default, not a law");
	assert.deepEqual(areaRefs({}), [], "an install with no key has no zones");
	assert.deepEqual(areaRefs(null), []);
});

test("zones are grouped by their own type bits, never by a list of names", () => {
	const types = new Map([
		["NIGHT", { areaType: DAYNIGHT | EXTENDED_NIGHT }],
		["PLAIN", { areaType: DAYNIGHT }],
		["CELLAR", { areaType: 0x20 }],
		["MISSING", undefined],
	]);
	const areaOf = (ref) => types.get(ref);
	assert.deepEqual(zonesWithType(areaOf, [...types.keys()], EXTENDED_NIGHT), ["NIGHT"]);
	assert.deepEqual(zonesWithType(areaOf, [...types.keys()], DAYNIGHT), ["NIGHT", "PLAIN"]);
	assert.deepEqual(zonesWithType(areaOf, [...types.keys()], 0x20), ["CELLAR"]);
	assert.deepEqual(zonesWithType(areaOf, [...types.keys()], 0x80), [], "an area with no header");
});

test("a floor counts as drawn only when it is the whole picture and part of it is painted", () => {
	assert.deepEqual(checkFloor(floor(4, 4, [1, 2, 3, 255])).problems, [], "a painted floor is fine");

	const blank = checkFloor(floor(4, 4, [0, 0, 0, 0]));
	assert.equal(blank.painted, 0);
	assert.equal(blank.problems[0].step, "floor");
	assert.match(blank.problems[0].why, /blank/u);

	const short = checkFloor({ width: 4, height: 4, data: new Uint8Array(10) });
	assert.match(short.problems[0].why, /RGBA picture is 64/u);

	assert.match(checkFloor(null).problems[0].why, /no size/u);
	assert.match(checkFloor({ width: 0, height: 8 }).problems[0].why, /no size/u);
});

test("a floor painted in one channel alone is still a floor that drew", () => {
	// The sample steps by 4*97, so it walks the channels; a flat picture must not look blank
	// because the first samples all landed on a zero channel.
	for (const rgba of [
		[9, 0, 0, 255],
		[0, 9, 0, 255],
		[0, 0, 9, 255],
	]) {
		assert.deepEqual(checkFloor(floor(200, 200, rgba)).problems, [], `${rgba} is painted`);
	}
});

test("two floors are the same only when every byte agrees", () => {
	const one = floor(3, 3, [1, 2, 3, 4]);
	assert.equal(sameSurface(one, floor(3, 3, [1, 2, 3, 4])), true);
	assert.equal(sameSurface(one, floor(3, 3, [1, 2, 3, 5])), false);
	assert.equal(sameSurface(one, floor(3, 2, [1, 2, 3, 4])), false, "a different size is different");
	assert.equal(sameSurface(one, null), false);
});

test("a zone with no ARE at all is reported, not thrown", async () => {
	const result = await auditZone({ engine: engineOf(new Map()), ref: "ar9999" });
	assert.equal(result.ref, "AR9999");
	assert.equal(result.ok, false);
	assert.equal(result.problems[0].step, "are");
	assert.equal(result.width, 0);
});

test("the report names the zones, what they hold, and the ones that failed", () => {
	const sweep = {
		zones: [
			{
				ref: "AR0100",
				ok: true,
				width: 64,
				height: 32,
				painted: 4,
				sampled: 4,
				entities: { doors: 2, secret: 0, traps: 1, containers: 3, infoPoints: 4, actors: 5 },
				problems: [],
			},
			{
				ref: "AR0200",
				ok: false,
				width: 0,
				height: 0,
				painted: 0,
				sampled: 0,
				problems: [{ step: "wed", why: "tilemap AR0200 not found" }],
			},
		],
		ok: 1,
		failed: [],
	};
	sweep.failed = sweep.zones.filter((zone) => !zone.ok);

	const text = table(sweep.zones);
	const [header, first, second] = text.split("\n");
	assert.match(header, /^zone\s+floor\s+painted\s+doors\s+chest\s+trig\s+actors\s+verdict$/u);
	assert.match(first, /^AR0100\s+64×32\s+100%\s+2\s+3\s+4\s+5\s+ok$/u);
	assert.match(second, /^AR0200\s+—\s+—\s+—\s+—\s+—\s+—\s+wed: tilemap AR0200 not found$/u);

	const said = summary(sweep, "an install");
	assert.match(said, /2 zones in an install: 1 load and draw, 1 did not/u);
	assert.match(said, /AR0200: wed: tilemap AR0200 not found/u);

	assert.equal(JSON.parse(json({ zones: sweep.zones })).zones.length, 2);
});

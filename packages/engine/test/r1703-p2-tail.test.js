// r1703 — the bug-shaped P2 rows of the 2026-12-03 quality sweep, each pinned against the
// oracle: PathFinder's runaway-loop guard, EffectQueue's unsupported-ids `default:break`
// arm, and Item's name-resolved glow opcode.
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
import { Point } from "@gemrb-js/formats/core/Region.js";
import { calculateRunAwayPoint } from "../src/core/PathFinder.js";
import { PATH_MAP_FLAGS as F } from "../src/core/Searchmap.js";
import {
	Actor,
	AreaMap,
	Color,
	Effect,
	EffectQueue,
	FX_DURATION,
	Game,
	IE,
	Item,
} from "../src/index.js";
import { makeTileProps } from "./helpers/tileprops.js";

const fx = (o) => Object.assign(new Effect(), o);

/** Capture engine log lines (the Log seam, not the console) — rule 12 assertions. */
function capture(fn) {
	const lines = [];
	toggleLogging(true);
	addLogWriter({
		writeLogMessage(m) {
			lines.push(`${m.owner ?? ""}: ${m.message ?? ""}`);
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
const map = (width, height, tiles) => makeTileProps({ width, height, flags: tiles });

// --- PathFinder.cpp:145 — the bail-out that makes the loop's progress argument provable ----

test("runaway walk bails when the normalized deltas are inside 0.333 (PathFinder.cpp:145)", () => {
	// `NormalizeDeltas` (PathFinder.cpp:632–637) rounds away from zero, so a whole number is
	// the only non-zero delta the walk can see — and the oracle's `<= 0.333` test is therefore
	// exactly the "the probe would not move" case. Source == threat is that case.
	const tiles = map(40, 20, new Uint8Array(800).fill(F.PASSABLE));
	const source = new Point(168, 102);
	assert.equal(
		calculateRunAwayPoint(tiles, source, new Point(168, 102), 40, 100, 1, 566),
		null,
		"zero away-vector → false, not a point",
	);
	// A one-pixel delta survives normalization, so the walk must move and terminate.
	const away = calculateRunAwayPoint(tiles, source, new Point(167, 102), 40, 100, 1, 566);
	assert.notEqual(away, null);
	assert.ok(away.x > source.x, "walked away from the threat along +x");
	assert.equal(away.y, source.y);
	// Upstream's own limit: SquaredDistance(p, s) < maxPathLength² * DIAGONAL² (PathFinder.cpp:146).
	const diagonal = 16;
	assert.ok(
		Math.hypot(away.x - source.x, away.y - source.y) <= 40 * diagonal,
		"destination stays inside maxPathLength tiles",
	);
});

test("runaway walk terminates on fully blocked terrain (bounded tries, never an unbounded loop)", () => {
	// The only other exit is `tries > RAND_DEGREES_OF_FREEDOM` (PathFinder.cpp:154). Pinning the
	// flip count proves the loop cannot spin: every blocked probe advances `tries`.
	const tiles = map(40, 20, new Uint8Array(800).fill(F.SIDEWALL));
	const source = new Point(168, 102);
	let flips = 0;
	const stuck = calculateRunAwayPoint(tiles, source, new Point(148, 102), 40, 100, 1, 566, () => {
		flips++;
		return flips % 2 === 1;
	});
	assert.deepEqual(stuck, source, "no passable probe → the start point is returned");
	assert.equal(flips, 32, "16 tries × 2 flips (RAND_DEGREES_OF_FREEDOM = 16, PathFinder.cpp:154)");
});

test("runaway walk moves at least 3 px per passable probe, so the distance limit is reached", () => {
	const tiles = map(80, 40, new Uint8Array(3200).fill(F.PASSABLE));
	const source = new Point(200, 200);
	const away = calculateRunAwayPoint(tiles, source, new Point(190, 200), 40, 100, 1, 566);
	assert.notEqual(away, null);
	const dx = Math.abs(away.x - source.x);
	assert.ok(dx > 0 && dx % 3 === 0, `probe step is 3 * delta px, got ${dx}`);
});

// --- EffectQueue.cpp:1890–1930 — the `default: break;` arm still adds the bonus -----------

test("bonusAgainstCreature adds the bonus for an ids table upstream does not support", () => {
	// `switch (ids)` covers 0–9; anything else hits `default: break;` and falls through to
	// `sum += val` (EffectQueue.cpp:1913–1927). The port used to `continue` there and silently
	// drop the bonus — a stricter rule than the oracle's.
	const q = new EffectQueue();
	q.addEffect(
		fx({
			Opcode: 100,
			Parameter1: 4,
			Parameter2: 12, // not one of the nine ids tables
			Parameter3: 5,
			TimingMode: FX_DURATION.INSTANT_LIMITED,
		}),
	);
	const target = { getStat: () => 0, getActiveClass: () => 0, getClassMask: () => 0 };
	assert.equal(q.bonusAgainstCreature(100, target), 5, "default arm counts");
	// Parameter3 == 0 → upstream's `if (!val) val = 2;` (:1929–1930).
	const q2 = new EffectQueue();
	q2.addEffect(
		fx({
			Opcode: 100,
			Parameter1: 4,
			Parameter2: 12,
			Parameter3: 0,
			TimingMode: FX_DURATION.INSTANT_LIMITED,
		}),
	);
	assert.equal(q2.bonusAgainstCreature(100, target), 2);
	// A supported table that does not match still filters the effect out (:1900–1909).
	const q3 = new EffectQueue();
	q3.addEffect(
		fx({
			Opcode: 100,
			Parameter1: 255,
			Parameter2: 2, // EA
			Parameter3: 5,
			TimingMode: FX_DURATION.INSTANT_LIMITED,
		}),
	);
	const pc = { getStat: (stat) => (stat === IE.IE_EA ? 128 : 0) };
	assert.equal(q3.bonusAgainstCreature(100, pc), 0, "EA mismatch still excluded");
	// ids 5 is the active class, ids 9 the class mask (EffectQueue.cpp:1909–1917).
	const q4 = new EffectQueue();
	q4.addEffect(
		fx({
			Opcode: 100,
			Parameter1: 3,
			Parameter2: 5,
			Parameter3: 1,
			TimingMode: FX_DURATION.INSTANT_LIMITED,
		}),
	);
	assert.equal(q4.bonusAgainstCreature(100, { getActiveClass: () => 3 }), 1);
	assert.equal(q4.bonusAgainstCreature(100, { getActiveClass: () => 2 }), 0);
	const q5 = new EffectQueue();
	q5.addEffect(
		fx({
			Opcode: 100,
			Parameter1: 0x4,
			Parameter2: 9,
			Parameter3: 1,
			TimingMode: FX_DURATION.INSTANT_LIMITED,
		}),
	);
	assert.equal(q5.bonusAgainstCreature(100, { getClassMask: () => 0x4 }), 1);
	assert.equal(q5.bonusAgainstCreature(100, { getClassMask: () => 0x8 }), 0);
});

// --- Item.cpp:230–241 — `Color:PulseRGB` is resolved by name, never inlined ---------------

const pal32 = () => {
	const pal = Array.from({ length: 32 }, () => new Color(0, 0, 0, 255));
	pal[16] = new Color(0x11, 0x22, 0x33, 255);
	return pal;
};

test("buildGlowEffect resolves Color:PulseRGB through the EffectRef seam", () => {
	const it = new Item();
	const asked = [];
	const glow = it.buildGlowEffect(3, {
		getPalette32: pal32,
		resolveEffect: (name) => {
			asked.push(name);
			return 0x40; // a renumbered table must be honoured
		},
	});
	assert.deepEqual(asked, ["Color:PulseRGB"], "the ref is resolved by name");
	assert.equal(glow.Opcode, 0x40, "the resolved opcode, not the shipped 9");
	assert.equal(glow.Parameter1, 0x112233, "PAL32 entry 16 → rgb");
	assert.equal(glow.Parameter2, 128 << 16, "location | speed");
	assert.equal(glow.TimingMode, FX_DURATION.INSTANT_WHILE_EQUIPPED);
});

test("buildGlowEffect falls back to the shipped effects.ids value and logs an unresolved ref", () => {
	const it = new Item();
	it.ItemResRef = "pstsw01";
	// No resolver: the fallback is effects.ids' own Color:PulseRGB entry (9), warned once.
	assert.equal(it.buildGlowEffect(3, { getPalette32: pal32 }).Opcode, 9);
	// A resolver that cannot find the ref is a failure, not a silent 9 (rule 12).
	const { lines, result } = capture(() =>
		it.buildGlowEffect(3, { getPalette32: pal32, resolveEffect: () => -1 }),
	);
	assert.equal(result, null, "unresolved ref → no effect");
	assert.ok(
		lines.some((line) => line.includes("Color:PulseRGB unresolved") && line.includes("pstsw01")),
		`expected a logged refusal naming the item, got: ${lines.join(" | ")}`,
	);
	// No palette → no glow (upstream dereferences GetPalette32, the port reports it).
	assert.equal(it.buildGlowEffect(3, { getPalette32: () => null }), null);
});

// --- Game.cpp:817 — `delete map` releases the Map's terrain with it ----------------------

test("DelMap (Game.cpp:747–826) tells the resource cache to release the map's WED/TIS", () => {
	// Upstream's `delete map` frees the Map and its TileMap; the port's resource cache is
	// process-wide, so the teardown has to be named. Refused deletions must not release.
	const released = [];
	const game = new Game({ forgetMapResources: (map) => released.push(map.getScriptRef()) });
	const current = new AreaMap("active");
	game.addMap(current);
	game.getMap("active", true); // the current map can never be evicted
	let canFree = false;
	const away = new AreaMap("away");
	away.canFree = () => canFree; // Game.cpp:781 — a map that cannot be freed stays
	away.purgeArea = () => {};
	game.addMap(away);
	game.pcs.push(new Actor());

	assert.equal(game.delMap(1), 1, "CanFree refusal (Game.cpp:781)");
	assert.deepEqual(released, [], "a refused deletion frees nothing");
	assert.equal(game.maps.length, 2);

	// The allowed deletion is the one that destroys the map.
	canFree = true;
	assert.equal(game.delMap(1), 1);
	assert.deepEqual(released, ["away"], "released exactly the destroyed area");
	assert.equal(game.maps.length, 1);
	assert.equal(game.getCurrentArea(), current, "the loaded map survives");
	// The current map is never destroyed in any case (Game.cpp:755–758).
	assert.equal(game.delMap(0, true), -1);
	assert.deepEqual(released, ["away"]);
});

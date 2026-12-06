// Wave-10 LOW batch 2 pins (round 1674): the svc() seams that shadowed actor law
// (W10-SCR-3/4), the three-times-written stance table + stale CharAnimations
// header (W10-SCR-6/7), the paperdoll "not found" cause (W10-SCR-10), the
// PolymorphCache record with no consumer (W10-SCR-9), DialogFlags metadata
// (W10-GS-8), the duplicated store flag (W10-GS-10), the never-cleared island
// polygon cache (W10-GS-12), the optional-chained GSUtils diagnostic (W10-GS-13)
// and the silent ChangeStoreMarkup guard (W10-GS-14).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { getPaperdollImages } from "../src/core/CharAnimations.js";
import { getPolygon2DA, inspectEdges } from "../src/core/GameScript/GSUtils.js";
import {
	DF_FREEZE_SCRIPTS,
	DF_IN_CONTAINER,
	DF_IN_DIALOG,
	DF_INTERACT,
	DF_OPENCONTINUEWINDOW,
	DF_OPENENDWINDOW,
	DF_POSTPONE_SCRIPTS,
	DF_TALKCOUNT,
	DF_UNBREAKABLE,
} from "../src/core/GUI/GameControlDefs.js";
import {
	Actor,
	addLogWriter,
	buildFxOpcodes,
	CharAnimations,
	Effect,
	FX_RESULT,
	GFFlags,
	getMainLogLevel,
	IE,
	IF,
	LogLevel,
	PolymorphCache,
	SHOP_NOREPADJ,
	StoreActionFlags,
	setMainLogLevel,
	toggleLogging,
} from "../src/index.js";

const SRC = (name) => new URL(`../src/core/${name}`, import.meta.url);

/** Capture log lines (level + owner + message) for rule-12 assertions. */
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

const is3ed = (flag) => flag === GFFlags.RULES_3ED;

// ── W10-SCR-3: the class-level seams must forward to the actor's own law ─────

test("r1674 W10-SCR-3: svc().getPaladinLevel/getBarbarianLevel forward to the actor (Actor.cpp:2762–2768, :2880–2882)", () => {
	const a = new Actor({});
	// The defect was `getPaladinLevel: () => 0` / `getBarbarianLevel: () => 0` inside
	// svc(), so an IWD2 paladin never got its CHA save modifier and a barbarian never
	// got the +1 movement rate. Stub the class-level lookup the methods fall back to.
	a.getClassLevel = (clazz) => (clazz === 8 ? 3 : clazz === 3 ? 5 : 0);
	const s = a.svc();
	assert.equal(s.getPaladinLevel(a), 3, "paladin (class 8) level 3, not the stub 0");
	assert.equal(s.getBarbarianLevel(a), 5, "barbarian (class 3) level 5, not the stub 0");
});

test("r1674 W10-SCR-4: svc() exposes hasFeat/getSubRace/getMonkLevel (Actor.cpp:3326–3329, :3348, :3378)", () => {
	const a = new Actor({});
	a.hasFeat = (feat) => feat === "SnakeBlood";
	a.getSubRace = () => 0x20001;
	a.getMonkLevel = () => 3;
	const s = a.svc();
	assert.equal(s.hasFeat(a, "SnakeBlood"), true, "the poison feat reaches the actor");
	assert.equal(s.hasFeat(a, "ResistPoison"), false);
	assert.equal(s.getSubRace(a), 0x20001, "the DROW subrace reaches the 3ed save path");
	assert.equal(s.getMonkLevel(a), 3, "the Clear Mind monk +2 reaches the 3ed save path");
});

test("r1674 W10-SCR-4: a DROW's +2 turns an IWD2 will save from fail to success", () => {
	// savingThrows[4] is IE_SAVEVSPOLY (11) — the slot upstream's 3ed branch compares
	// against IE_SAVEWILL (Actor.cpp:3344), so the will-save bonuses are reachable.
	const mk = () => {
		const a = new Actor({ hasFeature: is3ed });
		a.InternalFlags |= IF.INITIALIZED;
		a.fxqueue = null;
		a.setBase(IE.IE_EA, IE.EA_PC);
		a.setBase(IE.IE_RACE, 2); // ELF (no race-specific will bonus here)
		a.setBase(IE.IE_SAVEVSPOLY, 0);
		a.lastSave.savingThrow[4] = 9; // roll 9 vs DC 10
		return a;
	};
	const fx = { SpellLevel: 0, SavingThrowBonus: 0 };
	const plain = mk();
	plain.getSubRace = () => 0; // an ordinary elf
	assert.equal(plain.getSavingThrow(4, 0, fx), false, "9 < 10");
	const drow = mk();
	drow.getSubRace = () => 0x20001; // Actor.cpp:3348 — DROW subrace
	assert.equal(drow.getSavingThrow(4, 0, fx), true, "9 + 2 ≥ 10");
});

// ── W10-SCR-6 / W10-SCR-7 / W10-GS-8: one home per law table, honest metadata ──

test("r1674 W10-SCR-6: the 19-entry stance/cycle tables have one home (CharAnimations.cpp:455–457)", () => {
	const src = readFileSync(SRC("CharAnimations.js"), "utf8");
	assert.equal(src.match(/const StancePrefix = \[/g)?.length, 1, "StancePrefix declared once");
	assert.equal(src.match(/const CyclePrefix = \[/g)?.length, 1, "CyclePrefix declared once");
	assert.equal(src.match(/const CycleOffset = \[/g)?.length, 1, "CycleOffset declared once");
	assert.ok(
		!src.includes("NINE_STANCE_PREFIX"),
		"the string copy is gone (derived from the table)",
	);
});

test("r1674 W10-SCR-6: the stance table drives both AddNFSuffix and the NINE_FRAMES palette", () => {
	const ca = new CharAnimations({});
	// dest + StancePrefix[stance] + (part+1)%100 + CyclePrefix[stance] + SixteenToNine[orient]
	assert.deepEqual(ca.addNFSuffix("x", 9, 0, 0, 0), { dest: "x4110", cycle: 18 });
	assert.deepEqual(ca.addNFSuffix("x", 0, 0, 0, 0), { dest: "x3100", cycle: 0 });
	const src = readFileSync(SRC("CharAnimations.js"), "utf8");
	assert.match(
		src,
		/type = StancePrefix\[this\.stanceID\]\.charCodeAt\(0\) - 49; \/\/ NINE_FRAMES_PALETTE/,
		"NINE_FRAMES_PALETTE (CharAnimations.cpp:460) reads the shared table",
	);
});

test("r1674 W10-SCR-7: the CharAnimations header no longer claims the class is missing", () => {
	const src = readFileSync(SRC("CharAnimations.js"), "utf8");
	assert.match(src, /Readiness: 100% \(verified\)/);
	assert.ok(!src.includes("97% (partial)"), "the stale readiness is gone");
	assert.ok(!src.includes("is a later wave"), "the full class is present, so the header says so");
});

test("r1674 W10-GS-8: DialogFlags is the complete GameControlDefs.h:9–17 block", () => {
	assert.deepEqual(
		[
			DF_IN_DIALOG,
			DF_TALKCOUNT,
			DF_UNBREAKABLE,
			DF_FREEZE_SCRIPTS,
			DF_INTERACT,
			DF_IN_CONTAINER,
			DF_OPENCONTINUEWINDOW,
			DF_OPENENDWINDOW,
			DF_POSTPONE_SCRIPTS,
		],
		[1, 2, 4, 8, 16, 32, 64, 128, 256],
		"bit-exact, in upstream order",
	);
	// r1708: the block now lives in its one canonical home, core/GUI/GameControlDefs.js.
	const src = readFileSync(SRC("GUI/GameControlDefs.js"), "utf8");
	assert.match(src, /Upstream: core\/GUI\/GameControlDefs\.h/, "the header cites the owning file");
	assert.match(src, /GameControlDefs\.h:9–17/, "the block comment is the real range");
	assert.match(src, /Readiness: 100% \(verified\)/, "nine constants, all present");
});

// ── W10-SCR-10: the "not found" WARNING names the factory miss only ───────────

test("r1674 W10-SCR-10: a short cycle logs the assert invariant, not resource-not-found (CharAnimations.cpp:2997–3013)", () => {
	const lines = [];
	const stop = captureLog(lines);
	let short;
	let same;
	try {
		// GetFrameCount() < 2 → silent early-out (upstream silent; the caller reports null)
		short = getPaperdollImages(
			{ getFrameCount: () => 1, getFrame: () => null, getCycleSize: () => 0 },
			null,
			0,
			null,
			false,
			"DOLL",
		);
		// two frames, both identical → assert(first && second) fails
		const frame = { copy: () => ({ Frame: { x: 0, y: 0 } }), getPalette: () => null };
		same = getPaperdollImages(
			{ getFrameCount: () => 2, getCycleSize: () => 2, getFrame: () => frame },
			null,
			0,
			null,
			false,
			"DOLL",
		);
	} finally {
		stop();
	}
	assert.deepEqual(short, [], "no picture");
	assert.deepEqual(same, [], "no picture");
	assert.deepEqual(
		lines,
		[
			"[GetPaperdollImage] Cycle 0 has fewer than two frames (assert(first && second)) for ref: DOLL",
		].map((l) => `ERROR ${l}`),
	);
});

// ── W10-SCR-9: the polymorph opcode allocates the owned record class ─────────

test("r1674 W10-SCR-9: fx_polymorph stores a PolymorphCache instance (Actor.h:523)", () => {
	const form = { Modified: { 23: 99 } };
	const handlers = buildFxOpcodes({
		resolveEffect: (name) => (name === "Polymorph" ? 0x87 : -2),
		gameData: { exists: () => true, getPolymorphStats: () => [23], getCreature: () => form },
	});
	const poly = handlers.find((d) => d.name === "Polymorph");
	const target = {
		Modified: {},
		polymorphCache: null,
		fxqueue: { removeAllEffects: () => {}, removeAllEffectsWithParam: () => {} },
		setStance: () => {},
		setStat: () => {},
		getStat: () => 0,
	};
	const fx = Object.assign(new Effect(), { Resource: "CRE1", Parameter2: 1, FirstApply: 1 });
	assert.equal(poly.fn(target, target, fx), FX_RESULT.APPLIED);
	assert.ok(
		target.polymorphCache instanceof PolymorphCache,
		"the port's record class, not a literal",
	);
	assert.equal(target.polymorphCache.Resource, "CRE1");
	assert.equal(target.polymorphCache.stats[0], 99, "polystat 23 copied from the new form");
});

// ── W10-GS-10: the store's NoRepAdj flag has one home ────────────────────────

test("r1674 W10-GS-10: SHOP_NOREPADJ is StoreActionFlags.NoRepAdj (Store.h:62)", () => {
	assert.equal(StoreActionFlags.NoRepAdj, 0x2000);
	assert.equal(SHOP_NOREPADJ, StoreActionFlags.NoRepAdj, "re-exported, never re-written");
	const src = readFileSync(SRC("StorePricing.js"), "utf8");
	assert.ok(!/=\s*0x2000;/.test(src), "no second 0x2000 literal");
});

// ── W10-GS-12: the island polygon cache belongs to its GameData ──────────────

test("r1674 W10-GS-12: getPolygon2DA caches per GameData, so a second boot sees its own ISLANDxx", () => {
	// GemPolygon needs ≥3 vertices (Polygon.js:36); the first vertex's x is the tag.
	const table = (k) => ({
		getRowCount: () => 3,
		queryFieldSigned: (row, col) => (col === 0 ? row * 10 + k : row),
	});
	const gd1 = { loadTable: () => table(0) };
	const gd2 = { loadTable: () => table(100) };
	const p1 = getPolygon2DA(0, gd1);
	assert.equal(getPolygon2DA(0, gd1), p1, "cached for the same GameData");
	const p2 = getPolygon2DA(0, gd2);
	assert.notEqual(p2, p1, "a different GameData gets its own polygon");
	const points = p1.Points ?? p1.points ?? p1.vertices;
	const points2 = p2.Points ?? p2.points ?? p2.vertices;
	assert.equal(points?.[0]?.x, 0, "first game's first vertex");
	assert.equal(points2?.[0]?.x, 100, "second game's own vertex");
	assert.equal(
		getPolygon2DA(10, gd1),
		null,
		"MAX_ISLAND_POLYGONS=10 bound kept (GSUtils.cpp:2154)",
	);
});

// ── W10-GS-13 / W10-GS-14: no silent failure ────────────────────────────────

test("r1674 W10-GS-13: inspectEdges' unreachable default logs through the shared fallback logger", () => {
	const lines = [];
	const stop = captureLog(lines);
	let result;
	try {
		// a runtime object without `log` must not swallow the diagnostic (was `runtime?.log?.`)
		result = inspectEdges({ x: 0, y: 0, w: 640, h: 480 }, 9, 0, {});
	} finally {
		stop();
	}
	assert.equal(result, null);
	assert.deepEqual(lines, ["ERROR [GSUtils] Someone broke FindOffScreenPoint, file a bug!"]);
});

test("r1674 W10-GS-14: ChangeStoreMarkup names the store it could not open (Actions.cpp:6414–6426)", async () => {
	const { actionLinksBatch } = await import("../src/core/GameScript/ActionLinks.js");
	const change = actionLinksBatch.find(([n]) => n === "changestoremarkup")[1];
	let closed = 0;
	const runtime = {
		getCurrentStore: () => null,
		setCurrentStore: () => null, // the store resource is missing
		closeCurrentStore: () => closed++,
	};
	const action = {
		resref0Parameter: "NOPESTORE",
		int0Parameter: 150,
		int1Parameter: 40,
		int2Parameter: 5,
	};
	const lines = [];
	const stop = captureLog(lines);
	try {
		change({}, action, runtime);
	} finally {
		stop();
	}
	assert.equal(closed, 0, "nothing to close");
	assert.deepEqual(lines, [
		"ERROR [GameScript] ChangeStoreMarkup: store NOPESTORE could not be opened",
	]);
});

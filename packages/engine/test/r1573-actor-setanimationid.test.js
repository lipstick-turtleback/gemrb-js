// r1573 — verify SetAnimationID (Actor.cpp:347–433) in Actor.js against upstream, incl.
// the r1573 fixes: (1) the PST 0xe000 "real colored" WARNING only fires when COLORCOUNT was
// nonzero (:367–371 — the port logged unconditionally); (2) the moverate.2da lookup key uses
// fmt {:#04x} — total width 4 INCLUDING "0x", so hex digits pad to 2, not 4 (:410); (3) the
// dropped "No moverate.2da found" MESSAGE log is restored (:413–415).
// Also pinned: locked-palette recovery across animation switches, missing-animation ERROR,
// ref wiring (offhand/helmet/weapon), DONOTJUMP bird rule, setColors with 7 colors,
// MOVEMENTRATE fallback 9 → moverate row → walk-anim frame count, RESDATA_INI early return.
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
import { DNJ } from "../src/core/Scriptable/Actor.js";
import { Actor, IE } from "../src/index.js";

function captureLogs(fn) {
	const lines = [];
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
	try {
		fn();
	} finally {
		setMainLogLevel(previous);
	}
	return lines;
}

function mkActor({ features = [], moverate = null, anims = null, oldAnims = null } = {}) {
	const calls = { circle: 0, speed: 0, colors: [] };
	const a = new Actor({
		hasFeature: (f) => features.includes(f),
		createCharAnimations: () => anims,
		gameData: {
			loadTable: (ref) => (ref === "moverate" ? moverate : null),
			getPalette: (ref) => ({ named: true, ref }),
		},
	});
	a.BaseStats[IE.IE_ARMOR_TYPE] = 0;
	a.BaseStats[IE.IE_COLORCOUNT] = 7;
	for (let i = 0; i < 7; i++) a.BaseStats[IE.IE_COLORS + i] = 10 + i;
	a.ShieldRef = "SHLD";
	a.HelmetRef = "HELM";
	a.WeaponRef = "SWOR";
	a.getName = () => "TESTCRE";
	a.getAnims = () => oldAnims;
	a.setCircleSize = () => calls.circle++;
	a.setSpeed = () => calls.speed++;
	return { a, calls };
}

function mkAnims({ circleSize = 1, walkFrames = 12, resRefBase = "MONS" } = {}) {
	const refs = {};
	return {
		ResRefBase: resRefBase,
		PartPalettes: [null],
		PaletteResRef: [""],
		paletteLocked: false,
		setOffhandRef: (r) => (refs.offhand = r),
		setHelmetRef: (r) => (refs.helmet = r),
		setWeaponRef: (r) => (refs.weapon = r),
		getCircleSize: () => circleSize,
		setColors: (c) => (refs.colors = c),
		getAnimation: () => (walkFrames === null ? null : [{ getFrameCount: () => walkFrames }]),
		refs,
	};
}

test("r1573: palette lock recovery transfers to the new anims (:350–362, :393–397)", () => {
	const oldPalette = { isNamed: () => true };
	const oldAnims = { paletteLocked: true, PartPalettes: [oldPalette], PaletteResRef: ["PALETTE1"] };
	const anims = mkAnims({});
	const { a } = mkActor({ anims, oldAnims });
	a.setAnimationID(0x6000);
	assert.equal(a.anims, anims);
	assert.equal(anims.PartPalettes[0].ref, "PALETTE1", "named palette re-fetched via GetPalette");
	assert.equal(anims.paletteLocked, true);
	assert.equal(anims.PaletteResRef[0], "PALETTE1");
	assert.deepEqual(anims.refs, {
		offhand: "SHLD",
		helmet: "HELM",
		weapon: "SWOR",
		colors: [10, 11, 12, 13, 14, 15, 16],
	});
});

test("r1573: PST 0xe000 — COLORCOUNT zeroed; WARNING only when it was nonzero (r1573 fix, :367–372)", () => {
	const anims = mkAnims({});
	const w = mkActor({ features: [GFFlags.ONE_BYTE_ANIMID], anims });
	w.a.BaseStats[IE.IE_COLORCOUNT] = 7;
	let lines = captureLogs(() => w.a.setAnimationID(0xe123));
	assert.equal(w.a.BaseStats[IE.IE_COLORCOUNT], 0);
	assert.ok(
		lines.some((l) => l.startsWith("WARNING") && l.includes("supposed to be real colored")),
		"warns when COLORCOUNT was set",
	);

	const w2 = mkActor({ features: [GFFlags.ONE_BYTE_ANIMID], anims: mkAnims({}) });
	w2.a.BaseStats[IE.IE_COLORCOUNT] = 0;
	lines = captureLogs(() => w2.a.setAnimationID(0xe123));
	assert.ok(
		!lines.some((l) => l.includes("supposed to be real colored")),
		"no warning when already 0 (upstream guard :367)",
	);
});

test("r1573: missing animation → anims null + ERROR log (:374–379)", () => {
	const w = mkActor({ anims: null });
	let lines = captureLogs(() => w.a.setAnimationID(0x9999));
	assert.equal(w.a.anims, null);
	assert.ok(
		lines.some((l) => l.startsWith("ERROR") && l.includes("Missing animation for TESTCRE")),
	);

	const w2 = mkActor({ anims: mkAnims({ resRefBase: "" }) });
	lines = captureLogs(() => w2.a.setAnimationID(0x9999));
	assert.equal(w2.a.anims, null, "empty ResRefBase → null");
});

test("r1573: DONOTJUMP bird rule + setCircleSize + setSpeed (:386–392, :431–432)", () => {
	const w = mkActor({ anims: mkAnims({ circleSize: 1 }) });
	w.a.setAnimationID(0x6000);
	assert.equal(w.a.BaseStats[IE.IE_DONOTJUMP], 0, "circle size != 0 → clear DONOTJUMP");
	assert.equal(w.calls.circle, 1);
	assert.equal(w.calls.speed, 1, "SetSpeed(false) at the end");

	const w2 = mkActor({ anims: mkAnims({ circleSize: 0 }) });
	w2.a.setAnimationID(0x6000);
	assert.equal(
		w2.a.BaseStats[IE.IE_DONOTJUMP],
		DNJ.BIRD,
		"circle size 0 → DNJ_BIRD (space 0 in avatars.2da)",
	);
});

test("r1573: movement rate — fallback 9, moverate row (fmt {:#04x} key, r1573 fix), walk frame count, missing-table log (:399–429)", () => {
	// moverate row hit: 0x6400 → key "0x6400"; 0x60 → key "0x60" (NOT "0x0060") — r1573 fix
	const keys = [];
	const moverate = {
		findTableValue: (col, key) => {
			keys.push(key);
			return key === "0x60" ? 0 : key === "0x6400" ? 1 : -1;
		},
		queryFieldSigned: (row) => (row === 0 ? 5 : 9),
	};
	const w = mkActor({ anims: mkAnims({}), moverate });
	w.a.setAnimationID(0x60);
	assert.deepEqual(
		keys,
		["0x60"],
		"{:#04x} of 0x60 is 0x60 — total width 4 incl. 0x (r1573 fix, Actor.cpp:410)",
	);
	assert.equal(w.a.BaseStats[IE.IE_MOVEMENTRATE], 5, "moverate row rate wins over fallback 9");

	const w2 = mkActor({ anims: mkAnims({ walkFrames: 12 }), moverate });
	w2.a.setAnimationID(0x6400);
	assert.deepEqual(keys.slice(1), ["0x6400"]);
	assert.equal(w2.a.BaseStats[IE.IE_MOVEMENTRATE], 9, "moverate row 1 → rate 9");

	const w3 = mkActor({ anims: mkAnims({ walkFrames: 12 }), moverate: null });
	let lines = captureLogs(() => w3.a.setAnimationID(0x7000));
	assert.equal(w3.a.BaseStats[IE.IE_MOVEMENTRATE], 12, "no row → walk anim frame count (:423–424)");
	assert.ok(
		lines.some((l) => l.includes("No moverate.2da found")),
		"restored MESSAGE log (:413–415, r1573 fix)",
	);

	const w4 = mkActor({ anims: mkAnims({ walkFrames: null }), moverate });
	lines = captureLogs(() => w4.a.setAnimationID(0x8000));
	assert.equal(w4.a.BaseStats[IE.IE_MOVEMENTRATE], 9, "no walk anim → fallback 9 kept");
	assert.ok(
		lines.some((l) => l.startsWith("WARNING") && l.includes("Unable to determine movement rate")),
		":427–429",
	);

	// r1641 (wave-7 F10): a walk animation that EXISTS but whose first part reports no frame
	// count used to land on the invented magic 9 with no line at all. Upstream derefs
	// `anim->at(0)->GetFrameCount()` (:424), so this is the same "cannot determine" case and
	// now warns instead of writing 9 (rule 12).
	const bare = mkAnims({});
	bare.getAnimation = () => [{}]; // walk anim present, but its first part reports nothing
	const w5 = mkActor({ anims: bare, moverate: null });
	lines = captureLogs(() => w5.a.setAnimationID(0x9000));
	assert.equal(
		w5.a.BaseStats[IE.IE_MOVEMENTRATE],
		9,
		"keeps upstream's earlier :390 fallback instead of inventing one",
	);
	assert.ok(
		lines.some((l) => l.startsWith("WARNING") && l.includes("Unable to determine movement rate")),
		"the silent-9 path now reports (rule 12)",
	);
});

test("r1573: RESDATA_INI games skip the moverate table entirely (:391–395)", () => {
	let tableLoaded = false;
	const anims = mkAnims({});
	const a = new Actor({
		hasFeature: (f) => f === GFFlags.RESDATA_INI,
		createCharAnimations: () => anims,
		gameData: {
			loadTable: () => {
				tableLoaded = true;
				return null;
			},
		},
	});
	a.BaseStats[IE.IE_ARMOR_TYPE] = 0;
	a.setCircleSize = () => {};
	let speeds = 0;
	a.setSpeed = () => speeds++;
	a.setAnimationID(0x6000);
	assert.equal(tableLoaded, false, "RESDATA_INI → SetSpeed + return before moverate (:392–395)");
	assert.equal(speeds, 1);
	assert.equal(a.BaseStats[IE.IE_MOVEMENTRATE], 9, "fallback 9 set first (:390)");
});

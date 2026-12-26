// r1767 — a non-actor cast (an InfoPoint's ForceSpellPoint) must reach the same spell
// gamedata the actors do, and a cast whose spell cannot be resolved must abort loudly
// instead of throwing the whole action loop.
//
// Two defects, one crash (`Uncaught TypeError: Cannot read properties of null (reading
// 'getExtHeader')` at Scriptable.js spellCast, from a trigger's ForceSpellPoint):
//   1. Scriptable.svc()'s `getSpell` default was `() => null`. Upstream reaches the GLOBAL
//      gamedata for every scriptable type (Scriptable.cpp:1348
//      `gamedata->GetSpell(SpellResRef)`); only actors carry an explicit seam (boot's
//      actorServices), so every InfoPoint/door/container cast saw a missing spell. CanCast
//      then refused all non-interrupt casts (Scriptable.cpp:1289) and ForceSpellPoint — which
//      sets NOINTERRUPT and skips CanCast — fell into SpellCast with a null.
//   2. SpellCast copied and dereferenced that pointer unconditionally (Scriptable.cpp:1348–
//      1356). A script can still name a spell the install lacks, so both the null spell and a
//      null extended header are now logged and reported as a failed cast (-1), which every
//      caller already treats as "illegal spell, release the action".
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
import { ScriptableType } from "../src/core/Core.js";
import { Scriptable } from "../src/core/Scriptable/Scriptable.js";

const TRIGGER = ScriptableType.ST_TRIGGER;

/** Collect the log lines a call produces (rule 12: no silent failures). */
function captureLogs(fn) {
	const lines = [];
	toggleLogging(true);
	const writer = {
		writeLogMessage(m) {
			lines.push(typeof m === "string" ? m : `${m.owner ?? ""} ${m.message ?? ""}`);
		},
		flush() {},
	};
	addLogWriter(writer);
	const previous = getMainLogLevel();
	setMainLogLevel(LogLevel.INTERNAL);
	try {
		return { lines, result: fn() };
	} finally {
		setMainLogLevel(previous);
	}
}

/** A minimal SPL: the copy ctor upstream does (Scriptable.cpp:1348) plus one ext header. */
function fakeSpell({ castingTime = 5, headers = 1 } = {}) {
	const spl = {
		SpellType: 1,
		getExtHeader: (i) => (i < headers ? { CastingTime: castingTime } : null),
		getHeaderIndexFromLevel: (level) => Math.min(level, headers - 1),
	};
	spl.clone = () => ({ ...spl });
	return spl;
}

/** The InfoPoint services shape the live boot builds (Map services: gameData, game, …) —
 * notably WITHOUT an explicit getSpell seam, exactly as importArea passes them. */
function mapLikeServices(spell) {
	const calls = [];
	return {
		calls,
		services: {
			gameData: { getSpell: (ref) => (ref === spell ? fakeSpell() : null) },
			game: { time: { round_size: 6 }, gameTime: 0 },
			setEventFlag: (flag) => calls.push(flag),
		},
	};
}

test("an InfoPoint's svc().getSpell falls through to the global gamedata", () => {
	const { services } = mapLikeServices("SPWI304");
	const info = new Scriptable(TRIGGER, services);
	// Scriptable.cpp:1348 — gamedata->GetSpell, not a per-scriptable stub.
	const spl = info.svc().getSpell("SPWI304");
	assert.ok(spl, "the trigger resolved no spell — the null stub is back");
	assert.equal(spl.SpellType, 1);
	// An unknown ref still resolves to null (the callers guard it).
	assert.equal(info.svc().getSpell("NOSUCHSP"), null);
	// The injection seam still wins over the gamedata default.
	const injected = new Scriptable(TRIGGER, { ...services, getSpell: () => "injected" });
	assert.equal(injected.svc().getSpell("SPWI304"), "injected");
});

test("a non-actor ForceSpellPoint cast reaches SpellCast and returns its duration", () => {
	const { services, calls } = mapLikeServices("SPWI304");
	const info = new Scriptable(TRIGGER, services);
	info.setScriptName("TestTrigger");
	info.SpellResRef = "SPWI304";
	const point = new Point(1371, 902);
	// ForceSpellPoint: deplete=false, instant=false, noInterrupt=true (Actions.cpp:2719–2764)
	const { lines, result } = captureLogs(() => info.castSpellPoint(point, false, false, true, 0));
	// CastingTime 5 on a 6-tick round → 3 ticks (Scriptable.cpp:1364–1366).
	assert.equal(result, 3);
	assert.equal(info.SpellHeader, 0, "a non-actor always casts from header 0");
	assert.deepEqual([info.objects.LastTargetPos.x, info.objects.LastTargetPos.y], [1371, 902]);
	// SpellCast's tail re-flags the action so a quickspell count refreshes (:1414).
	assert.deepEqual(calls, [8], "EF_ACTION was not raised");
	assert.equal(
		lines.filter((l) => /not found|no extended header/.test(l)).length,
		0,
		`a resolvable cast must not log a failure: ${lines.join(" | ")}`,
	);
});

test("a cast whose spell is missing logs and fails instead of throwing", () => {
	const { services } = mapLikeServices("SPWI304"); // only SPWI304 resolves
	const info = new Scriptable(TRIGGER, services);
	info.setScriptName("BadTrigger");
	info.SpellResRef = "SPWI999"; // not in this install
	const { lines, result } = captureLogs(() =>
		info.castSpellPoint(new Point(1, 2), false, false, true, 0),
	);
	assert.equal(result, -1, "a missing spell must report an illegal cast");
	assert.equal(info.SpellResRef, "");
	assert.equal(info.SpellHeader, -1);
	assert.ok(
		lines.some((l) => /Spell SPWI999 not found, aborting cast!/.test(l)),
		`the missing spell was not logged: ${lines.join(" | ")}`,
	);
});

test("a spell with no extended header logs and fails instead of throwing", () => {
	const services = {
		gameData: { getSpell: () => ({ ...fakeSpell({ headers: 0 }) }) },
		game: { time: { round_size: 6 }, gameTime: 0 },
	};
	const info = new Scriptable(TRIGGER, services);
	info.setScriptName("HeaderlessTrigger");
	info.SpellResRef = "SPWI000";
	const { lines, result } = captureLogs(() =>
		info.castSpellPoint(new Point(1, 2), false, false, true, 0),
	);
	assert.equal(result, -1);
	assert.equal(info.SpellResRef, "");
	assert.ok(
		lines.some((l) => /has no extended header 0, aborting cast!/.test(l)),
		`the missing header was not logged: ${lines.join(" | ")}`,
	);
});

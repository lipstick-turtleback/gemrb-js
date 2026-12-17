// GemRB port metadata (generated)
// Upstream: core/Core.cpp
// Purpose: Core implementation for core engine behavior.
// Readiness: 100% (verified)
// Priority: wave 0
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of GemRB core/Core.cpp (round 310, wave 0).
// SPDX-License-Identifier: GPL-2.0-or-later
//
// The globals.h-declared distance/range family. Scriptable shape expected:
// { Pos: Point, Type: ScriptableType }; ST_ACTOR additionally provides
// circleSize2Radius(), getVisualRange(), getStat(id) — the Actor's own camelCase methods.
//
// Conventions/deviations:
// - C++ overloads (Point vs Scriptable first argument) merge into one function
//   dispatching on `.Pos` — same call sites, same math.
// - Distance here is std::hypot truncated (Core.cpp:38) — NOT Geometry.h's
//   sqrt form (they agree at IE map scales; the upstream comment says so).
// - WithinRange's angle rides AngleFromPoints' DEFAULT pseudoAtan2
//   approximation (Core.cpp:202, exact=false) — the sim's behavioral version
//   uses exact atan2 + the ellipse inequality; the engine keeps the upstream
//   approximation chain (decisions.md round 310).
// - PersonalLineDistance's float out-param becomes a { distance, proj } result.
// - WithinAudibleRange/Schedule take the services they read from the global
//   `core` upstream (hasFeature / TimeStruct) — injected, not global.

import { UNHARDCODED_BG2 } from "../data/unhardcoded/index.js";
import { IE } from "../includes/ie_stats.js";
import { parse2da } from "../plugins/2DAImporter/2DAImporter.js";
import { angleFromPoints, squaredDistance as pointSquaredDistance } from "./Geometry.js";
import { GFFlags } from "./globals.js";
import { Table } from "./Table.js";

const f = Math.fround;

/** ScriptableType (Scriptable.h:106–114) — provisional home until Scriptable.h lands. */
export const ScriptableType = Object.freeze({
	ST_ACTOR: 0,
	ST_PROXIMITY: 1,
	ST_TRIGGER: 2,
	ST_TRAVEL: 3,
	ST_DOOR: 4,
	ST_CONTAINER: 5,
	ST_AREA: 6,
	ST_GLOBAL: 7,
	ST_ANY: 8,
});

/** EA relation results (Interface.h:189–191). */
export const EARelationResult = Object.freeze({
	EAR_FRIEND: 0,
	EAR_NEUTRAL: 1,
	EAR_HOSTILE: 2,
});

const isScriptable = (a) => a != null && a.Pos !== undefined;
const posOf = (a) => (isScriptable(a) ? a.Pos : a);

/** Distance(Point, Scriptable) / Distance(Scriptable, Scriptable) (Core.cpp:36–42, 70–76). */
export function distance(a, b) {
	const p = posOf(a);
	const q = posOf(b);
	return Math.trunc(Math.hypot(p.x - q.x, p.y - q.y));
}

/** SquaredDistance(Scriptable, Scriptable) (Core.cpp:78–81) → the Geometry point form. */
export function squaredDistance(a, b) {
	return pointSquaredDistance(posOf(a), posOf(b));
}

const DistanceFactor = 4; // ignore angle, go for the bigger size between [3, 4] (Core.cpp:44)

/** PersonalDistance(Point, Scriptable) (Core.cpp:45–56). */
export function personalDistance(a, b) {
	const p = posOf(a);
	const q = posOf(b);
	let ret = Math.hypot(p.x - q.x, p.y - q.y);
	if (b.Type === ScriptableType.ST_ACTOR) {
		ret -= b.circleSize2Radius() * DistanceFactor;
	}
	if (ret < 0) return 0;
	return Math.trunc(ret);
}

const SquaredDistanceFactor = 14; // roughly middle of an elliptic [9, 16] (Core.cpp:58)

/** SquaredPersonalDistance(Point, Scriptable) (Core.cpp:59–69) — int32 cast kept. */
export function squaredPersonalDistance(a, b) {
	const p = posOf(a);
	const q = posOf(b);
	const x = p.x - q.x;
	const y = p.y - q.y;
	let ret = (x * x + y * y) | 0; // static_cast<int>
	if (b.Type === ScriptableType.ST_ACTOR) {
		ret -= b.circleSize2Radius() * SquaredDistanceFactor;
	}
	if (ret < 0) return 0;
	return ret >>> 0;
}

/** PersonalDistance(Scriptable, Scriptable) (Core.cpp:83–98) — both circles. */
export function personalDistanceScriptables(a, b) {
	let ret = Math.hypot(a.Pos.x - b.Pos.x, a.Pos.y - b.Pos.y);
	if (a.Type === ScriptableType.ST_ACTOR) ret -= a.circleSize2Radius() * DistanceFactor;
	if (b.Type === ScriptableType.ST_ACTOR) ret -= b.circleSize2Radius() * DistanceFactor;
	if (ret < 0) return 0;
	return Math.trunc(ret);
}

/** SquaredPersonalDistance(Scriptable, Scriptable) (Core.cpp:100–113). */
export function squaredPersonalDistanceScriptables(a, b) {
	const x = a.Pos.x - b.Pos.x;
	const y = a.Pos.y - b.Pos.y;
	let ret = (x * x + y * y) | 0;
	if (a.Type === ScriptableType.ST_ACTOR) ret -= a.circleSize2Radius() * SquaredDistanceFactor;
	if (b.Type === ScriptableType.ST_ACTOR) ret -= b.circleSize2Radius() * SquaredDistanceFactor;
	if (ret < 0) return 0;
	return ret >>> 0;
}

/**
 * PersonalLineDistance (Core.cpp:115–146) — distance from s to the segment
 * v–w via projection; returns { distance, proj } (the C++ float out-param).
 */
export function personalLineDistance(v, w, s) {
	let t;
	let p;
	const len = pointSquaredDistance(w, v);
	if (len === 0) {
		t = 0.0; // that's a short line...
		p = v;
	} else {
		// `float_t t` (Core.cpp:118): the numerator is int arithmetic upstream and only the
		// division narrows, so the sum stays exact and `t` is a float32 (r1705 — the port
		// computed in double, which moves the projection by a pixel at long distances).
		t = f(((s.Pos.x - v.x) * (w.x - v.x) + (s.Pos.y - v.y) * (w.y - v.y)) / len);
		if (t < 0.0) {
			p = v; // projection beyond the v end
		} else if (t > 1.0) {
			p = w; // projection beyond the w end
		} else {
			// `p.x = static_cast<int>(v.x + (w.x - v.x) * t)` — int + float32, truncated.
			p = {
				x: Math.trunc(f(v.x + f(f(w.x - v.x) * t))),
				y: Math.trunc(f(v.y + f(f(w.y - v.y) * t))),
			};
		}
	}
	return { distance: personalDistance(p, s), proj: t };
}

/**
 * Feet2Pixels (Core.cpp:175–181) — the BG2 iso ellipse: 16 px/foot horizontal,
 * 12 vertical; radius at angle = sqrt(1/(cos²/16² + sin²/12²)) × feet.
 * Float32 at each C++ float step (std::sin/cos/pow/sqrt on float_t).
 * The Kjeron range notes (Core.cpp:148–173) are the law behind the constants:
 * visual/script range 448h/336v = 28 feet; casting range 1 foot per unit.
 */
export function feet2Pixels(feet, angle) {
	const sin2 = f(f(f(Math.sin(angle)) / 12) ** 2);
	const cos2 = f(f(f(Math.cos(angle)) / 16) ** 2);
	const r = f(Math.sqrt(f(1 / f(cos2 + sin2))));
	return f(r * feet);
}

/**
 * WithinAudibleRange (Core.cpp:188–199) — bg1 fixed 28; bg2/iwds 1.5× visual
 * range (int division); pst visual range. `core` = { hasFeature(flag) }.
 */
export function withinAudibleRange(actor, dest, core) {
	let dist;
	if (core.hasFeature(GFFlags.BETTER_OF_HEARING)) {
		dist = Math.trunc((3 * actor.getVisualRange()) / 2);
	} else if (core.hasFeature(GFFlags.PST_STATE_FLAGS)) {
		dist = actor.getVisualRange();
	} else {
		dist = 28;
	}
	return withinRange(actor, dest, dist);
}

/** WithinRange (Core.cpp:201–205) — pseudoAtan2 angle + truncated hypot. */
export function withinRange(actor, dest, dist) {
	const angle = angleFromPoints(actor.Pos, dest);
	return distance(dest, actor) <= feet2Pixels(dist, angle);
}

/** WithinPersonalRange (Core.cpp:213–223) — point and scriptable overloads. */
export function withinPersonalRange(a, b, dist) {
	if (isScriptable(b)) {
		const angle = angleFromPoints(a.Pos, b.Pos);
		return personalDistanceScriptables(b, a) <= feet2Pixels(dist, angle);
	}
	const angle = angleFromPoints(a.Pos, b);
	return personalDistance(b, a) <= feet2Pixels(dist, angle);
}

/**
 * EARelation (Core.cpp:221–252) — non-actors are always enemies (EA_ENEMY).
 * Used for projectile targeting / iwd ids targeting too (upstream comment).
 */
export function eaRelation(owner, target) {
	let eao = IE.EA_ENEMY;
	if (owner.Type === ScriptableType.ST_ACTOR) {
		eao = owner.getStat(IE.IE_EA);
	}
	const eat = target.getStat(IE.IE_EA);

	if (eao <= IE.EA_GOODCUTOFF) {
		if (eat <= IE.EA_GOODCUTOFF) return EARelationResult.EAR_FRIEND;
		if (eat >= IE.EA_EVILCUTOFF) return EARelationResult.EAR_HOSTILE;
		return EARelationResult.EAR_NEUTRAL;
	}
	if (eao >= IE.EA_EVILCUTOFF) {
		if (eat <= IE.EA_GOODCUTOFF) return EARelationResult.EAR_HOSTILE;
		if (eat >= IE.EA_EVILCUTOFF) return EARelationResult.EAR_FRIEND;
		return EARelationResult.EAR_NEUTRAL;
	}
	return EARelationResult.EAR_NEUTRAL;
}

/**
 * TimeStruct (Interface.h:100–117) — the game clock constants. GetHour is
 * integer division throughout; note it uses defaultTicksPerSec (15), NOT the
 * configurable ticksPerSec.
 */
export class TimeStruct {
	constructor() {
		this.defaultTicksPerSec = 15;
		this.ticksPerSec = 15;
		this.round_sec = 0;
		this.turn_sec = 0;
		this.round_size = 0;
		this.rounds_per_turn = 0;
		this.attack_round_size = 0;
		this.hour_sec = 0;
		this.hour_size = 0;
		this.day_sec = 0;
		this.day_size = 0;
		this.fade_default = 20;
		this.fade_reset = 0;
	}

	/** GetHour (Interface.h:115). */
	/** GetHour (Interface.h:115) — verified, unit-tested (r1615-timestruct-schedule.test.js). */
	getHour(time) {
		return Math.trunc((Math.trunc(time / this.defaultTicksPerSec) % this.day_sec) / this.hour_sec);
	}

	/**
	 * Ticks2Ms (Interface.h:116) — `ticks * 1000 / defaultTicksPerSec` in C++, where the
	 * product is an `unsigned int`: it wraps at 2^32 **before** the unsigned division.
	 * A Number product does not wrap, so `ticks2Ms(4294968)` answered 286331200 where the
	 * oracle answers 46 (CLK-3; the wrap is reachable through `OverHeadText.cpp:68,140`
	 * at GameTime ≈ 79.5 h).
	 */
	ticks2Ms(ticks) {
		return Math.trunc((Math.imul(ticks, 1000) >>> 0) / this.defaultTicksPerSec);
	}

	/**
	 * ReadGameTimeTable (Interface.cpp:896–916) — verified, unit-tested (r1615-timestruct-schedule.test.js).
	 * `query(row, col)` reads the gametime.2da DURATION column; hour/day are hardcoded 300s/24h upstream.
	 */
	readGameTimeTable(query) {
		this.round_sec = query("ROUND_SECONDS", "DURATION");
		this.turn_sec = query("TURN_SECONDS", "DURATION");
		this.round_size = this.round_sec * this.defaultTicksPerSec;
		this.rounds_per_turn = Math.trunc(this.turn_sec / this.round_sec);
		this.attack_round_size = query("ATTACK_ROUND", "DURATION");
		this.hour_sec = 300; // move to table if pst turns out to be different
		this.hour_size = this.hour_sec * this.defaultTicksPerSec;
		this.day_sec = this.hour_sec * 24;
		this.day_size = this.day_sec * this.defaultTicksPerSec;
		this.fade_reset = query("FADE_RESET", "DURATION");
		this.fade_default = query("FADE_DEFAULT", "DURATION");
		return true;
	}
}

const GAMETIME_2DA = "gametime.2da";
/** Parsed once: the table is immutable, only the TimeStruct is per-call mutable. */
/** @type {import("./Table.js").Table|null} */
let bgGametime = null;

/**
 * ReadGameTimeTable from a `gametime.2da` text (Interface.cpp:895–914) — the port-side entry
 * point for a caller that holds the table bytes; `bg2TimeStruct` is the vendored default.
 * @param {string} text raw 2DA text
 * @param {string} [name]
 * @returns {TimeStruct}
 */
export function timeStructFrom2da(text, name = GAMETIME_2DA) {
	// Interface.cpp:903–913 reads `QueryFieldUnsigned<unsigned int>` (TableMgr.h:60–64), i.e.
	// strtoul base 0 over `QueryField` — `Table2da.getFieldInt` is the signed, named accessor
	// and must not stand in for it (PARS-2, 2026-12-14).
	const table = new Table(parse2da(text, name));
	const t = new TimeStruct();
	t.readGameTimeTable((row, col) => table.queryFieldUnsigned(row, col));
	return t;
}

/**
 * The BG2 `gametime.2da` TimeStruct for consumers that have not loaded the game's own table
 * (tests, Game/GameScript/AreaAnimation defaults). The numbers are READ from the vendored
 * `unhardcoded/bg2/gametime.2da` (bg2 and bg2ee ship identical rows) — r1693 W10-SVC-25 removed
 * the literal object that duplicated game data inside engine code (rule 15).
 * @returns {TimeStruct} a fresh, independently mutable struct
 */
export function bg2TimeStruct() {
	if (!bgGametime) {
		const entry = UNHARDCODED_BG2[GAMETIME_2DA];
		const text = typeof entry === "string" ? entry : "";
		if (!text) {
			// rule 12: a missing vendored table must name itself, not silently yield zeros.
			throw new Error(
				`bg2TimeStruct: vendored unhardcoded/bg2/${GAMETIME_2DA} is missing from the data bundle`,
			);
		}
		bgGametime = new Table(parse2da(text, GAMETIME_2DA));
	}
	const t = new TimeStruct();
	// Interface.cpp:903–913 — `QueryFieldUnsigned<unsigned int>` (see timeStructFrom2da).
	t.readGameTimeTable((row, col) => bgGametime.queryFieldUnsigned(row, col));
	return t;
}

/**
 * Schedule (Core.cpp:259–262) + SCHEDULE_MASK (globals.h:158) — hours are
 * offset by half an hour: bit 0 covers 00:30–01:29, bit 1 01:30–02:29, etc.
 */
/**
 * SCHEDULE_MASK (includes/globals.h:158) — the one home for the half-hour-offset hour
 * bit. AmbientMgr used to inline this mask, a second copy of the same law (CLK25-04, r2115).
 * @param {number} time GameTime (ieDword)
 * @param {{ hour_size: number, getHour: (t: number) => number }} timeStruct the TimeStruct
 */
export function scheduleMask(time, timeStruct) {
	// GetHour takes unsigned int (Interface.h:115), including at game start.
	return 1 << timeStruct.getHour((time - Math.trunc(timeStruct.hour_size / 2)) >>> 0);
}

/** Schedule (Core.cpp:259–262) — verified, unit-tested (r1615-timestruct-schedule.test.js). */
export function schedule(scheduleBits, time, timeStruct) {
	return (scheduleBits & scheduleMask(time, timeStruct)) !== 0;
}

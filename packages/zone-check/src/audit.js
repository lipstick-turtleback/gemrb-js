// SPDX-License-Identifier: GPL-2.0-or-later
// Does a zone load and draw? (port addition — test tooling, no GemRB counterpart.)
//
// The engine's own report says a file parsed. That is not the same as a picture: an area whose
// tiles resolve to nothing composites a blank floor without one thrown error, and a tileset that
// went missing between two installs is invisible to a parser that only reads headers.
//
// So an audit here asks the questions a player's screen asks, in the order the host asks them:
//
//   1. the ARE loads (its header and every entity section),
//   2. its tilemap loads (the WED, then every tileset the WED names),
//   3. the floor composites to a whole RGBA picture, and some of it is painted,
//   4. at night, a zone with no night art keeps its day floor.
//
// Nothing names a game. The rule for whether a zone has night art is the ARE's own `areaType`
// bit, which is what the importer reads too.

import { composeAreaView } from "@gemrb-js/engine/core/Video/AreaView.js";
import {
	AREA_TYPE,
	parseAre,
	parseAreEntities,
} from "@gemrb-js/engine/plugins/AREImporter/AREFormat.js";
import { TYPE_BY_EXT } from "@gemrb-js/formats/core/Resources/resource-types.js";

/**
 * The share of the buffer the non-blank test looks at.
 *
 * Coprime with 4, so successive samples land in different channels: a picture that is flat in one
 * channel cannot make a zone look painted or empty on its own. A stride, never every byte — an area
 * is up to a few thousand tiles and rule 21 wants a bound that is written down.
 */
const SAMPLE_STRIDE = 4 * 97;

/**
 * @typedef {object} ZoneProblem
 * @property {"are"|"wed"|"floor"|"night"|"entities"} step which of the questions failed
 * @property {string} why
 */

/**
 * @typedef {object} ZoneEntities
 * @property {number} doors
 * @property {number} secret
 * @property {number} traps
 * @property {number} containers
 * @property {number} infoPoints
 * @property {number} actors
 */

/**
 * @typedef {object} ZoneResult
 * @property {string} ref
 * @property {boolean} ok true when the zone loaded and drew with nothing to report
 * @property {number} width floor width in pixels, 0 when it did not draw
 * @property {number} height floor height in pixels
 * @property {number} painted how many of the samples were not black
 * @property {number} sampled how many samples were taken
 * @property {number} [areaType] the ARE's own type bits
 * @property {ZoneEntities} [entities]
 * @property {ZoneProblem[]} problems
 */

/** A logger that says nothing, for the sweeps that only want the verdicts. */
export const QUIET_LOGGER = Object.freeze({
	warning() {},
	debug() {},
	message() {},
	error() {},
	once() {},
	event() {},
	getLevel: () => 0,
});

/**
 * A logger that keeps every line, so a sweep can say why a zone went wrong.
 *
 * Rule 12 asks every refusal to be logged; this is what makes those lines readable afterwards
 * without a console open. `verbose` also keeps the debug lines, which name the resource each
 * lookup asked for.
 *
 * @param {string[]} lines where the lines are kept
 * @param {{verbose?: boolean}} [options]
 * @returns {object} a logger
 */
export function collectorLogger(lines, { verbose = false } = {}) {
	const keep =
		(tag) =>
		(...args) => {
			lines.push(`${tag}: ${args.map((arg) => String(arg)).join(" ")}`);
		};
	return {
		warning: keep("warning"),
		error: keep("error"),
		once: keep("once"),
		event: keep("event"),
		debug: verbose ? keep("debug") : () => {},
		message: () => {},
		getLevel: () => 0,
	};
}

/**
 * What is wrong with a composited floor, if anything.
 *
 * Two asks, both of them about the picture and neither about the parser: the buffer is a whole
 * RGBA picture of the size it claims, and something in it is painted.
 *
 * @param {{width?: number, height?: number, data?: ArrayLike<number>}|null|undefined} surface
 * @returns {{problems: ZoneProblem[], painted: number, sampled: number}}
 */
export function checkFloor(surface) {
	const width = surface?.width ?? 0;
	const height = surface?.height ?? 0;
	if (!(width > 0 && height > 0)) {
		return {
			problems: [{ step: "floor", why: `floor has no size (${width}×${height})` }],
			painted: 0,
			sampled: 0,
		};
	}
	const expected = width * height * 4;
	if (surface.data?.length !== expected) {
		return {
			problems: [
				{
					step: "floor",
					why: `floor buffer is ${surface.data?.length} bytes, a ${width}×${height} RGBA picture is ${expected}`,
				},
			],
			painted: 0,
			sampled: 0,
		};
	}
	let painted = 0;
	let sampled = 0;
	for (let i = 0; i < surface.data.length; i += SAMPLE_STRIDE) {
		sampled++;
		if (surface.data[i] | surface.data[i + 1] | surface.data[i + 2]) painted++;
	}
	const problems =
		painted === 0 ? [{ step: "floor", why: "floor is blank everywhere it was sampled" }] : [];
	return { problems, painted, sampled };
}

/** Whether two floors are the same picture, byte for byte. */
export function sameSurface(a, b) {
	if (a?.width !== b?.width || a?.height !== b?.height) return false;
	const one = a.data;
	const two = b.data;
	if (one?.length !== two?.length) return false;
	for (let i = 0; i < one.length; i++) if (one[i] !== two[i]) return false;
	return true;
}

/**
 * Read one zone's ARE, which is the only place its own type bits and its entity counts come from.
 *
 * @param {object} scheduler the engine's
 * @param {string} name
 * @returns {Promise<{areaType: number, entities: ZoneEntities}>}
 */
async function readArea(scheduler, name) {
	const bytes = await scheduler.getBytes(name, TYPE_BY_EXT.are);
	if (!bytes) throw new Error("no ARE bytes");
	const are = parseAre({ name, bytes });
	const entities = parseAreEntities(bytes, are);
	const doors = entities.doors ?? [];
	const infoPoints = entities.infoPoints ?? [];
	return {
		areaType: are.areaType ?? 0,
		entities: {
			doors: doors.length,
			secret: doors.filter((door) => (door.flags ?? 0) & 0x8000).length,
			// A trap is a door flagged so, or an info point flagged so: the two bits the ARE keeps
			// (mechanics/world/traps.md).
			traps:
				doors.filter((door) => (door.flags ?? 0) & 2).length +
				infoPoints.filter((point) => (point.flags ?? 0) & 1).length,
			containers: (entities.containers ?? []).length,
			infoPoints: infoPoints.length,
			actors: (entities.actors ?? []).length,
		},
	};
}

/**
 * Load one zone and draw it, collecting what went wrong instead of throwing.
 *
 * The caller hands in the booted engine so one install is booted once for a whole sweep; the
 * floor of each zone is dropped when its turn ends, because a game's worth of floors at once does
 * not fit the memory cap (rule 19).
 *
 * @param {object} options
 * @param {{scheduler: object}} options.engine the booted engine, only its scheduler is used
 * @param {string} options.ref area resref
 * @param {boolean} [options.night] composite the night floor
 * @param {object} [options.logger] where the engine's own lines go
 * @returns {Promise<ZoneResult>}
 */
export async function auditZone({ engine, ref, night = false, logger = QUIET_LOGGER }) {
	const name = String(ref).toUpperCase();
	/** @type {ZoneResult} */
	const result = {
		ref: name,
		ok: false,
		width: 0,
		height: 0,
		painted: 0,
		sampled: 0,
		problems: [],
	};

	// 1. the ARE itself, first: a refusal here reads better than the floor's would.
	try {
		const { areaType, entities } = await readArea(engine.scheduler, name);
		result.areaType = areaType;
		result.entities = entities;
	} catch (err) {
		// rule 12: the zone's failure is the report — it goes in the problem list the caller prints
		// and, when the caller asked for it, through the same logger the engine writes to.
		const why = err?.message ?? String(err);
		logger.warning("[zone-check] {}: the ARE did not load — {}", name, why);
		result.problems.push({ step: "are", why });
		return result;
	}

	// 2–3. the tilemap and the floor, through the same call the host makes.
	let view;
	try {
		view = await composeAreaView({ scheduler: engine.scheduler, name, night, logger });
	} catch (err) {
		const why = err?.message ?? String(err);
		logger.warning("[zone-check] {}: {} — {}", name, night ? "the night floor" : "the floor", why);
		result.problems.push({ step: /tilemap|\bwed\b/iu.test(why) ? "wed" : "floor", why });
		return result;
	}
	const { problems, painted, sampled } = checkFloor(view.surface);
	result.problems.push(...problems);
	result.width = view.surface?.width ?? 0;
	result.height = view.surface?.height ?? 0;
	result.painted = painted;
	result.sampled = sampled;
	result.ok = result.problems.length === 0;
	return result;
}

/**
 * Audit a whole install's zones.
 *
 * @param {object} options
 * @param {{scheduler: object, key?: object}} options.engine booted engine
 * @param {string[]} options.refs the zones, in the order they are reported
 * @param {object} [options.logger] where the engine's own lines go, shared by every zone
 * @param {(zone: ZoneResult, all: string[]) => void} [options.onZone] progress, for a long sweep
 * @returns {Promise<{zones: ZoneResult[], ok: number, failed: ZoneResult[]}>}
 */
export async function auditZones({ engine, refs, logger = QUIET_LOGGER, onZone }) {
	/** @type {ZoneResult[]} */
	const zones = [];
	for (const ref of refs) {
		const zone = await auditZone({ engine, ref, logger });
		zones.push(zone);
		onZone?.(zone, refs);
	}
	const failed = zones.filter((zone) => !zone.ok);
	return { zones, ok: zones.length - failed.length, failed };
}

/**
 * The day-versus-night question, asked only of the zones where the answer can differ.
 *
 * A zone with `EXTENDED_NIGHT` must draw a different floor at night. A zone with `DAYNIGHT` but
 * without it ships no night art, so its night floor must be its day floor — and that fallback is
 * the live path for every single-tilemap game, which is most of them.
 *
 * Two floors are held at once here, and no more: the comparison is the point.
 *
 * @param {object} options
 * @param {{scheduler: object}} options.engine
 * @param {string[]} options.refs zones to ask about; each is read for its own bits
 * @param {object} [options.logger]
 * @returns {Promise<{zones: ZoneResult[], ok: number, failed: ZoneResult[], extended: string[], plain: string[]}>}
 */
export async function auditNight({ engine, refs, logger = QUIET_LOGGER }) {
	/** @type {ZoneResult[]} */
	const zones = [];
	const extended = [];
	const plain = [];
	for (const ref of refs) {
		const name = String(ref).toUpperCase();
		/** @type {ZoneResult} */
		const result = {
			ref: name,
			ok: false,
			width: 0,
			height: 0,
			painted: 0,
			sampled: 0,
			problems: [],
		};
		let areaType = 0;
		try {
			const read = await readArea(engine.scheduler, name);
			areaType = read.areaType;
			result.areaType = areaType;
			result.entities = read.entities;
		} catch (err) {
			// rule 12: as above — the problem list is the report, and the logger keeps the line.
			const why = err?.message ?? String(err);
			logger.warning("[zone-check] {}: the ARE did not load — {}", name, why);
			result.problems.push({ step: "are", why });
			zones.push(result);
			continue;
		}
		const hasOwnNightArt = Boolean(areaType & AREA_TYPE.EXTENDED_NIGHT);
		(hasOwnNightArt ? extended : plain).push(name);

		let day;
		let night;
		try {
			day = await composeAreaView({ scheduler: engine.scheduler, name, logger });
			night = await composeAreaView({ scheduler: engine.scheduler, name, night: true, logger });
		} catch (err) {
			// rule 12: as above.
			const why = err?.message ?? String(err);
			logger.warning("[zone-check] {}: a night floor — {}", name, why);
			result.problems.push({ step: /tilemap|\bwed\b/iu.test(why) ? "wed" : "floor", why });
			zones.push(result);
			continue;
		}
		const { problems, painted, sampled } = checkFloor(night.surface);
		result.problems.push(...problems);
		result.width = night.surface?.width ?? 0;
		result.height = night.surface?.height ?? 0;
		result.painted = painted;
		result.sampled = sampled;
		const same = sameSurface(day.surface, night.surface);
		if (hasOwnNightArt && same) {
			result.problems.push({
				step: "night",
				why: "the zone has night art, but draws its day floor",
			});
		}
		if (!hasOwnNightArt && !same) {
			result.problems.push({
				step: "night",
				why: "the zone has no night art, but its night floor is not its day floor",
			});
		}
		result.ok = result.problems.length === 0;
		zones.push(result);
	}
	const failed = zones.filter((zone) => !zone.ok);
	return { zones, ok: zones.length - failed.length, failed, extended, plain };
}

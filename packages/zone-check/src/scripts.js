// SPDX-License-Identifier: GPL-2.0-or-later
// Do the scripts a zone names compile? (port addition — test tooling, no GemRB counterpart.)
//
// A floor that drew says the zone's art resolves. It says nothing about the code behind the map: an
// area whose own script is a broken file, or a door whose script the install does not have, draws
// perfectly and then does nothing when the player walks through it. GemRB reads a script lazily, on
// first use (`GameScript::CacheScript`, GameScript.cpp:1816–1857), so a file that is missing is
// silent until the moment it matters — which is why this asks the question for every name up front.
//
// What is asked is exactly what the engine asks: the game's own ScriptRuntime is handed the name,
// and it either returns a script (`parser.readScript`, ParseBCS.cpp:103 — the port's stream half of
// CacheScript) or logs the miss. Nothing is re-implemented here and no game is named: the slots come
// from the ARE and CRE layouts, which are the same in every Infinity Engine game.
//
// A script that compiles to no response block at all is reported apart from a missing one. Several
// games ship six-byte placeholder .BCS files on purpose (IWD:EE has six), and an empty script is a
// decision the designers made, where a missing one is an install or a port that lost a file.

import { parseAre, parseAreEntities } from "@gemrb-js/engine/plugins/AREImporter/AREFormat.js";
import { parseCre } from "@gemrb-js/engine/plugins/CREImporter/CREImporter.js";
import { TYPE_BY_EXT } from "@gemrb-js/formats/core/Resources/resource-types.js";
import { QUIET_LOGGER } from "./audit.js";

/** The ARE sections whose entries carry a script of their own (the ARE layout, not a game's). */
const ENTITY_SECTIONS = ["regions", "doors", "containers", "infoPoints"];

/** The six slots an ARE actor stub names, in `scrlev.ids` order (AREImporter.cpp:1081–1090). */
const ACTOR_SLOTS = ["override", "general", "class", "race", "default", "specifics"];

/**
 * Whether a resref names a script at all.
 *
 * A game writes `NONE` or an empty field for "no script here", and both mean the same thing to the
 * engine, which never builds a GameScript for either. Case folds: the engine's cache key is the
 * lower-cased name (`GameScript::CacheScript`, GameScript.cpp:1816–1857).
 *
 * @param {string} [name]
 * @returns {boolean}
 */
export function namesAScript(name) {
	const trimmed = String(name ?? "").trim();
	return Boolean(trimmed) && trimmed.toUpperCase() !== "NONE";
}

/**
 * Every script name one zone mentions, deduplicated by name.
 *
 * The parsed objects are taken, not the bytes, so the rule can be read on its own: `are` is the
 * parsed ARE header, `entities` its `parseAreEntities` sections, and `creOf` answers the parsed CRE
 * of an actor's resref (or null when the install has none, which is its own finding elsewhere).
 *
 * The first slot that names a script is the one reported, because that is where a reader looks for
 * it; the rest are the same file.
 *
 * @param {object} options
 * @param {string} options.ref the area's resref, for the `where` of its own script
 * @param {{scriptName?: string}} options.are
 * @param {Record<string, object[]>} options.entities
 * @param {(creRef: string) => ({scripts?: Record<string, string>} | null)} [options.creOf]
 * @returns {ScriptSlot[]} upper-case names, in the order the zone names them
 */
export function slotsOf({ ref, are, entities, creOf }) {
	/** @type {Map<string, ScriptSlot>} */
	const seen = new Map();
	const take = (name, where) => {
		if (!namesAScript(name)) return;
		const key = String(name).trim().toUpperCase();
		const known = seen.get(key);
		if (known) {
			known.namedBy++;
			return;
		}
		seen.set(key, { name: key, where, namedBy: 1 });
	};
	take(are?.scriptName, ref);
	for (const section of ENTITY_SECTIONS) {
		const entries = entities?.[section] ?? [];
		for (const [index, entry] of entries.entries()) {
			// A region, door, container or info point has one script (the ARE's own field).
			take(entry?.script, `${ref}:${section}[${index}]`);
		}
	}
	for (const [index, actor] of (entities?.actors ?? []).entries()) {
		const creRef = String(actor?.creResRef ?? "").toUpperCase();
		const label = creRef || `actor[${index}]`;
		for (const slot of ACTOR_SLOTS) take(actor?.scripts?.[slot], `${ref}:${label}.${slot}`);
		const cre = creRef && creOf ? creOf(creRef) : null;
		for (const [slot, name] of Object.entries(cre?.scripts ?? {})) {
			take(name, `${ref}:${label}.cre.${slot}`);
		}
	}
	return [...seen.values()];
}

/**
 * What one compiled script holds, which is the number a report wants to see.
 *
 * `ACF_MISSING_OBJECT` / `TF_MISSING_OBJECT` are deliberately not a finding: the parser sets them
 * when the object line was empty (ParseBCS.cpp:138, :267), and they mean `[ANYONE]` — "someone did
 * this", which has the same signature as no object at all but is not the same thing
 * (GameScript.h:71, :83). IWD:EE's 100 trap scripts that carry them run perfectly.
 *
 * @param {{responseBlocks?: any[]}} script
 * @returns {{blocks: number, triggers: number, actions: number}}
 */
export function measureScript(script) {
	let triggers = 0;
	let actions = 0;
	const blocks = script?.responseBlocks ?? [];
	for (const block of blocks) {
		triggers += block?.condition?.triggers?.length ?? 0;
		for (const response of block?.responseSet?.responses ?? [])
			actions += response?.actions?.length ?? 0;
	}
	return { blocks: blocks.length, triggers, actions };
}

/**
 * The game's own ScriptRuntime, which is the only thing that reads a script the way the game does.
 *
 * @param {object} engine the booted engine
 * @returns {object} the runtime
 */
export function scriptRuntimeOf(engine) {
	const runtime = engine?.game?.services?.scriptRuntime ?? engine?.services?.scriptRuntime;
	if (!runtime?.cacheScript) {
		// rule 12: an engine that cannot read a script is the report, not a silent empty sweep.
		throw new Error("the booted engine has no ScriptRuntime (engine.game.services.scriptRuntime)");
	}
	return runtime;
}

/**
 * Every script one zone names, read through the engine and measured.
 *
 * @param {object} options
 * @param {object} options.engine booted engine
 * @param {string} options.ref area resref
 * @param {(creRef: string) => object|null} [options.creOf] parsed CREs, when the caller has a cache
 * @param {object} [options.logger]
 * @returns {Promise<ScriptArea>}
 */
export async function auditZoneScripts({ engine, ref, creOf, logger = QUIET_LOGGER }) {
	const name = String(ref).toUpperCase();
	/** @type {ScriptArea} */
	const result = {
		ref: name,
		ok: false,
		mentions: 0,
		distinct: 0,
		blocks: 0,
		problems: [],
		stubs: [],
	};
	const bytes = await engine.scheduler.getBytes(name, TYPE_BY_EXT.are);
	if (!bytes) {
		const why = "the ARE did not load";
		logger.warning("[zone-check] {}: no script was read — {}", name, why);
		result.problems.push({ step: "are", why });
		return result;
	}
	const are = parseAre({ name, bytes });
	const entities = parseAreEntities(bytes, are);
	const slots = slotsOf({ ref: name, are, entities, creOf });
	result.distinct = slots.length;
	result.names = slots.map((slot) => slot.name);
	let runtime;
	try {
		runtime = scriptRuntimeOf(engine);
	} catch (err) {
		const why = err?.message ?? String(err);
		logger.warning("[zone-check] {}: no script was read — {}", name, why);
		result.problems.push({ step: "runtime", why });
		return result;
	}
	for (const slot of slots) {
		result.mentions += slot.namedBy;
		const script = runtime.cacheScript(slot.name, false);
		if (!script) {
			// The runtime logs its own "Script file not found"; this says which slot asked.
			result.problems.push({ step: "missing", why: `${slot.name} (${slot.where})` });
			continue;
		}
		const measured = measureScript(script);
		result.blocks += measured.blocks;
		// A six-byte placeholder is a decision the game shipped, not a broken install: kept apart
		// from the problems so a sweep of a clean install passes.
		if (measured.blocks === 0) result.stubs.push(`${slot.name} (${slot.where})`);
	}
	result.ok = result.problems.length === 0;
	return result;
}

/**
 * Audit every zone's scripts, one zone at a time.
 *
 * @param {object} options
 * @param {object} options.engine booted engine
 * @param {string[]} options.refs the zones, in the order they are reported
 * @param {object} [options.logger]
 * @param {(area: ScriptArea, refs: string[]) => void} [options.onZone]
 * @returns {Promise<{areas: ScriptArea[], ok: number, failed: ScriptArea[], distinct: number, blocks: number, missing: string[], empty: string[]}>}
 */
export async function auditScripts({ engine, refs, logger = QUIET_LOGGER, onZone }) {
	const creCache = new Map();
	const creOf = (creRef) => {
		const key = String(creRef).toUpperCase();
		if (creCache.has(key)) return creCache.get(key);
		const bytes = engine.scheduler.getBytesSync(key, TYPE_BY_EXT.cre);
		let cre = null;
		if (bytes) {
			try {
				cre = parseCre({ name: key, bytes });
			} catch (err) {
				// rule 12: a CRE that will not parse is named here, not swallowed.
				logger.warning("[zone-check] {}: the CRE did not parse — {}", key, err?.message ?? err);
			}
		}
		creCache.set(key, cre);
		return cre;
	};
	/** @type {ScriptArea[]} */
	const areas = [];
	const missing = new Set();
	const empty = new Set();
	const unique = new Set();
	let blocks = 0;
	for (const ref of refs) {
		const area = await auditZoneScripts({ engine, ref, creOf, logger });
		areas.push(area);
		for (const name of area.names ?? []) unique.add(name);
		blocks += area.blocks;
		for (const problem of area.problems) if (problem.step === "missing") missing.add(problem.why);
		for (const stub of area.stubs ?? []) empty.add(stub);
		onZone?.(area, refs);
	}
	const failed = areas.filter((area) => !area.ok);
	return {
		areas,
		ok: areas.length - failed.length,
		failed,
		distinct: unique.size,
		blocks,
		missing: [...missing],
		empty: [...empty],
	};
}

/**
 * @typedef {object} ScriptSlot
 * @property {string} name upper-case resref
 * @property {string} where the first slot that named it, as `AR1000:doors[3]`
 * @property {number} namedBy how many slots of the zone name the same file
 */

/**
 * @typedef {object} ScriptArea
 * @property {string} ref
 * @property {boolean} ok no problem at all
 * @property {number} mentions how many slots named a script (the zone's own count, not distinct)
 * @property {number} distinct how many different scripts it names
 * @property {number} blocks response blocks the distinct scripts add up to
 * @property {string[]} [names] the distinct scripts, upper case
 * @property {string[]} stubs scripts that compile to no block, a placeholder the game ships
 * @property {{step: "are"|"runtime"|"missing", why: string}[]} problems
 */

// SPDX-License-Identifier: GPL-2.0-or-later

/**
 * Projectiles: the `.PRO` runtime + registry. Port of GemRB's
 * `ProjectileServer` (core/ProjectileServer.cpp) and the extensionless
 * flight of `Projectile` (core/Projectile.cpp) — full law in
 * docs/engine/specs/projectiles.md.
 *
 * Scope (documented in the spec §7): straight-line travel at Speed/2
 * px/tick, target-actor re-planning per tick, payload at impact. Area
 * extensions (SpawnChildren et al.) are decoded but not simulated — the
 * spawner in spells.js routes those spells through the old direct-apply
 * path. No sounds/BAM/VVC/ZPos (display), no IDSType to-hit, no PEF_LINE/
 * PEF_CONTINUE travel hits, no timestop gate.
 */

import { mainLogger, parsePro } from "@grb/core";

import { dbg } from "./log.js";
import { DEFAULT_TICKS_PER_SEC } from "./time.js";

/**
 * ProjectileState (Projectile.h:43–53). AWAITING_TRIGGER…BURNING_DOWN are
 * extension states; the extensionless flight never enters them.
 */
export const PROJECTILE_STATE = {
	NEW: 0,
	TRAVELLING: 1,
	AWAITING_TRIGGER: 2,
	HIT: 3,
	EXPLODING: 4,
	EXPLODING_AGAIN: 5,
	BURNING_DOWN: 6,
	EXPIRED: 7,
};

/**
 * Blank Projectile defaults (Projectile.h:232 Speed=20; every other field
 * zero) — what CreateDefaultProjectile hands out when a resref is empty or
 * the .pro fails to load (ProjectileServer.cpp:78–92, :133–141).
 */
export const DEFAULT_PROJECTILE = Object.freeze({
	speed: 20,
	extFlags: 0,
	extension: null,
});

/** GetProjectileByIndex drops indexes ≥ 0x1fff before lookup (ProjectileServer.cpp:103). */
const MAX_PROJ_IDX = 0x1fff;

/**
 * GemRB maps the `"IDS V1.0"` header line to value 0 via strtosigned
 * (IDSImporter.cpp:30), which then fails to load `v1.0.pro` and yields the
 * default projectile at index 0 — we skip such lines instead (identical net
 * effect; PrepareSymbols/AddSymbols otherwise, ProjectileServer.cpp:55–82).
 */
function addSymbolRows(rows, text, name) {
	for (const line of text.split(/\r?\n/)) {
		const trimmed = line.trim();
		if (trimmed === "" || trimmed.startsWith("#")) continue;
		const sep = trimmed.search(/\s/);
		if (sep === -1) continue;
		const token = trimmed.slice(0, sep);
		const value = token.toLowerCase().startsWith("0x")
			? Number.parseInt(token, 16)
			: Number.parseInt(token, 10);
		if (Number.isNaN(value)) continue; // "IDS V1.0" header — skip (see JSDoc)
		if (value > MAX_PROJ_IDX) continue;
		const symbol = trimmed
			.slice(sep + 1)
			.trim()
			.toUpperCase();
		if (symbol === "") continue;
		rows.set(value, symbol);
	}
	if (rows.size === 0) mainLogger.warning("ProjectileServer", "no {} rows", name);
}

/**
 * Port of ProjectileServer: the `projectl` (+ GemRB-side `gemprjtl`, which
 * always overrides, ProjectileServer.cpp:46–60) index→resname table plus a
 * lazy per-index `.pro` cache. Any resource failure degrades to
 * DEFAULT_PROJECTILE exactly like CreateDefaultProjectile.
 *
 * Async precedent (spellLoader in spells.js): `ensure(index)` starts the
 * loads and resolves once the index is synchronously available; casts hold a
 * pass while it is pending.
 *
 * @param {import("@grb/core").ResourceScheduler} scheduler
 * @param {Record<string, number>} typeByExt
 */
export function createProjectileServer(scheduler, typeByExt) {
	/** @type {Map<number, string>} index → resname */
	const rows = new Map();
	/** @type {Map<number, { speed: number, extFlags: number, extension: unknown }>} */
	const defs = new Map();
	/** @type {Promise<void> | null} */
	let tablePromise = null;
	/** @type {Map<number, Promise<void>>} */
	const inflight = new Map();

	// GetProjectileByIndex: idx ≥ count → GetProjectile(0) (ProjectileServer.cpp:108–121);
	// count = max value + 1, minimum 1 when no ids file exists (:30–44).
	function count() {
		let max = -1;
		for (const v of rows.keys()) if (v > max) max = v;
		return Math.max(0, max + 1);
	}

	async function loadTable() {
		if (!tablePromise) {
			tablePromise = (async () => {
				// AddSymbols order: projectl first, gemprjtl overrides (:55–60).
				for (const resRef of ["projectl", "gemprjtl"]) {
					try {
						const text = await scheduler.getText(resRef, typeByExt.ids);
						if (text) addSymbolRows(rows, text, resRef);
					} catch {
						/* missing optional ids table → projectilecount 1 path */
					}
				}
			})();
		}
		await tablePromise;
	}

	async function loadDef(index) {
		if (defs.has(index)) return;
		await loadTable();
		if (defs.has(index)) return;
		const resRef = rows.get(index) ?? "";
		// GetProjectile: empty resname → GetResourceStream miss → default
		// (ProjectileServer.cpp:127–141 + CreateDefaultProjectile :78–92).
		let def = DEFAULT_PROJECTILE;
		if (resRef) {
			try {
				const bytes = await scheduler.getBytes(resRef, typeByExt.pro);
				if (bytes) {
					const pro = parsePro(bytes, `${resRef}.pro`);
					def = {
						speed: pro.speed,
						extFlags: pro.extFlags,
						extension: pro.extension,
						bamRes1: pro.bamRes1 || null,
					};
				}
			} catch (err) {
				mainLogger.warning(
					"ProjectileServer",
					"failed to load {} ({}), using default projectile",
					resRef,
					/** @type {Error} */ (err).message,
				);
			}
		}
		defs.set(index, def);
	}

	function resolvedIndex(index) {
		return index >= count() ? 0 : index;
	}

	return {
		/** Kick off (or join) the async load; resolves once get(index) works. */
		async ensure(index) {
			// GemRB loads the ids table at startup, before GetProjectileByIndex
			// ever runs; with an async scheduler the load must precede the
			// count-based fallback resolution, or early callers all collapse
			// to index 0.
			await loadTable();
			const idx = resolvedIndex(index);
			if (!inflight.has(idx)) {
				inflight.set(
					idx,
					loadDef(idx).catch(() => {
						defs.set(idx, DEFAULT_PROJECTILE); // any failure → default
					}),
				);
			}
			await inflight.get(idx);
		},
		/** Synchronous view of the resolved cache (undefined = not ready). */
		get(index) {
			return defs.get(resolvedIndex(index));
		},
		/** Resname for tests/diagnostics ("" when the index has none). */
		resname(index) {
			return rows.get(resolvedIndex(index)) ?? "";
		},
	};
}

/**
 * Extensionless Projectile flight. Ctor mirrors the spawn sequence
 * Map::AddProjectile → MoveTo → SetTarget (Map.cpp:2485–2501,
 * Projectile.cpp:893–906, :841–888): position at the source, destination at
 * the target, state NEW.
 *
 * @typedef {object} ProjectileInit
 * @property {{ speed: number, extFlags: number, extension: unknown }} def decoded .PRO (or DEFAULT_PROJECTILE)
 * @property {object} caster Scriptable (source position + payload owner)
 * @property {object} map AreaMap (actor lookup by globalId)
 * @property {object|null} target preset target actor (null → point/fake)
 * @property {(target: object, world: object) => void} [onImpact] payload hook (spells.js wires applySpellEffects here)
 */
export class Projectile {
	/** @param {ProjectileInit} init */
	constructor({ def, caster, map, target, onImpact }) {
		const pos = caster?.pos ?? { x: 0, y: 0 };
		// MoveTo (Projectile.cpp:893–906): Origin = Pos = source; GetStartOffset
		// (hand/fly offsets, unported) skipped.
		/** @type {{ x: number, y: number }} */
		this.origin = { x: pos.x, y: pos.y };
		/** @type {{ x: number, y: number }} */
		this.pos = { x: pos.x, y: pos.y };
		this.map = map;
		this.caster = caster;
		/** Target actor globalID followed each tick (SetTarget :841–888). */
		this.targetId = target?.globalId ?? null;
		this.destination = {
			x: target?.pos?.x ?? pos.x,
			y: target?.pos?.y ?? pos.y,
		};
		this.speed = def.speed;
		this.extFlags = def.extFlags;
		/** @type {PROJECTILE_STATE} */
		this.state = PROJECTILE_STATE.NEW;
		/** pathcounter at spawn (Projectile.h; GemRB 0x7fff) — flight watchdog. */
		this.pathCounter = 0x7fff;
		/** Degrees (GemRB Orientation, GetOrient); renderer affordance. */
		this.orientation = 0;
		this.onImpact = onImpact ?? null;
		/** one-shot payload latch (GemRB clears effects after Payload). */
		this.payloadDone = false;
		dbg(
			"Projectile",
			"spawn → {} at ({},{})",
			this.targetId != null ? `actor ${this.targetId}` : "point",
			this.destination.x,
			this.destination.y,
		);
	}

	/** Map::UpdateProjectiles erases on `!IsStillIntact()` (Map.cpp:1610–1620). */
	get intact() {
		return this.state !== PROJECTILE_STATE.EXPIRED;
	}

	/** @param {object} world Game (time.ticksPerSec + maps) */
	update(world) {
		// Projectile::Update (Projectile.cpp:1303–1355) — timestop/pause gate
		// unported (no PTF_TIMELESS flights in the extensionless subset).
		if (this.state === PROJECTILE_STATE.EXPIRED) return;
		if (this.state === PROJECTILE_STATE.NEW) {
			// Setup(): PEF_LINE/BOUNCE/ITERATION/WALL arms unmodeled — the
			// spawner never sends them through this route.
			this.state = PROJECTILE_STATE.TRAVELLING;
			return;
		}
		// `if (Target) SetTarget(Target, false)` each tick (:1342–1345):
		// unknown actor → EXPIRED without payload (:841–888 law).
		if (this.targetId != null) {
			const actor = this.findActor(this.targetId);
			if (!actor) {
				this.state = PROJECTILE_STATE.EXPIRED;
				return;
			}
			// NextTarget: re-plan when the target moved (:805–833; straight
			// GetLinePath, GL_PASS — walls ignored, only PEF_BOUNCE would
			// rebound and we never send PEF_BOUNCE through this route).
			if (actor.pos) {
				this.destination = { x: actor.pos.x, y: actor.pos.y };
			}
		}
		if (this.state === PROJECTILE_STATE.TRAVELLING) {
			this.state = this.doStep(world);
		} else if (this.state === PROJECTILE_STATE.HIT) {
			// HIT with no extension and no extensionDelay → EndTravel → EXPIRED
			// (:633–646). The payload already landed on the arrival tick.
			this.state = PROJECTILE_STATE.EXPIRED;
		}
	}

	/** @param {number} globalId @returns {object|null} */
	findActor(globalId) {
		for (const a of this.map?.actors ?? []) {
			if (a.globalId === globalId) return a;
		}
		return null;
	}

	/**
	 * DoStep (Projectile.cpp:681–792), tick-resolved: GemRB advances
	 * `count = elapsedMs / (2 × max(1, msPerTick/Speed))` path nodes of one
	 * pixel each — equivalent to `pxPerTick = msPerTick / timePerStep` with
	 * the slowDownFactor 2 baked in. We move that distance per tick with
	 * exact arrival instead of node bookkeeping.
	 * @param {object} world
	 * @returns {number} next state
	 */
	doStep(world) {
		const tps = world.time?.ticksPerSec ?? DEFAULT_TICKS_PER_SEC;
		const msPerTick = 1000 / tps;
		const timePerStep = 2 * Math.max(1, msPerTick / this.speed); // :746–751
		const pxPerTick = msPerTick / timePerStep;
		const dx = this.destination.x - this.pos.x;
		const dy = this.destination.y - this.pos.y;
		const dist = Math.hypot(dx, dy);
		if (dist <= pxPerTick || dist === 0 || --this.pathCounter <= 0) {
			// Path exhausted → GetNextTravelState (:555–613): no extension
			// (the spawner routes extensions away) → Payload → HIT.
			this.pos = { x: this.destination.x, y: this.destination.y };
			this.payload();
			return PROJECTILE_STATE.HIT;
		}
		// :753–780 — each step: Orientation = GetOrient(step); Pos = step.
		const f = pxPerTick / dist;
		this.pos = { x: this.pos.x + dx * f, y: this.pos.y + dy * f };
		this.orientation = (Math.atan2(-dy, dx) * 180) / Math.PI;
		return PROJECTILE_STATE.TRAVELLING;
	}

	/**
	 * Payload (Projectile.cpp:411–493): resolve the payload target (Target
	 * actor → FakeTarget → Caster), apply the carried effect block once, drop
	 * it. successSpell/failureSpell + FailedIDS unmodeled (spec §7).
	 */
	payload() {
		if (this.payloadDone) return;
		this.payloadDone = true;
		let target = this.targetId != null ? this.findActor(this.targetId) : null;
		if (!target) target = this.caster; // Payload() caster fallback
		if (!target) return; // "missing → clear effects"
		this.onImpact?.(target, this);
	}
}

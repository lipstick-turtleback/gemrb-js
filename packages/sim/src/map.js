// Map port: the per-area update pass of core/Map.cpp (UpdateScripts is
// Map.cpp:424). Owns actors and area entities; decides which actors
// *evaluate scripts* this tick vs. only animate. The sim never reads a
// renderer: visibility/explore rules arrive through injected hooks, so
// headless runs are deterministic and hosts supply the real rules later.
// SPDX-License-Identifier: GPL-2.0-or-later

import { STATE_HELPLESS } from "./constants.js";
import { Scriptable } from "./scriptable.js";

export class AreaMap {
	/** @param {{ id?: string, script?: Scriptable, game?: import("./game.js").Game }} [opts] */
	constructor({ id = "", script = null } = {}) {
		this.id = id;
		/** area script (ST_AREA); may be absent. */
		this.script = script;
		/** @type {Scriptable[]} actors, in creation order (GlobalID order). */
		this.actors = [];
		/** @type {{ update?: (game: any) => void }[]} */
		this.doors = [];
		this.containers = [];
		this.infoPoints = [];
		/** @type {{ flags?: number }[]} spawn points (phase 10 rest/spawn work). */
		this.spawnPoints = [];
		/**
		 * Actor scheduling partition — returns "run" (scripts + movement),
		 * "display" (animation only; GemRB: visible-but-unexplored or
		 * off-screen neutral), or "ignore". Hook so hosts can wire real
		 * viewport/explored rules (Map.cpp:424 queue partition).
		 * @type {(actor: Scriptable) => "run" | "display" | "ignore"}
		 */
		this.runModeFor = () => "run";
	}

	/** Actors must be added through the game so GlobalID order is global. */
	addActor(actor, game) {
		if (!game) throw new Error("Map.addActor requires the owning Game (GlobalID assignment)");
		actor.globalId = game.nextGlobalId();
		this.actors.push(actor);
		return actor;
	}

	/**
	 * One world tick for this map's side of the pipeline.
	 * @param {import("./game.js").Game} game
	 */
	updateFog() {} // fog-of-war edge blur — render-adjacent, host may override

	/** Effects expire/refresh here (phase 6 lands the EffectQueue). */
	updateEffects(game) {
		for (const a of this.actors) a.fxqueue?.refresh(game);
	}

	/** Projectile::Update equivalents (phase 7). */
	updateProjectiles(game) {
		for (const p of this.projectiles ?? []) {
			p.update?.(game);
			if (p.intact === false) this.projectiles.splice(this.projectiles.indexOf(p), 1);
		}
	}

	/**
	 * Map::UpdateScripts (Map.cpp:424). Order-sensitive:
	 * area script first (scripts can add actors → snapshot), then per
	 * actor: fx cleanup → HELPLESS skip → scripts → state bookkeeping →
	 * movement; then display-only actors; then doors/containers/points;
	 * then spawn points.
	 * @param {import("./game.js").Game} game
	 */
	updateScripts(game) {
		const ctx = { game, map: this };
		this.script?.update(ctx);
		// Scripts may have added actors; iterate a snapshot (Map.cpp:424).
		const snapshot = [...this.actors];
		const run = [];
		const display = [];
		for (const a of snapshot) {
			const mode = this.runModeFor(a);
			if (mode === "run") run.push(a);
			else if (mode === "display") display.push(a);
		}
		for (const a of run) {
			a.fxqueue?.cleanup(); // expire effects first (Map.cpp:424)
			if (((a.state ?? 0) & STATE_HELPLESS) !== 0) continue; // frozen/stoned/pacified: no scripts
			a.update(ctx); // → TickScripting → script slots
			a.updateActorState?.(game);
			// Repath + DoStepForActor (Map.cpp:678) arrive with movement (phase 4).
		}
		for (const a of display) a.animate?.(game);
		for (const d of this.doors) d.update?.(game);
		for (const c of this.containers) c.update?.(game);
		for (const ip of this.infoPoints) ip.update?.(game);
		this.updateSpawns(game);
	}

	/**
	 * Map::UpdateSpawns (Map.cpp:2915): reactivate SPF_WAIT points only
	 * when no live spawns, party can't see the point, and no PC within
	 * SPAWN_RANGE*2. Needs party + explored data → phase 10; kept explicit
	 * so the hook contract is stable now.
	 */
	updateSpawns(game) {
		// default: no spawn logic (a host hook may implement it)
		this.spawnHook?.(game);
	}
}

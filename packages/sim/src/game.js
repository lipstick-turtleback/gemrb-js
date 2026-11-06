// Game port: the world-tick orchestration of core/Game.cpp — per-map side
// of the tick, the script pass, combat counter, day/night, and LRU area
// eviction (Game.cpp:1636). Pure simulation: no renderer, no host APIs, no
// wall clock (the host feeds ticks through advanceTicks()/step()).
// SPDX-License-Identifier: GPL-2.0-or-later

import { COMBAT_COUNTER, MAX_MAPS_LOADED } from "./constants.js";
import { createRng } from "./rng.js";
import { Scriptable, TYPE } from "./scriptable.js";
import { getHour, timeStruct } from "./time.js";

export class Game extends Scriptable {
	/**
	 * @param {{
	 *   rng?: () => number,
	 *   time?: ReturnType<typeof timeStruct>,
	 *   maxMapsLoaded?: number,
	 *   saveHook?: (map: import("./map.js").AreaMap) => void,
	 * }} [opts]
	 */
	constructor({
		rng = createRng(),
		time = timeStruct(),
		maxMapsLoaded = MAX_MAPS_LOADED,
		saveHook,
		scriptRegistry = null,
	} = {}) {
		super({ type: TYPE.NONE });
		/** @type {() => number} deterministic RNG; hosts inject (mock rule). */
		this.rng = rng;
		this.time = time;
		/** World tick counter — all timing in the sim hangs off this. */
		this.gameTime = 0;
		/** @type {Array<import("./map.js").AreaMap>} load order; MRU last. */
		this.maps = [];
		this.maxMapsLoaded = maxMapsLoaded;
		/** Called on area swap-out (Game.cpp:1636 DelMap loop); a mock hook. */
		this.saveHook = saveHook ?? (() => {});
		/** Ticks of "recent combat" (Game.cpp:1619-1622). */
		this.combatCounter = 0;
		this.partyAttack = false;
		this.lastHour = 0;
		/** Opcode handlers shared by every Scriptable here; built from the
		 * game's TRIGGER.ids/ACTION.ids by the host (buildScriptRegistry). */
		this.scriptRegistry = scriptRegistry;
		/** Script-facing world hooks (CreateCreature lands in spawns;
		 * DisplayString logs). GemRB's equivalents live in Game. */
		this.spawns = [];
		this.log = [];
		this.party = [];
		// Scriptable script ctx arrives as the Game itself; CompiledScript and
		// the opcode handlers read their world off ctx.world.
		Object.defineProperty(this, "world", { get: () => this, enumerable: false });
		/**
		 * Async pathfinding drain (GemRB master deviation, Game.cpp:1606
		 * DrainCompletedPathsEarly). Movement is phase 4; hook kept for
		 * ordering fidelity so tests pin the position in the pass.
		 */
		this.drainCompletedPaths = () => {};
		/** @private */
		this.#globalIdCounter = 0;
	}

	#globalIdCounter = 0;

	/** GlobalIDs are assigned in creation/load order (stagger-phase pin). */
	nextGlobalId() {
		return this.#globalIdCounter++;
	}

	/**
	 * Load a map (Game::AddMap). Beyond maxMapsLoaded the LRU areas get
	 * swapped out through saveHook (Game.cpp:1636 loop semantics: evict
	 * from oldest until only the limit remains).
	 */
	addMap(map) {
		map.globalId = this.nextGlobalId();
		this.maps.push(map);
		this.currentMap = map;
		this.#evict();
		return map;
	}

	get currentMap() {
		return this.maps[this.maps.length - 1];
	}

	set currentMap(map) {
		const i = this.maps.indexOf(map);
		if (i >= 0) this.maps.splice(i, 1);
		this.maps.push(map);
	}

	#evict() {
		while (this.maps.length > this.maxMapsLoaded) {
			const [oldest, ...rest] = this.maps;
			this.maps = rest;
			this.saveHook(oldest);
		}
	}

	/**
	 * Game::AdvanceTime (Game.cpp:1429) — GameTime++ plus day/night
	 * rollover detection (hosts reload area visuals on isDayNightChange).
	 */
	advanceTime(ticks = 1) {
		this.gameTime += ticks;
		this.dayNightChange =
			getHour(this.gameTime, this.time) !== getHour(this.gameTime - ticks, this.time);
		this.lastHour = getHour(this.gameTime, this.time);
		return this.dayNightChange;
	}

	/** One world tick, GemRB's exact order (GlobalTimer.cpp:122 → §3). */
	worldTick() {
		for (const map of this.maps) map.updateFog(this);
		for (const map of this.maps) map.updateEffects(this);
		for (const map of this.maps) map.updateProjectiles(this);
		this.advanceTime(1);
		this.updateScripts();
	}

	/**
	 * Game::UpdateScripts (Game.cpp:1599). The global script (inherited
	 * Scriptable.update, Game inherits Scriptable) runs before the per-map
	 * passes; drain goes between; then per-map UpdateScripts; combat
	 * counter; eviction.
	 */
	updateScripts() {
		this.update({ game: this, world: this }); // game script (inherited Scriptable::update)
		this.drainCompletedPaths(this);
		this.partyAttack = false;
		for (const map of this.maps) map.updateScripts(this);
		if (this.partyAttack) {
			this.combatCounter = COMBAT_COUNTER;
		} else if (this.combatCounter) {
			this.combatCounter--;
		}
		this.#evict();
	}

	/**
	 * Advance the simulation headlessly by n world ticks.
	 * @param {number} n
	 */
	advanceTicks(n) {
		if (!Number.isInteger(n) || n < 0) throw new RangeError(`advanceTicks(${n})`);
		for (let i = 0; i < n; i++) this.worldTick();
		return this;
	}
}

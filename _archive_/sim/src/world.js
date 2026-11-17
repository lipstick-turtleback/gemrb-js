// World: binds the host's real-time clock (GlobalTimer) to the Game's
// fixed-rate simulation. The only place wall time enters the sim, and even
// here it only chooses *how many* world ticks run — never which.
// SPDX-License-Identifier: GPL-2.0-or-later

import { Game } from "./game.js";
import { dbg } from "./log.js";
import { GlobalTimer } from "./time.js";

export class World {
	/**
	 * @param {{ game?: Game, worldTicksPerSec?: number }} [opts]
	 */
	constructor({ game = new Game(), worldTicksPerSec = 60 } = {}) {
		this.game = game;
		this.timer = new GlobalTimer({ worldTicksPerSec });
	}

	/**
	 * Real-time frame pump: run however many world ticks the elapsed real
	 * time warrants (0 while frozen). Determinism note: a host that always
	 * feeds the same (ms, sequence) produces the same trace; pacing alone
	 * never changes world state.
	 * @param {number} deltaMs
	 * @returns {number} world ticks executed
	 */
	step(deltaMs) {
		const ticks = this.timer.update(deltaMs);
		this.game.advanceTicks(ticks);
		return ticks;
	}

	/** Dialog/cutscene/menu freeze (ref-counted, GlobalTimer::Freeze). */
	freeze() {
		this.timer.freeze();
		dbg("World", "game clock frozen (depth {})", this.timer.freezeCount);
		return this;
	}

	unfreeze() {
		const depth = this.timer.unfreeze();
		dbg("World", "game clock unfrozen (depth {})", depth);
		return depth;
	}
}

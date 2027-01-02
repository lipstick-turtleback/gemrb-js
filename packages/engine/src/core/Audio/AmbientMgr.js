// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/Audio/AmbientMgr.cpp core/Audio/AmbientMgr.h
// Purpose: AmbientMgr implementation for audio playback and spatial sound.
// Readiness: seam
// Priority: wave 7
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful port of core/Audio/AmbientMgr.{h,cpp} (round 1188).
//
// Platform deviation (rule 13, recorded r1188): upstream runs Play() on a
// std::thread waiting on a condition variable (:159–169). JS hosts have no
// threads in the engine; the same law runs as AmbientMgr.tick(now) called from
// the boot frame loop, which returns the delay in ms (the equivalent of the
// wait_for timeout). Mutexes are unnecessary — the engine is single-threaded.
//
// DI (rule 14): core->GetGame() via services.game(), audio driver / settings /
// spatial monitor via the canonical Interface.js stores, gamedata SoundMgr via
// services.loadSoundResource. Silent upstream returns are logged ONCE per kind
// (rule 12 port additions, r1626 EA-D2) — per-frame steady-state paths must not spam.

import { scriptNameEquals } from "@gemrb-js/formats/core/ie_types.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { RAND } from "@gemrb-js/formats/core/RNG.js";
import { distance, scheduleMask } from "../Core.js";
import { getAudioDrv, getAudioSettings, getAudioSpatialMonitor } from "../Interface.js";
import { IE_AMBI_ENABLED, IE_AMBI_LOOPING, IE_AMBI_MAIN, IE_AMBI_RANDOM } from "./Ambient.js";

// r1626 EA-D2: rule-12 logs for upstream-silent steady-state returns, once per kind.
// r1684 W10-PLG-18 (rule 21): the messages interpolate ambient names and sound
// indices, so a large area or a long session would grow this Set without bound.
// The cache is capped and flushed at the cap — the trade is a few repeated DEBUG
// lines after the flush, never unbounded retention.
const LOGGED_ONCE_CAP = 64;
const loggedOnce = new Set();
function logOnce(owner, msg) {
	if (loggedOnce.has(msg)) return;
	if (loggedOnce.size >= LOGGED_ONCE_CAP) {
		loggedOnce.clear();
		Log(
			LogLevel.DEBUG,
			owner,
			`ambient log-dedupe cache reached its ${LOGGED_ONCE_CAP}-message cap; reset (port addition, rule 21)`,
		);
	}
	loggedOnce.add(msg);
	Log(LogLevel.DEBUG, owner, msg);
}

import { AudioBufferCache } from "./BufferCache.js";

const TICK_MAX = Number.MAX_SAFE_INTEGER; // std::numeric_limits<tick_t>::max (:201)

/** AmbientSource (AmbientMgr.h:59–87, AmbientMgr.cpp:197–343). */
export class AmbientSource {
	constructor(ambient, bufferCache, services) {
		this.ambient = ambient; // :72
		this.bufferCache = bufferCache; // :73 reference_wrapper
		this.services = services;
		this.source = null; // :75
		this.bufferCacheEntry = null; // :76
		this.lastticks = 0; // :77
		this.nextdelay = 0; // :78
		this.nextref = 0; // :79
		this.gain = 0; // :80
	}

	/** Tick (AmbientMgr.cpp:197–287). */
	tick(ticks, listener, timeslice) {
		// out of sounds: do nothing (:199–202)
		if (this.ambient.sounds.length === 0) {
			logOnce("AmbientMgr", `ambient "${this.ambient.getName()}" has no sounds (:199–202)`);
			return TICK_MAX;
		}

		if (
			!(this.ambient.getFlags() & IE_AMBI_ENABLED) ||
			!(this.ambient.getAppearance() & timeslice)
		) {
			// disabled (:204–211)
			if (this.source && !this.source.hasFinishedPlaying()) this.source.stop(); // :207–208
			logOnce(
				"AmbientMgr",
				`ambient "${this.ambient.getName()}" disabled/out of appearance slice (:204–211)`,
			);
			return TICK_MAX;
		}

		const interval = this.ambient.getInterval(); // :213
		if (this.lastticks === 0) {
			// initialize (:214–220)
			this.lastticks = ticks;
			if (interval > 0) this.nextdelay = this.ambient.getTotalInterval(); // :218
		}

		if (this.lastticks + this.nextdelay > ticks) {
			return this.lastticks + this.nextdelay - ticks; // :222–224 keep waiting (steady state, logged once by kind below)
		}

		this.lastticks = ticks; // :226

		if (this.ambient.getFlags() & IE_AMBI_RANDOM) {
			this.nextref = RAND(0, this.ambient.sounds.length - 1); // :229
		} else if (++this.nextref >= this.ambient.sounds.length) {
			this.nextref = 0; // :230–232
		}

		if (interval > 0) {
			this.nextdelay = this.ambient.getTotalInterval(); // :235
		} else {
			this.nextdelay = 1000; // :237–238 "wait a second by default if anything goes wrong"
		}

		if (!(this.ambient.getFlags() & IE_AMBI_MAIN) && !this.isHeard(listener)) {
			// out of range (:241–247)
			if (this.source && !this.source.hasFinishedPlaying()) this.source.stop(); // :243–244
			logOnce(
				"AmbientMgr",
				`ambient "${this.ambient.getName()}" out of range of the listener (:241–247)`,
			);
			return this.nextdelay;
		}

		if (this.source && !this.source.hasFinishedPlaying()) {
			// :249–251 — still playing; steady state, no log per frame
			return this.nextdelay;
		}

		const settings = getAudioSettings(); // :253
		const volume = settings?.getAmbientVolume?.() ?? 100; // :254
		const loop = (this.ambient.getFlags() & IE_AMBI_LOOPING) > 0; // :255
		const ambientGain = this.ambient.getTotalGain(); // :256

		const config =
			this.ambient.getFlags() & IE_AMBI_MAIN
				? settings?.configPresetMainAmbient?.(ambientGain, loop) // :259
				: settings?.configPresetPointAmbient?.(
						ambientGain,
						this.ambient.getOrigin(),
						this.ambient.radius,
						loop,
					); // :259
		this.gain = config?.channelVolume ?? 0; // :260

		if (!this.source) {
			// allocate a stream (:262–272)
			this.source = getAudioDrv()?.createPlaybackSource?.(config ?? {}) ?? null; // :264
			if (!this.source) {
				Log(
					LogLevel.DEBUG,
					"AmbientMgr",
					`no playback source for ambient "${this.ambient.getName()}" (:266)`,
				);
				return this.nextdelay; // :268 Try again later
			}
			this.getMonitor()?.addHandleToSource?.(this.source, this.services.currentAreaName?.() ?? ""); // :271–272
		} else if (this.ambient.gainVariance !== 0) {
			this.setVolume(volume); // :273–275
		}
		if (this.ambient.pitchVariance !== 0) {
			this.source.setPitch?.(this.ambient.getTotalPitch()); // :276–278
		}

		const length = this.enqueue(config); // :280
		if (interval === 0) this.nextdelay = length; // :282–284 continuous ambient
		return this.nextdelay; // :286
	}

	/** GetBuffer (AmbientMgr.cpp:289–310). */
	getBuffer(resource, config) {
		const entry = this.bufferCache.lookup(resource); // :291–293
		if (entry) return entry;

		const sound = this.services.loadSoundResource?.(resource) ?? null; // :296
		if (!sound) {
			Log(LogLevel.DEBUG, "AmbientMgr", `GetBuffer: no sound resource "${resource}" (:296)`);
			return null;
		}
		const length = sound.getLengthMs(); // :301
		const handle = getAudioDrv()?.loadSound?.(sound, config ?? {}); // :302
		if (!handle) {
			Log(LogLevel.DEBUG, "AmbientMgr", `GetBuffer: driver could not load "${resource}" (:302)`);
			return null;
		}
		this.bufferCache.setAt(resource, handle, length); // :307
		return this.bufferCache.lookup(resource); // :309
	}

	/** Enqueue — plays the selected sound, returns its length (:312–323). */
	enqueue(config) {
		const cacheEntry = this.getBuffer(this.ambient.sounds[this.nextref], config); // :315
		if (!cacheEntry?.handle) {
			logOnce(
				"AmbientMgr",
				`enqueue: no buffer for ambient "${this.ambient.getName()}" sound ${this.nextref} (:316–318)`,
			);
			return -1; // :316–318
		}
		this.source.enqueue(cacheEntry.handle); // :320
		return cacheEntry.length; // :322
	}

	/** IsHeard (AmbientMgr.cpp:325–328) — Distance <= radius. */
	isHeard(listener) {
		return distance(listener, this.ambient.getOrigin()) <= this.ambient.getRadius(); // :327
	}

	/** HardStop (AmbientMgr.cpp:330–336). */
	hardStop() {
		if (this.source) {
			this.source.stop(); // :333
			this.source = null; // :334 reset
		}
	}

	/** SetVolume (AmbientMgr.cpp:338–343) — ambient volume × captured gain. */
	setVolume(volume) {
		// :341 — volume*gain/100 is C++ int division, truncates
		if (this.source) this.source.setVolume?.(Math.trunc((volume * this.gain) / 100));
	}

	getAmbient() {
		return this.ambient; // :69
	}

	getMonitor() {
		return this.services.spatialMonitor ?? getAudioSpatialMonitor(); // :272
	}
}

/** AmbientMgr (AmbientMgr.h:26–93, AmbientMgr.cpp).
 * @param {{ game?: () => any, loadSoundResource?: (ref: string) => any, currentAreaName?: () => string, spatialMonitor?: any }} [services] DI seams */
export class AmbientMgr {
	constructor(services = {}) {
		this.services = services;
		this.ambients = []; // :49
		this.active = false; // :50
		this.bufferCache = new AudioBufferCache(60); // :87
		this.ambientSources = []; // :88
	}

	/** Reset (AmbientMgr.cpp:32–37). */
	reset() {
		this.ambients = []; // :35
		this.#ambientsSet(this.ambients); // :36
	}

	/** UpdateVolume (AmbientMgr.cpp:39–42). */
	updateVolume() {
		this.setVolume(getAudioSettings()?.getAmbientVolume?.() ?? 100); // :41
	}

	/** SetVolume (AmbientMgr.cpp:44–50). */
	setVolume(volume) {
		for (const source of this.ambientSources) source.setVolume(volume); // :47–49
	}

	/** AmbientsSet (AmbientMgr.cpp:52–61). */
	#ambientsSet(a) {
		// upstream clear() destroys the AmbientSource objects, and ~AmbientSource calls
		// HardStop (:138) — the dropped sources' driver handles are stopped, not leaked
		for (const source of this.ambientSources) source.hardStop();
		this.ambientSources = []; // :55
		for (const ambient of a) {
			this.ambientSources.push(new AmbientSource(ambient, this.bufferCache, this.services)); // :58–60
		}
	}

	/** RemoveAmbients (AmbientMgr.cpp:63–91). */
	removeAmbients(oldAmbients) {
		// "manually deleting ambientSources as regenerating them causes a several second pause" (:66)
		// — erasing destroys each AmbientSource, whose dtor HardStops the driver source
		for (const source of this.ambientSources) {
			if (oldAmbients.some((ambient) => source.getAmbient() === ambient)) source.hardStop();
		}
		this.ambientSources = this.ambientSources.filter(
			(source) => !oldAmbients.some((ambient) => source.getAmbient() === ambient), // :67–77
		);
		this.ambients = this.ambients.filter(
			(ambient) => !oldAmbients.some((old) => old === ambient), // :79–90
		);
	}

	/** SetAmbients (AmbientMgr.cpp:94–102). */
	setAmbients(a) {
		this.ambients = a; // :97
		this.#ambientsSet(this.ambients); // :98
		this.activate(); // :100
	}

	/** The first ambient of this name; capitals do not count (ieVariable), nor do spaces (SPACENAME-1). */
	#named(name) {
		const ambient = this.ambients.find((candidate) => scriptNameEquals(candidate.getName(), name));
		// Port addition (rule 12): upstream says nothing.
		if (!ambient) Log(LogLevel.MESSAGE, "AmbientMgr", 'no ambient is named "{}"', name);
		return ambient ?? null;
	}

	/** Activate(name) — hard play (:103–113). */
	activateName(name) {
		this.#named(name)?.setActive(); // :108
	}

	/** Activate() (:115–120). */
	activate() {
		this.active = true; // :118
	}

	/** Deactivate(name) — hard stop (:122–132). */
	deactivateName(name) {
		this.#named(name)?.setInactive(); // :127
	}

	/** Deactivate() (:134–139). */
	deactivate() {
		this.active = false; // :137
		this.hardStop(); // :138
	}

	/** IsActive(name) (:141–150). */
	isActive(name) {
		const ambient = this.#named(name);
		return ambient ? (ambient.getFlags() & IE_AMBI_ENABLED) !== 0 : false; // :146, :149
	}

	/** HardStop (:152–157). */
	hardStop() {
		for (const source of this.ambientSources) source.hardStop(); // :154–155
	}

	/** Tick (AmbientMgr.cpp:171–193) — boot's frame loop drives it (deviation). */
	tick(ticks) {
		let delay = 60000; // :173 wait one minute if all sources are off
		if (!this.active) {
			logOnce("AmbientMgr", "tick: manager inactive — waiting one minute (:175–177)");
			return delay; // :175–177
		}

		const listener = getAudioDrv()?.getListenerPosition?.() ?? { x: 0, y: 0, z: 0 }; // :179

		const game = this.services.game?.() ?? null; // :181 DI
		let timeslice = 0; // :182
		if (game?.time?.getHour) {
			// SCHEDULE_MASK(game->GameTime) (:184, includes/globals.h:158 — half-hour offset).
			// The mask's one home is Core.js scheduleMask (CLK25-04, r2115).
			timeslice = scheduleMask(game.gameTime, game.time);
		} else {
			// r1684 W10-PLG-17 (rule 12): upstream always has a GameTime, so the mask
			// (:184) is never 0. Without the DI seam it stays 0, and `appearance & 0`
			// disables every ambient at :204 — say so instead of leaving only the
			// generic per-ambient "disabled" line as the clue.
			logOnce(
				"AmbientMgr",
				"tick: no game.time.getHour seam — SCHEDULE_MASK is 0, so every ambient's appearance slice disables it (:184, :204)",
			);
		}

		for (const source of this.ambientSources) {
			const newdelay = source.tick(ticks, { x: listener.x, y: listener.y }, timeslice); // :189
			if (newdelay < delay) delay = newdelay; // :190
		}
		return delay; // :192
	}
}

// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/Particles.cpp core/Particles.h
// Purpose: Particles implementation for core engine behavior.
// Readiness: 100% (verified)
// Priority: wave 6
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of GemRB core/Particles.h + Particles.cpp (round 395,
// wave 6). A spark/particle system (snow, rain, explosions, fountains) used by
// projectiles and area effects. AddNew/AddParticles spawn sparks; Update
// advances the per-path physics at ~30 FPS; Draw renders points/lines/circles
// or fragment animations.
//
// Deviations: the Game (GameTime/ApplyGlobalTint), VideoDriver (DrawPoint/
// DrawCircle/DrawLine/BlitGameSpriteWithPalette), gamedata (sprklclr.2da) and
// GetMilliseconds are injected; the fragment CharAnimations is injected via
// setBitmap. The dice Roll(3,5,bonus) is expanded inline (3×RAND(1,5)+bonus).
// IE_ANI_CAST (CharAnimations.h:33) is a local constant.

import { strtounsigned } from "./globals.js";
import { LogLevel } from "./Logging/Logger.js";
import { log } from "./Logging/Logging.js";
import { clampToOrientation } from "./Orientation.js";
import { Point, Region } from "./Region.js";
import { Color } from "./RGBAColor.js";
import { RAND } from "./RNG.js";
import { BlitFlags } from "./Sprite2D.js";
import { VideoDriver } from "./Video/Video.js";

// P_GROW / P_FADE / P_EMPTY (Particles.h:29–31).
export const P_GROW = 0;
export const P_FADE = 1;
export const P_EMPTY = 2;

// Draw type (Particles.h:44–47).
export const SP_TYPE = Object.freeze({ POINT: 0, LINE: 1, CIRCLE: 2, BITMAP: 3 });

// Path type (Particles.h:49–53).
export const SP_PATH = Object.freeze({ FALL: 0, FOUNT: 1, FLIT: 2, RAIN: 3, EXPL: 4 });

// Spawn type (Particles.h:55–57).
export const SP_SPAWN = Object.freeze({ NONE: 0, FULL: 1, SOME: 2 });

// Spark colors (Particles.h:38–42).
export const SPARK_COLOR = Object.freeze({ WHITE: 8, MAGENTA: 11, ORANGE: 12, CUSTOM: 0 });
export const MAX_SPARK_COLOR = 13;
export const MAX_SPARK_PHASE = 5;

const IE_ANI_CAST = 2; // CharAnimations.h:33

// spark_color_indices (Particles.cpp:14).
const sparkColorIndices = [12, 5, 0, 6, 1, 8, 2, 7, 9, 3, 4, 10, 11];

// sparkcolors / inited (Particles.cpp:11–12) — module state.
const sparkcolors = Array.from({ length: MAX_SPARK_COLOR }, () =>
	Array.from({ length: MAX_SPARK_PHASE }, () => new Color()),
);
let inited = false;

/** TranslateColor (Particles.cpp:16–25) — "RGB(r,g,b)" or a packed dword. */
function translateColor(value, color) {
	if (value.slice(0, 4).toUpperCase() !== "RGB(") {
		const c = strtounsigned(value, 32).val;
		const abgr = Color.fromABGR(c);
		color.r = abgr.r;
		color.g = abgr.g;
		color.b = abgr.b;
		color.a = abgr.a;
	} else {
		const parts = value.slice(4).split(",");
		color.r = Number.parseInt(parts[0], 10) || 0;
		color.g = Number.parseInt(parts[1], 10) || 0;
		color.b = Number.parseInt(parts[2], 10) || 0;
	}
}

/** InitSparks (Particles.cpp:27–49) — load sprklclr.2da. */
function initSparks(loadTable) {
	const tab = loadTable?.("sprklclr");
	if (!tab) return;
	for (const phase of sparkcolors) {
		for (const color of phase) color.a = 0xff;
	}
	let i = tab.getRowCount();
	if (i > MAX_SPARK_COLOR) i = MAX_SPARK_COLOR;
	while (i--) {
		for (let j = 0; j < MAX_SPARK_PHASE; j++) {
			const idx = sparkColorIndices[i];
			translateColor(tab.queryField(idx, j), sparkcolors[i][j]);
		}
	}
	inited = true;
}

/** The dice Roll(3,5,bonus) expanded inline. */
function rollDice(dice, size, bonus) {
	let sum = bonus;
	for (let i = 0; i < dice; i++) sum += RAND(1, size);
	return sum;
}

/** Element (Particles.h:34–37). */
class Element {
	constructor() {
		this.state = -1;
		this.pos = new Point(0, 0);
	}
}

/** Particles (Particles.h:23–135). */
export class Particles {
	constructor(s, options = {}) {
		this.getMilliseconds = options.getMilliseconds ?? (() => Date.now());
		this.game = options.game ?? null;
		this._videoDriver = options.videoDriver ?? null;
		this.loadTable = options.loadTable ?? null;
		// `new CharAnimations(FragAnimID, 0)` (Particles.cpp:79) — the boot's factory
		this.createCharAnimations = options.createCharAnimations ?? null;
		this.fragments = null;

		this.points = Array.from({ length: s }, () => new Element());
		this.timetolive = 0;
		this.lastUpdate = 0;
		this.size = s;
		this.last_insert = s;
		this.owner = null;
		this.pos = new Region();
		this.phase = P_FADE;
		this.type = SP_TYPE.POINT;
		this.path = SP_PATH.FALL;
		this.colorIdx = 0;
		this.color = new Color();
		this.spawn_type = SP_SPAWN.NONE;

		if (!inited) initSparks(this.loadTable); // Particles.cpp:64
	}

	/** The video driver: an injected one (tests), else the engine-wide VideoDriver (Video.h:206). */
	get videoDriver() {
		return this._videoDriver ?? VideoDriver;
	}

	set videoDriver(v) {
		this._videoDriver = v;
	}

	/** SetBitmap (Particles.cpp:77–80) — the fragment animation for FragAnimID. */
	setBitmap(fragAnimID) {
		if (!this.createCharAnimations) {
			log(LogLevel.ERROR, "Particles", "SetBitmap: no CharAnimations factory for {}", fragAnimID);
			this.fragments = null;
			return;
		}
		this.fragments = this.createCharAnimations(fragAnimID, 0);
	}

	setPhase(ph) {
		this.phase = ph;
	}

	getPhase() {
		return this.phase;
	}

	matchPos(p) {
		return this.pos.x === p.x && this.pos.y === p.y;
	}

	setType(t, p = SP_PATH.FALL, st = SP_SPAWN.NONE) {
		this.type = t;
		this.path = p;
		this.spawn_type = st;
	}

	setRegion(x, y, w, h) {
		this.pos.x = x;
		this.pos.y = y;
		this.pos.w = w;
		this.pos.h = h;
	}

	setTimeToLive(ttl) {
		this.timetolive = ttl;
	}

	/** SetColorIndex (Particles.cpp:69–73). */
	setColorIndex(c) {
		this.colorIdx = c;
		this.color = new Color();
	}

	setColor(c) {
		this.color = c;
	}

	setOwner(o) {
		this.owner = o;
	}

	getHeight() {
		return this.pos.y + this.pos.h;
	}

	/** AddNew (Particles.cpp:79–121) — true when no free slot remains. */
	addNew(point) {
		let st;
		switch (this.path) {
			case SP_PATH.EXPL:
				st = this.pos.h + (this.last_insert % 15);
				break;
			case SP_PATH.RAIN:
			case SP_PATH.FLIT:
				st = rollDice(3, 5, MAX_SPARK_PHASE) << 4;
				break;
			case SP_PATH.FOUNT:
				st = MAX_SPARK_PHASE + 2 * this.pos.h;
				break;
			case SP_PATH.FALL:
			default:
				st = (MAX_SPARK_PHASE + this.pos.h) << 4;
				break;
		}
		const place = (i) => {
			this.points[i].state = st;
			this.points[i].pos = new Point(point.x, point.y); // value copy
			this.last_insert = i;
		};
		let i = this.last_insert;
		while (i--) {
			if (this.points[i].state === -1) {
				place(i);
				return false;
			}
		}
		i = this.size;
		while (i-- !== this.last_insert) {
			if (this.points[i].state === -1) {
				place(i);
				return false;
			}
		}
		return true;
	}

	/** AddParticles (Particles.cpp:188–218). */
	addParticles(count) {
		let remaining = count; // local; upstream mutates the parameter
		while (remaining--) {
			const p = new Point(0, 0);
			switch (this.path) {
				case SP_PATH.EXPL:
					p.x =
						Math.trunc(this.pos.w / 2) +
						RAND(1, Math.trunc(this.pos.w / 2)) +
						Math.trunc(this.pos.w / 4);
					p.y = Math.trunc(this.pos.h / 2) + (this.last_insert & 7);
					break;
				case SP_PATH.RAIN:
				case SP_PATH.FLIT:
					p.x = RAND(1, this.pos.w);
					p.y = RAND(1, this.pos.h);
					break;
				case SP_PATH.FOUNT:
					p.x = RAND(1, Math.trunc(this.pos.w / 2)) + Math.trunc(this.pos.w / 4);
					p.y = RAND(1, Math.trunc(this.pos.h / 2));
					break;
				case SP_PATH.FALL:
				default:
					p.x = RAND(1, this.pos.w);
					p.y = RAND(1, Math.trunc(this.pos.h / 2));
					break;
			}
			if (this.addNew(p)) break;
		}
	}

	/** Update (Particles.cpp:220–329) — true if anything was drawn. */
	update() {
		let drawn = false;
		if (this.phase === P_EMPTY) return drawn;
		// emulate 30 FPS
		const time = this.getMilliseconds();
		if (time - this.lastUpdate < Math.trunc(1000 / 30)) return drawn;
		this.lastUpdate = time;

		if (this.timetolive && this.timetolive < this.game.gameTime) {
			// Game.gameTime
			this.spawn_type = SP_SPAWN.NONE;
			this.phase = P_FADE;
		}

		let grow;
		switch (this.spawn_type) {
			case SP_SPAWN.NONE:
				grow = 0;
				break;
			case SP_SPAWN.FULL:
				grow = this.size;
				this.spawn_type = SP_SPAWN.NONE;
				break;
			case SP_SPAWN.SOME:
			default:
				grow = Math.trunc(this.size / 10);
		}

		for (let i = 0; i < this.size; i++) {
			const pt = this.points[i];
			if (pt.state === -1) continue;
			drawn = true;
			if (!pt.state) grow++;
			pt.state--;
			switch (this.path) {
				case SP_PATH.FALL:
					pt.pos.y += 3 + ((i >> 2) & 3);
					pt.pos.y %= this.pos.h;
					break;
				case SP_PATH.RAIN:
					pt.pos.x += this.pos.w + (i & 1);
					pt.pos.x %= this.pos.w;
					pt.pos.y += 3 + ((i >> 2) & 3);
					pt.pos.y %= this.pos.h;
					break;
				case SP_PATH.FLIT:
					if (pt.state <= MAX_SPARK_PHASE << 4) break;
					pt.pos.x += RAND(1, 3) + this.pos.w - 2;
					pt.pos.x %= this.pos.w;
					pt.pos.y += (i & 3) + 1;
					break;
				case SP_PATH.EXPL:
					pt.pos.y += 1;
					break;
				case SP_PATH.FOUNT:
					if (pt.state <= MAX_SPARK_PHASE) break;
					if (pt.state < MAX_SPARK_PHASE + this.pos.h) {
						if ((pt.state & 7) === 7) pt.pos.x += (i & 3) - 1;
						pt.pos.y += 2;
					} else {
						if ((pt.state & 7) === 7) pt.pos.x += (i & 3) - 1;
						pt.pos.y -= 2;
					}
					break;
			}
		}
		if (this.phase === P_GROW) {
			this.addParticles(grow);
			drawn = true;
		}
		if (!drawn) this.phase = P_EMPTY;
		return drawn;
	}

	/** Draw (Particles.cpp:123–186). */
	draw(p) {
		const out = new Point(p.x, p.y);
		if (this.owner) {
			out.x -= this.pos.x;
			out.y -= this.pos.y;
		}
		let i = this.size;
		while (i--) {
			if (this.points[i].state === -1) continue;
			let state;
			switch (this.path) {
				case SP_PATH.FLIT:
				case SP_PATH.RAIN:
					state = this.points[i].state >> 4;
					break;
				default:
					state = this.points[i].state;
					break;
			}
			let length;
			if (state >= MAX_SPARK_PHASE) {
				const maxDropLength = 10;
				length = maxDropLength - Math.abs(state - MAX_SPARK_PHASE - maxDropLength);
				state = 0;
			} else {
				state = MAX_SPARK_PHASE - state - 1;
				length = 0;
			}
			let clr = this.color;
			if (!clr.packed()) clr = sparkcolors[this.colorIdx][state];
			const at = new Point(this.points[i].pos.x - out.x, this.points[i].pos.y - out.y);
			switch (this.type) {
				case SP_TYPE.BITMAP:
					if (this.fragments) {
						const anims = this.fragments.getAnimation(IE_ANI_CAST, clampToOrientation(i));
						if (!anims) break;
						const anim = anims[0];
						const nextFrame = anim.getFrame(anim.getCurrentFrameIndex());
						// Particles.cpp:167–172 — ApplyGlobalTint takes BOTH `clr` and `flags` as
						// out-params; the port returns `{ tint, flags }`, so the result must be
						// read back or the day/night tint never reaches spark fragments
						// (r1686 W10-FXA-6).
						let flags = BlitFlags.NONE;
						const applied = this.game?.applyGlobalTint?.(clr, flags);
						if (applied) {
							clr = applied.tint;
							flags = applied.flags;
						}
						this.videoDriver?.blitGameSpriteWithPalette(
							nextFrame,
							this.fragments.getPartPalette(0),
							at,
							flags,
							clr,
						);
					}
					break;
				case SP_TYPE.CIRCLE:
					this.videoDriver?.drawCircle(at, 2, clr);
					break;
				case SP_TYPE.LINE:
					if (length) {
						const y = length > 3 ? i & 1 : 0;
						this.videoDriver?.drawLine(at, new Point(at.x + y, at.y + length), clr);
					}
					break;
				case SP_TYPE.POINT:
				default:
					this.videoDriver?.drawPoint(at, clr);
					break;
			}
		}
	}
}

// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/Projectile.cpp core/Projectile.h
// Purpose: Projectile implementation for core engine behavior.
// Readiness: 80% (partial)
// Priority: wave 6
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of GemRB core/Projectile.h + the data-shape / geometry
// slice of Projectile.cpp (round 394, wave 6 — stage 1).
//
// A projectile: the .pro resource fields, the travel/extension data, and the
// cone/radius geometry used to select targets. Stage 1 covers the enums and
// flags (ProHeights, ProjectileState, PSF/PEF/PTF), ConeShape/TravelData/
// ProjectileExtension, the Projectile data shape, and the simple accessors /
// geometry (SetCaster, GetHeight, SetupZPos, PointInRadius, InCone, FailedIDS,
// SetGradient, StaticTint, Cleanup, ...).
//
// Stage 2 (deferred): Setup/Update/MoveTo/NextTarget (path), Draw, Payload,
// EndTravel, CreateAnimations, GetStartOffset, SetupWall. The ProjectileServer,
// Map (area) and game services are injected.

import { GA, IE } from "../includes/ie_stats.js";
import { distance, ScriptableType } from "./Core.js";
import { EffectQueue, matchIds } from "./EffectQueue.js";
import { ieStrRef } from "./ie_types.js";
import {
	getMathyOrientation,
	getOrient,
	MAX_ORIENT,
	Orient,
	orientedOffset,
} from "./Orientation.js";
import { Point } from "./Region.js";
import { Color } from "./RGBAColor.js";

// GA_BIGBAD (Actor.h:157).
const GA_BIGBAD = 131072;

/** ProHeights (Projectile.h:14–20). */
export const ProHeights = Object.freeze({
	None: 0,
	Flying: 50,
	Normal: 0x23,
	Dragon: 0x90,
	Background: 50,
});

/** ProjectileState (Projectile.h:22–31). */
export const ProjectileState = Object.freeze({
	NEW: 0,
	TRAVELLING: 1,
	AWAITING_TRIGGER: 2,
	HIT: 3,
	EXPLODING: 4,
	EXPLODING_AGAIN: 5,
	BURNING_DOWN: 6,
	EXPIRED: 7,
});

/** PSF_* spark flags (Projectile.h:55–61). */
export const PSF = Object.freeze({
	SPARKS: 1,
	FLYING: 2,
	LOOPING: 4,
	LOOPING2: 8,
	IGNORE_CENTER: 16,
	BACKGROUND: 32,
	SOUND2: 0x80000000,
});

/** PEF_* extension flags (Projectile.h:63–94). */
export const PEF = Object.freeze({
	BOUNCE: 1,
	CONTINUE: 2,
	FREEZE: 4,
	NO_TRAVEL: 8,
	TRAIL: 16,
	CURVE: 32,
	RANDOM: 64,
	PILLAR: 128,
	HALFTRANS: 256,
	TINT: 512,
	ITERATION: 1024,
	DEFSPELL: 2048,
	FALLING: 4096,
	INCOMING: 8192,
	LINE: 16384,
	WALL: 32768,
	BACKGROUND: 0x10000,
	POP: 0x20000,
	UNPOP: 0x40000,
	FADE: 0x80000,
	TEXT: 0x100000,
	WANDERING: 0x200000,
	CYCLE: 0x400000,
	RGB: 0x800000,
	NOTIDS: 0x2000000,
	NOTIDS2: 0x4000000,
	BOTH: 0x8000000,
	DELAY: 0x10000000,
});

/** TravelData::PTF_* travel flags (Projectile.h:160–176). */
export const PTF = Object.freeze({
	COLOUR: 1,
	SMOKE: 2,
	TINT: 8,
	SHADOW: 32,
	LIGHT: 64,
	TRANS: 128,
	BRIGHTEN: 256,
	BLEND: 512,
	TRANS_BLEND: 128 | 512,
	TIMELESS: 0x4000,
});

/** ConeShape (Projectile.h:147–152). */
export class ConeShape {
	constructor() {
		this.minDeg = 0;
		this.maxDeg = 0;
		this.degOffset = 0;
	}

	/** SetupCone (Projectile.cpp:1104–1119). */
	setupCone(width, orientation) {
		const saneOrientation = getMathyOrientation(orientation);
		this.minDeg = Math.trunc((saneOrientation * (720 / MAX_ORIENT) - width) / 2);
		if (this.minDeg < 0) {
			this.degOffset = -this.minDeg;
		} else if (this.minDeg + width > 360) {
			this.degOffset = -(this.minDeg - 360 + width);
		}
		this.minDeg += this.degOffset;
		this.maxDeg = this.minDeg + width;
	}
}

/** TravelData (Projectile.h:156–177). */
export class TravelData {
	constructor() {
		this.flags = 0;
		this.anim = [];
		this.VVC = "";
		this.trailBAM = ["", "", ""];
		this.trailSpeed = [0, 0, 0];
		this.sound = null;
	}
}

/** ProjectileExtension (Projectile.h:179–203). */
export class ProjectileExtension {
	constructor() {
		this.AFlags = 0;
		this.TriggerRadius = 0;
		this.ExplosionRadius = 0;
		this.SoundRes = "";
		this.Delay = 0;
		this.FragAnimID = 0;
		this.FragProjIdx = 0;
		this.ExplosionCount = 0;
		this.ExplType = 0;
		this.ExplColor = 0;
		this.ExplProjIdx = 0;
		this.VVCRes = "";
		this.ConeWidth = 0;
		this.APFlags = 0;
		this.Spread = "";
		this.Secondary = "";
		this.AreaSound = "";
		this.DiceCount = 0;
		this.DiceSize = 0;
		this.tileCoord = new Point(0, 0);
		this.wall = null;
	}
}

/** Projectile (Projectile.h:205–458). */
export class Projectile {
	constructor(options = {}) {
		this.server = options.server ?? null; // Projectile.cpp:38 (injected)
		this.area = options.area ?? null;

		// public .pro fields (Projectile.h:227–262)
		this.Speed = 20;
		this.SFlags = PSF.FLYING;
		this.FiringSound = "";
		this.ArrivalSound = "";
		this.SparkColor = 0;
		this.ExtFlags = 0;
		this.StrRef = ieStrRef.INVALID;
		this.RGB = new Color();
		this.ColorSpeed = 0;
		this.Shake = 0;
		this.IDSType = 0;
		this.IDSValue = 0;
		this.IDSType2 = 0;
		this.IDSValue2 = 0;
		this.failureSpell = "";
		this.successSpell = "";
		this.travelData = new TravelData();
		this.BAMRes1 = "";
		this.BAMRes2 = "";
		this.Seq1 = 0;
		this.Seq2 = 0;
		this.LightX = 0;
		this.LightY = 0;
		this.LightZ = 0;
		this.PaletteRes = "";
		this.Gradients = [0, 0, 0, 0, 0, 0, 0];
		this.SmokeSpeed = 0;
		this.SmokeGrad = [0, 0, 0, 0, 0, 0, 0];
		this.Aim = 0;
		this.SmokeAnimID = 0;
		this.Range = 0;
		this.Extension = null;
		this.palette = null;
		this.form = 0;

		// private state (Projectile.h:264–303)
		this.smokebam = "";
		this.timeStartStep = 0;
		this.Orientation = Orient.S;
		this.NewOrientation = Orient.S;
		this.path = null;
		this.Pos = new Point(-1, -1);
		this.ZPos = 0;
		this.Destination = new Point(-1, -1);
		this.Origin = new Point(0, 0);
		this.Caster = 0;
		this.Level = 0;
		this.Target = 0;
		this.FakeTarget = 0;
		this.lineTargets = new Map();
		this.state = ProjectileState.NEW;
		this.projectileName = "";
		this.type = 0;
		this.extensionDelay = 0;
		this.extensionExplosionCount = 0;
		this.extensionTargetCount = 0;
		this.tint = new Color();
		this.shadowAnim = [];
		this.light = null;
		this.effects = new EffectQueue();
		this.children = [];
		this.childLocations = [];
		this.pathcounter = 0x7fff;
		this.bend = 0;
		this.drawSpark = 0;
		this.duration = 0;

		// Projectile.cpp:41–42
		this.travelData.anim = new Array(MAX_ORIENT).fill(null);
		this.shadowAnim = new Array(MAX_ORIENT).fill(null);
	}

	/** SetCaster (Projectile.cpp:794–798). */
	setCaster(caster, level) {
		this.Caster = caster;
		this.Level = level;
	}

	/** GetCaster (Projectile.cpp:800–803). */
	getCaster() {
		return this.Caster;
	}

	/** SetState (Projectile.h:311). */
	setState(newState) {
		this.state = newState;
	}

	/** GetPos (Projectile.h:316). */
	getPos() {
		return this.Pos;
	}

	/** GetZPos (Projectile.cpp:2024–2027). */
	getZPos() {
		return this.ZPos;
	}

	/** GetDestination (Projectile.h:318). */
	getDestination() {
		return this.Destination;
	}

	/** GetName (Projectile.h:319). */
	getName() {
		return this.projectileName;
	}

	/** GetType (Projectile.h:320). */
	getType() {
		return this.type;
	}

	/** GetEffects (Projectile.h:323–331). */
	getEffects() {
		return this.effects;
	}

	/** SetEffects (Projectile.h:356–359). */
	setEffects(fx) {
		this.effects = fx;
	}

	/** GetOrientation (Projectile.h:333–336). */
	getOrientation() {
		return this.Orientation;
	}

	/** GetHeight (Projectile.h:338–349). */
	getHeight() {
		if (this.SFlags & PSF.BACKGROUND) return 0;
		if (this.ExtFlags & PEF.BACKGROUND) return this.Pos.y - ProHeights.Background;
		return this.Pos.y + this.ZPos;
	}

	/** SetOrientation (Projectile.h:361–368). */
	setOrientation(value, slow) {
		this.NewOrientation = value;
		if (!slow) this.Orientation = this.NewOrientation;
	}

	/** SetDelay (Projectile.cpp:382–386). */
	setDelay(delay) {
		this.extensionDelay = delay;
		this.ExtFlags |= PEF.FREEZE;
	}

	/** SetupZPos (Projectile.cpp:2029–2042). */
	setupZPos() {
		const act = this.area?.getActorByGlobalID?.(this.Caster);
		if (act) {
			this.ZPos = ProHeights.Normal;
			if (act.validTarget(GA_BIGBAD)) this.ZPos = ProHeights.Dragon;
		}
		if (this.ZPos !== ProHeights.Dragon && this.SFlags & PSF.FLYING) {
			this.ZPos = ProHeights.Flying;
		}
	}

	/** SetIdentifiers (Projectile.cpp:2044–2048). */
	setIdentifiers(resref, idx) {
		this.projectileName = resref;
		this.type = idx;
	}

	/** PointInRadius (Projectile.cpp:2050–2066). */
	pointInRadius(p) {
		const samePos = p.x === this.Pos.x && p.y === this.Pos.y;
		switch (this.state) {
			case ProjectileState.NEW:
			case ProjectileState.EXPIRED:
				return false;
			case ProjectileState.TRAVELLING:
				return samePos;
			default:
				if (samePos) return true;
				if (!this.Extension) return false;
				if (distance(p, this.Pos) < this.Extension.ExplosionRadius) return true;
		}
		return false;
	}

	/** InCone (Projectile.cpp:1121–1147). */
	inCone(actor, cone) {
		if (this.Caster === actor.globalId) return false; // never affects the caster
		const xDiff = actor.Pos.x - this.Pos.x;
		const yDiff = this.Pos.y - actor.Pos.y;
		let deg;
		if (yDiff) {
			deg = Math.trunc((Math.atan2(yDiff, xDiff) * 180) / Math.PI);
			deg = ((deg % 360) + 360 + cone.degOffset) % 360;
		} else if (xDiff < 0) {
			deg = 180;
		} else {
			deg = 0;
		}
		if (cone.minDeg > deg || cone.maxDeg < deg) return false;
		return true;
	}

	/** FailedIDS (Projectile.cpp:388–410). */
	failedIDS(target) {
		let fail = !matchIds(target, this.IDSType, this.IDSValue);
		if (this.ExtFlags & PEF.NOTIDS) fail = !fail;
		if (this.ExtFlags & PEF.BOTH) {
			if (!fail) {
				fail = !matchIds(target, this.IDSType2, this.IDSValue2);
				if (this.ExtFlags & PEF.NOTIDS2) fail = !fail;
			}
		} else if (fail && this.IDSType2) {
			fail = !matchIds(target, this.IDSType2, this.IDSValue2);
			if (this.ExtFlags & PEF.NOTIDS2) fail = !fail;
		}
		return fail;
	}

	/** IsWaitingForTrigger (Projectile.cpp:2085–2088). */
	isWaitingForTrigger() {
		return this.state === ProjectileState.AWAITING_TRIGGER;
	}

	/** Cleanup (Projectile.cpp:2090–2096). */
	cleanup() {
		this.effects = new EffectQueue();
		this.state = ProjectileState.EXPIRED;
	}

	/** SetGradient (Projectile.cpp:2068–2076). */
	setGradient(gradient, tinted) {
		this.Gradients.fill(gradient);
		if (tinted) this.ExtFlags |= PEF.TINT;
		else this.travelData.flags |= PTF.COLOUR;
	}

	/** StaticTint (Projectile.cpp:2078–2083). */
	staticTint(newtint) {
		this.tint = newtint;
		this.travelData.flags &= ~PTF.TINT >>> 0;
	}

	/** CalculateExplosionCount (Projectile.cpp:615–631). */
	calculateExplosionCount() {
		let count = 0;
		const act = this.area?.getActorByGlobalID?.(this.Caster);
		if (act) {
			if (this.Extension.AFlags & PAF.LEV_MAGE) count = act.getMageLevel();
			else if (this.Extension.AFlags & PAF.LEV_CLERIC) count = act.getClericLevel();
		}
		if (!count) count = Math.max(1, this.Extension.ExplosionCount);
		return count;
	}

	/** GetTravelPos (Projectile.cpp:1824–1829). */
	getTravelPos(face) {
		return this.travelData.anim[face] ? this.travelData.anim[face].getCurrentFrameIndex() : 0;
	}

	/** GetShadowPos (Projectile.cpp:1831–1836). */
	getShadowPos(face) {
		return this.shadowAnim[face] ? this.shadowAnim[face].getCurrentFrameIndex() : 0;
	}

	/** SetFrames (Projectile.cpp:1838–1845). */
	setFrames(face, frame1, frame2) {
		if (this.travelData.anim[face]) this.travelData.anim[face].setFrame(frame1);
		if (this.shadowAnim[face]) this.shadowAnim[face].setFrame(frame2);
	}

	/** IsStillIntact (Projectile.cpp:1358–1361). */
	isStillIntact() {
		return this.state !== ProjectileState.EXPIRED;
	}

	/** HasBeenHitRecently (Projectile.cpp:1018–1032). */
	hasBeenHitRecently(targetID, time) {
		if (!(this.ExtFlags & (PEF.LINE | PEF.WALL))) return false; // not relevant
		const targeted = this.lineTargets.get(targetID);
		if (targeted === undefined) return false; // not hit
		let threshold = targeted + this.Extension.Delay;
		if (this.ExtFlags & PEF.LINE) threshold -= Math.floor(this.Extension.Delay / 2);
		return threshold > time;
	}

	/** NextTarget (Projectile.cpp:805–833) — (re)plan the travel path. */
	nextTarget(p) {
		this.path = null; // path.Clear()
		this.Destination = p;
		if (!this.Speed) {
			this.Pos = this.Destination;
			return;
		}
		this.NewOrientation = this.Orientation = getOrient(this.Pos, this.Destination);
		let fakeDestination = { x: this.Destination.x, y: this.Destination.y };
		if (this.ExtFlags & PEF.NO_TRAVEL) {
			this.Target = 0;
			this.Destination = this.Pos;
			return;
		} else if (this.ExtFlags & PEF.LINE && !this.Extension) {
			// reduce distance by ~a bam width for single-target scorchers.
			const offset = orientedOffset(this.Orientation, 48);
			fakeDestination = { x: fakeDestination.x - offset.x, y: fakeDestination.y - offset.y };
		}
		const flags = this.ExtFlags & PEF.BOUNCE ? 2 : 1; // GL_REBOUND : GL_PASS
		const stepping = this.ExtFlags & PEF.LINE ? this.Speed : 1;
		this.path =
			this.area?.getLinePath?.(this.Pos, fakeDestination, stepping, this.Orientation, flags) ??
			null;
	}

	/** SetTarget (Projectile.cpp:835–891) — Point or global-ID overload. The
	 * PEF_CONTINUE range projection and line-source reorientation are deferred. */
	setTarget(tar, fake = false) {
		if (typeof tar === "object") {
			this.Target = 0;
			this.nextTarget(tar);
			return;
		}
		if (fake) {
			this.Target = 0;
			this.FakeTarget = tar;
			return;
		}
		this.Target = tar;
		const target = this.area?.getActorByGlobalID?.(tar);
		if (!target) {
			this.state = ProjectileState.EXPIRED;
			return;
		}
		// replan the path in case the target moved.
		if (target.Pos.x !== this.Destination.x || target.Pos.y !== this.Destination.y) {
			this.nextTarget(target.Pos);
		}
	}

	/** StopSound (Projectile.cpp:528–533) — host audio seam. */
	stopSound() {}

	/** UpdateSound (Projectile.cpp:535–553) — host audio seam. */
	updateSound() {}

	/** ApplyDefault (Projectile.cpp:518–526) — default spell on miss, later stage. */
	applyDefault() {}

	/** Payload (Projectile.cpp:411–493) — effect application, later stage. */
	payload() {}

	/** EndTravel (Projectile.cpp:633–648). */
	endTravel() {
		this.stopSound();
		this.updateSound();
		if (!this.Extension) return ProjectileState.EXPIRED;
		// explosion only when triggered.
		if (this.Extension.AFlags & PAF.TRIGGER) return ProjectileState.AWAITING_TRIGGER;
		return ProjectileState.EXPLODING;
	}

	/** GetNextTravelState (Projectile.cpp:555–613). */
	getNextTravelState() {
		if (this.Target) {
			const target = this.area?.getActorByGlobalID?.(this.Target);
			if (!target) return ProjectileState.EXPIRED;
		}
		if (
			this.state === ProjectileState.TRAVELLING &&
			this.ExtFlags & PEF.DELAY &&
			this.extensionDelay
		) {
			this.extensionDelay--;
			this.updateSound();
			return this.state;
		}
		// reached target, explodes now.
		if (this.Extension) return this.endTravel();
		// no-effect projectiles (missed arrows); Payload may redirect.
		if (this.state === ProjectileState.TRAVELLING) {
			if (this.ExtFlags & PEF.DEFSPELL) this.applyDefault();
			if (this.ArrivalSound !== "") this.stopSound();
			this.payload();
			return ProjectileState.HIT;
		}
		// freeze on target (child projectiles).
		if (this.ExtFlags & PEF.FREEZE && this.extensionDelay) {
			if (this.extensionDelay > 0) {
				this.extensionDelay--;
				this.updateSound();
			}
			return this.state;
		}
		if (this.state === ProjectileState.HIT && this.extensionDelay) {
			this.extensionDelay--;
			return this.state;
		}
		if (this.ExtFlags & PEF.FADE) {
			this.travelData.flags &= ~PTF.TINT; // turn off area tint
			this.tint.a--;
			if (this.tint.a > 0) return this.state;
		}
		return this.endTravel();
	}

	/** CalculateTargetFlag (Projectile.cpp:908–966) — the GA target-selection mask. */
	calculateTargetFlag() {
		let flags = GA.NO_DEAD | GA.NO_UNSCHEDULED;
		let checkingEA = false;
		if (this.Extension) {
			if (this.Extension.AFlags & PAF.NO_WALL) flags |= GA.NO_LOS;
			// projectiles don't affect dead/inanimate normally.
			if (this.Extension.AFlags & PAF.INANIMATE) flags &= ~GA.NO_DEAD;
			switch (this.Extension.AFlags & PAF.TARGET) {
				case PAF.ENEMY:
					flags |= GA.NO_NEUTRAL | GA.NO_ALLY;
					break;
				case PAF.PARTY: // doesn't exist in IE
					flags |= GA.NO_ENEMY;
					break;
				case PAF.TARGET:
					flags |= GA.NO_NEUTRAL | GA.NO_ENEMY;
					break;
				default:
					return flags;
			}
			if (this.Extension.AFlags & PAF.TARGET) checkingEA = true;
			// the only way to affect neutrals and enemies.
			if (this.Extension.APFlags & APF_INVERT_TARGET) flags ^= GA.NO_ALLY | GA.NO_ENEMY;
		}
		const caster = this.area?.getScriptableByGlobalID?.(this.Caster);
		const act = caster && caster.Type === ScriptableType.ST_ACTOR ? caster : null;
		if (caster && (!checkingEA || (act && act.getStat(IE.IE_EA) < IE.EA_GOODCUTOFF))) return flags;
		// iwd2 ar6050 has doors casting chain lightning; doors have no enemies.
		if (caster && caster.Type === ScriptableType.ST_DOOR && checkingEA) return flags;
		// make everyone an enemy of neutrals.
		if (
			act &&
			checkingEA &&
			act.getStat(IE.IE_EA) > IE.EA_GOODCUTOFF &&
			act.getStat(IE.IE_EA) < IE.EA_EVILCUTOFF
		) {
			if ((this.Extension.AFlags & PAF.TARGET) === PAF.ENEMY)
				return GA.NO_NEUTRAL | (flags & GA.NO_LOS);
			if ((this.Extension.AFlags & PAF.TARGET) === PAF.TARGET)
				return GA.NO_ALLY | GA.NO_ENEMY | (flags & GA.NO_LOS);
		}
		return flags ^ (GA.NO_ALLY | GA.NO_ENEMY);
	}

	/** CheckTrigger (Projectile.cpp:969–1009) — explode when actors overlap. */
	checkTrigger(radius) {
		if (this.state === ProjectileState.AWAITING_TRIGGER) {
			// explode only if the trigger animation passed a hardcoded sequence.
			if (this.Extension.AFlags & PAF.TRIGGER_D && this.travelData.anim[this.Orientation]) {
				const anim = this.travelData.anim[this.Orientation].getCurrentFrameIndex();
				if (anim < 30) return this.state;
			}
		}
		// walls effectively use only half the radius.
		const r = this.ExtFlags & PEF.WALL ? radius : Math.floor(radius / 16);
		const actors = this.area?.getAllActorsInRadius?.(this.Pos, this.calculateTargetFlag(), r) ?? [];
		let overlap = false;
		if (this.ExtFlags & PEF.WALL) {
			for (const actor of actors) {
				if (this.Extension.wall.pointIn(actor.Pos)) {
					overlap = true;
					break;
				}
			}
		} else {
			overlap = actors.length > 0;
		}
		if (overlap) {
			if (this.state === ProjectileState.AWAITING_TRIGGER) {
				this.extensionDelay = this.ExtFlags & PEF.WALL ? 5 : this.Extension.Delay;
				return ProjectileState.EXPLODING;
			}
		} else if (this.state === ProjectileState.EXPLODING && this.Extension.AFlags & PAF.DELAYED) {
			// the explosion is revoked.
			return ProjectileState.AWAITING_TRIGGER;
		}
		return this.state;
	}

	/** GetStartOffset (Projectile.cpp:2193) — casting-glow offset, host seam. */
	getStartOffset(_actor) {
		return new Point(0, 0);
	}

	/** MoveTo (Projectile.cpp:893–906). */
	moveTo(map, des) {
		this.area = map;
		this.Origin = des;
		this.Pos = des;
		// start at the casting glow offset; iterators skip it (each iteration
		// spawns the next, so the offset would apply several times).
		if (this.Caster > 0 && !(this.ExtFlags & PEF.ITERATION)) {
			const off = this.getStartOffset(this.area?.getActorByGlobalID?.(this.Caster));
			this.Pos = new Point(this.Pos.x + off.x, this.Pos.y + off.y);
		}
		this.Destination = des;
	}

	/** Setup (Projectile.cpp:215) — animation/path setup, later stage. */
	setup() {}

	/** DoStep (Projectile.cpp:681) — travel stepping, later stage. */
	doStep() {
		return this.state;
	}

	/** LineTarget (Projectile.cpp:1034) — line AoE targeting, later stage. */
	lineTarget() {}

	/** SpawnFragments/SpawnFragment (Projectile.cpp) — fragment projectiles, later stage. */
	spawnFragments() {}

	/** SpawnChildren (Projectile.cpp) — spread child projectiles, later stage. */
	spawnChildren() {}

	/** InitExplodingPhase1 (Projectile.cpp) — explosion VVC, host raster seam. */
	initExplodingPhase1() {}

	/** GetNextExplosionState (Projectile.cpp:1363–1430) — explosion sequencing. */
	getNextExplosionState(ctx = {}) {
		if (!this.Extension) return ProjectileState.EXPIRED;
		this.stopSound();
		this.updateChildren();
		// delay explosion; it can even be revoked with PAF_DELAYED (skull trap).
		if (this.extensionDelay) {
			this.extensionDelay--;
			// scorchers hit at the start then have a delayed hit at the end.
			if (this.ExtFlags & PEF.LINE && (ctx.getGameTime?.() ?? 0) % 5 === 0) this.lineTarget();
			return this.state;
		}
		// 0 and 1 have the same effect (1 explosion).
		if (this.extensionExplosionCount) this.extensionExplosionCount--;
		// line targets are actors between source and destination.
		if (this.ExtFlags & PEF.LINE) {
			if (this.Target) this.setTarget(this.Target, false);
			this.lineTarget();
		}
		if (this.Extension.FragProjIdx) this.spawnFragments();
		// the explosion center is based on the hardcoded explosion type (areapro.2da).
		let nextState = this.state;
		if (this.state === ProjectileState.EXPLODING) {
			if (!(this.ExtFlags & PEF.WALL)) this.initExplodingPhase1(); // walls init immediately
			nextState = ProjectileState.EXPLODING_AGAIN;
		} else {
			ctx.playAreaSound?.(this.Extension.AreaSound, this.Pos);
		}
		if (this.Extension.Spread) this.spawnChildren();
		if (this.ExtFlags & PEF.WALL) {
			this.extensionDelay = 5; // check more often; limiting is per-actor
			if (this.duration < (ctx.getGameTime?.() ?? 0)) nextState = ProjectileState.BURNING_DOWN;
		} else if (this.extensionExplosionCount) {
			this.extensionDelay = this.Extension.Delay;
		} else {
			nextState = ProjectileState.BURNING_DOWN;
		}
		return nextState;
	}

	/** UpdateChildren (Projectile.cpp:1345–1356). */
	updateChildren() {
		this.children = this.children.filter((c) => {
			c.update();
			return c.isStillIntact();
		});
	}

	/** Update (Projectile.cpp:1303–1343) — the per-tick state machine. */
	update(ctx = {}) {
		if (this.state === ProjectileState.EXPIRED) return;
		if (this.state === ProjectileState.NEW) {
			this.setup();
			this.state = ProjectileState.TRAVELLING;
			return;
		}
		if (ctx.isFreezed?.()) return;
		const game = ctx.getGame?.();
		if (game?.isTimestopActive?.() && !(this.travelData.flags & PTF.TIMELESS)) return;
		// recreate path if the target has moved.
		if (this.Target) this.setTarget(this.Target, false);
		switch (this.state) {
			case ProjectileState.TRAVELLING:
			case ProjectileState.HIT:
				this.state = this.doStep();
				break;
			case ProjectileState.AWAITING_TRIGGER:
				this.state = this.checkTrigger(this.Extension.TriggerRadius);
				break;
			case ProjectileState.EXPLODING:
			case ProjectileState.EXPLODING_AGAIN:
				this.state = this.checkTrigger(this.Extension.TriggerRadius);
				// may have been revoked.
				if (
					this.state === ProjectileState.EXPLODING ||
					this.state === ProjectileState.EXPLODING_AGAIN
				) {
					this.state = this.getNextExplosionState(ctx);
				}
				break;
			case ProjectileState.BURNING_DOWN:
				this.updateChildren();
				if (this.children.length === 0) this.state = ProjectileState.EXPIRED;
				break;
			default:
				break;
		}
	}

	/** AddTrail (Projectile.cpp) — STUB, not yet ported. */
	addTrail(bAM, pal) {
		console.warn("not implemented: Projectile.AddTrail");
		return 0;
	}

	/** BendPosition (Projectile.cpp) — STUB, not yet ported. */
	bendPosition(pos) {
		console.warn("not implemented: Projectile.BendPosition");
	}

	/** CreateAnimations (Projectile.cpp) — STUB, not yet ported. */
	createAnimations(bam, seq) {
		console.warn("not implemented: Projectile.CreateAnimations");
		return 0;
	}

	/** CreateCompositeAnimation (Projectile.cpp) — STUB, not yet ported. */
	createCompositeAnimation(af, seq) {
		console.warn("not implemented: Projectile.CreateCompositeAnimation");
		return 0;
	}

	/** CreateIteration (Projectile.cpp) — STUB, not yet ported. */
	createIteration() {
		console.warn("not implemented: Projectile.CreateIteration");
	}

	/** CreateOrientedAnimations (Projectile.cpp) — STUB, not yet ported. */
	createOrientedAnimations(af, seq) {
		console.warn("not implemented: Projectile.CreateOrientedAnimations");
		return 0;
	}

	/** Draw (Projectile.cpp) — STUB, not yet ported. */
	draw(spr, p, flags, overrideTint) {
		console.warn("not implemented: Projectile.Draw");
	}

	/** DrawChildren (Projectile.cpp) — STUB, not yet ported. */
	drawChildren(vp, flags) {
		console.warn("not implemented: Projectile.DrawChildren");
	}

	/** DrawExplosion (Projectile.cpp) — STUB, not yet ported. */
	drawExplosion(vp, flags) {
		console.warn("not implemented: Projectile.DrawExplosion");
	}

	/** DrawLine (Projectile.cpp) — STUB, not yet ported. */
	drawLine(vp, face, flag) {
		console.warn("not implemented: Projectile.DrawLine");
	}

	/** DrawPopping (Projectile.cpp) — STUB, not yet ported. */
	drawPopping(face, pos, flags, popTint) {
		console.warn("not implemented: Projectile.DrawPopping");
	}

	/** DrawTravel (Projectile.cpp) — STUB, not yet ported. */
	drawTravel(viewport, flags) {
		console.warn("not implemented: Projectile.DrawTravel");
	}

	/** DrawingRegion (Projectile.cpp) — STUB, not yet ported. */
	drawingRegion(viewPort) {
		console.warn("not implemented: Projectile.DrawingRegion");
		return 0;
	}

	/** GetPaletteCopy (Projectile.cpp) — STUB, not yet ported. */
	getPaletteCopy(anims, pal) {
		console.warn("not implemented: Projectile.GetPaletteCopy");
	}

	/** GetSmokeAnim (Projectile.cpp) — STUB, not yet ported. */
	getSmokeAnim() {
		console.warn("not implemented: Projectile.GetSmokeAnim");
	}

	/** GetTarget (Projectile.cpp) — STUB, not yet ported. */
	getTarget() {
		console.warn("not implemented: Projectile.GetTarget");
		return null;
	}

	/** ProcessEffects (Projectile.cpp) — STUB, not yet ported. */
	processEffects(projQueue, owner, target, apply) {
		console.warn("not implemented: Projectile.ProcessEffects");
	}

	/** SecondaryTarget (Projectile.cpp) — STUB, not yet ported. */
	secondaryTarget() {
		console.warn("not implemented: Projectile.SecondaryTarget");
	}

	/** SetEffectsCopy (Projectile.cpp) — STUB, not yet ported. */
	setEffectsCopy(eq, source) {
		console.warn("not implemented: Projectile.SetEffectsCopy");
	}

	/** SetupPalette (Projectile.cpp) — STUB, not yet ported. */
	setupPalette(anim, pal, gradients) {
		console.warn("not implemented: Projectile.SetupPalette");
	}

	/** SetupWall (Projectile.cpp) — STUB, not yet ported. */
	setupWall() {
		console.warn("not implemented: Projectile.SetupWall");
	}

	/** SpawnChild (Projectile.cpp) — STUB, not yet ported. */
	spawnChild(idx, firstExplosion, offset) {
		console.warn("not implemented: Projectile.SpawnChild");
	}

	/** SpawnFragment (Projectile.cpp) — STUB, not yet ported. */
	spawnFragment(dest) {
		console.warn("not implemented: Projectile.SpawnFragment");
	}
}

/** PAF — projectile area flags (Projectile.h:98–113). */
export const PAF = Object.freeze({
	VISIBLE: 1,
	INANIMATE: 2,
	TRIGGER: 4,
	DELAYED: 8,
	SECONDARY: 16,
	FRAGMENT: 32,
	ENEMY: 64,
	PARTY: 128,
	TARGET: 64 | 128,
	LEV_MAGE: 256,
	LEV_CLERIC: 512,
	CONE: 2048,
	DELAY: 0x4000,
	NO_WALL: 0x1000,
	TRIGGER_D: 0x2000,
});

// APF_INVERT_TARGET (Projectile.h:142).
const APF_INVERT_TARGET = 2048;

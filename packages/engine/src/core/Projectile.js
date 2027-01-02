// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/Projectile.cpp core/Projectile.h
// Purpose: Projectile implementation for core engine behavior.
// Readiness: 99% (partial)
// Priority: wave 6
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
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
// Stage 2 landed: Setup/Update/DoStep/MoveTo/NextTarget (path travel), Payload,
// EndTravel/GetNextTravelState, CheckTrigger/GetNextExplosionState. Draw and the
// animation/light/trail limbs are host raster seams (rule 5). The ProjectileServer,
// Map (area) and game services are injected. Delivery is driven by GlobalTimer.update
// → Map.updateProjectiles (GlobalTimer.cpp:171–172), pinned by spell-cast-delivery.test.js.

import { Animation, AnimationFlags } from "@gemrb-js/formats/core/Animation.js";
import { FX_TARGET } from "@gemrb-js/formats/core/Effect.js";
import { angleFromPoints } from "@gemrb-js/formats/core/Geometry.js";
import { GFFlags } from "@gemrb-js/formats/core/globals.js";
import { ieStrRef } from "@gemrb-js/formats/core/ie_types.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { error, log } from "@gemrb-js/formats/core/Logging/Logging.js";
import {
	flipOrientation,
	getMathyOrientation,
	getNextFace,
	getOrient,
	MAX_ORIENT,
	Orient,
	orientedOffset,
	SixteenToFive2,
	SixteenToNine,
} from "@gemrb-js/formats/core/Orientation.js";
import { RGBModifier } from "@gemrb-js/formats/core/Palette.js";
import { GemPolygon } from "@gemrb-js/formats/core/Polygon.js";
import { Point, Region, Size } from "@gemrb-js/formats/core/Region.js";
import { Color } from "@gemrb-js/formats/core/RGBAColor.js";
import { roll as coreRoll, RAND, RandomFlip } from "@gemrb-js/formats/core/RNG.js";
import { BlitFlags } from "@gemrb-js/formats/core/Sprite2D.js";
import { STRING_FLAGS } from "@gemrb-js/formats/core/StringMgr.js";
import { GA, IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { SClassID } from "@gemrb-js/formats/includes/SClassID.js";
import { gameProfile } from "../games/index.js";
import { setupPaperdollColours } from "./CharAnimations.js";
import { distance, feet2Pixels, personalLineDistance, ScriptableType } from "./Core.js";
import { GUIColors } from "./DisplayMessage.js";
import { EffectQueue, matchIds } from "./EffectQueue.js";
import { EventMgr } from "./GUI/EventMgr.js"; // Projectile.cpp:2176 — TouchInputEnabled static
import { createLight } from "./Light.js";
import { Scriptable } from "./Scriptable/Scriptable.js";
import { IE_VVC, P_HOLD } from "./ScriptedAnimation.js";
import { VideoDriver } from "./Video/Video.js";

/** r1686 W10-FXA-13 — report the substitute clock once, not per step. */
let missingTimeSeamReported = false;

/**
 * `core->Time.Ticks2Ms(1)` — 1000/defaultTicksPerSec of the running game
 * (Projectile.cpp:741). r1686 W10-FXA-13: a missing time seam silently became the
 * literal 66 (= 1000/15, the BG tick rate) with no report (rule 12/15); it now
 * derives from the seam's own tick rate and says so once.
 * @param {{ticks2Ms?: (n: number) => number, defaultTicksPerSec?: number}} [time]
 * @returns {number}
 */
export function ticksToMs(time) {
	const ms = time?.ticks2Ms?.(1);
	if (ms !== undefined) return ms;
	const tps = time?.defaultTicksPerSec ?? 15;
	if (!missingTimeSeamReported) {
		missingTimeSeamReported = true;
		log(
			LogLevel.WARNING,
			"Projectile",
			"time.ticks2Ms seam missing — Ticks2Ms(1) falls back to 1000/defaultTicksPerSec ({} ms at tps {})",
			1000 / tps,
			tps,
		);
	}
	return Math.trunc(1000 / tps);
}

const PALSIZE = 32; // Projectile.cpp:29 constexpr uint8_t PALSIZE
const SFX_CHANNEL_MISSILE = 19; // AudioSettings.h:14–35 SFXChannel::Missile

/** EffectQueue copy construction (Projectile.cpp:1035–1105,1012–1016) — the
 * implicit copy copies each Effect by value (queue_t + Owner, EffectQueue.h:224–240);
 * JS mirrors that with Effect.clone(). — verified, unit-tested (projectile-verify.test.js). */
export function copyEffectQueue(eq) {
	const copy = new EffectQueue(eq.services);
	copy.effects = eq.effects.map((fx) => fx.clone());
	copy.Owner = eq.Owner;
	return copy;
}

/** GameTime (Projectile.cpp:1048,1708,1734) — core->GetGame()->GameTime behind
 * the DI seams; 0 when no game is wired. — verified, unit-tested (projectile-verify.test.js). */
export function projectileGameTime(services = {}) {
	return (
		services.getGameTime?.() ??
		services.getGame?.()?.gameTime ??
		services.getGame?.()?.GameTime ??
		0
	);
}

// GA_BIGBAD (Actor.h:157).
const GA_BIGBAD = 131072;

/**
 * GetCastingOffset (Projectile.cpp:2099–2150) — hardcoded casting-glow offset for
 * huge (GA_BIGBAD) monsters, mirrored across the N–S axis for the east half.
 * — verified, unit-tested (projectile-verify.test.js).
 */
export function getCastingOffset(actor) {
	const offset = new Point(0, 0);
	if (!actor) return offset;
	if (!actor.validTarget(GA_BIGBAD)) return offset;
	let direction = actor.getOrientation();
	const origDirection = direction;
	if (direction > Orient.N) direction = flipOrientation(direction);
	switch (direction) {
		case Orient.S:
			offset.x = 0xc;
			offset.y = 0xa3;
			break;
		case Orient.SSW:
			offset.x = -0x60;
			offset.y = 0x97;
			break;
		case Orient.SW:
			offset.x = -0xb4;
			offset.y = 0x73;
			break;
		case Orient.WSW:
			offset.x = -0xe1;
			offset.y = 0x3b;
			break;
		case Orient.W:
			offset.x = -0xe9;
			offset.y = 0;
			break;
		case Orient.WNW:
			offset.x = -0xd4;
			offset.y = -0x3a;
			break;
		case Orient.NW:
			offset.x = -0x9f;
			offset.y = -0x65;
			break;
		case Orient.NNW:
			offset.x = -0x5d;
			offset.y = -0x80;
			break;
		case Orient.N:
			offset.x = -0xd;
			offset.y = -0x90;
			break;
		default:
			error("Projectile", "Mishandled orientation mirroring: {}!", direction);
	}
	if (origDirection > Orient.N) offset.x = -offset.x;
	return offset;
}

/** GetEllipseOffset (Projectile.cpp:2161–2168) — 2·sqrt(a·b/(a+b)) with int math. */
// EffectQueue.h:239–242 — operator bool is !empty(); tolerate bare test mocks
// that carry no hasEffects() by treating them as non-empty (upstream value queue
// is always truthy unless empty)
function queueNonEmpty(q) {
	return !q || (typeof q.hasEffects === "function" ? q.hasEffects() : true);
}

function getEllipseOffset(ellipse) {
	const a = ellipse.w * ellipse.w;
	const b = ellipse.h * ellipse.h;
	const c = Math.max(1, a + b);
	return 2 * Math.trunc(Math.sqrt(Math.trunc((a * b) / c)));
}

/**
 * GetEllipseSize (Projectile.cpp:2170–2181) — selection-circle ellipse from the
 * avatar circle size (lifted from the EEs). The touch-input multiplier reads the
 * EventMgr::TouchInputEnabled static (Projectile.cpp:2176), latched by
 * Interface::Init (Interface.cpp:322 latches it right after InitVideo). Exported for the
 * headless pin.
 * — verified, unit-tested (projectile-verify.test.js).
 */
export function getEllipseSize(circleSize) {
	let w = 2 * Math.max(1, (circleSize - 1) * 8);
	let h = Math.trunc(w * 0.6); // NOTE: not quite 12/16!
	const multiplier = EventMgr.TouchInputEnabled ? 1.4 : 1.1; // Projectile.cpp:2176
	w = Math.trunc(w * multiplier);
	h = Math.trunc(h * multiplier);
	return { w, h };
}

/** ProHeights (Projectile.h:35–41). */
export const ProHeights = Object.freeze({
	None: 0,
	Flying: 50,
	Normal: 0x23,
	Dragon: 0x90,
	Background: 50,
});

/** ProjectileState (Projectile.h:43–53). */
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
	TOUCH: 0x1000000,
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
	SMOKE_COLOUR: 4, // unnamed upstream; IESDP pro_v1, travel flags bit 2
	TINT: 8,
	SHADOW: 32,
	LIGHT: 64,
	TRANS: 128,
	BRIGHTEN: 256,
	BLEND: 512,
	TRANS_BLEND: 128 | 512,
	TIMELESS: 0x4000,
});

/**
 * The .pro travel blenders (Projectile.h TravelData::PTF_TRANS/PTF_BLEND/PTF_TRANS_BLEND) as
 * blit flags — upstream's own mapping from Projectile.cpp:1978–1986.
 *
 * Port deviation (owner directive 2026-12-15, AGENTS.md rule 25; LINEBLEND-1): upstream inlines
 * that mapping *after* the POP and LINE branches have already returned (:1961–1977), so a popping
 * or line projectile is drawn unblended whatever its data declares, and its smoke-ringed art
 * stamps an opaque near-black rectangle. The retail data relies on the mapping: `SCORCHER.PRO`
 * (Agannazar's Scorcher) is a line projectile with TravelFlags 640, and the eight casting-glow
 * projectiles (`CGABJURA`, `CGALTERA`, `CGCONJUR`, `CGDIVINA`, `CGENCHAN`, `CGILLUSI`,
 * `CGINVOCA`, `CGNECROM`) pop with TravelFlags 128. Nine of the install's 243 `.pro` files are
 * affected, and no other one declares a blender. Both shapes now get the flags their file asks
 * for, nothing is defaulted — a .pro with TravelFlags 0 still draws unblended, exactly as
 * upstream. Row LINEBLEND-1 in docs/engine/found-issues-archive.md.
 *
 * Port deviation (rule 25; SQUAREDLIGHT-1): the third blender is for records with both bits (Projectile.h:180,
 * "PTF_TRANS | PTF_BLEND"), but Projectile.cpp:1984 asks for either, and the driver lets it win. So all light was
 * multiplied by itself: faint parts were lost and the rest had hard edges. BG2:EE has 85 records with the
 * first bit alone and 48 with both, and every piece of an explosion has the first alone.
 */
function travelBlend(travelFlags, flags) {
	const bits = travelFlags & PTF.TRANS_BLEND;
	if (bits === PTF.TRANS_BLEND) return flags | BlitFlags.SRC;
	if (bits === PTF.TRANS) return flags | BlitFlags.ONE_MINUS_DST;
	if (bits === PTF.BLEND) return flags | BlitFlags.DST;
	return flags;
}

/** ConeShape (Projectile.h:147–152). */
export class ConeShape {
	constructor() {
		this.minDeg = 0;
		this.maxDeg = 0;
		this.degOffset = 0;
	}

	/** SetupCone (Projectile.cpp:1107–1122). */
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

/** TravelData (Projectile.h:160). */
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

/** ProjectileExtension (Projectile.h:186). */
/**
 * GetStartOffset (Projectile.cpp:2183–2242) as a service-taking function — the only
 * service the law reads is `hasFeature(GFFlags.PST_STATE_FLAGS)`, so a caller without a
 * live projectile (the casting-glow opcode) can ask for the offset directly.
 * `Projectile.getStartOffset` delegates here (r1688 W10-OPC-13).
 * @param {{hasFeature?: (flag: number) => boolean}} services
 * @param {object} actor
 * @returns {Point}
 */
export function getStartOffsetFor(services, actor) {
	const start = new Point(0, 0);
	const anims = actor?.getAnims?.();
	// unlikely, but does happen; PST has no casting-glow offset
	if (!actor || !anims || services?.hasFeature?.(GFFlags.PST_STATE_FLAGS)) return start;
	// check for the hardcoded offset of huge monsters
	const ptOffset = getCastingOffset(actor);
	start.x += ptOffset.x;
	start.y += ptOffset.y;
	if (ptOffset.x !== 0 || ptOffset.y !== 0) return start;

	// regular selection circle offset
	const ellipse = getEllipseSize(anims.getCircleSize());
	let offset;
	switch (actor.getOrientation()) {
		case Orient.S:
		case Orient.SSW:
			start.y += Math.trunc(ellipse.h / 2);
			break;
		case Orient.SW:
		case Orient.WSW:
			offset = getEllipseOffset(ellipse);
			start.x -= offset;
			start.y += offset;
			break;
		case Orient.W:
		case Orient.WNW:
			start.x -= ellipse.w * 2;
			start.y += 1;
			break;
		case Orient.NW:
		case Orient.NNW:
			offset = getEllipseOffset(ellipse);
			start.x -= offset;
			start.y -= offset;
			break;
		case Orient.N:
		case Orient.NNE:
			start.y -= ellipse.h * 2;
			break;
		case Orient.NE:
		case Orient.ENE:
			offset = getEllipseOffset(ellipse);
			start.x += offset;
			start.y -= offset;
			break;
		case Orient.E:
		case Orient.ESE:
			start.x += ellipse.w * 2;
			start.y += 1;
			break;
		case Orient.SE:
		case Orient.SSE:
			offset = getEllipseOffset(ellipse);
			start.x += offset;
			start.y += offset;
			break;
		default:
			error("Projectile", "Bad orientation!");
			break;
	}
	return start;
}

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
		this.RayCount = 0; // port addition (PRORAYS-1), see shootRays
		this.RayTurn = 0;
		this.APFlags = 0;
		this.Spread = "";
		this.Secondary = "";
		this.EvenRing = false; // port addition (EXPLCUSTOM-1), see spawnChild
		this.PlainArt = false; // port addition (CLOUDBLEND-1), see readCustomExplosion
		this.SpreadInOrder = false; // port addition (EXPLCUSTOM-1), see createJoinedAnimation
		this.AreaSound = "";
		this.DiceCount = 0;
		this.DiceSize = 0;
		this.tileCoord = new Point(0, 0);
		this.wall = null;
	}
}

/** A foot is 16 pixels wide and 12 deep. */
const GROUND_DEPTH = 0.75;
/** More than any file has (four); the field could ask for 65535. */
const MAX_RAYS = 360;

/** Farther than the largest ground circle reaches (PersonalDistance, Core.cpp:45–56). */
const LINE_REACH = 128;

/**
 * Port addition (rule 25; STRIKELIMIT-1): the creatures around that an area may strike, where the game's spells name a
 * number. The original walks the list, takes everybody who still fits into what was rolled, and passes over the rest.
 * Upstream's files for these projectiles have no number, so a Sleep took a whole army.
 * @param {object[]} actors the creatures in reach, in order
 * @param {import("@gemrb-js/game-profiles").StrikeLimit} limit
 * @param {object|null} caster
 * @param {(count: number, sides: number, add: number) => number} roll
 */
export function withinStrikeLimit(actors, limit, caster, roll) {
	const { levels, creatures, hitPoints, most = Number.POSITIVE_INFINITY, general, not } = limit;
	let left = hitPoints ?? 0;
	if (levels) {
		// what is not a creature casts as one of level 11
		const arcane = caster?.getStat
			? caster.getStat(IE.IE_LEVELMAGE) + caster.getStat(IE.IE_LEVELSORCERER)
			: 11;
		const count = levels[0] === "caster" ? arcane : levels[0];
		left = count > 0 ? roll(count, levels[1], 0) : 0;
	} else if (creatures) left = roll(creatures[0], creatures[1], 0);
	return actors.filter((actor) => {
		const kind = actor.getStat(IE.IE_GENERAL);
		if ((general && !general.includes(kind)) || not?.includes(kind)) return false;
		let size = 1;
		if (levels) size = actor.getXPLevel(true);
		else if (hitPoints) size = actor.getBase(IE.IE_HITPOINTS) | 0;
		if (size > most || size > left || left <= 0) return false;
		left -= size;
		return true;
	});
}

/** Projectile (Projectile.h:212). */
export class Projectile {
	constructor(options = {}) {
		this.server = options.server ?? null; // Projectile.cpp:38 (injected)
		this.area = options.area ?? null;
		this.services = options.services ?? {}; // clock/spell/audio/raster seams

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
		/** PST:EE's own .PRO words at 0x54–0x63 (PSTEE-15 port deviation); null until imported. */
		this.psteeFields = null;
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
		this.ringSize = 1; // port addition (EXPLCUSTOM-1), how many children one explosion has
		this.artInOrder = false; // port addition (EXPLCUSTOM-1), see createJoinedAnimation
		this.childLocations = [];
		// port addition (CALLLIGHT-1): strikes left with this one, when the next may fall, whom the last one hit
		this.strikes = 1;
		this.strikeTime = 0;
		this.lastStruck = 0;
		this.pathcounter = 0x7fff;
		this.bend = 0;
		this.drawSpark = 0;
		this.duration = 0;
		this.audioSeamWarned = false; // rule 12: one line when a harness injects no audio seam
		this.zeroSpeedWarned = false; // rule 12: upstream asserts Speed (:748)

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

	/** GetPos (Projectile.h:316) — C++ returns a Point value. */
	getPos() {
		return new Point(this.Pos.x, this.Pos.y);
	}

	/** GetZPos (Projectile.cpp:2014–2017). */
	getZPos() {
		return this.ZPos;
	}

	/** GetDestination (Projectile.h:319) — C++ returns a Point value. */
	getDestination() {
		return new Point(this.Destination.x, this.Destination.y);
	}

	/** GetName (Projectile.h:320–320). */
	getName() {
		return this.projectileName;
	}

	/** GetType (Projectile.h:321–321). */
	getType() {
		return this.type;
	}

	/** GetEffects (Projectile.h:329–337). */
	getEffects() {
		return this.effects;
	}

	/** SetEffects (Projectile.h:360–363). */
	setEffects(fx) {
		this.effects = fx;
	}

	/** GetOrientation (Projectile.h:334–337). */
	getOrientation() {
		return this.Orientation;
	}

	/** GetHeight (Projectile.h:339–350). */
	getHeight() {
		if (this.SFlags & PSF.BACKGROUND) return 0;
		if (this.ExtFlags & PEF.BACKGROUND) return this.Pos.y - ProHeights.Background;
		return this.Pos.y + this.ZPos;
	}

	/** SetOrientation (Projectile.h:365–372). */
	setOrientation(value, slow) {
		this.NewOrientation = value;
		if (!slow) this.Orientation = this.NewOrientation;
	}

	/** SetDelay (Projectile.cpp:382–386). */
	setDelay(delay) {
		this.extensionDelay = delay;
		this.ExtFlags |= PEF.FREEZE;
	}

	/** SetupZPos (Projectile.cpp:2019–2032). */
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

	/** SetIdentifiers (Projectile.cpp:2034–2038). */
	setIdentifiers(resref, idx) {
		this.projectileName = resref;
		this.type = idx;
	}

	/** PointInRadius (Projectile.cpp:2040–2056). */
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

	/** InCone (Projectile.cpp:1124–1150). */
	inCone(actor, cone) {
		if (this.Caster === actor.getGlobalID()) return false; // never affects the caster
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

	/** FailedIDS (Projectile.cpp:388–410) — the IDS gate Payload consults: PEF_NOTIDS inverts
	 * the first table, PEF_BOTH makes the second decide when the first matched, and without it
	 * the second table is only a fallback (and only when IDSType2 is non-zero).
	 * — verified, unit-tested (r1872-projectile-payload.test.js). */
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

	/** IsWaitingForTrigger (Projectile.cpp:2075–2078) — verified, unit-tested (r1872-projectile-payload.test.js). */
	isWaitingForTrigger() {
		return this.state === ProjectileState.AWAITING_TRIGGER;
	}

	/** Cleanup (Projectile.cpp:2080–2086) — drop the queue, expire. — verified, unit-tested (r1872-projectile-payload.test.js). */
	cleanup() {
		this.effects = new EffectQueue();
		this.state = ProjectileState.EXPIRED;
	}

	/** SetGradient (Projectile.cpp:2058–2066) — `memset(Gradients, gradient, 7)` writes a
	 * *byte*, so the value is truncated the way C++ would (a 300 gradient becomes 44).
	 * — verified, unit-tested (r1872-projectile-payload.test.js). */
	setGradient(gradient, tinted) {
		this.Gradients.fill(gradient & 0xff);
		if (tinted) this.ExtFlags |= PEF.TINT;
		else this.travelData.flags |= PTF.COLOUR;
	}

	/** StaticTint (Projectile.cpp:2069–2073). */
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

	/** GetTravelPos (Projectile.cpp:1814–1819). */
	getTravelPos(face) {
		return this.travelData.anim[face] ? this.travelData.anim[face].getCurrentFrameIndex() : 0;
	}

	/** GetShadowPos (Projectile.cpp:1822–1828). */
	getShadowPos(face) {
		return this.shadowAnim[face] ? this.shadowAnim[face].getCurrentFrameIndex() : 0;
	}

	/** SetFrames (Projectile.cpp:1830–1838). */
	setFrames(face, frame1, frame2) {
		if (this.travelData.anim[face]) this.travelData.anim[face].setFrame(frame1);
		if (this.shadowAnim[face]) this.shadowAnim[face].setFrame(frame2);
	}

	/** IsStillIntact (Projectile.cpp:1361–1364). */
	isStillIntact() {
		return this.state !== ProjectileState.EXPIRED;
	}

	/** HasBeenHitRecently (Projectile.cpp:1019–1033). */
	hasBeenHitRecently(targetID, time) {
		if (!(this.ExtFlags & (PEF.LINE | PEF.WALL))) return false; // not relevant
		const targeted = this.lineTargets.get(targetID);
		if (targeted === undefined) return false; // not hit
		let threshold = targeted + this.Extension.Delay;
		if (this.ExtFlags & PEF.LINE) threshold -= Math.floor(this.Extension.Delay / 2);
		return threshold > time;
	}

	/** LineTarget (Projectile.cpp:1040–1110) — orient-grouped line sweep; hits actors
	 * within 1px of the segment, once per group run; never hits the caster twice.
	 *
	 * Port deviation (rule 25; BOLT-1). Upstream preselects actors with the bare box around the
	 * segment (:1061), which for one tick of a bolt is about 33×7 px: a creature whose circle the
	 * line crosses is dropped unless its centre happens to lie in that strip, and Lightning Bolt
	 * missed its own target in half of all casts. The box is widened here and the distance law
	 * (:1075) alone decides. A passing bolt strikes each creature once in its flight, instead of
	 * the projection skips (:1078–1086), which strike twice or not at all where two ticks meet. The
	 * "bounce" of upstream only turns the picture inside a wall, so it is no reason for a second hit
	 * (BOLTWALL-1).
	 * — verified, unit-tested (projectile-verify.test.js, r2337-bolts-drains-dice.test.js). */
	lineTarget(beg = null, end = null) {
		if (!this.effects) return; // Projectile.cpp:1042
		// The iterator overload becomes an optional path subset; no arguments scans all nodes.
		const nodes = Array.isArray(beg) ? beg : this.path;
		if (!nodes?.length) {
			log(LogLevel.WARNING, "Projectile", `no path for line targeting of ${this.projectileName}`);
			return;
		}
		const first = Array.isArray(beg) ? 0 : (beg ?? 0);
		const lastEnd = Array.isArray(beg) ? nodes.length : (end ?? nodes.length);
		if (first < 0 || lastEnd > nodes.length || first >= lastEnd) {
			log(LogLevel.WARNING, "Projectile", `invalid line-target range ${first}..${lastEnd}`);
			return;
		}
		const original = this.area?.getActorByGlobalID?.(this.Caster);
		const targetFlags = this.calculateTargetFlag();
		const time = projectileGameTime(this.services);
		const passing = Boolean(this.ExtFlags & PEF.CONTINUE);
		let iter = first;
		do {
			const groupStart = iter;
			let groupEnd = iter;
			const orient = nodes[iter].orient;
			while (iter < lastEnd && nodes[iter].orient === orient) {
				groupEnd = iter;
				iter++;
			}
			const s = nodes[groupStart].point;
			const d = nodes[groupEnd].point;
			const bbox = Region.regionFromPoints(s, d);
			bbox.expandAllSides(LINE_REACH);
			const actors = this.area?.getActorsInRect?.(bbox, targetFlags) ?? [];
			for (const target of actors) {
				const targetID = target.getGlobalID();
				if (targetID === this.Caster || this.hasBeenHitRecently(targetID, time)) continue;
				if (passing && this.lineTargets.has(targetID)) continue;
				const { distance: lineDistance, proj } = personalLineDistance(s, d, target);
				if (lineDistance > 1) continue;
				if (!passing) {
					if (proj < 0 && groupStart !== 0 && nodes[groupStart - 1].orient === orient) continue;
					if (proj > 1 && groupEnd !== nodes.length - 1 && nodes[groupEnd + 1].orient === orient)
						continue;
				}
				if (this.effects.checkImmunity(target) <= 0) continue;
				const effects = copyEffectQueue(this.effects);
				effects.setOwner(original);
				if (this.ExtFlags & PEF.RGB) {
					target.setColorMod(0xff, RGBModifier.ADD, this.ColorSpeed, this.RGB);
				}
				effects.addAllEffects(target, target.Pos);
				this.lineTargets.set(targetID, time);
			}
		} while (iter < lastEnd);
	}

	/** NextTarget (Projectile.cpp:805–833) — (re)plan the travel path. */
	nextTarget(p) {
		this.path = null; // path.Clear()
		this.Destination = new Point(p.x, p.y); // upstream Point assignment is a value copy
		if (!this.Speed) {
			this.Pos = this.Destination;
			return;
		}
		this.NewOrientation = this.Orientation = getOrient(this.Pos, this.Destination);
		let fakeDestination = { x: this.Destination.x, y: this.Destination.y };
		if (this.ExtFlags & PEF.NO_TRAVEL) {
			// Port deviation (rule 25; INSTANTHIT-1): a projectile that hits at once is "stationary at the
			// targeted creature's location" (IESDP, pro_v1, behavior bit 3). Upstream takes it for one that has
			// arrived already and forgets the creature, so that the payload falls on the caster (:819, :446).
			const flying =
				this.state === ProjectileState.NEW || this.state === ProjectileState.TRAVELLING;
			if (this.Target && flying && !this.Extension) {
				this.Pos = new Point(p.x, p.y);
				return;
			}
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
		if (this.path) this.path.currentStep = 0; // Path::Clear resets the step cursor
	}

	/** SetTarget (Projectile.cpp:841–891; the `const Point&` overload is `:835`) — a
	 * point target replans; fake marks the fake target; missing actor expires; CONTINUE re-aims past the target; path
	 * replanned when the target or (for LINE) the caster moved. — verified, unit-tested (batch18-projectile.test.js). */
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
			// Port addition (rule 12): upstream expires silently (:854–857). The target died or left while it flew.
			log(
				LogLevel.MESSAGE,
				"Projectile",
				`target ${tar} not found; expiring ${this.projectileName}`,
			);
			this.state = ProjectileState.EXPIRED;
			return;
		}
		if (this.ExtFlags & PEF.CONTINUE) {
			// Port deviation (rule 25; BOLT-1): upstream measures from `Origin`, the caster's feet
			// (Projectile.cpp:860), but the path starts at `Pos`, the hand (:903), so the line ran
			// up to a dozen pixels beside the target. Measured from the hand it passes through it.
			const angle = Math.fround(angleFromPoints(target.Pos, this.Pos));
			const adjustedRange = Math.fround(feet2Pixels(this.Range, angle));
			const destination = new Point(
				Math.trunc(this.Pos.x + adjustedRange * Math.cos(angle)),
				Math.trunc(this.Pos.y + adjustedRange * Math.sin(angle)),
			);
			this.setTarget(destination);
			return;
		}
		// Replan the path in case the target moved, before considering the source.
		if (target.Pos.x !== this.Destination.x || target.Pos.y !== this.Destination.y) {
			this.nextTarget(target.Pos);
			return;
		}
		if (this.ExtFlags & PEF.LINE) {
			const caster = this.area?.getActorByGlobalID?.(this.Caster);
			if (!caster) return;
			if (getOrient(caster.Pos, target.Pos) !== caster.getOrientation()) {
				caster.setOrientation(caster.Pos, target.Pos, false);
			}
			const start = this.getStartOffset(caster);
			if (caster.Pos.x !== this.Pos.x - start.x || caster.Pos.y !== this.Pos.y - start.y) {
				this.Pos = new Point(caster.Pos.x + start.x, caster.Pos.y + start.y);
				this.nextTarget(target.Pos);
			}
		}
	}

	/** Projectile::Setup's missile-channel play (Projectile.cpp:327–332) — play on the
	 * missile-channel preset;
	 * PSF.SOUND2 belongs to the arrival respawn only (:547): firing leaves it
	 * unset so UpdateSound stops the firing sound at arrival (r1219 fix — the
	 * port had wrongly marked SOUND2 here, silencing arrival sounds). */
	missileSound(ref, looping) {
		const audio = this.services.audio;
		if (audio?.settings?.configPresetByChannel && audio?.playback?.play) {
			const config = audio.settings.configPresetByChannel(SFX_CHANNEL_MISSILE, this.Pos);
			config.loop = looping;
			this.travelData.sound = audio.playback.play(ref, config);
			return;
		}
		this.#noAudioSeam(ref);
	}

	/**
	 * Port addition (rule 12). Upstream's core->GetAudioPlayback() always exists, and boot
	 * always injects it as `services.audio`. A headless harness without it plays nothing,
	 * the way AudioPlayback does with no driver, and says so once.
	 */
	#noAudioSeam(ref) {
		if (this.audioSeamWarned) return;
		this.audioSeamWarned = true;
		log(
			LogLevel.WARNING,
			"Projectile",
			`no audio playback seam; '${ref}' and later sounds are silent`,
		);
	}

	/** StopSound (Projectile.cpp:528–533) — stop the handle; the pointer and
	 * SOUND2 stay set (UpdateSound respawns from them, :540–548). */
	stopSound() {
		if (this.travelData.sound?.stop) this.travelData.sound.stop();
	}

	/** UpdateSound (Projectile.cpp:535–553) — pinned (projectile-missile-sound.test.js). */
	updateSound() {
		if (!(this.SFlags & PSF.SOUND2)) this.stopSound();
		if (!this.travelData.sound || !this.travelData.sound.isPlaying?.()) {
			this.missileSound(this.ArrivalSound, Boolean(this.SFlags & PSF.LOOPING2));
			this.SFlags |= PSF.SOUND2; // Projectile.cpp:547
		}
	}

	/** The explosion play of InitExplodingPhase1 (Projectile.cpp:1493–1495) and of
	 * GetNextExplosionState's AreaSound branch (`:1777` — not SpawnChildren, which is
	 * :1665–1702 and calls no audio API; the attribution was wrong until PROJ16-F1, r2106). */
	explosionSound(ref) {
		const audio = this.services.audio;
		if (audio?.settings?.configPresetByChannel && audio?.playback?.play) {
			const config = audio.settings.configPresetByChannel(SFX_CHANNEL_MISSILE, this.Pos);
			config.loop = false;
			audio.playback.play(ref, config);
			return;
		}
		this.#noAudioSeam(ref);
	}

	/** ApplyDefault (Projectile.cpp:518–526) — the projectile's namesake spell on the caster.
	 * — verified, unit-tested (r1872-projectile-payload.test.js). */
	applyDefault() {
		const actor = this.area?.getActorByGlobalID?.(this.Caster);
		if (actor) {
			// name is the projectile's name; for simplicity, apply a spell of the same name
			this.services.applySpell?.(this.projectileName, actor, actor, this.Level);
		}
	}

	/**
	 * Payload (Projectile.cpp:411–493) — effect application on arrival: the screen shake, the
	 * "nothing to do" early return (`effects || successSpell || (!Target && failureSpell)`),
	 * PEF_CONTINUE discarding the queue it applied while travelling, the three-way target
	 * resolution (Target → GetTarget, FakeTarget → area then game, else the caster), the
	 * missing-target drop, the caster-as-owner warning, then the FailedIDS+TouchAttack gate
	 * choosing the failure spell (actor or point) or the success leg (spell, PEF_RGB tint,
	 * ProcessEffects → AddAllEffects). The queue is empty on every exit, so a repeating
	 * projectile cannot apply twice.
	 * — verified, unit-tested (r1872-projectile-payload.test.js).
	 */
	payload() {
		const s = this.services;
		if (this.Shake) {
			s.setScreenShake?.({ x: this.Shake, y: this.Shake }, this.Shake);
			this.Shake = 0;
		}
		// Projectile.cpp:419 — upstream's `effects` is a value EffectQueue whose
		// operator bool is !empty() (EffectQueue.h:239–242), so the early return fires
		// when the queue is empty AND no success/failure spell is set
		if (
			!(
				queueNonEmpty(this.effects) ||
				this.successSpell !== "" ||
				(!this.Target && this.failureSpell !== "")
			)
		) {
			return;
		}
		// PEF_CONTINUE never has a Target (LightningBolt): all effects are applied
		// as the projectile travels, none on arrival.
		if (this.ExtFlags & PEF.CONTINUE) {
			this.effects = new EffectQueue(this.effects.services);
			return;
		}
		let target;
		if (this.Target) {
			target = this.getTarget();
		} else if (this.FakeTarget) {
			// single point area target (dimension door): the fake target, else the caster
			target =
				this.area?.getActorByGlobalID?.(this.FakeTarget) ??
				s.getGame?.()?.getActorByGlobalID?.(this.FakeTarget);
		} else {
			target = this.area?.getActorByGlobalID?.(this.Caster);
		}
		if (!target) {
			this.effects = new EffectQueue(this.effects.services);
			return;
		}
		let owner = this.area?.getScriptableByGlobalID?.(this.Caster);
		if (!owner) {
			log(LogLevel.WARNING, "Projectile", "Payload: Caster not found, using target!"); // Projectile.cpp:458
			owner = target;
		}
		// apply this spell on the target when the projectile fails
		if (this.failedIDS(target) && !target.touchAttack?.(this)) {
			if (this.failureSpell !== "") {
				if (this.Target) {
					s.applySpell?.(this.failureSpell, target, owner, this.Level);
				} else {
					// no Target, using the fake target as owner
					s.applySpellPoint?.(this.failureSpell, this.area, this.Destination, target, this.Level);
				}
			}
		} else {
			// apply this spell on the target when the projectile succeeds
			if (this.successSpell !== "") {
				s.applySpell?.(this.successSpell, target, owner, this.Level);
			}
			if (this.ExtFlags & PEF.RGB) {
				target.setColorMod?.(0xff, 1 /* RGBModifier::ADD */, this.ColorSpeed, this.RGB);
			}
			if (queueNonEmpty(this.effects)) {
				this.effects.setOwner(owner);
				const projQueue = new EffectQueue(this.effects.services);
				this.processEffects(projQueue, owner, target, true);
				projQueue.addAllEffects(target, this.Destination);
			}
		}
		this.effects = new EffectQueue(this.effects.services);
	}

	/** EndTravel (Projectile.cpp:633–648). */
	endTravel() {
		this.stopSound();
		this.updateSound();
		if (!this.Extension) return ProjectileState.EXPIRED;
		// explosion only when triggered.
		if (this.Extension.AFlags & PAF.TRIGGER) return ProjectileState.AWAITING_TRIGGER;
		return ProjectileState.EXPLODING;
	}

	/** GetNextTravelState (Projectile.cpp:555–612). */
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
			if (this.strikes > 1) this.createNextStrike(); // before the payload uses up the effects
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
			// Projectile.cpp:605 — tint.a is ieByte: the decrement wraps 0→255
			this.tint.a = (this.tint.a - 1) & 0xff;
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
			if (this.Extension.APFlags & APF.INVERT_TARGET) flags ^= GA.NO_ALLY | GA.NO_ENEMY;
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

	/** CheckTrigger (Projectile.cpp:969–1010) — explode when actors overlap. */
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

	/**
	 * GetStartOffset (Projectile.cpp:2183–2242) — casting glows are offset by the
	 * hardcoded huge-monster offset or by the selection-circle ellipse distance.
	 * — verified, unit-tested (projectile-verify.test.js).
	 *
	 * r1688 W10-OPC-13: the law is the module function `getStartOffsetFor`, so a caller
	 * that has no live projectile (the casting-glow opcode) can still ask for the offset
	 * with its own services instead of fabricating a `this` for this method.
	 */
	getStartOffset(actor) {
		return getStartOffsetFor(this.services ?? {}, actor);
	}

	/** MoveTo (Projectile.cpp:893–906). */
	moveTo(map, des) {
		this.area = map;
		// Origin/Pos/Destination are C++ Point values (copies); callers (CastSpell paths, :1833) may
		// hand a plain {x,y}, which has no Point methods (Pos.equals) — normalise to Point copies.
		this.Origin = new Point(des.x, des.y);
		this.Pos = new Point(des.x, des.y);
		// start at the casting glow offset; iterators skip it (each iteration
		// spawns the next, so the offset would apply several times).
		if (this.Caster > 0 && !(this.ExtFlags & PEF.ITERATION)) {
			const off = this.getStartOffset(this.area?.getActorByGlobalID?.(this.Caster));
			this.Pos = new Point(this.Pos.x + off.x, this.Pos.y + off.y);
		}
		this.Destination = new Point(des.x, des.y);
	}

	/**
	 * Setup (Projectile.cpp:215–338) — one-time travel setup: the gray tint and the step clock,
	 * the FALLING/INCOMING start geometry, the wall (face the caster, jump to the target, date
	 * the duration) and cone limbs, the PAF_DELAY/explosion-count pair, the static PAL32 tint,
	 * the NO_TRAVEL linger laws (frame count, or 2× + shadow for a POP), the palette, the light,
	 * the missile-channel firing sound and the ITERATION spawn.
	 * — verified, unit-tested (r1871-projectile-travel.test.js).
	 */
	setup() {
		const s = this.services;
		this.tint = s.colorGray ?? new Color(128, 128, 128, 255);
		this.timeStartStep = s.getMilliseconds?.() ?? 0;
		const act = this.area?.getActorByGlobalID?.(this.Caster);
		if (act && this.ExtFlags & PEF.TEXT) {
			// Projectile.cpp:222 — displaymsg->DisplayStringName(StrRef, LIGHTGREY, act, STRING_FLAGS::NONE):
			// the ieStrRef overload, not the text one.
			s.displaymsg?.displayStringNameRef(this.StrRef, GUIColors.LIGHTGREY, act, STRING_FLAGS.NONE);
		}
		this.setupZPos();
		// falling = vertical, incoming = right side, both = left side
		if (this.ExtFlags & (PEF.FALLING | PEF.INCOMING)) {
			this.Pos.x = this.Destination.x;
			if (this.ExtFlags & PEF.INCOMING) {
				this.Pos.x += this.ExtFlags & PEF.FALLING ? -200 : 200;
			}
			this.Pos.y = this.Destination.y - 200;
			this.nextTarget(this.Destination);
		}
		if (this.ExtFlags & PEF.WALL) {
			this.Orientation = act ? act.getOrientation() : getOrient(this.Pos, this.Destination);
			this.NewOrientation = this.Orientation;
			this.Pos = this.Destination;
			this.duration = projectileGameTime(s) + this.Extension.Delay * this.Extension.ExplosionCount;
			this.initExplodingPhase1(); // draw immediately (host seam)
			this.setupWall?.(); // the wall area of effect is not circular
		}
		// cone area of effect always disables the travel flag, but also makes
		// the caster immune to the effect
		if (this.Extension) {
			if (this.Extension.AFlags & PAF.CONE) {
				this.Destination = this.Pos;
				this.ExtFlags |= PEF.NO_TRAVEL;
			}
			// this flag says the first explosion is delayed (works for delaying
			// triggers too); get the explosion count here so an absent caster
			// won't cut short on the explosion count
			this.extensionDelay = this.Extension.AFlags & PAF.DELAY ? this.Extension.Delay : 0;
			this.extensionExplosionCount = this.calculateExplosionCount();
		}
		// set any static tint (Projectile.cpp:278–287): the middle of the PAL32 gradient, or
		// entry 6 when that one is black. This used to call a `staticTint` service nothing set
		if (this.ExtFlags & PEF.TINT) {
			const pal32 = s.getPalette32?.(this.Gradients[0]);
			if (pal32) {
				let idx = PALSIZE / 2;
				const tmpColor = pal32[idx];
				// PALSIZE is usually 12, but pst has it at 32, which is now the default
				if (tmpColor.r + tmpColor.g + tmpColor.b === 0) idx = 6;
				this.staticTint(new Color(pal32[idx].r, pal32[idx].g, pal32[idx].b, pal32[idx].a));
			}
		}
		this.travelData.anim = this.createAnimations(this.BAMRes1, this.Seq1); // Projectile.cpp:45–70
		if (this.travelData.flags & PTF.SHADOW) {
			this.shadowAnim = this.createAnimations(this.BAMRes2, this.Seq2);
		}
		if (this.travelData.flags & PTF.SMOKE) {
			this.getSmokeAnim?.();
		}
		// there is no travel phase, create the projectile right at the target
		if (this.ExtFlags & PEF.NO_TRAVEL) {
			this.Pos = this.Destination;
			// the travel projectile should linger after explosion
			if (this.ExtFlags & PEF.POP) {
				// pop in/hold/pop out of the travel projectile (dimension door)
				if (this.travelData.anim[0] && this.shadowAnim[0]) {
					this.extensionDelay =
						(this.travelData.anim[0].getFrameCount?.() ?? 0) * 2 +
						(this.shadowAnim[0].getFrameCount?.() ?? 0);
					this.travelData.anim[0].flags |= AnimationFlags.Once; // Animation.h:31 — Once is 8, not 1
					this.shadowAnim[0].flags |= AnimationFlags.Once;
				}
			} else if (this.travelData.anim[0]) {
				this.extensionDelay = this.travelData.anim[0].getFrameCount?.() ?? 0;
				this.travelData.anim[0].flags |= AnimationFlags.Once;
			}
		}
		if (this.travelData.flags & PTF.COLOUR) {
			// :318 SetupPalette(travelData.anim, palette, Gradients) — the projectile's own
			// method; this called a `setupPalette` service nothing set
			this.palette = this.setupPalette(this.travelData.anim, this.palette, this.Gradients);
		} else {
			this.palette = s.getPalette?.(this.PaletteRes) ?? null;
		}
		if (this.travelData.flags & PTF.LIGHT) {
			// Projectile.cpp:324 CreateLight(Size(LightX, LightY), LightZ): the boot hook this
			// went through was a `() => null` stub, so no projectile ever carried its light
			this.light = createLight(new Size(this.LightX, this.LightY), this.LightZ, {
				videoDriver: s.videoDriver,
			});
		}
		// Missile-channel firing sound, looping per PSF_LOOPING (Projectile.cpp:327–332).
		this.missileSound(this.FiringSound, Boolean(this.SFlags & PSF.LOOPING));
		// create more projectiles
		if (this.ExtFlags & PEF.ITERATION) {
			this.createIteration();
		}
	}

	/**
	 * DoStep (Projectile.cpp:681–792) — per-tick travel along the pixel path: the pathcounter
	 * tick and clear, the 0x7ffe intro trail, the SMOKE/trail modulo draws, the LINE hand-over
	 * (explosive line vs the SetDelay(100) fade), the `2 * max(1, Ticks2Ms(1)/Speed)` step
	 * clock (upstream's empirical slowdown kept verbatim), the PEF_CONTINUE sweep over the
	 * traversed window, and the sub-step interpolation. Trail/smoke VVCs are host raster seams
	 * (`addTrail` returns 0 there).
	 * — verified, unit-tested (r1871-projectile-travel.test.js).
	 */
	doStep() {
		const s = this.services;
		if (this.pathcounter) {
			this.pathcounter--;
		} else {
			this.path = null; // path.Clear()
		}
		// intro trailing, drawn only once at the beginning
		if (this.pathcounter === 0x7ffe) {
			for (let i = 0; i < this.travelData.trailSpeed.length; i++) {
				if (!this.travelData.trailSpeed[i] && this.travelData.trailBAM[i] !== "") {
					this.extensionDelay = this.addTrail(
						this.travelData.trailBAM[i],
						this.ExtFlags & PEF.TINT ? this.Gradients : null,
					);
				}
			}
		}
		if (!this.path) return this.getNextTravelState();
		if (this.Pos.equals(this.Destination)) {
			this.path = null;
			return this.getNextTravelState();
		}
		// don't bug out on 0 smoke frequency like the original IE
		if (
			this.travelData.flags & PTF.SMOKE &&
			this.SmokeSpeed &&
			!(this.pathcounter % this.SmokeSpeed)
		) {
			this.addSmoke();
		}
		for (let i = 0; i < this.travelData.trailSpeed.length; i++) {
			if (this.travelData.trailSpeed[i] && !(this.pathcounter % this.travelData.trailSpeed[i])) {
				this.addTrail(
					this.travelData.trailBAM[i],
					this.ExtFlags & PEF.TINT ? this.Gradients : null,
				);
			}
		}
		if (this.ExtFlags & PEF.LINE) {
			let newState;
			if (this.Extension) {
				newState = this.endTravel(); // transform into an explosive line
			} else {
				if (!(this.ExtFlags & PEF.FREEZE) && this.travelData.anim[0]) {
					this.setDelay(100); // switch to 'fading' phase
				}
				newState = this.getNextTravelState();
			}
			return newState; // don't change position
		}
		// path shouldn't be calculated if Speed == 0, so this shouldn't be reached
		// calculate delay between moves: one path node per px of distance, no
		// diagonal/perspective accounting, slowed down manually anyway
		if (!this.Speed) {
			// Upstream asserts (:748). A release build divides by zero instead, so a stray
			// zero-speed path is a silent bug there; say it once (rule 12, port addition).
			if (!this.zeroSpeedWarned) {
				this.zeroSpeedWarned = true;
				log(
					LogLevel.WARNING,
					"Projectile",
					`DoStep with Speed 0 (${this.projectileName}); it cannot advance`,
				);
			}
			return this.state;
		}
		const ticks2Ms = ticksToMs(s.time); // Projectile.cpp:741
		const timePerPx = Math.trunc(ticks2Ms / this.Speed);
		const slowDownFactor = 2; // empirical, upstream TODO kept
		const timePerStep = slowDownFactor * Math.max(1, timePerPx);
		const time = s.getMilliseconds?.() ?? 0;
		const last = this.path.length - 1;
		let stepIdx = this.path.currentStep ?? 0;
		const startIdx = stepIdx;
		let count = Math.trunc((time - this.timeStartStep) / timePerStep);
		while (stepIdx !== last && count > 0) {
			stepIdx++;
			count--;
			this.timeStartStep += timePerStep;
		}
		if (this.ExtFlags & PEF.CONTINUE) {
			// check for every step along the way (lightning bolt)
			this.lineTarget(startIdx, stepIdx + 1);
		}
		const step = this.path[stepIdx];
		this.setOrientation(step.orient, false);
		// Projectile.cpp:763 `Pos = step->point;` is a value copy of the node's Point; the
		// port aliased the live node, so the interpolation below wrote the sub-step
		// coordinate back into the path list (PROJ16-F2, r2106).
		this.Pos = new Point(step.point.x, step.point.y);
		this.path.currentStep = stepIdx;
		this.travelData.sound?.setPosition?.(this.Pos);
		if (stepIdx === last) {
			this.path = null;
			this.NewOrientation = this.Orientation;
			return this.getNextTravelState();
		}
		if (this.SFlags & PSF.SPARKS) {
			this.drawSpark = 1;
		}
		const delta = time - this.timeStartStep;
		const next = this.path[stepIdx + 1];
		if (next.point.x > step.point.x) {
			this.Pos.x += Math.trunc(((next.point.x - this.Pos.x) * delta) / timePerStep);
		} else {
			this.Pos.x -= Math.trunc(((this.Pos.x - next.point.x) * delta) / timePerStep);
		}
		if (next.point.y > step.point.y) {
			this.Pos.y += Math.trunc(((next.point.y - this.Pos.y) * delta) / timePerStep);
		} else {
			this.Pos.y -= Math.trunc(((this.Pos.y - next.point.y) * delta) / timePerStep);
		}
		return this.state;
	}

	/** SpawnFragments (Projectile.cpp:1479–1492) — tile grid inside the explosion
	 * circle (strict `i*i+j*j < r*r`). — verified, unit-tested (projectile-verify.test.js). */
	spawnFragments(extension) {
		const radius = extension.ExplosionRadius;
		for (let i = -radius; i < radius; i += extension.tileCoord.x) {
			for (let j = -radius; j < radius; j += extension.tileCoord.y) {
				if (i * i + j * j < radius * radius) {
					this.spawnFragment({ x: this.Pos.x + i, y: this.Pos.y + j });
				}
			}
		}
	}

	/** SpawnChildren (Projectile.cpp:1665–1702) — spread child projectiles; FILL expires
	 * previous children so they don't accumulate (web / holy blight / horrid wilting). */
	spawnChildren() {
		const apFlags = this.Extension.APFlags;
		const isCone = (this.Extension.AFlags & PAF.CONE) !== 0;
		let childCount = 1;
		if (!isCone || this.Extension.ConeWidth) {
			childCount = Math.trunc((this.Extension.ExplosionRadius + 15) / 16);
			if (apFlags & 2 /* FILL */) childCount *= 2;
			if (apFlags & 16 /* SPREAD */) childCount *= 2;
			if (apFlags & 64 /* BOTH */) childCount = Math.trunc(childCount / 2);
			if (apFlags & 128 /* MORE */) childCount *= 2;
		}
		let firstExplosion = true;
		if (apFlags & 2 /* FILL */) {
			this.children = []; // expire children so they don't accumulate
			if (this.childLocations.length === childCount) firstExplosion = false;
			else this.childLocations = [];
		}
		this.ringSize = childCount;
		for (let i = 0; i < childCount; i++) this.spawnChild(i, firstExplosion, { x: 0, y: 0 });
		// switch fill to scatter after the first application
		if (apFlags & 2 /* FILL */) this.Extension.APFlags |= 4 /* SCATTER */;
	}

	/** InitExplodingPhase1 (Projectile.cpp:1493–1547) — explosion sound, center VVC
	 * (VEF single object or scripted animation), palette/tint, trail orientation,
	 * wall hold vs play-once, the BG2 SPCOMEX1 twin hack. — verified, unit-tested (projectile-verify.test.js). */
	initExplodingPhase1() {
		const s = this.services;
		this.explosionSound(this.Extension.SoundRes);
		if (!(this.Extension.AFlags & PAF.VVC)) return;
		let vef = s.getVEFObject?.(this.Extension.VVCRes, false) ?? null;
		let vvc = null;
		if (vef) {
			vvc = vef.getSingleObject?.() ?? null;
			// Port deviation (rule 25; VEFPLAY-1): Projectile.cpp:1506 drops a composite effect.
			// Its parts carry their own look, so it is only placed.
			if (!vvc && vef.entries?.length) {
				vef.Pos = new Point(this.Pos.x, this.Pos.y);
				this.area?.addVVCell?.(vef);
				return;
			}
			if (!vvc) vef = null;
		} else {
			vvc = s.getScriptedAnimation?.(this.Extension.VVCRes, false) ?? null;
		}
		if (!vvc) {
			log(
				LogLevel.WARNING,
				"Projectile",
				`explosion VVC ${this.Extension.VVCRes} could not be loaded`,
			);
			return;
		}
		if (this.Extension.APFlags & APF.VVCPAL) {
			if (this.Extension.APFlags & APF.TINT) {
				const pal32 = s.getPalette32?.(this.Extension.ExplColor);
				if (!pal32) {
					// TODO(unverified): upstream dereferences the missing palette; JS logs instead of
					// throwing an unlogged JS TypeError where upstream dereferences the
					// missing palette (Projectile.cpp:1511–1512).
					log(
						LogLevel.WARNING,
						"Projectile",
						`explosion palette ${this.Extension.ExplColor} not found`,
					);
					return;
				}
				vvc.Tint = pal32[PALSIZE / 2];
				vvc.Transparency |= BlitFlags.COLOR_MOD;
			} else {
				vvc.setPalette(this.Extension.ExplColor);
			}
		}
		if (this.ExtFlags & PEF.TRAIL) vvc.setOrientation(this.Orientation);
		vvc.setPos(this.Pos);
		if (this.ExtFlags & PEF.WALL) {
			vvc.setDefaultDuration(this.duration - projectileGameTime(s));
			vvc.setSound(P_HOLD, this.Extension.AreaSound);
		} else {
			vvc.playOnce();
		}
		vvc.setBlend();
		// Port deviation (rule 25; VEFMOVE-1): Projectile.cpp:1505 moves the animation out of the
		// wrapper and then adds the empty wrapper. That one makes itself a new animation at the
		// map's corner, untinted and looping. The animation stays in here, as in AddTrail.
		if (vef) {
			vef.Pos = new Point(this.Pos.x, this.Pos.y);
			this.area?.addVVCell?.(vef);
		} else this.area?.addVVCell?.(vvc);
		if (this.Extension.VVCRes === "SPCOMEX1") {
			const secondVVC = s.getScriptedAnimation?.("SPCOMEX2", false);
			if (secondVVC) {
				secondVVC.setPos(this.Pos);
				secondVVC.playOnce();
				secondVVC.setBlend();
				this.area?.addVVCell?.(secondVVC);
			}
		}
	}

	/** GetNextExplosionState (Projectile.cpp:1705–1795) — delay/decrement, throttled
	 * scorch line-target, secondary target, shake, fragments, phase flip, wall burn.
	 * — verified, unit-tested (projectile-verify.test.js). */
	getNextExplosionState() {
		if (!this.Extension) return ProjectileState.EXPIRED;
		this.stopSound();
		this.updateChildren();
		// delay explosion; it can even be revoked with PAF_DELAYED (skull trap).
		if (this.extensionDelay) {
			this.extensionDelay--;
			// scorchers hit at the start then have a delayed hit at the end.
			if (this.ExtFlags & PEF.LINE && projectileGameTime(this.services) % 5 === 0)
				this.lineTarget();
			return this.state;
		}
		// 0 and 1 have the same effect (1 explosion).
		if (this.extensionExplosionCount) this.extensionExplosionCount--;
		// line targets are actors between source and destination.
		if (this.ExtFlags & PEF.LINE) {
			if (this.Target) this.setTarget(this.Target, false);
			this.lineTarget();
		}
		// All area effects are created by secondary projectiles (Projectile.cpp:1747).
		if (this.Extension.RayCount) this.shootRays();
		else this.secondaryTarget();
		if (this.Shake) {
			this.services.setScreenShake?.({ x: this.Shake, y: this.Shake }, this.Shake);
			this.Shake = 0;
		}
		if (
			this.Extension.AFlags & PAF.SECONDARY &&
			this.Extension.FragProjIdx &&
			!this.Extension.RayCount
		) {
			if (this.Extension.APFlags & APF.TILED) this.spawnFragments(this.Extension);
			else this.spawnFragment(this.Pos);
		}
		// the explosion center is based on the hardcoded explosion type (areapro.2da).
		let nextState = this.state;
		if (this.state === ProjectileState.EXPLODING) {
			if (!(this.ExtFlags & PEF.WALL)) this.initExplodingPhase1(); // walls init immediately
			nextState = ProjectileState.EXPLODING_AGAIN;
		} else {
			this.explosionSound(this.Extension.AreaSound);
		}
		if (this.Extension.Spread) this.spawnChildren();
		if (this.ExtFlags & PEF.WALL) {
			this.extensionDelay = 5; // check more often; limiting is per-actor
			if (this.duration < projectileGameTime(this.services))
				nextState = ProjectileState.BURNING_DOWN;
		} else if (this.extensionExplosionCount) {
			this.extensionDelay = this.Extension.Delay;
		} else {
			nextState = ProjectileState.BURNING_DOWN;
		}
		return nextState;
	}

	/** UpdateChildren (Projectile.cpp:1446–1456) — Update calls it at `:1351`. */
	updateChildren() {
		this.children = this.children.filter((c) => {
			c.update();
			return c.isStillIntact();
		});
	}

	/** Update (Projectile.cpp:1306–1358) — EXPIRED/NEW short-circuits, freeze and
	 * timestop gates, target re-plan, per-state dispatch, children burn-down.
	 * — verified, unit-tested (projectile-verify.test.js). */
	update(ctx = {}) {
		if (this.state === ProjectileState.EXPIRED) return;
		if (this.strikeTime) {
			// CALLLIGHT-1: a strike that waits for its round
			if (projectileGameTime(this.services) < this.strikeTime) return;
			this.strikeTime = 0;
			if (!this.findNextStrike()) {
				this.state = ProjectileState.EXPIRED;
				return;
			}
		}
		if (this.state === ProjectileState.NEW) {
			this.setup();
			this.state = ProjectileState.TRAVELLING;
			return;
		}
		if (ctx.isFreezed?.() ?? this.services.isFreezed?.()) return;
		const game = ctx.getGame?.() ?? this.services.getGame?.();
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
					this.state = this.getNextExplosionState();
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

	/** AddTrail (Projectile.cpp:650–680) — verified, unit-tested (r1861-projectile-prose.test.js). */
	addTrail(bAM, pal) {
		const vef = this.services.getVEFObject?.(bAM, false);
		if (!vef) return 0;
		const sca = vef.getSingleObject?.();
		if (!sca) return 0;
		if (pal) {
			if (this.ExtFlags & PEF.TINT) {
				const pal32 = this.services.getPalette32?.(pal[0]);
				sca.Tint = pal32?.[PALSIZE / 2]; // was 128: PALSIZE is 32 (Projectile.cpp:29)
				sca.Transparency |= BlitFlags.COLOR_MOD;
			} else {
				for (let i = 0; i < 7; i++) {
					sca.setPalette?.(pal[i], 4 + i * PALSIZE);
				}
			}
		}
		sca.setOrientation?.(this.Orientation);
		sca.playOnce?.();
		sca.setBlend?.();
		sca.setPos?.(this.Pos);
		this.area?.addVVCell?.(vef);
		return sca.getSequenceDuration?.(this.services.defaultTicksPerSec ?? 15) ?? 0;
	}

	/**
	 * One puff of smoke behind the missile.
	 *
	 * Port deviation (rule 25; SMOKEPUFF-1): upstream drops it as any other trail (Projectile.cpp:708–710), where
	 * the color ramps of 12 shades are laid 32 places apart (:29, :667), so the greys of the puff were never
	 * colored and its light was added to the ground: a hard white blob. The record's ramps go where every creature
	 * has them, only if the record colors its smoke (IESDP, pro_v1, travel flags bit 2), and the puff is half
	 * transparent, as NearInfinity's tables have animation 0x0300, the one that all records use.
	 */
	addSmoke() {
		const vef = this.services.getVEFObject?.(this.smokebam, false);
		const puff = vef?.getSingleObject?.();
		if (!puff) return;
		if (this.travelData.flags & PTF.SMOKE_COLOUR) {
			for (const [i, gradient] of this.SmokeGrad.entries()) puff.setPalette(gradient, 4 + i * 12);
		}
		puff.setOrientation(this.Orientation);
		puff.playOnce();
		puff.Transparency |= IE_VVC.TRANSPARENT;
		puff.setPos(this.Pos);
		this.area.addVVCell(vef);
	}

	/** BendPosition (Projectile.cpp:1862–1890) — the arc offset of curving projectiles (magic
	 * missile). float_t is std::float_t (32-bit float) and the Point& stays integer, so every
	 * float operation rounds through Math.fround and the result truncates like the C++ implicit
	 * float→int conversion. — verified, unit-tested (projectile-cluster.test.js). */
	bendPosition(pos) {
		const f = Math.fround;
		const totalDistance = f(distance(this.Origin, this.Destination));
		const travelledDistance = f(distance(this.Origin, this.Pos));
		// distance travelled along the line, 0.0 → 1.0
		let travelled = f(travelledDistance / totalDistance);
		if (travelled > 1.0) {
			log(
				LogLevel.WARNING,
				"Projectile",
				`Travelled over full distance (${travelled} = ${travelledDistance} / ${totalDistance})! Origin: ${JSON.stringify(this.Origin)}, Destination: ${JSON.stringify(this.Destination)}, Pos: ${JSON.stringify(this.Pos)}`,
			);
			travelled = 1.0;
		}
		// input to sin(): 0 to pi gives us an arc (float * double M_PI, stored as float)
		const arcAngle = f(travelled * Math.PI);
		// float * float, then * 0.3 and * int in double, stored as float
		let lengthOfNormal = f(
			f(travelledDistance * f(Math.sin(arcAngle))) * 0.3 * (Math.trunc(this.bend / 2) + 1),
		);
		if (this.bend % 2) lengthOfNormal = -lengthOfNormal;
		// adjust the to-be-rendered point by that distance
		const xVector = f((this.Destination.x - this.Origin.x) / totalDistance);
		const yVector = f((this.Destination.y - this.Origin.y) / totalDistance);
		// float→int truncation; `| 0` drops the -0 a C int cannot hold
		pos.x = Math.trunc(f(pos.x + f(yVector * lengthOfNormal))) | 0;
		pos.y = Math.trunc(f(pos.y - f(xVector * lengthOfNormal))) | 0;
	}

	/** CreateAnimations (Projectile.cpp:45–70) — verified, unit-tested (projectile-draw.test.js, final-laws.test.js). */
	createAnimations(bam, seq) {
		const af = this.services.getFactoryResource?.(bam, SClassID.IE_BAM_CLASS_ID);
		if (!af) return new Array(MAX_ORIENT).fill(null);
		const maxCycle = af.getCycleCount?.() ?? 0;
		if (!maxCycle) return new Array(MAX_ORIENT).fill(null);
		if (this.artInOrder) return this.createJoinedAnimation(af, maxCycle);
		let s = seq;
		if (this.ExtFlags & PEF.CYCLE && !s) s = RAND(0, maxCycle - 1);
		// bioware .pro files sometimes report a bigger face count than the animation has
		if (this.Aim > maxCycle) this.Aim = maxCycle;
		if (this.ExtFlags & PEF.PILLAR) {
			this.Aim = maxCycle;
			return this.createCompositeAnimation(af, s);
		}
		return this.createOrientedAnimations(af, s);
	}

	/**
	 * Port addition (rule 25; EXPLCUSTOM-1): the clouds of an Enhanced Edition explosion grow, billow and
	 * thin out in one cycle after the other (IESDP, pro_v1.htm 0x228: "all of its cycles in order"). In most
	 * files the first holds a single frame, mostly an empty one, and upstream would show only that.
	 */
	createJoinedAnimation(af, cycles) {
		const frames = [];
		for (let c = 0; c < cycles; c++) {
			const part = af.getCycle(c)?.frames ?? [];
			if (c > 0 || cycles === 1 || part.length > 1) frames.push(...part);
		}
		const joined = new Animation(frames); // starts anywhere, so that no two look alike
		joined.gameAnimation = true;
		return new Array(MAX_ORIENT).fill(joined);
	}

	/** CreateCompositeAnimation (Projectile.cpp:75–95) — verified, unit-tested (projectile-composite.test.js). */
	createCompositeAnimation(af, seq) {
		const anims = new Array(MAX_ORIENT).fill(null);
		for (let cycle = 0; cycle < this.Aim; cycle++) {
			const c = cycle + seq;
			const a = af.getCycle?.(c);
			if (!a) continue;
			// always start from 0 unless set otherwise
			if (!(this.ExtFlags & PEF.RANDOM)) a.setFrame?.(0);
			a.gameAnimation = true;
			anims[cycle] = a;
		}
		return anims;
	}

	/**
	 * Port addition (rule 25; CALLLIGHT-1): the rest of a chain of lightning, one number lower as in
	 * CreateIteration below. It waits in the area for a round.
	 */
	createNextStrike() {
		const s = this.services;
		const pro = s.getProjectileByIndex?.(this.type - 1);
		if (!pro || pro.strikes !== this.strikes - 1) {
			log(LogLevel.ERROR, "Projectile", "No projectile for the next of {} strikes", this.strikes);
			return;
		}
		pro.setEffectsCopy(this.effects, this.Pos);
		pro.setCaster(this.Caster, this.Level);
		pro.moveTo(this.area, this.Destination);
		pro.lastStruck = this.Target;
		pro.strikeTime = projectileGameTime(s) + s.time.round_size;
		this.area.addProjectile(pro);
	}

	/**
	 * Port addition (rule 25; CALLLIGHT-1): the next strike falls on the enemy nearest to the last one, within
	 * the usual sight range and in line of sight of it, but never on the same creature twice in a row. Without
	 * such an enemy the spell is over. Told by one who reads the original's code, and seen by players:
	 * https://forums.beamdog.com/discussion/comment/1174754, https://forums.beamdog.com/discussion/comment/871852
	 * @returns {boolean} whether there is someone to strike
	 */
	findNextStrike() {
		const last = this.area.getActorByGlobalID(this.lastStruck);
		const from = last ? last.Pos : this.Destination;
		const allegiance = this.area.getActorByGlobalID(this.Caster)?.getStat(IE.IE_EA) ?? IE.EA_PC;
		let flags = GA.NO_DEAD | GA.NO_UNSCHEDULED | GA.NO_HIDDEN | GA.NO_NEUTRAL;
		if (allegiance <= IE.EA_GOODCUTOFF) flags |= GA.NO_ALLY;
		else if (allegiance >= IE.EA_EVILCUTOFF) flags |= GA.NO_ENEMY;
		let next = null;
		for (const actor of this.area.getAllActorsInRadius(
			from,
			flags,
			Scriptable.VOODOO_VISUAL_RANGE,
		)) {
			const id = actor.getGlobalID();
			if (id === this.lastStruck || id === this.Caster) continue;
			const away = distance(from, actor.Pos);
			if (!next || away < next.away) next = { id, away };
		}
		if (!next) return false;
		this.setTarget(next.id);
		return true;
	}

	/** CreateIteration (Projectile.cpp:176–195) — magic missile / call lightning: the type-1
	 * projectile inherits a payload copy and caster, curving iterations bend once more and
	 * take this speed, and the new projectile updates at once. Upstream dereferences a
	 * missing index; the port logs it (rule 12). — verified, unit-tested (projectile-cluster.test.js). */
	createIteration() {
		const pro = this.services.getProjectileByIndex?.(this.type - 1);
		if (!pro) {
			log(
				LogLevel.ERROR,
				"Projectile",
				"CreateIteration: no projectile at index {}",
				this.type - 1,
			);
			return;
		}
		if (!(pro.ExtFlags & PEF.ITERATION)) return;
		pro.setEffectsCopy(this.effects, this.Pos);
		pro.setCaster?.(this.Caster, this.Level);
		if (this.ExtFlags & PEF.CURVE) {
			pro.bend = this.bend + 1;
			pro.Speed = this.Speed; // fix MAGICMIS.pro vs SPMAGMIS.pro speed difference
		}
		let inserted;
		if (this.FakeTarget) {
			inserted = this.area?.addProjectile?.(pro, this.Pos, this.FakeTarget, true);
		} else {
			inserted = this.area?.addProjectile?.(pro, this.Pos, this.Target, false);
		}
		// added by fuzzie, to make magic missiles instant
		inserted?.update?.();
	}

	/** CreateOrientedAnimations (Projectile.cpp:99–146) — verified, unit-tested (projectile-draw.test.js). */
	createOrientedAnimations(af, seq) {
		const anims = new Array(MAX_ORIENT).fill(null);
		for (let cycle = 0; cycle < MAX_ORIENT; cycle++) {
			let mirrorFlags = BlitFlags.NONE;
			let c;
			switch (this.Aim) {
				case 5:
					c = SixteenToFive2[cycle];
					// orientations go counter-clockwise, starting south
					if (cycle > 4 && cycle <= 8)
						mirrorFlags = BlitFlags.MIRRORY; // top-left
					else if (cycle > 8 && cycle < 12)
						mirrorFlags = BlitFlags.MIRRORX | BlitFlags.MIRRORY; // top-right
					else if (cycle >= 12 && cycle <= 15) mirrorFlags = BlitFlags.MIRRORX; // bottom-right
					break;
				case 9:
					c = SixteenToNine[cycle];
					if (cycle > 8) mirrorFlags = BlitFlags.MIRRORX;
					break;
				case 16:
					c = cycle;
					break;
				default:
					c = seq;
					break;
			}
			const a = af.getCycle?.(c);
			if (!a) continue;
			if (!(this.ExtFlags & PEF.RANDOM)) a.setFrame?.(0);
			a.mirrorAnimation?.(mirrorFlags);
			a.gameAnimation = true;
			anims[cycle] = a;
		}
		return anims;
	}

	/** Draw (Projectile.cpp:2088–2096) — verified, unit-tested (projectile-draw.test.js). */
	draw(spr, p, flags, overrideTint) {
		const pal = spr?.format?.Bpp === 1 ? this.palette : null; // spr->Format().Bpp
		let f = flags;
		if (f & BlitFlags.COLOR_MOD) f |= BlitFlags.ALPHA_MOD;
		(this.services?.videoDriver ?? VideoDriver)?.blitGameSpriteWithPalette(
			spr,
			pal,
			p,
			f | BlitFlags.BLENDED,
			overrideTint,
		);
	}

	/**
	 * Draw(const Region& viewport, BlitFlags) (Projectile.cpp:1412–1444), the public
	 * overload Map::DrawMap calls; `draw(spr, p, …)` above is the private sprite overload.
	 * `pieces` is false where the map draws the pieces of an explosion one by one (PIECEORDER-1).
	 */
	drawView(viewport, flags, pieces = true) {
		if (this.ExtFlags & PEF.WALL && this.services.inDebugMode?.("PROJECTILES")) {
			const w = this.Extension.wall;
			const origin = new Point(w.BBox.x - viewport.origin.x, w.BBox.y - viewport.origin.y);
			(this.services?.videoDriver ?? VideoDriver)?.drawPolygon(
				w,
				origin,
				new Color(255, 0, 0, 255),
				false,
			);
		}
		switch (this.state) {
			case ProjectileState.AWAITING_TRIGGER:
			case ProjectileState.EXPLODING:
			case ProjectileState.EXPLODING_AGAIN:
				// enable the travel projectile at trigger/explosion time
				if (this.Extension?.AFlags & PAF.VISIBLE) this.drawTravel(viewport, flags);
				if (
					this.state === ProjectileState.EXPLODING ||
					this.state === ProjectileState.EXPLODING_AGAIN
				) {
					this.drawExplosion(viewport, flags, pieces);
				}
				return;
			case ProjectileState.TRAVELLING:
			case ProjectileState.HIT:
				// there is no Extension for simple traveling projectiles
				this.drawTravel(viewport, flags);
				return;
			case ProjectileState.BURNING_DOWN:
				if (pieces) this.drawChildren(viewport, flags);
				return;
			default:
				return;
		}
	}

	/** Port addition (PIECEORDER-1): the pieces that drawView would draw now. */
	shownPieces() {
		const { EXPLODING, EXPLODING_AGAIN, BURNING_DOWN } = ProjectileState;
		return [EXPLODING, EXPLODING_AGAIN, BURNING_DOWN].includes(this.state) ? this.children : [];
	}

	/** DrawChildren (Projectile.cpp:1458–1464) — verified, unit-tested (r1861-projectile-prose.test.js). */
	drawChildren(vp, flags) {
		for (const child of this.children) {
			// regardless of the state, always use this draw method
			child.drawTravel(vp, flags);
		}
	}

	/** DrawExplosion (Projectile.cpp:1798–1811) — verified, unit-tested (r1861-projectile-prose.test.js). */
	drawExplosion(vp, flags, pieces = true) {
		if (pieces) this.drawChildren(vp, flags);
		// draw fragment graphics animation at the explosion center (flames, etc)
		if (this.Extension?.AFlags & PAF.FRAGMENT) {
			// Port deviation (rule 25; SPARKTRAIL-1): Projectile.cpp:1809 takes the view's origin off a place on
			// the map, so the sparks were as far away as the view was scrolled. The same in drawTravel.
			this.area?.sparkle?.(
				0,
				this.Extension.ExplColor,
				2 /* SPARKLE_EXPLOSION */,
				this.Pos,
				this.Extension.FragAnimID,
				this.ZPos,
			);
		}
	}

	/** DrawLine (Projectile.cpp:1840–1860) — verified, unit-tested (r1861-projectile-prose.test.js). */
	drawLine(vp, face, flag) {
		const game = this.services.getGame?.();
		// `flag` already carries the .pro's travel blenders — drawTravel applies them before this
		// branch (LINEBLEND-1), which upstream does not (Projectile.cpp:1966–1977 vs :1978–1986).
		let f = flag;
		let frame;
		if (game?.isTimestopActive?.() && !(this.travelData.flags & PTF.TIMELESS)) {
			frame = this.travelData.anim[face]?.lastFrame?.();
			f |= BlitFlags.GREY;
		} else {
			frame = this.travelData.anim[face]?.nextFrame?.();
		}
		// line projectiles should not have the global tint applied
		for (const seg of this.path ?? []) {
			const pos = { x: seg.point.x - vp.origin.x, y: seg.point.y - vp.origin.y - this.ZPos };
			this.draw(frame, pos, f, this.tint);
		}
	}

	/** DrawPopping (Projectile.cpp:1892–1918) — verified, unit-tested (r1861-projectile-prose.test.js). */
	drawPopping(face, pos, flags, popTint) {
		const game = this.services.getGame?.();
		let f = flags;
		let frame;
		if (game?.isTimestopActive?.() && !(this.travelData.flags & PTF.TIMELESS)) {
			frame = this.travelData.anim[face]?.lastFrame?.();
			f |= BlitFlags.GREY;
			this.draw(frame, pos, f, popTint);
			return;
		}
		if (this.ExtFlags & PEF.UNPOP) {
			frame = this.shadowAnim[0]?.nextFrame?.();
			if (this.shadowAnim[0]?.endReached) this.ExtFlags &= ~PEF.UNPOP;
		} else {
			frame = this.travelData.anim[0]?.nextFrame?.();
			if (this.travelData.anim[0]?.endReached) {
				this.travelData.anim[0].playReversed = true;
				this.travelData.anim[0].setFrame?.(0);
				this.ExtFlags |= PEF.UNPOP;
				frame = this.shadowAnim[0]?.nextFrame?.();
			}
		}
		this.draw(frame, pos, f, popTint);
	}

	/** DrawTravel (Projectile.cpp:1920–2010) — verified, unit-tested (projectile-draw.test.js). */
	drawTravel(viewport, flags) {
		const game = this.services.getGame?.();
		let f = flags;
		if (this.ExtFlags & PEF.HALFTRANS) f |= BlitFlags.HALFTRANS;
		// static tint (use the tint field)
		if (this.ExtFlags & PEF.TINT) f |= BlitFlags.COLOR_MOD;
		// area tint
		if (this.travelData.flags & PTF.TINT) {
			this.tint = this.area?.getLighting?.(this.Pos);
			this.tint.a = 255;
			f |= BlitFlags.COLOR_MOD;
		}
		const face = getNextFace(this.Orientation, this.NewOrientation);
		if (face !== this.Orientation) {
			this.setFrames?.(face, this.getTravelPos?.(face), this.getShadowPos?.(face));
		}
		const pos = { x: this.Pos.x - viewport.origin.x, y: this.Pos.y - viewport.origin.y };
		if (
			this.bend &&
			this.state === ProjectileState.TRAVELLING &&
			!this.Origin.equals(this.Destination)
		) {
			this.bendPosition(pos);
		}
		// set up the tint for the rest of the blits, but don't overwrite the saved one
		const tint2 = new Color(this.tint.r, this.tint.g, this.tint.b, this.tint.a);
		if (this.travelData.flags & PTF.TINT && game) {
			const applied = game.applyGlobalTint?.(tint2, f);
			if (applied) f = applied.flags;
		}
		// Port deviation (rule 25; LIGHTSPOT-1): Projectile.cpp:1958 draws the glow on the ground through the
		// projectile draw path. Keep the white ARGB glow independent of the sparks' palette.
		if (this.light) {
			(this.services?.videoDriver ?? VideoDriver)?.blitGameSpriteWithPalette(
				this.light,
				null,
				pos,
				BlitFlags.BLENDED,
				tint2,
			);
		}
		// LINEBLEND-1: the .pro's travel blenders reach every shape, not just the sprite below.
		if (this.ExtFlags & PEF.POP) {
			this.drawPopping(face, pos, travelBlend(this.travelData.flags, f), tint2);
			return;
		}
		if (this.ExtFlags & PEF.LINE) {
			this.drawLine(viewport, face, travelBlend(this.travelData.flags, f));
			return;
		}
		if (this.shadowAnim[face]) {
			// Port deviation (rule 25; SHADOWBLEND-1): the record's blending is for the shadow as well (IESDP, pro_v1,
			// travel flags 7 to 9). Projectile.cpp:1971–1974 draws it before that is applied, so the glow that
			// a chromatic orb throws on the ground was a black disk.
			const frame = this.shadowAnim[face].nextFrame?.();
			this.draw(frame, pos, travelBlend(this.travelData.flags, f), tint2);
		}
		pos.y -= this.ZPos;
		f = travelBlend(this.travelData.flags, f);
		if (this.ExtFlags & PEF.PILLAR) {
			// draw all frames simultaneously on top of each other
			for (let i = 0; i < this.Aim; i++) {
				if (this.travelData.anim[i]) {
					const frame = this.travelData.anim[i].nextFrame?.();
					this.draw(frame, pos, f, tint2);
					pos.y -= frame?.Frame?.y ?? 0;
				}
			}
		} else if (this.travelData.anim[face]) {
			let frame;
			if (game?.isTimestopActive?.() && !(this.travelData.flags & PTF.TIMELESS)) {
				frame = this.travelData.anim[face].lastFrame?.();
				f |= BlitFlags.GREY;
			} else {
				frame = this.travelData.anim[face].nextFrame?.();
			}
			this.draw(frame, pos, f, tint2);
		}
		if (this.drawSpark) {
			this.area?.sparkle?.(0, this.SparkColor, 2 /* SPARKLE_EXPLOSION */, this.Pos, 0, this.ZPos);
			this.drawSpark = 0;
		}
	}

	/** DrawingRegion (Projectile.cpp:1366–1410) — verified, unit-tested (projectile-draw.test.js). */
	drawingRegion(viewPort) {
		// adjust position for magic missile and the like
		const pos = { x: this.Pos.x, y: this.Pos.y };
		if (
			this.bend &&
			this.state === ProjectileState.TRAVELLING &&
			!this.Origin.equals(this.Destination)
		) {
			pos.x -= viewPort.origin.x;
			pos.y -= viewPort.origin.y;
			this.bendPosition(pos);
			pos.x += viewPort.origin.x;
			pos.y += viewPort.origin.y;
		}
		// Upstream's Size() is a default-constructed zero-size temporary (Projectile.cpp:1366).
		const r = new Region(new Point(pos.x, pos.y), new Size());
		r.y -= this.ZPos;
		for (const child of this.children) {
			r.expandToRegion?.(child.drawingRegion(viewPort));
		}
		const face = this.getOrientation?.();
		const travel = this.travelData.anim[face];
		if (travel?.animArea) {
			const r2 = new Region(travel.animArea);
			r2.x += this.Pos.x;
			r2.y += this.Pos.y;
			r.expandToRegion?.(r2);
		}
		const shadow = this.shadowAnim[face];
		if (shadow?.animArea) {
			const r2 = new Region(shadow.animArea);
			r2.x += this.Pos.x;
			r2.y += this.Pos.y + this.ZPos; // always on the ground
			r.expandToRegion?.(r2);
		}
		if (this.light?.Frame) {
			const lightArea = new Region(this.light.Frame);
			lightArea.x += this.Pos.x;
			lightArea.y += this.Pos.y + this.ZPos; // always on the ground
			r.expandToRegion?.(lightArea);
		}
		return r;
	}

	/** GetPaletteCopy (Projectile.cpp:162–173) — keep an existing palette, else copy the first
	 * frame-0 palette found (the Holder& out-param becomes the return value).
	 * — verified, unit-tested (projectile-cluster.test.js). */
	getPaletteCopy(anims, pal) {
		if (pal) return pal;
		for (const anim of anims) {
			const spr = anim?.getFrame?.(0);
			if (spr) {
				// :169 MakeHolder<Palette>(*spr->GetPalette()) — a copy
				return spr.getPalette?.()?.copy?.() ?? null;
			}
		}
		return null;
	}

	/** GetSmokeAnim (Projectile.cpp:197–213) — the avatar row whose AnimID matches the masked
	 * SmokeAnimID supplies smokebam. A miss runs upstream's `flags &= PTF_SMOKE` verbatim
	 * (:212): it keeps only the smoke bit although the comment says "turn off" (decisions r1322).
	 * — verified, unit-tested (projectile-cluster.test.js). */
	getSmokeAnim() {
		const avatarsRowNum = this.services.getAvatarsCount?.() ?? 0;
		this.SmokeAnimID &= 0xfff0; // hack: ignore the subtypes
		for (let i = 0; i < avatarsRowNum; i++) {
			const as = this.services.getAvatarStruct?.(i);
			if (as?.AnimID === this.SmokeAnimID) {
				this.smokebam = as.Prefixes[0];
				return;
			}
		}
		// turn off smoke animation if its animation was not found — upstream masks with
		// PTF_SMOKE itself (:212), kept 1:1
		this.travelData.flags &= PTF.SMOKE;
	}

	/** GetTarget (Projectile.cpp:340–380) — an empty payload hits the target as is; self-casts of
	 * harmless payloads own themselves; CheckImmunity 0 resists, -1 bounces to the caster.
	 * `if (!effects)` is EffectQueue::operator bool (EffectQueue.h:239–242: non-empty).
	 * — verified, unit-tested (projectile-cluster.test.js). */
	getTarget() {
		let target;
		if (this.Target) {
			target = this.area?.getActorByGlobalID?.(this.Target);
			if (!target) return null;
			const original = this.area?.getActorByGlobalID?.(this.Caster);
			if (!this.effects?.effects?.length) return target;
			if (original === target && !this.effects.hasHostileEffects?.()) {
				this.effects.setOwner?.(target);
				return target;
			}
			const res = this.effects.checkImmunity?.(target);
			// resisted
			if (!res) return null;
			if (res === -1) {
				if (original) {
					this.Target = original.getGlobalID();
					target = original;
				} else {
					log(LogLevel.DEBUG, "Projectile", "GetTarget: caster not found, bailing out!");
					return null;
				}
			}
			this.effects.setOwner?.(original);
			return target;
		}
		log(LogLevel.DEBUG, "Projectile", "GetTarget: Target not set or dummy, using caster!");
		target = this.area?.getActorByGlobalID?.(this.Caster);
		if (target) this.effects.setOwner?.(target);
		return target;
	}

	/** ProcessEffects (Projectile.cpp:495–516) — preset/original-target effects go to the child's
	 * queue, the rest apply to the caster once; every entry is a fresh copy
	 * (std::make_unique<Effect>(*fx)), so applying never mutates this projectile's payload.
	 * — verified, unit-tested (projectile-cluster.test.js). */
	processEffects(projQueue, owner, target, apply) {
		const selfQueue = new EffectQueue(this.services); // core singleton equivalent
		projQueue.setOwner(owner);
		selfQueue.setOwner(owner);
		for (const fx of this.effects.effects ?? []) {
			if (fx.Target !== FX_TARGET.PRESET && fx.Target !== FX_TARGET.ORIGINAL) {
				if (apply) selfQueue.addEffect(fx.clone());
			} else {
				projQueue.addEffect(fx.clone());
			}
		}
		if (apply && selfQueue.getEffectsCount()) {
			if (this.services.applyEffectQueue) this.services.applyEffectQueue(selfQueue, target, owner);
			else
				log(
					LogLevel.ERROR,
					"Projectile",
					"ProcessEffects: no ApplyEffectQueue seam; self effects dropped",
				);
		}
	}

	/** SecondaryTarget (Projectile.cpp:1192–1303) — the AOE pass: every actor in radius that
	 * survives the center/IDS/cone/wall gates gets an ExplProjIdx child carrying a payload copy;
	 * only the first child runs the self part; PAF_AFFECT_ONE spends the rolled (or HD) budget;
	 * an utter failure under APF_SPELLFAIL applies the default spell. Upstream dereferences a
	 * missing child projectile; the port logs it (rule 12). — verified, unit-tested (projectile-cluster.test.js). */
	secondaryTarget() {
		// fail becomes true if the projectile utterly failed to find a target;
		// if the spell was already applied on explosion, ignore this
		let fail = Boolean(this.Extension.APFlags & APF.SPELLFAIL) && !(this.ExtFlags & PEF.DEFSPELL);
		// the AOE (area of effect) is cone shaped
		const cone = new ConeShape();
		if (this.Extension.AFlags & PAF.CONE)
			cone.setupCone(this.Extension.ConeWidth, this.Orientation);
		if (this.Extension.DiceCount) {
			// precalculate the max affected target count for PAF_AFFECT_ONE
			this.extensionTargetCount = (this.services.roll ?? coreRoll)(
				this.Extension.DiceCount,
				this.Extension.DiceSize,
				0,
			);
		} else {
			this.extensionTargetCount = 1; // default case (original engine)
		}
		const owner = this.area?.getScriptableByGlobalID?.(this.Caster);
		let radius = Math.floor(this.Extension.ExplosionRadius / 16);
		// with 8 we capture more candidates to avoid rounding errors with small values
		if (this.ExtFlags & PEF.WALL) {
			radius = Math.floor(
				Math.max(this.Extension.ExplosionRadius, this.Extension.TriggerRadius) / 8,
			);
		}
		const near =
			this.area?.getAllActorsInRadius?.(this.Pos, this.calculateTargetFlag(), radius) ?? [];
		// Port addition (rule 25; STRIKELIMIT-1)
		const limit = gameProfile(this.services).strikeLimits?.[this.type];
		const actors = limit
			? withinStrikeLimit(near, limit, owner, this.services.roll ?? coreRoll)
			: near;
		let first = true;
		const time = projectileGameTime(this.services);
		for (const actor of actors) {
			const targetID = actor.getGlobalID();
			// ignore the caster at the center (bg2 divine find traps runs on the caster)
			if (
				this.SFlags & PSF.IGNORE_CENTER &&
				this.Caster === targetID &&
				!(this.Extension.AFlags & PAF.INANIMATE)
			) {
				continue;
			}
			// IDS targeting for area projectiles
			if (this.failedIDS(actor)) continue;
			if (this.Extension.AFlags & PAF.CONE && !this.inCone(actor, cone)) continue;
			if (this.ExtFlags & PEF.WALL) {
				// keeps the wall alive while it checks; walls define duration, not a limiter
				this.extensionExplosionCount++;
				if (!this.Extension.wall?.pointIn?.(actor.Pos)) continue;
				if (this.hasBeenHitRecently(targetID, time)) continue;
				this.lineTargets.set(targetID, time); // now we know it's a hit
			}
			const pro = this.services.getProjectileByIndex?.(this.Extension.ExplProjIdx);
			if (!pro) {
				log(
					LogLevel.ERROR,
					"Projectile",
					"SecondaryTarget: no explosion projectile at index {}",
					this.Extension.ExplProjIdx,
				);
				continue;
			}
			// Port addition (rule 21; PRORAYS-1): upstream explodes such a one again and again, more of them each time.
			if (pro.Extension && pro.type === this.type) {
				log(LogLevel.ERROR, "Projectile", "{} explodes into itself; stopped", this.projectileName);
				break;
			}
			// copy speed so visuals match the payload for slow projectiles (bg2 cone of cold)
			pro.Speed = this.Speed;
			// run special targeting modes on one child only. Upstream's default
			// EffectQueue ctor binds the core singleton; the port must carry the
			// projectile's services or the child's payload cannot resolve opcodes.
			const projQueue = new EffectQueue(this.services);
			this.processEffects(projQueue, owner, null, first);
			pro.setEffectsCopy(projQueue, this.Pos);
			first = false;
			// copy the additional effects reference only when there is a spell to copy
			if (this.successSpell) pro.successSpell = this.successSpell;
			pro.setCaster(this.Caster, this.Level);
			// needed to apply the success spell on the center point
			pro.moveTo(this.area, this.Pos);
			pro.setTarget(this.Pos);
			this.area?.addProjectile?.(pro, this.Pos, targetID, false);
			fail = false;
			// one target was enough (the GemRB extension repeats it x d y times)
			if (this.Extension.AFlags & PAF.AFFECT_ONE) {
				if (this.extensionTargetCount <= 0) break;
				// per-HD counting uses the actor's xp level, otherwise counts one
				if (this.Extension.APFlags & APF.COUNT_HD) {
					this.extensionTargetCount -= actor.getXPLevel(true);
				} else {
					this.extensionTargetCount--;
				}
			}
		}
		// on utter failure apply a spell of the same name on the caster (HoW SCHARGE/PRTL_OP/PRTL_CL)
		if (fail) this.applyDefault();
	}

	/**
	 * Port addition (rule 25; PRORAYS-1): an explosion of the Enhanced Editions that sends out rays (IESDP, pro_v1, 0x202)
	 * instead of one projectile to each creature around. Lightning Bolt of BG1:EE and IWD:EE is one ray, Spiritual Wrath four.
	 * Upstream has no rays: it gave a bolt to everybody within 3072 pixels.
	 */
	shootRays() {
		const { AFlags, RayCount, RayTurn, ConeWidth, ExplosionRadius, ExplProjIdx } = this.Extension;
		const owner = this.area?.getScriptableByGlobalID?.(this.Caster);
		const aim = AFlags & PAF.CONE ? this.Destination : this.Pos;
		const start = AFlags & PAF.CONE ? this.Origin : this.Pos;
		// The ground is drawn at three quarters of its depth, so angles and lengths are taken before that.
		const [dx, dy] = [aim.x - this.Origin.x, (aim.y - this.Origin.y) / GROUND_DEPTH];
		const facing = dx || dy ? Math.atan2(dy, dx) : (this.Orientation * Math.PI) / 8 + Math.PI / 2;
		for (let i = 0; i < Math.min(RayCount, MAX_RAYS); i++) {
			const pro = this.services.getProjectileByIndex?.(ExplProjIdx);
			if (!pro || pro.type === this.type) {
				const reason = pro ? "is itself, and would never end" : "does not exist";
				log(
					LogLevel.ERROR,
					"Projectile",
					"{}: ray {} {}",
					this.projectileName,
					ExplProjIdx,
					reason,
				);
				return;
			}
			// the first goes straight on, the others to both sides of it in turn
			const side = Math.ceil(i / 2) * (i % 2 ? 1 : -1);
			const angle = facing + ((RayTurn + side * ConeWidth) * Math.PI) / 180;
			pro.Speed = this.Speed;
			const projQueue = new EffectQueue(this.services);
			this.processEffects(projQueue, owner, null, i === 0);
			pro.setEffectsCopy(projQueue, start);
			if (this.successSpell) pro.successSpell = this.successSpell;
			pro.setCaster(this.Caster, this.Level);
			pro.moveTo(this.area, start);
			pro.Pos = new Point(start.x, start.y); // from here, not from the hand of the caster
			pro.setupZPos();
			pro.setTarget(
				new Point(
					Math.trunc(start.x + ExplosionRadius * Math.cos(angle)),
					Math.trunc(start.y + ExplosionRadius * Math.sin(angle) * GROUND_DEPTH),
				),
			);
			this.area?.addProjectile?.(pro);
		}
	}

	/** SetEffectsCopy (Projectile.cpp:1012–1016) — deep copy, then re-source every effect.
	 * — verified, unit-tested (projectile-cluster.test.js). */
	setEffectsCopy(eq, source) {
		this.effects = copyEffectQueue(eq);
		this.effects.modifyAllEffectSources(source);
	}

	/** SetupPalette (Projectile.cpp:149–160) — verified (2026-11-20 sweep); returns `pal`. */
	setupPalette(anim, pal, gradients) {
		const Colors = [];
		for (let i = 0; i < 7; i++) Colors[i] = gradients[i];
		const p = this.getPaletteCopy(anim, pal);
		if (p) {
			// *pal = SetupPaperdollColours(Colors, 0) over core->GetPalette16
			const get16 = this.services.getPalette16;
			return setupPaperdollColours(Colors, 0, (i) => get16?.(i)?.colors ?? []);
		}
		return p;
	}

	/** SetupWall (Projectile.cpp:1155–1190) — the rotated, isometric hit rectangle of wall
	 * projectiles. float_t is 32-bit float: each float operation rounds through Math.fround
	 * before the static_cast<int> truncation. — verified, unit-tested (projectile-cluster.test.js). */
	setupWall() {
		const f = Math.fround;
		const verts = [];
		const h = f(this.Extension.ExplosionRadius / 2.0);
		const w = f(this.Extension.TriggerRadius / 2.0);
		// the -1 factor compensates for the inverted y axis (double math, stored as float)
		const baseAngle = f((getMathyOrientation(this.Orientation) * -22.5 * Math.PI) / 180.0);
		const cosinus = f(Math.cos(baseAngle));
		const sinus = f(Math.sin(baseAngle));
		const isoFactor = 0.75;
		// empirical factor for better match between bam and aoe
		const yCorrection = this.projectileName === "wofire" ? f(-20.0 * Math.abs(cosinus)) : 0;
		const add = (a, b) => f(a + b);
		const mul = (a, b) => f(a * b);
		const vertex = (x, y) =>
			verts.push(
				new Point(
					this.Pos.x + Math.trunc(x),
					this.Pos.y + Math.trunc(add(mul(y, isoFactor), yCorrection)),
				),
			);
		// A
		vertex(add(mul(w, cosinus), mul(h, sinus)), add(mul(w, sinus), -mul(h, cosinus)));
		// B
		vertex(add(mul(w, cosinus), -mul(h, sinus)), add(mul(w, sinus), mul(h, cosinus)));
		// C
		vertex(add(mul(-w, cosinus), -mul(h, sinus)), add(mul(-w, sinus), mul(h, cosinus)));
		// D
		vertex(add(mul(-w, cosinus), mul(h, sinus)), add(mul(-w, sinus), -mul(h, cosinus)));
		// construct the polygon for hit-testing
		// Gem_Polygon newWall { std::move(verts) } (:1184): the `createPolygon` service this asked
		// was never set, and the `{ verts }` fallback has no PointIn for the hit test (:990)
		this.Extension.wall = new GemPolygon(verts);
	}

	/** SpawnChild (Projectile.cpp:1550–1662) — one spread child aimed at a random point of the
	 * explosion circle (or cone); SPCCOLDL fans four followers; FILL children get a speed and
	 * delay spread and replay their first-explosion spots. C++ int division truncates the cone
	 * offset toward zero; `degree` is 32-bit float_t; RandomFlip is the RNG global (RNG.h:96–99).
	 * — verified, unit-tested (projectile-cluster.test.js, r1873-projectile-targets.test.js). */
	spawnChild(idx, firstExplosion, offset) {
		const apFlags = this.Extension.APFlags;
		let tmp = this.Extension.Spread;
		if (apFlags & APF.BOTH && RandomFlip()) tmp = this.Extension.Secondary;
		// create a custom projectile with a single traveling effect
		const pro = this.services.createDefaultProjectile?.(0xffffffff);
		if (!pro) {
			log(LogLevel.ERROR, "Projectile", "SpawnChild: no default projectile for {}", tmp);
			return;
		}
		// not setting Caster, so we target the ground (ZPos 0)
		// Port deviation (rule 25; BLASTGROUND-1): SetupZPos lifts it by 50 all the same, because a new
		// projectile flies (Projectile.h:228). The art of webs, vines and clouds stands on the ground.
		pro.SFlags &= ~PSF.FLYING;
		pro.BAMRes1 = tmp;
		pro.artInOrder = this.Extension.SpreadInOrder;
		pro.setEffects?.(new EffectQueue());
		if (this.ExtFlags & PEF.TRAIL) pro.Aim = this.Aim;
		// Port addition (EXPLCUSTOM-1): upstream names this flag and never reads it. The pictures of a ring
		// that looks where it goes have nine directions, the others mirrored (IESDP, pro_v1.htm 0x240 bit 9).
		if (apFlags & APF.MULTIDIR) pro.Aim = 9;
		// bg2 cone of cold has Aim set to "don't orient"
		if (tmp === "SPCCOLDL") pro.Aim = 5;
		// it spawned several children for the same direction slightly shifted
		if (firstExplosion && tmp === "SPCCOLDL") {
			const face = getOrient(this.Pos, this.Destination);
			for (let i = 1; i <= 4; i++) {
				this.spawnChild(idx, false, orientedOffset(face, 9 * i));
			}
		}
		// the child's target point: a perimeter or inside point of the explosion radius
		let rad = this.Extension.ExplosionRadius;
		let newdest = new Point(0, 0);
		if (apFlags & APF.FILL) rad = RAND(1, rad);
		let max = 360;
		let add = 0;
		if (this.Extension.AFlags & PAF.CONE) {
			max = this.Extension.ConeWidth;
			add = Math.trunc((this.Orientation * 45 - max) / 2); // C int division
		}
		max ||= 90;
		// Port addition (EXPLCUSTOM-1): the flames of an Enhanced Edition ring stand at even distances
		max =
			add + (this.Extension.EvenRing ? 1 + Math.trunc((idx * max) / this.ringSize) : RAND(1, max));
		const f = Math.fround;
		const degree = f((max * Math.PI) / 180);
		// int * float → float, then the (int) cast
		newdest.x = Math.trunc(-f(rad * f(Math.sin(degree)))) | 0;
		newdest.y = Math.trunc(f(rad * f(Math.cos(degree)))) | 0;
		newdest.x += this.Destination.x;
		newdest.y += this.Destination.y;
		// these fields and flags are always inherited by all children
		pro.Speed = this.Speed;
		pro.ExtFlags = this.ExtFlags & (PEF.HALFTRANS | PEF.CYCLE | PEF.RGB);
		pro.RGB = this.RGB;
		pro.ColorSpeed = this.ColorSpeed;
		if (apFlags & APF.FILL) {
			// a bit of difference in case crowding is needed
			pro.Speed -= RAND(0, 7);
			let delay = this.Extension.Delay * this.extensionExplosionCount;
			if (apFlags & APF.BOTH && delay) delay = RAND(0, delay - 1);
			delay += this.Extension.Delay;
			pro.setDelay?.(delay);
			if (firstExplosion) {
				this.childLocations.push(newdest);
			} else {
				newdest = this.childLocations[idx] ?? newdest;
			}
		}
		if (apFlags & APF.SCATTER) {
			pro.moveTo?.(this.area, newdest);
		} else {
			pro.moveTo?.(this.area, new Point(this.Pos.x + offset.x, this.Pos.y + offset.y));
		}
		pro.setTarget?.(newdest);
		// gradient color for the explosion animation
		if (apFlags & (APF.PALETTE | APF.TINT)) {
			pro.setGradient?.(this.Extension.ExplColor, !(apFlags & APF.PALETTE));
		}
		if (!this.Extension.PlainArt) pro.travelData.flags |= PTF.TRANS; // CLOUDBLEND-1, see readCustomExplosion
		if (!(this.ExtFlags & PEF.CYCLE) || this.ExtFlags & PEF.RANDOM) pro.ExtFlags |= PEF.RANDOM;
		pro.update?.();
		if (pro.travelData.anim?.[0] && apFlags & APF.PLAYONCE) {
			for (const anim of pro.travelData.anim) if (anim) anim.flags |= AnimationFlags.Once;
		}
		// register so UpdateChildren advances/expires it (no accumulation)
		this.children.push(pro);
	}

	/** SpawnFragment (Projectile.cpp:1466–1478) — PEF_RANDOM jitters the (mutated) destination
	 * by ±half a tile; C++ `-x / 2` truncates like `-floor(x / 2)` for these non-negative
	 * sizes. — verified, unit-tested (projectile-cluster.test.js). */
	spawnFragment(dest) {
		const pro = this.services.getProjectileByIndex?.(this.Extension.FragProjIdx);
		if (pro) {
			pro.setCaster?.(this.Caster, this.Level);
			if (pro.ExtFlags & PEF.RANDOM) {
				dest.x += RAND(
					-Math.floor(this.Extension.tileCoord.x / 2),
					Math.floor(this.Extension.tileCoord.x / 2),
				);
				dest.y += RAND(
					-Math.floor(this.Extension.tileCoord.y / 2),
					Math.floor(this.Extension.tileCoord.y / 2),
				);
			}
			this.area?.addProjectile?.(pro, dest, dest);
		}
	}
}

/** PAF — projectile area flags (Projectile.h:98–114). */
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
	VVC: 1024,
	CONE: 2048,
	NO_WALL: 0x1000,
	TRIGGER_D: 0x2000,
	DELAY: 0x4000,
	AFFECT_ONE: 0x8000,
});

/** APF — area projectile flags (Projectile.h:116–145). */
export const APF = Object.freeze({
	TINT: 1,
	FILL: 2,
	SCATTER: 4,
	VVCPAL: 8,
	SPREAD: 16,
	PALETTE: 32,
	BOTH: 64,
	MORE: 128,
	SPELLFAIL: 256,
	MULTIDIR: 512,
	COUNT_HD: 1024,
	INVERT_TARGET: 2048,
	TILED: 4096,
	PLAYONCE: 8192,
});

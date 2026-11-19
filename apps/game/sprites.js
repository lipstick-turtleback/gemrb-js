// apps/game/sprites.js — host-side actor sprite resolution (view layer only).
// Copied from the archived apps/web host (_archive_/web-ui/sprites.js) when the boot
// host was stood up; browser-free so the resolution logic stays unit-testable.
//
// Resolves a sim actor to standing body BAM frames without mutating sim
// state (AGENTS.md rule 5: the DOM/canvas layer projects engine state).
//
// Resolution ladder:
//  1. avatars.2da floor lookup — GemRB's real table path via @grb/core
//     (`findAvatarRow` + `stanceAnimRef`, core/CharAnimations.cpp:615–641).
//     Tables load through the scheduler so a game/mod override wins, and
//     fall back to GemRB's vendored `unhardcoded/` tables when the install
//     ships none (CharAnimations.cpp:58 `LoadTable("avatars")` needs them;
//     the BG2 demo KEY has no avatars.2da — GemRB would load them from its
//     own data dir, which is exactly what we vendor, Interface.cpp:393–401).
//  2. `AM` + 4-hex-animID actor anims, last-resort heuristic for animIDs
//     below the smallest table row; see the comment at the path.
//
// This module stays browser-free so its resolution logic is unit-testable;
// frame rasterisation into canvases happens in main.js.

import {
	AreaAnimationFlags,
	AV_TYPE,
	AvatarStruct,
	areaAnimStartFrame,
	avatarTablesFromUnhardcoded,
	CharAnimations,
	decodeBmp,
	findAvatarRow,
	LOG_LEVEL,
	mainLogger,
	palettesFromImageRows,
	SixteenToFive2,
	SixteenToNine,
	setupPaperdollPalette,
	TYPE_BY_EXT,
} from "@grb/engine";

/** Never skip missing GUI art silently: one warning per resource (specs/logging.md). */
const warnArt = (owner, what, err) =>
	mainLogger.once(
		`${owner}:${what}`,
		LOG_LEVEL.WARNING,
		owner,
		"{}{}",
		what,
		err ? `: ${err?.message ?? err}` : "",
	);

/** @typedef {import("@grb/engine").AvatarRow} AvatarRow */

/** Parsed avatar rows cache per scheduler: static for a game lifetime. */
const avatarRowsCache = new WeakMap();

/**
 * The avatar table for this install: AVATARS/STANCES/BLOODCLR 2das fetched
 * through the scheduler (mod/override precedence handled there), falling
 * back to the vendored GemRB engine tables per name (@grb/core
 * `avatarTablesFromUnhardcoded`). Parsed once per scheduler.
 * @param {{ getBytes(resRef: string, type: number): Promise<Uint8Array | null> }} scheduler
 * @returns {Promise<AvatarRow[]>}
 */
export async function avatarRows(scheduler) {
	let rows = avatarRowsCache.get(scheduler);
	if (rows === undefined) {
		const texts = {};
		for (const [prop, resRef] of [
			["avatarsText", "AVATARS"],
			["stancesText", "STANCES"],
			["bloodclrText", "BLOODCLR"],
		]) {
			const bytes = await scheduler.getBytes(resRef, TYPE_BY_EXT["2da"]).catch(() => null);
			if (bytes) texts[prop] = new TextDecoder().decode(bytes);
			else warnArt("2DA", `${resRef}.2da missing — using the GemRB unhardcoded table`);
		}
		rows = avatarTablesFromUnhardcoded(texts);
		avatarRowsCache.set(scheduler, rows);
	}
	return rows;
}

/** CharAnimations::GetAnimResRef for the READY stance, orientation 0 — the engine's naming law for any type. */
function engineBodyResRef(row, base) {
	try {
		const st = new AvatarStruct();
		st.AnimID = row.animId;
		st.Prefixes = [...row.prefixes];
		st.AnimationType = row.animType;
		st.Size = row.size;
		st.PaletteType = row.paletteType;
		const anims = new CharAnimations({});
		anims.AvatarTable = [st];
		anims.AvatarsRowNum = 0;
		const dest = anims.getAnimResRef(STANCE.READY, 0, base, 0, 0, {}).dest;
		return dest ? dest.toUpperCase().slice(0, 8) : null;
	} catch (err) {
		warnArt("CharAnimations", `no body resref for animation 0x${row.animId?.toString(16)}`, err);
		return null;
	}
}

/**
 * Resolve an actor's avatar row + primary body BAM resref. Returns null to
 * keep the fallback dot rendering. The row travels with the result so the
 * renderer can ask `stanceAnimRef` which stance file/cycle to show
 * (docs/engine/specs/avatar-animation.md).
 * @param {{ getBytes(resRef: string, type: number): Promise<Uint8Array | null> }} scheduler
 * @param {{ creResRef?: string | null, animId?: number | null }} actor
 */
export async function resolveActorBody(scheduler, actor) {
	// Path 1: the avatars table (game override, else vendored engine data).
	if (actor.animId > 0) {
		const rows = await avatarRows(scheduler);
		const row = findAvatarRow(rows, actor.animId);
		const base = row?.prefixes[0];
		if (base) {
			// Body (part 0) bare-torso file. Types with a ported stance law (stanceAnimRef) keep the
			// WALK-file name (prefix + "G1", AddLRSuffix etc.; civilians FOUR_FILES_3 use [NAME]HG1;
			// birds use the full prefix, CharAnimations.cpp:1265–1268). Every other animation type is
			// named by the engine's own CharAnimations::GetAnimResRef (READY stance, orientation 0) —
			// ONE_FILE animations are the bare prefix (e.g. SNOMC), not PREFIX+"G1".
			const STANCE_LAW_TYPES = new Set([
				AV_TYPE.CODE_MIRROR,
				AV_TYPE.LR,
				AV_TYPE.VHR2,
				AV_TYPE.LR3,
				AV_TYPE.TWENTYTWO,
				AV_TYPE.BIRD,
				AV_TYPE.FOUR_FILES_3,
			]);
			let resRef;
			if (row.animType === AV_TYPE.BIRD) resRef = base.toUpperCase();
			else if (row.animType === AV_TYPE.FOUR_FILES_3) resRef = `${base}HG1`.slice(0, 8);
			else if (STANCE_LAW_TYPES.has(row.animType)) resRef = `${base}G1`.slice(0, 8);
			else resRef = engineBodyResRef(row, base) ?? `${base}G1`.slice(0, 8);
			return { resRef, source: "avatars", row };
		}
	}
	// Path 2: EE-style "AM" actor animations, only for animIDs below the
	// smallest avatar row (older/heirloom animIDs the demo dryads 0x2000 /
	// howler 0x2300 used before the table path covered them; GemRB has no
	// such fallback — it requires avatars.2da, CharAnimations.cpp:58 —
	// documented deviation in docs/engine/decisions.md). Guarded at 0x2000
	// because the demo's AM0xxx/AM1xxx files are area spell-effect
	// animations (AM0202A…), not actor bodies.
	if (actor.animId >= 0x2000) {
		const hex = actor.animId.toString(16).toUpperCase().padStart(4, "0");
		for (const suffix of ["A1", "A"]) {
			const resRef = `AM${hex}${suffix}`;
			const bytes = await scheduler.getBytes(resRef, TYPE_BY_EXT.bam).catch(() => null);
			if (bytes) return { resRef, source: "demo-am" };
		}
	}
	return null;
}

// ------------------------------------------------------------- animation clock
// Literal port of Animation::NextFrame (core/Animation.cpp:78–121) so frame
// pacing matches GemRB to the millisecond: integer-ms delta, catch-up skip on
// slow renderers, modulo wrap (or clamp for once-anims), random start frame.
// GemRB's gameAnimation/IsFreezed clock source becomes the `frozen` option:
// while frozen the wall clock is ignored, exactly like `time = lastTime`.

/** GemRB's default animation rate (ANI_DEFAULT_FRAMERATE, Animation.h:19). */
export const ANI_DEFAULT_FRAMERATE = 15;

/**
 * Create animation clock state. GemRB randomizes the start frame in the
 * Animation ctor (Animation.cpp:19 `frameIdx = RAND(0, count - 1)`) so a
 * crowd of identical creatures does not blink in lockstep.
 * @param {{ count: number, fps?: number, once?: boolean, rng?: (() => number) | null }} opts
 * @returns {{ frameIdx: number, starttime: number|null, delta: number, fps: number, once: boolean, endReached: boolean, count: number }}
 */
export function createAnimation({ count, fps = ANI_DEFAULT_FRAMERATE, once = false, rng = null }) {
	if (!(count > 0)) throw new Error("createAnimation: count must be > 0");
	return {
		count,
		frameIdx: rng ? Math.floor(rng() * count) % count : 0, // Animation.cpp:19
		starttime: null,
		fps,
		delta: Math.floor(1000 / fps), // tick_t: unsigned integer division (Animation.cpp:88)
		once,
		endReached: false,
	};
}

/**
 * @param {ReturnType<typeof createAnimation>} anim
 * @param {number} now milliseconds
 * @param {{ frozen?: boolean }} [opts] frozen = GemRB's `gameAnimation && core->IsFreezed()`
 * @returns {number} frame index to draw now (GetCurrentFrameIndex)
 */
export function advanceAnimation(anim, now, { frozen = false } = {}) {
	if (anim.endReached && anim.once) return anim.frameIdx; // Animation.cpp:82–84
	if (frozen) return anim.frameIdx; // Animation.cpp:86–88: time = lastTime
	if (anim.starttime === null) anim.starttime = now; // Animation.cpp:105
	// "it could be that we skip more than one frame in case of slow rendering"
	// (Animation.cpp:106–110): catch up in one step, clock re-baselines to now.
	if (now - anim.starttime >= anim.delta) {
		const inc = Math.floor((now - anim.starttime) / anim.delta);
		anim.frameIdx += inc;
		anim.starttime = now;
	}
	if (anim.frameIdx >= anim.count) {
		if (anim.once) {
			anim.frameIdx = anim.count - 1; // Animation.cpp:112–114
			anim.endReached = true;
		} else {
			anim.frameIdx %= anim.count; // Animation.cpp:115–117
		}
	}
	return anim.frameIdx;
}

// ------------------------------------------------------------ stance law (GemRB)
// GemRB selects an actor's animation as `stance` (IE_ANI_*, CharAnimations.h:
// 38–55) and a BAM *cycle* computed from it. For monster bodies of the
// ONE_FILE animation type (the whole animation set ships in one BAM),
// CharAnimations.cpp:1281 resolves the cycle as
//
//     Cycle = one_file[stance] * 16 + Orient;
//
// with the block table at CharAnimations.cpp:1242:
//
//     static const int one_file[MAX_ANIMS] =
//         { 2, 1, 0, 0, 2, 3, 0, 1, 0, 4, 1, 0, 0, 0, 3, 1, 4, 4, 4 };
//
// i.e. body-BAM cycles are laid out as blocks of one cycle per compass
// orientation: block 0 = CAST/CONJURE/HEAD_TURN/SHOOT and the attack
// fallbacks, block 1 = AWAKE/READY/WALK/HIDE (idle and walk share the SAME
// block — GemRB monsters "glide"), block 2 = ATTACK/DAMAGE, block 3 =
// DIE/EMERGE, block 4 = TWITCH/SLEEP/GET_UP/PST_START. Standing actors run
// stance READY, not WALK: Actor.cpp:10713 (`newActor->SetStance(IE_ANI_READY)`),
// and Movable.cpp:49–91 is the stance gate (deaths are sticky).
//
// Stances that play once and hold their last frame (Flags::Once,
// CharAnimations.cpp:1030–1056) are listed in STANCE_ONCE below; WALK/READY/
// AWAKE loop. EMERGE/GET_UP are Once-and-reversed upstream; we omit the
// reversal (nothing in the demo triggers those stances yet).
//
// Deviation: avatars.2da now ships with the build (vendored GemRB
// `unhardcoded/` tables), so creatures of the animation types ported in
// @grb/core `stanceAnimRef` (CODE_MIRROR/LR/LR3/VHR2/TWENTYTWO) get their exact
// file+cycle from the law (see main.js resolveStanceAnim). This block-scan
// remains the fallback for the types we do not select files by stance yet —
// ONE_FILE (1), the AM heuristic body, and any unhandled stance (docs/engine/specs/
// avatar-animation.md). Block indices the file does not ship fall back to
// block 1 (idle) so creatures stay visible.

/** Stance ids — IE_ANI_* (core/CharAnimations.h:38–55). */
export const STANCE = Object.freeze({
	ATTACK: 0,
	AWAKE: 1,
	CAST: 2,
	CONJURE: 3,
	DAMAGE: 4,
	DIE: 5,
	HEAD_TURN: 6,
	READY: 7,
	SHOOT: 8,
	TWITCH: 9,
	WALK: 10,
	ATTACK_SLASH: 11,
	ATTACK_BACKSLASH: 12,
	ATTACK_JAB: 13,
	EMERGE: 14,
	HIDE: 15,
	SLEEP: 16,
	GET_UP: 17,
	PST_START: 18,
});

/** one_file[MAX_ANIMS] — stance → cycle block (core/CharAnimations.cpp:1242). */
export const ONE_FILE_STANCE_BLOCK = Object.freeze([
	2, 1, 0, 0, 2, 3, 0, 1, 0, 4, 1, 0, 0, 0, 3, 1, 4, 4, 4,
]);

/**
 * Stances whose animation plays once and holds the last frame (Flags::Once
 * set for DAMAGE, SLEEP, TWITCH, DIE, PST_START, HEAD_TURN, CONJURE, SHOOT,
 * ATTACK, ATTACK_JAB, ATTACK_SLASH, ATTACK_BACKSLASH at
 * core/CharAnimations.cpp:1030–1056; WALK/READY/AWAKE/HIDE keep looping).
 */
export const STANCE_ONCE = Object.freeze(
	new Set([
		STANCE.ATTACK,
		STANCE.CONJURE,
		STANCE.DAMAGE,
		STANCE.DIE,
		STANCE.HEAD_TURN,
		STANCE.SHOOT,
		STANCE.TWITCH,
		STANCE.ATTACK_SLASH,
		STANCE.ATTACK_BACKSLASH,
		STANCE.ATTACK_JAB,
		STANCE.SLEEP,
		STANCE.GET_UP, // Once + reversed upstream; we don't reverse (deviation)
		STANCE.EMERGE, // Once + reversed upstream; we don't reverse (deviation)
		STANCE.PST_START,
	]),
);

/**
 * Interim animation frame duration (~10 fps). The faithful per-animation timing
 * lives in CharAnimations/UpdateDrawingState (the full render-fidelity milestone);
 * until that drives the host, cycles advance at this fixed rate — one BAM cycle
 * frame per step, looping for looping stances and holding the last frame for
 * once-plays (STANCE_ONCE, CharAnimations.cpp:1030–1056).
 */
export const ANIM_FRAME_MS = 100;

/**
 * Pick the current frame of a decoded stance cycle for time `now` (ms).
 * `cache` = { frames: [{image,x,y}], once, born }. Returns null when empty.
 * @param {{frames?: Array, once?: boolean, born?: number} | null | undefined} cache
 * @param {number} now
 */
export function animFrame(cache, now) {
	const frames = cache?.frames;
	if (!frames?.length) return null;
	const n = frames.length;
	if (n === 1) return frames[0];
	// Faithful per-animation timing (Animation.cpp NextFrame) when the cache carries
	// an anim state; fall back to the interim fixed rate otherwise.
	if (cache.anim) return frames[advanceAnimation(cache.anim, now)];
	const step = Math.floor(Math.max(0, now - (cache.born ?? now)) / ANIM_FRAME_MS);
	return frames[cache.once ? Math.min(step, n - 1) : step % n];
}

/**
 * List the game's area resrefs from KEY resource keys ("NAME:TYPE" strings),
 * filtered to the ARE resource type and sorted. Drives the zone-loader dropdown.
 * @param {Iterable<string|number>} resourceKeys
 * @param {number} areType
 * @returns {string[]}
 */
export function listAreaRefs(resourceKeys, areType) {
	return [...resourceKeys]
		.map(String)
		.filter((k) => k.endsWith(`:${areType}`))
		.map((k) => k.split(":")[0])
		.sort();
}

/**
 * Pick a projectile BAM frame for time `now` (ms). `cache` = { cycles:
 * [[{image,x,y}]], born }. The cycle is chosen by orientation modulo the cycle
 * count (single-cycle BAMs → cycle 0; 16-cycle → the orientation cycle; other
 * counts are an interim modulo mapping pending the PRO per-orientation setup).
 * Frames loop at ANIM_FRAME_MS. Returns null when empty.
 * @param {{cycles?: Array<Array>, born?: number} | null | undefined} cache
 * @param {number} orientation
 * @param {number} now
 */
export function projectileFrame(cache, orientation, now) {
	const cycles = cache?.cycles;
	if (!cycles?.length) return null;
	// CreateOrientedAnimations (Projectile.cpp:99–140): Aim = cycle count; 16→orient,
	// 9→SixteenToNine (mirrorX past south), 5→SixteenToFive2 (right-half mirrorX;
	// mirrorY quadrants are a host-raster limb), else the single seq cycle 0.
	const o = (orientation ?? 0) & 15;
	const aim = cycles.length;
	let c = 0;
	let mirrorX = false;
	if (aim === 16) c = o;
	else if (aim === 9) {
		c = SixteenToNine[o];
		mirrorX = o > 8;
	} else if (aim === 5) {
		c = SixteenToFive2[o];
		mirrorX = o > 8;
	}
	const cyc = cycles[c];
	if (!cyc?.length) return null;
	const step = Math.floor(Math.max(0, now - (cache.born ?? now)) / ANIM_FRAME_MS);
	const f = cyc[step % cyc.length];
	return mirrorX ? { ...f, mirrored: true } : f;
}

/**
 * Area-animation frame (AreaAnimation::InitAnimation / Draw): honors Active
 * (invisible otherwise), the sequence cycle, the stored/RandStart start frame,
 * Mirror (mirrorX) and BlendBlack (additive). Returns null when inactive/empty.
 * @param {{cycles?: Array<Array>, born?: number} | null} cache
 * @param {{sequence?:number,frame?:number,startFrameRange?:number,flags?:number}} anim
 * @param {number} now
 */
export function areaAnimFrame(cache, anim, now) {
	const cycles = cache?.cycles;
	if (!cycles?.length) return null;
	const flags = anim.flags ?? 0;
	if (!(flags & AreaAnimationFlags.Active)) return null;
	const cyc = cycles[(anim.sequence ?? 0) % cycles.length];
	if (!cyc?.length) return null;
	const start = areaAnimStartFrame(anim);
	// Animation.cpp:88 — 15 fps, integer-ms frame delta (not the interim 10 fps).
	const step =
		Math.floor(Math.max(0, now - (cache.born ?? now)) / Math.floor(1000 / ANI_DEFAULT_FRAMERATE)) +
		start;
	const f = cyc[step % cyc.length];
	return {
		...f,
		// AreaAnimation.cpp:151–155 — tint.a = 255 − transparency (ALPHA_MOD)
		alpha: anim.transparency ? Math.max(0, 255 - anim.transparency) / 255 : 1,
		mirrored: (flags & AreaAnimationFlags.Mirror) !== 0,
		blend: (flags & AreaAnimationFlags.BlendBlack) !== 0,
	};
}

/**
 * The depth-sorted entity painter order (Map.cpp:1024–1143): actors and
 * projectiles merged by feet-row Pos.y ascending (back-to-front), so nearer
 * entities occlude farther ones. Actor depth key = Pos.y; projectiles draw at
 * their Pos.y. `inView(pos)` culls to the viewport. Pure — the draw pass supplies
 * the live lists and the cull predicate.
 * Area animations join at `Pos.y + getHeight()` (Map.cpp:95–98) — a positive
 * height (canopies/roofs) covers actors standing south of them; the Background
 * flag yields ANI_PRI_BACKGROUND (−9999), drawing behind everything.
 * @param {Array<{Pos?: {x:number,y:number}}>} actors
 * @param {Array<{Pos?: {x:number,y:number}}>} projectiles
 * @param {(pos: {x:number,y:number}) => boolean} inView
 * @param {Array<{Pos?: {x:number,y:number}, getHeight?: () => number}>} [animations]
 * @returns {Array<{y:number, actor?:object, proj?:object, anim?:object}>}
 */
export function painterOrder(actors, projectiles, inView, animations = [], walls = []) {
	const entities = [];
	for (const actor of actors) {
		if (actor.Pos && inView(actor.Pos)) entities.push({ y: actor.Pos.y, actor });
	}
	for (const proj of projectiles) {
		if (proj.Pos && inView(proj.Pos)) entities.push({ y: proj.Pos.y, proj });
	}
	for (const anim of animations) {
		if (anim.Pos && inView(anim.Pos))
			entities.push({ y: anim.Pos.y + (anim.getHeight?.() ?? 0), anim });
	}
	// Wall polygons join the painter pass at their bottom row: actors behind (north)
	// draw first and get covered; actors in front (south) draw after (Map.cpp wall
	// stencils, approximated by depth-sorted wall redraw).
	for (const wall of walls) {
		const b = wall.BBox;
		if (inView({ x: b.x + b.w / 2, y: b.y + b.h })) entities.push({ y: b.y + b.h, wall });
	}
	entities.sort((a, b) => a.y - b.y);
	return entities;
}

/** @param {number} stance */
export function stanceBlockFor(stance) {
	return ONE_FILE_STANCE_BLOCK[stance] ?? 0;
}

/** @param {number} stance @returns {boolean} play once and hold the last frame */
export function stancePlaysOnce(stance) {
	return STANCE_ONCE.has(stance);
}

/**
 * The ported nine-orientation families use the west art for east.
 * CharAnimations.cpp:1050–1070 (other mirror families still lack their
 * file and cycle rules). LR/LR3/TWENTYTWO have separate east art.
 * @param {AvatarRow | null} row
 * @param {number} facing
 */
export function mirrorsBodyFacing(row, facing) {
	const type = row?.animType;
	return (
		(facing & 15) > 8 &&
		(type === AV_TYPE.CODE_MIRROR || type === AV_TYPE.VHR2 || type === AV_TYPE.BIRD)
	);
}

/**
 * Flip around the world-space BAM hotspot, as in Animation.cpp:163–165.
 * The reflected left edge is x + frame.x − frame.width. Both orientations
 * can share the same decoded bitmap.
 * @param {CanvasRenderingContext2D} ctx
 * @param {{ image: ImageBitmap, x: number, y: number }} frame
 * @param {{ x: number, y: number }} pos
 * @param {boolean} mirrored
 */
export function drawActorFrame(ctx, frame, pos, mirrored) {
	if (!mirrored) {
		ctx.drawImage(frame.image, pos.x - frame.x, pos.y - frame.y);
		return;
	}
	ctx.save();
	ctx.translate(pos.x, pos.y);
	ctx.scale(-1, 1);
	ctx.drawImage(frame.image, -frame.x, -frame.y);
	ctx.restore();
}

/**
 * Infer the cycle layout of a body BAM: blocks of `orientations` cycles each.
 * GemRB gets the exact stance→cycle law from avatars.2da per race, which
 * selects an IE_ANI_* animation type (CharAnimations.cpp:1248 GetAnimResRef;
 * ONE_FILE is only one type, and the Anims table is always [stance][16] with
 * the type deciding storage, CharAnimations.cpp:1080). avatars.2da is absent
 * from the demo — deviation, see the section comment — so the layout is
 * inferred from the cycle count. Probe evidence (208 body-like BAMs, art
 * present/absent per cycle block):
 *   48 = 3 blocks × 16 orientations (golems, mephits — art across all blocks),
 *   54/63 = 6/7 blocks × 9 orientations (large monster family: otyugh,
 *     elementals, genies — art confined to one 9-cycle block, the idle block,
 *     exactly 20 cycles before the empty attack block would start; an 18/21
 *     orientation reading would put the idle block on empty cycles),
 *   24 = 3 blocks × 8 orientations, 16/32/1/… single families,
 *   1 cycle (MMSTG1-style single orientation-agnostic loop).
 * The ladder picks the orientation count from the probe-verified family list
 * that tiles the cycle count with 1–7 blocks; anything else is a single loop.
 * @param {number} cycleCount
 * @returns {{ orientations: number, blocks: number }}
 */
export function bodyLayout(cycleCount) {
	for (const d of LAYOUT_ORIENTATIONS) {
		if (cycleCount % d !== 0) continue;
		const blocks = cycleCount / d;
		if (blocks < 1 || blocks > 7) continue;
		return { orientations: d, blocks };
	}
	return { orientations: 1, blocks: 1 };
}

// Probe-derived family list (see bodyLayout). 21/18 orientations are dropped
// despite tiling 63/54: the demo's 54/63-cycle files store art in 9-cycle
// blocks, proving the 9-orientation family (CharAnimations stores 16 facings
// in 9 stored orientations for these types, ReduceToHalf-style).
const LAYOUT_ORIENTATIONS = Object.freeze([16, 9, 8, 5, 2, 1]);

/**
 * Fold the engine's 0–15 compass facing onto a BAM with fewer than 16
 * orientations, mirroring like GemRB's ReduceToHalf (o > 8 ? 16 − o : o,
 * core/CharAnimations.h) generalized to any axis count: orientation o maps
 * to o, and the south half mirrors back; results are clamped.
 * @param {number} facing 0–15 (garbage values folded by the modulo)
 * @param {number} orientations layout.orientations
 */
export function foldOrientation(facing, orientations) {
	const o = Math.round(((facing % 16) + 16) % 16);
	if (orientations >= 16) return o % 16;
	if (o < orientations) return o;
	return Math.max(0, Math.min(orientations - 1, 2 * (orientations - 1) - o));
}

/**
 * Resolve the BAM cycle to animate for a stance + facing (ONE_FILE layout):
 * `one_file[stance] * orientations + fold(Orient)` — the demo-tolerant form
 * of `one_file[stance] * 16 + Orient` (CharAnimations.cpp:1281). Blocks the
 * file does not ship, cycles whose frame range is dead (past the logical
 * frame array, where GemRB's AnimationFactory::GetCycle (core/
 * AnimationFactory.cpp:26–38) returns no animation), and placeholder-only
 * cycles (demo monsters ship empty art per stance) fall back: idle block 1
 * (the GemRB default spawn stance, Actor.cpp:10713), then block 0, then the
 * first block that holds real art — a demo deviation (GemRB would draw
 * nothing), so one-block-of-art monsters stay visible in every stance.
 * Null only when the BAM holds no art at all.
 * @param {{ frames: Array<unknown>, cycles: Array<{ firstFrame: number, framesCount: number }> }} bam
 * @param {number} stance STANCE.* id
 * @param {number} facing engine compass 0–15
 * @param {{ orientations: number, blocks: number }} [layout] from bodyLayout(cycles.length)
 * @returns {{ cycle: { firstFrame: number, framesCount: number }, block: number, once: boolean } | null}
 */
export function cycleForStance(bam, stance, facing, layout) {
	const lay = layout ?? bodyLayout(bam.cycles.length);
	// Logical frame slots live in the FLT when the BAM has one
	// (BAMImporter.cpp:233 CacheFLT); fall back to the frame array (test bams).
	const logical = bam.logicalFrameCount ?? bam.frames.length;
	/** True when cycle ci exists, its frame range decodes, and at least one
	 *  frame has real art (demo monsters ship empty placeholder cycles;
	 *  unknown frame metadata counts as art so synthetic test bams work). */
	const cycleHasArt = (ci) => {
		const c = bam.cycles[ci];
		if (!c || c.framesCount <= 0 || c.firstFrame + c.framesCount > logical) return false;
		for (let i = 0; i < c.framesCount; i++) {
			const slot = bam.frameIndexOf ? bam.frameIndexOf(c.firstFrame + i) : c.firstFrame + i;
			const f = bam.frames[slot];
			if (!f || f.w === undefined || (f.w > 4 && f.h > 4)) return true;
		}
		return false;
	};
	// Requested block, then idle (block 1 — the GemRB default spawn stance,
	// Actor.cpp:10713), then block 0, then the first block that holds art.
	// The art fallback is a demo deviation: GemRB would select the empty
	// placeholder cycle and draw nothing (AnimationFactory::GetCycle:26–38);
	// demo monsters store art in only one block, so we surface it instead.
	const want = stanceBlockFor(stance);
	const fold = foldOrientation(facing, lay.orientations);
	const candidates = [];
	const push = (b) => {
		if (b >= 0 && b < lay.blocks) candidates.push(b * lay.orientations + fold);
	};
	push(want < lay.blocks ? want : -1);
	if (lay.blocks > 1) push(1);
	push(0);
	for (let b = 1; b < lay.blocks; b++) push(b);
	for (const ci of candidates) {
		if (cycleHasArt(ci)) {
			const block = Math.floor(ci / lay.orientations);
			return { cycle: bam.cycles[ci], block, once: stancePlaysOnce(stance) };
		}
	}
	return null;
}

/**
 * Body palette law (CharAnimations.cpp:496–553, SetupColors): the avatars
 * row's PALETTE column decides where a body's 256-color palette comes from.
 *  - "1"  → keep the palette embedded in the BAM file (what GemRB does for
 *    MGLC golems, MIMP imps, MDKN cambions; our decodeFrame default).
 *  - "0"/"" (BG2 creatures: CHMB1 thieves, CDMB1/MDGU1 duergar) → the palette
 *    is *replaced* with SetupPaperdollColours(Colors, MAIN) built from the
 *    actor's 7 CRE color bytes and the "palettes16" gradient table.
 *  - other values → GemRB loads a special `{Base}_{PAL}.pal` file
 *    (:528–547); those files are absent from the demo data, so we keep the
 *    embedded palette (deviation — census shows the demo only uses 0/1).
 */

/** palettes16 cache per scheduler, same lifetime as avatarRowsCache. */
const palettes16Cache = new WeakMap();

/**
 * GemRB `LoadPalette<16>(Palette16, palettes16)` (Interface.cpp:537), where
 * the resref comes from the game ini `[resources] Palette16` — `MPALETTE`
 * for BG2 (unhardcoded/bg2ee/gemrb.ini:56). Deviation: we hardcode that one
 * ini key instead of parsing the full game ini; the BG2 demo install ships
 * mpalette.bmp (12×120 24bpp → 120 gradients). Null result is cached too
 * (missing table → callers keep embedded palettes).
 * @param {{ getBytes(resRef: string, type: number): Promise<Uint8Array | null> }} scheduler
 * @returns {Promise<import("@grb/engine").Palette[] | null>}
 */
export async function palettes16(scheduler) {
	if (!palettes16Cache.has(scheduler)) {
		palettes16Cache.set(
			scheduler,
			(async () => {
				try {
					const bytes = await scheduler.getBytes("mpalette", TYPE_BY_EXT.bmp);
					if (!bytes) {
						warnArt("CharAnimations", "MPALETTE.bmp missing — actors keep embedded palettes");
						return null;
					}
					return palettesFromImageRows(decodeBmp({ name: "mpalette", bytes }));
				} catch (err) {
					warnArt("CharAnimations", "MPALETTE.bmp not decodable", err);
					return null;
				}
			})(),
		);
	}
	return palettes16Cache.get(scheduler);
}

/**
 * The body palette to decode an actor's frames with, or null to use the
 * embedded one (PALETTE "1" rows / palette-table-less installs).
 * @param {{ getBytes(resRef: string, type: number): Promise<Uint8Array | null> }} scheduler
 * @param {AvatarRow | null | undefined} row The actor's avatar row.
 * @param {ArrayLike<number> | null | undefined} colors Actor body colors (actor.colors).
 * @returns {Promise<import("@grb/engine").Palette | null>}
 */
export async function bodyPaletteFor(scheduler, row, colors) {
	if (!row || row.paletteType === "1") return null;
	// Special palettes (CharAnimations.cpp:530–548, e.g. MSPI_HU for the huge spider): a
	// named BMP replaces the part palette outright instead of the paperdoll gradients.
	const pt = row.paletteType;
	if (pt && pt !== "0" && row.prefixes?.[0]) {
		const name = `${row.prefixes[0].slice(0, 4)}_${pt.slice(0, 2)}${
			row.animType === AV_TYPE.NINE_FRAMES ? "1" : ""
		}`.toUpperCase();
		try {
			const bytes = await scheduler.getBytes(name, TYPE_BY_EXT.bmp);
			const bmp = bytes ? decodeBmp({ name, bytes }) : null;
			if (bmp?.palette) {
				const pal = bmp.palette.copy();
				for (const c of pal.colors) c.a = 255; // BMP palette alpha is unused (BMPImporter.cpp)
				return pal;
			}
		} catch (err) {
			// fall through to the paperdoll palette
			warnArt("CharAnimations", `special palette ${name}.bmp not decodable`, err);
		}
	}
	const pal16 = await palettes16(scheduler);
	if (!pal16) return null;
	return setupPaperdollPalette({ colors: colors ?? [], palettes16: pal16, type: 0 });
}

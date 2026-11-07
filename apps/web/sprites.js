// apps/web/sprites.js — host-side actor sprite resolution (view layer only).
//
// Resolves a sim actor to standing body BAM frames without mutating sim
// state (AGENTS.md rule 5: the DOM/canvas layer projects engine state).
//
// Resolution ladder:
//  1. avatars.2da floor lookup — GemRB's real table path: rows are sorted
//     hex animIDs and the body is the highest row <= the CRE's animation ID
//     (core/CharAnimations.cpp:616–637, AvatarTableLoader :55–96).
//  2. BG2-demo fallback (documented in docs/engine/decisions.md): the demo
//     disc ships no avatars.2da, and its classic-BG2 CRE animIDs (e.g. 1020
//     for the Air Mephit) do not appear in the EE-era GemRB table, so we map
//     the demo CRE resrefs to body prefixes established by probing the demo
//     KEY/CREAnim1.bif and eyeballing the decoded bitmaps against BG2 art.
//  3. `AM` + 4-hex-animID actor anims (demo dryads/howler), last-resort
//     heuristic; see the comment at the path.
//
// This module stays browser-free so its resolution logic is unit-testable;
// frame rasterisation into canvases happens in main.js.

import { parse2da, TYPE_BY_EXT } from "@grb/core";

/**
 * BG2-demo-only CRE → body-prefix map (deviation: see docs/engine/decisions.md).
 * Prefixes verified by probing the demo KEY index and decoding each candidate
 * BAM: standing cycle present with real frames (e.g. MAISG1 549 frames,
 * MOTYG1 116x106, MOGHG1 57x84, MEAEG1 101x142). MAIR = blue mist cloud,
 * MFIE = flame blob, MSIR = green humanoid smoke, MMST = grey mist swirl,
 * MOG* = the four golem bodies (Medium for the generic IGOLEM actors, Flesh
 * for the IGOLFLE "golem, flesh" ones), MAIS = genie (djinni/aasimar),
 * MOTY = otyugh, MEAE = earth elemental (the RIELEV summons). The Steam and
 * Ooze/Power-Rank mephits reuse the Mist Mephit body, as classic BG2
 * animations do; Smoke shares animID with Air, which is why this map keys on
 * the CRE resref, not the animID.
 */
export const DEMO_BODY_PREFIXES = Object.freeze({
	MEPAIR01: "MAIR",
	MEPFIR01: "MFIE",
	MEPSMO01: "MSIR",
	MEPMIS01: "MMST",
	MEPSTE01: "MMST",
	MEPOOZ01: "MMST",
	MEPRAD01: "MMST",
	AATAQAH: "MAIS",
	IDJINNI: "MAIS",
	IOTYUGH: "MOTY",
	IGOLFLE1: "MOGH",
	IGOLFLE2: "MOGH",
	IGOLEM01: "MOGM",
	IGOLEM02: "MOGM",
	RIELEV: "MEAE",
});

/**
 * GemRB floor lookup in an avatars-style table: highest hex row name <= animId
 * (core/CharAnimations.cpp:616–637). Rows that are not hex numbers are skipped.
 * @param {number} animId CRE header animation ID (CREImporter.cpp:847).
 * @param {import("@grb/core").Table2da} table parsed avatars.2da.
 * @returns {string | null} body prefix (RESREF column, else column 1), or null.
 */
export function avatarPrefixForAnim(animId, table) {
	if (!(animId > 0) || !table) return null;
	let best = -1;
	let bestName = null;
	for (const name of table.rowNames) {
		const row = Number.parseInt(name, 16);
		if (Number.isNaN(row) || row > animId) continue;
		if (row > best) {
			best = row;
			bestName = name;
		}
	}
	if (!bestName) return null;
	const cells = table.rows.get(bestName);
	if (!cells) return null;
	const idx = table.columns.findIndex((c) => c.toUpperCase() === "RESREF");
	const prefix = idx >= 0 ? cells[idx] : cells[1];
	return prefix && prefix.trim() !== "" ? prefix.trim().toUpperCase() : null;
}

/** @returns {string | null} demo body prefix for a CRE resref. */
export function demoBodyPrefix(creResRef) {
	if (!creResRef) return null;
	return DEMO_BODY_PREFIXES[creResRef.toUpperCase()] ?? null;
}

/** Parsed avatars.2da cache per scheduler: path 1 is static for a game lifetime. */
const avatarTableCache = new WeakMap();

/**
 * Resolve which body BAM an actor should draw. Returns the BAM resref to
 * load (`prefix + "G1"` per GemRB's monster body naming, or a literal
 * `AM…` resref on path 3), or null to keep the fallback dot rendering.
 * @param {{ getBytes(resRef: string, type: number): Promise<Uint8Array | null> }} scheduler
 * @param {{ creResRef?: string | null, animId?: number | null }} actor
 */
export async function resolveActorBody(scheduler, actor) {
	// Path 1: GemRB's table (full games ship avatars.2da; the demo does not).
	// Parsed once per scheduler — the table is static for a game's lifetime.
	if (actor.animId > 0) {
		let table = avatarTableCache.get(scheduler);
		if (table === undefined) {
			table = null;
			const bytes = await scheduler.getBytes("AVATARS", TYPE_BY_EXT["2da"]).catch(() => null);
			if (bytes) {
				try {
					table = parse2da(new TextDecoder().decode(bytes), "AVATARS");
				} catch {
					/* fall through to the demo map */
				}
			}
			avatarTableCache.set(scheduler, table);
		}
		if (table) {
			const prefix = avatarPrefixForAnim(actor.animId, table);
			if (prefix) return { resRef: `${prefix}G1`.slice(0, 8), source: "avatars" };
		}
	}
	// Path 2: BG2-demo fallback map, verified by empirical probing.
	const prefix = demoBodyPrefix(actor.creResRef);
	if (prefix) return { resRef: `${prefix}G1`, source: "demo-map" };
	// Path 3: EE-style "AM" actor animations. The BG2 demo lacks avatars.2da
	// for such actors (dryads animID 0x2000, howler 0x2300); their bodies ship
	// as literal resrefs `AM` + 4 uppercase hex animID + animation-group
	// letter(+body digit): AM2000A1..A4/B1..B4 (dryad, 192x150), AM2300A
	// (howler). GemRB has no such fallback (it requires avatars.2da,
	// CharAnimations.cpp:55–96) — documented deviation in
	// docs/engine/decisions.md. Guarded at 0x2000 because the demo's
	// AM0xxx/AM1xxx files are area spell-effect animations (AM0202A…), not
	// actor bodies.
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
// Deviation (BG2 demo has no avatars.2da, see docs/engine/decisions.md +
// docs/engine/specs/actor-animations.md): GemRB learns the animation *type*
// from the avatars table (CharAnimations.cpp:55–96, 616–637); the demo ships
// no such file, so ONE_FILE-ness is inferred structurally from the BAM's
// cycle count (bodyLayout below) instead of the table. Block indices the
// file does not ship fall back to block 1 (idle) so creatures stay visible.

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

/** @param {number} stance */
export function stanceBlockFor(stance) {
	return ONE_FILE_STANCE_BLOCK[stance] ?? 0;
}

/** @param {number} stance @returns {boolean} play once and hold the last frame */
export function stancePlaysOnce(stance) {
	return STANCE_ONCE.has(stance);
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

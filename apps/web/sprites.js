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

/**
 * Pick the first standing cycle with real frames. Some monster BAMs keep
 * 1x1 placeholder frames in the nominal cycle 0 (verified on MFIEG1/MSIRG1),
 * so we take the first cycle whose frames are bigger than 4x4.
 * @param {{ frames: Array<{ w: number, h: number }>, cycles: Array<{ firstFrame: number, framesCount: number }> }} bam
 * @returns {{ firstFrame: number, framesCount: number } | null}
 */
export function standingCycle(bam) {
	for (const cycle of bam.cycles) {
		if (cycle.framesCount < 2) continue;
		const first = bam.frames[cycle.firstFrame];
		if (first && first.w > 4 && first.h > 4) return cycle;
	}
	return null;
}

/**
 * Map the engine's 0–15 compass facing onto an N-orientation cycle. Classic
 * BG2 monster bodies ship 9 or 11 orientations (MAIRG1 has 11); we round the
 * 16 directions onto the available ones. Garbage ARE orientations (observed:
 * huge values in AR0601) are folded by the modulo.
 */
export function orientationFrame(facing, count) {
	if (!(count > 0)) return 0;
	const ori = Math.round(((facing % 16) + 16) % 16);
	return Math.round((ori * count) / 16) % count;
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

// ---------------------------------------------------------- stance-block map
// Classic BG2 monster body BAMs store the whole animation set as a flat cycle
// array laid out per-stance, one cycle per orientation, animation frames
// inside each cycle. Verified empirically on the BG2 demo mephit bodies
// (see docs/engine/decisions.md; avatars.2da is absent from the demo, so the
// stance→block map is discovered from the data instead of the table):
//   MAIRG1: 6 blocks × 9 cycles — stand 11f idle loop, walk, attack (20f
//           lunge), spell (6f), die (18f) …; frames within a cycle sway in
//           place (idle loop), anchors fan across cycles (orientations).
//   MMSTG1: a single 40-frame cycle — one orientation-agnostic loop.
// Cycles whose frame range runs past the frame array (observed MAIRG1 43–44,
// firstFrame 549/567 ≥ 549) and all-placeholder cycles (MFIEG1 ships ~1/6 of
// its slots with art) are treated as missing orientations.

/**
 * Group cycles into stance blocks of consecutive equal framesCount.
 * @param {{ frames: Array<{ w: number, h: number }>, cycles: Array<{ firstFrame: number, framesCount: number }> }} bam
 * @returns {Array<{ framesCount: number, cycles: number[], realCycles: number[], firstFrame: number }>}
 */
export function stanceBlocks(bam) {
	const live = (ci) => {
		const c = bam.cycles[ci];
		return c.framesCount > 0 && c.firstFrame + c.framesCount <= bam.frames.length;
	};
	/** @type {number[]} */
	const hasArt = (ci) => {
		const c = bam.cycles[ci];
		const out = [];
		for (let i = 0; i < c.framesCount; i++) {
			const f = bam.frames[c.firstFrame + i];
			if (f && f.w > 4 && f.h > 4) out.push(c.firstFrame + i);
		}
		return out;
	};
	const blocks = [];
	for (let ci = 0; ci < bam.cycles.length; ci++) {
		if (!live(ci)) continue; // dead frame range: ends nothing implicitly
		const c = bam.cycles[ci];
		const prev = blocks[blocks.length - 1];
		if (prev && prev.framesCount === c.framesCount) prev.cycles.push(ci);
		else blocks.push({ framesCount: c.framesCount, cycles: [ci], firstFrame: c.firstFrame });
	}
	for (const b of blocks) {
		b.realCycles = b.cycles.filter((ci) => hasArt(ci).length > 0);
	}
	return blocks;
}

/**
 * Pick the stance block to animate: stand = first block with art, walk = the
 * next block with art (classic block order stand→walk→…; deviation documented
 * in decisions.md — without avatars.2da the exact stance name cannot be known,
 * but walk is consistently the second animated block in the demo bodies). A
 * single-cycle BAM (MMSTG1) animates its one loop in every stance.
 * @param {{ frames: Array<unknown>, cycles: Array<{ firstFrame: number, framesCount: number }> }} bam
 * @param {boolean} walking
 * @returns {{ framesCount: number, cycles: number[], realCycles: number[] } | null}
 */
export function stanceCycle(bam, walking) {
	const blocks = stanceBlocks(bam);
	const real = blocks.filter((b) => b.realCycles.length > 0);
	if (real.length === 0) return null;
	const block = walking && real.length > 1 ? real[1] : real[0];
	return {
		framesCount: block.framesCount,
		cycles: block.cycles,
		realCycles: block.realCycles,
	};
}

/**
 * Choose the cycle (orientation) to draw for an actor's facing within a stance
 * block, picking only among cycles that actually contain art.
 * @param {{ cycles: Array<{ firstFrame: number, framesCount: number }> }} bam
 * @param {{ realCycles: number[] }} stance result of stanceCycle()
 * @param {number} facing engine compass 0–15 (garbage folded)
 */
export function orientationCycle(bam, stance, facing) {
	const pick = stance.realCycles[orientationFrame(facing, stance.realCycles.length)];
	return bam.cycles[pick];
}

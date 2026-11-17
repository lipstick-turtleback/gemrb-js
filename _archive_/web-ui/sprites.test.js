// Unit tests for the host-side sprite resolver (apps/web/sprites.js).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import { test } from "node:test";
import {
	advanceAnimation,
	bodyLayout,
	bodyPaletteFor,
	createAnimation,
	cycleForStance,
	drawActorFrame,
	foldOrientation,
	mirrorsBodyFacing,
	ONE_FILE_STANCE_BLOCK,
	resolveActorBody,
	STANCE,
	stanceBlockFor,
	stancePlaysOnce,
} from "./sprites.js";

const schedulerWith = (files) => ({
	async getBytes(resRef) {
		const hit = files[String(resRef).toUpperCase()];
		if (!hit) return null;
		return typeof hit === "string" ? new TextEncoder().encode(hit) : hit;
	},
});

test("resolveActorBody resolves demo creatures through the vendored avatar table", async () => {
	// The BG2 demo KEY ships no avatars.2da; GemRB would still load its own
	// (Interface.cpp:393–401), which is what we vendor — same rows now name
	// the real bodies (the old hand-written map picked rainbow MOG*/MAIS art).
	const empty = schedulerWith({});
	const golem = await resolveActorBody(empty, { animId: 0x7f07, creResRef: "IGOLEM01" });
	assert.equal(golem.resRef, "MGLCG1");
	assert.equal(golem.source, "avatars");
	assert.equal(golem.row.animType, 4); // IE_ANI_CODE_MIRROR_2 (VHR2)
	assert.equal((await resolveActorBody(empty, { animId: 0x2300 })).resRef, "MDKNG1"); // Cambion
	assert.equal((await resolveActorBody(empty, { animId: 0x6405 })).resRef, "MDGU1G1"); // elemental
	assert.equal((await resolveActorBody(empty, { animId: 0x6300 })).resRef, "CHMB1G1"); // thief
	const bird = await resolveActorBody(empty, { animId: 0xd300, creResRef: "M05PCSPY" });
	assert.equal(bird.resRef, "ABIRG1");
	assert.equal(mirrorsBodyFacing(bird.row, 4), false);
	assert.equal(mirrorsBodyFacing(bird.row, 12), true);
	assert.equal(await resolveActorBody(empty, { animId: 0, creResRef: "" }), null);
});

test("east-facing mirrored bodies reflect around the feet; separate east files do not flip", async () => {
	const scheduler = schedulerWith({});
	const thief = await resolveActorBody(scheduler, { animId: 0x6300 });
	const golem = await resolveActorBody(scheduler, { animId: 0x7f07 });
	const cambion = await resolveActorBody(scheduler, { animId: 0x2300 });
	for (const { row } of [thief, golem]) {
		for (let facing = 0; facing < 16; facing++) {
			assert.equal(mirrorsBodyFacing(row, facing), facing > 8);
		}
	}
	assert.equal(mirrorsBodyFacing(cambion.row, 12), false);
	assert.equal(mirrorsBodyFacing(null, 12), false);
	const calls = [];
	const ctx = Object.fromEntries(
		["save", "translate", "scale", "drawImage", "restore"].map((name) => [
			name,
			(...args) => calls.push([name, ...args]),
		]),
	);
	const frame = { image: { width: 34 }, x: 10, y: 42 };
	const pos = { x: 100, y: 80 };
	drawActorFrame(ctx, frame, pos, mirrorsBodyFacing(thief.row, 4));
	drawActorFrame(ctx, frame, pos, mirrorsBodyFacing(thief.row, 12));
	assert.deepEqual(calls, [
		["drawImage", frame.image, 90, 38],
		["save"],
		["translate", 100, 80],
		["scale", -1, 1],
		["drawImage", frame.image, -10, -42],
		["restore"],
	]);
});

test("an install-shipped AVATARS table wins over the vendored engine one", async () => {
	// Scheduler precedence (Interface.cpp:328–421): game override first.
	// The override replaces the table wholesale, so a floor miss on it can
	// still fall through to the `AM`+hex last resort below.
	const OVERRIDE = `2DA V2.0

     AT_1
0X100 PFX
`;
	const sched = schedulerWith({ AVATARS: OVERRIDE });
	const a = await resolveActorBody(sched, { animId: 0x101 });
	assert.equal(a.resRef, "PFXG1");
	assert.equal(a.source, "avatars");
});

test("resolveActorBody falls through to EE-style AM actor anims only when the table misses", async () => {
	// Vendored rows start at 0x100, so any demo animId finds a row; with a
	// custom override table whose only row is above the animID (a floor miss),
	// the `AM`+hex last resort (the only demo-known path for 0x2000-range
	// actor anims) still resolves it.
	const OVERRIDE = `2DA V2.0

     AT_1
0X3000 PFX
`;
	const noTable = schedulerWith({
		AVATARS: OVERRIDE,
		AM2000A1: new Uint8Array(1),
		AM2300A: new Uint8Array(1),
	});
	// Dryad animID 0x2000 → AM2000A1 (probed in the demo KEY: 192x150 frames).
	const dryad = await resolveActorBody(noTable, { animId: 0x2000, creResRef: "IDRYAD01" });
	assert.deepEqual(dryad, { resRef: "AM2000A1", source: "demo-am" });
	// Howler 0x2300 ships only the single-group variant.
	const howler = await resolveActorBody(noTable, { animId: 0x2300, creResRef: "IDEMON01" });
	assert.deepEqual(howler, { resRef: "AM2300A", source: "demo-am" });
	// Below 0x2000 the AM files are spell effects → never actor bodies.
	const guarded = await resolveActorBody(
		schedulerWith({ AVATARS: OVERRIDE, AM0202A1: new Uint8Array(1) }),
		{ animId: 0x1ff, creResRef: "" },
	);
	assert.equal(guarded, null);
});

test("avatar tables are fetched once per scheduler", async () => {
	let calls = 0;
	const counting = {
		async getBytes(_resRef) {
			calls += 1;
			return null; // the vendored tables inside @grb/core still answer
		},
	};
	await resolveActorBody(counting, { animId: 0x7f07, creResRef: "" });
	// AVATARS + STANCES + BLOODCLR, once; the WeakMap cache absorbs the rest.
	assert.equal(calls, 3);
	await resolveActorBody(counting, { animId: 0x6405, creResRef: "" });
	await resolveActorBody(counting, { animId: 0x2300, creResRef: "" });
	assert.equal(calls, 3);
});

test("foldOrientation: 16-orientation BAMs take the facing verbatim", () => {
	for (let f = 0; f < 16; f++) assert.equal(foldOrientation(f, 16), f);
	// Garbage orientations from AREs (e.g. 1702428676 in AR0601) stay in range.
	assert.ok(foldOrientation(1702428676, 16) >= 0);
	assert.equal(foldOrientation(-1, 16), 15);
	assert.ok(foldOrientation(-1, 9) >= 0 && foldOrientation(-1, 9) < 9);
});

test("foldOrientation mirrors the south half like GemRB's ReduceToHalf", () => {
	// 9 orientations (SixteenToNine = [0..8, 7..1]): 0..8 verbatim, 9..15 mirror.
	const nine = [];
	for (let f = 0; f < 16; f++) nine.push(foldOrientation(f, 9));
	assert.deepEqual(nine, [0, 1, 2, 3, 4, 5, 6, 7, 8, 7, 6, 5, 4, 3, 2, 1]);
	// More orientations than the engine's 16 dirs: never out of range.
	assert.equal(foldOrientation(15, 18), 15);
	assert.equal(foldOrientation(15, 21), 15);
	// Odd axis (8): mirror folds back inside the range.
	const eight = [];
	for (let f = 0; f < 16; f++) eight.push(foldOrientation(f, 8));
	for (const v of eight) assert.ok(v >= 0 && v < 8);
	assert.equal(eight[8], 6); // 14−8 mirror
	assert.equal(eight[15], 0); // clamped tail
});

// ---------------------------------------------------------------------------
// Animation clock — literal port of Animation::NextFrame (Animation.cpp:78–121)
// pinned here first, per the port-order decision (docs/engine/decisions.md).

test("createAnimation: default 15 fps → integer 66 ms frame duration", () => {
	// ANI_DEFAULT_FRAMERATE 15.0f (Animation.h:19); tick_t delta = 1000 / fps
	// is unsigned integer division (Animation.cpp:88) → 1000/15 = 66.
	const a = createAnimation({ count: 11 });
	assert.equal(a.fps, 15);
	assert.equal(a.delta, 66);
	assert.equal(a.starttime, null);
});

test("createAnimation picks a random start frame (Animation.cpp:19 ctor)", () => {
	const seen = new Set();
	for (let i = 0; i < 10; i++) seen.add(createAnimation({ count: 11, rng: Math.random }).frameIdx);
	assert.ok(seen.size >= 1);
	for (const v of seen) assert.ok(Number.isInteger(v) && v >= 0 && v < 11);
	assert.equal(createAnimation({ count: 11, rng: () => 0.999 }).frameIdx, 10);
	assert.equal(createAnimation({ count: 3, rng: () => 0 }).frameIdx, 0);
	// count === 1 still yields a valid frame index (no division surprises).
	assert.equal(createAnimation({ count: 1, rng: () => 0.5 }).frameIdx, 0);
});

test("advanceAnimation: first call only records the start time", () => {
	const a = createAnimation({ count: 4, rng: () => 0 });
	const ret = advanceAnimation(a, 1000);
	assert.equal(ret, 0); // frame 0 shown, not advanced
	assert.equal(a.starttime, 1000);
	// Just below one delta: still frame 0 (Animation.cpp:107).
	assert.equal(advanceAnimation(a, 1000 + 65), 0);
	assert.equal(a.starttime, 1000);
});

test("advanceAnimation: advances after a full delta and resets the clock", () => {
	const a = createAnimation({ count: 4, rng: () => 0 });
	advanceAnimation(a, 1000);
	assert.equal(advanceAnimation(a, 1000 + 66), 1);
	assert.equal(a.starttime, 1066); // starttime = time (Animation.cpp:110)
	assert.equal(advanceAnimation(a, 1066 + 66), 2);
	assert.equal(a.starttime, 1132);
});

test("advanceAnimation: skips frames on a slow renderer (Animation.cpp:108–110)", () => {
	const a = createAnimation({ count: 10, rng: () => 0 });
	advanceAnimation(a, 0);
	// 350 ms later → inc = floor(350/66) = 5 → frame 5.
	assert.equal(advanceAnimation(a, 350), 5);
	assert.equal(a.starttime, 350); // not aligned to delta multiples
});

test("advanceAnimation: loops by modulo (Animation.cpp:115–117)", () => {
	const a = createAnimation({ count: 3, rng: () => 0 });
	advanceAnimation(a, 0);
	assert.equal(advanceAnimation(a, 200), 0); // 200/66 = 3 → (0+3)%3
	assert.equal(advanceAnimation(a, 266), 1); // 66/66 = 1
	assert.equal(advanceAnimation(a, 266 + 66 * 7 + 65), 2); // +7 wraps to 2
});

test("advanceAnimation: Once flag clamps at the last frame (Animation.cpp:112–114)", () => {
	const a = createAnimation({ count: 3, rng: () => 0, once: true });
	advanceAnimation(a, 0);
	// Reaching the last frame does not end the animation yet…
	assert.equal(advanceAnimation(a, 133), 2); // inc 2 → frameIdx 2 = count-1
	assert.equal(a.endReached, false);
	// …advancing past it clamps and latches endReached (Animation.cpp:112–114).
	assert.equal(advanceAnimation(a, 200), 2); // inc 3 → 5 → clamped to 2
	assert.equal(a.endReached, true);
	assert.equal(advanceAnimation(a, 5000), 2);
	assert.equal(a.starttime, 200); // clock frozen too
});

test("advanceAnimation: a frozen (paused) game holds the clock (Animation.cpp:86–90)", () => {
	const a = createAnimation({ count: 5, rng: () => 0 });
	advanceAnimation(a, 100);
	assert.equal(advanceAnimation(a, 500, { frozen: true }), 0);
	assert.equal(a.starttime, 100);
	// Unfreezing advances from the frozen instant, not from wall time.
	assert.equal(advanceAnimation(a, 5000, { frozen: true }), 0);
	// 650-100 = 550 ms elapsed → inc = floor(550/66) = 8 → (0+8) % 5 = 3.
	assert.equal(advanceAnimation(a, 650), 3);
});

// ---------------------------------------------------------------------------
// Stance → cycle law — one_file table and cycle math pinned from
// core/CharAnimations.cpp:1242/:1281 (see docs/engine/specs/actor-animations.md).

test("ONE_FILE_STANCE_BLOCK equals GemRB's one_file[MAX_ANIMS] (CharAnimations.cpp:1242)", () => {
	assert.deepEqual(
		[...ONE_FILE_STANCE_BLOCK],
		[2, 1, 0, 0, 2, 3, 0, 1, 0, 4, 1, 0, 0, 0, 3, 1, 4, 4, 4],
	);
	// The stances the viewer cares about, spelled out (CharAnimations.h:38–55).
	assert.equal(stanceBlockFor(STANCE.READY), 1);
	assert.equal(stanceBlockFor(STANCE.WALK), 1); // idle and walk share a block
	assert.equal(stanceBlockFor(STANCE.AWAKE), 1);
	assert.equal(stanceBlockFor(STANCE.ATTACK), 2);
	assert.equal(stanceBlockFor(STANCE.DAMAGE), 2);
	assert.equal(stanceBlockFor(STANCE.DIE), 3);
	assert.equal(stanceBlockFor(STANCE.CAST), 0);
	assert.equal(stanceBlockFor(STANCE.SHOOT), 0);
});

test("stancePlaysOnce follows the Flags::Once writes (CharAnimations.cpp:1030–1056)", () => {
	assert.equal(stancePlaysOnce(STANCE.WALK), false);
	assert.equal(stancePlaysOnce(STANCE.READY), false);
	assert.equal(stancePlaysOnce(STANCE.AWAKE), false);
	for (const s of [
		STANCE.ATTACK,
		STANCE.ATTACK_SLASH,
		STANCE.ATTACK_BACKSLASH,
		STANCE.ATTACK_JAB,
		STANCE.DIE,
		STANCE.DAMAGE,
		STANCE.CONJURE,
		STANCE.SHOOT,
		STANCE.TWITCH,
		STANCE.SLEEP,
		STANCE.HEAD_TURN,
	])
		assert.equal(stancePlaysOnce(s), true, `stance ${s} must play once`);
});

test("bodyLayout tiles the demo's body cycle counts (probed families)", () => {
	// 16-orientation ONE_FILE bodies: golems/mephits/… (48 cycles), MMSTG1 etc.
	assert.deepEqual(bodyLayout(48), { orientations: 16, blocks: 3 });
	assert.deepEqual(bodyLayout(32), { orientations: 16, blocks: 2 });
	assert.deepEqual(bodyLayout(16), { orientations: 16, blocks: 1 });
	assert.deepEqual(bodyLayout(80), { orientations: 16, blocks: 5 });
	// Large-monster family: the 9-orientation storage (art probed to sit in
	// one 9-cycle block; an 18/21 reading puts the idle block on empty art).
	assert.deepEqual(bodyLayout(54), { orientations: 9, blocks: 6 }); // MOTYG1/MRAVG1
	assert.deepEqual(bodyLayout(63), { orientations: 9, blocks: 7 }); // MOTYG2
	assert.deepEqual(bodyLayout(45), { orientations: 9, blocks: 5 });
	assert.deepEqual(bodyLayout(24), { orientations: 8, blocks: 3 }); // MOGMG2
	// Single-loop bodies (MMSTG1: 1 cycle) and non-rectangular leftovers.
	assert.deepEqual(bodyLayout(1), { orientations: 1, blocks: 1 });
	assert.deepEqual(bodyLayout(62), { orientations: 1, blocks: 1 }); // no sane tiling
});

/** Flat N cycles × K frames with real dims, like a parsed BAM. */
function synthBam(cycleCount, framesCount = 2) {
	const frames = [];
	const cycles = [];
	for (let c = 0; c < cycleCount; c++) {
		cycles.push({ firstFrame: frames.length, framesCount });
		for (let i = 0; i < framesCount; i++) frames.push({ w: 90, h: 90 });
	}
	return { frames, cycles };
}

test("cycleForStance indexes one_file[stance] * orientations + orient (CharAnimations.cpp:1281)", () => {
	const bam = synthBam(48); // 3 blocks × 16 orientations (MOGMG1-shaped)
	const ready = cycleForStance(bam, STANCE.READY, 3);
	assert.equal(ready.block, 1);
	assert.equal(ready.cycle.firstFrame, (1 * 16 + 3) * 2);
	assert.equal(ready.once, false);
	// WALK hits the same cycle — standing monsters "glide" (law, not bug).
	assert.deepEqual(cycleForStance(bam, STANCE.WALK, 3), ready);
	// 3-block file: there is no die block, so it falls back to block 1 (idle).
	const die = cycleForStance(bam, STANCE.DIE, 5);
	assert.equal(die.block, 1);
	// …but on a 5-block file (one_file block 4 fits) DIE is a once-stance:
	const big = cycleForStance(synthBam(80), STANCE.DIE, 5);
	assert.equal(big.block, 3);
	assert.equal(big.cycle.firstFrame, (3 * 16 + 5) * 2);
	assert.equal(big.once, true);
	const attack = cycleForStance(bam, STANCE.ATTACK, 0);
	assert.equal(attack.block, 2);
	assert.equal(attack.once, true);
});

test("cycleForStance folds facing for small orientation grids", () => {
	const bam = synthBam(54); // 6 × 9 (MOTYG1 — probe: art lives in 9-cycle blocks)
	const o15 = cycleForStance(bam, STANCE.READY, 15);
	// facing 15 → orientation 16−15 = 1 (ReduceToHalf), block 1 (idle/walk).
	assert.equal(o15.block, 1);
	assert.equal(o15.cycle.firstFrame, (1 * 9 + 1) * 2);
	const bam8 = synthBam(24); // 3 × 8
	// facing 15 mirrors back onto 0 for an 8-orientation axis (ReduceToHalf-style).
	assert.equal(cycleForStance(bam8, STANCE.READY, 15).cycle.firstFrame, 1 * 8 * 2);
});

test("cycleForStance: dead/empty cycles fall back to a block with art", () => {
	// MAIRG1 cycles 43–44 have firstFrame pointers beyond the 549-frame array.
	// Deviation (documented in sprites.js): GemRB would select the dead cycle
	// and draw nothing for that facing; we fall back to idle, then the first
	// block holding real art so demo monsters with one-block-of-art stay visible.
	const bam = synthBam(32); // 2 blocks × 16 orientations
	bam.cycles[1 * 16].firstFrame = bam.frames.length + 1; // READY orientation 0 dead
	const fb = cycleForStance(bam, STANCE.READY, 0);
	assert.deepEqual(fb, { cycle: bam.cycles[0], block: 0, once: false }); // block 1 empty → block 0
	// Orientation 1 never falls back.
	assert.equal(cycleForStance(bam, STANCE.READY, 1).block, 1);
	// Placeholder-only cycles (demo empty art) count as no art and fall back.
	const ph = synthBam(48); // 3 blocks × 16 orientations
	for (let c = 16; c < 32; c++)
		for (let i = 0; i < ph.cycles[c].framesCount; i++)
			ph.frames[ph.cycles[c].firstFrame + i] = { w: 1, h: 1 };
	assert.equal(cycleForStance(ph, STANCE.WALK, 0).block, 0);
	assert.equal(cycleForStance({ frames: [], cycles: [] }, STANCE.READY, 0), null);
});

/** Minimal 24bpp BI_RGB BMP (bottom-up rows) for the mpalette fetch test. */
function bmp24(rows) {
	const h = rows.length;
	const w = rows[0].length;
	const stride = (w * 3 + 3) & ~3;
	const size = 54 + stride * h;
	const bytes = new Uint8Array(size);
	const dv = new DataView(bytes.buffer);
	bytes[0] = 0x42;
	bytes[1] = 0x4d; // "BM"
	dv.setUint32(2, size, true);
	dv.setUint32(10, 54, true);
	dv.setUint32(14, 40, true); // BITMAPINFOHEADER
	dv.setInt32(18, w, true);
	dv.setInt32(22, h, true); // positive → bottom-up rows
	dv.setUint16(26, 1, true);
	dv.setUint16(28, 24, true);
	dv.setUint32(30, 0, true); // BI_RGB
	for (let y = 0; y < h; y++) {
		for (let x = 0; x < w; x++) {
			const v = rows[y][x];
			const o = 54 + (h - 1 - y) * stride + x * 3;
			bytes[o] = v;
			bytes[o + 1] = v;
			bytes[o + 2] = v; // BGR
		}
	}
	return bytes;
}

test("bodyPaletteFor: PALETTE 0 bodies get the paperdoll palette (CharAnimations.cpp:549–551)", async () => {
	// 16-wide BMP → two gradient rows like a miniature MPALETTE.BMP.
	const sched = schedulerWith({
		MPALETTE: bmp24([
			[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15],
			[16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31],
		]),
	});
	const row = { paletteType: "0" };
	const pal = await bodyPaletteFor(sched, row, [0, 1, 0, 0, 0, 0, 0]);
	assert.ok(pal, "PALETTE 0 body must get a paperdoll palette");
	assert.deepEqual(pal.get(0), [0, 0, 0, 0]); // color key stays transparent
	assert.deepEqual(pal.get(1), [0, 0, 0, 255]); // shadow slot opaque black
	assert.deepEqual(pal.get(0x04), [0, 0, 0, 255]); // metal←colors[0]=0 row0 entry0
	assert.deepEqual(pal.get(0x10), [16, 16, 16, 255]); // minor←colors[1]=1 row1 entry0
	// PALETTE "1" rows keep the embedded BAM palette → null override (:508–517).
	assert.equal(await bodyPaletteFor(sched, { paletteType: "1" }, [0, 0, 0, 0, 0, 0, 0]), null);
	// Missing gradient table → null (embedded fallback, documented deviation).
	assert.equal(await bodyPaletteFor(schedulerWith({}), row, [0, 0, 0, 0, 0, 0, 0]), null);
	// No avatar row at all (AM fallback path) → embedded.
	assert.equal(await bodyPaletteFor(sched, null, [0, 0, 0, 0, 0, 0, 0]), null);
});

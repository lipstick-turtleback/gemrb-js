// Unit tests for the host-side sprite resolver (apps/web/sprites.js).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import { test } from "node:test";
import {
	advanceAnimation,
	avatarPrefixForAnim,
	createAnimation,
	demoBodyPrefix,
	orientationFrame,
	resolveActorBody,
	stanceBlocks,
	stanceCycle,
	standingCycle,
} from "./sprites.js";

// Minimal avatars table: hex row names, RESREF second (CharAnimations.cpp
// loads GemRB's unhardcoded avatars.2da the same way).
const AVATARS_TEXT = `2DA V2.0

    RESREF
0x2000  MSIR
0x7320  MAIR
0x7F35  MMIS
`;

const schedulerWith = (files) => ({
	async getBytes(resRef) {
		const hit = files[resRef.toUpperCase()];
		if (!hit) return null;
		return typeof hit === "string" ? new TextEncoder().encode(hit) : hit;
	},
});

test("avatarPrefixForAnim floors to the highest row <= animId", () => {
	// Build the parsed table through the real resolver path via resolveActorBody
	// below; here we test the pure lookup with a hand-built Table2da-like stub.
	const rows = new Map([
		["0X2000", ["", "MSIR"]],
		["0X7320", ["", "MAIR"]],
		["0X7F35", ["", "MMIS"]],
	]);
	const table = {
		rowNames: [...rows.keys()],
		rows,
		columns: ["", "RESREF"],
	};
	assert.equal(avatarPrefixForAnim(0x7320, table), "MAIR");
	assert.equal(avatarPrefixForAnim(0x7321, table), "MAIR"); // floor, not exact
	assert.equal(avatarPrefixForAnim(0x7319, table), "MSIR"); // highest <= target
	assert.equal(avatarPrefixForAnim(0x1fff, table), null); // below every row
	assert.equal(avatarPrefixForAnim(0, table), null);
});

test("demoBodyPrefix maps the AR0601 mephits, case-insensitive", () => {
	assert.equal(demoBodyPrefix("mepair01"), "MAIR");
	assert.equal(demoBodyPrefix("MEPSMO01"), "MSIR");
	assert.equal(demoBodyPrefix("mepste01"), "MMST");
	assert.equal(demoBodyPrefix("UNKNOWN1"), null);
	assert.equal(demoBodyPrefix(""), null);
});

test("resolveActorBody prefers avatars.2da, falls back to the demo map", async () => {
	const withTable = schedulerWith({ AVATARS: AVATARS_TEXT });
	// animId lands on the MAIR row → table path wins regardless of resref.
	const a = await resolveActorBody(withTable, { animId: 0x7320, creResRef: "" });
	assert.deepEqual(a, { resRef: "MAIRG1", source: "avatars" });

	// Demo has no avatars.2da → resref-keyed demo map.
	const noTable = schedulerWith({});
	const b = await resolveActorBody(noTable, { animId: 1020, creResRef: "MEPAIR01" });
	assert.deepEqual(b, { resRef: "MAIRG1", source: "demo-map" });

	const c = await resolveActorBody(noTable, { animId: 0, creResRef: "" });
	assert.equal(c, null);
});

test("demoBodyPrefix covers the AR0602 monster actors (probed against demo BAMs)", () => {
	assert.equal(demoBodyPrefix("igolfle1"), "MOGH"); // golem, flesh
	assert.equal(demoBodyPrefix("IGOLEM01"), "MOGM"); // generic golem → medium
	assert.equal(demoBodyPrefix("idjinni"), "MAIS"); // genie family
	assert.equal(demoBodyPrefix("IOTYUGH"), "MOTY");
	assert.equal(demoBodyPrefix("rielev"), "MEAE"); // summoned earth elemental
	assert.equal(demoBodyPrefix("meprad01"), "MMST");
	assert.equal(demoBodyPrefix("DSTHIEF"), null); // demo ships no humanoid art
});

test("resolveActorBody finds EE-style AM actor anims and guards the range", async () => {
	const noTable = schedulerWith({ AM2000A1: new Uint8Array(1), AM2300A: new Uint8Array(1) });
	// Dryad animID 0x2000 → AM2000A1 (probed in the demo KEY: 192x150 frames).
	const dryad = await resolveActorBody(noTable, { animId: 8192, creResRef: "IDRYAD01" });
	assert.deepEqual(dryad, { resRef: "AM2000A1", source: "demo-am" });
	// Howler 0x2300 ships only the single-group variant.
	const howler = await resolveActorBody(noTable, { animId: 8960, creResRef: "IDEMON01" });
	assert.deepEqual(howler, { resRef: "AM2300A", source: "demo-am" });
	// Below 0x2000 the AM files are spell effects → never actor bodies.
	const guarded = await resolveActorBody(schedulerWith({ AM0202A1: new Uint8Array(1) }), {
		animId: 0x202,
		creResRef: "",
	});
	assert.equal(guarded, null);
	// A real body map entry beats the AM heuristic.
	const both = schedulerWith({ AM2000A1: new Uint8Array(1) });
	const body = await resolveActorBody(both, { animId: 8192, creResRef: "MEPAIR01" });
	assert.deepEqual(body, { resRef: "MAIRG1", source: "demo-map" });
});

test("resolveActorBody parses the avatars table once per scheduler", async () => {
	let calls = 0;
	const scheduler = {
		async getBytes(resRef) {
			if (resRef.toUpperCase() !== "AVATARS") return null;
			calls++;
			return new TextEncoder().encode(AVATARS_TEXT);
		},
	};
	await resolveActorBody(scheduler, { animId: 0x7320, creResRef: "" });
	await resolveActorBody(scheduler, { animId: 0x7321, creResRef: "" });
	await resolveActorBody(scheduler, { animId: 0x2000, creResRef: "" });
	assert.equal(calls, 1);
});

test("standingCycle skips 1x1 placeholder cycles", () => {
	const bam = {
		frames: [
			{ w: 1, h: 1 },
			{ w: 1, h: 1 },
			{ w: 89, h: 110 },
			{ w: 86, h: 92 },
		],
		cycles: [
			{ firstFrame: 0, framesCount: 2 },
			{ firstFrame: 2, framesCount: 2 },
		],
	};
	assert.deepEqual(standingCycle(bam), { firstFrame: 2, framesCount: 2 });
	// A single-frame cycle is not a standing animation.
	assert.equal(
		standingCycle({ frames: [{ w: 9, h: 9 }], cycles: [{ firstFrame: 0, framesCount: 1 }] }),
		null,
	);
});

test("orientationFrame maps 16 dirs onto 11 orientations and folds garbage", () => {
	const count = 11;
	const frames = new Set();
	for (let f = 0; f < 16; f++) frames.add(orientationFrame(f, count));
	assert.equal(orientationFrame(0, count), 0);
	assert.equal(orientationFrame(15, count), 10); // last dir → last orientation
	for (const f of frames) assert.ok(f >= 0 && f < count);
	// Garbage orientations from AREs (e.g. 1702428676 in AR0601) stay in range.
	assert.ok(orientationFrame(1702428676, count) >= 0);
	assert.ok(orientationFrame(-3, count) >= 0);
	assert.equal(orientationFrame(4, 0), 0); // degenerate count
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

test("stanceBlocks groups consecutive cycles by equal framesCount", () => {
	// MAIRG1-shaped: blocks of 9 cycles at 11, 10, 20, 6 frames + 1 cycle at 40.
	const mk = (counts, dims) => {
		let off = 0;
		const frames = [];
		const cycles = counts.map((n) => {
			const c = { firstFrame: off, framesCount: n };
			for (let i = 0; i < n; i++) frames.push({ w: 90, h: 90 });
			off += n;
			return c;
		});
		if (dims) for (const [i, d] of dims) frames[i] = d;
		return { frames, cycles };
	};
	const bam = mk([11, 11, 11, 10, 10, 40]);
	const blocks = stanceBlocks(bam);
	assert.equal(blocks.length, 3);
	assert.deepEqual(
		blocks.map((b) => b.cycles.length),
		[3, 2, 1],
	);
	assert.equal(blocks[0].framesCount, 11);
	assert.deepEqual(blocks[1].cycles, [3, 4]);
});

test("stanceBlocks skips cycles whose frame range runs past the frame array", () => {
	// MAIRG1 cycles 43–44 have firstFrame pointers beyond the 549-frame array.
	const bam = {
		frames: Array.from({ length: 4 }, () => ({ w: 90, h: 90 })),
		cycles: [
			{ firstFrame: 0, framesCount: 2 },
			{ firstFrame: 2, framesCount: 2 },
			{ firstFrame: 4, framesCount: 2 }, // starts at the array end → dead
		],
	};
	const blocks = stanceBlocks(bam);
	assert.equal(blocks.length, 1);
	assert.equal(blocks[0].cycles.length, 2);
});

test("stanceBlocks marks placeholder-only blocks as not real", () => {
	// MFIEG1 ships most orientation cycles as 1×1 placeholders.
	const tiny = { w: 1, h: 1 };
	const bam = {
		frames: [tiny, tiny, tiny, tiny, { w: 90, h: 90 }, { w: 90, h: 90 }, tiny, tiny],
		cycles: [
			{ firstFrame: 0, framesCount: 2 },
			{ firstFrame: 2, framesCount: 2 },
			{ firstFrame: 4, framesCount: 2 },
			{ firstFrame: 6, framesCount: 2 },
		],
	};
	const blocks = stanceBlocks(bam);
	assert.equal(blocks.length, 1); // all four share framesCount 2
	assert.equal(blocks[0].cycles.length, 4);
	assert.deepEqual(blocks[0].realCycles, [2]); // only the third holds art
});

test("stanceCycle: stand = first real block, walk = the next real block", () => {
	const art = { w: 90, h: 90 };
	const mk = (counts) => {
		let off = 0;
		const frames = [];
		const cycles = counts.map((n) => {
			const c = { firstFrame: off, framesCount: n };
			for (let i = 0; i < n; i++) frames.push(art);
			off += n;
			return c;
		});
		return { frames, cycles };
	};
	const bam = mk([11, 11, 10, 10]); // block0 = stand (9→2 here), block1 = walk
	assert.equal(stanceCycle(bam, false).framesCount, 11);
	assert.equal(stanceCycle(bam, true).framesCount, 10);
	// Single-cycle BAMs (MMSTG1: one 40-frame loop) animate in every stance.
	const one = mk([4]);
	assert.equal(stanceCycle(one, false).framesCount, 4);
	assert.equal(stanceCycle(one, true).framesCount, 4);
	// Degenerate: no cycles at all.
	assert.equal(stanceCycle({ frames: [], cycles: [] }, false), null);
});

test("stanceCycle exposes the real orientation cycles of the chosen block", () => {
	const tiny = { w: 1, h: 1 };
	const art = { w: 90, h: 90 };
	const frames = [];
	const cycles = [];
	// block0: 3 cycles × 2 frames, only cycle index 1 has art
	for (let c = 0; c < 3; c++) {
		cycles.push({ firstFrame: frames.length, framesCount: 2 });
		frames.push(c === 1 ? art : tiny, c === 1 ? art : tiny);
	}
	const bam = { frames, cycles };
	const stand = stanceCycle(bam, false);
	assert.equal(stand.framesCount, 2);
	assert.deepEqual(stand.realCycles, [1]); // orientation picks from real only
});

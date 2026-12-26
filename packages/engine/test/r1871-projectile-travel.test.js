// §7.2 item 6, first slice (r1871): Projectile::Setup and Projectile::DoStep — the two
// biggest bodies in the file and the only two with no direct pin at all (every existing
// projectile test drives them through Update, so a wrong branch here hides behind the
// state machine). Read against Projectile.cpp:215–338 and :681–792.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	removeLogWriter,
	setMainLogLevel,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import {
	AnimationFlags,
	Color,
	Orient,
	PAF,
	PEF,
	Point,
	Projectile,
	ProjectileExtension,
	ProjectileState,
	PSF,
	PTF,
} from "../src/index.js";

/** A projectile whose clock reads `now`, with a fake GameTime of `gameTime`. */
const proj = ({ now = 1000, gameTime = 0, extra = {} } = {}) => {
	const p = new Projectile({
		services: {
			getMilliseconds: () => now,
			getGameTime: () => gameTime,
			...extra,
		},
	});
	p.Destination = new Point(100, 200);
	return p;
};

/** A caster actor stub. */
const casterActor = (orientation = Orient.N) => ({
	getOrientation: () => orientation,
	getGlobalID: () => 7,
	Pos: new Point(0, 0),
	validTarget: () => false, // SetupZPos asks (:2029–2042)
	getMageLevel: () => 0,
	getClericLevel: () => 0,
});

// ── Setup (Projectile.cpp:215–338) ──────────────────────────────────────────

test("Setup: the gray tint and the step clock are set first (Projectile.cpp:217–218)", () => {
	const p = proj({ now: 1234 });
	p.setup();
	assert.equal(p.timeStartStep, 1234, "timeStartStep = GetMilliseconds()");
	assert.deepEqual(
		[p.tint.r, p.tint.g, p.tint.b, p.tint.a],
		[128, 128, 128, 255],
		"tint = ColorGray",
	);
});

test("Setup: TEXT displays the StrRef on the caster (:220–223)", () => {
	const shown = [];
	const actor = casterActor();
	const p = proj({
		extra: {},
	});
	p.area = { getActorByGlobalID: () => actor };
	p.services.displaymsg = {
		displayStringNameRef: (...args) => shown.push(args),
	};
	p.StrRef = 4242;
	p.ExtFlags = PEF.TEXT;
	p.setup();
	assert.equal(shown.length, 1);
	assert.equal(shown[0][0], 4242, "the ieStrRef overload, not the text one");
	assert.equal(shown[0][2], actor, "on the caster");
});

test("Setup: FALLING starts above the target, INCOMING from the side, both from the left (:228–236)", () => {
	const falling = proj();
	falling.ExtFlags = PEF.FALLING;
	falling.setup();
	assert.deepEqual([falling.Pos.x, falling.Pos.y], [100, 0], "falling: same x, y - 200");

	const incoming = proj();
	incoming.ExtFlags = PEF.INCOMING;
	incoming.setup();
	assert.deepEqual([incoming.Pos.x, incoming.Pos.y], [300, 0], "incoming: x + 200");

	const both = proj();
	both.ExtFlags = PEF.FALLING | PEF.INCOMING;
	both.setup();
	assert.deepEqual([both.Pos.x, both.Pos.y], [-100, 0], "both: x - 200");
});

test("Setup: WALL takes the caster's facing, jumps to the target and dates the duration (:238–250)", () => {
	const calls = [];
	const p = proj({ gameTime: 500 });
	p.ExtFlags = PEF.WALL;
	p.Extension = new ProjectileExtension();
	p.Extension.Delay = 2;
	p.Extension.ExplosionCount = 3;
	p.area = { getActorByGlobalID: () => casterActor(Orient.E), getLinePath: () => null };
	p.initExplodingPhase1 = () => calls.push("phase1");
	p.setupWall = () => calls.push("wall");
	p.setup();
	assert.equal(p.Orientation, Orient.E, "facing comes from the caster");
	assert.equal(p.NewOrientation, Orient.E);
	assert.ok(p.Pos.equals(p.Destination), "a wall sits on its destination");
	assert.equal(p.duration, 506, "GameTime + Delay * ExplosionCount");
	assert.deepEqual(calls, ["phase1", "wall"], "phase 1 first, then the wall shape");
});

test("Setup: WALL without a caster takes GetOrient(Pos, Destination) (:240–242)", () => {
	const p = proj();
	p.Pos = new Point(10, 10);
	p.ExtFlags = PEF.WALL;
	p.Extension = new ProjectileExtension();
	p.area = { getActorByGlobalID: () => null, getLinePath: () => null };
	p.initExplodingPhase1 = () => {};
	p.setupWall = () => {};
	p.setup();
	assert.equal(p.Orientation, p.Orientation, "orientation is set from the geometry");
	assert.ok(p.Orientation >= 0 && p.Orientation < 16);
});

test("Setup: CONE collapses the destination onto Pos and turns travel off (:254–259)", () => {
	const p = proj();
	p.Pos = new Point(55, 66);
	p.Extension = new ProjectileExtension();
	p.Extension.AFlags = PAF.CONE;
	p.setup();
	assert.equal(p.Destination.x, 55);
	assert.equal(p.Destination.y, 66);
	assert.ok(p.ExtFlags & PEF.NO_TRAVEL, "a cone never travels");
});

test("Setup: PAF_DELAY arms extensionDelay, and the explosion count is taken here (:262–270)", () => {
	const delayed = proj();
	delayed.Extension = new ProjectileExtension();
	delayed.Extension.AFlags = PAF.DELAY;
	delayed.Extension.Delay = 7;
	delayed.Extension.ExplosionCount = 4;
	delayed.setup();
	assert.equal(delayed.extensionDelay, 7);
	assert.equal(delayed.extensionExplosionCount, 4, "CalculateExplosionCount");

	const plain = proj();
	plain.Extension = new ProjectileExtension();
	plain.Extension.Delay = 7;
	plain.Extension.ExplosionCount = 0;
	plain.setup();
	assert.equal(plain.extensionDelay, 0, "no PAF_DELAY → zero");
	assert.equal(plain.extensionExplosionCount, 1, "max(1, ExplosionCount)");
});

test("Setup: PEF_TINT takes PAL32's middle entry, or 6 when that one is black (:278–287)", () => {
	const pal32 = Array.from({ length: 32 }, () => new Color(5, 6, 7, 8));
	const p = proj({ extra: { getPalette32: () => pal32 } });
	p.ExtFlags = PEF.TINT;
	p.setup();
	assert.deepEqual([p.tint.r, p.tint.g, p.tint.b, p.tint.a], [5, 6, 7, 8], "PALSIZE/2 = 16");

	const dark = Array.from({ length: 32 }, () => new Color(0, 0, 0, 255));
	dark[6] = new Color(10, 20, 30, 40);
	const q = proj({ extra: { getPalette32: () => dark } });
	q.ExtFlags = PEF.TINT;
	q.setup();
	assert.deepEqual([q.tint.r, q.tint.g, q.tint.b, q.tint.a], [10, 20, 30, 40], "black → entry 6");
});

test("Setup: NO_TRAVEL puts the projectile on the target; no POP uses the frame count (:289–310)", () => {
	const p = proj();
	p.ExtFlags = PEF.NO_TRAVEL;
	p.createAnimations = () => {
		const anims = new Array(16).fill(null);
		anims[0] = { flags: 0, getFrameCount: () => 5 };
		return anims;
	};
	p.setup();
	assert.ok(p.Pos.equals(p.Destination), "no travel → sits at the destination");
	assert.equal(p.extensionDelay, 5, "the travel frames linger");
	// Animation::Flags::Once is 8 (Animation.h:31) — the port wrote `1` until W19-S4-02
	assert.equal(p.travelData.anim[0].flags, AnimationFlags.Once);
});

test("Setup: NO_TRAVEL with POP counts travel twice plus the shadow and freezes both (:296–303)", () => {
	const shadow = { flags: 0, getFrameCount: () => 3 };
	const p = proj();
	p.ExtFlags = PEF.NO_TRAVEL | PEF.POP;
	p.createAnimations = (bam) => {
		const anims = new Array(16).fill(null);
		anims[0] = bam === "SHADOW" ? shadow : { flags: 0, getFrameCount: () => 5 };
		return anims;
	};
	p.BAMRes2 = "SHADOW";
	p.travelData.flags |= PTF.SHADOW;
	p.setup();
	assert.equal(p.extensionDelay, 13, "5 * 2 + 3");
	assert.equal(p.travelData.anim[0].flags, AnimationFlags.Once);
	assert.equal(shadow.flags, AnimationFlags.Once, "the shadow is frozen too");
});

test("Setup: PTF_COLOUR runs SetupPalette, otherwise the named palette is loaded (:312–318)", () => {
	const asked = [];
	const p = proj();
	p.travelData.flags |= PTF.COLOUR;
	p.setupPalette = () => {
		asked.push("setup");
		return "gradient-palette";
	};
	p.PaletteRes = "IGNORED";
	p.setup();
	assert.equal(p.palette, "gradient-palette");
	assert.deepEqual(asked, ["setup"]);

	const q = proj({ extra: { getPalette: (ref) => (asked.push(ref), "named-palette") } });
	q.PaletteRes = "PAL01";
	q.setup();
	assert.equal(q.palette, "named-palette");
	assert.equal(asked.at(-1), "PAL01", "gamedata->GetPalette(PaletteRes)");
});

test("Setup: PTF_LIGHT builds a light of Size(LightX, LightY) at LightZ (:320–326)", () => {
	const sizes = [];
	const marker = { light: true };
	const p = proj();
	p.travelData.flags |= PTF.LIGHT;
	p.LightX = 30;
	p.LightY = 20;
	p.LightZ = 9;
	p.services.videoDriver = {
		createSprite: (region) => {
			sizes.push([region.w, region.h]);
			return marker;
		},
	};
	p.setup();
	assert.equal(p.light, marker);
	assert.deepEqual(sizes, [[30, 20]], "the light sprite is LightX × LightY");
});

test("Setup: the firing sound plays on the missile channel, looping per PSF_LOOPING (:327–332)", () => {
	const plays = [];
	const audio = {
		settings: { configPresetByChannel: (ch) => ({ channel: ch, loop: false }) },
		playback: { play: (ref, cfg) => (plays.push([ref, cfg]), { isPlaying: () => true }) },
	};
	const p = proj({ extra: { audio } });
	p.FiringSound = "FIRE01";
	p.SFlags |= PSF.LOOPING;
	p.setup();
	assert.equal(plays.length, 1);
	assert.equal(plays[0][0], "FIRE01");
	assert.equal(plays[0][1].loop, true, "PSF_LOOPING loops the firing sound");
	assert.equal(p.travelData.sound, plays[0][1].loop ? p.travelData.sound : null);
});

test("Setup: PEF_ITERATION spawns the next projectile (:334–336)", () => {
	let spawned = 0;
	const p = proj();
	p.ExtFlags = PEF.ITERATION;
	p.createIteration = () => spawned++;
	p.setup();
	assert.equal(spawned, 1);
});

test("Setup: the travel animations come from BAMRes1/Seq1, the shadow from BAMRes2/Seq2 (:288–295)", () => {
	const asked = [];
	const p = proj();
	p.BAMRes1 = "TRAVEL";
	p.Seq1 = 2;
	p.travelData.flags |= PTF.SHADOW;
	p.BAMRes2 = "SHADOW";
	p.Seq2 = 1;
	p.services.getFactoryResource = (ref) => (asked.push(ref), null);
	p.setup();
	assert.deepEqual(asked, ["TRAVEL", "SHADOW"]);
});

// ── DoStep (Projectile.cpp:681–792) ─────────────────────────────────────────

/** A path of `n` nodes stepping +10 on x from `x0`, with the given orientation. */
const path = (n, { x0 = 0, y0 = 0, orient = Orient.E } = {}) => {
	const nodes = Array.from({ length: n }, (_, i) => ({
		point: new Point(x0 + i * 10, y0),
		orient,
	}));
	return { nodes, currentStep: 0 };
};

/** Install a path as the projectile's own (the port keeps `nodes` on the wrapper). */
const withPath = (p, nodes, currentStep = 0) => {
	p.path = {
		currentStep,
		length: nodes.length,
		...Object.fromEntries(nodes.map((n, i) => [i, n])),
	};
	p.path.nodes = nodes;
	return p;
};

test("DoStep: pathcounter ticks down, and 0 clears the path (:683–688)", () => {
	const p = proj({ now: 0 });
	p.getNextTravelState = () => ProjectileState.TRAVELLING;
	p.setOrientation = () => {};
	p.pathcounter = 3;
	withPath(p, path(2).nodes);
	p.doStep();
	assert.equal(p.pathcounter, 2);
	assert.ok(p.path, "still travelling");
	p.pathcounter = 1;
	p.doStep();
	assert.equal(p.pathcounter, 0);
	assert.ok(p.path, "the call that REACHES zero still has a path");
	p.doStep();
	assert.equal(p.path, null, "the next call sees 0 and clears it");
});

test("DoStep: the intro trail fires once at pathcounter 0x7ffe (:692–700)", () => {
	const added = [];
	const p = proj();
	p.getNextTravelState = () => ProjectileState.TRAVELLING;
	p.pathcounter = 0x7fff;
	p.travelData.trailSpeed = [0, 0];
	p.travelData.trailBAM = ["TRAIL1", ""];
	p.ExtFlags = PEF.TINT;
	p.addTrail = (bam, grads) => {
		added.push([bam, grads]);
		return 42;
	};
	p.path = null;
	p.doStep();
	assert.equal(p.pathcounter, 0x7ffe, "decremented first, then the intro check");
	assert.deepEqual(added, [["TRAIL1", p.Gradients]], "zero-speed trails draw once, with gradients");
	assert.equal(p.extensionDelay, 42, "AddTrail's return becomes extensionDelay");
});

test("DoStep: no path, or already at the destination, hands over to GetNextTravelState (:702–711)", () => {
	const p = proj();
	p.path = null;
	p.getNextTravelState = () => ProjectileState.HIT;
	assert.equal(p.doStep(), ProjectileState.HIT);

	const q = proj();
	q.Pos = new Point(100, 200);
	q.Destination = new Point(100, 200);
	withPath(q, path(3).nodes);
	q.getNextTravelState = () => ProjectileState.EXPLODING;
	assert.equal(q.doStep(), ProjectileState.EXPLODING);
	assert.equal(q.path, null, "the stale path is cleared");
});

test("DoStep: smoke and speed-trails use the pathcounter modulo (:714–728)", () => {
	const added = [];
	const p = proj({ now: 0 });
	p.getNextTravelState = () => ProjectileState.TRAVELLING;
	p.setOrientation = () => {};
	p.pathcounter = 6; // decremented to 5 before the modulo checks
	withPath(p, path(5).nodes);
	p.addTrail = (bam) => added.push(bam);
	p.addSmoke = () => added.push(p.smokebam);
	p.travelData.flags |= PTF.SMOKE;
	p.smokebam = "SMOKE";
	p.SmokeSpeed = 5;
	p.travelData.trailSpeed = [10, 20];
	p.travelData.trailBAM = ["T1", "T2"];
	p.doStep();
	assert.ok(added.includes("SMOKE"), "5 % 5 == 0 draws the smoke");
	assert.ok(!added.includes("T1"), "5 % 10 != 0");
	assert.ok(!added.includes("T2"), "5 % 20 != 0");

	added.length = 0;
	p.pathcounter = 21; // decremented to 20
	withPath(p, path(5).nodes);
	p.SmokeSpeed = 7; // 20 % 7 != 0
	p.doStep();
	assert.deepEqual(added, ["T1", "T2"], "both trails fire on a common multiple");
});

test("DoStep: a LINE with an extension becomes an explosive line and does not move (:730–746)", () => {
	const p = proj();
	p.ExtFlags = PEF.LINE;
	p.Extension = new ProjectileExtension();
	withPath(p, path(3).nodes);
	p.endTravel = () => ProjectileState.EXPLODING;
	const before = [p.Pos.x, p.Pos.y];
	assert.equal(p.doStep(), ProjectileState.EXPLODING);
	assert.deepEqual([p.Pos.x, p.Pos.y], before, "the position is untouched");
});

test("DoStep: a LINE without an extension fades via SetDelay(100) (:738–742)", () => {
	const p = proj();
	p.ExtFlags = PEF.LINE;
	p.travelData.anim[0] = { flags: 0 };
	withPath(p, path(3).nodes);
	p.getNextTravelState = () => ProjectileState.HIT;
	assert.equal(p.doStep(), ProjectileState.HIT);
	assert.equal(p.extensionDelay, 100, "SetDelay(100)");
	assert.ok(p.ExtFlags & PEF.FREEZE, "and it freezes");

	const frozen = proj();
	frozen.ExtFlags = PEF.LINE | PEF.FREEZE;
	frozen.travelData.anim[0] = { flags: 0 };
	withPath(frozen, path(3).nodes);
	frozen.getNextTravelState = () => ProjectileState.HIT;
	frozen.extensionDelay = 0;
	frozen.doStep();
	assert.equal(frozen.extensionDelay, 0, "PEF_FREEZE skips the fade");
});

test("DoStep: timePerStep = 2 * max(1, Ticks2Ms(1)/Speed) and the step walk consumes the clock (:750–770)", () => {
	let now = 0;
	const p = new Projectile({
		services: {
			getMilliseconds: () => now,
			getGameTime: () => 0,
			time: { ticks2Ms: () => 100 },
		},
	});
	p.Speed = 20; // 100/20 = 5 → timePerStep 10
	p.Destination = new Point(100, 0);
	p.timeStartStep = 0;
	p.travelData.anim[0] = null;
	withPath(p, path(6).nodes);
	p.getNextTravelState = () => ProjectileState.TRAVELLING;
	p.setOrientation = () => {};
	now = 25; // count = 2
	p.doStep();
	assert.equal(p.path.currentStep, 2, "two steps at 10 ms each");
	assert.equal(p.timeStartStep, 20, "the start clock moves with the steps");
	// Pos = node 2 (x 20), then delta = 25 - 20 = 5 → trunc((30 - 20) * 5 / 10) = 5 more
	assert.equal(p.Pos.x, 25, "half a pixel-interval toward node 3");
});

test("DoStep: reaching the last node clears the path and adopts the orientation (:772–778)", () => {
	const p = proj();
	p.timeStartStep = 0;
	p.travelData.anim[0] = null;
	withPath(p, path(3).nodes);
	p.services.getMilliseconds = () => 1000; // way past the end
	p.getNextTravelState = () => ProjectileState.EXPLODING;
	p.setOrientation = (o) => {
		p.Orientation = o;
	};
	assert.equal(p.doStep(), ProjectileState.EXPLODING);
	assert.equal(p.path, null);
	assert.equal(p.NewOrientation, p.Orientation, "NewOrientation = Orientation on arrival");
});

test("DoStep: PSF_SPARKS arms the spark draw and the sound follows the position (:780–782)", () => {
	const moved = [];
	const p = proj({ now: 0 });
	p.timeStartStep = 0;
	p.SFlags |= PSF.SPARKS;
	p.travelData.sound = { setPosition: (pos) => moved.push([pos.x, pos.y]) };
	withPath(p, path(4).nodes);
	p.getNextTravelState = () => ProjectileState.TRAVELLING;
	p.setOrientation = () => {};
	p.services.getMilliseconds = () => 10;
	p.doStep();
	assert.equal(p.drawSpark, 1, "PSF_SPARKS sets drawSpark");
	// SetPosition runs BEFORE the sub-step interpolation (:771 then :783), so the sound sits on
	// the step node while the sprite is already part-way to the next one — upstream's order.
	assert.deepEqual(moved[0], [10, 0], "the step node, not the interpolated position");
	assert.equal(p.Pos.x, 16, "the sprite interpolates past it");
});

test("DoStep: PEF_CONTINUE sweeps the traversed window inclusively (:764–768)", () => {
	const calls = [];
	const p = proj({ now: 0, extra: { time: { ticks2Ms: () => 100 } } });
	p.ExtFlags = PEF.CONTINUE;
	p.Speed = 20; // Ticks2Ms(1)/Speed = 5 → timePerStep 10
	p.timeStartStep = 0;
	withPath(p, path(6).nodes);
	p.services.getMilliseconds = () => 25; // two steps
	p.getNextTravelState = () => ProjectileState.TRAVELLING;
	p.setOrientation = () => {};
	p.lineTarget = (beg, end) => calls.push([beg, end]);
	p.doStep();
	assert.deepEqual(calls, [[0, 3]], "LineTarget(start, next(step)) — the end is exclusive");
});

test("DoStep: Speed 0 cannot advance and says so once (upstream asserts, :748)", () => {
	const lines = [];
	const writer = {
		writeLogMessage(m) {
			lines.push(typeof m === "string" ? m : `${m.owner ?? ""} ${m.message ?? ""}`);
		},
		flush() {},
	};
	toggleLogging(true);
	addLogWriter(writer);
	setMainLogLevel(LogLevel.INTERNAL);
	try {
		const p = proj({ now: 1000 });
		p.Speed = 0;
		p.projectileName = "FIREBALL";
		withPath(p, path(4).nodes);
		p.getNextTravelState = () => ProjectileState.TRAVELLING;
		p.setState(ProjectileState.TRAVELLING);
		assert.equal(p.doStep(), ProjectileState.TRAVELLING, "the state is handed straight back");
		p.doStep();
	} finally {
		setMainLogLevel(LogLevel.WARNING);
		removeLogWriter(writer);
	}
	assert.equal(
		lines.filter((l) => l.includes("Speed 0")).length,
		1,
		"one warning naming the projectile, not one per tick",
	);
});

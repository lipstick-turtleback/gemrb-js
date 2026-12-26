// SPDX-License-Identifier: GPL-2.0-or-later
// Pins for the Projectile batch reviewed r1219: CopyEffectQueue (:1034–1102
// copy sites), GameTime seam (:1047,1718,1744), GetCastingOffset (:2109–2160),
// LineTarget (:1034–1102), SetTarget (:835–891), GetStartOffset (:2193–2252),
// SpawnFragments (:1476–1489), InitExplodingPhase1 (:1490–1557),
// GetNextExplosionState (:1715–1805), Update (:1303–1355). MissileSound/SOUND2
// law corrected this round (see projectile-missile-sound.test.js).

import assert from "node:assert/strict";
import test from "node:test";
import { GFFlags } from "@gemrb-js/formats/core/globals.js";
import { Orient } from "@gemrb-js/formats/core/Orientation.js";
import { RGBModifier } from "@gemrb-js/formats/core/Palette.js";
import { Point } from "@gemrb-js/formats/core/Region.js";
import { BlitFlags } from "@gemrb-js/formats/core/Sprite2D.js";
import { EffectQueue } from "../src/core/EffectQueue.js";
import {
	APF,
	copyEffectQueue,
	getCastingOffset,
	getEllipseSize,
	PAF,
	PEF,
	Projectile,
	ProjectileState,
	PTF,
	projectileGameTime,
} from "../src/core/Projectile.js";
import { P_HOLD, ScriptedAnimation } from "../src/core/ScriptedAnimation.js";
import { VEFObject } from "../src/core/VEFObject.js";

const mkProj = (services = {}) => new Projectile({ services });

test("copyEffectQueue mirrors the implicit copy (value-cloned effects + Owner)", () => {
	const eq = {
		services: {},
		effects: [{ fx: 1, clone: () => ({ fx: 1 }) }],
		Owner: { name: "caster" },
	};
	const copy = copyEffectQueue(eq);
	assert.deepEqual(copy.effects, [{ fx: 1 }]);
	assert.equal(copy.Owner, eq.Owner);
	copy.effects[0].fx = 99;
	assert.equal(eq.effects[0].fx, 1, "effects are cloned, not aliased (:1087 value copy)");
	copy.effects.push({ fx: 2, clone: () => ({ fx: 2 }) });
	assert.equal(eq.effects.length, 1, "original list untouched");
});

test("projectileGameTime resolves the DI seams, 0 without a game", () => {
	assert.equal(projectileGameTime({ getGameTime: () => 77 }), 77);
	assert.equal(projectileGameTime({ getGame: () => ({ gameTime: 42 }) }), 42);
	assert.equal(projectileGameTime({}), 0);
});

test("getCastingOffset: GA_BIGBAD table + east mirror (:2109–2160)", () => {
	assert.deepEqual([getCastingOffset(null).x, getCastingOffset(null).y], [0, 0]);
	const small = getCastingOffset({ validTarget: () => false, getOrientation: () => Orient.S });
	assert.deepEqual([small.x, small.y], [0, 0]);
	const big = (orient) => ({ validTarget: (f) => f === 131072, getOrientation: () => orient });
	assert.deepEqual(
		[getCastingOffset(big(Orient.S)).x, getCastingOffset(big(Orient.S)).y],
		[0xc, 0xa3],
	);
	assert.deepEqual(
		[getCastingOffset(big(Orient.W)).x, getCastingOffset(big(Orient.W)).y],
		[-0xe9, 0],
	);
	assert.deepEqual(
		[getCastingOffset(big(Orient.N)).x, getCastingOffset(big(Orient.N)).y],
		[-0xd, -0x90],
	);
	assert.deepEqual(
		[getCastingOffset(big(Orient.E)).x, getCastingOffset(big(Orient.E)).y],
		[0xe9, 0],
		"east half mirrors x",
	);
	assert.deepEqual(
		[getCastingOffset(big(Orient.NNE)).x, getCastingOffset(big(Orient.NNE)).y],
		[0x5d, -0x80],
		"NNE mirrors NNW",
	);
});

test("getStartOffset: PST short-circuit, big-monster, ellipse circle (:2193–2252)", () => {
	const p = mkProj();
	assert.deepEqual([p.getStartOffset(null).x, p.getStartOffset(null).y], [0, 0]);
	const pst = mkProj({ hasFeature: (f) => f === GFFlags.PST_STATE_FLAGS });
	const actor = {
		getAnims: () => ({ getCircleSize: () => 24 }),
		getOrientation: () => Orient.N,
		validTarget: () => false,
	};
	const pstOff = pst.getStartOffset(actor);
	assert.deepEqual([pstOff.x, pstOff.y], [0, 0], "PST has no casting offset");
	const ellipse = getEllipseSize(24);
	const nOff = p.getStartOffset(actor);
	assert.deepEqual([nOff.x, nOff.y], [0, -ellipse.h * 2], "N: two ellipse heights up");
	const bigActor = {
		getAnims: () => ({ getCircleSize: () => 24 }),
		getOrientation: () => Orient.SSW,
		validTarget: (f) => f === 131072,
	};
	const bigOff = p.getStartOffset(bigActor);
	assert.deepEqual([bigOff.x, bigOff.y], [-0x60, 0x97], "hardcoded offset wins");
});

test("lineTarget: group scan, hit law, immunity, SOUND-free (:1034–1102)", () => {
	const hits = [];
	const owners = [];
	const colorMods = [];
	// The sweep copies into a REAL EffectQueue; intercept the two apply-side
	// methods for this test only.
	const proto = EffectQueue.prototype;
	const origAdd = proto.addAllEffects;
	const origSet = proto.setOwner;
	proto.addAllEffects = (t, pos) => {
		hits.push([t.getGlobalID(), pos.x, pos.y]);
	};
	proto.setOwner = function (o) {
		owners.push(o);
		this.Owner = o;
	};
	try {
		const target = {
			Pos: { x: 5, y: 0 },
			getGlobalID: () => 2,
			setColorMod: (alpha, mode, speed, rgb) => colorMods.push([alpha, mode, speed, rgb]),
		};
		const caster = { Pos: { x: 0, y: 0 }, getGlobalID: () => 1 };
		const p = mkProj({ getGameTime: () => 100 });
		p.projectileName = "scorcher";
		p.Caster = 1;
		p.ExtFlags = PEF.LINE | PEF.RGB;
		p.Extension = { Delay: 10 };
		p.ColorSpeed = 5;
		p.RGB = { r: 1, g: 2, b: 3 };
		p.effects = {
			services: {},
			effects: [{ fx: 1, clone: () => ({ fx: 1 }) }],
			Owner: null,
			setOwner: () => {},
			checkImmunity: () => 1,
			addAllEffects: () => {},
		};
		p.area = {
			getActorsInRect: () => [target],
			getActorByGlobalID: (id) => (id === 1 ? caster : null),
		};
		p.path = [
			{ point: { x: 0, y: 0 }, orient: 5 },
			{ point: { x: 10, y: 0 }, orient: 5 },
		];
		p.lineTarget();
		assert.deepEqual(hits, [[2, 5, 0]], "actor on the segment is hit once");
		assert.equal(p.lineTargets.get(2), 100, "lineTargets stamp GameTime");
		assert.deepEqual(owners, [caster], "copied queue owner = original caster (:1088)");
		assert.deepEqual(colorMods, [[0xff, RGBModifier.ADD, 5, p.RGB]], "PEF_RGB tint (:1089–1091)");

		// recently hit: threshold targetTime + Delay - Delay/2 (LINE) > GameTime
		p.lineTargets.set(2, 100);
		hits.length = 0;
		p.lineTarget();
		assert.equal(hits.length, 0, "recent hit skipped (:1069 + hasBeenHitRecently)");
		p.lineTargets.set(2, 85); // 85+10-5 = 90 <= 100 → outside threshold
		p.lineTarget();
		assert.equal(hits.length, 1, "outside the delay window hits again");

		// immunity blocks
		p.effects.checkImmunity = () => 0;
		hits.length = 0;
		p.lineTargets.clear();
		p.lineTarget();
		assert.equal(hits.length, 0, "CheckImmunity <= 0 skips (:1085)");

		// caster is never hit
		p.effects.checkImmunity = () => 1;
		p.lineTargets.clear();
		p.area.getActorsInRect = () => [caster];
		p.lineTarget();
		assert.equal(hits.length, 0, "caster skipped (:1066)");

		// no path → warning, no crash
		const bare = mkProj();
		bare.path = null;
		assert.doesNotThrow(() => bare.lineTarget());
		// null effects guard (:1041)
		const noFx = mkProj();
		noFx.path = [{ point: { x: 0, y: 0 }, orient: 5 }];
		noFx.effects = null;
		assert.doesNotThrow(() => noFx.lineTarget());
	} finally {
		proto.addAllEffects = origAdd;
		proto.setOwner = origSet;
	}
});

test("setTarget: point overload, fake, missing actor, CONTINUE re-aim (:835–891)", () => {
	const replans = [];
	const p = mkProj();
	p.nextTarget = (pt) => replans.push(pt);
	p.setTarget({ x: 5, y: 5 });
	assert.equal(p.Target, 0);
	assert.deepEqual(replans, [{ x: 5, y: 5 }], ":835–839");
	p.setTarget(77, true);
	assert.equal(p.Target, 0, "fake leaves Target 0 (:846)");
	assert.equal(p.FakeTarget, 77, ":847");

	p.area = { getActorByGlobalID: () => null };
	p.state = ProjectileState.TRAVELLING;
	p.setTarget(9);
	assert.equal(p.state, ProjectileState.EXPIRED, ":854–856");

	const target = { Pos: new Point(100, 0) };
	p.area = { getActorByGlobalID: (id) => (id === 9 ? target : null) };
	p.ExtFlags = PEF.CONTINUE;
	p.Origin = new Point(0, 0);
	p.Pos = new Point(0, 0); // the path starts here, so the aim does too (BOLT-1)
	p.Range = 30;
	p.setTarget(9);
	assert.deepEqual(
		[replans.at(-1).x, replans.at(-1).y],
		[480, 0],
		"CONTINUE aims 30ft past along Origin→target (:859–865)",
	);
	assert.equal(p.Target, 0, "point overload cleared Target (:837)");

	// target moved → replan path
	p.ExtFlags = 0;
	p.Destination = { x: 0, y: 0 };
	p.setTarget(9);
	assert.deepEqual([replans.at(-1).x, replans.at(-1).y], [100, 0], ":868–869");

	// LINE: caster reorientation + start-offset sync (:874–889)
	const faceSpy = [];
	const caster = {
		Pos: { x: 0, y: 0 },
		getOrientation: () => Orient.N,
		setOrientation: (from, to, hard) => faceSpy.push([from.x, to.x, hard]),
		getAnims: () => ({ getCircleSize: () => 24 }),
		validTarget: () => false,
	};
	p.ExtFlags = PEF.LINE;
	p.Destination = { x: 100, y: 0 }; // target unmoved
	p.Caster = 1;
	p.Pos = { x: 0, y: 0 };
	p.area = { getActorByGlobalID: (id) => (id === 1 ? caster : id === 9 ? target : null) };
	p.setTarget(9);
	assert.deepEqual(faceSpy, [[0, 100, false]], "caster faces the target (:880–882)");
	const ellipse = getEllipseSize(24);
	assert.deepEqual([caster.Pos.x, caster.Pos.y], [0, 0]);
	assert.deepEqual(
		[p.Pos.x, p.Pos.y],
		[0, -ellipse.h * 2],
		"Pos = caster.Pos + start offset (:885–886)",
	);
	assert.deepEqual(
		[replans.at(-1).x, replans.at(-1).y],
		[100, 0],
		"path replanned from the new Pos",
	);
});

test("spawnFragments: strict circle over the tile grid (:1476–1489)", () => {
	const p = mkProj();
	const spawned = [];
	p.spawnFragment = (pt) => spawned.push([pt.x, pt.y]);
	p.Pos = { x: 100, y: 200 };
	p.spawnFragments({ ExplosionRadius: 16, tileCoord: { x: 16, y: 16 } });
	assert.deepEqual(spawned, [[100, 200]], "only the centre cell passes i*i+j*j<r*r");
	spawned.length = 0;
	p.spawnFragments({ ExplosionRadius: 32, tileCoord: { x: 16, y: 16 } });
	assert.equal(spawned.length, 9, "i/j run -32..16; 7 cells on/outside the strict circle excluded");
});

test("initExplodingPhase1: sound, vvc vef/tint/hold/twin (:1490–1557)", () => {
	const calls = [];
	const vvc = {
		Tint: null,
		Transparency: 0,
		setPalette: (c) => calls.push(["palette", c]),
		setOrientation: (o) => calls.push(["orient", o]),
		setPos: (pt) => calls.push(["pos", pt.x, pt.y]),
		setDefaultDuration: (d) => calls.push(["duration", d]),
		setSound: (p, res) => calls.push(["sound", p, res]),
		playOnce: () => calls.push(["playOnce"]),
		setBlend: () => calls.push(["blend"]),
	};
	const vef = { getSingleObject: () => vvc };
	const cells = [];
	const p = mkProj({
		getVEFObject: () => vef,
		getPalette32: () => Array.from({ length: 32 }, (_, i) => i),
		getScriptedAnimation: () => null,
		getGameTime: () => 100,
	});
	p.Pos = { x: 40, y: 60 };
	p.Orientation = 3;
	p.duration = 120;
	p.ExtFlags = PEF.TRAIL | PEF.WALL;
	p.explosionSound = (ref) => calls.push(["explosion", ref]);
	p.area = { addVVCell: (c) => cells.push(c) };
	p.Extension = {
		AFlags: PAF.VVC,
		APFlags: APF.VVCPAL | APF.TINT,
		ExplColor: 7,
		VVCRes: "boom.vvc",
		SoundRes: "snd",
		AreaSound: "area",
	};
	p.initExplodingPhase1();
	assert.deepEqual(calls[0], ["explosion", "snd"], ":1492 sound first");
	assert.deepEqual(calls[1], ["orient", 3], "trail orientation (:1526–1528)");
	assert.deepEqual(calls[2], ["pos", 40, 60], ":1530");
	assert.equal(vvc.Tint, 16, "pal32[PALSIZE/2] = pal32[16] (:1517–1518)");
	assert.ok(vvc.Transparency & BlitFlags.COLOR_MOD, ":1519");
	assert.deepEqual(
		calls.find((c) => c[0] === "duration"),
		["duration", 20],
		"wall hold: duration - GameTime (:1533)",
	);
	assert.deepEqual(
		calls.find((c) => c[0] === "sound"),
		["sound", P_HOLD, "area"],
		":1534",
	);
	assert.deepEqual(cells, [vef], "vef (not the bare vvc) added (:1541)");
	assert.deepEqual([vef.Pos.x, vef.Pos.y], [40, 60], "sorted by the blast's own place");

	// non-wall → playOnce; SPCOMEX1 twin hack (:1548–1555)
	const p2 = mkProj({
		getVEFObject: () => null,
		getScriptedAnimation: (ref) =>
			ref === "SPCOMEX2"
				? { ...vvc, setPos: () => {}, playOnce: () => {}, setBlend: () => {} }
				: vvc,
		getGameTime: () => 0,
	});
	p2.Pos = { x: 1, y: 2 };
	p2.explosionSound = () => {};
	p2.ExtFlags = 0;
	p2.area = { addVVCell: (c) => cells.push(c) };
	p2.Extension = { AFlags: PAF.VVC, APFlags: 0, VVCRes: "SPCOMEX1", SoundRes: "", AreaSound: "" };
	calls.length = 0;
	p2.initExplodingPhase1();
	assert.ok(
		calls.some((c) => c[0] === "playOnce"),
		"play-once outside walls (:1536)",
	);
	assert.equal(cells.length, 3, "original + SPCOMEX2 twin added (:1548–1554)");

	// no vvc at all → warn, no crash
	const p3 = mkProj({ getVEFObject: () => null, getScriptedAnimation: () => null });
	p3.explosionSound = () => {};
	p3.Extension = { AFlags: PAF.VVC, VVCRes: "missing" };
	assert.doesNotThrow(() => p3.initExplodingPhase1());
});

test("getNextExplosionState: delay, phase flip, wall burn (:1715–1805)", () => {
	const mk = () => {
		const p = mkProj({
			getGameTime: () => 100,
			setScreenShake: (pt, t) => p.shakes.push([pt.x, t]),
		});
		p.shakes = [];
		const calls = [];
		p.stopSound = () => calls.push("stopSound");
		p.updateChildren = () => calls.push("updateChildren");
		p.secondaryTarget = () => calls.push("secondaryTarget");
		p.initExplodingPhase1 = () => calls.push("initPhase1");
		p.explosionSound = (ref) => calls.push(`sound:${ref}`);
		p.spawnFragment = () => calls.push("fragment");
		p.spawnFragments = () => calls.push("fragments");
		p.spawnChildren = () => calls.push("children");
		p.lineTarget = () => calls.push("lineTarget");
		p.setTarget = () => calls.push("setTarget");
		p.Extension = {
			AFlags: PAF.SECONDARY,
			APFlags: 0,
			FragProjIdx: 2,
			Delay: 9,
			Spread: 0,
			SoundRes: "snd",
			AreaSound: "area",
			VVCRes: "*",
		};
		return { p, calls };
	};
	const { p, calls } = mk();

	p.Extension = null;
	assert.equal(p.getNextExplosionState(), ProjectileState.EXPIRED, ":1717–1719");
	p.Extension = {
		AFlags: 0,
		APFlags: 0,
		FragProjIdx: 0,
		Delay: 9,
		Spread: 0,
		SoundRes: "",
		AreaSound: "",
	};

	p.state = ProjectileState.EXPLODING;
	p.extensionDelay = 3;
	assert.equal(p.getNextExplosionState(), ProjectileState.EXPLODING, "delay ticks (:1725–1734)");
	assert.equal(p.extensionDelay, 2);
	assert.deepEqual(calls.slice(0, 2), ["stopSound", "updateChildren"], ":1721–1722");
	assert.ok(!calls.includes("secondaryTarget"), "delayed tick stops early");
	p.ExtFlags = PEF.LINE;
	p.services.getGameTime = () => 105; // %5 === 0 → throttled scorch re-hit (:1731)
	p.getNextExplosionState();
	assert.ok(calls.includes("lineTarget"), "LINE tick %5 re-targets (:1731–1733)");

	// EXPLODING → phase1 once, then EXPLODING_AGAIN
	const s2 = mk();
	s2.p.state = ProjectileState.EXPLODING;
	s2.p.extensionExplosionCount = 2;
	assert.equal(s2.p.getNextExplosionState(), ProjectileState.EXPLODING_AGAIN, ":1783–1785");
	assert.ok(s2.calls.includes("initPhase1"));
	assert.ok(s2.calls.includes("secondaryTarget"), ":1757");
	assert.ok(s2.calls.includes("fragment"), "PAF_SECONDARY+FragProjIdx non-tiled (:1769–1774)");
	assert.equal(s2.p.extensionExplosionCount, 1, ":1738–1739 decrement");
	assert.equal(s2.p.extensionDelay, 9, "Delay armed (:1799–1800)");

	// EXPLODING_AGAIN → area sound; count exhausted → BURNING_DOWN
	const s3 = mk();
	s3.p.state = ProjectileState.EXPLODING_AGAIN;
	s3.p.extensionExplosionCount = 0;
	assert.equal(s3.p.getNextExplosionState(), ProjectileState.BURNING_DOWN, ":1801–1802");
	assert.ok(s3.calls.includes("sound:area"), ":1787 AreaSound");
	assert.ok(!s3.calls.includes("initPhase1"), "phase1 only in EXPLODING");

	// shake (:1759–1762)
	const s4 = mk();
	s4.p.Shake = 4;
	s4.p.state = ProjectileState.EXPLODING_AGAIN;
	s4.p.getNextExplosionState();
	assert.deepEqual(s4.p.shakes, [[4, 4]]);
	assert.equal(s4.p.Shake, 0);

	// wall: delay=5, duration passed → burn (:1794–1798)
	const s5 = mk();
	s5.p.ExtFlags = PEF.WALL;
	s5.p.duration = 90;
	s5.p.state = ProjectileState.EXPLODING;
	assert.equal(s5.p.getNextExplosionState(), ProjectileState.BURNING_DOWN);
	assert.equal(s5.p.extensionDelay, 5, ":1795");
	assert.ok(!s5.calls.includes("initPhase1"), "walls init immediately, not here (:1784)");
});

test("update: state dispatch and gates (:1303–1355)", () => {
	const p = mkProj();
	const calls = [];
	p.setup = () => calls.push("setup");
	p.doStep = () => ProjectileState.HIT;
	p.checkTrigger = () => ProjectileState.EXPLODING;
	p.getNextExplosionState = () => ProjectileState.BURNING_DOWN;
	p.updateChildren = () => calls.push("updateChildren");
	p.setTarget = (t, fake) => calls.push(`setTarget:${t}:${fake}`);

	p.state = ProjectileState.EXPIRED;
	p.update();
	assert.equal(calls.length, 0, ":1305–1307");

	p.state = ProjectileState.NEW;
	p.update();
	assert.deepEqual(calls, ["setup"], "Setup then TRAVELLING (:1309–1313)");
	assert.equal(p.state, ProjectileState.TRAVELLING);

	p.update({ isFreezed: () => true });
	assert.deepEqual(calls, ["setup"], "freeze gate (:1315–1318)");

	p.update({ getGame: () => ({ isTimestopActive: () => true }) });
	assert.deepEqual(calls, ["setup"], "timestop gate (:1320–1323)");
	p.travelData.flags = PTF.TIMELESS;
	p.Target = 5;
	p.state = ProjectileState.TRAVELLING;
	p.update({ getGame: () => ({ isTimestopActive: () => true }) });
	assert.ok(calls.includes("setTarget:5:false"), "timeless projectiles still run (:1321)");
	assert.equal(p.state, ProjectileState.HIT, "doStep (:1331–1334)");

	p.state = ProjectileState.AWAITING_TRIGGER;
	p.Extension = { TriggerRadius: 3 };
	p.update();
	assert.equal(p.state, ProjectileState.EXPLODING, "checkTrigger (:1335–1337)");

	p.update(); // EXPLODING: checkTrigger keeps it → GetNextExplosionState (:1338–1345)
	assert.equal(p.state, ProjectileState.BURNING_DOWN);

	p.state = ProjectileState.BURNING_DOWN;
	p.children = [];
	p.update();
	assert.ok(calls.includes("updateChildren"), ":1347–1348");
	assert.equal(p.state, ProjectileState.EXPIRED, "children empty → expired (:1349–1351)");
});

test("an explosion's animation stays in its wrapper, at the blast (VEFMOVE-1)", () => {
	const game = { gameTime: 100 };
	const sca = new ScriptedAnimation({ game });
	sca.ResName = "SPHOLY";
	const vef = new VEFObject(sca, { game });
	const cells = [];
	const p = mkProj({ getVEFObject: () => vef, getGameTime: () => 100 });
	p.Pos = { x: 1200, y: 900 };
	p.explosionSound = () => {};
	p.area = { addVVCell: (c) => cells.push(c) };
	p.Extension = { AFlags: PAF.VVC, APFlags: 0, VVCRes: "SPHOLY" };
	p.initExplodingPhase1();
	assert.deepEqual(cells, [vef]);
	assert.equal(vef.getSingleObject(), sca, "what is drawn is the animation that was set up");
	assert.deepEqual([sca.Pos.x, sca.Pos.y], [1200, 900]);
	assert.equal(vef.Pos.y, 900);
});

test("a composite explosion is placed, not refused (VEFPLAY-1)", () => {
	const vef = new VEFObject(null, { game: { gameTime: 0 } });
	vef.addEntry("SPCOMEX1", 0, 0, { x: 0, y: 0 }, 1, 0);
	const cells = [];
	const p = mkProj({ getVEFObject: () => vef, getGameTime: () => 0 });
	p.Pos = { x: 700, y: 800 };
	p.explosionSound = () => {};
	p.area = { addVVCell: (c) => cells.push(c) };
	p.Extension = { AFlags: PAF.VVC, APFlags: 0, VVCRes: "SPCOMEX" };
	p.initExplodingPhase1();
	assert.deepEqual(cells, [vef]);
	assert.deepEqual([vef.Pos.x, vef.Pos.y], [700, 800]);
});

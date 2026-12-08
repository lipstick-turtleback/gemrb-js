// Batch 18 wave-6 Projectile stage 1 (round 394): the .pro data shape, the
// enums/flags (ProHeights/ProjectileState/PSF/PEF/PTF), ConeShape geometry,
// and the simple accessors/geometry (GetHeight, SetupZPos, PointInRadius,
// InCone, FailedIDS, SetGradient, StaticTint, Cleanup). Movement/explosion/
// drawing are stage 2.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	ConeShape,
	GA,
	PAF,
	PEF,
	Point,
	ProHeights,
	Projectile,
	ProjectileExtension,
	ProjectileState,
	PSF,
	PTF,
	ScriptableType,
} from "../src/index.js";

// ── data shape ──────────────────────────────────────────────────────────────

test("Projectile defaults (Projectile.h:227–303, .cpp:36–43)", () => {
	const p = new Projectile();
	assert.equal(p.Speed, 20);
	assert.equal(p.SFlags, PSF.FLYING);
	assert.equal(p.state, ProjectileState.NEW);
	assert.equal(p.travelData.anim.length, 16, "MAX_ORIENT anims");
	assert.equal(p.shadowAnim.length, 16);
	assert.deepEqual([p.Pos.x, p.Pos.y], [-1, -1]);
});

test("SetCaster (Projectile.cpp:794) / GetCaster / SetIdentifiers (Projectile.cpp:2044)", () => {
	const p = new Projectile();
	p.setCaster(42, 7);
	assert.equal(p.getCaster(), 42);
	assert.equal(p.Level, 7);
	p.setIdentifiers("FIREBALL", 3);
	assert.equal(p.getName(), "FIREBALL");
	assert.equal(p.getType(), 3);
});

// ── GetHeight / SetOrientation / SetDelay ───────────────────────────────────

test("GetHeight honors BACKGROUND flags (Projectile.h:338–349)", () => {
	const p = new Projectile();
	p.Pos = new Point(0, 100);
	p.ZPos = 20;
	assert.equal(p.getHeight(), 120, "Pos.y + ZPos");
	p.SFlags = PSF.BACKGROUND;
	assert.equal(p.getHeight(), 0);
	p.SFlags = 0;
	p.ExtFlags = PEF.BACKGROUND;
	assert.equal(p.getHeight(), 100 - ProHeights.Background);
});

test("SetOrientation slow vs fast (Projectile.h:361–368)", () => {
	const p = new Projectile();
	p.setOrientation(5, true);
	assert.equal(p.NewOrientation, 5);
	assert.notEqual(p.Orientation, 5, "slow defers");
	p.setOrientation(6, false);
	assert.equal(p.Orientation, 6);
});

test("SetDelay sets FREEZE (Projectile.cpp:382–386)", () => {
	const p = new Projectile();
	p.setDelay(30);
	assert.equal(p.extensionDelay, 30);
	assert.ok(p.ExtFlags & PEF.FREEZE);
});

// ── SetupZPos ───────────────────────────────────────────────────────────────

test("SetupZPos: flying vs bigbad (Projectile.cpp:2029–2042)", () => {
	const area = { getActorByGlobalID: () => ({ validTarget: () => false }) };
	const p = new Projectile({ area });
	p.setCaster(1, 1);
	p.setupZPos();
	assert.equal(p.ZPos, ProHeights.Flying, "flying non-bigbad");
	const bigbad = new Projectile({
		area: { getActorByGlobalID: () => ({ validTarget: () => true }) },
	});
	bigbad.setCaster(1, 1);
	bigbad.setupZPos();
	assert.equal(bigbad.ZPos, ProHeights.Dragon);
});

// ── PointInRadius ───────────────────────────────────────────────────────────

test("PointInRadius by state (Projectile.cpp:2050–2066)", () => {
	const p = new Projectile();
	p.Pos = new Point(10, 10);
	assert.equal(p.pointInRadius(new Point(10, 10)), false, "NEW never triggers");
	p.setState(ProjectileState.TRAVELLING);
	assert.equal(p.pointInRadius(new Point(10, 10)), true);
	assert.equal(p.pointInRadius(new Point(11, 10)), false);
	p.setState(ProjectileState.HIT);
	p.Extension = new ProjectileExtension();
	p.Extension.ExplosionRadius = 50;
	assert.equal(p.pointInRadius(new Point(20, 10)), true, "within explosion radius");
	assert.equal(p.pointInRadius(new Point(200, 200)), false);
});

// ── InCone / ConeShape ──────────────────────────────────────────────────────

test("ConeShape SetupCone normalizes to [0,360] (Projectile.cpp:1104–1119)", () => {
	const c = new ConeShape();
	c.setupCone(90, 0);
	assert.equal(c.maxDeg, c.minDeg + 90);
	assert.ok(c.minDeg >= 0, "degOffset normalizes negative minDeg");
});

test("InCone excludes the caster and gates by angle (Projectile.cpp:1121–1147)", () => {
	const p = new Projectile();
	p.Pos = new Point(0, 0);
	p.setCaster(1, 1);
	const cone = new ConeShape();
	cone.minDeg = 0;
	cone.maxDeg = 90;
	cone.degOffset = 0;
	assert.equal(
		p.inCone({ getGlobalID: () => 1, Pos: new Point(100, 0) }, cone),
		false,
		"caster excluded",
	);
	assert.equal(
		p.inCone({ getGlobalID: () => 2, Pos: new Point(100, 0) }, cone),
		true,
		"deg 0 in [0,90]",
	);
	assert.equal(
		p.inCone({ getGlobalID: () => 2, Pos: new Point(-100, 0) }, cone),
		false,
		"deg 180 outside",
	);
});

// ── FailedIDS ───────────────────────────────────────────────────────────────

test("FailedIDS negation flags (Projectile.cpp:388–410)", () => {
	const p = new Projectile();
	// IDSType/Value 0 → match_ids true → not failed.
	assert.equal(p.failedIDS({}), false);
	p.ExtFlags = PEF.NOTIDS;
	assert.equal(p.failedIDS({}), true, "NOTIDS negates");
});

// ── SetGradient / StaticTint / Cleanup ──────────────────────────────────────

test("SetGradient fills gradients and sets tint/colour flag (Projectile.cpp:2068–2076)", () => {
	const p = new Projectile();
	p.setGradient(7, true);
	assert.deepEqual(p.Gradients, [7, 7, 7, 7, 7, 7, 7]);
	assert.ok(p.ExtFlags & PEF.TINT);
	p.setGradient(3, false);
	assert.ok(p.travelData.flags & PTF.COLOUR);
});

test("StaticTint clears area tint (Projectile.cpp:2078–2083)", () => {
	const p = new Projectile();
	p.travelData.flags = PTF.TINT;
	p.staticTint({ r: 1, g: 2, b: 3, a: 4 });
	assert.equal(p.travelData.flags & PTF.TINT, 0);
});

test("Cleanup neutralizes payload and expires (Projectile.cpp:2090–2096)", () => {
	const p = new Projectile();
	p.cleanup();
	assert.equal(p.state, ProjectileState.EXPIRED);
	assert.equal(p.isWaitingForTrigger(), false);
	p.setState(ProjectileState.AWAITING_TRIGGER);
	assert.equal(p.isWaitingForTrigger(), true);
});

// ── stage 2: explosion count + animation frame accessors ───────────────────

test("CalculateExplosionCount mage/cleric level + fallback (Projectile.cpp:615–631)", () => {
	const p = new Projectile();
	p.Extension = new ProjectileExtension();
	p.Extension.ExplosionCount = 3;
	p.Caster = 1;
	p.area = { getActorByGlobalID: () => ({ getMageLevel: () => 5, getClericLevel: () => 2 }) };
	p.Extension.AFlags = PAF.LEV_MAGE;
	assert.equal(p.calculateExplosionCount(), 5);
	p.Extension.AFlags = PAF.LEV_CLERIC;
	assert.equal(p.calculateExplosionCount(), 2);
	p.Extension.AFlags = 0;
	assert.equal(p.calculateExplosionCount(), 3, "fallback ExplosionCount");
	p.area = { getActorByGlobalID: () => null };
	p.Extension.ExplosionCount = 0;
	assert.equal(p.calculateExplosionCount(), 1, "min 1");
});

test("GetTravelPos / GetShadowPos / SetFrames (Projectile.cpp:1824–1845)", () => {
	const p = new Projectile();
	const anim = {
		frame: 0,
		getCurrentFrameIndex() {
			return this.frame;
		},
		setFrame(f) {
			this.frame = f;
		},
	};
	const shadow = {
		frame: 0,
		getCurrentFrameIndex() {
			return this.frame;
		},
		setFrame(f) {
			this.frame = f;
		},
	};
	p.travelData.anim[0] = anim;
	p.shadowAnim[0] = shadow;
	assert.equal(p.getTravelPos(0), 0);
	assert.equal(p.getTravelPos(1), 0, "null anim → 0");
	p.setFrames(0, 4, 7);
	assert.equal(p.getTravelPos(0), 4);
	assert.equal(p.getShadowPos(0), 7);
});

// ── stage 3: intact / hit-recency / target / path ───────────────────────────

test("IsStillIntact / HasBeenHitRecently (Projectile.cpp:1018–1361)", () => {
	const p = new Projectile();
	p.setState(ProjectileState.EXPIRED);
	assert.equal(p.isStillIntact(), false);
	p.setState(ProjectileState.TRAVELING);
	assert.equal(p.isStillIntact(), true);
	// no LINE/WALL → not relevant
	assert.equal(p.hasBeenHitRecently(1, 100), false);
	p.ExtFlags = PEF.LINE;
	p.Extension = new ProjectileExtension();
	p.Extension.Delay = 10;
	p.lineTargets.set(5, 90);
	assert.equal(p.hasBeenHitRecently(5, 94), true, "90+10-5=95 > 94");
	assert.equal(p.hasBeenHitRecently(5, 96), false);
	assert.equal(p.hasBeenHitRecently(99, 0), false, "not hit");
});

test("NextTarget zero-speed + NO_TRAVEL (Projectile.cpp:805–833)", () => {
	const p = new Projectile();
	p.Speed = 0;
	p.nextTarget(new Point(50, 60));
	assert.equal(p.Pos.x, 50);
	assert.equal(p.Destination.x, 50);
	const p2 = new Projectile();
	p2.Speed = 20;
	p2.ExtFlags = PEF.NO_TRAVEL;
	p2.Pos = new Point(1, 2);
	p2.nextTarget(new Point(50, 60));
	assert.equal(p2.Target, 0);
	assert.equal(p2.Destination.x, 1, "NO_TRAVEL keeps Pos");
});

test("SetTarget fake + missing target (Projectile.cpp:835–891)", () => {
	const p = new Projectile();
	p.setTarget(42, true);
	assert.equal(p.FakeTarget, 42);
	assert.equal(p.Target, 0);
	const p2 = new Projectile();
	p2.area = { getActorByGlobalID: () => null };
	p2.setTarget(42, false);
	assert.equal(p2.state, ProjectileState.EXPIRED);
});

// ── stage 4: endTravel / getNextTravelState ─────────────────────────────────

test("EndTravel trigger vs exploding (Projectile.cpp:633–648)", () => {
	const p = new Projectile();
	assert.equal(p.endTravel(), ProjectileState.EXPIRED, "no extension");
	p.Extension = new ProjectileExtension();
	p.Extension.AFlags = PAF.TRIGGER;
	assert.equal(p.endTravel(), ProjectileState.AWAITING_TRIGGER);
	p.Extension.AFlags = 0;
	assert.equal(p.endTravel(), ProjectileState.EXPLODING);
});

test("GetNextTravelState travelling → HIT, extension → endTravel (Projectile.cpp:555–613)", () => {
	const p = new Projectile();
	p.setState(ProjectileState.TRAVELLING);
	let payloadCalled = false;
	p.payload = () => (payloadCalled = true);
	assert.equal(p.getNextTravelState(), ProjectileState.HIT, "no-effect projectile");
	assert.equal(payloadCalled, true);
	const p2 = new Projectile();
	p2.setState(ProjectileState.TRAVELLING);
	p2.Extension = new ProjectileExtension();
	assert.equal(p2.getNextTravelState(), ProjectileState.EXPLODING);
	const p3 = new Projectile();
	p3.Target = 5;
	p3.area = { getActorByGlobalID: () => null };
	assert.equal(p3.getNextTravelState(), ProjectileState.EXPIRED, "missing target");
});

test("GetNextTravelState DELAY countdown (Projectile.cpp:563–568)", () => {
	const p = new Projectile();
	p.setState(ProjectileState.TRAVELLING);
	p.ExtFlags = PEF.DELAY;
	p.extensionDelay = 2;
	assert.equal(p.getNextTravelState(), ProjectileState.TRAVELLING);
	assert.equal(p.extensionDelay, 1);
});

// ── stage 5: CalculateTargetFlag ────────────────────────────────────────────

test("CalculateTargetFlag base + enemy/party targeting (Projectile.cpp:908–966)", () => {
	const p = new Projectile();
	p.area = {
		getScriptableByGlobalID: () => ({ Type: ScriptableType.ST_ACTOR, getStat: () => 10 }),
	};
	assert.equal(
		p.calculateTargetFlag(),
		GA.NO_DEAD | GA.NO_UNSCHEDULED,
		"no extension, good caster",
	);
	p.Extension = new ProjectileExtension();
	p.Extension.AFlags = PAF.ENEMY;
	const f = p.calculateTargetFlag();
	assert.ok(f & GA.NO_NEUTRAL);
	assert.ok(f & GA.NO_ALLY);
	p.Extension.AFlags = PAF.INANIMATE;
	assert.equal(p.calculateTargetFlag() & GA.NO_DEAD, 0, "inanimate affects dead");
});

test("CalculateTargetFlag invert + neutral caster (Projectile.cpp:940–965)", () => {
	const p = new Projectile();
	p.Extension = new ProjectileExtension();
	p.Extension.AFlags = PAF.ENEMY;
	p.Extension.APFlags = 2048; // APF_INVERT_TARGET
	p.area = {
		getScriptableByGlobalID: () => ({ Type: ScriptableType.ST_ACTOR, getStat: () => 10 }),
	};
	const f = p.calculateTargetFlag();
	assert.ok(f & GA.NO_ENEMY, "invert flips ally/enemy");
	// neutral caster casting enemy-target → everyone an enemy
	const p2 = new Projectile();
	p2.Extension = new ProjectileExtension();
	p2.Extension.AFlags = PAF.ENEMY;
	p2.Caster = 1;
	p2.area = {
		getScriptableByGlobalID: () => ({ Type: ScriptableType.ST_ACTOR, getStat: () => 100 }),
	};
	const f2 = p2.calculateTargetFlag();
	assert.ok(f2 & GA.NO_NEUTRAL);
});

// ── stage 6: CheckTrigger ───────────────────────────────────────────────────

test("CheckTrigger overlap explodes, revoked when empty (Projectile.cpp:969–1009)", () => {
	const p = new Projectile();
	p.Extension = new ProjectileExtension();
	p.Extension.Delay = 7;
	p.setState(ProjectileState.AWAITING_TRIGGER);
	p.area = {
		getAllActorsInRadius: () => [{ Pos: { x: 0, y: 0 } }],
		getScriptableByGlobalID: () => null,
	};
	assert.equal(p.checkTrigger(160), ProjectileState.EXPLODING);
	assert.equal(p.extensionDelay, 7);
	// no overlap + EXPLODING + DELAYED → revoked
	const p2 = new Projectile();
	p2.Extension = new ProjectileExtension();
	p2.Extension.AFlags = PAF.DELAYED;
	p2.setState(ProjectileState.EXPLODING);
	p2.area = { getAllActorsInRadius: () => [], getScriptableByGlobalID: () => null };
	assert.equal(p2.checkTrigger(160), ProjectileState.AWAITING_TRIGGER);
});

test("CheckTrigger TRIGGER_D waits for animation frame 30 (Projectile.cpp:972–979)", () => {
	const p = new Projectile();
	p.Extension = new ProjectileExtension();
	p.Extension.AFlags = PAF.TRIGGER_D;
	p.setState(ProjectileState.AWAITING_TRIGGER);
	p.Orientation = 0;
	p.travelData.anim[0] = { getCurrentFrameIndex: () => 10 };
	p.area = { getAllActorsInRadius: () => [{}], getScriptableByGlobalID: () => null };
	assert.equal(p.checkTrigger(160), ProjectileState.AWAITING_TRIGGER, "frame < 30 waits");
	p.travelData.anim[0] = { getCurrentFrameIndex: () => 30 };
	assert.equal(p.checkTrigger(160), ProjectileState.EXPLODING, "frame >= 30 explodes");
});

// ── stage 7: MoveTo / Update state machine ──────────────────────────────────

test("MoveTo sets origin/pos/destination (Projectile.cpp:893–906)", () => {
	const p = new Projectile();
	const map = {};
	p.moveTo(map, new Point(10, 20));
	assert.equal(p.area, map);
	assert.equal(p.Origin.x, 10);
	assert.equal(p.Pos.x, 10);
	assert.equal(p.Destination.y, 20);
});

test("Update NEW→TRAVELLING, EXPIRED no-op (Projectile.cpp:1303–1343)", () => {
	const p = new Projectile();
	p.setState(ProjectileState.NEW);
	p.update();
	assert.equal(p.state, ProjectileState.TRAVELLING);
	const p2 = new Projectile();
	p2.setState(ProjectileState.EXPIRED);
	p2.update();
	assert.equal(p2.state, ProjectileState.EXPIRED);
	// freeze blocks update
	const p3 = new Projectile();
	p3.setState(ProjectileState.TRAVELLING);
	p3.update({ isFreezed: () => true });
	assert.equal(p3.state, ProjectileState.TRAVELLING);
});

test("UpdateChildren prunes expired, BURNING_DOWN expires when empty (Projectile.cpp:1345–1356)", () => {
	const p = new Projectile();
	const alive = new Projectile();
	alive.setState(ProjectileState.TRAVELLING);
	const dead = new Projectile();
	dead.setState(ProjectileState.EXPIRED);
	p.children = [alive, dead];
	p.updateChildren();
	assert.equal(p.children.length, 1);
	assert.equal(p.children[0], alive);
	const p2 = new Projectile();
	p2.setState(ProjectileState.BURNING_DOWN);
	p2.children = [];
	p2.update();
	assert.equal(p2.state, ProjectileState.EXPIRED);
});

// ── stage 8: GetNextExplosionState ──────────────────────────────────────────

test("GetNextExplosionState no-extension / delay countdown (Projectile.cpp:1363–1380)", () => {
	const p = new Projectile();
	assert.equal(p.getNextExplosionState(), ProjectileState.EXPIRED, "no extension");
	p.Extension = new ProjectileExtension();
	p.setState(ProjectileState.EXPLODING);
	p.extensionDelay = 2;
	assert.equal(p.getNextExplosionState(), ProjectileState.EXPLODING, "delay holds state");
	assert.equal(p.extensionDelay, 1);
});

test("GetNextExplosionState (Projectile.cpp:1715–1806): EXPLODING→EXPLODING_AGAIN→BURNING_DOWN", () => {
	const p = new Projectile();
	p.Extension = new ProjectileExtension();
	p.Extension.Delay = 0; // no delay re-arm
	p.setState(ProjectileState.EXPLODING);
	p.extensionExplosionCount = 2;
	p.state = p.getNextExplosionState();
	assert.equal(p.state, ProjectileState.EXPLODING_AGAIN, "count 2→1 keeps exploding");
	p.state = p.getNextExplosionState();
	assert.equal(p.state, ProjectileState.BURNING_DOWN, "count 1→0 burns down");
	// with explosion count → delay re-armed
	const p2 = new Projectile();
	p2.Extension = new ProjectileExtension();
	p2.Extension.Delay = 7;
	p2.setState(ProjectileState.EXPLODING_AGAIN);
	p2.extensionExplosionCount = 2;
	assert.equal(p2.getNextExplosionState(), ProjectileState.EXPLODING_AGAIN);
	assert.equal(p2.extensionDelay, 7);
	assert.equal(p2.extensionExplosionCount, 1);
});

test("GetNextExplosionState wall burning-down on duration expiry (Projectile.cpp:1418–1424)", () => {
	// Game time arrives through the projectile's injected services (Projectile.cpp:1718).
	const p = new Projectile({ services: { getGameTime: () => 100 } });
	p.Extension = new ProjectileExtension();
	p.ExtFlags = PEF.WALL;
	p.setState(ProjectileState.EXPLODING_AGAIN);
	p.duration = 50;
	assert.equal(p.getNextExplosionState(), ProjectileState.BURNING_DOWN);
	assert.equal(p.extensionDelay, 5);
});

test("MoveTo copies a plain {x,y} into Point values (Pos.equals must exist; Projectile.cpp:893–906)", () => {
	const p = new Projectile();
	const des = { x: 40, y: 50 };
	p.moveTo(null, des);
	for (const f of [p.Origin, p.Pos, p.Destination]) assert.ok(f instanceof Point);
	assert.ok(p.Pos.equals(p.Destination));
	des.x = 99; // value-copy semantics: later mutation of the source must not leak
	assert.equal(p.Pos.x, 40);
});

// §7.2 item 6, second slice (r1872): Projectile::Payload — the effect-application law on
// arrival — plus FailedIDS (the IDS gate Payload consults) and the small state accessors.
// Payload had no marker and no pin; a wrong branch here is a spell landing on the caster
// instead of the target, or effects applied twice on a repeating projectile.
// Read against Projectile.cpp:411–493 (:388–410 for FailedIDS).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	removeLogWriter,
	setMainLogLevel,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import {
	Color,
	EffectQueue,
	IE,
	PEF,
	Point,
	Projectile,
	ProjectileState,
	PTF,
} from "../src/index.js";

/** Collect the log lines a block emits. */
const captureLogs = (fn) => {
	const lines = [];
	const writer = {
		writeLogMessage(m) {
			lines.push(typeof m === "string" ? m : `${m.owner ?? ""} ${m.message ?? ""}`);
		},
		flush() {},
	};
	toggleLogging(true);
	addLogWriter(writer);
	const previous = getMainLogLevel();
	setMainLogLevel(LogLevel.INTERNAL);
	try {
		return { lines, result: fn() };
	} finally {
		setMainLogLevel(previous);
		removeLogWriter(writer);
	}
};

/** A target actor stub; IE_FACTION is the stat `matchIds` table 0 reads. */
const actor = ({ id = 5, faction = 5, team = 42, touch = true } = {}) => ({
	globalID: id,
	Pos: new Point(0, 0),
	getGlobalID() {
		return this.globalID;
	},
	getStat: (stat) => (stat === IE.IE_FACTION ? faction : stat === IE.IE_TEAM ? team : 0),
	touchAttack: () => touch,
	colorMods: [],
	setColorMod(...args) {
		this.colorMods.push(args);
	},
});

/** A projectile whose effect queue is a stub we can watch. */
const withEffects = ({ nonEmpty = true } = {}) => {
	const p = new Projectile();
	const ownerSet = [];
	p.effects = {
		services: {},
		hasEffects: () => nonEmpty,
		setOwner: (o) => ownerSet.push(o),
	};
	return { p, ownerSet };
};

/** A projectile ready to apply its payload to `target`, recording the casts. */
const resolving = (target, { owner = { caster: true } } = {}) => {
	const { p, ownerSet } = withEffects();
	const applied = [];
	const points = [];
	p.area = {
		getActorByGlobalID: (id) => (id === p.Caster ? target : null),
		getScriptableByGlobalID: () => owner,
	};
	p.services.applySpell = (...a) => applied.push(a);
	p.services.applySpellPoint = (...a) => points.push(a);
	p.Caster = 77;
	return { p, applied, points, owner, ownerSet };
};

// ── Payload (Projectile.cpp:411–493) ────────────────────────────────────────

test("Payload: Shake goes to the timer once and is cleared (:413–416)", () => {
	const shakes = [];
	const p = new Projectile({ services: { setScreenShake: (pt, mag) => shakes.push([pt, mag]) } });
	p.Shake = 12;
	p.payload();
	assert.deepEqual(shakes, [[{ x: 12, y: 12 }, 12]], "Point(Shake, Shake) with the magnitude");
	assert.equal(p.Shake, 0, "the field resets, so it cannot shake twice");
});

test("Payload: an empty queue with no spells returns immediately (:419)", () => {
	const { p } = withEffects({ nonEmpty: false });
	const applied = [];
	p.services.applySpell = (...a) => applied.push(a);
	p.Target = 7; // a target alone is not enough
	p.payload();
	assert.deepEqual(applied, []);
});

test("Payload: PEF_CONTINUE discards the queue and never resolves a target (:426–431)", () => {
	// a lightning bolt applies everything while travelling; on arrival it must not re-hit
	const { p, ownerSet } = withEffects();
	const applied = [];
	p.services.applySpell = (...a) => applied.push(a);
	p.ExtFlags = PEF.CONTINUE;
	p.Target = 7;
	p.payload();
	assert.deepEqual(applied, [], "no arrival spell");
	assert.deepEqual(ownerSet, [], "the queue was never given an owner");
	assert.ok(p.effects instanceof EffectQueue, "it was replaced by a fresh queue");
});

test("Payload: a Target resolves through GetTarget (:434–435)", () => {
	const { p } = withEffects();
	const target = actor();
	let asked = 0;
	p.Target = 9;
	p.getTarget = () => {
		asked++;
		return target;
	};
	p.area = { getScriptableByGlobalID: () => ({ caster: true }) };
	p.successSpell = "SPWI001";
	const applied = [];
	p.services.applySpell = (...a) => applied.push(a);
	p.payload();
	assert.equal(asked, 1, "GetTarget is the only path taken when Target is set");
	assert.equal(applied[0][0], "SPWI001");
	assert.equal(applied[0][1], target);
});

test("Payload: without a Target, FakeTarget resolves in the area first (:437–441)", () => {
	const { p } = withEffects();
	const areaTarget = actor({ id: 3 });
	const gameTarget = actor({ id: 4 });
	p.FakeTarget = 3;
	p.area = { getActorByGlobalID: (id) => (id === 3 ? areaTarget : null) };
	p.services.getGame = () => ({ getActorByGlobalID: () => gameTarget });
	p.successSpell = "SPWI002";
	const applied = [];
	p.services.applySpell = (...a) => applied.push(a);
	p.payload();
	assert.equal(applied[0][1], areaTarget, "the area answer wins");
});

test("Payload: a FakeTarget missing from the area falls back to the game (:442–444)", () => {
	const { p } = withEffects();
	const gameTarget = actor({ id: 4 });
	p.FakeTarget = 4;
	p.area = { getActorByGlobalID: () => null };
	p.services.getGame = () => ({ getActorByGlobalID: () => gameTarget });
	p.successSpell = "SPWI003";
	const applied = [];
	p.services.applySpell = (...a) => applied.push(a);
	p.payload();
	assert.equal(applied[0][1], gameTarget);
});

test("Payload: with neither Target nor FakeTarget the caster is the target (:446–447)", () => {
	const target = actor();
	const { p, applied } = resolving(target);
	p.successSpell = "SPWI004";
	p.payload();
	assert.equal(applied[0][1], target);
});

test("Payload: a missing target discards the queue (:450–453)", () => {
	const { p } = withEffects();
	p.area = { getActorByGlobalID: () => null };
	p.successSpell = "SPWI005";
	const applied = [];
	p.services.applySpell = (...a) => applied.push(a);
	p.payload();
	assert.deepEqual(applied, []);
	assert.ok(p.effects instanceof EffectQueue);
});

test("Payload: a missing caster warns and makes the target the owner (:455–459)", () => {
	const target = actor();
	const { p } = withEffects();
	p.Caster = 77;
	p.area = { getActorByGlobalID: () => target, getScriptableByGlobalID: () => null };
	p.successSpell = "SPWI006";
	const applied = [];
	p.services.applySpell = (...a) => applied.push(a);
	const { lines } = captureLogs(() => p.payload());
	assert.equal(applied[0][2], target, "the target owns its own effects");
	assert.ok(
		lines.some((l) => l.includes("Payload: Caster not found")),
		"and the substitution is logged",
	);
});

test("Payload: a failed IDS check casts the failure spell on the target (:461–466)", () => {
	const target = actor({ faction: 1, touch: false });
	const { p, applied, owner, points } = resolving(target);
	p.Target = 9; // a real Target selects the actor overload
	p.getTarget = () => target;
	p.IDSValue = 99; // no faction match → FailedIDS
	p.failureSpell = "FAILSPL";
	p.successSpell = "OKSPL";
	p.Level = 12;
	p.payload();
	assert.equal(applied.length, 1, "only the failure spell");
	assert.deepEqual(applied[0], ["FAILSPL", target, owner, 12]);
	assert.deepEqual(points, [], "and not the point overload");
});

test("Payload: a failed IDS check without a Target casts at the point instead (:467–470)", () => {
	const target = actor({ faction: 1, touch: false });
	const { p, applied, points } = resolving(target);
	p.IDSValue = 99;
	p.failureSpell = "FAILSPL";
	p.Destination = new Point(30, 40);
	p.payload();
	assert.deepEqual(applied, [], "no actor cast");
	assert.equal(points.length, 1);
	assert.equal(points[0][0], "FAILSPL");
	assert.equal(points[0][1], p.area, "the area travels with it");
	assert.deepEqual([points[0][2].x, points[0][2].y], [30, 40], "at the projectile's Destination");
});

test("Payload: a failed IDS check that passes TouchAttack takes the success path (:461)", () => {
	const target = actor({ faction: 1, touch: true });
	const { p, applied } = resolving(target);
	p.IDSValue = 99;
	p.failureSpell = "FAILSPL";
	p.successSpell = "OKSPL";
	p.payload();
	assert.equal(applied.length, 1);
	assert.equal(applied[0][0], "OKSPL", "the touch saved it");
});

test("Payload: success casts the spell, tints the target under PEF_RGB (:474–483)", () => {
	const target = actor();
	const { p, applied } = resolving(target);
	p.successSpell = "OKSPL";
	p.ExtFlags = PEF.RGB;
	p.ColorSpeed = 6;
	p.RGB = new Color(10, 20, 30, 0);
	p.Level = 3;
	p.payload();
	assert.equal(applied[0][0], "OKSPL");
	assert.equal(applied[0][3], 3, "the caster level travels with the cast");
	assert.deepEqual(
		target.colorMods,
		[[0xff, 1, 6, p.RGB]],
		"SetColorMod(0xff, RGBModifier::ADD, ColorSpeed, RGB)",
	);
});

test("Payload: success hands a fresh queue owner + ProcessEffects + AddAllEffects (:485–491)", () => {
	const target = actor();
	const { p, ownerSet } = resolving(target);
	const calls = [];
	p.processEffects = (queue, owner, tgt, apply) => {
		calls.push([queue, owner, tgt, apply]);
	};
	p.payload();
	assert.equal(ownerSet.length, 1, "the projectile queue took the caster as owner");
	assert.equal(calls.length, 1);
	assert.ok(calls[0][0] instanceof EffectQueue, "ProcessEffects fills a NEW queue");
	assert.equal(calls[0][2], target);
	assert.equal(calls[0][3], true);
	assert.ok(p.effects instanceof EffectQueue, "and the projectile's queue is emptied afterwards");
	assert.equal(p.effects.hasEffects(), false);
});

// ── FailedIDS (Projectile.cpp:388–410) ─────────────────────────────────────

test("FailedIDS: a matching IDS passes, and a zero value always matches (:390)", () => {
	const p = new Projectile();
	assert.equal(p.failedIDS(actor({ faction: 5 })), false, "table 0 / value 5 matches");
	p.IDSValue = 6;
	assert.equal(p.failedIDS(actor({ faction: 5 })), true, "no match");
	p.IDSValue = 0;
	assert.equal(p.failedIDS(actor({ faction: 5 })), false, "value 0 short-circuits to a match");
});

test("FailedIDS: PEF_NOTIDS inverts the first result (:391–393)", () => {
	const p = new Projectile();
	p.ExtFlags = PEF.NOTIDS;
	assert.equal(p.failedIDS(actor({ faction: 5 })), true, "a match becomes a failure");
	p.IDSValue = 6;
	assert.equal(p.failedIDS(actor({ faction: 5 })), false, "a miss becomes a success");
});

test("FailedIDS: PEF_BOTH consults the second table only when the first matched (:394–401)", () => {
	const target = actor({ faction: 5 });
	const p = new Projectile();
	p.ExtFlags = PEF.BOTH;
	p.IDSType2 = 0;
	p.IDSValue2 = 42; // will not match
	assert.equal(p.failedIDS(target), true, "first matched → second decides");

	p.IDSValue = 6; // first fails
	assert.equal(p.failedIDS(target), true, "a first-table failure is final under PEF_BOTH");

	p.ExtFlags = PEF.BOTH | PEF.NOTIDS2;
	p.IDSValue = 5;
	assert.equal(p.failedIDS(target), false, "NOTIDS2 inverts the second table's miss");
});

test("FailedIDS: without PEF_BOTH the second table is a fallback only on failure (:402–408)", () => {
	const target = actor({ faction: 5, team: 42 });
	const p = new Projectile();
	p.IDSType2 = 1; // TEAM
	p.IDSValue2 = 7;
	assert.equal(p.failedIDS(target), false, "first matched → done");

	p.IDSValue = 6; // first fails
	assert.equal(p.failedIDS(target), true, "first failed, second also fails");

	p.IDSValue2 = 42; // second matches
	assert.equal(p.failedIDS(target), false, "the fallback rescued it");

	p.IDSType2 = 0; // IDSType2 == 0 disables the fallback entirely
	p.IDSValue2 = 0;
	assert.equal(p.failedIDS(target), true, "no fallback when IDSType2 is 0");
});

// ── the small state accessors ──────────────────────────────────────────────

test("IsWaitingForTrigger / Cleanup (Projectile.cpp:2090–2101)", () => {
	const p = new Projectile();
	p.setState(ProjectileState.AWAITING_TRIGGER);
	assert.equal(p.isWaitingForTrigger(), true);
	p.setState(ProjectileState.EXPLODING);
	assert.equal(p.isWaitingForTrigger(), false);
	p.effects = { marker: true };
	p.cleanup();
	assert.equal(p.state, ProjectileState.EXPIRED, "Cleanup expires the projectile");
	assert.ok(p.effects instanceof EffectQueue, "and drops its queue");
});

test("SetGradient memsets all 7 slots and picks TINT vs COLOUR (Projectile.cpp:2068–2076)", () => {
	const p = new Projectile();
	p.setGradient(3, true);
	assert.deepEqual(p.Gradients, [3, 3, 3, 3, 3, 3, 3], "memset(Gradients, gradient, 7)");
	assert.ok(p.ExtFlags & PEF.TINT, "tinted → PEF_TINT");
	assert.equal(p.travelData.flags & PTF.COLOUR, 0);

	const q = new Projectile();
	q.setGradient(9, false);
	assert.deepEqual(q.Gradients, [9, 9, 9, 9, 9, 9, 9]);
	assert.equal(q.ExtFlags & PEF.TINT, 0, "untinted → no PEF_TINT");
	assert.ok(q.travelData.flags & PTF.COLOUR, "and PTF_COLOUR instead");
});

test("ApplyDefault casts the projectile's own name on the caster (Projectile.cpp:518–526)", () => {
	const applied = [];
	const caster = actor();
	const p = new Projectile({ services: { applySpell: (...a) => applied.push(a) } });
	p.area = { getActorByGlobalID: () => caster };
	p.Caster = 12;
	p.projectileName = "SPWI304";
	p.Level = 8;
	p.applyDefault();
	assert.equal(applied.length, 1);
	assert.deepEqual(applied[0], ["SPWI304", caster, caster, 8]);

	const none = new Projectile({ services: { applySpell: (...a) => applied.push(a) } });
	none.area = { getActorByGlobalID: () => null };
	none.applyDefault();
	assert.equal(applied.length, 1, "no caster → no cast");
});

test("SetGradient truncates to a byte, the way memset would (:2071)", () => {
	const p = new Projectile();
	p.setGradient(300, true);
	assert.deepEqual(
		p.Gradients,
		Array(7).fill(44),
		"300 & 0xff = 44 — a byte write, not a JS number",
	);
});

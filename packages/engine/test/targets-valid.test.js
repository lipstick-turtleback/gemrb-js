// Wave-2/4 faithful port pins: Actor::ValidTarget (the GA_* targeting law) and
// the GameScript::Targets distance-sorted target list (round 337).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { Actor, EffectQueue, GA, IE, IF, ScriptableType, Targets } from "../src/index.js";

const { ST_ACTOR, ST_AREA, ST_GLOBAL, ST_ANY } = ScriptableType;

function mkActor(services = {}, stats = {}) {
	const a = new Actor({ rand: (lo) => lo, ...services });
	a.registerDefaultPCFs();
	a.InternalFlags |= IF.INITIALIZED;
	for (const [k, v] of Object.entries(stats)) {
		a.BaseStats[k] = v;
		a.Modified[k] = v;
	}
	a.fxqueue = new EffectQueue(services);
	return a;
}

// --- ValidTarget (Actor.cpp:6245) ---

test("ValidTarget GA_NO_SELF refuses the checker itself", () => {
	const a = mkActor();
	assert.equal(a.validTarget(GA.NO_SELF, a), false, "self-checker rejected");
	assert.equal(a.validTarget(GA.NO_SELF, mkActor()), true, "another checker passes");
	assert.equal(a.validTarget(GA.NO_SELF, null), true, "no checker passes");
});

test("ValidTarget GA_NO_UNSCHEDULED: party members exempt, unscheduled blocked", () => {
	const scheduled = mkActor({ schedule: () => true });
	assert.equal(scheduled.validTarget(GA.NO_UNSCHEDULED), true);
	const unscheduled = mkActor({ schedule: () => false });
	assert.equal(unscheduled.validTarget(GA.NO_UNSCHEDULED), false, "not scheduled → no");
	// InParty actors skip the check entirely
	const pc = mkActor({ schedule: () => false, InParty: true });
	assert.equal(pc.validTarget(GA.NO_UNSCHEDULED), true, "party exempt");
	// hidden actors are refused even before the schedule lookup
	const hidden = mkActor({ schedule: () => true, [IE.IE_AVATARREMOVAL]: 1 });
	hidden.Modified[IE.IE_AVATARREMOVAL] = 1;
	assert.equal(hidden.validTarget(GA.NO_UNSCHEDULED), false, "avatar-removed → no");
});

test("ValidTarget the EA cutoffs: NO_ALLY / NO_ENEMY / NO_NEUTRAL", () => {
	// EA bands: <=30 good, 30<ea<200 neutral, >=200 evil, 255 enemy
	const good = mkActor({}, { [IE.IE_EA]: 10 });
	const neutral = mkActor({}, { [IE.IE_EA]: 100 });
	const evil = mkActor({}, { [IE.IE_EA]: 220 });
	// NO_ALLY: "party members cannot be selected" — refuses good + party
	assert.equal(good.validTarget(GA.NO_ALLY), false, "ally blocked");
	assert.equal(evil.validTarget(GA.NO_ALLY), true);
	// NO_ENEMY: "only party members could be selected" — blocks non-party evil
	assert.equal(evil.validTarget(GA.NO_ENEMY), false, "evil non-party blocked");
	assert.equal(good.validTarget(GA.NO_ENEMY), true);
	const partyEvil = mkActor({ InParty: true }, { [IE.IE_EA]: 220 });
	assert.equal(partyEvil.validTarget(GA.NO_ENEMY), true, "in-party exempt");
	// NO_NEUTRAL: blocks the 30..200 band
	assert.equal(neutral.validTarget(GA.NO_NEUTRAL), false, "neutral blocked");
	assert.equal(good.validTarget(GA.NO_NEUTRAL), true);
	assert.equal(evil.validTarget(GA.NO_NEUTRAL), true);
});

test("ValidTarget GA_NO_HIDDEN + GA_NO_DEAD", () => {
	const invisible = mkActor({ isInvisibleTo: () => true });
	assert.equal(invisible.validTarget(GA.NO_HIDDEN), false);
	const dead = mkActor({}, { [IE.IE_STATE_ID]: IE.STATE_DEAD });
	assert.equal(dead.validTarget(GA.NO_DEAD), false, "STATE_DEAD blocked");
	const reallyDied = mkActor();
	reallyDied.InternalFlags |= IF.REALLYDIED;
	assert.equal(reallyDied.validTarget(GA.NO_DEAD), false, "IF_REALLYDIED blocked");
	const alive = mkActor();
	assert.equal(alive.validTarget(GA.NO_DEAD), true);
});

test("ValidTarget GA_ACTION: PICK and TALK", () => {
	// GA_PICK is 5, masked by GA_ACTION (15)
	const unstealable = mkActor({}, { [IE.IE_STATE_ID]: IE.STATE_CANTSTEAL });
	assert.equal(unstealable.validTarget(GA.ACTION & GA.PICK), false, "can't steal");
	const stealable = mkActor();
	assert.equal(stealable.validTarget(GA.PICK), true);
	// GA_TALK: hostile blocked
	const hostile = mkActor({}, { [IE.IE_EA]: 220 });
	assert.equal(hostile.validTarget(GA.TALK), false, "hostile can't talk");
	// GA_TALK: bats/birds (circle size 0) blocked
	const bird = mkActor({ circleSize: 0 });
	assert.equal(bird.validTarget(GA.TALK), false, "no circle size");
	// the XOR mask idiom: STATE_CANTLISTEN already contains STATE_SLEEP,
	// so the xor CLEARS that bit — a sleeping actor still fails the check
	// STATE_CANTLISTEN already contains STATE_SLEEP, so the xor CLEARS that bit:
	// a merely sleeping actor is still a valid talk target (the mask excludes sleep).
	const sleeper = mkActor({}, { [IE.IE_STATE_ID]: IE.STATE_SLEEP });
	assert.equal(sleeper.validTarget(GA.TALK), true, "sleep bit cancelled out of the mask");
	// but another CANTLISTEN member (e.g. STATE_DEAD, inside the mask) still blocks
	const deaf = mkActor({}, { [IE.IE_STATE_ID]: IE.STATE_DEAD });
	assert.equal(deaf.validTarget(GA.TALK), false, "non-sleep CANTLISTEN bit blocks");
});

test("ValidTarget GA_SELECT: timer / mindless / charmed-by-party / berserk", () => {
	const unselectable = mkActor();
	unselectable.UnselectableTimer = 5;
	assert.equal(unselectable.validTarget(GA.SELECT), false, "timer blocks");

	const mindless = mkActor({}, { [IE.IE_STATE_ID]: IE.STATE_MINDLESS });
	assert.equal(mindless.validTarget(GA.SELECT), false, "mindless blocked");

	// charmed by the party (EA_CHARMEDPC) is NOT selectable
	const charmedPC = mkActor({}, { [IE.IE_STATE_ID]: IE.STATE_CHARMED });
	charmedPC.Modified[IE.IE_EA] = IE.EA_CHARMEDPC;
	assert.equal(charmedPC.validTarget(GA.SELECT), false, "party-charmed blocked");
	// charmed by an enemy (EA_CHARMED) IS selectable
	const charmedEnemy = mkActor({}, { [IE.IE_STATE_ID]: IE.STATE_CHARMED });
	charmedEnemy.Modified[IE.IE_EA] = IE.EA_CHARMED;
	assert.equal(charmedEnemy.validTarget(GA.SELECT), true, "enemy-charmed selectable");

	const berserk = mkActor({}, { [IE.IE_STATE_ID]: IE.STATE_BERSERK });
	berserk.Modified[IE.IE_CHECKFORBERSERK] = 1;
	assert.equal(berserk.validTarget(GA.SELECT), false, "berserk + check blocked");
	const plain = mkActor();
	assert.equal(plain.validTarget(GA.SELECT), true);
});

test("ValidTarget GA_SELECT honours the immobile seam", () => {
	const rooted = mkActor({ immobile: () => true });
	assert.equal(rooted.validTarget(GA.SELECT), false);
});

test("ValidTarget GA_CAN_BUMP / ONLY_BUMPABLE use the combat counter + EA", () => {
	// ONLY_BUMPABLE: no combat, non-hostile, not sitting, not moving
	const b = mkActor({}, { [IE.IE_EA]: 10 });
	assert.equal(b.validTarget(GA.ONLY_BUMPABLE), true);
	const inCombat = mkActor({ combatCounter: 3 }, { [IE.IE_EA]: 10 });
	assert.equal(inCombat.validTarget(GA.ONLY_BUMPABLE), false, "combat blocks bumping");
	const sitting = mkActor({}, { [IE.IE_EA]: 10, [IE.IE_ANIMATION_ID]: 0x4000 });
	assert.equal(sitting.validTarget(GA.ONLY_BUMPABLE), false, "sitting patron skipped");
	// CAN_BUMP needs EA <= EA_CONTROLLABLE (15) or the NPCBUMP flag
	assert.equal(mkActor({}, { [IE.IE_EA]: 10 }).validTarget(GA.CAN_BUMP), true);
	assert.equal(mkActor({}, { [IE.IE_EA]: 100 }).validTarget(GA.CAN_BUMP), false);
	const bumped = mkActor({}, { [IE.IE_EA]: 100 });
	bumped.Modified[IE.IE_NPCBUMP] = 1;
	assert.equal(bumped.validTarget(GA.CAN_BUMP), true, "NPCBUMP override");
});

test("ValidTarget GA_BIGBAD gates on the animation-id ranges", () => {
	const ok = mkActor({}, { [IE.IE_ANIMATION_ID]: 0x1200 });
	assert.equal(ok.validTarget(GA.BIGBAD), true);
	const bad = mkActor({}, { [IE.IE_ANIMATION_ID]: 0x1300 });
	assert.equal(bad.validTarget(GA.BIGBAD), false, "0x1300-0x13FF excluded");
	// must also satisfy (id & 0xf00) == 0x200 and (id & 0xf) < 9
	const r2 = mkActor({}, { [IE.IE_ANIMATION_ID]: 0x1400 });
	assert.equal(r2.validTarget(GA.BIGBAD), false);
	const r3 = mkActor({}, { [IE.IE_ANIMATION_ID]: 0x1209 });
	assert.equal(r3.validTarget(GA.BIGBAD), false, "nibble 9 excluded");
});

// --- Targets (Targets.cpp) ---

const fake = (type, distance = 0, name = "X") => ({
	Type: type,
	Pos: { x: 0, y: 0 },
	getName: () => name,
	distance,
});

test("AddTarget keeps the list sorted by ascending distance", () => {
	const t = new Targets();
	t.AddTarget(fake(ST_AREA, 30, "c"), 30, 0);
	t.AddTarget(fake(ST_AREA, 5, "a"), 5, 0);
	t.AddTarget(fake(ST_AREA, 20, "b"), 20, 0);
	t.AddTarget(fake(ST_AREA, 40, "d"), 40, 0);
	assert.deepEqual(
		t.objects.map((o) => o.distance),
		[5, 20, 30, 40],
		"distance-sorted insert",
	);
	assert.equal(t.Count(), 4);
});

test("AddTarget rejects null and GLOBAL/ANY targets (Targets.cpp:88–98)", () => {
	const t = new Targets();
	t.AddTarget(null, 1, 0);
	t.AddTarget(fake(ST_GLOBAL), 1, 0);
	t.AddTarget(fake(ST_ANY), 1, 0);
	assert.equal(t.Count(), 0, "all refused");
});

test("AddTarget gates actors through ValidTarget only when flags are given", () => {
	const t = new Targets();
	const deadActor = mkActor({}, { [IE.IE_STATE_ID]: IE.STATE_DEAD });
	deadActor.Type = ST_ACTOR;
	t.AddTarget(deadActor, 1, GA.NO_DEAD);
	assert.equal(t.Count(), 0, "invalid target refused");
	// flags == 0 skips the gate entirely (upstream `if (flags && ...)`)
	t.AddTarget(deadActor, 1, 0);
	assert.equal(t.Count(), 1, "no flags → no gate");
});

test("GetTarget indexes only matching types", () => {
	const t = new Targets();
	const area = fake(ST_AREA, 1, "area");
	const a1 = fake(ST_ACTOR, 2, "a1");
	const a2 = fake(ST_ACTOR, 3, "a2");
	t.AddTarget(area, 1, 0);
	t.AddTarget(a1, 2, 0);
	t.AddTarget(a2, 3, 0);
	assert.equal(t.GetTarget(0, ST_ACTOR), a1, "first actor");
	assert.equal(t.GetTarget(1, ST_ACTOR), a2, "second actor");
	assert.equal(t.GetTarget(2, ST_ACTOR), null, "past the end");
	assert.equal(t.GetTarget(0, ST_ANY), area, "ST_ANY counts everything");
	assert.equal(t.GetTarget(0, ST_GLOBAL), null);
});

test("GetLastTarget walks back from the furthest entry", () => {
	const t = new Targets();
	const actor = fake(ST_ACTOR, 50, "actor");
	t.AddTarget(fake(ST_AREA, 10, "area"), 10, 0);
	t.AddTarget(actor, 50, 0);
	t.AddTarget(fake(ST_AREA, 90, "area2"), 90, 0);
	assert.equal(t.GetLastTarget(ST_ACTOR).actor, actor, "furthest actor, not furthest entry");
	assert.equal(t.GetLastTarget(ST_ANY).distance, 90, "ST_ANY → last entry");
	assert.equal(t.GetLastTarget(ST_GLOBAL), null);
});

test("cursor walk: GetFirstTarget/GetNextTarget filter by type (Matching.cpp idiom)", () => {
	const t = new Targets();
	const actors = [fake(ST_ACTOR, 1, "a1"), fake(ST_ACTOR, 3, "a2")];
	t.AddTarget(actors[0], 1, 0);
	t.AddTarget(fake(ST_AREA, 2, "x"), 2, 0);
	t.AddTarget(actors[1], 3, 0);
	const cur = Targets.cursor();
	const seen = [];
	for (let tt = t.GetFirstTarget(cur, ST_ACTOR); tt; tt = t.GetNextTarget(cur, ST_ACTOR))
		seen.push(tt.actor);
	assert.deepEqual(seen, actors, "only actors, in list order");
});

test("RemoveTargetAt erases in place and hands back the next (Targets.cpp:18)", () => {
	const t = new Targets();
	const keep = fake(ST_AREA, 99, "keep");
	const a1 = fake(ST_ACTOR, 1, "a1");
	const a2 = fake(ST_ACTOR, 2, "a2");
	t.AddTarget(a1, 1, 0);
	t.AddTarget(a2, 2, 0);
	t.AddTarget(keep, 3, 0);
	// the classic filter loop: keep actors with distance > 1, erase the rest
	const cur = Targets.cursor();
	let tt = t.GetFirstTarget(cur, ST_ACTOR);
	const removed = [];
	while (tt) {
		if (tt.distance > 1) {
			tt = t.GetNextTarget(cur, ST_ACTOR);
		} else {
			removed.push(tt.actor);
			tt = t.RemoveTargetAt(cur);
		}
	}
	assert.deepEqual(removed, [a1], "the too-close actor dropped");
	assert.equal(t.Count(), 2, "a2 + area remain");
	assert.ok(!t.objects.some((o) => o.actor === a1), "a1 gone");
	assert.ok(
		t.objects.some((o) => o.actor === keep),
		"non-matching entries untouched",
	);
});

test("Pop drops the nearest target; Clear empties", () => {
	const t = new Targets();
	t.AddTarget(fake(ST_AREA, 5), 5, 0);
	t.AddTarget(fake(ST_AREA, 1), 1, 0);
	assert.equal(t.objects[0].distance, 1);
	t.Pop();
	assert.deepEqual(
		t.objects.map((o) => o.distance),
		[5],
		"nearest dropped",
	);
	t.Clear();
	assert.equal(t.Count(), 0);
});

test("FilterObjectRect drops out-of-rect entries and no-ops on a degenerate rect", () => {
	const t = new Targets();
	const inside = fake(ST_ACTOR, 1, "in");
	const outside = fake(ST_ACTOR, 2, "out");
	inside.Pos = { x: 5, y: 5 };
	outside.Pos = { x: 500, y: 500 };
	t.AddTarget(inside, 1, 0);
	t.AddTarget(outside, 2, 0);
	// injected IsInObjectRect (GSUtils.cpp:1690) — x/y in [0, w) × [0, h)
	const inRect = (pos, r) => pos.x >= r.x && pos.x < r.x + r.w && pos.y >= r.y && pos.y < r.y + r.h;
	t.FilterObjectRect({ objectRect: { x: 0, y: 0, w: 100, h: 100 } }, inRect);
	assert.deepEqual(
		t.objects.map((o) => o.actor),
		[inside],
		"outside dropped",
	);
	// a zero-extent rect matches nothing → list left alone
	t.AddTarget(outside, 2, 0);
	t.FilterObjectRect({ objectRect: { x: 0, y: 0, w: 0, h: 0 } }, inRect);
	assert.equal(t.Count(), 2, "degenerate rect is a no-op");
	// missing seam is a no-op too (never throws)
	t.FilterObjectRect({ objectRect: { x: 0, y: 0, w: 10, h: 10 } }, null);
	assert.equal(t.Count(), 2);
});

test("dump reports actor names only", () => {
	const t = new Targets();
	t.AddTarget(fake(ST_ACTOR, 1, "bob"), 1, 0);
	t.AddTarget(fake(ST_AREA, 2, "door"), 2, 0);
	const lines = [];
	t.dump((s) => lines.push(s));
	assert.deepEqual(lines, ["Target dump (actors only):", "bob"]);
});

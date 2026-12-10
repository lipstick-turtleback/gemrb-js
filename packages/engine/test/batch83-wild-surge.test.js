// Batch 83 — CheckWildSurge/HandleHardcodedSurge + CastSpell/CastSpellPoint +
// DirectlyCastSpell* (round 550). Pins Scriptable.cpp:1219–1598 — the last
// slice of the spell-cast pipeline.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	Actor,
	AreaMap,
	HCStrings,
	IE,
	IE_ANI,
	IE_SPL,
	Point,
	SPL_FLAGS,
	SPLExtHeader,
	Spell,
	TRIGGER,
	WSTC,
} from "../src/index.js";

function mkSpell(o = {}) {
	const s = new Spell();
	s.SpellType = IE_SPL.WIZARD;
	s.SpellLevel = 3;
	s.Name = "SPWI112";
	const h = new SPLExtHeader();
	h.ProjectileAnimation = 5;
	h.Range = 30;
	h.CastingTime = 5;
	h.features = [];
	s.ext_headers = [h];
	Object.assign(s, o);
	return s;
}

function scene({ spl = mkSpell(), services = {}, surge = null } = {}) {
	const messages = [];
	const appliedSpells = [];
	const isSpellRef = (ref) => /^(SPWI|SPPR|SPIN|SPCL|SPIT)/.test(ref ?? "");
	const actor = new Actor({
		getSpell: (ref) => (isSpellRef(ref) && ref !== "SPWI999" ? spl : null),
		getProjectileByIndex: () => ({
			ExtFlags: 0,
			Speed: 20,
			getType: () => 1,
			getHeight: () => 0,
			setCaster() {},
			moveTo() {},
			setupZPos() {},
			setTarget() {},
			setEffects() {},
		}),
		game: {
			combatCounter: 0,
			getActorByGlobalID: () => null,
			time: { round_size: 90, attack_round_size: 60 },
		},
		gameData: {
			getSurgeSpell: () => surge,
			getSpecialSpell: () => 0,
			getSpell: (ref) => (isSpellRef(ref) ? spl : null),
		},
		// the prefix is an HCStrings lookup; the surge message a plain TLK strref
		getHCString: (idx) => (idx === HCStrings.WildSurge ? "Wild Surge:" : ""),
		getString: (ref) => (ref === 157 ? "Chaos Shield" : "surge msg"),
		displaymsg: {
			displayStringName: (text) => messages.push(text),
			displayConstantStringName: (str) => messages.push(`const:${str}`),
		},
		applySpell: (ref, target, caster, level) => appliedSpells.push({ ref, target, caster, level }),
		roll: () => 1, // d100 → 1 (surge eligible), d20 → 1
		...services,
	});
	actor.setPos(new Point(0, 0));
	actor.area = new AreaMap("test", null, { isVisibleLOS: () => true });
	actor.SpellHeader = 0;
	actor.SpellResRef = "SPWI112";
	actor.luckyRoll = () => 50;
	actor.Modified[IE.IE_SPELLFAILUREMAGE] = 0;
	return { actor, spl, messages, appliedSpells };
}

test("CheckWildSurge: gates — type, cutscene, stats, flags (Scriptable.cpp:1427–1448)", () => {
	const s = scene();
	s.actor.Modified[IE.IE_SURGEMOD] = 10;
	assert.equal(s.actor.checkWildSurge(), 0, "roll 1 + 10 + level < 100 but no surge table → 0");
	// non-actor
	const door = new Actor();
	door.Type = 4;
	assert.equal(door.checkWildSurge(), 0);
	// cutscene
	const cs = scene({ services: { gameControl: { inCutscene: () => true } } });
	cs.actor.Modified[IE.IE_SURGEMOD] = 10;
	assert.equal(cs.actor.checkWildSurge(), 0);
	// no surgemod/forcesurge → never surges
	const calm = scene();
	assert.equal(calm.actor.checkWildSurge(), 0);
	// HLA / TRIGGER spells are nonmagic
	const hla = scene({ spl: mkSpell({ Flags: SPL_FLAGS.HLA }) });
	hla.actor.Modified[IE.IE_SURGEMOD] = 10;
	assert.equal(hla.actor.checkWildSurge(), 0);
	// roll > 5 without forcesurge → no surge
	const high = scene({ services: { roll: () => 50 } });
	high.actor.Modified[IE.IE_SURGEMOD] = 10;
	assert.equal(high.actor.checkWildSurge(), 0);
});

test("CheckWildSurge: chaos shield averts + decrements (Scriptable.cpp:1457–1463)", () => {
	const decreased = [];
	const s = scene({
		services: {
			fxqueue: {
				svc: () => ({ resolveEffect: (name) => (name === "ChaosShieldModifier" ? 300 : -1) }),
				decreaseParam1OfEffect: (op, amt) => decreased.push({ op, amt }),
			},
		},
	});
	s.actor.Modified[IE.IE_SURGEMOD] = 10;
	s.actor.Modified[IE.IE_CHAOSSHIELD] = 1;
	assert.equal(s.actor.checkWildSurge(), 0);
	assert.deepEqual(decreased, [{ op: 300, amt: 1 }]);
	assert.ok(s.messages.includes("const:157"), "chaos shield feedback");
});

test("CheckWildSurge: real surge spell swaps the resref (Scriptable.cpp:1466–1483)", () => {
	const s = scene({ surge: { spell: "SPWI304", message: 200 } });
	s.actor.Modified[IE.IE_SURGEMOD] = 10;
	// roll 1 + surgemod 10 + caster level (0 → but forcesurge 0 adds level) < 100
	assert.equal(s.actor.checkWildSurge(), 0);
	assert.equal(s.actor.SpellResRef, "SPWI304", "spell swapped");
	assert.ok(
		s.messages.some((m) => m.startsWith("Wild Surge:")),
		"surge feedback",
	);
});

test("CheckWildSurge: hardcoded success/failure (Scriptable.cpp:1474–1480)", () => {
	const ok = scene({ surge: { spell: "0.3", message: 200 } });
	ok.actor.Modified[IE.IE_SURGEMOD] = 10;
	assert.equal(ok.actor.checkWildSurge(), 0);
	assert.equal(ok.actor.wildSurgeMods.num_castings, 3);
	const bad = scene({ surge: { spell: "X.1", message: 200 } });
	bad.actor.Modified[IE.IE_SURGEMOD] = 10;
	assert.equal(bad.actor.checkWildSurge(), 1, "substitution failed");
	assert.equal(bad.actor.SpellHeader, -1);
	assert.equal(bad.actor.SpellResRef, "");
	assert.equal(bad.actor.StanceID, IE_ANI.READY);
});

test("HandleHardcodedSurge: mod-setting cases (Scriptable.cpp:1508–1583)", () => {
	const s = scene();
	const a = s.actor;
	const spl = s.spl;
	a.handleHardcodedSurge("1.7", spl, a);
	assert.equal(a.wildSurgeMods.projectile_id, 7);
	a.handleHardcodedSurge("2.4", spl, a);
	assert.equal(a.wildSurgeMods.target_type, 4);
	assert.equal(a.wildSurgeMods.target_change_type, WSTC.ADDTYPE);
	a.handleHardcodedSurge("4.2", spl, a);
	assert.equal(a.wildSurgeMods.target_change_type, WSTC.SETTYPE);
	a.handleHardcodedSurge("5", spl, a);
	assert.equal(a.wildSurgeMods.target_change_type, WSTC.RANDOMIZE);
	a.handleHardcodedSurge("6.-2", spl, a);
	assert.equal(a.wildSurgeMods.saving_throw_mod, -2);
	a.handleHardcodedSurge("8.50", spl, a);
	assert.equal(a.wildSurgeMods.projectile_speed_mod, 50);
	a.handleHardcodedSurge("+SPWI105", spl, a);
	assert.deepEqual(s.appliedSpells, [
		{ ref: "SPWI105", target: a, caster: a, level: a.getCasterLevel(1) },
	]);
});

test("HandleHardcodedSurge: case 7 picks a known spell (Scriptable.cpp:1568–1580)", () => {
	const book = {
		getTypes: () => 2,
		getKnownSpellsCount: (type, lvl) => (type === 1 && lvl === 2 ? 3 : 0),
		getKnownSpell: (type, lvl, id) => ({ SpellResRef: `SPWI30${id}` }),
	};
	const s = scene({ services: { spellbook: book, roll: () => 2 } });
	s.actor.handleHardcodedSurge("7", s.spl, s.actor);
	assert.equal(s.actor.SpellResRef, "SPWI302", "roll 2 → index 2");
});

test("HandleHardcodedSurge: case 3 recursive reroll (Scriptable.cpp:1521–1562)", () => {
	// forcesurge 7 during rerolls: check = roll + surgemod (no level bonus);
	// roll 1 + surgemod 200 → >= 100 → normal cast, no further surge
	const s = scene({ services: { roll: () => 1 } });
	const a = s.actor;
	const target = new Actor();
	target.setPos(new Point(10, 20));
	a.area.actors.push(target);
	a.Modified[IE.IE_SURGEMOD] = 200;
	a.Modified[IE.IE_FORCESURGE] = 1;
	a.objects.LastSpellTarget = target.getGlobalID();
	a.objects.LastTargetPos = new Point(10, 20);
	a.WMLevelMod = 9;
	const ok = a.handleHardcodedSurge("3.2", s.spl, a);
	assert.equal(ok, true);
	assert.equal(a.Modified[IE.IE_FORCESURGE], 1, "forcesurge restored");
	// two rerolls cast two projectiles (instant, via CastSpellEnd)
	assert.equal(a.area.projectiles.length, 2);
	assert.equal(a.SpellResRef, "SPWI112", "original ref restored after End resets");
	// upstream quirk kept: with NO LastSpellTarget the targetpos branch is
	// inverted (assigns only when LastTargetPos IsInvalid), so ground-target
	// rerolls get an invalid point and cast nothing.
	const g = scene({ services: { roll: () => 1 } });
	g.actor.Modified[IE.IE_SURGEMOD] = 200;
	g.actor.objects.LastSpellTarget = 0;
	g.actor.objects.LastTargetPos = new Point(10, 20);
	g.actor.handleHardcodedSurge("3.2", g.spl, g.actor);
	assert.equal(g.actor.area.projectiles.length, 0, "inverted branch → no ground reroll cast");
});

test("CastSpellPoint: full cast path (Scriptable.cpp:1264–1296)", () => {
	const s = scene();
	const dur = s.actor.castSpellPoint(new Point(10, 20), false, false, false, 4);
	assert.equal(dur, 45, "CastingTime 5 × 90 / 10");
	assert.deepEqual(s.actor.objects.LastTargetPos, new Point(10, 20));
	assert.equal(s.actor.objects.LastSpellTarget, 0);
	assert.equal(s.actor.AuraCooldown, 60, "attack_round_size");
	// instant + noInterrupt skips the aura cooldown
	const s2 = scene();
	s2.actor.castSpellPoint(new Point(10, 20), false, true, true, 4);
	assert.equal(s2.actor.AuraCooldown, 0);
});

test("CastSpellPoint: stance gate + CanCast failure (Scriptable.cpp:1269–1283)", () => {
	// depleting cast without a spellbook aborts
	const s = scene();
	assert.equal(s.actor.castSpellPoint(new Point(10, 20), true, false, false, 4), -1);
	assert.equal(s.actor.StanceID, IE_ANI.READY);
	// CanCast failure (silenced) resets the resref
	const s2 = scene();
	s2.actor.Modified[IE.IE_STATE_ID] |= IE.STATE_SILENCED;
	assert.equal(s2.actor.castSpellPoint(new Point(10, 20), false, false, false, 4), -1);
	assert.equal(s2.actor.SpellResRef, "");
	assert.equal(s2.actor.StanceID, IE_ANI.READY);
});

test("CastSpell: actor target stored, self keeps invisibility (Scriptable.cpp:1301–1344)", () => {
	const s = scene();
	const target = new Actor();
	target.setPos(new Point(50, 60));
	s.actor.area.actors.push(target);
	const dur = s.actor.castSpell(target, false, false, false, 4);
	assert.equal(dur, 45);
	assert.equal(s.actor.objects.LastSpellTarget, target.getGlobalID());
	assert.deepEqual(s.actor.objects.LastTargetPos, new Point(50, 60));
	// non-actor targets (doors/containers) store no LastSpellTarget
	const door = new Actor();
	door.Type = 4; // ST_DOOR
	door.setPos(new Point(1, 2));
	s.actor.castSpell(door, false, true, true, 4);
	assert.equal(s.actor.objects.LastSpellTarget, door.getGlobalID(), "doors are stored too");
});

test("CastSpell: self-target maintains invisibility (Scriptable.cpp:1338–1341)", () => {
	const s = scene();
	s.actor.Modified[IE.IE_STATE_ID] |= IE.STATE_INVISIBLE;
	s.actor.castSpell(s.actor, false, false, false, 4);
	assert.ok(s.actor.Modified[IE.IE_STATE_ID] & IE.STATE_INVISIBLE, "self-target keeps invis");
	// casting at another actor breaks it
	const s2 = scene();
	const target = new Actor();
	s2.actor.area.actors.push(target);
	s2.actor.Modified[IE.IE_STATE_ID] |= IE.STATE_INVISIBLE;
	s2.actor.fxqueue = {
		svc: () => ({ resolveEffect: () => 142 }),
		createEffect: (op) => ({ Opcode: op }),
		applyEffect: (t) => {
			t.Modified[IE.IE_STATE_ID] &= ~IE.STATE_INVISIBLE;
		},
		hasEffectWithParam: () => null,
		effects: [],
	};
	s2.actor.castSpell(target, false, false, false, 4);
	assert.equal(
		s2.actor.Modified[IE.IE_STATE_ID] & IE.STATE_INVISIBLE,
		0,
		"other-target breaks invis",
	);
});

test("DirectlyCastSpellPoint: instant cast + target save/restore (Scriptable.cpp:1219–1239)", () => {
	const s = scene();
	s.actor.objects.LastTargetPos = new Point(99, 99);
	s.actor.objects.LastSpellTarget = 1234;
	s.actor.SpellHeader = 2;
	s.actor.directlyCastSpellPoint(new Point(10, 20), "SPWI112", 4, true, false);
	assert.equal(s.actor.area.projectiles.length, 1, "cast happened");
	assert.deepEqual(s.actor.objects.LastTargetPos, new Point(99, 99), "pos restored");
	assert.equal(s.actor.objects.LastSpellTarget, 1234, "target restored");
	assert.equal(s.actor.SpellHeader, 2, "header restored");
	// missing spell → no-op
	const s2 = scene();
	s2.actor.directlyCastSpellPoint(new Point(10, 20), "SPWI999", 4, true, false);
	assert.equal(s2.actor.area.projectiles.length, 0);
});

test("DirectlyCastSpell: actor-target shortcut (Scriptable.cpp:1241–1262)", () => {
	const s = scene();
	const target = new Actor();
	target.setPos(new Point(50, 60));
	s.actor.area.actors.push(target);
	s.actor.objects.LastSpellTarget = 4321;
	s.actor.directlyCastSpell(target, "SPWI112", 4, true, false);
	assert.equal(s.actor.area.projectiles.length, 1);
	assert.equal(s.actor.objects.LastSpellTarget, 4321, "target restored");
});

test("CST-2: a surge checks replacement existence and releases the original spell (Scriptable.cpp:1442–1492)", () => {
	const spell = mkSpell();
	const lookedUp = [];
	const existenceChecks = [];
	const released = [];
	const { actor } = scene({
		services: {
			getSpell: (ref) => {
				lookedUp.push(ref);
				return spell;
			},
			freeSpell: (_spell, ref) => released.push(ref),
			gameData: {
				exists: (ref) => {
					existenceChecks.push(ref);
					return true;
				},
				getSurgeSpell: () => ({ spell: "SPWI304", message: 200 }),
			},
		},
	});
	actor.Modified[IE.IE_SURGEMOD] = 10;
	assert.equal(actor.checkWildSurge(), 0);
	assert.equal(actor.SpellResRef, "SPWI304");
	assert.deepEqual(lookedUp, ["SPWI112"]);
	assert.deepEqual(existenceChecks, ["SPWI304"]);
	assert.deepEqual(released, ["SPWI112"]);
});

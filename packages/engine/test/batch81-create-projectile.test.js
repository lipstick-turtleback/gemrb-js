// Batch 81 — CreateProjectile/ModifyProjectile + Map projectile intake +
// Spell.clone + CureSanctuary (round 548). Pins Scriptable.cpp:696–879,
// Map.cpp:2475–2501,3468–3482, Actor.cpp:10951–10958.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	Actor,
	AreaMap,
	Door,
	Effect,
	FX_TARGET,
	GFFlags,
	GUIColors,
	IE,
	IE_SPL,
	Point,
	ScriptableType,
	SPL_FLAGS,
	SPLExtHeader,
	Spell,
	TRIGGER,
	WSTC,
} from "../src/index.js";

const PEF_WALL = 32768;

function mkPro(o = {}) {
	return {
		ExtFlags: 0,
		Speed: 20,
		Range: 0,
		form: 0,
		caster: null,
		moved: null,
		target: null,
		effects: null,
		getType: () => 1,
		getHeight: () => 0,
		setCaster(id, level) {
			this.caster = { id, level };
		},
		moveTo(map, src) {
			this.moved = { map, src };
		},
		setupZPos() {},
		setTarget(tar, fake) {
			this.target = { tar, fake };
		},
		setEffects(q) {
			this.effects = q;
		},
		...o,
	};
}

function mkSpell(o = {}) {
	const s = new Spell();
	s.SpellType = IE_SPL.WIZARD;
	s.SpellLevel = 3;
	s.Name = "SPWI112";
	s.SpellName = 100;
	const h = new SPLExtHeader();
	h.ProjectileAnimation = 5;
	h.Range = 30;
	h.features = [];
	s.ext_headers = [h];
	Object.assign(s, o);
	return s;
}

function scene({ spl = mkSpell(), pro = mkPro(), services = {}, area } = {}) {
	const messages = [];
	const autopauses = [];
	const actor = new Actor({
		getSpell: () => spl,
		getProjectileByIndex: (idx) => (idx === 5 ? pro : null),
		game: { combatCounter: 0, getActorByGlobalID: () => null },
		autopause: (flag, who) => autopauses.push({ flag, who }),
		hasFeedback: () => true,
		getString: (ref) => (ref === 100 ? "Magic Missile" : ref === 56 ? "Casts" : ""),
		displaymsg: { displayStringName: (text, color, who) => messages.push({ text, color, who }) },
		roll: (dice, _size, adj) => dice + adj,
		...services,
	});
	actor.setPos(new Point(0, 0));
	actor.area = area ?? new AreaMap("test", null, { isVisibleLOS: () => true });
	actor.SpellHeader = 0;
	actor.SpellResRef = "SPWI112";
	actor.objects.LastTargetPos = new Point(10, 20);
	return { actor, spl, pro, messages, autopauses };
}

test("CreateProjectile: launch, caster stamp, triggers + feedback (Scriptable.cpp:797–879)", () => {
	const s = scene();
	s.actor.createProjectile("SPWI112", 0, 4, false);
	assert.equal(s.actor.area.projectiles.length, 1);
	assert.deepEqual(s.pro.caster, { id: s.actor.getGlobalID(), level: 4 });
	assert.equal(s.pro.moved.src, s.actor.Pos, "launches from the caster");
	assert.deepEqual(s.pro.target.tar, new Point(10, 20), "ground target = LastTargetPos");
	assert.ok(s.actor.matchTrigger(TRIGGER.spellcast, s.actor.getGlobalID()), "SeeSpellCast");
	assert.equal(s.messages[0].text, "Magic Missile : " + s.actor.getName());
	assert.equal(s.messages[0].color, GUIColors.WHITE);
});

test("CreateProjectile: actor target + fake flag (Scriptable.cpp:866–870)", () => {
	const s = scene();
	s.actor.createProjectile("SPWI112", 4242, 4, true);
	assert.deepEqual(s.pro.target, { tar: 4242, fake: true });
});

test("CreateProjectile: traps launch from TrapLaunch (Scriptable.cpp:845–852)", () => {
	const door = new Door({
		getSpell: () => mkSpell(),
		getProjectileByIndex: () => mkPro(),
		game: { combatCounter: 0 },
	});
	door.area = new AreaMap("test");
	door.SpellHeader = 0;
	door.TrapLaunch = new Point(77, 88);
	door.objects.LastTargetPos = new Point(10, 20);
	door.createProjectile("SPWI112", 0, 1, false);
	assert.deepEqual(door.area.projectiles[0].moved.src, new Point(77, 88));
});

test("AREACAST-1: an area's spell starts at its target, and an instant one goes off at once", () => {
	const cast = ({ ee = true, instant = true, tgt = 0 } = {}) => {
		let updates = 0;
		const pro = mkPro({
			Extension: {},
			state: 0,
			update() {
				updates++;
				this.state += 2;
			},
		});
		const area = new AreaMap("test", null, {
			getSpell: () => mkSpell(),
			getProjectileByIndex: () => pro,
			hasFeature: (f) => ee && f === GFFlags.HAS_EE_EFFECTS,
		});
		area.area = area;
		area.SpellHeader = 0;
		area.objects.LastTargetPos = new Point(10, 20);
		area.getScriptableByGlobalID = (id) => (id === 7 ? { Pos: new Point(300, 400) } : null);
		area.createProjectile("SPWI112", tgt, 1, false, instant);
		return { from: pro.moved.src, updates };
	};
	assert.deepEqual(cast(), { from: new Point(10, 20), updates: 3 });
	assert.deepEqual(cast({ tgt: 7 }).from, new Point(300, 400));
	assert.equal(cast({ instant: false }).updates, 0);
	const classic = cast({ ee: false });
	assert.deepEqual([classic.from.x, classic.from.y, classic.updates], [0, 0, 0]);
});

test("CreateProjectile: num_castings replication + PST duplication (Scriptable.cpp:810–823)", () => {
	const s = scene();
	s.actor.wildSurgeMods.num_castings = 3;
	s.actor.createProjectile("SPWI112", 0, 4, false);
	assert.equal(s.actor.area.projectiles.length, 3);
	// PST Enoll Eva duplication caps at 2 even with more castings ordered
	const pst = scene({ services: { hasFeature: (f) => f === GFFlags.PST_STATE_FLAGS } });
	pst.actor.wildSurgeMods.num_castings = 5;
	pst.actor.Modified[IE.IE_STATE_ID] |= IE.STATE_EE_DUPL;
	pst.actor.createProjectile("SPWI112", 0, 4, false);
	assert.equal(pst.actor.area.projectiles.length, 2);
});

test("CreateProjectile: hostile spells cure sanctuary (Scriptable.cpp:812–814)", () => {
	const applied = [];
	const s = scene({
		spl: mkSpell({ Flags: SPL_FLAGS.HOSTILE }),
		services: {
			fxqueue: {
				svc: () => ({ resolveEffect: () => 100 }),
				hasEffectWithParam: () => null,
				createEffect: (op, p1, p2, t) => ({ Opcode: op, TimingMode: t }),
				applyEffect: (target, fx) => applied.push(fx),
			},
		},
	});
	s.actor.Modified[IE.IE_SANCTUARY] = 1;
	s.actor.createProjectile("SPWI112", 0, 4, false);
	assert.equal(applied.length, 1, "Cure:Sanctuary applied");
	assert.equal(applied[0].Opcode, 100);
});

test("CreateProjectile: wall uniqueness skips duplicates (Scriptable.cpp:858–862)", () => {
	const s = scene({ pro: mkPro({ ExtFlags: PEF_WALL }) });
	s.actor.area.projectiles.push(mkPro()); // same type already up
	s.actor.createProjectile("SPWI112", 0, 4, false);
	assert.equal(s.actor.area.projectiles.length, 1, "silently discarded");
	// the cast still happened — triggers/feedback fire after the loop
	assert.ok(s.actor.matchTrigger(TRIGGER.spellcast, s.actor.getGlobalID()));
});

test("CreateProjectile: missing projectile aborts before triggers (Scriptable.cpp:838–841)", () => {
	const s = scene({ services: { getProjectileByIndex: () => null } });
	s.actor.createProjectile("SPWI112", 0, 4, false);
	assert.equal(s.actor.area.projectiles.length, 0);
	assert.equal(s.actor.matchTrigger(TRIGGER.spellcast), false);
});

test("CreateProjectile: combat autopause for extended party (Scriptable.cpp:874–876)", () => {
	const s = scene();
	s.actor.services.game.combatCounter = 10;
	s.actor.InParty = true;
	s.actor.createProjectile("SPWI112", 0, 4, false);
	assert.deepEqual(s.autopauses, [{ flag: 9, who: s.actor }]);
});

test("ModifyProjectile: SETTYPE retargets features + refetch (Scriptable.cpp:705–713)", () => {
	const f1 = new Effect();
	f1.Target = FX_TARGET.PRESET;
	const spl = mkSpell();
	spl.ext_headers[0].features = [f1];
	const s = scene({ spl });
	s.actor.wildSurgeMods.target_change_type = WSTC.SETTYPE;
	s.actor.wildSurgeMods.target_type = FX_TARGET.ALL;
	const base = mkPro();
	const out = s.actor.modifyProjectile(base, spl, 0, 4);
	assert.equal(spl.ext_headers[0].features[0].Target, FX_TARGET.ALL);
	assert.notEqual(out, base, "refetched");
	assert.deepEqual(out.caster, { id: s.actor.getGlobalID(), level: 4 });
});

test("ModifyProjectile: ADDTYPE applies non-self features to caster (Scriptable.cpp:714–729)", () => {
	const selfFx = new Effect();
	selfFx.Target = FX_TARGET.SELF;
	const otherFx = new Effect();
	otherFx.Target = FX_TARGET.PRESET;
	const spl = mkSpell();
	spl.ext_headers[0].features = [selfFx, otherFx];
	const applied = [];
	const s = scene({ spl, services: { applyEffect: (fx, target) => applied.push({ fx, target }) } });
	s.actor.wildSurgeMods.target_change_type = WSTC.ADDTYPE;
	s.actor.wildSurgeMods.target_type = FX_TARGET.ALL;
	s.actor.modifyProjectile(mkPro(), spl, 0, 4);
	assert.equal(selfFx.Target, FX_TARGET.ALL, "self feature retargeted");
	assert.equal(applied.length, 1, "non-self feature applied to caster");
	assert.equal(applied[0].target, s.actor);
});

test("ModifyProjectile: RANDOMIZE picks another actor (Scriptable.cpp:730–757)", () => {
	const other = new Actor();
	other.setPos(new Point(50, 60));
	const area = new AreaMap("test");
	area.actors.push(other);
	const selfFx = new Effect();
	selfFx.Target = FX_TARGET.SELF;
	const spl = mkSpell();
	spl.ext_headers[0].features = [selfFx];
	const s = scene({ spl, area, services: { roll: () => 0 } });
	s.actor.wildSurgeMods.target_change_type = WSTC.RANDOMIZE;
	s.actor.modifyProjectile(mkPro(), spl, 1, 4);
	assert.equal(s.actor.objects.LastSpellTarget, other.getGlobalID());
	assert.deepEqual(s.actor.objects.LastTargetPos, new Point(50, 60));
	assert.equal(selfFx.Target, FX_TARGET.PRESET, "self → preset for random target");
});

test("ModifyProjectile: save bonus, projectile swap, speed factor (Scriptable.cpp:766–794)", () => {
	const f = new Effect();
	f.SavingThrowBonus = 1;
	const spl = mkSpell();
	spl.ext_headers[0].features = [f];
	const s = scene({ spl });
	s.actor.wildSurgeMods.saving_throw_mod = -2;
	s.actor.wildSurgeMods.projectile_speed_mod = 50;
	const pro = mkPro({ Speed: 20 });
	s.actor.modifyProjectile(pro, spl, 0, 4);
	assert.equal(f.SavingThrowBonus, -1);
	assert.equal(pro.Speed, 10, "50%");
	s.actor.wildSurgeMods.projectile_speed_mod = 1;
	s.actor.modifyProjectile(pro, spl, 0, 4);
	assert.equal(pro.Speed, 1, "floor at 1");
	// projectile swap refetches with the new animation id
	s.actor.wildSurgeMods.projectile_id = 5;
	const out = s.actor.modifyProjectile(pro, spl, 0, 4);
	assert.equal(spl.ext_headers[0].ProjectileAnimation, 5);
	assert.notEqual(out, pro);
});

test("Map.addProjectile: height-sorted insertion (Map.cpp:2475–2483)", () => {
	const m = new AreaMap("test");
	m.addProjectile(mkPro({ getHeight: () => 5 }));
	m.addProjectile(mkPro({ getHeight: () => 1 }));
	m.addProjectile(mkPro({ getHeight: () => 3 }));
	assert.deepEqual(
		m.projectiles.map((p) => p.getHeight()),
		[1, 3, 5],
	);
});

test("Map.seeSpellCast: trigger type by spell number (Map.cpp:3468–3482)", () => {
	const m = new AreaMap("test");
	const a = new Actor();
	m.seeSpellCast(a, 1005); // priest
	assert.ok(a.matchTrigger(TRIGGER.spellcastpriest, a.getGlobalID()));
	m.seeSpellCast(a, 2112); // wizard
	assert.ok(a.matchTrigger(TRIGGER.spellcast, a.getGlobalID()));
	m.seeSpellCast(a, 3042); // innate
	assert.ok(a.matchTrigger(TRIGGER.spellcastinnate, a.getGlobalID()));
	const door = new Door();
	m.seeSpellCast(door, 2112);
	assert.equal(door.matchTrigger(TRIGGER.spellcast), false, "non-actors skipped");
});

test("Spell.clone: deep copy isolates surge mutations (Scriptable.cpp:1348–1349 `Spell spl(*splBase)`)", () => {
	const base = mkSpell();
	const f = new Effect();
	f.Target = FX_TARGET.SELF;
	base.ext_headers[0].features = [f];
	const copy = base.clone();
	copy.ext_headers[0].features[0].Target = FX_TARGET.ALL;
	copy.ext_headers[0].ProjectileAnimation = 99;
	assert.equal(f.Target, FX_TARGET.SELF, "base feature untouched");
	assert.equal(base.ext_headers[0].ProjectileAnimation, 5, "base header untouched");
});

test("CureSanctuary: overlay cleared + effect applied (Actor.cpp:10951–10958)", () => {
	const applied = [];
	const a = new Actor({
		fxqueue: {
			svc: () => ({ resolveEffect: (name) => (name === "Cure:Sanctuary" ? 100 : -1) }),
			hasEffectWithParam: () => null,
			createEffect: (op, p1, p2, t) => ({ Opcode: op, TimingMode: t }),
			applyEffect: (target, fx) => applied.push(fx),
		},
	});
	a.Modified[IE.IE_SANCTUARY] = 1;
	a.cureSanctuary();
	assert.equal(applied.length, 1);
	assert.equal(applied[0].Opcode, 100);
});

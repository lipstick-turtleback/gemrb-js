// Batch 82 — CastSpellPointEnd/CastSpellEnd + GetSpellDistance +
// Map.getScriptable (round 549). Pins Scriptable.cpp:941–1097,
// GSUtils.cpp:2019–2046, Map.cpp:1878–1896.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import {
	getSpellDistance as getGSUtilsSpellDistance,
	MIC,
	MNT,
} from "../src/core/GameScript/GSUtils.js";
import {
	Actor,
	AreaMap,
	angleFromPoints,
	Door,
	feet2Pixels,
	GameData,
	getSpellDistance,
	IE,
	IE_ANI,
	IE_SPL,
	Point,
	Scriptable,
	ScriptableType,
	SPLExtHeader,
	Spell,
	TRIGGER,
} from "../src/index.js";

function mkPro(o = {}) {
	return {
		ExtFlags: 0,
		Speed: 20,
		caster: null,
		target: null,
		getType: () => 1,
		getHeight: () => 0,
		setCaster(id, level) {
			this.caster = { id, level };
		},
		moveTo() {},
		setupZPos() {},
		setTarget(tar, fake) {
			this.target = { tar, fake };
		},
		setEffects() {},
		...o,
	};
}

function mkSpell(o = {}) {
	const s = new Spell();
	s.SpellType = IE_SPL.WIZARD;
	s.SpellLevel = 3;
	s.Name = "SPWI112";
	s.CompletionSound = "CAS_P01";
	const h = new SPLExtHeader();
	h.ProjectileAnimation = 5;
	h.Range = 30;
	h.features = [];
	s.ext_headers = [h];
	Object.assign(s, o);
	return s;
}

function scene({ spl = mkSpell(), pro = mkPro(), services = {} } = {}) {
	const sounds = [];
	const actor = new Actor({
		getSpell: () => spl,
		getProjectileByIndex: (idx) => (idx === 5 ? pro : null),
		game: { combatCounter: 0, getActorByGlobalID: () => null },
		gameData: { getSpell: () => spl },
		playSound: (sound, pos) => sounds.push({ sound, pos }),
		roll: (dice, _size, adj) => dice + adj,
		...services,
	});
	actor.setPos(new Point(0, 0));
	actor.area = new AreaMap("test", null, { isVisibleLOS: () => true });
	actor.SpellHeader = 0;
	actor.SpellResRef = "SPWI112";
	actor.objects.LastTargetPos = new Point(10, 20);
	actor.objects.LastTrigger = 777;
	return { actor, spl, pro, sounds };
}

test("CastSpellPointEnd: full finish — projectile, triggers, reset (Scriptable.cpp:941–1019)", () => {
	const s = scene();
	const target = new Actor();
	target.setPos(new Point(10, 20));
	s.actor.area.actors.push(target);
	s.actor.castSpellPointEnd(4, false);
	assert.equal(s.actor.area.projectiles.length, 1, "projectile launched");
	assert.deepEqual(s.pro.caster, { id: s.actor.getGlobalID(), level: 4 });
	assert.equal(s.actor.StanceID, IE_ANI.CONJURE, "conjure stance");
	assert.deepEqual(s.sounds, [{ sound: "CAS_P01", pos: s.actor.Pos }]);
	// broadcast reached the caster (sender included) and the area
	assert.ok(s.actor.matchTrigger(TRIGGER.spellcast, s.actor.getGlobalID()));
	assert.ok(s.actor.area.matchTrigger(TRIGGER.spellcast, s.actor.getGlobalID()));
	// the target scriptable got spellcastonme + LastSpellOnMe
	assert.ok(target.matchTrigger(TRIGGER.spellcastonme, s.actor.getGlobalID()));
	assert.equal(target.objects.LastSpellOnMe, 2112);
	// LastTrigger restored (the broadcast mangled it)
	assert.equal(s.actor.objects.LastTrigger, 777);
	// casting state reset
	assert.equal(s.actor.SpellHeader, -1);
	assert.equal(s.actor.SpellResRef, "");
	assert.ok(s.actor.objects.LastTargetPos.isInvalid());
});

test("CastSpellPointEnd: keepStance skips stance/sound/favourite (Scriptable.cpp:952–985)", () => {
	const favourites = [];
	const s = scene({
		services: {},
	});
	s.actor.PCStats = { registerFavourite: (ref, what) => favourites.push({ ref, what }) };
	s.actor.StanceID = IE_ANI.READY;
	s.actor.castSpellPointEnd(4, true);
	assert.equal(s.actor.StanceID, IE_ANI.READY, "stance kept");
	assert.equal(s.sounds.length, 0, "no completion sound");
	assert.equal(favourites.length, 0, "no favourite registration");
	assert.equal(s.actor.area.projectiles.length, 1, "still casts");
	// !keepStance registers the favourite
	const s2 = scene();
	s2.actor.PCStats = { registerFavourite: (ref, what) => favourites.push({ ref, what }) };
	s2.actor.castSpellPointEnd(4, false);
	assert.deepEqual(favourites, [{ ref: "SPWI112", what: 0 }]);
});

test("CastSpellPointEnd: validity gates (Scriptable.cpp:963–981)", () => {
	const header = scene();
	header.actor.SpellHeader = -1;
	header.actor.castSpellPointEnd(4, false);
	assert.ok(header.actor.objects.LastTargetPos.isInvalid(), "header -1 invalidates pos");
	assert.equal(header.actor.area.projectiles.length, 0);
	const noPos = scene();
	noPos.actor.objects.LastTargetPos = new Point(-1, -1);
	noPos.actor.castSpellPointEnd(4, false);
	assert.equal(noPos.actor.SpellHeader, -1, "invalid pos resets header");
	const noArea = scene();
	noArea.actor.area = null;
	noArea.actor.castSpellPointEnd(4, false);
	assert.equal(noArea.actor.SpellHeader, -1, "lost area resets state");
	const noSpell = scene({ services: { getSpell: () => null } });
	noSpell.actor.castSpellPointEnd(4, false);
	assert.equal(noSpell.actor.area.projectiles.length, 0);
});

test("CastSpellPointEnd: level 0 resolves caster level; trigger by type (Scriptable.cpp:955–1003)", () => {
	const s = scene();
	s.actor.getCasterLevel = () => 7;
	s.actor.castSpellPointEnd(0, true);
	assert.deepEqual(s.pro.caster.level, 7);
	const priest = scene({ spl: mkSpell({ SpellType: IE_SPL.PRIEST, Name: "SPPR105" }) });
	priest.actor.SpellResRef = "SPPR105";
	priest.actor.castSpellPointEnd(4, true);
	assert.ok(priest.actor.matchTrigger(TRIGGER.spellcastpriest, priest.actor.getGlobalID()));
	const innate = scene({ spl: mkSpell({ SpellType: IE_SPL.INNATE, Name: "SPIN101" }) });
	innate.actor.SpellResRef = "SPIN101";
	innate.actor.castSpellPointEnd(4, true);
	assert.ok(innate.actor.matchTrigger(TRIGGER.spellcastinnate, innate.actor.getGlobalID()));
	// non-actor caster defaults to level 1
	const door = new Door({ getSpell: () => mkSpell(), getProjectileByIndex: () => mkPro() });
	door.area = new AreaMap("test");
	door.SpellHeader = 0;
	door.SpellResRef = "SPWI112";
	door.objects.LastTargetPos = new Point(10, 20);
	door.castSpellPointEnd(0, true);
	assert.equal(door.area.projectiles[0].caster.level, 1);
});

test("CastSpellEnd: actor target, fake flag, spellcastonme (Scriptable.cpp:1021–1097)", () => {
	const s = scene();
	const target = new Actor();
	target.setPos(new Point(50, 60));
	s.actor.area.actors.push(target);
	s.actor.objects.LastSpellTarget = target.getGlobalID();
	s.actor.castSpellEnd(4, false);
	assert.equal(s.actor.area.projectiles.length, 1);
	assert.deepEqual(s.pro.target, { tar: target.getGlobalID(), fake: false });
	assert.ok(target.matchTrigger(TRIGGER.spellcastonme, s.actor.getGlobalID()));
	assert.equal(target.objects.LastSpellOnMe, 2112);
	assert.equal(s.actor.objects.LastTrigger, 777, "LastTrigger restored");
	assert.equal(s.actor.objects.LastSpellTarget, 0, "reset clears the target");
});

test("CastSpellEnd: fake flag quirk — the distance check never fires (Scriptable.cpp:1083–1084)", () => {
	// Upstream quirk kept: GetSpellDistance's special-value test is
	// `dist > 0xff000000`, but GetCastingDistance returns 0x7fffffff for
	// TARGET_DEAD — which is NOT > 0xff000000 — and with the default (zero)
	// target it falls through to `return 0`. So fake is always false.
	const spl = mkSpell();
	spl.ext_headers[0].Target = 3;
	const s = scene({ spl });
	const target = new Actor();
	s.actor.area.actors.push(target);
	s.actor.objects.LastSpellTarget = target.getGlobalID();
	s.actor.castSpellEnd(4, true);
	assert.equal(s.pro.target.fake, false, "broken upstream check → never fake");
});

test("CastSpellEnd: validity gates (Scriptable.cpp:1045–1058)", () => {
	const header = scene();
	header.actor.SpellHeader = -1;
	header.actor.objects.LastSpellTarget = 42;
	header.actor.castSpellEnd(4, false);
	assert.equal(header.actor.objects.LastSpellTarget, 0, "header -1 clears target");
	const noTarget = scene();
	noTarget.actor.objects.LastSpellTarget = 0;
	noTarget.actor.castSpellEnd(4, false);
	assert.equal(noTarget.actor.SpellHeader, -1, "no target resets header");
});

test("GetSpellDistance: special values, angle adjust, door origin (GSUtils.cpp:2019–2046)", () => {
	const spl = mkSpell();
	const gd = { getSpell: () => spl };
	const sender = new Actor();
	sender.setPos(new Point(0, 0));
	sender.setBase(IE.IE_VISUALRANGE, 28);
	sender.getCasterLevel = () => 5;
	// no target → 0 (callers without a target don't care)
	assert.equal(getSpellDistance("SPWI112", sender, new Point(), gd), 0);
	// with target → feet2Pixels of the casting distance
	const d = getSpellDistance("SPWI112", sender, new Point(100, 0), gd);
	assert.ok(d > 0, "angle-adjusted pixel distance");
	// TARGET_DEAD quirk: GetCastingDistance returns 0x7fffffff, but the
	// `dist > 0xff000000` special-value test is FALSE for it, so a zero
	// target falls through to `return 0` (upstream's broken check, kept).
	spl.ext_headers[0].Target = 3;
	assert.equal(getSpellDistance("SPWI112", sender, new Point(), gd), 0, "dead check never fires");
	// missing spell → 0
	assert.equal(getSpellDistance("NOPE", sender, new Point(), { getSpell: () => null }), 0);
	// doors measure the angle from TrapLaunch (the value is the spell's
	// casting range in pixels, not the distance to the target)
	const door = new Door();
	door.TrapLaunch = new Point(30, 40);
	spl.ext_headers[0].Target = 0;
	const dd = getSpellDistance("SPWI112", door, new Point(30, 40), gd);
	// non-actor: voodoo range 28, header range 30 → min 28; angle from
	// TrapLaunch to the target (zero delta → angle 0)
	assert.equal(dd, feet2Pixels(28, angleFromPoints(new Point(30, 40), new Point(30, 40))));
});

test("GetSpellDistance releases every acquired spell reference and GSUtils preserves its defaults", () => {
	const spl = mkSpell();
	const gameData = new GameData({ loadSpell: (ref) => (ref === "SPWI112" ? spl : null) });
	const sender = {
		Type: 0,
		Pos: new Point(10, 20),
		services: { gameData },
		getVisualRange: () => 28,
		getCasterLevel: () => 5,
	};
	assert.equal(gameData.SpellCache.refCount("SPWI112"), -1);
	assert.equal(getGSUtilsSpellDistance("SPWI112", sender), 0);
	assert.equal(gameData.SpellCache.refCount("SPWI112"), 0, "zero target still releases");
	assert.ok(getGSUtilsSpellDistance("SPWI112", sender, new Point(100, 20)) > 0);
	assert.equal(gameData.SpellCache.refCount("SPWI112"), 0, "targeted lookup stays balanced");
	spl.ext_headers[0].Target = 1;
	spl.getCastingDistance = () => 0xff000001;
	assert.equal(getSpellDistance("SPWI112", sender, new Point(), gameData), 0x7fffffff);
	assert.equal(gameData.SpellCache.refCount("SPWI112"), 0, "special return still releases");
	assert.equal(getSpellDistance("NOPE", sender, new Point(), gameData), 0);
	assert.equal(gameData.SpellCache.refCount("NOPE"), -1, "missing spells acquire nothing");
	assert.deepEqual(MIC, { Invalid: -2, Full: -1, NoItem: 0, GotItem: 1 });
	assert.deepEqual(MNT, { None: 0, NoRelease: 1, FinalDistance: 2 });
});

test("Map.getScriptable: actors first, then doors/containers/infopoints (Map.cpp:1878–1896)", () => {
	const m = new AreaMap("test");
	const a = new Actor();
	a.setPos(new Point(10, 10));
	m.actors.push(a);
	assert.equal(m.getScriptable(new Point(10, 10), 0), a);
	const door = new Door();
	door.isOver = (p) => p.x === 99;
	m.tileMap = { getDoors: () => [door], getContainers: () => [], getInfoPoints: () => [] };
	assert.equal(m.getScriptable(new Point(99, 0), 0), door);
	assert.equal(m.getScriptable(new Point(500, 500), 0), null);
});

test("CST-1: start and early finish both release the spell reference (Scriptable.cpp:943–948,1023–1028,1348–1411)", () => {
	const spell = new Spell();
	let references = 0;
	const npc = new Scriptable(ScriptableType.ST_TRIGGER, {
		gameData: {
			getSpell: () => {
				references++;
				return spell;
			},
			freeSpell: (resource, name) => {
				assert.ok(resource === spell);
				assert.equal(name, "TESTSPL");
				references--;
			},
		},
	});
	npc.SpellResRef = "TESTSPL";
	assert.equal(npc.spellCast(false), -1, "headerless spells abort after borrowing the spell");
	assert.equal(references, 0);
	for (const finish of ["castSpellPointEnd", "castSpellEnd"]) {
		npc.SpellResRef = "TESTSPL";
		npc.SpellHeader = -1;
		npc[finish](0, true);
		assert.equal(references, 0);
	}
});

// r1587 — verify ClearCurrentStanceAnims (Actor.cpp:10033–10037), CopySelf
// (:10664–10720) and ModalSpellSkillCheck (:11009–11033) in Actor.js against upstream.
// ClearCurrentStanceAnims clears currentStance.anim and .shadow. CopySelf: new actor,
// names (short 0 / long 1), ScriptName "COPY", creVersion, BaseStats copy with
// XPVALUE=0/EXPLORE=0, MC_EXPORTABLE cleared (NAND), EA remap (<=GOODCUTOFF→ALLY,
// >=EA_EVILCUTOFF(200)→ENEMY, else NEUTRAL), Modified=BaseStats, mislead → only
// SetSlotCount else inventory.CopyFrom + PCStats deep copy, spellbook copy (non-mislead),
// CreateDerivedStats, area->AddActor(true), SetPosition(Pos,true), orientation, stance
// READY, effects → AddEffects(fxqueue). ModalSpellSkillCheck: BattleSong needs bard level
// and !silenced (else BardSongSilenced msg), DetectTraps IE_TRAPS>0, TurnUndead
// IE_TURNUNDEADLEVEL>0, Stealth → TryToHide, ShamanDance → true, None/default → false.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { IE_ANI } from "../src/core/CharAnimations.js";
import { Modal } from "../src/core/Scriptable/Actor.js";
import { Actor, GUIColors, HCStrings, IE } from "../src/index.js";

test("r1587: ClearCurrentStanceAnims — anim + shadow cleared (:10034–10036)", () => {
	const a = new Actor({});
	a.currentStance = { anim: [1, 2], shadow: [3] };
	a.clearCurrentStanceAnims();
	assert.deepEqual(a.currentStance.anim, []);
	assert.deepEqual(a.currentStance.shadow, []);
});

function mkCopy({ ea = 10, mislead = false, effects = true, slotCount = 38 } = {}) {
	const calls = {
		addActor: [],
		position: [],
		orientation: null,
		stance: [],
		effects: [],
		names: [],
		slotCount: null,
		invCopy: 0,
		bookCopy: 0,
		derived: 0,
		mcflag: [],
	};
	const src = new Actor({});
	src.creVersion = 0x100;
	src.BaseStats = new Array(300).fill(0);
	src.BaseStats[IE.IE_EA] = ea;
	src.BaseStats[IE.IE_XPVALUE] = 5000;
	src.BaseStats[IE.IE_EXPLORE] = 1;
	src.Pos = { x: 7, y: 8 };
	src.getShortName = () => "Short";
	src.getName = () => "Long Name";
	src.getOrientation = () => 5;
	src.inventory = {
		getSlotCount: () => slotCount,
		setSlotCount: (n) => (calls.slotCount = n),
		copyFrom: () => calls.invCopy++,
	};
	src.PCStats = { QSlots: [1, 2, 3] };
	src.fxqueue = { copyFor: () => "a copy of the queue" };
	src.getCurrentArea = () => ({ addActor: (a2, b) => calls.addActor.push([a2, b]) });
	src.services.createActor = () => {
		const n = {
			BaseStats: null,
			Modified: null,
			inventory: null,
			setName: (n2, i) => calls.names.push([n2, i]),
			setScriptName: (s2) => (n.ScriptName = s2),
			setMCFlag: (f, op) => calls.mcflag.push([f, op]),
			createDerivedStats: () => calls.derived++,
			setPosition: (p, b) => calls.position.push([p, b]),
			setOrientation: (o) => (calls.orientation = o),
			setStance: (s2) => calls.stance.push(s2),
			addEffects: (q) => calls.effects.push(q),
		};
		n.inventory = {
			setSlotCount: (c) => (calls.slotCount = c),
			copyFrom: () => calls.invCopy++,
		};
		n.spellbook = { copyFrom: () => calls.bookCopy++ };
		return n;
	};
	return { src, calls };
}

test("r1587: CopySelf — clone fields, EA remap, mislead vs full copy (:10666–10719)", () => {
	const { src, calls } = mkCopy({ ea: 10 });
	const copy = src.copySelf(false, true);
	assert.deepEqual(
		calls.names,
		[
			["Short", 0],
			["Long Name", 1],
		],
		"SetName(short,0), SetName(name,1) (:10669–10670)",
	);
	assert.equal(copy.ScriptName, "COPY");
	assert.equal(copy.creVersion, 0x100);
	assert.equal(copy.BaseStats[IE.IE_XPVALUE], 0, "illusions worth no xp (:10673)");
	assert.equal(copy.BaseStats[IE.IE_EXPLORE], 0, "don't explore (:10674)");
	assert.deepEqual(
		calls.mcflag,
		[[IE.MC_EXPORTABLE, BitOp.NAND]],
		"MC_EXPORTABLE cleared (:10677)",
	);
	assert.equal(copy.BaseStats[IE.IE_EA], IE.EA_ALLY, "EA<=30 → ALLY (:10680–10681)");
	assert.notEqual(copy.BaseStats, src.BaseStats, "BaseStats copied by value");
	assert.deepEqual(copy.Modified, copy.BaseStats, "Modified = BaseStats (:10686)");
	assert.equal(calls.invCopy, 1, "non-mislead → inventory.CopyFrom (:10692)");
	assert.ok(copy.PCStats && copy.PCStats !== src.PCStats, "PCStats deep-copied (:10693–10694)");
	assert.equal(calls.bookCopy, 1, "spellbook.CopyFrom (:10699)");
	assert.equal(calls.derived, 1, "CreateDerivedStats (:10701)");
	assert.deepEqual(calls.addActor, [[copy, true]], "area->AddActor(newActor, true) (:10703)");
	assert.deepEqual(calls.position, [[src.Pos, true]]);
	assert.equal(calls.orientation, 5);
	assert.deepEqual(calls.stance, [IE_ANI.READY], "SetStance(IE_ANI_READY) (:10707)");
	assert.deepEqual(
		calls.effects,
		["a copy of the queue"],
		"AddEffects(EffectQueue(fxqueue)) (:10711)",
	);

	// EA remap branches
	for (const [ea, want] of [
		[30, IE.EA_ALLY],
		[31, IE.EA_NEUTRAL],
		[199, IE.EA_NEUTRAL],
		[200, IE.EA_ENEMY],
		[255, IE.EA_ENEMY],
	]) {
		const c = mkCopy({ ea });
		const cp = c.src.copySelf(false, false);
		assert.equal(cp.BaseStats[IE.IE_EA], want, `EA ${ea} → ${want}`);
	}

	// mislead: only slot count, no inventory/PCStats/spellbook copy
	const m = mkCopy({});
	const mc = m.src.copySelf(true, true);
	assert.equal(m.calls.slotCount, 38, "mislead → SetSlotCount only (:10689–10690)");
	assert.equal(m.calls.invCopy, 0);
	assert.equal(m.calls.bookCopy, 0);
	assert.equal(mc.PCStats, undefined, "mislead → no PCStats copy");
	assert.equal(m.calls.effects.length, 1, "effects still copied when effects=true");
	const ne = mkCopy({});
	ne.src.copySelf(false, false);
	assert.equal(ne.calls.effects.length, 0, "effects=false → no AddEffects (:10710)");
});

function mkMSSC({
	state = Modal.None,
	bardLevel = 0,
	silenced = false,
	traps = 0,
	turnLevel = 0,
	hide = false,
} = {}) {
	const msgs = [];
	const a = new Actor({
		displaymsg: { displayConstantStringName: (...args) => msgs.push(args) },
	});
	a.Modal = { State: state };
	a.Modified = { [IE.IE_TRAPS]: traps, [IE.IE_TURNUNDEADLEVEL]: turnLevel };
	a.getBardLevel = () => bardLevel;
	a.checkSilenced = () => silenced;
	a.tryToHide = () => hide;
	return { a, msgs };
}

test("r1587: ModalSpellSkillCheck — per-state gates (:11010–11032)", () => {
	assert.equal(
		mkMSSC({ state: Modal.BattleSong, bardLevel: 0 }).a.modalSpellSkillCheck(),
		false,
		"BattleSong needs bard level (:11012)",
	);
	const sil = mkMSSC({ state: Modal.BattleSong, bardLevel: 3, silenced: true });
	assert.equal(sil.a.modalSpellSkillCheck(), false, "silenced → false (:11014–11017)");
	assert.deepEqual(
		sil.msgs[0].slice(0, 2),
		[HCStrings.BardSongSilenced, GUIColors.WHITE],
		"BardSongSilenced msg (:11016)",
	);
	assert.equal(mkMSSC({ state: Modal.BattleSong, bardLevel: 3 }).a.modalSpellSkillCheck(), true);
	assert.equal(
		mkMSSC({ state: Modal.DetectTraps, traps: 0 }).a.modalSpellSkillCheck(),
		false,
		"IE_TRAPS<=0 → false (:11019–11020)",
	);
	assert.equal(mkMSSC({ state: Modal.DetectTraps, traps: 2 }).a.modalSpellSkillCheck(), true);
	assert.equal(mkMSSC({ state: Modal.TurnUndead, turnLevel: 0 }).a.modalSpellSkillCheck(), false);
	assert.equal(mkMSSC({ state: Modal.TurnUndead, turnLevel: 5 }).a.modalSpellSkillCheck(), true);
	assert.equal(
		mkMSSC({ state: Modal.Stealth, hide: true }).a.modalSpellSkillCheck(),
		true,
		"Stealth → TryToHide (:11025)",
	);
	assert.equal(mkMSSC({ state: Modal.Stealth, hide: false }).a.modalSpellSkillCheck(), false);
	assert.equal(
		mkMSSC({ state: Modal.ShamanDance }).a.modalSpellSkillCheck(),
		true,
		"nothing to check (:11027–11028)",
	);
	assert.equal(
		mkMSSC({ state: Modal.None }).a.modalSpellSkillCheck(),
		false,
		"None/default → false (:11029–11031)",
	);
});

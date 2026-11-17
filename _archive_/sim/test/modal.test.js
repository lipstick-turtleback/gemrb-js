// Round 279: Actor::SetModal (Actor.cpp:6557–6614) + the Modal enum
// (Actor.h:50–58) — the foundational modal-ability state layer. Validates the
// state, arms FirstApply on a change, drops the ModalStateCheck source spell on
// the None transition, and applies the selected-actor toggle law. The
// LingeringSong feat / leaving-message / modal-spell processing are follow-ups.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	AreaMap,
	applyModal,
	checkSilenced,
	ensureFxqueue,
	ensureModalStates,
	FX_DURATION,
	Game,
	MODAL,
	modalSpellSkillCheck,
	OPCODE_MODAL_STATE_CHECK,
	Scriptable,
	STAT,
	STATE,
	StatTable,
	setModal,
	setModalSpell,
	updateModalState,
} from "@grb/sim";

const liveFx = (opcode, sourceRef) => ({
	opcode,
	timingMode: FX_DURATION.INSTANT_LIMITED,
	sourceRef,
});

test("setModal sets the state and arms firstApply on a change", () => {
	const a = new Scriptable({});
	setModal(a, MODAL.STEALTH);
	assert.equal(a.modal.state, MODAL.STEALTH);
	assert.equal(a.modal.firstApply, true);
});

test("setModal rejects an invalid state (no-op, no modal created)", () => {
	const a = new Scriptable({});
	setModal(a, 99);
	assert.equal(a.modal, undefined);
	setModal(a, -1);
	assert.equal(a.modal, undefined);
});

test("setModal None removes the ModalStateCheck source spell's effects", () => {
	const a = new Scriptable({});
	const q = ensureFxqueue(a);
	q.effects.push(liveFx(OPCODE_MODAL_STATE_CHECK, "SPIN999"));
	q.effects.push(liveFx(12, "SPIN999")); // sibling from the same source
	q.effects.push(liveFx(12, "OTHER")); // unrelated source survives
	setModal(a, MODAL.STEALTH);
	setModal(a, MODAL.NONE);
	assert.equal(q.effects[0].timingMode & 0xff, FX_DURATION.JUST_EXPIRED);
	assert.equal(q.effects[1].timingMode & 0xff, FX_DURATION.JUST_EXPIRED);
	assert.notEqual(q.effects[2].timingMode & 0xff, FX_DURATION.JUST_EXPIRED);
});

test("selected toggle: same state twice turns it off (None)", () => {
	const a = new Scriptable({});
	setModal(a, MODAL.STEALTH, { selected: true });
	assert.equal(a.modal.state, MODAL.STEALTH);
	setModal(a, MODAL.STEALTH, { selected: true });
	assert.equal(a.modal.state, MODAL.NONE);
});

test("selected toggle: force keeps the state", () => {
	const a = new Scriptable({});
	setModal(a, MODAL.STEALTH, { selected: true });
	setModal(a, MODAL.STEALTH, { selected: true, force: true });
	assert.equal(a.modal.state, MODAL.STEALTH);
});

test("not selected: always sets the new state (no toggle)", () => {
	const a = new Scriptable({});
	setModal(a, MODAL.STEALTH);
	setModal(a, MODAL.STEALTH);
	assert.equal(a.modal.state, MODAL.STEALTH);
});

test("firstApply is not re-armed when the state is unchanged", () => {
	const a = new Scriptable({});
	setModal(a, MODAL.STEALTH);
	a.modal.firstApply = false;
	setModal(a, MODAL.STEALTH); // not selected → sets the same state
	assert.equal(a.modal.firstApply, false);
});

test("switching between two modal states arms firstApply", () => {
	const a = new Scriptable({});
	setModal(a, MODAL.STEALTH);
	a.modal.firstApply = false;
	setModal(a, MODAL.TURN_UNDEAD);
	assert.equal(a.modal.state, MODAL.TURN_UNDEAD);
	assert.equal(a.modal.firstApply, true);
});

// ── SetModalSpell + the modal.2da table (round 280) ─────────────────────────

test("ensureModalStates parses the vendored modal.2da (6 entries)", () => {
	const g = new Game({});
	ensureModalStates(g);
	assert.equal(g.modalStates.length, MODAL.SHAMAN_DANCE + 1);
	assert.equal(g.modalStates[MODAL.BATTLE_SONG].spell, "BARDSONG");
	assert.equal(g.modalStates[MODAL.STEALTH].spell, "SNEAK");
	assert.equal(g.modalStates[MODAL.TURN_UNDEAD].spell, "TURN");
	assert.equal(g.modalStates[MODAL.STEALTH].action, "Hide");
	// ShamanDance (row 5) is absent from the table → the "*" default.
	assert.equal(g.modalStates[MODAL.SHAMAN_DANCE].spell, "*");
});

test("setModalSpell: an explicit spell wins", () => {
	const a = new Scriptable({});
	setModalSpell(a, MODAL.STEALTH, "CUSTOM", new Game({}));
	assert.equal(a.modal.spell, "CUSTOM");
});

test("setModalSpell: an out-of-range state resets the spell", () => {
	const a = new Scriptable({});
	setModalSpell(a, 99, null, new Game({}));
	assert.equal(a.modal.spell, null);
});

test("setModalSpell: BattleSong uses the actor's BardSong when set", () => {
	const a = new Scriptable({});
	a.bardSong = "MYSONG";
	setModalSpell(a, MODAL.BATTLE_SONG, null, new Game({}));
	assert.equal(a.modal.spell, "MYSONG");
});

test("setModalSpell: BattleSong without BardSong falls back to the table", () => {
	const a = new Scriptable({});
	setModalSpell(a, MODAL.BATTLE_SONG, null, new Game({}));
	assert.equal(a.modal.spell, "BARDSONG");
});

test("setModalSpell: Stealth / TurnUndead resolve from the table", () => {
	const g = new Game({});
	const a = new Scriptable({});
	setModalSpell(a, MODAL.STEALTH, null, g);
	assert.equal(a.modal.spell, "SNEAK");
	setModalSpell(a, MODAL.TURN_UNDEAD, null, g);
	assert.equal(a.modal.spell, "TURN");
});

// ── ModalSpellSkillCheck (round 281) ────────────────────────────────────────

const skilled = (state, setup) => {
	const a = new Scriptable({});
	a.stats = new StatTable();
	setModal(a, state);
	setup?.(a);
	return a;
};

test("DetectTraps passes only with IE_TRAPS > 0", () => {
	assert.equal(modalSpellSkillCheck(skilled(MODAL.DETECT_TRAPS)), false);
	assert.equal(
		modalSpellSkillCheck(skilled(MODAL.DETECT_TRAPS, (a) => a.stats.setBase(STAT.TRAPS, 30))),
		true,
	);
});

test("TurnUndead passes only with IE_TURNUNDEADLEVEL > 0", () => {
	assert.equal(modalSpellSkillCheck(skilled(MODAL.TURN_UNDEAD)), false);
	assert.equal(
		modalSpellSkillCheck(
			skilled(MODAL.TURN_UNDEAD, (a) => a.stats.setBase(STAT.TURNUNDEADLEVEL, 5)),
		),
		true,
	);
});

test("BattleSong needs a bard level and no silence", () => {
	assert.equal(modalSpellSkillCheck(skilled(MODAL.BATTLE_SONG)), false, "no bard level");
	const bard = skilled(MODAL.BATTLE_SONG, (a) => {
		a.bardLevel = 3;
	});
	assert.equal(modalSpellSkillCheck(bard), true);
	bard.stats.setBase(STAT.STATE_ID, STATE.SILENCED);
	assert.equal(modalSpellSkillCheck(bard), false, "silenced");
});

test("checkSilenced reads STATE_SILENCED", () => {
	const a = new Scriptable({});
	a.stats = new StatTable();
	assert.equal(checkSilenced(a), false);
	a.stats.setBase(STAT.STATE_ID, STATE.SILENCED);
	assert.equal(checkSilenced(a), true);
});

test("ShamanDance always passes; None fails", () => {
	assert.equal(modalSpellSkillCheck(skilled(MODAL.SHAMAN_DANCE)), true);
	assert.equal(modalSpellSkillCheck(skilled(MODAL.NONE)), false);
});

test("Stealth runs TryToHide (real check; overridable via actor.tryToHide)", () => {
	const g = new Game({ rng: () => 0.5 });
	// default: zero stealth skill → chance 0 → the roll fails the check (r284).
	assert.equal(modalSpellSkillCheck(skilled(MODAL.STEALTH), g), false);
	// the host/test override still wins.
	const a = skilled(MODAL.STEALTH, (x) => {
		x.tryToHide = () => true;
	});
	assert.equal(modalSpellSkillCheck(a, g), true);
});

// ── ApplyModal + UpdateModalState (round 282) ───────────────────────────────

// SNEAK is aoe_spell 0 (self) in modal.2da; a synthetic op17 heal makes the
// application observable (hp +5 — op17 additive is hp + parameter1, so +5 heals).
const modalGame = () => {
	const g = new Game({ rng: () => 0.5 });
	const map = new AreaMap({ id: "ARWM" });
	g.addMap(map);
	const sneak = {
		name: "SNEAK",
		spellType: 4,
		spellLevel: 0,
		flags: 0,
		extHeaders: [
			{
				castingTime: 0,
				effects: [{ opcode: 17, target: 1, parameter1: 5, parameter2: 0, timingMode: 1 }],
			},
		],
	};
	g.spellLoader = {
		peek: (r) => (r === "SNEAK" ? sneak : null),
		load: async (r) => (r === "SNEAK" ? sneak : null),
	};
	return { g, map };
};
const hider = (g, map) => {
	const a = new Scriptable({ scriptName: "THIEF" });
	a.stats = new StatTable();
	a.hp = 10;
	a.hpMax = 20;
	a.pos = { x: 100, y: 100 };
	a.tryToHide = () => true;
	map.addActor(a, g);
	setModal(a, MODAL.STEALTH);
	setModalSpell(a, MODAL.STEALTH, null, g); // SNEAK
	return a;
};

test("applyModal aoe=0 applies the modal spell to self", () => {
	const { g, map } = modalGame();
	const a = hider(g, map);
	applyModal(a, "SNEAK", g);
	assert.equal(a.hp, 15, "self heal +5");
});

test("applyModal skips a '*' spell and a cold cache", () => {
	const { g, map } = modalGame();
	const a = hider(g, map);
	applyModal(a, "*", g);
	assert.equal(a.hp, 10, "star spell skipped");
	applyModal(a, "UNKNOWN", g); // cold cache → load kicked, no application
	assert.equal(a.hp, 10);
});

test("updateModalState applies the modal spell on the round boundary", () => {
	const { g, map } = modalGame();
	const a = hider(g, map);
	const round = g.time.roundSize;
	updateModalState(a, round, g);
	assert.equal(a.hp, 15, "modal spell applied at the round start");
	assert.equal(a.modal.firstApply, false);
	assert.equal(a.modal.lastApplyTime, round);
});

test("updateModalState is a no-op when lastApplyTime == gameTime", () => {
	const { g, map } = modalGame();
	const a = hider(g, map);
	const round = g.time.roundSize;
	updateModalState(a, round, g);
	updateModalState(a, round, g); // same tick → no re-application
	assert.equal(a.hp, 15);
});

test("updateModalState skips off the round boundary", () => {
	const { g, map } = modalGame();
	const a = hider(g, map);
	updateModalState(a, g.time.roundSize + 1, g);
	assert.equal(a.hp, 10, "not a round start");
});

test("updateModalState no-op when state None and no lingering", () => {
	const { g, map } = modalGame();
	const a = hider(g, map);
	setModal(a, MODAL.NONE);
	updateModalState(a, g.time.roundSize, g);
	assert.equal(a.hp, 10);
});

test("updateModalState failed skill check turns the state off", () => {
	const { g, map } = modalGame();
	const a = hider(g, map);
	a.tryToHide = () => false; // stealth now fails
	updateModalState(a, g.time.roundSize, g);
	assert.equal(a.modal.state, MODAL.NONE);
	assert.equal(a.hp, 10, "no application on a failed check");
});

test("updateModalState blocked by SLEEP", () => {
	const { g, map } = modalGame();
	const a = hider(g, map);
	a.stats.setBase(STAT.STATE_ID, STATE.SLEEP);
	updateModalState(a, g.time.roundSize, g);
	assert.equal(a.hp, 10, "sleeping actor does not apply the modal");
});

test("updateModalState resets the party comment times", () => {
	const { g, map } = modalGame();
	const a = hider(g, map);
	g.party.push(a);
	updateModalState(a, g.time.roundSize, g);
	assert.ok(a.nextComment > 0, "ResetPartyCommentTimes ran");
});

test("the map tick runs updateModalState (Actor.cpp:7942/7972 wiring)", () => {
	const { g, map } = modalGame();
	const a = hider(g, map);
	g.party.push(a); // the map update freezes without a party member on the map
	g.gameTime = g.time.roundSize; // a round boundary
	map.updateScripts(g);
	assert.equal(a.hp, 15, "the map tick applied the modal spell");
	assert.equal(a.modal.lastApplyTime, g.time.roundSize);
});

// ── LingeringSong (round 290) ───────────────────────────────────────────────

const bard = (g, { lingeringSong = false } = {}) => {
	const a = new Scriptable({ scriptName: "BARD" });
	a.stats = new StatTable();
	a.hp = a.hpMax = 20;
	a.pos = { x: 100, y: 100 };
	a.bardLevel = 3;
	a.lingeringSong = lingeringSong;
	setModal(a, MODAL.BATTLE_SONG);
	setModalSpell(a, MODAL.BATTLE_SONG, "BARDSONG", g);
	return a;
};

test("leaving BattleSong with LingeringSong keeps the song for 2 rounds", () => {
	const g = new Game({ rng: () => 0.5 });
	const a = bard(g, { lingeringSong: true });
	setModal(a, MODAL.NONE);
	assert.equal(a.modal.lingeringSpell, "BARDSONG");
	assert.equal(a.modal.lingeringCount, 2);
});

test("leaving BattleSong without the feat does not linger", () => {
	const g = new Game({ rng: () => 0.5 });
	const a = bard(g, { lingeringSong: false });
	setModal(a, MODAL.NONE);
	assert.equal(a.modal.lingeringCount, 0);
	assert.equal(a.modal.lingeringSpell, null);
});

test("updateModalState applies the lingering spell per round and decrements", () => {
	const { g, map } = modalGame();
	const a = bard(g, { lingeringSong: true });
	map.addActor(a, g);
	setModal(a, MODAL.NONE); // arm lingering (count 2)
	g.gameTime = g.time.roundSize;
	updateModalState(a, g.gameTime, g);
	assert.equal(a.modal.lingeringCount, 1, "one round consumed");
	g.gameTime = g.time.roundSize * 2;
	updateModalState(a, g.gameTime, g);
	assert.equal(a.modal.lingeringCount, 0, "second round consumed");
});

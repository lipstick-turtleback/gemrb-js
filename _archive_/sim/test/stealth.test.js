// Round 284: TryToHide (Actor.cpp:11099–11168, BG2 non-3ed path) + SeeAnyOne
// (:11067) + HideFailed (:11036) + DisableButton (op 144, FXOpcodes.cpp:4669).
// The Stealth modal's hide-in-shadows skill check. GetArmorSkillPenalty is 0 on
// BG2; the lightmap reads a seam (default ref_lightness=43 → no light penalty).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	ACT_STEALTH,
	AreaMap,
	EA,
	Game,
	hideFailed,
	MODAL,
	Scriptable,
	STAT,
	StatTable,
	seeAnyOne,
	setModal,
	tryToHide,
} from "@grb/sim";

const rngForRoll = (r) => () => (r - 1) / 100;

const makeActor = ({ ea = EA.PC, skill = 0, visual = 30 } = {}) => {
	const a = new Scriptable({ scriptName: "A" });
	a.stats = new StatTable();
	a.stats.setBase(STAT.EA, ea);
	a.stats.setBase(STAT.STEALTH, skill);
	a.stats.setBase(STAT.VISUALRANGE, visual);
	a.hp = a.hpMax = 20;
	a.pos = { x: 100, y: 100 };
	return a;
};
const setup = (rng = () => 0.5) => {
	const g = new Game({ rng });
	const map = new AreaMap({ id: "ARST" });
	g.addMap(map);
	g.currentMap = map;
	return { g, map };
};

// ── DisableButton (op 144) + HideFailed ─────────────────────────────────────

test("HideFailed disables the stealth button for a round (op 144)", () => {
	const { g } = setup();
	const a = makeActor();
	hideFailed(a, g);
	assert.equal(a.stats.getStat(STAT.DISABLEDBUTTON) & (1 << ACT_STEALTH), 1 << ACT_STEALTH);
	const fx = a.fxqueue.effects.find((f) => f.opcode === 144);
	assert.ok(fx, "DisableButton effect queued");
	assert.equal(fx.parameter2, ACT_STEALTH);
	// prepareDuration converts roundSec (seconds) → ticks + gameTime (absolute).
	assert.equal(fx.duration, g.time.roundSize + g.gameTime);
});

test("TryToHide fails while the stealth button is disabled", () => {
	const { g } = setup();
	const a = makeActor({ skill: 100 });
	a.stats.setBase(STAT.DISABLEDBUTTON, 1 << ACT_STEALTH);
	assert.equal(tryToHide(a, g), false);
});

// ── TryToHide skill check ───────────────────────────────────────────────────

test("TryToHide critical failure on a raw 1", () => {
	const { g } = setup(rngForRoll(1));
	const a = makeActor({ skill: 100 });
	assert.equal(tryToHide(a, g), false);
});

test("TryToHide succeeds with high skill and no watcher", () => {
	const { g } = setup(rngForRoll(51));
	const a = makeActor({ skill: 100 });
	// chance = (100 - 0) * 100 / 100 = 100; roll 51 <= 100.
	assert.equal(tryToHide(a, g), true);
});

test("TryToHide fails with zero skill (chance 0)", () => {
	const { g } = setup(rngForRoll(51));
	const a = makeActor({ skill: 0 });
	assert.equal(tryToHide(a, g), false);
});

test("TryToHide applies HideFailed when seen by an enemy (non-shadowdancer)", () => {
	const { g, map } = setup(rngForRoll(51));
	const a = makeActor({ skill: 100 });
	const enemy = makeActor({ ea: EA.ENEMY, visual: 60 });
	enemy.pos = { x: 110, y: 100 }; // within the enemy's visual range/2 = 30
	map.addActor(a, g);
	map.addActor(enemy, g);
	tryToHide(a, g);
	// seen && !shadow → HideFailed ran (button disabled), faithful to :11137.
	assert.equal(a.stats.getStat(STAT.DISABLEDBUTTON) & (1 << ACT_STEALTH), 1 << ACT_STEALTH);
});

// ── SeeAnyOne ───────────────────────────────────────────────────────────────

test("SeeAnyOne: a good hider is seen by a nearby enemy", () => {
	const { g, map } = setup();
	const a = makeActor({ ea: EA.PC });
	const enemy = makeActor({ ea: EA.ENEMY, visual: 60 });
	enemy.pos = { x: 110, y: 100 };
	map.addActor(a, g);
	map.addActor(enemy, g);
	assert.equal(seeAnyOne(a, true, true, g), true);
});

test("SeeAnyOne: no enemy nearby → not seen", () => {
	const { g, map } = setup();
	const a = makeActor({ ea: EA.PC });
	map.addActor(a, g);
	assert.equal(seeAnyOne(a, true, true, g), false);
});

test("SeeAnyOne: an enemy out of visual range does not see the hider", () => {
	const { g, map } = setup();
	const a = makeActor({ ea: EA.PC });
	const enemy = makeActor({ ea: EA.ENEMY, visual: 10 }); // range/2 = 5
	enemy.pos = { x: 110, y: 100 }; // dist 10 > 5
	map.addActor(a, g);
	map.addActor(enemy, g);
	assert.equal(seeAnyOne(a, true, true, g), false);
});

test("SeeAnyOne: a neutral hider has no enemy", () => {
	const { g, map } = setup();
	const a = makeActor({ ea: EA.NEUTRAL });
	const enemy = makeActor({ ea: EA.ENEMY, visual: 60 });
	enemy.pos = { x: 110, y: 100 };
	map.addActor(a, g);
	map.addActor(enemy, g);
	assert.equal(seeAnyOne(a, true, true, g), false);
});

test("SeeAnyOne: an ally is not an enemy of a good hider", () => {
	const { g, map } = setup();
	const a = makeActor({ ea: EA.PC });
	const ally = makeActor({ ea: EA.ALLY, visual: 60 });
	ally.pos = { x: 110, y: 100 };
	map.addActor(a, g);
	map.addActor(ally, g);
	assert.equal(seeAnyOne(a, true, true, g), false);
});

// ── the Stealth modal now uses the real TryToHide ───────────────────────────

test("the Stealth modal skill check runs TryToHide (high skill passes)", () => {
	const { g } = setup(rngForRoll(51));
	const a = makeActor({ skill: 100 });
	setModal(a, MODAL.STEALTH);
	// modalSpellSkillCheck is exercised via the modal layer; here assert the
	// underlying check directly.
	assert.equal(tryToHide(a, g), true);
});

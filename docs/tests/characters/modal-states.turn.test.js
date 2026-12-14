// SPDX-License-Identifier: GPL-2.0-or-later
// mechanics/characters/modal-states.md, the "Turn undead" limb. `Actor.turn`
// (Actor.cpp:5387–5453) is the only modal state that kills on its own, so the
// page's law — two margins, the undead/general split, the evil-cleric control
// effect — is pinned here through the real method on real Actors.
// Seams: `canSee` (GSUtils.cpp:561–599) needs an area, so the fixture stubs
// `getCurrentArea` with one `isVisibleLOS` map and `validTarget`; the levels are
// stubbed (`getXPLevel`/`getPaladinLevel`), the RNG is left to its real stream
// and every margin is chosen so all four RAND(0,3) values take the same branch.
import assert from "node:assert/strict";
import test from "node:test";
import { EffectQueue } from "../../../packages/engine/src/core/EffectQueue.js";
import { Actor, PanicMode } from "../../../packages/engine/src/core/Scriptable/Actor.js";
import { IE } from "../../../packages/engine/src/includes/ie_stats.js";

const CONTROL_CREATURE = 0xf1; // effects.ids / FXOpcodes.cpp:476
const area = { isVisibleLOS: () => true };

/** One actor with the seams `turn` reads. */
function being({ alignment = IE.AL_NEUTRAL, general = IE.GEN_HUMANOID, rules = {} } = {}) {
	const a = new Actor({
		rand: () => 1,
		hasFeedback: () => false,
		gameData: { getMiscRule: (key) => rules[key] ?? 0 },
		getTime: () => ({ round_sec: 90 }),
	});
	a.registerDefaultPCFs();
	a.InternalFlags |= 0x40; // IF.INITIALIZED
	a.getCurrentArea = () => area;
	a.validTarget = () => true;
	a.BaseStats[IE.IE_ALIGNMENT] = alignment;
	a.Modified[IE.IE_ALIGNMENT] = alignment;
	a.BaseStats[IE.IE_GENERAL] = general;
	a.Modified[IE.IE_GENERAL] = general;
	a.getXPLevel = () => 10;
	a.getPaladinLevel = () => 0;
	a.fxqueue = new EffectQueue({
		resolveEffect: (ref) => (ref?.name === "ControlCreature" ? CONTROL_CREATURE : -1),
	});
	a.fxqueue.setOwner(a);
	return a;
}

/** Records the three exits of `turn`. */
function spy(a) {
	const log = { died: 0, panics: [], triggers: [], applied: [] };
	a.die = () => {
		log.died++;
		return true;
	};
	a.panic = (caster, mode) => log.panics.push(mode);
	a.addTrigger = (t) => log.triggers.push(t);
	a.services.applyEffect = (fx, target, caster) => log.applied.push({ fx, target, caster });
	return log;
}

test("turnlevel 0 is a no-op: no visibility check, no trigger, no exit (Actor.cpp:5394–5396)", () => {
	const undead = being({ general: IE.GEN_UNDEAD });
	const log = spy(undead);
	undead.turn(being({ alignment: IE.AL_EVIL }), 0);
	assert.deepEqual(log, { died: 0, panics: [], triggers: [], applied: [] });
});

test("an undead past the death margin dies, but only after the turnedby trigger (Actor.cpp:5430–5448)", () => {
	const undead = being({ general: IE.GEN_UNDEAD, rules: { TURN_DEATH_LVL_MOD: 20 } });
	const log = spy(undead);
	const cleric = being({ alignment: IE.AL_NEUTRAL }); // good/neutral: no control branch
	undead.turn(cleric, 40); // 40..43 >= 10 + 20 for every RAND(0,3)
	assert.equal(log.died, 1);
	assert.equal(log.triggers.length, 1, "the turnedby trigger is added before the death branch");
	assert.equal(log.applied.length, 0);
});

test("an evil cleric's undead turns into a ControlCreature effect, not a corpse (Actor.cpp:5434–5444)", () => {
	const undead = being({ general: IE.GEN_UNDEAD, rules: { TURN_DEATH_LVL_MOD: 20 } });
	const log = spy(undead);
	const cleric = being({ alignment: IE.AL_EVIL });
	undead.turn(cleric, 40);
	assert.equal(log.died, 0, "an evil cleric controls what it turns");
	assert.deepEqual(log.panics, []);
	assert.equal(log.applied.length, 1);
	const { fx, target, caster } = log.applied[0];
	assert.equal(target, undead);
	assert.equal(caster, cleric);
	assert.equal(fx.Opcode, CONTROL_CREATURE);
	assert.equal(fx.Parameter1, IE.GEN_UNDEAD, "control_creature is general-targeted");
	assert.equal(fx.Parameter2, 3);
	assert.equal(fx.Duration, 900, "round_sec 90 × 10, Actor.cpp:5439");
});

test("the panic margin panics without dying, for every RAND(0,3) (Actor.cpp:5449–5451)", () => {
	const undead = being({
		general: IE.GEN_UNDEAD,
		rules: { TURN_PANIC_LVL_MOD: 0, TURN_DEATH_LVL_MOD: 20 },
	});
	const log = spy(undead);
	undead.turn(being({ alignment: IE.AL_NEUTRAL }), 10); // 10..13 >= 10, always < 30
	assert.deepEqual(log.panics, [PanicMode.RunAway], "PanicMode 2 is RunAway");
	assert.equal(log.died, 0);
	assert.equal(log.applied.length, 0);
	assert.equal(log.triggers.length, 1, "the trigger is added before the margin test");
});

test("below the panic margin nothing happens except the turnedby trigger (Actor.cpp:5430,5449)", () => {
	const undead = being({
		general: IE.GEN_UNDEAD,
		rules: { TURN_PANIC_LVL_MOD: 5, TURN_DEATH_LVL_MOD: 20 },
	});
	const log = spy(undead);
	undead.turn(being({ alignment: IE.AL_EVIL }), 10); // 10..13 < 15
	assert.deepEqual(log.panics, []);
	assert.equal(log.died, 0);
	assert.equal(log.applied.length, 0);
	assert.equal(log.triggers.length, 1);
});

test("a non-undead with no paladin level is never touched, whatever the roll (Actor.cpp:5412–5415)", () => {
	const mortal = being({ general: IE.GEN_HUMANOID, rules: { TURN_DEATH_LVL_MOD: 0 } });
	const log = spy(mortal);
	mortal.turn(being({ alignment: IE.AL_EVIL }), 100);
	assert.deepEqual(log, { died: 0, panics: [], triggers: [], applied: [] });
});

test("a paladin only panics under an evil cleric, using the paladin level (Actor.cpp:5416–5427)", () => {
	// For a non-undead the *death* margin is the panic threshold (the panic margin is
	// never read on this branch), so both are 0 here.
	const rules = { TURN_PANIC_LVL_MOD: 0, TURN_DEATH_LVL_MOD: 0 };
	for (const [alignment, expected] of [
		[IE.AL_EVIL, [PanicMode.RunAway]],
		[IE.AL_NEUTRAL, []],
	]) {
		const paladin = being({ general: IE.GEN_HUMANOID, rules });
		paladin.getPaladinLevel = () => 10;
		const log = spy(paladin);
		paladin.turn(being({ alignment }), 10);
		assert.deepEqual(log.panics, expected, `cleric alignment ${alignment}`);
		assert.equal(log.died, 0, "a paladin is never destroyed by turning");
	}
	// and a paladin with no paladin levels is skipped even under an evil cleric
	const fallen = being({ general: IE.GEN_HUMANOID, rules });
	fallen.getPaladinLevel = () => 0;
	const log = spy(fallen);
	fallen.turn(being({ alignment: IE.AL_EVIL }), 100);
	assert.deepEqual(log.panics, []);
	assert.equal(log.triggers.length, 0, "the early return comes before the trigger");
});

// SPDX-License-Identifier: GPL-2.0-or-later
// docs/engine/mechanics/magic/casting-time.md §"Spell lookup during scripted casts" and
// magic/spell-cast-opcode.md §"Opcode": the 4th argument of DirectlyCastSpell* is
// `keepStance`, not an "instant" flag, and it is the switch that silences the completion
// sound and skips the conjure stance.
// Oracle spans:
//  - the switch itself: Scriptable.cpp:941–1019 (CastSpellPointEnd) and :1021–1093
//    (CastSpellEnd) — `if (caster && !keepStance) SetStance(IE_ANI_CONJURE)` (:951/:1031),
//    the favourite registration gated the same way (:983/:1060) and the completion sound
//    `if (!keepStance) Play(spl->CompletionSound, …)` (:987–990, :1064–1066).
//  - the pass-through: Scriptable.cpp:1219–1237 / :1241–1259 (DirectlyCastSpellPoint /
//    DirectlyCastSpell) forward their own `keepStance` argument to the End call
//    (`:1232`, `:1254`) — neither hardcodes `true`.
//  - the two callers that differ: op 146's handler passes `true`
//    (FXOpcodes.cpp:4771–4781) and the sequencer activation passes `false`
//    (`:7197–7218`), which is why a nested op-146 cast is silent and a sequencer is not.
import assert from "node:assert/strict";
import test from "node:test";
import { Actor, IE_ANI, Point, ScriptableType } from "../../../packages/engine/src/index.js";
import { buildFxOpcodes } from "../../../packages/engine/src/plugins/FXOpcodes/handlers.js";

/** A spell record whose completion sound and casting distance the End path can consume. */
function spellRecord() {
	return {
		SpellType: 1,
		CompletionSound: "cas_p03",
		getCastingDistance: () => 0x7fffffff,
	};
}

/**
 * An actor wired for `castSpellEnd`: the borrow, the audio playback and the projectile are
 * observed instead of executed, and the trigger tail is a no-op (it is not this law).
 */
function caster() {
	const sounds = [];
	const spl = spellRecord();
	const actor = new Actor({
		getSpell: () => spl,
		freeSpell: () => {},
		playSound: (...args) => sounds.push(args),
		gameData: { getSpell: () => spl, freeSpell: () => {} },
		hasFeature: () => false,
	});
	actor.Type = ScriptableType.ST_ACTOR;
	actor.setPos(new Point(10, 20));
	actor.area = { getScriptableByGlobalID: () => null };
	actor.createProjectile = () => {};
	actor.sendTriggerToAll = () => {};
	const arm = () => {
		actor.SpellResRef = "SPWI304";
		actor.SpellHeader = 0;
		actor.objects.LastSpellTarget = 7;
	};
	return { actor, sounds, arm };
}

test("keepStance silences the completion sound and skips the conjure stance", () => {
	// Scriptable.cpp:1021–1093 — keepStance=true: neither the stance nor the sound happens.
	const kept = caster();
	kept.arm();
	kept.actor.castSpellEnd(1, true);
	assert.equal(kept.sounds.length, 0, "a kept stance plays no CompletionSound");
	assert.notEqual(kept.actor.StanceID, IE_ANI.CONJURE, "the caster keeps its stance");

	// keepStance=false: the stance is set and the completion sound plays, in that order.
	const spent = caster();
	spent.arm();
	spent.actor.castSpellEnd(1, false);
	assert.equal(spent.sounds.length, 1, "an ordinary cast plays one CompletionSound");
	assert.equal(spent.sounds[0][0], "cas_p03", "and it is the record's own CompletionSound");
	assert.equal(spent.actor.StanceID, IE_ANI.CONJURE, "and the caster is put in CONJURE");
});

test("DirectlyCastSpell forwards its own keepStance; it does not hardcode true", () => {
	// Scriptable.cpp:1241–1259 — the End call takes the parameter, so the caller decides.
	const seen = [];
	const actor = caster().actor;
	actor.castSpell = (...args) => seen.push(["cast", ...args]);
	actor.castSpellEnd = (...args) => seen.push(["end", ...args]);
	const target = actor;
	for (const keepStance of [true, false]) {
		seen.length = 0;
		actor.directlyCastSpell(target, "SPWI304", 3, keepStance, false);
		assert.deepEqual(seen, [
			["cast", target, false, true, true, 3],
			["end", 3, keepStance],
		]);
	}
});

/** The op-146 and sequencer handlers, driven with a recording owner. */
function handlers() {
	const opcodes = buildFxOpcodes({ resolveEffect: () => 1 });
	const cast = opcodes.find((d) => d.name === "Spell:Cast");
	const sequencer = opcodes.find((d) => d.name === "Sequencer:Activate");
	const owner = {
		Type: ScriptableType.ST_ACTOR,
		SpellResRef: "HOLD",
		services: {},
		validTarget: () => true,
		getCurrentArea: () => null,
		casts: [],
		directlyCastSpell: (...args) => owner.casts.push(args),
		setSpellResRef: (ref) => {
			owner.SpellResRef = ref;
			owner.restored = ref;
		},
	};
	return { cast, sequencer, owner };
}

test("op 146 passes keepStance=true, the sequencer passes false", () => {
	// FXOpcodes.cpp:4771–4781 — both direct-cast arms pass keepStance = true.
	const one = handlers();
	one.cast.fn(one.owner, one.owner, { Resource: "SPWI112", Parameter2: 1, CasterLevel: 7 });
	assert.deepEqual(one.owner.casts.at(-1), [one.owner, "SPWI112", 7, true, false]);
	assert.equal(one.owner.SpellResRef, "HOLD", "the caster's SpellResRef is restored");
	const two = handlers();
	two.cast.fn(two.owner, two.owner, { Resource: "SPWI112", Parameter2: 2, Parameter1: 5 });
	assert.deepEqual(two.owner.casts.at(-1), [two.owner, "SPWI112", 5, true, false]);

	// FXOpcodes.cpp:7197–7218 — the sequencer wants the normal stance and the sound.
	const three = handlers();
	three.owner.fxqueue = {
		hasEffect: () => ({ Resource: "A", Resource2: "B", Resource3: "C", Resource4: "D" }),
	};
	three.sequencer.fn(three.owner, three.owner, { CasterLevel: 9 });
	assert.deepEqual(
		three.owner.casts.map((c) => [c[1], c[3], c[4]]),
		[
			["A", false, false],
			["B", false, false],
			["C", false, false],
			["D", false, false],
		],
	);
});

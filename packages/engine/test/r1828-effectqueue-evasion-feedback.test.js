// SPDX-License-Identifier: GPL-2.0-or-later
// r1828 (plan §7.1 step 2): the evasion feedback block was ported but had no pin, so its
// `verified, unit-tested` marker named no suite. EffectQueue.cpp:1044–1059 is the law:
// a saved save-for-half damage effect is *cancelled* (not halved) when the target evades,
// and the message depends on where the effect came from — a spell (`SourceRef` set,
// `SourceType == 2`) renders `Evaded1` with the spell name in the RESOURCE token, anything
// else renders `Evaded2`. Both branches return FX_NOT_APPLIED.

import assert from "node:assert/strict";
import test from "node:test";
import { FX_DURATION } from "@gemrb-js/formats/core/Effect.js";
import { GUIColors } from "../src/core/DisplayMessage.js";
import { EffectQueue, FX_RESULT } from "../src/core/EffectQueue.js";
import { getDictionary, getTokenDictionary, resetDictionaries } from "../src/core/Interface.js";
import { HCStrings } from "../src/includes/strrefs.js";

/**
 * A queue whose seams are explicit. `messages` records every DisplayConstantStringName call;
 * `spell` is what GetSpell returns (undefined = missing). The RESOURCE write is not a seam:
 * upstream sets `core->GetTokenDictionary()["RESOURCE"]` (EffectQueue.cpp:1056), so these
 * pins read the process-wide token dictionary (Interface.cpp:2016–2019) directly.
 */
function queue({ spell = undefined, ...overrides } = {}) {
	resetDictionaries();
	const seen = { messages: [] };
	const q = new EffectQueue({
		iwd2fx: true,
		hasFeature: () => false,
		resolveEffect: ({ name }) => (name === "Damage" ? 4 : -1),
		getCasterObject: () => null,
		roll: () => 0,
		displayRollStringName: () => {},
		displayStringName: () => {},
		displayConstantStringName: (str, color, actor) => seen.messages.push([str, color, actor]),
		getSpell: () => spell,
		getString: (ref) => `spell-${ref}`,
		...overrides,
	});
	return { q, seen };
}

/** An actor with evasion: IWD2 gates it on thief level > 1 or a monk level (`:1047`). */
function evader() {
	return {
		fxqueue: null,
		getGlobalID: () => 7,
		getThiefLevel: () => 5,
		getSavingThrow: () => true, // saved — the evasion branch requires `saved && saveForHalf`
		getName: () => "evader",
	};
}

/** A save-for-half Damage effect; `SourceRef`/`SourceType` pick the feedback branch. */
const damageFx = (extra = {}) => ({
	Opcode: 4,
	TimingMode: FX_DURATION.INSTANT,
	Parameter1: 20,
	Parameter2: 0,
	SavingThrowType: 1,
	SavingThrowBonus: 0,
	IsSaveForHalfDamage: true,
	PrimaryType: 0,
	CasterLevel: 1,
	...extra,
});

test("evasion cancels a saved half-save hit and says Evaded2 without a spell source (EffectQueue.cpp:1044–1050)", () => {
	const actor = evader();
	const { q, seen } = queue();
	const fx = damageFx();
	const res = q.checkSaves(actor, fx);
	assert.equal(res, FX_RESULT.NOT_APPLIED, "an evaded effect is returned as not applied");
	assert.equal(fx.Parameter1, 0, "evasion sets the damage to zero, not half of it");
	assert.deepEqual(seen.messages, [[HCStrings.Evaded2, GUIColors.WHITE, actor]]);
	assert.equal(
		getTokenDictionary().has("RESOURCE"),
		false,
		"no RESOURCE token is written on the Evaded2 path",
	);
});

test("a spell-sourced evaded hit names the spell through RESOURCE and says Evaded1 (EffectQueue.cpp:1051–1059)", () => {
	const actor = evader();
	const { q, seen } = queue({ spell: { SpellName: 42 } });
	const fx = damageFx({ SourceRef: "SPWI304", SourceType: 2 });
	const res = q.checkSaves(actor, fx);
	assert.equal(res, FX_RESULT.NOT_APPLIED);
	assert.equal(fx.Parameter1, 0);
	assert.equal(
		getTokenDictionary().get("RESOURCE"),
		"spell-42",
		"the token dictionary carries the spell's name string",
	);
	assert.equal(getDictionary().has("RESOURCE"), false, "…and not the GUI dictionary");
	assert.deepEqual(seen.messages, [[HCStrings.Evaded1, GUIColors.WHITE, actor]]);
});

test("a SPWI-style source that is not a spell still says Evaded2 (SourceType != 2, EffectQueue.cpp:1049)", () => {
	// SourceType 1 is a spell *ability* — upstream's `SourceType != 2` check treats it as the
	// generic case, so a ref alone must not switch the message.
	const actor = evader();
	const { q, seen } = queue({ spell: { SpellName: 42 } });
	q.checkSaves(actor, damageFx({ SourceRef: "SPWI304", SourceType: 1 }));
	assert.deepEqual(seen.messages, [[HCStrings.Evaded2, GUIColors.WHITE, actor]]);
});

test("a missing source spell logs and stays silent instead of dropping the hit into nothing (rule 12, EffectQueue.cpp:1054)", () => {
	const actor = evader();
	const { q, seen } = queue({ spell: undefined });
	const fx = damageFx({ SourceRef: "SPWI999", SourceType: 2 });
	const res = q.checkSaves(actor, fx);
	assert.equal(
		res,
		FX_RESULT.NOT_APPLIED,
		"the effect is still not applied on the missing-spell path",
	);
	assert.equal(fx.Parameter1, 0);
	assert.deepEqual(seen.messages, [], "no Evaded1 without a spell to name");
	assert.equal(getTokenDictionary().has("RESOURCE"), false, "and no token to name");
});

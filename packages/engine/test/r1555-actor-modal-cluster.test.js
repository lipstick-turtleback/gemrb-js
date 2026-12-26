// r1555 — verify ApplyModal/SetModal/SetModalSpell in Actor.js against upstream
// Actor.cpp: ApplyModal (:8062–8078, aoe_spell 1 → ApplySpellPoint on self area/Pos,
// 2 → neighbours in visualRange/2 with GA_NO_LOS|NO_DEAD|NO_UNSCHEDULED, else self),
// SetModal (:6557–6614, state whitelist, FirstApply, ModalStateCheck removal on None,
// LingeringSong capture, selected: leaving message + EF_ACTION + force=false toggle-off),
// SetModalSpell (:6616–6632, explicit spell / BattleSong BardSong fallback / table spell /
// out-of-range reset).
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { STRING_FLAGS } from "@gemrb-js/formats/core/StringMgr.js";
import { FT, GUIColors } from "../src/core/DisplayMessage.js";
import { setSpellCore } from "../src/core/Interface.js";
import { Modal } from "../src/core/Scriptable/Actor.js";
import { Feat } from "../src/includes/ie_feats.js";
import { Actor, GA, IE } from "../src/index.js";

function mkActor(services = {}, stats = {}) {
	const a = new Actor(services);
	for (const [k, v] of Object.entries(stats)) {
		a.BaseStats[k] = v;
		a.Modified[k] = v;
	}
	return a;
}

test("r1555: ApplyModal — aoe 1 point / 2 neighbours / 0 self (:8062–8078)", () => {
	const pointCalls = [];
	const spellCalls = [];
	setSpellCore({
		applySpellPoint: (...args) => pointCalls.push(args),
		applySpell: (...args) => spellCalls.push(args),
	});
	try {
		const area = {
			getAllActorsInRadius: (...args) => {
				area._args = args;
				return ["N1", "N2"];
			},
		};
		const a = mkActor({
			applySpell: (...args) => spellCalls.push(["svc", ...args]),
			modalStates: [{ aoe_spell: 0 }, { aoe_spell: 1 }, { aoe_spell: 2 }],
		});
		a.getCurrentArea = () => area;
		a.area = area;
		a.Pos = { x: 5, y: 6 };
		a.getVisualRange = () => 100;

		// aoe 0 → ApplySpell(spell, this, this, 0)
		a.Modal.State = 0;
		a.applyModal("SPIN101");
		assert.deepEqual(spellCalls, [["svc", "SPIN101", a, a, 0]], "aoe 0 → self (:8075–8077)");

		// aoe 1 → ApplySpellPoint(spell, area, Pos, this, 0)
		spellCalls.length = 0;
		a.Modal.State = 1;
		a.applyModal("SPIN102");
		assert.deepEqual(
			pointCalls,
			[["SPIN102", area, a.Pos, a, 0]],
			"aoe 1 → ApplySpellPoint (:8064–8066)",
		);
		assert.equal(spellCalls.length, 0);

		// aoe 2 → neighbours at visualRange/2 with the GA flags
		a.Modal.State = 2;
		a.applyModal("SPIN103");
		assert.deepEqual(
			area._args,
			[a.Pos, GA.NO_LOS | GA.NO_DEAD | GA.NO_UNSCHEDULED, 50],
			"GA_NO_LOS|GA_NO_DEAD|GA_NO_UNSCHEDULED, range/2 (:8071)",
		);
		assert.deepEqual(
			spellCalls,
			[
				["svc", "SPIN103", "N1", a, 0],
				["svc", "SPIN103", "N2", a, 0],
			],
			"each neighbour (:8072–8074)",
		);

		// aoe 2 without area → return
		a.area = null;
		spellCalls.length = 0;
		a.applyModal("SPIN104");
		assert.equal(spellCalls.length, 0, "!area → return (:8069)");
	} finally {
		setSpellCore(null);
	}
});

test("r1555: SetModal — whitelist, FirstApply, ModalStateCheck removal, LingeringSong, toggle (:6557–6614)", () => {
	const rec = { events: [], msgs: [], removed: [] };
	const a = mkActor({
		hasFeedback: (f) => f === FT.MISC,
		setEventFlag: (f) => rec.events.push(f),
		displaymsg: { displayStringNameRef: (...args) => rec.msgs.push(args) },
		modalStates: Array.from({ length: 6 }, (_, i) => ({ leaving_str: 1000 + i, spell: `SP${i}` })),
	});
	a.isSelected = () => true;
	a.hasFeat = (f) => f === Feat.LingeringSong;
	a._fx = true;
	a.fxqueue = {
		hasEffect: () => (a._fx ? { SourceRef: "MODALSPELL" } : null),
		// Actor.cpp:6584 passes a ResRef, so upstream picks the ResRef overload
		// (EffectQueue.cpp:1421–1470) — the port's removeAllEffectsBySource, not the
		// opcode one, which would resolve the resref to −1 and remove nothing.
		removeAllEffectsBySource: (ref) => rec.removed.push(ref),
	};

	// invalid state → return, unchanged
	a.setModal(99);
	assert.equal(a.Modal.State, Modal.None, "default → return (:6571–6573)");

	// state change → FirstApply, EF_ACTION, message when leaving a non-None state
	a.Modal.State = Modal.BattleSong;
	a.Modal.Spell = "SPBS";
	a.setModal(Modal.Stealth);
	assert.equal(a.Modal.FirstApply, true, "state change → FirstApply (:6576–6577)");
	assert.equal(a.Modal.State, Modal.Stealth);
	assert.deepEqual(rec.events, [8], "EF_ACTION on change (:6602–6604)");
	assert.equal(rec.msgs.length, 1, "leaving message for old BattleSong (:6592–6598)");
	assert.equal(rec.msgs[0][0], 1000 + Modal.BattleSong);
	assert.equal(rec.msgs[0][3], STRING_FLAGS.SOUND | STRING_FLAGS.SPEECH);

	// LingeringSong: leaving BattleSong captures spell + count 2
	a.Modal.State = Modal.BattleSong;
	a.Modal.Spell = "SONG1";
	a.setModal(Modal.None);
	assert.equal(a.Modal.LingeringSpell, "SONG1", "LingeringSong captures the song (:6584–6587)");
	assert.equal(a.Modal.LingeringCount, 2);
	assert.deepEqual(
		rec.removed,
		["MODALSPELL"],
		"None + ModalStateCheck fx → RemoveAllEffects(SourceRef), the ResRef overload (:6580–6583)",
	);

	// force=false same-state → toggle to None (only when selected)
	a.Modal.State = Modal.Stealth;
	a.setModal(Modal.Stealth, false);
	assert.equal(a.Modal.State, Modal.None, "!force && same state → toggle off (:6609–6611)");
	a.setModal(Modal.Stealth, false); // now None → Stealth
	assert.equal(a.Modal.State, Modal.Stealth);
	a.setModal(Modal.Stealth, true);
	assert.equal(a.Modal.State, Modal.Stealth, "force=true keeps the state (:6612–6613)");

	// not selected → straight assignment, no toggle, no events
	const b = mkActor({});
	b.isSelected = () => false;
	b.Modal.State = Modal.DetectTraps;
	b.setModal(Modal.DetectTraps, false);
	assert.equal(b.Modal.State, Modal.DetectTraps, "not selected → no toggle (:6617–6618)");
});

test("r1555: SetModalSpell — explicit / BattleSong fallback / table / out-of-range (:6616–6632)", () => {
	const a = mkActor({ modalStates: Array.from({ length: 6 }, (_, i) => ({ spell: `TAB${i}` })) });
	a.setModalSpell(Modal.Stealth, "EXPLICIT");
	assert.equal(a.Modal.Spell, "EXPLICIT", "explicit spell wins (:6618–6619)");

	a.setModalSpell(Modal.Stealth, "");
	assert.equal(
		a.Modal.Spell,
		"TAB" + Modal.Stealth,
		"empty spell → modalStates[state].spell (:6626)",
	);

	a.BardSong = "BARDSONG";
	a.setModalSpell(Modal.BattleSong, "");
	assert.equal(a.Modal.Spell, "BARDSONG", "BattleSong falls back to BardSong (:6623–6625)");

	a.setModalSpell(99, "");
	assert.equal(a.Modal.Spell, "", "state >= count → reset (:6621–6622)");
});

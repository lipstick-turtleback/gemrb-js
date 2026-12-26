// SPDX-License-Identifier: GPL-2.0-or-later
// Actor paths that used to ride unwired service hooks: ApplyModal's
// core->ApplySpellPoint (Actor.cpp:8062–8078), PersonalizePSTString (:6543–6555),
// DialogInterrupt's Dialog verbal check (:4100–4114), the FT_* feedback types
// (Interface.h:243–252) and ChunkActor (:4240–4280).

import assert from "node:assert/strict";
import test from "node:test";
import { GFFlags } from "@gemrb-js/formats/core/globals.js";
import { signedStat } from "@gemrb-js/formats/core/ie_types.js";
import { Point } from "@gemrb-js/formats/core/Region.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { FT } from "../src/core/DisplayMessage.js";
import { getDictionary, setSpellCore } from "../src/core/Interface.js";
import {
	Actor,
	chunkActor,
	Modal,
	personalizePSTString,
	Verbal,
} from "../src/core/Scriptable/Actor.js";
import { IF } from "../src/core/Scriptable/Scriptable.js";
import { PI } from "../src/includes/opcode_params.js";

test("ApplyModal with an AoE modal goes through core->ApplySpellPoint", () => {
	const calls = [];
	setSpellCore({ applySpellPoint: (...args) => calls.push(args) });
	try {
		const actor = new Actor({ modalStates: [null, { aoe_spell: 1 }] });
		actor.Pos = new Point(40, 50);
		actor.Modal.State = Modal.BattleSong;
		actor.applyModal("SPBATSNG");
		assert.equal(calls.length, 1);
		assert.deepEqual(
			[calls[0][0], calls[0][2], calls[0][3], calls[0][4]],
			["SPBATSNG", actor.Pos, actor, 0],
		);
	} finally {
		setSpellCore(null);
	}
});

test("PersonalizePSTString offsets PST stealth strings by party member", () => {
	const pst = (specific, state = Modal.Stealth) => {
		const actor = new Actor({ hasFeature: (f) => f === GFFlags.PST_STATE_FLAGS });
		actor.Modal.State = state;
		actor.setBase(IE.IE_SPECIFIC, specific);
		actor.Modified[IE.IE_SPECIFIC] = specific;
		return actor;
	};
	assert.equal(personalizePSTString(1000, pst(0)), 1008, "unknown member: +8");
	assert.equal(personalizePSTString(1000, pst(2)), 1000);
	assert.equal(personalizePSTString(1000, pst(3)), 1007);
	assert.equal(personalizePSTString(1000, pst(9)), 1001);
	assert.equal(personalizePSTString(1000, pst(3, Modal.DetectTraps)), 1000, "only stealth");
	assert.equal(personalizePSTString(1000, new Actor()), 1000, "only PST");
});

test("DialogInterrupt picks Dialog only when the verbal constant exists", () => {
	const actor = new Actor();
	const said = [];
	actor.TalkCount = 1;
	actor.StrRefs[Verbal.Dialog] = -1; // CREImporter maps ieStrRef::INVALID to -1
	actor.dialogInterrupt((what) => said.push(what));
	actor.StrRefs[Verbal.Dialog] = 1234;
	actor.dialogInterrupt((what) => said.push(what));
	assert.deepEqual(said, ["initialMeet", "dialog"]);
});

test("feedback checks use the real FT_* types", () => {
	assert.deepEqual([FT.TOHIT, FT.COMBAT, FT.STATES, FT.MISC, FT.CASTING], [1, 2, 8, 32, 64]);
});

test("ChunkActor turns a visible corpse into a body-part fountain (Actor.cpp:4240–4280)", () => {
	const added = [];
	const cleared = [];
	const map = {
		isVisible: () => true,
		clearSearchMapFor: (a) => cleared.push(a),
		addActor: (a) => added.push(a),
	};
	const actor = new Actor({ game: { gameTime: 100, time: { round_size: 90 } } });
	actor.Pos = new Point(200, 200);
	actor.getCurrentArea = () => map;
	const copies = [];
	actor.copySelf = () => {
		const copy = new Actor();
		copy.Pos = new Point(0, 0);
		copy.setStance = (s) => (copy.stanceSet = s);
		copy.setAnimationID = (id) => (copy.anim = id);
		copy.moveTo = (p) => (copy.movedTo = p);
		copy.setScript = () => {};
		copy.fxqueue = { createEffect: () => null };
		copies.push(copy);
		return copy;
	};
	actor.setScript = () => {};
	chunkActor(actor);
	assert.equal(actor.getBase(IE.IE_ANIMATION_ID), 0x220);
	assert.ok(actor.getBase(IE.IE_STATE_ID) & IE.STATE_STUNNED);
	assert.deepEqual(
		copies.map((c) => c.anim),
		[0x200, 0x200, 0x210, 0x220, 0x230, 0x240, 0x240],
	);
	assert.equal(cleared.length, 7);
	for (const c of copies) {
		assert.equal(c.getBase(IE.IE_GOLD), 0);
		assert.ok(c.getInternalFlag() & IF.REALLYDIED, "the copy is marked to expire");
		// OrientedOffset moves up to 40 on each axis (Orientation.h:122–141)
		assert.ok(Math.abs(c.movedTo.x - 200) <= 40 && Math.abs(c.movedTo.y - 200) <= 40);
	}
	// an invisible corpse is left alone (ctrl-shift-y protection)
	const hidden = new Actor();
	hidden.getCurrentArea = () => ({ isVisible: () => false });
	chunkActor(hidden);
	assert.equal(hidden.getBase(IE.IE_ANIMATION_ID), 0);
	assert.equal(getDictionary().get("Gore") ?? 0, 0, "Gore is off by default");
});

test("Disabled reads the CantUseItem / CantUseItemType / ItemUsability effects (Actor.cpp:10245–10262)", () => {
	const actor = new Actor();
	const asked = [];
	actor.fxqueue = {
		hasEffectWithResource: (ref, name) => (
			asked.push(ref.name), name === "SW1H01" ? { Parameter1: 77 } : null
		),
		hasEffectWithParam: (ref, type) => (
			asked.push(ref.name), type === 5 ? { Parameter1: 88 } : null
		),
		hasEffectWithSource: (ref) => (asked.push(ref.name), { Parameter3: 1, IsVariable: 99 }),
	};
	assert.equal(actor.disabled("SW1H01", 0), 77);
	assert.equal(actor.disabled("X", 5), 88);
	assert.equal(actor.disabled("X", 0), 99);
	assert.deepEqual(
		[...new Set(asked)],
		["CantUseItem", "CantUseItemType", "Usability:ItemUsability"],
	);
});

test("UpdateFatigue: luck from fatigmod, and a rested PC loses the fatigue icon (Actor.cpp:3209–3226)", () => {
	const removed = [];
	const added = [];
	let luck = -1;
	const actor = new Actor({
		game: { gameTime: 1000, time: { hour_size: 300, round_size: 90 } },
		gameControl: { inDialog: () => false },
		gameData: { resolveStatBonus: (_a, table) => (table === "luck" ? luck : 0) },
		roll: () => 1,
	});
	actor.InParty = 1;
	actor.Timers.lastRested = 900;
	actor.Timers.lastFatigueCheck = 950;
	actor.fxqueue = { hasEffectWithParam: () => null };
	actor.addPortraitIcon = (icon) => added.push(icon);
	actor.disablePortraitIcon = (icon) => removed.push(icon);
	actor.verbalConstant = () => {};
	actor.updateFatigue();
	assert.deepEqual(added, [PI.FATIGUE]);
	assert.equal(
		signedStat(actor.Modified[IE.IE_LUCK]),
		-1,
		"the fatigmod luck penalty applies (signed view of the ieDword)",
	);
	luck = 0;
	actor.updateFatigue();
	assert.deepEqual(removed, [PI.FATIGUE], "PI_FATIGUE, not undefined");
});

// Batch 76 — Scriptable DisplaySpellCastMessage + FT vocabulary (round 543).
// Pins Scriptable.cpp:881–912 and Interface.h:243–253: the FT_CASTING gate,
// actors-only display, innate no-prefix quirk, area-then-party target lookup.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { FT, GUIColors, HCStrings, IE_SPL, Scriptable, ScriptableType } from "../src/index.js";

class CastActor extends Scriptable {
	constructor(services = {}, name = "Caster") {
		super(ScriptableType.ST_ACTOR, services);
		this.name = name;
	}
	getStat() {
		return 0;
	}
	getLongName() {
		return this.name;
	}
	hasMovementInProgress() {
		return false;
	}
	dump() {
		return "actor";
	}
}

// The TLK row at the raw HCStrings index is unrelated text: the "Casts" prefix must come
// through the HCStrings → strings.2da strref mapping (Interface::GetString(HCStrings)),
// never by feeding the enum index to the TLK (bg2 shows "A gem? Why, certainly…").
const strings = { 100: "Fireball", [HCStrings.ActionCast]: "A gem? Why, certainly" };
const hcStrings = { [HCStrings.ActionCast]: "Casts" };
function scene({ feedback = true, target = null, inArea = true, spellType = IE_SPL.WIZARD } = {}) {
	const calls = [];
	const displaymsg = {
		displayStringName: (text, color, speaker) => calls.push({ text, color, speaker }),
	};
	const game = {
		getActorByGlobalID: (id) => (target && id === target.getGlobalID() ? target : null),
	};
	const caster = new CastActor({
		hasFeedback: (t) => feedback && t === FT.CASTING,
		getString: (ref) => strings[ref] ?? "",
		getHCString: (idx) => hcStrings[idx] ?? "",
		displaymsg,
		game,
	});
	caster.area = {
		getActorByGlobalID: (id) => (inArea && target && id === target.getGlobalID() ? target : null),
	};
	return { caster, calls, spl: { SpellName: 100, SpellType: spellType }, target };
}

test("FT vocabulary (Interface.h:243–253)", () => {
	assert.equal(FT.TOHIT, 1);
	assert.equal(FT.COMBAT, 2);
	assert.equal(FT.ACTIONS, 4);
	assert.equal(FT.STATES, 8);
	assert.equal(FT.SELECTION, 16);
	assert.equal(FT.MISC, 32);
	assert.equal(FT.CASTING, 64);
	assert.equal(FT.ANY, 0xffff);
});

test("DisplaySpellCastMessage: FT_CASTING gate + actors-only (Scriptable.cpp:883,895)", () => {
	const off = scene({ feedback: false });
	off.caster.displaySpellCastMessage(0, off.spl);
	assert.equal(off.calls.length, 0, "feedback off");
	const door = new Scriptable(ScriptableType.ST_DOOR, {
		hasFeedback: () => true,
		getString: (ref) => strings[ref] ?? "",
		displaymsg: { displayStringName: () => assert.fail("non-actor must not display") },
	});
	door.displaySpellCastMessage(0, { SpellName: 100, SpellType: IE_SPL.WIZARD });
	const empty = scene();
	empty.caster.displaySpellCastMessage(0, { SpellName: 999, SpellType: IE_SPL.WIZARD });
	assert.equal(empty.calls.length, 0, "empty spell name");
});

test("DisplaySpellCastMessage: wizard prefix, innate quirk, no-target arm (Scriptable.cpp:897–909)", () => {
	const target = new CastActor({}, "Target");
	const wiz = scene({ target });
	wiz.caster.displaySpellCastMessage(target.getGlobalID(), wiz.spl);
	assert.deepEqual(wiz.calls, [
		{ text: "Casts Fireball : Target", color: GUIColors.WHITE, speaker: wiz.caster },
	]);
	const innate = scene({ target, spellType: IE_SPL.INNATE });
	innate.caster.displaySpellCastMessage(target.getGlobalID(), innate.spl);
	assert.equal(innate.calls[0].text, "Fireball : Target", "no Casts prefix for innates");
	const solo = scene();
	solo.caster.displaySpellCastMessage(0, solo.spl);
	assert.equal(solo.calls[0].text, "Fireball : Caster", "no target → own name");
});

test("DisplaySpellCastMessage: area first, then party-wide lookup (Scriptable.cpp:886–892)", () => {
	const target = new CastActor({}, "PartyMember");
	const s = scene({ target, inArea: false });
	s.caster.displaySpellCastMessage(target.getGlobalID(), s.spl);
	assert.equal(s.calls[0].text, "Casts Fireball : PartyMember", "game fallback resolves it");
	const missing = scene({ target: null });
	missing.caster.displaySpellCastMessage(424242, missing.spl);
	assert.equal(missing.calls[0].text, "Fireball : Caster", "unresolved target → own name");
});

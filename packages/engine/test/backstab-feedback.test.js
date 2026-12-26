// Backstab feedback through the engine DisplayMessage (Actor.cpp:9770–9813) and the
// ieStrRef / GUIColors DisplayStringName overloads (DisplayMessage.cpp:343–372).
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { STRING_FLAGS } from "@gemrb-js/formats/core/StringMgr.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { DisplayMessage, GUIColors } from "../src/core/DisplayMessage.js";
import { Actor } from "../src/core/Scriptable/Actor.js";
import { HCStrings } from "../src/includes/strrefs.js";

/** A DisplayMessage whose strings.2da maps BackstabDouble → TLK 1000 and BackstabDamage → 2000. */
function mkDisplay(lines) {
	const d = new DisplayMessage({
		loadTable: () => null,
		getString: (ref, flags) => `str${ref}${flags & STRING_FLAGS.SOUND ? "+snd" : ""}`,
		displayMessage: (text) => lines.push(text),
		displayMarkup: (text) => lines.push(text),
	});
	d.SRefs.get = (idx) =>
		idx === HCStrings.BackstabDouble ? 1000 : idx === HCStrings.BackstabDamage ? 2000 : -1;
	d.displayMarkupString = (text) => lines.push(text);
	return d;
}

function backstabber(displaymsg) {
	const a = new Actor({ displaymsg, hasFeature: () => true, hasFeedback: () => true });
	a.Modified[IE.IE_ALWAYSBACKSTAB] = 0x7; // ignore invisibility and position
	a.getName = () => "Thief";
	return a;
}

test("GetBackstabDamage shows the multiplier strref with sound (Actor.cpp:9797–9806)", () => {
	const lines = [];
	const a = backstabber(mkDisplay(lines));
	const target = new Actor({});
	const dmg = a.getBackstabDamage(target, { backstabbing: true }, 3, 10);
	assert.equal(dmg, 30);
	assert.equal(lines.length, 1);
	assert.ok(lines[0].includes("str1001+snd"), "BackstabDouble + (3 - 2), STRING_FLAGS::SOUND");
	assert.ok(!/^\d+$/.test(lines[0]), "a strref is resolved, not printed as a number");
});

test("GetBackstabDamage past sextuple: ToB septuple offset or the plain value message", () => {
	const lines = [];
	const a = backstabber(mkDisplay(lines));
	a.getBackstabDamage(new Actor({}), { backstabbing: true }, 8, 10);
	assert.ok(lines[0].includes("str74095"), "ieStrRef::TOB_SEPTUPLE + 1 under JOURNAL_HAS_SECTIONS");
	const lines2 = [];
	const b = backstabber(mkDisplay(lines2));
	b.services.hasFeature = () => false;
	b.getBackstabDamage(new Actor({}), { backstabbing: true }, 8, 10);
	assert.ok(lines2[0].includes("str2000"), "DisplayConstantStringValue(BackstabDamage)");
	assert.ok(lines2[0].includes("8"), "with the multiplier value");
});

test("DisplayStringName resolves a GUIColors value and skips an invalid strref", () => {
	const lines = [];
	const d = mkDisplay(lines);
	const speaker = new Actor({});
	speaker.getName = () => "Bob";
	d.displayStringNameRef(-1, GUIColors.WHITE, speaker);
	assert.equal(lines.length, 0, "ieStrRef::INVALID → nothing");
	d.displayStringName("hi", GUIColors.WHITE, speaker);
	assert.equal(lines.length, 1, "the GUIColors overload no longer throws on color.packed");
});

// SPDX-License-Identifier: GPL-2.0-or-later
// Wave-18 S6-01 — the UAW_ALLMAGE row lists *known* wizard spells and resets Type (W18-S6-01).
//
// Nahal's Reckless Dweomer can use any known spell. Spellbook.py:221–223's `BookType == -1` arm
// therefore reads `GetKnownSpells (actor, IE_SPELL_TYPE_WIZARD)` — no 1<<t mask walk, no
// SortUsableSpells (:240–241) — and :236–239 then resets `Type` to 3 "so we can choose the surge
// spell instead of just getting a redraw of the action bar". :312–313 also refuses to offer the
// surge spell itself on that row. The port ran the generic memorized mask loop with -1 (every
// book, memorized only) and left `Type = -1`, so a Wild Mage could not pick a known but
// unmemorised spell and the follow-up read saw a mask no SpellPressed arm understands.

import assert from "node:assert/strict";
import { test } from "node:test";
import { SpecialSpell } from "../src/core/GameData.js";
import { getKnownSpells } from "../src/GUIScripts/Spellbook.js";
import {
	ButtonState,
	bindActionsWindow,
	bootEngine,
	ControlAction,
	createWindowFromChu,
	extToType,
	parseChu,
	UAW,
	WindowManager,
} from "../src/index.js";

const quiet = { warning() {}, debug() {}, message() {}, error() {}, once() {}, getLevel: () => 0 };

async function bootMage() {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const path = decodeURIComponent(
		new URL("../../../_blobs_/Baldur's Gate II Enhanced Edition/", import.meta.url).pathname,
	);
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(path),
		compression: nodeCompression,
		config: { gamePath: path },
		logger: quiet,
	});
	await eng.loadCampaignTemplate();
	const pc = eng.createPartyMember({ classId: 1, level: 5, name: "WILD MAGE" });
	eng.game.joinParty(pc);
	eng.game.selectActor(pc, true, 1);

	let chu = null;
	for (const name of ["GUIW13", "GUIW10", "GUIW"]) {
		const bytes = eng.scheduler.getBytesSync(name, extToType("chu"));
		if (bytes) {
			chu = parseChu(bytes, name);
			break;
		}
	}
	assert.ok(chu, "the BG2:EE action-bar CHU resolves");
	const manager = new WindowManager();
	const win = createWindowFromChu(
		chu,
		chu.windows.findIndex((w) => w.windowId === 3),
		{
			windowManager: manager,
			getString: eng.getString,
			getFont: eng.cache.peekBamFont,
			getBackgroundSprite: eng.cache.peekMosSprite,
			getAnimationFactory: eng.cache.peekBamFactory,
		},
	);
	const casts = [];
	const binding = bindActionsWindow(win, {
		gs: eng.guiScript,
		game: eng.game,
		isEE: eng.isEE,
		getFont: eng.cache.peekBamFont,
		gc: eng.control,
		vars: eng.dictionary,
		// GemRB.GetSpell (GUIScript.cpp:8352–8380) — GetKnownSpells' own read
		getSpell: (ref) => eng.gameData.getSpell(ref, true),
		SetPlayerStat: (actor, stat, value) => eng.guiScript.SetPlayerStat?.(actor, stat, value),
		spellCast: (actor, type, spell) => {
			casts.push([type, spell]);
			return eng.spellCast(actor, type, spell);
		},
		UseItem: (actor, slot, header, flags) => eng.useItem(actor, slot, header, flags),
		playSound: () => {},
	});
	binding.refresh();
	return { eng, pc, win, binding, casts };
}

/** The row's spell buttons, in control order, as the player sees them. */
function rowButtons(win) {
	return [...Array(12).keys()].map((i) => win.getControl(i));
}

test("W18-S6-01: UAW_ALLMAGE lists a known-but-unmemorized wizard spell and resets Type to 3", async () => {
	const { eng, pc, win, binding } = await bootMage();
	const svc = { getSpell: (ref) => eng.gameData.getSpell(ref, true) };
	const known = getKnownSpells(pc, 1, svc);
	assert.ok(known.length >= 2, `a level-5 mage knows spells — got ${known.length}`);

	// nothing memorized at all: the *standard* spell row has nothing to show ...
	for (const level of pc.spellbook.spells[1]) level.memorizedSpells.length = 0;
	pc.spellbook.clearSpellInfo();
	eng.dictionary.set("ActionLevel", UAW.SPELLS);
	eng.dictionary.set("Type", 3);
	binding.refresh();
	assert.ok(
		rowButtons(win).every((btn) => btn.tooltip !== eng.getString(known[0].SpellName)),
		"the memorized-only row cannot offer a known spell",
	);

	// ... while the all-mage row (fx_select_spell's ActionLevel 5, Type -1) lists it.
	eng.dictionary.set("ActionLevel", UAW.ALLMAGE);
	eng.dictionary.set("Type", -1);
	binding.refresh();

	assert.equal(eng.dictionary.get("Type"), 3, "Spellbook.py:236–239 resets Type to 3");
	const tooltips = rowButtons(win).map((btn) => btn.tooltip);
	for (const spell of known.slice(0, 12)) {
		assert.ok(
			tooltips.includes(eng.getString(spell.SpellName)),
			`${spell.SpellResRef} appears on the all-mage row (got ${JSON.stringify(tooltips.slice(0, 4))})`,
		);
	}
	// MemoCount is 0 upstream (:87), so no count is painted (:338–339)
	const first = rowButtons(win).find((btn) => btn.tooltip === eng.getString(known[0].SpellName));
	assert.equal(first.text, "");
	assert.ok(first.supportsAction(ControlAction.Click), "a known spell is selectable");
});

test("W18-S6-01: the row encodes SpellIndex + spellIdx, so SpellPressed decodes the right known spell", async () => {
	const { eng, pc, win, binding, casts } = await bootMage();
	const svc = { getSpell: (ref) => eng.gameData.getSpell(ref, true) };
	const known = getKnownSpells(pc, 1, svc);
	for (const level of pc.spellbook.spells[1]) level.memorizedSpells.length = 0;
	pc.spellbook.clearSpellInfo();
	eng.dictionary.set("ActionLevel", UAW.ALLMAGE);
	eng.dictionary.set("Type", -1);
	binding.refresh();

	// Spellbook.py:306–309 — `SetVarAssoc("Spell", SpellIndex + spellIdx)`; GetKnownSpells'
	// SpellIndex is `1000 * (1 << WIZARD)` = 2000, so the second row entry is 2001 and
	// SpellPressed (:1143–1145) decodes it as type 2 (wizard), index 1.
	const second = rowButtons(win).find((btn) => btn.tooltip === eng.getString(known[1].SpellName));
	assert.ok(second, "the second known spell is on the row");
	casts.length = 0;
	second.performAction(ControlAction.Click);
	assert.deepEqual(
		casts[0],
		[2, 1],
		"SpellCast(pc, Spell // 1000, Spell % 1000) with Spell = 2000 + 1",
	);
});

test("W18-S6-01: the surge spell itself is disabled on the all-mage row only (Spellbook.py:313–314)", async () => {
	const { eng, pc, win, binding } = await bootMage();
	const svc = { getSpell: (ref) => eng.gameData.getSpell(ref, true) };
	const known = getKnownSpells(pc, 1, svc);
	const surgeRef = known[0].SpellResRef.toUpperCase();
	// GemRB.CheckSpecialSpell (GUIScript.cpp:8408–8419) → GameData::CheckSpecialSpell → splspec.2da;
	// the arm under test only
	// needs one spell flagged SP_SURGE.
	const real = eng.gameData.checkSpecialSpell.bind(eng.gameData);
	eng.gameData.checkSpecialSpell = (ref, actor) =>
		String(ref).toUpperCase() === surgeRef ? SpecialSpell.Surge : real(ref, actor);

	// memorized: the standard row must NOT disable it (the guard is `actionLevel == UAW_ALLMAGE`).
	// The fresh party member already carries its own level-1 memorization, so start empty.
	for (const level of pc.spellbook.spells[1]) level.memorizedSpells.length = 0;
	pc.spellbook.clearSpellInfo();
	pc.spellbook.setMemorizableSpellsCount(4, 1, 0);
	assert.equal(eng.memorizeSpell(pc, 1, 0, known[0].SpellResRef), true, "surge spell memorized");
	// a memorized-but-not-yet-cast copy: Flags is the remaining-count field (Spellbook.py:39–41)
	const memo = pc.spellbook.spells[1][0].memorizedSpells.find(
		(slot) => slot.SpellResRef === known[0].SpellResRef,
	);
	memo.Flags = 1;
	pc.spellbook.clearSpellInfo();
	eng.dictionary.set("ActionLevel", UAW.SPELLS);
	eng.dictionary.set("Type", 3);
	binding.refresh();
	const memorized = rowButtons(win).find(
		(btn) => btn.tooltip === eng.getString(known[0].SpellName),
	);
	assert.equal(
		memorized.state,
		ButtonState.UNPRESSED,
		"a memorized surge spell is castable from the normal row",
	);

	// the all-mage row refuses the surge spell itself
	for (const level of pc.spellbook.spells[1]) level.memorizedSpells.length = 0;
	pc.spellbook.clearSpellInfo();
	eng.dictionary.set("ActionLevel", UAW.ALLMAGE);
	eng.dictionary.set("Type", -1);
	binding.refresh();
	const onAllMage = rowButtons(win).find(
		(btn) => btn.tooltip === eng.getString(known[0].SpellName),
	);
	assert.equal(onAllMage.state, ButtonState.DISABLED, "Nahal's cannot feed Nahal's");
	assert.equal(onAllMage.supportsAction(ControlAction.Click), false);
});

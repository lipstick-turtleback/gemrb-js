// SPDX-License-Identifier: GPL-2.0-or-later
// Wave-18 S6-02 — the IWD2 spell rows publish IWD2's own book masks (W18-S6-02).
//
// ActionsWindow.py:463–536. On IWD2 the wizard/sorcerer spells live in books 5 and 6 of
// Spellbook.h:58–70's eleven-book scheme, so the rows compute `(1 << IE_IWD2_SPELL_INNATE) - 1`
// = 255 (books 0–7, "everything but innates, songs and shapes") for UAW_SPELLS_DIRECT/
// UAW_2DASPELLS, `(1 << INNATE) + (1 << SHAPE)` = 1280 for UAW_INNATES and 255 + 1280 = 1535 for
// UAW_QSPELLS. The port hardcoded the BG2 masks (3 / 4 / 7), i.e. books 0–2 (bard, cleric,
// druid): an IWD2 wizard's book-6 spells were never aggregated and the row came up empty.

import assert from "node:assert/strict";
import { test } from "node:test";
import { GFFlags } from "@gemrb-js/formats/core/globals.js";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import {
	IE_IWD2_SPELL_BARD,
	IE_IWD2_SPELL_INNATE,
	IE_IWD2_SPELL_SHAPE,
	IE_IWD2_SPELL_SONG,
	IE_IWD2_SPELL_SORCERER,
	IE_IWD2_SPELL_WIZARD,
	Spellbook,
} from "../src/core/Spellbook.js";
import {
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

async function bootIwd2ActionBar() {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const path = gameFolder("Baldur's Gate II Enhanced Edition/");
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(path),
		compression: nodeCompression,
		config: { gamePath: path },
		logger: quiet,
	});
	await eng.loadCampaignTemplate();
	// Spellbook::InitializeSpellbook (Spellbook.cpp:42–55) sizes the book array from the game's
	// HAS_SPELLLIST feature; this boot is BG2:EE, so the eleven IWD2 books are opened here
	// before the party member is built (a real IWD2 boot does the same at game load).
	Spellbook.releaseMemory();
	Spellbook.initializeSpellbook((flag) => flag === GFFlags.HAS_SPELLLIST);
	const pc = eng.createPartyMember({ classId: 1, level: 5, name: "IWD2 CASTER" });
	eng.game.joinParty(pc);
	eng.game.selectActor(pc, true, 1);
	// no BG2-style memorization: every spell the row can show lives in an IWD2 book
	for (const book of pc.spellbook.spells) for (const slot of book) slot.memorizedSpells.length = 0;
	pc.spellbook.clearSpellInfo();

	let chu = null;
	for (const name of ["GUIW13", "GUIW10", "GUIW"]) {
		const bytes = eng.scheduler.getBytesSync(name, extToType("chu"));
		if (bytes) {
			chu = parseChu(bytes, name);
			break;
		}
	}
	assert.ok(chu, "the BG2:EE action-bar CHU resolves");
	const win = createWindowFromChu(
		chu,
		chu.windows.findIndex((w) => w.windowId === 3),
		{
			windowManager: new WindowManager(),
			getString: eng.getString,
			getFont: eng.cache.peekBamFont,
			getBackgroundSprite: eng.cache.peekMosSprite,
			getAnimationFactory: eng.cache.peekBamFactory,
		},
	);
	mergeIwd2Bar(win); // the IWD2 merged window: slots at 6–17, portrait controls 0–5
	const binding = bindActionsWindow(win, {
		gs: eng.guiScript,
		game: eng.game,
		// GemRB.GameType — the family flag the row's dispatch branches on (GameCheck.py:24–25)
		gameType: "iwd2",
		isEE: eng.isEE,
		getFont: eng.cache.peekBamFont,
		gc: eng.control,
		vars: eng.dictionary,
		getSpell: (ref) => eng.gameData.getSpell(ref, true),
		SetPlayerStat: (actor, stat, value) => eng.guiScript.SetPlayerStat?.(actor, stat, value),
		spellCast: (actor, type, spell) => eng.spellCast(actor, type, spell),
		UseItem: () => {},
		playSound: () => {},
	});
	return { eng, pc, win, binding };
}

/** Register one memorized spell in an IWD2 book (book index, not the mask — the CRE layout). */
function memorizeInBook(pc, bookIndex, resref, level = 0) {
	const book = pc.spellbook.spells[bookIndex];
	// Fill the pages below `level`: a direct `book[level] = …` write into an empty page array
	// leaves index 0 a hole, and `generateSpellInfo`'s `for…of` walk throws on one (upstream's
	// `spells[type]` is a vector, so a hole cannot exist there). Wave 19 W19-S3-01 changed which
	// books boot populates, which is what exposed the sparse write.
	for (let i = book.length; i < level; i++) {
		book[i] = {
			Type: bookIndex,
			Level: i,
			SlotCount: 0,
			SlotCountWithBonus: 0,
			knownSpells: [],
			memorizedSpells: [],
		};
	}
	book[level] = {
		Type: bookIndex,
		Level: level,
		SlotCount: 1,
		SlotCountWithBonus: 1,
		knownSpells: [],
		memorizedSpells: [{ SpellResRef: resref, Flags: 1 }],
	};
	pc.spellbook.clearSpellInfo();
}

const IWD2_BAR_OFFSET = 6; // ActionsWindow.py:22–24 — the merged portrait+action window

/** Slot i of the bar, wherever the game keeps it: on IWD2's merged window (0–5 are the
 * portrait controls) the twelve slots are ids 6–17, so a binder that forgets the offset
 * reads the portrait controls; every other game keeps them at 0–11. */
const slot = (win, i) => win.getControl(i + (win.iwd2BarOffset ?? 0));

/** Model the merged IWD2 window over a CHU window whose slots sit at 0–11: ids 6–17 answer
 * the twelve real buttons, 0–5 answer inert portrait controls, and the clock (62) and loot
 * button (63) pass straight through (ActionsWindow.py:124, :1323). */
function mergeIwd2Bar(win) {
	const inner = win.getControl.bind(win);
	const portrait = Array.from({ length: IWD2_BAR_OFFSET }, (_, id) => ({
		controlId: id,
		tooltip: "",
		text: "",
		state: 0,
		supportsAction: () => false,
		setText() {},
		setTooltip() {},
		setBorder() {},
		setVisible() {},
		getStateImage: () => 0,
	}));
	win.getControl = (id) =>
		id < IWD2_BAR_OFFSET
			? portrait[id]
			: id < IWD2_BAR_OFFSET + 12
				? inner(id - IWD2_BAR_OFFSET)
				: inner(id);
	win.iwd2BarOffset = IWD2_BAR_OFFSET;
	return win;
}

const tooltips = (win) => [...Array(12).keys()].map((i) => slot(win, i).tooltip);

test("W18-S6-02: UAW_SPELLS_DIRECT publishes 255 and lists the wizard's book 6", async () => {
	const { eng, pc, win, binding } = await bootIwd2ActionBar();
	const spell = eng.gameData.getSpell("SPWI112", true);
	memorizeInBook(pc, IE_IWD2_SPELL_WIZARD, "SPWI112");

	eng.dictionary.set("ActionLevel", UAW.SPELLS_DIRECT);
	binding.refresh();
	assert.equal(eng.dictionary.get("Type"), 255, "(1 << IE_IWD2_SPELL_INNATE) - 1");
	assert.ok(
		tooltips(win).includes(eng.getString(spell.SpellName)),
		`book 6 is inside the mask — got ${JSON.stringify(tooltips(win).slice(0, 3))}`,
	);
	// the old BG2 mask (books 0–2) could not have found it
	assert.equal(255 & (1 << IE_IWD2_SPELL_WIZARD), 64, "book 6 is bit 6");
});

test("W18-S6-02: the sorcerer's book 5 is aggregated by the same row", async () => {
	const { eng, pc, win, binding } = await bootIwd2ActionBar();
	const spell = eng.gameData.getSpell("SPWI112", true);
	memorizeInBook(pc, IE_IWD2_SPELL_SORCERER, "SPWI112");

	eng.dictionary.set("ActionLevel", UAW.SPELLS_DIRECT);
	binding.refresh();
	assert.equal(eng.dictionary.get("Type"), 255);
	assert.ok(tooltips(win).includes(eng.getString(spell.SpellName)), "book 5 is inside the mask");
	assert.equal(255 & (1 << IE_IWD2_SPELL_SORCERER), 32, "book 5 is bit 5");
});

test("W18-S6-02: UAW_INNATES is 1280 and UAW_QSPELLS 1535 on IWD2 (ActionsWindow.py:476–482,508–515)", async () => {
	const { eng, binding } = await bootIwd2ActionBar();

	eng.dictionary.set("ActionLevel", UAW.INNATES);
	binding.refresh();
	const innates = (1 << IE_IWD2_SPELL_INNATE) + (1 << IE_IWD2_SPELL_SHAPE);
	assert.equal(eng.dictionary.get("Type"), innates, "innate + shape");
	assert.equal(innates, 1280);

	eng.dictionary.set("ActionLevel", UAW.QSPELLS);
	binding.refresh();
	const qspells =
		(1 << IE_IWD2_SPELL_INNATE) - 1 + ((1 << IE_IWD2_SPELL_INNATE) + (1 << IE_IWD2_SPELL_SHAPE));
	assert.equal(eng.dictionary.get("Type"), qspells, "everything plus innates and shapes");
	assert.equal(qspells, 1535);

	eng.dictionary.set("ActionLevel", UAW.TWODASPELLS);
	binding.refresh();
	assert.equal(eng.dictionary.get("Type"), 255, "the 2da row shares the direct mask (:530–532)");
});

test("W18-S6-02: UAW_SPELLS opens the book chooser and skips it for a single book (:465–468)", async () => {
	const { eng, pc, win, binding } = await bootIwd2ActionBar();
	const spell = eng.gameData.getSpell("SPWI112", true);
	memorizeInBook(pc, IE_IWD2_SPELL_WIZARD, "SPWI112");

	// one usable book → SetupBookSelection switches to the direct list and draws the spells
	eng.dictionary.set("ActionLevel", UAW.SPELLS);
	binding.refresh();
	assert.equal(eng.dictionary.get("ActionLevel"), UAW.SPELLS_DIRECT, "one book: no chooser");
	assert.ok(tooltips(win).includes(eng.getString(spell.SpellName)));

	// two usable books → the chooser row replaces the spell list entirely
	memorizeInBook(pc, IE_IWD2_SPELL_BARD, "SPWI112", 1);
	eng.dictionary.set("ActionLevel", UAW.SPELLS);
	binding.refresh();
	assert.equal(eng.dictionary.get("ActionLevel"), UAW.SPELLS, "the chooser keeps its level");
	assert.ok(
		!tooltips(win).includes(eng.getString(spell.SpellName)),
		`the chooser replaces the spell list — got ${JSON.stringify(tooltips(win).slice(0, 3))}`,
	);
	// the book icons come from guibtact's ACT_BARD+… rows, which only an IWD2 install carries;
	// on this BG2:EE boot SetActionIcon refuses them, so the buttons stay art-less and inert
	// (GemRB defines no Action*SpellPressed for them either — ActionsWindow.py:296).
	assert.equal(
		slot(win, 0).supportsAction(ControlAction.Click),
		false,
		"inert book buttons, as upstream",
	);
});

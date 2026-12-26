// Wave 19 W19-S6-01 (with W19-S6-04/-05) — the action bar's four row families needed a
// setter, a song arm and a writer for `ModalFeatStat`.
//
// r2202 implemented the rows themselves (`UpdateActionsWindow`'s UAW_QSHAPES / UAW_QSONGS /
// UAW_SKILLS / UAW_MODALFEATS branches, ActionsWindow.py:458–547) but not one function that
// could reach them, so all four were dead on every game:
//
//	ActionQShapeRightPressed (which)   # :656–660   GemRB.SetVar ("QSpell", which); SetActionLevel (UAW_QSHAPES)
//	ActionQSongRightPressed (which)    # :666–675   only from inside UAW_QSONGS, else StartBarConfiguration
//	ActionShapeChangePressed ()        # :742–746   SetActionLevel (UAW_QSHAPES); TopIndex = 0
//	ActionBardSongRightPressed ()      # :767–777   SettingButtons and >1 song → UAW_QSONGS
//	ActionSkillsPressed ()             # :1013–1021
//	ActionSkillsRightPressed ()        # :1023–1029
//	StartBarConfiguration ()           # :910–916   IWD2 only ("if not GameCheck.IsIWD2 (): return # oops")
//
// and `SpellPressed` lost its opening arm (:1137–1140), so a song press fell through to
// `SpellCast (pc, 512, i)`. `setActionIcon` resolves handlers by *name*, so a missing key is a
// dead button, not a fallback.
//
// W19-S6-04 (-05) ride along: the modal-feat picker now anchors its buttons like every other
// icon row (Spellbook.py:433), and the spell row skips `SetSprites` on IWD2 (:331–332).
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { Button, ButtonFlags, ButtonState } from "../src/core/GUI/Button.js";
import { ControlAction } from "../src/core/GUI/Control.js";
import { WindowManager } from "../src/core/GUI/WindowManager.js";
import { ACT } from "../src/core/Scriptable/PCStatStruct.js";
// Table before the GUI modules: core/Table.js pulls 2DAImporter and the Scriptable tree,
// and that cycle only initializes in this order.
import { Table } from "../src/core/Table.js";
import {
	actionBardSongRightPressed,
	actionQShapeRightPressed,
	actionQSongRightPressed,
	actionShapeChangePressed,
	actionSkillsPressed,
	actionSkillsRightPressed,
	bindActionsWindow,
} from "../src/GUIScripts/ActionsWindow.js";
import { UAW } from "../src/includes/ie_action.js";

/** GemRB's unhardcoded iwd2/mdfeats.2da, verbatim: row 3 is Expertise, row 4 Power Attack. */
const MDFEATS = `2DA V1.0
*
		SPELL
ES_0      *
ES_1      *
ES_2      *
EXPERTISE SPIN276
POWERATK  SPIN275
ARTERIAL  SPIN277
HAMSTRING SPIN278
RAPIDSHOT SPIN279
`;

const SPELLS = {
	spin276: { SpellName: 39800, SpellbookIcon: "spwi101c", SpellResRef: "SPIN276" },
	spin275: { SpellName: 39801, SpellbookIcon: "spwi101c", SpellResRef: "SPIN275" },
	spin277: { SpellName: 39802, SpellbookIcon: "spwi101c", SpellResRef: "SPIN277" },
	spin101: { SpellName: 40000, SpellbookIcon: "spwi101c", SpellResRef: "SPIN101" },
};

/**
 * The smallest bar that can be drawn: a window with GUIBT_COUNT buttons, one selected PC whose
 * spellbook holds what the row under test needs, and a data source whose 2DAs are real `Table`s.
 * `sprites()` records every `SetSprites`/BAM lookup so the IWD2 guard is observable.
 */
function makeBar({
	isIWD1 = false,
	isIWD2 = false,
	known = {},
	stats = {},
	guibtact = false,
} = {}) {
	const manager = new WindowManager();
	const win = manager.createWindow(3, new Region(0, 0, 640, 160));
	// IWD2 merged the portrait and action windows: its twelve slots are control ids 6–17,
	// with the portrait controls at 0–5 (ActionsWindow.py:22–24, :42, :75–99). Every other
	// game keeps the slots at 0–11. `slot(win, i)` below resolves either shape.
	const barOffset = isIWD2 ? 6 : 0;
	if (isIWD2) {
		for (let i = 0; i < 6; i++) {
			const portrait = new Button(new Region(0, 0, 1, 1));
			portrait.controlId = i;
			win.addSubview(portrait);
		}
	}
	for (let i = 0; i < 12; i++) {
		const button = new Button(new Region(i * 20, 0, 18, 18));
		button.controlId = i + barOffset;
		win.addSubview(button);
	}
	win.iwd2BarOffset = barOffset;
	const vars = new Map();
	const bams = [];
	const casts = [];
	const effects = [];
	const tables = { MDFEATS: new Table(MDFEATS, "mdfeats") };
	// Opt-in synthetic guibtact.2da: row i's tooltip is strref 1000 + i, so a button's
	// tooltip names the ACT_* row SetActionIcon drew (GUIScript.cpp:10569–10582).
	if (guibtact) {
		const rows = Array.from({ length: 110 }, (_, i) => `ROW${i} 0 0 0 0 ${1000 + i} guibtact`);
		tables.GUIBTACT = new Table(
			`2DA V1.0\n-1\nENABLED PRESSED SELECTED DISABLED TOOLTIP RESREF\n${rows.join("\n")}\n`,
			"guibtact",
		);
	}
	const gameData = {
		loadTable: (name) => tables[String(name).toUpperCase()] ?? null,
		getSpell: (ref) => SPELLS[String(ref).toLowerCase()] ?? null,
		getFactoryResource: (ref) => {
			bams.push(String(ref).toUpperCase());
			return guibtact ? { getFrame: () => null } : null;
		},
		getBAMSprite: () => null,
		// SetBAM's GetSprite (GUIClasses.py:343–344): the IWD2 quick-item arm reaches it (CHU-77).
		getAnySprite: () => null,
		checkSpecialSpell: () => 0,
	};
	// A real enough spellbook: memorized copies under the book the row asks for, and the
	// one spellinfo row GetUsableMemorizedSpells needs (Spellbook.py:32–73).
	const spells = Array.from({ length: 16 }, () =>
		Array.from({ length: 20 }, () => ({ memorizedSpells: [] })),
	);
	const books = {};
	for (const [book, resref] of Object.entries(known)) {
		spells[Number(book)][0].memorizedSpells.push({ Flags: 1, SpellResRef: resref });
		books[Number(book)] = resref;
	}
	const spellbook = {
		spells,
		findSpellInfoByName: () => ({ index: 1 }),
		getSpellInfo: (type, index) => ({ spellName: "SPIN276", Target: 0 }),
		getSpellInfoSize: () => 1,
		getKnownSpellsCount: (type, lvl) => (lvl === 0 && books[type] ? 1 : 0),
		getKnownSpell: (type, lvl) => (lvl === 0 && books[type] ? { SpellResRef: books[type] } : null),
		getMemorizableSpellsCount: () => 0,
	};
	const pc = {
		Modal: { State: 0 },
		InParty: 1,
		spellbook,
		inventory: {
			isSlotEmpty: () => true,
			getEquippedSlot: () => 0,
			getEquipmentInfo: () => 0,
			getSlotItem: () => null,
			getEquipped: () => 0,
			getMagicSlot: () => 0,
			cacheAllWeaponInfo: () => {},
		},
		PCStats: {
			QuickSpellBookType: new Array(9).fill(0),
			QuickSpells: new Array(9).fill(""),
			// PCStatsStruct's own quick-item arrays (PCStatStruct.js), read by the IWD2
			// quick-item arm (CHU-77).
			QuickItemSlots: new Array(5).fill(0xffff),
			QuickItemHeaders: new Array(5).fill(0xffff),
			QuickWeaponSlots: new Array(8).fill(0xffff),
			QuickWeaponHeaders: new Array(8).fill(0xffff),
			ExtraSettings: new Array(16).fill(0),
			// PCStatsStruct.QSlots (PCStatStruct.js:140) — SaveActionButton writes it (CHU-91).
			QSlots: new Array(12).fill(0xff),
		},
		setModal: (state) => {
			pc.Modal.State = state;
		},
		applyExtraSettings: () => {},
		getStat: (stat) => stats[stat] ?? 0,
		getBase: () => 0,
		getClassLevel: (which) => (which === 4 ? 1 : 0), // a bard
		getName: () => "BARD",
		getActionButtonRow: (row) => row.fill(ACT.NONE),
		fxqueue: {
			// ApplyEffect creates the effect, fills its resrefs, then hands it to
			// core->ApplyEffect (GUIScript.cpp:11811–11825) — recorded there.
			createEffect: (ref, p1, p2, timing) => ({
				name: ref.name,
				Parameter1: p1,
				Parameter2: p2,
				TimingMode: timing,
			}),
		},
		services: {},
	};
	pc.services.applyEffect = (fx) => effects.push(fx);
	const game = {
		selected: [pc],
		getFirstSelectedPC: () => pc,
		formations: [0, 1, 2, 3, 4],
		whichFormation: 0,
	};
	const gs = {
		gameData,
		getString: (ref) => `[${ref}]`,
		getVar: (name) => vars.get(name),
		setVar: (name, value) => vars.set(name, value),
		spellCast: (...args) => casts.push(args),
	};
	const svc = {
		gs,
		game,
		vars,
		// GameCheck.py:24–28 — IsIWD1/IsIWD2 are `gameType` comparisons, not booleans.
		gameType: isIWD2 ? "iwd2" : isIWD1 ? "iwd" : "bg2",
		isIWD1,
		isIWD2,
		isEE: false,
		getFont: () => null,
		gc: { getTargetMode: () => 0, setTargetMode: () => {}, targetTypes: 0 },
		spellCast: (...args) => casts.push(args),
		getSpell: (ref) => gameData.getSpell(ref),
		UseItem: () => {},
		playSound: () => {},
		getString: (ref) => `[${ref}]`,
		// GemRB.GetCombatDetails (GUIScript.cpp:12089–12179): the picker's level cap. A facade
		// member, as on the live svc; the live `gs` has none (CHU-90).
		GetCombatDetails: () => ({ ToHitStats: { Base: 5 } }),
	};
	const binding = bindActionsWindow(win, svc);
	binding.refresh(); // the selection-change reset runs once, before any handler
	return { win, vars, binding, bams, casts, effects, pc };
}

const level = (vars) => vars.get("ActionLevel");

/** Slot i of the bar: IWD2's merged window puts the twelve slots at ids 6–17, every other
 * game at 0–11 (ActionsWindow.py:22–24). Control-id assertions (clock 62, loot 63) stay raw. */
const slot = (bar, i) => bar.win.getControl(i + (bar.win.iwd2BarOffset ?? 0));

test("ShapeChange opens the shape row and its right-press setters publish QSpell (ActionsWindow.py:742–746,656–660)", () => {
	const bar = makeBar({ isIWD2: true, known: { 10: "spin101" } });
	actionShapeChangePressed();
	assert.equal(level(bar.vars), UAW.QSHAPES, "SetActionLevel (UAW_QSHAPES)");
	assert.equal(bar.vars.get("TopIndex"), 0, "TopIndex = 0");
	actionQShapeRightPressed(2);
	assert.equal(bar.vars.get("QSpell"), 2, "QSpell = which");
	assert.equal(bar.vars.get("TopIndex"), 0);
	assert.equal(level(bar.vars), UAW.QSHAPES);
});

test("Skills enters the skills row, and its right-press only re-opens it in configuration mode (ActionsWindow.py:1013–1029)", () => {
	const bar = makeBar({ isIWD2: true });
	actionSkillsPressed();
	assert.equal(level(bar.vars), UAW.SKILLS);
	assert.equal(bar.vars.get("TopIndex"), 0);
	assert.equal(actionSkillsRightPressed(), true, "StartBarConfiguration configures on IWD2");
	assert.equal(level(bar.vars), UAW.CONFIGUREBAR, ":1028 — `else StartBarConfiguration ()`");
	// and on every other game StartBarConfiguration refuses (:911–912), so nothing moves
	const bg2 = makeBar({ isIWD2: false });
	actionSkillsPressed();
	assert.equal(actionSkillsRightPressed(), false);
	assert.equal(level(bg2.vars), UAW.SKILLS, "not in configuration mode, and no bar to configure");
});

test("the song row's right-press needs the song row; elsewhere it starts the configuration (ActionsWindow.py:666–675)", () => {
	const bar = makeBar({ isIWD2: true, known: { 9: "spin101" } });
	// not in UAW_QSONGS: StartBarConfiguration → UAW_CONFIGUREBAR on IWD2, nothing elsewhere
	actionQSongRightPressed(4);
	assert.equal(level(bar.vars), UAW.CONFIGUREBAR);
	assert.equal(bar.vars.get("QSpell"), undefined, "the guard returns before QSpell is written");
	// in UAW_QSONGS the same press publishes the slot
	bar.vars.set("ActionLevel", UAW.QSONGS);
	actionQSongRightPressed(4);
	assert.equal(bar.vars.get("QSpell"), 4);
	assert.equal(level(bar.vars), UAW.QSONGS);
});

test("BardSongRightPressed shows the song row only in configuration mode with two songs (ActionsWindow.py:767–777)", () => {
	const oneSong = makeBar({ isIWD2: true, known: { 9: "spin101" } });
	oneSong.vars.set("SettingButtons", 1);
	actionBardSongRightPressed();
	assert.equal(level(oneSong.vars), UAW.CONFIGUREBAR, "one song: configure the bar instead");

	// a second copy of the same song is a second *known* resref row only once; GetKnownSpells
	// dedupes, so the count comes from the memorized list's distinct resrefs
	const twoSongs = makeBar({ isIWD2: true, known: { 9: "spin101" } });
	twoSongs.pc.spellbook.getKnownSpellsCount = (type, lvl) => (type === 9 && lvl === 0 ? 2 : 0);
	twoSongs.pc.spellbook.getKnownSpell = (type, lvl, i) =>
		type === 9 && lvl === 0 ? { SpellResRef: i === 0 ? "spin101" : "spin276" } : null;
	twoSongs.vars.set("SettingButtons", 1);
	actionBardSongRightPressed();
	assert.equal(level(twoSongs.vars), UAW.QSONGS);
	assert.equal(twoSongs.vars.get("TopIndex"), 0);
});

test("the spell row skips SetSprites on IWD2 and sets it elsewhere (Spellbook.py:330–334)", () => {
	// IWD2's innate book is index 8 (IE_IWD2_SPELL_INNATE), BG2's is 2 (IE_SPELL_TYPE_INNATE)
	const iwd2 = makeBar({ isIWD2: true, known: { 8: "spin101" } });
	iwd2.bams.length = 0; // the standard row's own sprites are not this pin's subject
	iwd2.vars.set("ActionLevel", UAW.INNATES);
	iwd2.binding.refresh();
	assert.equal(
		slot(iwd2, 0).supportsAction(ControlAction.Click),
		true,
		"the innate row drew (otherwise this case proves nothing)",
	);
	assert.equal(iwd2.bams.includes("GUIBTBUT"), false, "IWD2 keeps the CHU's own button frames");

	const bg2 = makeBar({ isIWD2: false, known: { 2: "spin101" } });
	bg2.bams.length = 0;
	bg2.vars.set("ActionLevel", UAW.INNATES);
	bg2.binding.refresh();
	assert.equal(bg2.bams.includes("GUIBTBUT"), true, "every other game sets the sprites");
});

test("the modal-feat picker anchors its buttons like every other icon row (Spellbook.py:433)", () => {
	const bar = makeBar({ isIWD2: true });
	// the only writer of ModalFeatStat is HandleModalFeatButton; with it the picker
	// resolves row 3 of mdfeats (EXPERTISE) instead of a negative one
	bar.vars.set("ModalFeatStat", 0x1000 + 3);
	bar.vars.set("ActionLevel", UAW.MODALFEATS);
	bar.binding.refresh();
	for (let i = 0; i <= 5; i++) {
		const button = slot(bar, i);
		assert.equal((button.flags & ButtonFlags.ANCHOR) !== 0, true, `button ${i}: ALIGN_ANCHOR`);
		assert.deepEqual(button.anchor, { x: 4, y: 4 }, `button ${i}: the bottom-right inset`);
	}
	assert.equal(
		slot(bar, 3).supportsAction(ControlAction.Click),
		true,
		"a level button is pressable",
	);
	assert.equal(slot(bar, 6).state, ButtonState.DISABLED, "past the cap");
});

test("a song press never reaches SpellCast; it selects the song and toggles the battle song (ActionsWindow.py:1137–1140)", () => {
	const bar = makeBar({ isIWD2: true, known: { 9: "spin101" } });
	bar.vars.set("ActionLevel", UAW.QSONGS);
	bar.vars.set("Type", 1 << 9);
	bar.binding.refresh();
	// the song row's single button carries SpellIndex = index + 1000 * (1 << 9)
	const button = slot(bar, 0);
	button.performAction(ControlAction.Click);
	assert.deepEqual(
		bar.casts.filter(([, type]) => type === 1 << 9),
		[],
		"SpellCast (pc, 512, i) is what the missing song arm produced",
	);
	const applied = bar.effects.filter((fx) => fx.name === "ChangeBardSong");
	assert.equal(applied.length, 1, "SelectBardSong applies ChangeBardSong");
	assert.equal(applied[0].Parameter2, 0, "idx = which % ((1 << songType) * 100)");
	assert.equal(applied[0].Resource, "spin101", "the known song's resref");
});

test("the innates row writes ModalFeatStat — the picker's only writer (Spellbook.py:365,396–398)", () => {
	const bar = makeBar({ isIWD2: true, known: { 8: "spin276" } }); // SPIN276 = mdfeats EXPERTISE
	assert.equal(
		bar.vars.get("ModalFeatStat"),
		undefined,
		"nothing writes it before the row is drawn",
	);
	bar.vars.set("ActionLevel", UAW.INNATES);
	bar.binding.refresh();
	assert.equal(bar.vars.get("ModalFeatStat"), 0x1000 + 3, "modalFeat | EXTRASETTINGS");
	// the feat button is an ordinary spell button until the decoration takes it over
	const button = slot(bar, 0);
	assert.equal(button.supportsAction(ControlAction.Click), true);
	assert.equal(button.supportsAction(ControlAction.RightClick), false, ":362 OnRightPress (None)");
	button.performAction(ControlAction.Click); // onPress2 (:396–398)
	assert.equal(level(bar.vars), UAW.MODALFEATS, "SetActionLevel (UAW_MODALFEATS)");
	// and the picker it opens resolves that same stat: mdfeats row 3 → SPIN276
	const pickerButton = slot(bar, 0);
	assert.equal((pickerButton.flags & ButtonFlags.ANCHOR) !== 0, true, "the feat row drew");
	assert.equal(pickerButton.tooltip.startsWith("[39800]"), true, "SPIN276's SpellName StrRef");
});

test("an unlevelled feat still toggles itself and casts, and writes no ModalFeatStat (Spellbook.py:366–374)", () => {
	const bar = makeBar({ isIWD2: true, known: { 8: "spin277" } }); // ARTERIAL, row 5
	bar.vars.set("ActionLevel", UAW.INNATES);
	bar.binding.refresh();
	assert.equal(bar.vars.get("ModalFeatStat"), undefined, "only Expertise/Power Attack publish it");
	assert.equal(slot(bar, 0).supportsAction(ControlAction.Click), true, "the feat drew");
	slot(bar, 0).performAction(ControlAction.Click);
	assert.equal(bar.pc.PCStats.ExtraSettings[5], 1, "SetPlayerStat (actor, featStat, 1)");
	assert.equal(
		bar.casts.some(([, type, index]) => type === 1 << 8 && index === 0),
		true,
		"ActionsWindow.SpellPressed () casts the feat as the innate it is",
	);
	assert.equal(level(bar.vars), UAW.STANDARD, "SpellPressed leaves the row at standard");
});

test("switching an unlevelled feat off still runs SpellPressed (Spellbook.py:366–373)", () => {
	const bar = makeBar({ isIWD2: true, known: { 8: "spin277" } }); // ARTERIAL, row 5
	bar.pc.PCStats.ExtraSettings[5] = 1; // the feat is already on
	bar.vars.set("ActionLevel", UAW.INNATES);
	bar.binding.refresh();
	assert.equal(slot(bar, 0).state, ButtonState.SELECTED, ":376–381 marks it selected");
	slot(bar, 0).performAction(ControlAction.Click);
	assert.equal(bar.pc.PCStats.ExtraSettings[5], 0, "SetPlayerStat (actor, featStat, 0)");
	// upstream's onPress has no early return: SpellPressed follows the if/elif either way
	assert.equal(
		bar.casts.some(([, type, index]) => type === 1 << 8 && index === 0),
		true,
		"the off press casts the feat too",
	);
});

test("CHU-79: IWD2's nine-wide rows, book buttons and configure-bar right-presses have handlers (ActionsWindow.py:569–1072)", async () => {
	const AW = await import("../src/GUIScripts/ActionsWindow.js");
	// A druid spell memorized, so the book row has something to show (an empty book bails
	// back to the standard row, Spellbook.py:229–234).
	const bar = makeBar({ isIWD2: true, known: { 2: "spin101" } });
	// QSpec presses cast like QSpell (:636–637); slot 6 did not exist before.
	AW.actionQSpecPressed(6);
	assert.deepEqual(bar.casts.at(-1).slice(1), [-2, 6], "SpellCast(pc, -2, which)");
	// IWD2's right-presses configure the bar (:603–611, :639–646, :830, :919, :894).
	for (const press of [
		() => AW.actionQSpellRightPressed(5),
		() => AW.actionQSpecRightPressed(2),
		() => AW.actionStealthRightPressed(),
		() => AW.actionCastRightPressed(),
	]) {
		// Leaving configuration mode clears SettingButtons too (the row's own law).
		bar.vars.set("ActionLevel", UAW.STANDARD);
		bar.vars.set("SettingButtons", 0);
		press();
		assert.equal(level(bar.vars), UAW.CONFIGUREBAR);
	}
	bar.vars.set("ActionLevel", UAW.STANDARD);
	bar.vars.set("SettingButtons", 0);
	AW.actionQWeaponRightPressed(1);
	assert.equal(level(bar.vars), UAW.WEAPONSETS, "IWD2 shows the weapon sets (:569–573)");
	// A book button opens that book (:1034–1047).
	AW.typeSpellPressed("Druid");
	assert.equal(level(bar.vars), UAW.BOOK);
	assert.equal(bar.vars.get("Type"), 1 << 2, "IE_IWD2_SPELL_DRUID");
	// Innate's right-press opens the innates outside the standard row (:1002–1011); the
	// fake has no innates, so the row then bails to standard (Spellbook.py:229–234).
	bar.vars.set("QSpell", 7);
	AW.actionInnateRightPressed();
	assert.equal(bar.vars.get("QSpell"), null, "QSpell = None");

	// BG2: the quick-spec right-press picks a slot instead (:642–646).
	const bg2 = makeBar({ isIWD2: false });
	AW.actionQSpecRightPressed(3);
	assert.equal(bg2.vars.get("QSpell"), 3);
	assert.notEqual(level(bg2.vars), UAW.CONFIGUREBAR, "no bar configuration off IWD2");
});

test("CHU-80: only BG2 gives controlled creatures the summons row; others get the group row led by Defend (ActionsWindow.py:72–79,446–455)", () => {
	const tip = (bar, i) => slot(bar, i).tooltip;
	// EA 5 (CONTROLLED, ie_stats.py:15) — a charmed creature, below CONTROLLABLE (15).
	const charmed = { [IE.IE_EA]: 5 };
	// BG2: UAW_BG2SUMMONS — slot 1 is Attack (:487–503); the port's CONTROLLABLE
	// threshold drew the class row (all ACT_NONE here) instead.
	const bg2 = makeBar({ guibtact: true, stats: charmed });
	assert.equal(tip(bg2, 1), `[${1000 + ACT.ATTACK}]`, "summons row");
	// IWD2: "all but bg2 summons all use the group actionbar!" — Defend, Attack, Stop.
	const iwd2 = makeBar({ isIWD2: true, guibtact: true, stats: charmed });
	assert.equal(tip(iwd2, 0), `[${1000 + ACT.DEFEND}]`, "GroupControls leads with Defend off BG2");
	assert.equal(tip(iwd2, 2), `[${1000 + ACT.STOP}]`);
	// An uncontrolled IWD2 PC keeps its class row.
	const pc = makeBar({ isIWD2: true, guibtact: true });
	assert.notEqual(tip(pc, 0), `[${1000 + ACT.DEFEND}]`);
});

test("CHU-91: Wilderness reveals tracks, or saves the button while configuring (ActionsWindow.py:861–870)", async () => {
	const AW = await import("../src/GUIScripts/ActionsWindow.js");
	const bar = makeBar({ isIWD2: true });
	bar.vars.set("ActionLevel", UAW.SKILLS);
	AW.actionWildernessPressed();
	assert.deepEqual(
		bar.effects.map((fx) => [fx.name, fx.Parameter1, fx.Parameter2]),
		[["Reveal:Tracks", 0, 0]],
		":867 ApplyEffect (pc, 'Reveal:Tracks', 0, 0)",
	);
	assert.equal(level(bar.vars), UAW.STANDARD, ":868 back to the standard row");
	// :861–863 — in configuration mode the press stores the button instead of acting.
	// SaveActionButton maps the slot through the real Actor table (Actor.cpp:9100–9130).
	const { Actor } = await import("../src/core/Scriptable/Actor.js");
	bar.pc.gemrb2IWD2Qslot = Actor.prototype.gemrb2IWD2Qslot;
	bar.vars.set("SettingButtons", 1);
	AW.actionWildernessPressed();
	assert.equal(bar.effects.length, 1, "no second effect while configuring");
	assert.ok(bar.pc.PCStats.QSlots.includes(ACT.WILDERNESS), "the button was saved to a slot");
});

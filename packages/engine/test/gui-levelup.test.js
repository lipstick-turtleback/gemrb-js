// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { Button, ButtonFlags, ButtonState } from "../src/core/GUI/Button.js";
import { ControlAction } from "../src/core/GUI/Control.js";
import { Label } from "../src/core/GUI/Label.js";
import { ScrollBar } from "../src/core/GUI/ScrollBar.js";
import { TextArea } from "../src/core/GUI/TextArea.js";
import { Font } from "../src/core/GUI/TextSystem/Font.js";
import { Window } from "../src/core/GUI/Window.js";
import { Region } from "../src/core/Region.js";
import { CREKnownSpell, IE_SPELL_TYPE_PRIEST, Spellbook } from "../src/core/Spellbook.js";
import { Table } from "../src/core/Table.js";
import { loadCommonTables, resetCommonTables } from "../src/GUIScripts/CommonTables.js";
import { getLevelUpNews, openLevelUpWindow } from "../src/GUIScripts/LevelUp.js";
import {
	LUSKILLS_TYPE_CHARGEN,
	LUSKILLS_TYPE_LEVELUP,
	setupSkillsWindow,
} from "../src/GUIScripts/LUSkillsSelection.js";
import { IE } from "../src/includes/ie_stats.js";

test("Level Up uses cleric slots and learns both divine lists in either class order", async (t) => {
	resetCommonTables();
	t.after(resetCommonTables);
	const tables = new Map([
		[
			"clskills",
			new Table(
				"2DA V1.0\n*\nMAGESPELL CLERICSPELL DRUIDSPELL\nCLERIC * MXSPLPRS *\nRANGER * * MXSPLRAN",
			),
		],
		["mxsplprs", new Table("2DA V1.0\n0\n1 2\n1 1 0\n2 2 1")],
		["mxsplran", new Table("2DA V1.0\n0\n1 2\n1 1 0\n2 1 0")],
		["spells", new Table("2DA V1.0\n0\n1 2\nPRIEST 3 1")],
		["aligns", new Table("2DA V1.0\n0\nA B C VAL D USABILITY\nNEUTRAL 0 0 0 0x22 0 0x10")],
	]);
	const loadTable = (ref) => tables.get(ref.toLowerCase());
	loadCommonTables({ loadTable, hasResource: (ref) => Boolean(loadTable(ref)) });
	const spellResources = new Map([
		["SPPR101", { PriestType: 0x8000, ExclusionSchool: 0 }],
		["SPPR102", { PriestType: 0x4000, ExclusionSchool: 0 }],
		["SPPR103", { PriestType: 0, ExclusionSchool: 0x10 }],
		["SPPR201", { PriestType: 0x4000, ExclusionSchool: 0 }],
	]);
	const names = ["CLERIC", "RANGER"];
	for (const order of [names, [...names].reverse()]) {
		const book = new Spellbook();
		const pc = {
			spellbook: book,
			getStat: (stat) => (stat === IE.IE_ALIGNMENT ? 0x22 : 0),
			learnSpell(ref) {
				book.addKnownSpell(new CREKnownSpell(ref, Number(ref[4]) - 1, IE_SPELL_TYPE_PRIEST));
			},
		};
		const window = new Window(new Region(0, 0, 200, 100));
		const done = new Button(new Region(0, 0, 40, 15));
		done.controlId = 0;
		window.addSubview(done);
		await openLevelUpWindow(pc, {
			gameType: "bg2ee",
			gameData: { loadTable },
			getString: String,
			getSpell: (ref) => spellResources.get(ref),
			loadWindow: () => window,
			levelUp: () => ({ classes: order.map((name) => ({ name, level: 1, newLevel: 2 })) }),
		});
		assert.equal(done.performAction(ControlAction.Click), true);
		assert.equal(book.getMemorizableSpellsCount(IE_SPELL_TYPE_PRIEST, 0), 2);
		assert.equal(book.getMemorizableSpellsCount(IE_SPELL_TYPE_PRIEST, 1), 1);
		assert.equal(book.getKnownSpellsCount(IE_SPELL_TYPE_PRIEST, 0), 2);
		assert.equal(book.knowSpell("SPPR101", IE_SPELL_TYPE_PRIEST, 0), true);
		assert.equal(book.knowSpell("SPPR102", IE_SPELL_TYPE_PRIEST, 0), true);
		assert.equal(book.knowSpell("SPPR103", IE_SPELL_TYPE_PRIEST, 0), false);
		assert.equal(book.knowSpell("SPPR201", IE_SPELL_TYPE_PRIEST, 1), true);
	}
});

test("Level Up uses the fallback class's point budget and edits the bound sparse skill", (t) => {
	resetCommonTables();
	t.after(resetCommonTables);
	const tables = new Map([
		["classes", new Table("2DA V1.0\n*\nMULTI MC_WAS_ID\nTHIEF 0 64")],
		["clastext", new Table("2DA V1.0\n*\nCLASSID\nTHIEF 4")],
		["clskills", new Table("2DA V1.0\n*\nTHIEFSKILL\nTHIEF thiefskl")],
		["kitlist", new Table("2DA V1.0\n*\nROWNAME\n0 NONE\n1 UNLISTED")],
		[
			"thiefscl",
			new Table(
				"2DA V1.0\n0\nTHIEF\nPICK_POCKETS 0\nOPEN_LOCKS 0x1\nFIND_TRAPS 0\nMOVE_SILENTLY 1",
			),
		],
		["thiefskl", new Table("2DA V1.0\n0\nSTART_POINTS LEVEL_POINTS\nTHIEF 5 2\nUNLISTED 90 30")],
		[
			"skills",
			new Table(
				`2DA V1.0\n-1\nID CAP_REF DESC_REF THIEF\nPICK_POCKETS ${IE.IE_PICKPOCKET} 10 20 1\nOPEN_LOCKS ${IE.IE_LOCKPICKING} 11 21 1\nFIND_TRAPS ${IE.IE_TRAPS} 12 22 1\nMOVE_SILENTLY ${IE.IE_STEALTH} 13 23 0`,
			),
		],
	]);
	const loadTable = (name) => tables.get(name);
	loadCommonTables({ loadTable, hasResource: (name) => tables.has(name) });
	const frame = new Region(0, 0, 320, 200);
	const window = new Window(frame);
	const add = (id, control, parent = window) => {
		control.controlId = id;
		parent.addSubview(control);
		return control;
	};
	for (let row = 0; row < 4; row++) {
		add(17 + row * 2, new Button(frame));
		add(18 + row * 2, new Button(frame));
		add(0x10000020 + row, new Label(frame));
		add(0x1000002b + row, new Label(frame));
	}
	add(0x10000025, new Label(frame));
	const hint = add(110, new Label(frame));
	const stat = (id) =>
		({ [IE.IE_CLASS]: 4, [IE.IE_KIT]: 0x4001, [IE.IE_LOCKPICKING]: 41 })[id] ?? 0;
	const saved = new Map();
	const pc = {
		getStat: stat,
		getBase: (id) => stat(id) - (id === IE.IE_LOCKPICKING ? 6 : 0),
		setBase: (id, value) => saved.set(id, value),
	};
	const skills = setupSkillsWindow(pc, LUSKILLS_TYPE_LEVELUP, window, () => {}, [0], [2], {
		gameType: "bg2ee",
		getString: (ref) => `String ${ref}`,
		gameData: { loadTable },
	});
	assert.deepEqual(skills.indices, [1, 3]);
	assert.equal(skills.pointsLeft, 7);
	assert.equal(window.getControl(0x10000020).text, "String 11");
	assert.equal(window.getControl(0x10000021).text, "String 13");
	assert.equal(
		window.getControl(19).state,
		ButtonState.DISABLED,
		"skills table can disable a displayed skill",
	);
	assert.equal(window.getControl(21).flags & ButtonFlags.NO_IMAGE, ButtonFlags.NO_IMAGE);
	assert.equal(window.getControl(17).performAction(ControlAction.Click), true);
	assert.equal(hint.text, "String 21");
	assert.equal(skills.pointsLeft, 6);
	assert.equal(window.getControl(0x1000002b).text, "42");
	skills.save();
	assert.deepEqual([...saved], [[IE.IE_LOCKPICKING, 36]]);

	for (const [gameType, sum, name, hiddenPair] of [
		["bg2", 5, 6, 15],
		["bg2ee", 7, 8, 27],
	]) {
		const chargen = new Window(frame);
		const scrollbar = add(26, new ScrollBar(frame), chargen);
		const press = add(21, new Button(frame), chargen);
		const plus = add(11, new Button(frame), chargen);
		const unusedPlus = add(hiddenPair, new Button(frame), chargen);
		const hint = add(19, new Label(frame), chargen);
		const sumLabel = add(0x10000000 + sum, new Label(frame), chargen);
		const firstLabel = add(0x10000000 + name, new Label(frame), chargen);
		const pointsLabel = add(0x10000001, new Label(frame), chargen);
		setupSkillsWindow(pc, LUSKILLS_TYPE_CHARGEN, chargen, () => {}, [0], [1], {
			gameType,
			getString: (ref) => `String ${ref}`,
			gameData: { loadTable },
		});
		assert.equal(chargen.getEventProxy(), scrollbar);
		assert.equal(hint.text, "String 17248");
		assert.equal(sumLabel.text, "5");
		assert.equal(firstLabel.text, "String 11");
		assert.equal(unusedPlus.flags & ButtonFlags.NO_IMAGE, ButtonFlags.NO_IMAGE);
		assert.equal(press.performAction(ControlAction.Click), true);
		assert.equal(hint.text, "String 21");
		assert.equal(plus.performAction(ControlAction.Click), true);
		assert.equal(sumLabel.text, "4");
		assert.equal(pointsLabel.text, "42");
	}

	const pst = new Window(frame);
	const minus = add(16, new Button(frame), pst);
	const plus = add(17, new Button(frame), pst);
	const font = new Font(null, 10, 8);
	font.createGlyphForCharSprite(65, { Frame: { w: 1, h: 8, y: 8 } });
	const pstSkills = setupSkillsWindow(pc, LUSKILLS_TYPE_LEVELUP, pst, () => {}, [1], [2], {
		gameType: "pst",
		getString: () => "A",
		getFont(ref) {
			assert.equal(ref, "FONTDLG");
			return font;
		},
		gameData: { loadTable },
	});
	const dummyHint = pst.getControl(45);
	assert.ok(dummyHint instanceof TextArea);
	assert.deepEqual(
		[dummyHint.frame.x, dummyHint.frame.y, dummyHint.frame.w, dummyHint.frame.h],
		[1, 1, 1, 1],
	);
	assert.equal(plus.performAction(ControlAction.Click), true);
	assert.equal(pstSkills.pointsLeft, 1);
	assert.equal(dummyHint.text, "A");
	assert.equal(minus.performAction(ControlAction.Click), true);
	assert.equal(pstSkills.pointsLeft, 2);
});

test("GetLevelUpNews reports HP, save, THAC0 and lore improvements", () => {
	const stats = { [IE.IE_MAXHITPOINTS]: 20, [IE.IE_TOHIT]: 18, [IE.IE_LORE]: 10 };
	for (let i = 0; i < 5; i++) stats[IE.IE_SAVEVSDEATH + i] = 12 - i;
	const pc = { getStat: (s) => stats[s] ?? 0 };
	const old = { hp: 12, thaco: 20, lore: 4, saves: [13, 12, 11, 10, 9] };
	const getString = (ref) => `[${ref}]`;
	const news = getLevelUpNews(pc, old, getString);
	assert.ok(news.startsWith("[5259]"), "header");
	assert.ok(news.includes("[5293]: 8"), "HP gain 20-12");
	assert.ok(news.includes("[5305]: 2"), "THAC0 reduced 20-18");
	assert.ok(news.includes("[5377]: 6"), "lore gain 10-4");
	assert.ok(news.includes("[5277]: 1"), "death save improved 13-12");
	const withProfs = getLevelUpNews(pc, old, getString, 2);
	assert.ok(withProfs.includes("[5271]: 2"), "proficiency points line");
});

test("GetLevelUpNews omits unchanged stats", () => {
	const stats = { [IE.IE_MAXHITPOINTS]: 12, [IE.IE_TOHIT]: 20, [IE.IE_LORE]: 4 };
	for (let i = 0; i < 5; i++) stats[IE.IE_SAVEVSDEATH + i] = 13 - i;
	const pc = { getStat: (s) => stats[s] ?? 0 };
	const old = { hp: 12, thaco: 20, lore: 4, saves: [13, 12, 11, 10, 9] };
	const news = getLevelUpNews(pc, old, (ref) => `[${ref}]`);
	assert.ok(!news.includes("[5293]"), "no HP line when unchanged");
	assert.ok(!news.includes("[5305]"), "no THAC0 line when unchanged");
	assert.ok(!news.includes("[5277]"), "no save line when unchanged");
});

for (const [edition, install, env] of [
	["classic", "bg2-demo/game", "GRB_TEST_DATA"],
	["EE", "Baldur's Gate II Enhanced Edition", "GRB_TEST_EE"],
]) {
	test(`BG2 ${edition} LevelUp window applies the level-up and shows news`, {
		skip: process.env[env] !== "1" && `set ${env}=1 to use local game data`,
	}, async () => {
		const { bootEngine, createWindowFromChu, extToType, parseChu, WindowManager } = await import(
			"@grb/engine"
		);
		const { openLevelUpWindow } = await import("../src/GUIScripts/LevelUp.js");
		const { NodeFilesystem } = await import("@grb/platform-node/filesystem");
		const { nodeCompression } = await import("@grb/platform-node/compression");
		const path = decodeURIComponent(
			new URL(`../../../_blobs_/${install}/`, import.meta.url).pathname,
		);
		const quiet = {
			warning() {},
			debug() {},
			message() {},
			error() {},
			once() {},
			getLevel: () => 0,
		};
		const eng = await bootEngine({
			filesystem: new NodeFilesystem(path),
			compression: nodeCompression,
			config: { gamePath: path },
			logger: quiet,
		});
		await eng.loadCampaignTemplate();
		// level 5 -> 6 crosses the fighter prof rate, so SetupProfsWindow gets a point
		const pc = eng.createPartyMember({ classId: 2, level: 5, name: "FIGHTER" });
		pc.setBase(IE.IE_XP, 32000);
		assert.equal(eng.canLevelUp(pc).can, true, "fighter can level up");
		const chu = parseChu(eng.scheduler.getBytesSync("GUIREC", extToType("chu")), "GUIREC");
		const manager = new WindowManager();
		const loadWindow = (id) =>
			createWindowFromChu(
				chu,
				chu.windows.findIndex((w) => w.windowId === id),
				{
					windowManager: manager,
					getString: eng.getString,
					getFont: eng.cache.peekBamFont,
					getBackgroundSprite: eng.cache.peekMosSprite,
					getAnimationFactory: eng.cache.peekBamFactory,
				},
			);
		await openLevelUpWindow(pc, {
			loadWindow,
			getString: eng.getString,
			gameData: eng.gameData,
			gameType: eng.gameType,
			levelUp: (a) => eng.levelUp(a),
		});
		const lu = manager.modalWindow();
		assert.equal(lu.windowId, 3, "LevelUp window opens modally");
		assert.ok(pc.getStat(IE.IE_LEVEL) >= 6, "level-up applied past level 5");
		assert.ok(lu.getControl(110).queryText().length > 0, "news shown");
		// LevelUpInfoPress (:442–456): the second press shows the post-level-up
		// stat overview (GUIREC.GetStatOverview), not the news.
		const area = lu.getControl(110);
		lu.getControl(125).performAction(ControlAction.Click);
		assert.ok(area.queryText().includes(eng.getString(5259)), "first press keeps the news");
		lu.getControl(125).performAction(ControlAction.Click);
		const overview = area.queryText();
		// the [p] markup is consumed by TextArea::SetText (:446–515), not echoed back
		assert.ok(!overview.includes("[p]"), "paragraph markup parsed, not literal");
		assert.ok(overview.includes(eng.getString(10315)), "ability bonuses heading");
		assert.ok(overview.includes(eng.getString(17379)), "saving throws heading");
		assert.ok(overview.includes(eng.getString(32204)), "BG2 resistances heading");
		assert.ok(overview.includes(eng.getString(16480)), "<CLASS>: Level <LEVEL> header");
		assert.equal(lu.getControl(0).text, eng.getString(11962), "Done labeled accept");
		// Star.SetSprites("GUIPFC") + NO_IMAGE law (ProfsRedraw :358–371): stars show
		// only while the allocated stars exceed the index; unusable rows keep their
		// +/- pair disabled with no image (:340–347).
		let row = -1;
		for (let i = 0; i < 7; i++) {
			if (!(lu.getControl(i * 2 + 1).flags & ButtonFlags.NO_IMAGE)) {
				row = i;
				break;
			}
		}
		assert.ok(row >= 0, "at least one usable weapon row");
		const star = lu.getControl(row * 5 + 48);
		assert.equal(star.flags & ButtonFlags.NO_IMAGE, ButtonFlags.NO_IMAGE, "no stars yet");
		lu.getControl(row * 2 + 1).performAction(ControlAction.Click);
		assert.equal(star.flags & ButtonFlags.NO_IMAGE, 0, "allocated star visible after +");

		// scrolling shifts the visible weapon list (ProfsRedraw via scrollbar)
		const firstLabel = lu.getControl(0x10000000 + 24).text;
		const sb = lu.getControl(108);
		if (sb?.setValueRange) {
			sb.setValue(5);
			sb.performAction(ControlAction.ValueChange);
			assert.notEqual(lu.getControl(0x10000000 + 24).text, firstLabel, "scroll shifts weapon list");
		}
		lu.getControl(0).performAction(0);
		assert.equal(manager.modalWindow(), null, "Done closes the window");
	});
}

for (const [edition, install, env] of [
	["classic", "bg2-demo/game", "GRB_TEST_DATA"],
	["EE", "Baldur's Gate II Enhanced Edition", "GRB_TEST_EE"],
]) {
	test(`BG2 ${edition} LevelUp skills window allocates thief points (LUSkillsSelection)`, {
		skip: process.env[env] !== "1" && `set ${env}=1 to use local game data`,
	}, async (t) => {
		const { bootEngine, createWindowFromChu, extToType, parseChu, WindowManager } = await import(
			"@grb/engine"
		);
		const { openLevelUpWindow } = await import("../src/GUIScripts/LevelUp.js");
		const { loadCommonTables } = await import("../src/GUIScripts/CommonTables.js");
		const { NodeFilesystem } = await import("@grb/platform-node/filesystem");
		const { nodeCompression } = await import("@grb/platform-node/compression");
		const path = decodeURIComponent(
			new URL(`../../../_blobs_/${install}/`, import.meta.url).pathname,
		);
		const quiet = {
			warning() {},
			debug() {},
			message() {},
			error() {},
			once() {},
			getLevel: () => 0,
		};
		const eng = await bootEngine({
			filesystem: new NodeFilesystem(path),
			compression: nodeCompression,
			config: { gamePath: path },
			logger: quiet,
		});
		await eng.loadCampaignTemplate();
		loadCommonTables(eng.gameData);
		assert.ok(eng.gameData.loadTable("thiefscl", true));
		assert.ok(eng.gameData.loadTable("thiefskl", true));
		const pc = eng.createPartyMember({ classId: 4, level: 5, name: "THIEF" });
		pc.setBase(IE.IE_XP, 40000);
		assert.equal(eng.canLevelUp(pc).can, true, "thief can level up");
		const chu = parseChu(eng.scheduler.getBytesSync("GUIREC", extToType("chu")), "GUIREC");
		const manager = new WindowManager();
		const loadWindow = (id) =>
			createWindowFromChu(
				chu,
				chu.windows.findIndex((w) => w.windowId === id),
				{
					windowManager: manager,
					getString: eng.getString,
					getFont: eng.cache.peekBamFont,
					getBackgroundSprite: eng.cache.peekMosSprite,
					getAnimationFactory: eng.cache.peekBamFactory,
				},
			);
		await openLevelUpWindow(pc, {
			loadWindow,
			getString: eng.getString,
			gameData: eng.gameData,
			gameType: eng.gameType,
			levelUp: (a) => eng.levelUp(a),
		});
		const lu = manager.modalWindow();
		// BG2/EE levelup branch (:69–77): names at 32, +/- pairs at 17–24, sum at 37.
		assert.ok(lu.getControl(0x10000000 + 32).text.length > 0, "first skill name shown");
		const sum = lu.getControl(0x10000000 + 37);
		const start = Number(sum.text);
		assert.ok(start > 0, `thief gets skill points (${start})`);
		assert.equal(lu.getControl(0).state, ButtonState.DISABLED, "Done locked while points remain");
		const pickRow = lu.getControl(17);
		assert.equal(pickRow.flags & ButtonFlags.NO_IMAGE, 0, "skill + enabled");
		const pointsLabel = lu.getControl(0x10000000 + 43);
		const before = Number(pointsLabel.text);
		pickRow.performAction(ControlAction.Click);
		assert.equal(Number(sum.text), start - 1, "one point spent");
		assert.equal(Number(pointsLabel.text), before + 1, "skill value raised");
		// SkillDecreasePress (:370–390): refunds only down to the actor's own base
		// stat, so the pool grows by everything that was displayed above the base.
		const base = pc.getBase(
			eng.gameData.loadTable("skills").queryFieldUnsigned("PICK_POCKETS", "ID"),
		);
		for (let i = 0; i < 60; i++) lu.getControl(18).performAction(ControlAction.Click);
		assert.equal(Number(pointsLabel.text), base, "stat refunded to base");
		assert.ok(Number(sum.text) > start, "refunds return points above the base only");
		// Allocate everything: Done unlocks only at 0 left (RedrawSkills :311–316).
		for (let i = 0; i < 260 && Number(sum.text) > 0; i++)
			pickRow.performAction(ControlAction.Click);
		assert.equal(Number(sum.text), 0, "all points allocated");
		assert.ok(Number(pointsLabel.text) <= 250, "LUSKILLS_MAX cap (:392–408)");
		assert.equal(lu.getControl(0).state, ButtonState.UNPRESSED, "Done unlocked at zero points");
		lu.getControl(0).performAction(0);
		// SkillsSave (:420–423): the allocated value lands on the actor stat.
		const skillID = eng.gameData.loadTable("skills").queryFieldUnsigned("PICK_POCKETS", "ID");
		assert.ok(pc.getStat(skillID) > before, "pick pockets stat raised by save");
		assert.equal(manager.modalWindow(), null, "Done closes the window");
	});
}

for (const [edition, install, env] of [
	["classic", "bg2-demo/game", "GRB_TEST_DATA"],
	["EE", "Baldur's Gate II Enhanced Edition", "GRB_TEST_EE"],
]) {
	test(`BG2 ${edition} LevelUp Done learns the new priest spells (SaveNewSpells)`, {
		skip: process.env[env] !== "1" && `set ${env}=1 to use local game data`,
	}, async () => {
		const { bootEngine, createWindowFromChu, extToType, parseChu, WindowManager } = await import(
			"@grb/engine"
		);
		const { openLevelUpWindow } = await import("../src/GUIScripts/LevelUp.js");
		const { loadCommonTables } = await import("../src/GUIScripts/CommonTables.js");
		const { IE_SPELL_TYPE_PRIEST } = await import("../src/core/Spellbook.js");
		const { NodeFilesystem } = await import("@grb/platform-node/filesystem");
		const { nodeCompression } = await import("@grb/platform-node/compression");
		const path = decodeURIComponent(
			new URL(`../../../_blobs_/${install}/`, import.meta.url).pathname,
		);
		const quiet = {
			warning() {},
			debug() {},
			message() {},
			error() {},
			once() {},
			getLevel: () => 0,
		};
		const eng = await bootEngine({
			filesystem: new NodeFilesystem(path),
			compression: nodeCompression,
			config: { gamePath: path },
			logger: quiet,
		});
		await eng.loadCampaignTemplate();
		loadCommonTables(eng.gameData);
		// clastext CLASSID: cleric = 3
		const pc = eng.createPartyMember({ classId: 3, level: 2, name: "CLERIC" });
		pc.setBase(IE.IE_XP, 6000);
		assert.equal(eng.canLevelUp(pc).can, true, "cleric can level up");
		const chu = parseChu(eng.scheduler.getBytesSync("GUIREC", extToType("chu")), "GUIREC");
		const manager = new WindowManager();
		const loadWindow = (id) =>
			createWindowFromChu(
				chu,
				chu.windows.findIndex((w) => w.windowId === id),
				{
					windowManager: manager,
					getString: eng.getString,
					getFont: eng.cache.peekBamFont,
					getBackgroundSprite: eng.cache.peekMosSprite,
					getAnimationFactory: eng.cache.peekBamFactory,
				},
			);
		await openLevelUpWindow(pc, {
			loadWindow,
			getString: eng.getString,
			gameData: eng.gameData,
			gameType: eng.gameType,
			levelUp: (a) => eng.levelUp(a),
			getSpell: (ref) => eng.gameData?.getSpell?.(ref, true) ?? null,
			setToken: (name, value) => eng.getTokenDictionary?.().set(name, value),
		});
		const lu = manager.modalWindow();
		const news = lu.getControl(110).queryText();
		assert.ok(news.includes(eng.getString(5373)), "divine spell slot news");
		// Cleric levels 2->4 unlock spell level 2 slots; spend any proficiency points
		// first (RedrawSkills gating), then SaveNewSpells learns SPPR2xx on Done.
		const sum = lu.getControl(0x10000000 + 36);
		for (let i = 0; i < 30 && Number(sum.text) > 0; i++) {
			for (let r = 0; r < 7; r++) {
				const plus = lu.getControl(r * 2 + 1);
				if (!(plus.flags & ButtonFlags.NO_IMAGE)) plus.performAction(ControlAction.Click);
			}
		}
		assert.equal(Number(sum.text), 0, "proficiency points spent");
		const before = pc.spellbook.getKnownSpellsCount(IE_SPELL_TYPE_PRIEST, 1);
		lu.getControl(0).performAction(0);
		assert.equal(manager.modalWindow(), null, "Done closes");
		const after = pc.spellbook.getKnownSpellsCount(IE_SPELL_TYPE_PRIEST, 1);
		assert.ok(after > before, `priest spell level 2 learned (${before} -> ${after})`);
		assert.ok(after > 0);
	});
}

test("BG2 EE sorcerer Level Up offers each gained known-spell page before Done", {
	skip: process.env.GRB_TEST_EE !== "1" && "set GRB_TEST_EE=1 to use local game data",
}, async () => {
	const { bootEngine, createWindowFromChu, extToType, parseChu, WindowManager } = await import(
		"@grb/engine"
	);
	const { openLevelUpWindow } = await import("../src/GUIScripts/LevelUp.js");
	const { IE_SPELL_TYPE_WIZARD, LSR_OK } = await import("../src/core/Spellbook.js");
	const { NodeFilesystem } = await import("@grb/platform-node/filesystem");
	const { nodeCompression } = await import("@grb/platform-node/compression");
	const path = decodeURIComponent(
		new URL("../../../_blobs_/Baldur's Gate II Enhanced Edition/", import.meta.url).pathname,
	);
	const quiet = {
		warning() {},
		debug() {},
		message() {},
		error() {},
		once() {},
		getLevel: () => 0,
	};
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(path),
		compression: nodeCompression,
		config: { gamePath: path },
		logger: quiet,
	});
	await eng.loadCampaignTemplate();
	loadCommonTables(eng.gameData);
	const pc = eng.createPartyMember({ classId: 19, level: 1, name: "SORCERER" });
	pc.setBase(IE.IE_ALIGNMENT, 0x22);
	for (const ref of ["SPWI101", "SPWI102"]) assert.equal(pc.learnSpell(ref, 0, -1), LSR_OK);
	const book = pc.spellbook;
	const chu = parseChu(eng.scheduler.getBytesSync("GUIREC", extToType("chu")), "GUIREC");
	const manager = new WindowManager();
	const windows = new Map();
	const loadWindow = (id, pack) => {
		assert.equal(pack, "GUIREC");
		const window = createWindowFromChu(
			chu,
			chu.windows.findIndex((win) => win.windowId === id),
			{
				windowManager: manager,
				getString: eng.getString,
				getFont: eng.cache.peekBamFont,
				getBackgroundSprite: eng.cache.peekMosSprite,
				getAnimationFactory: eng.cache.peekBamFactory,
			},
		);
		windows.set(id, window);
		return window;
	};
	const services = {
		loadWindow,
		getString: eng.getString,
		getTokenDictionary: () => eng.getTokenDictionary(),
		gameData: eng.gameData,
		gameType: eng.gameType,
		levelUp: (actor) => eng.levelUp(actor),
	};
	pc.setBase(IE.IE_XP, 2500);
	await openLevelUpWindow(pc, services);
	assert.equal(pc.getStat(IE.IE_LEVEL), 2);
	assert.equal(manager.modalWindow().windowId, 3, "extra slots alone do not open the picker");
	assert.equal(windows.has(8), false);
	assert.equal(windows.get(3).getControl(0).performAction(ControlAction.Click), true);
	assert.equal(manager.modalWindow(), null);
	assert.equal(book.getMemorizableSpellsCount(IE_SPELL_TYPE_WIZARD, 0), 4);

	pc.setBase(IE.IE_XP, 10000);
	await openLevelUpWindow(pc, services);
	const levelUp = windows.get(3);
	const picker = windows.get(8);
	assert.equal(manager.modalWindow(), picker);
	assert.equal(pc.getStat(IE.IE_LEVEL), 4);
	assert.equal(book.getKnownSpellsCount(IE_SPELL_TYPE_WIZARD, 0), 2);
	assert.equal(book.getKnownSpellsCount(IE_SPELL_TYPE_WIZARD, 1), 0);

	const confirm = picker.getControl(42);
	for (let level = 0; level < 2; level++) {
		assert.equal(picker.getControl(0x10000018).queryText(), "1");
		assert.equal(confirm.isDisabled(), true);
		picker.getControl(40).setValue(0);
		const first = Array.from({ length: 25 }, (_, i) => picker.getControl(i)).find(
			(button) => button?.state === ButtonState.UNPRESSED,
		);
		assert.ok(first);
		assert.equal(first.performAction(ControlAction.Click), true);
		assert.equal(confirm.performAction(ControlAction.Click), true);
		assert.equal(book.getKnownSpellsCount(IE_SPELL_TYPE_WIZARD, level), level === 0 ? 3 : 1);
	}
	assert.equal(manager.modalWindow(), levelUp);
	assert.equal(levelUp.getControl(0).performAction(ControlAction.Click), true);
	assert.equal(manager.modalWindow(), null);
	assert.equal(book.getMemorizableSpellsCount(IE_SPELL_TYPE_WIZARD, 0), 6);
	assert.equal(book.getMemorizableSpellsCount(IE_SPELL_TYPE_WIZARD, 1), 3);

	const kits = eng.gameData.loadTable("kitlist", true);
	const specialist = kits.findTableValue("CLASS", 1);
	assert.ok(specialist > 0);
	const mage = eng.createPartyMember({ classId: 1, level: 1, name: "SPECIALIST" });
	mage.setBase(IE.IE_KIT, 0x4000 | specialist);
	mage.setBase(IE.IE_XP, 2500);
	windows.clear();
	await openLevelUpWindow(mage, services);
	assert.equal(manager.modalWindow(), windows.get(3));
	assert.equal(windows.has(8), false, "prepared casters do not pick spells on Level Up");
	assert.equal(windows.get(3).getControl(0).performAction(ControlAction.Click), true);
	const mageSlots = eng.gameData.loadTable("MXSPLWIZ", true).queryFieldSigned("2", "1");
	assert.equal(mage.spellbook.getMemorizableSpellsCount(IE_SPELL_TYPE_WIZARD, 0), mageSlots + 1);
});

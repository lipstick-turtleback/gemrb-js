// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { Button, ButtonFlags, ButtonState } from "../src/core/GUI/Button.js";
import { ControlAction } from "../src/core/GUI/Control.js";
import { EventMgr, EventType, GEM_KEY, GEM_MB } from "../src/core/GUI/EventMgr.js";
import { viewAddAlias } from "../src/core/GUI/GUIScriptInterface.js";
import { Label } from "../src/core/GUI/Label.js";
import { ScrollBar } from "../src/core/GUI/ScrollBar.js";
import { TextArea } from "../src/core/GUI/TextArea.js";
import { Font } from "../src/core/GUI/TextSystem/Font.js";
import { Window } from "../src/core/GUI/Window.js";
import { Point, Region } from "../src/core/Region.js";
import {
	CREKnownSpell,
	IE_SPELL_TYPE_INNATE,
	IE_SPELL_TYPE_PRIEST,
	Spellbook,
} from "../src/core/Spellbook.js";
import { Table } from "../src/core/Table.js";
import { loadCommonTables, resetCommonTables } from "../src/GUIScripts/CommonTables.js";
import { bindRecordsWindow } from "../src/GUIScripts/GUIREC.js";
import { getLevelUpNews, openLevelUpWindow } from "../src/GUIScripts/LevelUp.js";
import { getHLACount, openHLAWindow } from "../src/GUIScripts/LUHLASelection.js";
import {
	LUSKILLS_TYPE_CHARGEN,
	LUSKILLS_TYPE_LEVELUP,
	setupSkillsWindow,
} from "../src/GUIScripts/LUSkillsSelection.js";
import { IE } from "../src/includes/ie_stats.js";
import { quiet } from "./helpers/boot-item-arena.js";

test("HLA budget requires expansion data and every multiclass threshold", (t) => {
	resetCommonTables();
	t.after(resetCommonTables);
	const classText = new Table("2DA V1.0\n*\nCLASSID\nFIGHTER_MAGE 3");
	const budgets = new Table(
		"2DA V1.0\n0\nFIRST_LEVEL RATE\nFIGHTER_MAGE 0 2\nMULTI2FIGHTER 14 2\nMULTI2MAGE 13 2",
	);
	loadCommonTables({ loadTable: () => classText, hasResource: (name) => name === "clastext" });
	const pc = { getStat: (stat) => (stat === IE.IE_CLASS ? 3 : 0) };
	const svc = {
		gameType: "bg2ee",
		hasResource: (name) => name === "worldm25",
		gameData: { loadTable: () => budgets },
	};
	const classes = [
		{ name: "FIGHTER", level: 13, newLevel: 15 },
		{ name: "MAGE", level: 12, newLevel: 12 },
	];
	assert.equal(getHLACount(pc, classes, svc), 0);
	classes[1].newLevel = 14;
	assert.equal(getHLACount(pc, classes, svc), 2, "count each crossed threshold before dividing");
	assert.equal(getHLACount(pc, classes, { ...svc, hasResource: () => false }), 0);
});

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
			getBase: () => 0,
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
			prepareLevelUp: () => ({
				ok: true,
				commit() {},
				classes: order.map((name) => ({ name, level: 1, newLevel: 2 })),
			}),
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
	// LVL34-7 (r2128): upstream reads every one of these with Base = 1 (GetPlayerStat's
	// BaseStat argument, GUIScript.cpp:6132), so the fixture is a base-stat view.
	const pc = { getStat: (s) => stats[s] ?? 0, getBase: (s) => stats[s] ?? 0 };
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
	const pc = { getStat: (s) => stats[s] ?? 0, getBase: (s) => stats[s] ?? 0 };
	const old = { hp: 12, thaco: 20, lore: 4, saves: [13, 12, 11, 10, 9] };
	const news = getLevelUpNews(pc, old, (ref) => `[${ref}]`);
	assert.ok(!news.includes("[5293]"), "no HP line when unchanged");
	assert.ok(!news.includes("[5305]"), "no THAC0 line when unchanged");
	assert.ok(!news.includes("[5277]"), "no save line when unchanged");
});

test("Level Up news reports the prepared ability gains and actual pick budgets in GemRB order", (t) => {
	resetCommonTables();
	t.after(resetCommonTables);
	const tables = new Map([
		["clastext", new Table("2DA V1.0\n*\nCLASSID\nTHIEF 4\nPALADIN 6")],
		["clskills", new Table("2DA V1.0\n*\nLAYHANDS\nPALADIN LAYHANDS")],
		["backstab", new Table("2DA V1.0\n0\n0 1 2 3\nMULTIPLIER 1 2 2 3")],
		["layhands", new Table("2DA V1.0\n0\n0 1 2 3\nAMOUNT 0 2 4 6")],
	]);
	const loadTable = (name) => tables.get(name.toLowerCase());
	loadCommonTables({ loadTable, hasResource: (name) => tables.has(name) });
	const book = new Spellbook();
	const type = IE_SPELL_TYPE_INNATE;
	book.addKnownSpell(new CREKnownSpell("SPCL211", 0, type));
	const pc = {
		spellbook: book,
		getStat: () => 99,
		getBase: (stat) =>
			({
				[IE.IE_TOHIT]: 19,
				[IE.IE_MAXHITPOINTS]: 11,
				[IE.IE_LORE]: 2,
				[IE.IE_BACKSTABDAMAGEMULTIPLIER]: 2,
			})[stat] ?? 10,
	};
	const old = { hp: 10, thaco: 20, lore: 1, saves: [11, 10, 10, 10, 10] };
	const spells = { deltaD: 1, newD: [1], oldD: [0] };
	const tokens = new Map();
	const svc = { gameData: { loadTable }, SetToken: (key, value) => tokens.set(key, value) };
	const gains = {
		classes: [
			{ name: "THIEF", level: 2, newLevel: 3 },
			{ name: "PALADIN", level: 2, newLevel: 3 },
		],
		reactivatedClass: "FIGHTER",
		skillPoints: 25,
	};
	const text = () => getLevelUpNews(pc, old, String, 2, spells, svc, gains);
	assert.equal(
		text(),
		"5261\n\n5271: 2\n\n5277: 1\n\n5305: 1\n\n5373\n61269: 1\n\n5375: 1\n\n5376: 2\n\n5293: 1\n5377: 1\n\n5378: 25\n",
	);
	assert.equal(tokens.get("LEVEL"), "1");
	book.removeSpell("SPCL211");
	assert.ok(!text().includes("5376"), "only characters who know Lay on Hands report a gain");
});

for (const [edition, install, env] of [
	["classic", "bg2-demo/game", "GRB_TEST_DATA"],
	["EE", "Baldur's Gate II Enhanced Edition", "GRB_TEST_EE"],
]) {
	test(`BG2 ${edition} LevelUp window applies the level-up and shows news`, {
		skip: process.env[env] !== "1" && `set ${env}=1 to use local game data`,
	}, async (t) => {
		const { bootEngine, createWindowFromChu, extToType, parseChu, WindowManager } = await import(
			"@gemrb-js/engine"
		);
		const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
		const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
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
		pc.setName("Ari the Fighter", 2);
		assert.notEqual(pc.getShortName(), pc.getScriptName());
		pc.setBase(IE.IE_XP, 32000);
		assert.equal(eng.canLevelUp(pc).can, true, "fighter can level up");
		const oldHP = pc.getStat(IE.IE_MAXHITPOINTS);
		const chu = parseChu(eng.scheduler.getBytesSync("GUIREC", extToType("chu")), "GUIREC");
		const manager = new WindowManager();
		let now = 0;
		const events = new EventMgr({ windowManager: manager, getMilliseconds: () => now });
		manager.setEventMgr(events);
		const click = (button) => {
			now += events.DCDelay + 1;
			const point = button.convertPointToScreen(
				new Point(Math.floor(button.frame.w / 2), Math.floor(button.frame.h / 2)),
			);
			events.dispatchEvent(EventMgr.createMouseMotionEvent(point));
			events.dispatchEvent(EventMgr.createMouseBtnEvent(point, GEM_MB.ACTION, true));
			events.dispatchEvent(EventMgr.createMouseBtnEvent(point, GEM_MB.ACTION, false));
		};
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
		const records = loadWindow(2);
		viewAddAlias(records, "WIN_TOP", 0, true);
		t.after(() => records.close());
		const description = records.getControl(45);
		description.setText("Old record");
		let portraitRefreshes = 0;
		eng.game.joinParty(pc);
		eng.game.selectActor(pc, true, 0);
		eng.game.selectPCSingle(pc.InParty);
		bindRecordsWindow(records, pc, {
			gs: eng.guiScriptSvc().gs,
			GetAbilityBonus: eng.guiScriptSvc().GetAbilityBonus,
			loadWindow,
			getString: eng.getString,
			SetToken: (name, value) => eng.getTokenDictionary().set(name, value),
			gameData: eng.gameData,
			gameType: eng.gameType,
			canLevelUp: eng.canLevelUp,
			prepareLevelUp: (a) => eng.prepareLevelUp(a),
			updatePortraitWindow() {
				assert.ok(manager.modalWindow() === null, "Level Up closes before the portrait refresh");
				assert.equal(description.queryText(), "Old record", "records refresh follows portraits");
				portraitRefreshes++;
			},
		});
		click(records.getControl(37));
		const lu = manager.modalWindow();
		assert.equal(lu?.windowId, 3, "the Records click presents Level Up before another input");
		assert.equal(lu.getControl(0x10000000 + 90).queryText(), pc.getShortName());
		events.dispatchEvent(EventMgr.createKeyEvent(GEM_KEY.ESCAPE, true));
		events.dispatchEvent(EventMgr.createKeyEvent(GEM_KEY.ESCAPE, false));
		assert.ok(manager.modalWindow() === lu, "Escape keeps Level Up open while a pick remains");
		// LevelUp.py:253–255 pre-hides the four skill rows before SetupSkillsWindow
		// ("we autohide the skills and let SetupSkillsWindow show them if needbe").
		// A fighter keeps none of them: blank labels and disabled, imageless +/- pairs
		// (HideSkills, :279–292) instead of four dead buttons.
		for (let i = 0; i < 4; i++) {
			assert.equal(lu.getControl(0x10000000 + 32 + i).queryText(), "", `skill label ${i} is blank`);
			assert.equal(lu.getControl(0x10000000 + 43 + i).queryText(), "", `skill value ${i} is blank`);
			for (const id of [i * 2 + 17, i * 2 + 18]) {
				const button = lu.getControl(id);
				if (!button) continue;
				assert.equal(button.state, ButtonState.DISABLED, `skill button ${id} disabled`);
				assert.ok(button.flags & ButtonFlags.NO_IMAGE, `skill button ${id} imageless`);
			}
		}
		assert.equal(pc.getStat(IE.IE_LEVEL), 5, "opening does not commit the level");
		assert.ok(pc.getStat(IE.IE_MAXHITPOINTS) > oldHP, "HP is prepared before Done");
		assert.ok(lu.getControl(110).queryText().length > 0, "news shown");
		// LevelUpInfoPress (LevelUp.py:25,442–456): the first press shows the post-level-up
		// stat overview (GUIREC.GetStatOverview), not the news.
		const area = lu.getControl(110);
		assert.ok(area.queryText().includes(eng.getString(5259)), "initial news");
		click(lu.getControl(125));
		const overview = area.queryText();
		// the [p] markup is consumed by TextArea::SetText (:446–515), not echoed back
		assert.ok(!overview.includes("[p]"), "paragraph markup parsed, not literal");
		assert.ok(overview.includes(eng.getString(10315)), "ability bonuses heading");
		const allowance = eng.gameData.getStrengthBonus(
			3,
			pc.getStat(IE.IE_STR),
			pc.getStat(IE.IE_STREXTRA),
		);
		assert.ok(
			overview.includes(eng.getString(10338) + ": " + allowance),
			"preview uses the strength table",
		);
		assert.ok(overview.includes(eng.getString(17379)), "saving throws heading");
		assert.equal(
			overview.includes(eng.getString(32204)),
			edition === "EE",
			"32204 is dialogue in the demo",
		);
		const header = /Fighter: Level 6\nExperience: 32000\nNext Level: 64000/i;
		assert.match(overview, header);
		assert.equal(eng.getTokenDictionary().get("LEVEL"), "6", "preview adds the level gain once");
		assert.equal(lu.getControl(0).text, eng.getString(11962), "Done labeled accept");
		// LevelUp.py:228 — no HLA picks: IE_GUI_BUTTON_DISABLED (3) is ORed into the *flags*,
		// i.e. NO_IMAGE|PICTURE, so the HLA button shows blank (upstream quirk, CHU-48).
		assert.equal(lu.getControl(126).flags & 3, 3, "HLA button blanked by the flags quirk");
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
		// LevelUp.py:76–79 calls `DoneButton.MakeDefault()` and then
		// `DoneButton.MakeEscape()`, and `Button::SetHotKey` (Button.cpp:690–711) starts with
		// `UnregisterHotKey()` — so the ESC binding *replaces* the RETURN one and the button
		// keeps a single hotkey slot. ESC therefore runs Done (commit + close) instead of
		// `Window::OnKeyPress`'s `Close()` (Window.cpp:673–684) — that is the anti-stacking guard
		// ("so we don't stack upgrades"), and RETURN no longer closes the window at all.
		lu.dispatchEvent({ type: EventType.KeyDown, keycode: GEM_KEY.ESCAPE, mod: 0 });
		lu.dispatchEvent({ type: EventType.KeyUp, keycode: GEM_KEY.ESCAPE, mod: 0 });
		// Scalar comparison on purpose: a failed `assert.equal(manager.modalWindow(), null)`
		// makes node:test util.inspect the whole window/interface graph, which cost >2 GiB and
		// ~60 s in this very test before it could report the failure.
		assert.ok(manager.modalWindow() === null, "Done closes the window");
		assert.equal(pc.getStat(IE.IE_LEVEL), 6, "Done commits the new level");
		assert.equal(portraitRefreshes, 1);
		assert.match(description.queryText(), header, "the Record pane refreshes");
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
			"@gemrb-js/engine"
		);
		const { openLevelUpWindow } = await import("../src/GUIScripts/LevelUp.js");
		const { loadCommonTables } = await import("../src/GUIScripts/CommonTables.js");
		const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
		const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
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
		let now = 0;
		const events = new EventMgr({ windowManager: manager, getMilliseconds: () => now });
		manager.setEventMgr(events);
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
			prepareLevelUp: (a) => eng.prepareLevelUp(a),
		});
		const lu = manager.modalWindow();
		// BG2/EE levelup branch (:69–77): names at 32, +/- pairs at 17–24, sum at 37.
		assert.ok(lu.getControl(0x10000000 + 32).text.length > 0, "first skill name shown");
		const sum = lu.getControl(0x10000000 + 37);
		const start = Number(sum.text);
		assert.ok(start > 0, `thief gets skill points (${start})`);
		assert.ok(
			lu
				.getControl(110)
				.queryText()
				.includes(`${eng.getString(5378)}: ${start}`),
			"news reflects the picker budget",
		);
		assert.equal(lu.getControl(0).state, ButtonState.DISABLED, "Done locked while points remain");
		const pickRow = lu.getControl(17);
		assert.equal(pickRow.flags & ButtonFlags.NO_IMAGE, 0, "skill + enabled");
		const pointsLabel = lu.getControl(0x10000000 + 43);
		const scrollbar = lu.getControl(109);
		const click = (control, y = Math.floor(control.frame.h / 2)) => {
			now += events.DCDelay + 1;
			const point = control.convertPointToScreen(new Point(Math.floor(control.frame.w / 2), y));
			events.dispatchEvent(EventMgr.createMouseMotionEvent(point));
			events.dispatchEvent(EventMgr.createMouseBtnEvent(point, GEM_MB.ACTION, true));
			events.dispatchEvent(EventMgr.createMouseBtnEvent(point, GEM_MB.ACTION, false));
		};
		const firstSkill = lu.getControl(0x10000000 + 32).text;
		click(scrollbar, scrollbar.frame.h - 1);
		assert.equal(scrollbar.value, 1, "the first down arrow scrolls one skill");
		assert.equal(eng.dictionary.get("SkillsTopIndex"), 1);
		assert.notEqual(lu.getControl(0x10000000 + 32).text, firstSkill);
		const scrolledValue = Number(pointsLabel.text);
		click(pickRow);
		assert.equal(Number(pointsLabel.text), scrolledValue + 1, "plus raises the visible skill");
		assert.equal(Number(sum.text), start - 1);
		click(lu.getControl(18));
		assert.equal(Number(pointsLabel.text), scrolledValue, "minus refunds the visible skill");
		assert.equal(Number(sum.text), start);
		click(scrollbar, 0);
		assert.equal(eng.dictionary.get("SkillsTopIndex"), 0);
		assert.equal(lu.getControl(0x10000000 + 32).text, firstSkill);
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
			"@gemrb-js/engine"
		);
		const { openLevelUpWindow } = await import("../src/GUIScripts/LevelUp.js");
		const { loadCommonTables } = await import("../src/GUIScripts/CommonTables.js");
		const { IE_SPELL_TYPE_PRIEST } = await import("../src/core/Spellbook.js");
		const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
		const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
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
			prepareLevelUp: (a) => eng.prepareLevelUp(a),
			getSpell: (ref) => eng.gameData?.getSpell?.(ref, true) ?? null,
			SetToken: (name, value) => eng.getTokenDictionary?.().set(name, value),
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
		const profs = eng.gameData.loadTable("weapprof", true);
		for (let row = 8; row < profs.getRowCount(); row++) {
			const statID = profs.queryFieldSigned(row, 0);
			const value = pc.getBase(statID);
			assert.equal(pc.fxqueue.countEffects("Proficiency", value, statID), value ? 1 : 0);
		}
		const after = pc.spellbook.getKnownSpellsCount(IE_SPELL_TYPE_PRIEST, 1);
		assert.ok(after > before, `priest spell level 2 learned (${before} -> ${after})`);
		assert.ok(after > 0);
	});
}

test("BG2 EE Level Up commits spell progression, reactivation and high-level abilities", {
	skip: process.env.GRB_TEST_EE !== "1" && "set GRB_TEST_EE=1 to use local game data",
}, async () => {
	const { bootEngine, createWindowFromChu, extToType, parseChu, WindowManager } = await import(
		"@gemrb-js/engine"
	);
	const { openLevelUpWindow } = await import("../src/GUIScripts/LevelUp.js");
	const { IE_SPELL_TYPE_WIZARD, LSR_OK } = await import("../src/core/Spellbook.js");
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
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
		SetToken: (name, value) => eng.getTokenDictionary().set(name, value),
		gameData: eng.gameData,
		gameType: eng.gameType,
		prepareLevelUp: (actor) => eng.prepareLevelUp(actor),
		getSpell: (name) => eng.gameData.getSpell(name, true),
	};
	pc.setBase(IE.IE_XP, 2500);
	await openLevelUpWindow(pc, services);
	assert.equal(pc.getStat(IE.IE_LEVEL), 1);
	assert.equal(manager.modalWindow().windowId, 3, "extra slots alone do not open the picker");
	assert.equal(windows.has(8), false);
	assert.equal(windows.get(3).getControl(0).performAction(ControlAction.Click), true);
	assert.equal(manager.modalWindow(), null);
	assert.equal(pc.getStat(IE.IE_LEVEL), 2);
	assert.equal(book.getMemorizableSpellsCount(IE_SPELL_TYPE_WIZARD, 0), 4);

	pc.setBase(IE.IE_XP, 10000);
	await openLevelUpWindow(pc, services);
	const levelUp = windows.get(3);
	const picker = windows.get(8);
	assert.equal(manager.modalWindow(), picker);
	assert.equal(pc.getStat(IE.IE_LEVEL), 2);
	assert.equal(book.getMemorizableSpellsCount(IE_SPELL_TYPE_WIZARD, 1), 0);
	assert.equal(book.getKnownSpellsCount(IE_SPELL_TYPE_WIZARD, 0), 2);
	assert.equal(book.getKnownSpellsCount(IE_SPELL_TYPE_WIZARD, 1), 0);

	const confirm = picker.getControl(42);
	const spellScrollbar = picker.getControl(40);
	spellScrollbar.setValue(spellScrollbar.getValueRange()[1]);
	const spellTail = picker.getControl(23);
	assert.equal(spellTail.isDisabled(), true, "an empty spell slot stays disabled");
	assert.equal(spellTail.supportsAction(ControlAction.Click), false);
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
	assert.equal(pc.getStat(IE.IE_LEVEL), 4);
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

	for (const [classId, type, slotTable] of [
		[1, IE_SPELL_TYPE_WIZARD, "MXSPLWIZ"],
		[3, IE_SPELL_TYPE_PRIEST, "MXSPLPRS"],
	]) {
		const dual = eng.createPartyMember({
			classId,
			level: 2,
			name: "DUAL CASTER",
			abilities: { int: 17, wis: 17, str: 18 },
		});
		dual.setBase(IE.IE_ALIGNMENT, 0x22);
		assert.equal((await eng.dualClass(dual, "FIGHTER")).ok, true);
		dual.spellbook.setMemorizableSpellsCount(0, type, 0); // Dual Class GUI clears it.
		const dagger = IE.IE_PROFICIENCYDAGGER;
		dual.setBase(dagger, (3 << 3) | 1);
		for (const [xp, restored] of [
			[2000, false],
			[4000, true],
		]) {
			dual.setBase(IE.IE_XP, xp);
			await openLevelUpWindow(dual, services);
			const window = windows.get(3);
			assert.ok(
				window
					.getControl(110)
					.queryText()
					.startsWith(eng.getString(restored ? 5261 : 5259)),
			);
			assert.equal(dual.isDualInactive(), true, "the old class is inactive before Done");
			const points = window.getControl(0x10000000 + 36);
			if (Number(points.text) > 0) {
				const plus = Array.from({ length: 7 }, (_, i) => window.getControl(i * 2 + 1)).find(
					(button) => !(button.flags & ButtonFlags.NO_IMAGE),
				);
				assert.ok(plus);
				assert.equal(plus.performAction(ControlAction.Click), true);
			}
			assert.equal(window.getControl(0).performAction(ControlAction.Click), true);
			assert.equal(dual.isDualInactive(), !restored);
			assert.equal(
				dual.spellbook.getMemorizableSpellsCount(type, 0),
				restored ? eng.gameData.loadTable(slotTable, true).queryFieldSigned("2", "1") : 0,
			);
			assert.equal(dual.getStat(dagger) & 7, restored ? 3 : 1);
		}
		if (type === IE_SPELL_TYPE_PRIEST) assert.ok(dual.spellbook.getKnownSpellsCount(type, 0) > 0);
	}
	const fighter = eng.createPartyMember({ classId: 2, level: 19, name: "EPIC FIGHTER" });
	const xp = eng.gameData.loadTable("xplevel", true).queryFieldSigned("FIGHTER", "21");
	fighter.setBase(IE.IE_XP, xp);
	const hlaServices = {
		...services,
		hasResource: (ref, type) => eng.gameData.exists(ref, type, true),
	};
	await openLevelUpWindow(fighter, hlaServices);
	const parent = manager.modalWindow();
	const openHLA = parent.getControl(126);
	assert.equal(fighter.getStat(IE.IE_LEVEL), 19);
	assert.equal(parent.getControl(0).state, ButtonState.DISABLED);
	assert.equal(openHLA.performAction(ControlAction.Click), true);
	const hla = manager.modalWindow();
	assert.equal(hla.windowId, 8);
	const picks = hla.getControl(0x10000018);
	const basic = hla.getControl(0);
	const advanced = hla.getControl(1);
	assert.equal(picks.queryText(), "2");
	assert.equal(advanced.state, ButtonState.LOCKED);
	basic.performAction(ControlAction.Click);
	assert.equal(advanced.state, ButtonState.UNPRESSED);
	advanced.performAction(ControlAction.Click);
	basic.performAction(ControlAction.Click);
	assert.equal(basic.state, ButtonState.SELECTED, "cannot refund a required pick");
	assert.equal(picks.queryText(), "0");
	assert.equal(hla.getControl(42).performAction(ControlAction.Click), true);
	assert.equal(manager.modalWindow(), parent);
	const mask = { name: "HLA", opcode: -1 };
	assert.equal(fighter.fxqueue.countEffects(mask, 0xffffffff, 0xffffffff, "SPCL900"), 1);
	assert.equal(fighter.fxqueue.countEffects(mask, 0xffffffff, 0xffffffff, "SPCL901"), 1);
	assert.equal(fighter.spellbook.knowSpell("SPCL900", IE_SPELL_TYPE_INNATE, 0), true);
	assert.equal(fighter.spellbook.knowSpell("SPCL901", IE_SPELL_TYPE_INNATE, 0), true);
	assert.equal(openHLA.state, ButtonState.DISABLED);
	const points = parent.getControl(0x10000000 + 36);
	for (let row = 0; row < 7 && Number(points.text) > 0; row++) {
		const plus = parent.getControl(row * 2 + 1);
		if (!(plus.flags & ButtonFlags.NO_IMAGE)) plus.performAction(ControlAction.Click);
	}
	assert.equal(parent.getControl(0).performAction(ControlAction.Click), true);
	assert.equal(fighter.getStat(IE.IE_LEVEL), 21);
	assert.equal(fighter.fxqueue.countEffects(mask, 0xffffffff, 0xffffffff, "SPCL901"), 1);

	// A stock multiclass table produces more than one page of ability buttons.
	const multiclass = eng.createPartyMember({ classId: 7, level: 21, name: "EPIC FIGHTER/MAGE" });
	multiclass.setBase(IE.IE_ALIGNMENT, 0x22);
	let now = 0;
	const events = new EventMgr({ windowManager: manager, getMilliseconds: () => now });
	manager.setEventMgr(events);
	let completed = false;
	const scrolled = openHLAWindow(
		multiclass,
		[
			{ name: "FIGHTER", level: 20, newLevel: 21 },
			{ name: "MAGE", level: 20, newLevel: 21 },
		],
		1,
		hlaServices,
		() => {
			completed = true;
		},
	);
	const scrollbar = scrolled.getControl(1000);
	assert.ok(scrollbar?.isVisible(), "the real BG2:EE multiclass HLA list needs a scrollbar");
	const bottom = scrollbar.getValueRange()[1];
	assert.ok(bottom > 0);
	assert.equal(scrollbar.value, 0, "the list opens at its top (LISTTOP-1)");
	// GRIDBAR-1: upstream's classic place for the bar is across the third column of icons.
	for (let id = 0; id < 25; id++)
		assert.ok(!scrolled.getControl(id).frame.intersectsRegion(scrollbar.frame), `icon ${id}`);
	assert.ok(scrollbar.frame.x + scrollbar.frame.w <= 484, "inside the panel of the icons");
	const click = (control, y = Math.floor(control.frame.h / 2)) => {
		now += events.DCDelay + 1;
		const point = control.convertPointToScreen(new Point(Math.floor(control.frame.w / 2), y));
		events.dispatchEvent(EventMgr.createMouseMotionEvent(point));
		events.dispatchEvent(EventMgr.createMouseBtnEvent(point, GEM_MB.ACTION, true));
		events.dispatchEvent(EventMgr.createMouseBtnEvent(point, GEM_MB.ACTION, false));
	};
	const tail = scrolled.getControl(24);
	assert.ok(tail.tooltipText(), "an earlier page uses the last slot");
	assert.equal(tail.supportsAction(ControlAction.Click), true);
	for (let i = 0; i < bottom; i++) click(scrollbar, scrollbar.frame.h - 1);
	assert.equal(scrollbar.value, bottom);
	assert.equal(tail.isDisabled(), true);
	assert.equal(tail.tooltipText(), "", "an empty slot does not describe the old ability");
	assert.equal(
		tail.supportsAction(ControlAction.Click),
		false,
		"an empty slot releases its action",
	);
	assert.equal(eng.dictionary.get("HLATopIndex"), bottom);
	click(tail);
	assert.equal(scrolled.getControl(0x10000018).queryText(), "1");

	click(scrollbar, 0);
	assert.equal(eng.dictionary.get("HLATopIndex"), bottom - 1);
	const ability = "SPCL900";
	const label = eng.getString(eng.gameData.getSpell(ability, true).SpellName);
	const choice = Array.from({ length: 25 }, (_, i) => scrolled.getControl(i)).find(
		(button) => !button.isDisabled() && button.tooltipText() === label,
	);
	assert.ok(choice, "Whirlwind is available on the scrolled page");
	click(choice);
	assert.equal(choice.state, ButtonState.SELECTED);
	assert.equal(scrolled.getControl(0x10000018).queryText(), "0");
	events.dispatchEvent(EventMgr.createKeyEvent(GEM_KEY.RETURN, true));
	events.dispatchEvent(EventMgr.createKeyEvent(GEM_KEY.RETURN, false));
	assert.equal(completed, true);
	assert.ok(manager.modalWindow() === null);
	assert.equal(multiclass.spellbook.knowSpell(ability, IE_SPELL_TYPE_INNATE, 0), true);
	assert.equal(multiclass.fxqueue.countEffects(mask, 0xffffffff, 0xffffffff, ability), 1);
	const shorter = openHLAWindow(
		fighter,
		[{ name: "FIGHTER", level: 21, newLevel: 22 }],
		1,
		hlaServices,
		() => {},
	);
	assert.equal(eng.dictionary.get("HLATopIndex"), 0, "another character opens at its own offset");
	assert.equal(shorter.getControl(0).tooltipText(), label);
	// HLA-SPARE-1: the 25th slot shows only for a list that needs it, the nameless plate never.
	assert.equal(tail.isVisible(), true, "a long list uses the 25th slot");
	assert.equal(shorter.getControl(24).isVisible(), false);
	assert.equal(shorter.getControl(43).isVisible(), false);
	shorter.close();
});

// LEVELUP-TITLE-1 — GUIREC:3 carries a "Character Generation" label under "Level up", which
// LevelUp.py:70 deletes. Detaching it without clearing its scripting ref made the next
// level-up of the session delete the dead label and draw both titles.
test("every level-up of a session deletes the Character Generation title", {
	skip: process.env.GRB_TEST_EE !== "1",
}, async (t) => {
	const path = decodeURIComponent(
		new URL("../../../_blobs_/Baldur's Gate II Enhanced Edition/", import.meta.url).pathname,
	);
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { bootEngine, createWindowFromChu, extToType, parseChu, WindowManager } = await import(
		"@gemrb-js/engine"
	);
	resetCommonTables();
	t.after(resetCommonTables);
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(path),
		compression: nodeCompression,
		config: { gamePath: path },
		logger: quiet,
	});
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
	const titled = (win) => [...win.controls].some((c) => c.controlId === 0x1000007e);
	const authored = loadWindow(3);
	assert.ok(titled(authored), "the shipped window carries the title");
	authored.close();
	for (const [slot, classId] of [2, 1, 4].entries()) {
		const pc = eng.createPartyMember({ classId, level: 1, name: `PC${slot}` });
		eng.game.joinParty(pc);
		eng.game.selectPCSingle(slot + 1);
		pc.setBase(IE.IE_XP, 10000);
		openLevelUpWindow(pc, { ...eng.guiScriptSvc(), loadWindow });
		const win = manager.modalWindow();
		assert.equal(titled(win), false, `level-up ${slot + 1} shows one title`);
		win.close();
	}
});

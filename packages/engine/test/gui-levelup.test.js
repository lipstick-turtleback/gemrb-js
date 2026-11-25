// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { ButtonFlags, ButtonState } from "../src/core/GUI/Button.js";
import { ControlAction } from "../src/core/GUI/Control.js";
import { getLevelUpNews } from "../src/GUIScripts/LevelUp.js";
import { IE } from "../src/includes/ie_stats.js";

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
		// The BG2 demo install ships no THIEFSCL.2DA/THIEFSKL.2DA, so the thief
		// allocation cannot run there (compatibility reference, not the parity target).
		if (!eng.gameData.loadTable?.("thiefscl", true)) {
			t.skip("demo data lacks thiefscl.2da");
			return;
		}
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

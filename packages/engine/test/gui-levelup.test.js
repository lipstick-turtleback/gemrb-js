// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { ButtonFlags } from "../src/core/GUI/Button.js";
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
			levelUp: (a) => eng.levelUp(a),
		});
		const lu = manager.modalWindow();
		assert.equal(lu.windowId, 3, "LevelUp window opens modally");
		assert.ok(pc.getStat(IE.IE_LEVEL) >= 6, "level-up applied past level 5");
		assert.ok(lu.getControl(110).queryText().length > 0, "news shown");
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

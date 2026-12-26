// SPDX-License-Identifier: GPL-2.0-or-later
// CharGenCommon.DisplayOverview + the bg2 CharGen*.py step entries, and the
// GemRB.CreatePlayer / SetPlayerStat bindings they ride on.

import assert from "node:assert/strict";
import test from "node:test";
import {
	bootEngine,
	charGenOnLoad,
	createPlayer,
	createWindowFromChu,
	extToType,
	parseChu,
	WindowManager,
} from "@gemrb-js/engine";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { nodeCompression } from "@gemrb-js/platform-node/compression";
import { NodeFilesystem } from "@gemrb-js/platform-node/filesystem";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import { ButtonState } from "../src/core/GUI/Button.js";
import { ControlAction } from "../src/core/GUI/Control.js";
import { GEM_KEY } from "../src/core/GUI/EventMgr.js";
import { CREKnownSpell, IE_SPELL_TYPE_WIZARD } from "../src/core/Spellbook.js";
import { onLoad as charGen2 } from "../src/GUIScripts/CharGen2.js";
import { onLoad as charGen3 } from "../src/GUIScripts/CharGen3.js";
import { onLoad as charGen4 } from "../src/GUIScripts/CharGen4.js";
import { onLoad as charGen5 } from "../src/GUIScripts/CharGen5.js";
import {
	backPress,
	cancelPress,
	displayOverview,
	importPress,
	nextPress,
	resetCharGenCommon,
} from "../src/GUIScripts/CharGenCommon.js";
import { loadCommonTables, resetCommonTables } from "../src/GUIScripts/CommonTables.js";
import { getKnownSpellsDescription } from "../src/GUIScripts/Spellbook.js";
import { EXTRASETTINGS } from "../src/plugins/GUIScript/GUIScript.js";

test("GetKnownSpellsDescription reverses then stable-sorts by level and drops duplicates", () => {
	const pages = new Map([
		[0, ["A1", "A2", "A1"]],
		[2, ["C1"]],
		[1, ["B1"]],
	]);
	const pc = {
		spellbook: {
			getKnownSpellsCount: (_type, level) => pages.get(level)?.length ?? 0,
			getKnownSpell: (_type, level, i) => ({ SpellResRef: pages.get(level)[i] }),
		},
	};
	const levels = { A1: 1, A2: 1, B1: 2, C1: 3 };
	const svc = {
		getSpell: (ref) => ({ SpellName: ref, SpellLevel: levels[ref] }),
		getString: (ref) => `name ${ref}`,
	};
	// Page order A1 A2 B1 C1, reversed C1 B1 A2 A1, stable by level: A2 A1 B1 C1.
	assert.equal(
		getKnownSpellsDescription(pc, IE_SPELL_TYPE_WIZARD, svc),
		"name A2\nname A1\nname B1\nname C1\n",
	);
});

test("CreatePlayer frees an overwritten slot, refuses a filled one and loads the CRE", () => {
	const removed = [];
	const old = { InParty: 1 };
	const game = {
		pcs: [old],
		findPlayer(id) {
			return this.pcs.findIndex((pc) => pc.InParty === id);
		},
		getPC(slot) {
			return this.pcs[slot];
		},
		delPC(slot) {
			this.pcs.splice(slot, 1);
		},
		getCurrentArea: () => ({ removeActor: (actor) => removed.push(actor) }),
	};
	const loads = [];
	const gameData = {
		loadCreature: (...args) => {
			loads.push(args);
			return 0;
		},
	};
	assert.equal(createPlayer(game, gameData, "charbase", 1), -1);
	assert.deepEqual(loads, []);
	assert.equal(createPlayer(game, gameData, "charbase", 1 | 0x8000, 0, 11), 0);
	assert.deepEqual(removed, [old]);
	assert.deepEqual(game.pcs, []);
	assert.deepEqual(loads, [["charbase", 1, false, 11]]);
	assert.equal(createPlayer(game, gameData, "", 2 | 0x8000), 0);
	assert.equal(loads.length, 1);
	gameData.loadCreature = () => -1;
	assert.equal(createPlayer(game, gameData, "missing", 3), -1);
});

for (const [edition, install, env] of [
	["classic", "bg2-demo/game", "GRB_TEST_DATA"],
	["EE", "Baldur's Gate II Enhanced Edition", "GRB_TEST_EE"],
]) {
	test(`BG2 ${edition} chargen overview walks the authored steps`, {
		skip: process.env[env] !== "1" && `set ${env}=1 to use local game data`,
	}, async (t) => {
		const path = gameFolder(`${install}/`);
		const eng = await bootEngine({
			filesystem: new NodeFilesystem(path),
			compression: nodeCompression,
			config: { gamePath: path },
			logger: {
				warning() {},
				debug() {},
				message() {},
				error() {},
				once() {},
				getLevel: () => 0,
			},
		});
		const tables = loadCommonTables(eng.gameData);
		const chu = parseChu(eng.scheduler.getBytesSync("GUICG", extToType("chu")), "GUICG");
		const manager = new WindowManager();
		const scripts = [];
		const vars = new Map([["Slot", 1]]);
		const tokens = new Map([["LargePortrait", "NOPORTMD"]]);
		const opened = new Map();
		const pictures = [];
		const svc = {
			gameType: eng.gameType,
			gameData: eng.gameData,
			getString: eng.getString,
			getVar: (name) => vars.get(name),
			setVar: (name, value) => vars.set(name, value),
			GetToken: (name) => tokens.get(name),
			SetToken: (name, value) => tokens.set(name, value),
			setNextScript: (name) => scripts.push(name),
			hasResource: (ref, type, silent) => eng.gameData.exists(ref, type, silent),
			getPicture: (ref) => {
				pictures.push(ref);
				return eng.cache.peekImageMgr(ref)?.getSprite2D() ?? null;
			},
			getSpell: (ref) => eng.gameData.getSpell(ref, true),
			getPlayer: (slot) => eng.game.findPC(slot),
			createPlayer: (ref, slot, imp, version) =>
				createPlayer(eng.game, eng.gameData, ref, slot, imp, version),
			loadWindow(id, pack) {
				assert.equal(pack, "GUICG");
				// GUIScript LoadWindow returns the already-loaded window (GetWindow).
				if (opened.get(id) && manager.isOpenWindow(opened.get(id))) return opened.get(id);
				const win = createWindowFromChu(
					chu,
					chu.windows.findIndex((entry) => entry.windowId === id),
					{
						windowManager: manager,
						getString: eng.getString,
						getFont: eng.cache.peekBamFont,
						getBackgroundSprite: eng.cache.peekMosSprite,
						getAnimationFactory: eng.cache.peekBamFactory,
					},
				);
				opened.set(id, win);
				return win;
			},
		};
		t.after(() => {
			for (const win of opened.values()) if (manager.isOpenWindow(win)) win.close();
			resetCharGenCommon();
			resetCommonTables();
		});

		// CharGen.py:10–24 — reset the choices, create charbase in slot 1, step 1.
		vars.set("Class", 7);
		const window = charGenOnLoad(svc);
		assert.ok(window);
		const pc = eng.game.findPC(1);
		assert.ok(pc, "charbase joined party slot 1");
		assert.equal(eng.game.pcs.length, 1);
		for (const key of ["Gender", "Race", "Class", "Class Kit", "ImportedChar"])
			assert.equal(vars.get(key), 0, key);
		assert.equal(vars.get("Alignment"), null);
		assert.equal(vars.get("Step"), 1);
		const live = () => opened.get(0);
		const ids = [0, 1, 2, 3, 4, 5, 6, 7];
		assert.deepEqual(
			ids.map((id) => window.getControl(id).state),
			[ButtonState.UNPRESSED, ...Array(7).fill(ButtonState.DISABLED)],
		);
		assert.equal(window.getControl(0).isFocused(), true);
		assert.equal(window.getControl(8).state, ButtonState.DISABLED);
		assert.equal(window.getControl(8).buttonText(), eng.getString(13956));
		assert.equal(window.getControl(12).state, ButtonState.LOCKED);
		// CharGenCommon.py:41–43 sets the picture only when a BMP exists.
		const hasPortrait = eng.gameData.exists("NOPORTMD", extToType("bmp"), true);
		assert.equal(pictures[0], hasPortrait ? "NOPORTMD" : undefined);
		assert.equal(window.getControl(15).buttonText(), eng.getString(13727));
		assert.equal(window.getControl(16).state, ButtonState.DISABLED);
		assert.equal(window.getControl(11).hotKey.key, GEM_KEY.ESCAPE);
		assert.equal(window.getControl(9).queryText(), eng.getString(16575));

		// Re-entering CharGen replaces the slot's actor instead of adding one.
		charGenOnLoad(svc);
		assert.equal(eng.game.pcs.length, 1);
		assert.notEqual(eng.game.findPC(1), pc);
		const hero = eng.game.findPC(1);

		// NextPress at step 1 disables Cancel and opens the gender window.
		window.getControl(0).performAction(ControlAction.Click);
		assert.equal(window.getControl(15).isDisabled(), true);
		assert.deepEqual(scripts.splice(0), ["GUICG1"]);
		importPress();
		assert.deepEqual(scripts.splice(0), ["GUICG24"]);

		// CharGen2 (:9–16) after picking a gender: race reset, step 2 summary.
		hero.setBase(IE.IE_SEX, 2);
		hero.setBase(IE.IE_RACE, 5);
		charGen2(svc);
		assert.equal(hero.getBase(IE.IE_RACE), 0);
		assert.equal(vars.get("Step"), 2);
		assert.equal(window.getControl(1).state, ButtonState.UNPRESSED);
		assert.equal(window.getControl(15).isDisabled(), false);
		assert.equal(window.getControl(15).buttonText(), eng.getString(8159));
		assert.equal(
			window.getControl(9).queryText(),
			`${eng.getString(12135)}: ${eng.getString(1051)}\n`,
		);
		nextPress();
		assert.deepEqual(scripts.splice(0), ["GUICG8"]);

		// CharGen3 (:9–23): class, kit and levels reset; race shows its UPPERCASE name.
		const humanRow = tables.Races.findTableValue("ID", 1);
		hero.setBase(IE.IE_RACE, 1);
		hero.setBase(IE.IE_CLASS, 2);
		hero.setBase(IE.IE_LEVEL2, 4);
		charGen3(svc);
		assert.equal(hero.getBase(IE.IE_CLASS), 0);
		assert.equal(hero.getBase(IE.IE_LEVEL2), 0);
		assert.ok(
			window
				.getControl(9)
				.queryText()
				.includes(
					`${eng.getString(1048)}: ${eng.getString(tables.Races.queryFieldAsStrRef(humanRow, "UPPERCASE"))}\n`,
				),
		);
		nextPress();
		assert.deepEqual(scripts.splice(0), ["GUICG2"]);
		backPress();
		assert.deepEqual(scripts.splice(0), ["CharGen2"]);
		// BackPress closes the overview (CharGenCommon.py:306–308); the next step reloads it.
		assert.equal(manager.isOpenWindow(window), false);

		// CharGen4 (:9–17) and CharGen5 (:10–25).
		hero.setBase(IE.IE_CLASS, 2);
		hero.setBase(IE.IE_LEVEL, 1);
		hero.setBase(IE.IE_REPUTATION, 50);
		charGen4(svc);
		assert.equal(hero.getBase(IE.IE_REPUTATION), 0);
		assert.equal(vars.get("Alignment"), null);
		hero.setBase(IE.IE_ALIGNMENT, 0x11);
		hero.setBase(IE.IE_STR, 18);
		hero.setBase(IE.IE_STREXTRA, 40);
		charGen5(svc);
		assert.equal(hero.getBase(IE.IE_STR), 0);
		assert.equal(hero.getBase(IE.IE_STREXTRA), 0);
		assert.equal(vars.get("Ability 0"), 0);
		assert.equal(vars.get("Ability -1"), 0);
		const alignRow = tables.Aligns.findTableValue(3, 0x11);
		assert.ok(
			live()
				.getControl(9)
				.queryText()
				.endsWith(
					`${eng.getString(1049)}: ${eng.getString(tables.Aligns.queryFieldAsStrRef(alignRow, 2))}\n`,
				),
		);

		// Step 7 lists exceptional strength, known spells and weapon proficiencies.
		hero.setBase(IE.IE_STR, 18);
		hero.setBase(IE.IE_STREXTRA, 76);
		const prof = eng.gameData.loadTable("weapprof");
		const profStat = prof.queryFieldSigned(8, 0);
		hero.setBase(profStat, 2);
		hero.spellbook.addKnownSpell(new CREKnownSpell("SPWI112", 0, IE_SPELL_TYPE_WIZARD));
		displayOverview(7, svc);
		const text = live().getControl(9).queryText();
		const strName = eng.getString(tables.Ability.queryFieldAsStrRef(0, 2));
		assert.ok(text.includes(`${strName}: 18/76\n`), text);
		assert.ok(text.includes(`${eng.getString(11027)}\n`));
		assert.ok(text.includes(eng.getString(eng.gameData.getSpell("SPWI112", true).SpellName)));
		assert.ok(text.includes(`${eng.getString(prof.queryFieldSigned(8, 1))} ++\n`));
		assert.equal(live().getControl(6).state, ButtonState.UNPRESSED);
		nextPress();
		assert.deepEqual(scripts.splice(0), ["GUICG13"]);

		// Step 9 names the character and enables Accept and Biography.
		tokens.set("CHARNAME", "Hero");
		displayOverview(9, svc);
		assert.ok(
			live()
				.getControl(9)
				.queryText()
				.startsWith(`${eng.getString(1047)}: Hero\n`),
		);
		assert.equal(live().getControl(8).state, ButtonState.UNPRESSED);
		assert.equal(live().getControl(16).state, ButtonState.UNPRESSED);
		live().getControl(16).performAction(ControlAction.Click);
		live().getControl(8).performAction(ControlAction.Click);
		assert.deepEqual(scripts.splice(0), ["GUICG23", "CharGenEnd"]);
		importPress();
		assert.deepEqual(scripts.splice(0), ["ImportFile"]);
		assert.equal(tokens.get("NextScript"), "CharGen9");

		// Start over keeps the actor and clears the portraits; Cancel at step 1 frees it.
		cancelPress();
		assert.deepEqual(scripts.splice(0), ["CharGen"]);
		assert.equal(tokens.get("LargePortrait"), "");
		displayOverview(1, svc);
		cancelPress();
		assert.equal(manager.isOpenWindow(live()), false);
		assert.equal(eng.game.findPC(1), null);
		assert.equal(eng.game.pcs.length, 0);
	});
}

test("SetCreatureStat routes AC, THAC0 and ExtraSettings and derives stats", async () => {
	const { setCreatureStat } = await import("../src/plugins/GUIScript/GUIScript.js");
	const calls = [];
	const actor = {
		AC: { SetNatural: (v) => calls.push(["ac", v]) },
		ToHit: { SetBase: (v) => calls.push(["tohit", v]) },
		PCStats: { ExtraSettings: [0, 0, 0, 0, 0] },
		applyExtraSettings: () => calls.push(["extra"]),
		setBase: (s, v) => calls.push(["base", s, v]),
		setBaseNoPCF: (s, v) => calls.push(["nopcf", s, v]),
		createDerivedStats: () => calls.push(["derived"]),
		getStat: () => 0,
	};
	assert.equal(setCreatureStat(actor, IE.IE_ARMORCLASS, 5), 1);
	assert.equal(setCreatureStat(actor, IE.IE_TOHIT, 17), 1);
	assert.equal(setCreatureStat(actor, EXTRASETTINGS | 3, 2), 1);
	assert.equal(actor.PCStats.ExtraSettings[3], 2);
	assert.equal(setCreatureStat(actor, IE.IE_RACE, 1), 1);
	assert.equal(setCreatureStat(actor, IE.IE_RACE, 2, false), 1);
	assert.deepEqual(calls, [
		["ac", 5],
		["tohit", 17],
		["extra"],
		["base", IE.IE_RACE, 1],
		["derived"],
		["nopcf", IE.IE_RACE, 2],
		["derived"],
	]);
	assert.equal(setCreatureStat({ ...actor, PCStats: null }, EXTRASETTINGS | 1, 1), 0);
});

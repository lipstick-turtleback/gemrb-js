// SPDX-License-Identifier: GPL-2.0-or-later
// Interface::HandleFlags CHANGESCRIPT (Interface.cpp:889–893) runs the ported
// chargen scripts by name: SetNextScript → LoadScript → RunFunction(OnLoad).
//
// This file is ONE `test()` per edition on purpose: it is the single span the
// ledger's `R20-TEST-04` asked for — `setNextScript("CharGen")` (what Start2.py's
// NewSingle does) → every GUICG chooser window → `CharGenEnd` →
// `assert.ok(getQuitFlag() & QuitFlags.ENTERGAME)` → the export-only branch →
// `ExportFile`. Do not split it into per-screen tests: the value is that no
// screen can start passing while a later one silently stops being reached
// (r2226 verified the span and recorded it, `docs/engine/found-issues.md`).

import assert from "node:assert/strict";
import test from "node:test";
import {
	bootEngine,
	createWindowFromChu,
	extToType,
	parseChu,
	WindowManager,
} from "@gemrb-js/engine";
import { GFFlags } from "@gemrb-js/formats/core/globals.js";
import { MemoryFilesystem } from "@gemrb-js/formats/core/Resources/memory-fs.js";
import { getInstance } from "@gemrb-js/formats/core/RNG.js";
import { setPlatformFilesystem } from "@gemrb-js/formats/core/System/VFS.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { nodeCompression } from "@gemrb-js/platform-node/compression";
import { NodeFilesystem } from "@gemrb-js/platform-node/filesystem";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import { ButtonState } from "../src/core/GUI/Button.js";
import { ControlAction } from "../src/core/GUI/Control.js";
import { EventMgr, GEM_KEY, GEM_MB, GEM_MOD } from "../src/core/GUI/EventMgr.js";
import { getGuiDictionary, getScriptingView } from "../src/core/GUI/GUIScriptInterface.js";
import {
	getNextScript,
	getQuitFlag,
	QuitFlags,
	setFeature,
	setNextScript,
	setQuitFlag,
} from "../src/core/Interface.js";
import { CREVersion } from "../src/core/versions.js";
import { getCharGenWindow, resetCharGenCommon } from "../src/GUIScripts/CharGenCommon.js";
import { loadCommonTables, resetCommonTables } from "../src/GUIScripts/CommonTables.js";
import { calcLimits, rollAbilityScores } from "../src/GUIScripts/GUICG4.js";
import { importCharacter, putCharacter } from "../src/plugins/CREImporter/CREImporter.js";
import { GTV, tableGetValue } from "../src/plugins/GUIScript/GUIScript.js";

test("GUICG4 bounds both rejection loops and respects fixed and exceptional rolls", () => {
	const ranges = (minimum, maximum, add = 0) =>
		Array.from({ length: 6 }, () => ({ minimum, maximum, add }));
	const never = () => assert.fail("unreachable or fixed rolls need no dice");
	assert.equal(rollAbilityScores(ranges(19, 20), false, never), null);
	assert.equal(rollAbilityScores(ranges(3, 18, -6), false, never), null);
	assert.equal(
		rollAbilityScores(ranges(9, 18), false, () => 3),
		null,
	);
	assert.equal(
		rollAbilityScores(ranges(3, 18), false, () => 3),
		null,
	);
	assert.equal(rollAbilityScores(ranges(12, 12), false, never).total, 72);
	assert.equal(rollAbilityScores(ranges(12, 12), true, never).total, 108);
	const draws = [2, 12, 12, 12, 12, 12, 12, 15, 12, 12, 12, 12, 12];
	assert.deepEqual(
		rollAbilityScores(ranges(3, 18), false, () => draws.shift()),
		{
			scores: [15, 12, 12, 12, 12, 12],
			total: 75,
		},
	);
});

function withStalledDice(action) {
	const rng = getInstance();
	const rand = rng.rand;
	try {
		rng.rand = () => 1;
		action();
	} finally {
		rng.rand = rand;
	}
}

const click = (button) => {
	const ev = { button: GEM_MB.ACTION, mod: 0, repeats: 1 };
	button.onMouseDown({ x: 1, y: 1 }, ev);
	button.onMouseUp({ x: 1, y: 1 }, ev);
};

for (const [edition, install, env] of [
	["classic", "bg2-demo/game", "GRB_TEST_DATA"],
	["EE", "Baldur's Gate II Enhanced Edition", "GRB_TEST_EE"],
]) {
	test(`BG2 ${edition} SetNextScript runs the chargen scripts by name`, {
		skip: process.env[env] !== "1" && `set ${env}=1 to use local game data`,
	}, async (t) => {
		const path = gameFolder(`${install}/`);
		const installFilesystem = new NodeFilesystem(path);
		const characters = new MemoryFilesystem();
		const filesystem = new Proxy(installFilesystem, {
			get(target, key) {
				const method = Reflect.get(target, key);
				if (typeof method !== "function") return method;
				return (entry, ...args) => {
					const dir = typeof entry === "string" && entry.split("/")[0].toLowerCase();
					if ((dir === "characters" || dir === "test-profile") && key in characters) {
						return characters[key](entry, ...args);
					}
					return method.call(target, entry, ...args);
				};
			},
		});
		const eng = await bootEngine({
			filesystem,
			compression: nodeCompression,
			config: { gamePath: path },
			userProfilePath: "test-profile",
			writeCharacterFile(name, bytes) {
				characters.addFile(name, bytes);
				return true;
			},
			logger: {
				warning() {},
				debug() {},
				message() {},
				error() {},
				once() {},
				getLevel: () => 0,
			},
		});
		loadCommonTables(eng.gameData);
		const chu = parseChu(eng.scheduler.getBytesSync("GUICG", extToType("chu")), "GUICG");
		const manager = new WindowManager();
		const events = new EventMgr({ windowManager: manager });
		manager.setEventMgr(events);
		const loaded = [];
		const windows = [];
		const latest = () => windows.at(-1);
		const isEE = edition === "EE";
		// Start.py:35–41 sets this before Start2. The test enters CharGen directly.
		if (!isEE) setFeature(GFFlags.ALL_STRINGS_TAGGED);
		eng.guiHooks.windowServices = {
			getFont: (name) => eng.getFont(name) ?? eng.cache.peekBamFont(name),
			loadWindow(id, pack) {
				loaded.push(`${pack}:${id}`);
				const layout =
					pack === "GUICG"
						? chu
						: parseChu(eng.scheduler.getBytesSync(pack, extToType("chu")), pack);
				const win = createWindowFromChu(
					layout,
					layout.windows.findIndex((entry) => entry.windowId === id),
					{
						windowManager: manager,
						getString: eng.getString,
						getFont: (name) => eng.getFont(name) ?? eng.cache.peekBamFont(name),
						getBackgroundSprite: eng.cache.peekMosSprite,
						getAnimationFactory: eng.cache.peekBamFactory,
					},
				);
				win.focus();
				windows.push(win);
				return win;
			},
		};
		t.after(() => {
			manager.closeAllWindows?.();
			resetCharGenCommon();
			resetCommonTables();
			setPlatformFilesystem(null);
		});

		// Start2.NewSingle (Start2.py:124–131): PlayMode, Slot, then CharGen.
		const vars = getGuiDictionary();
		vars.set("PlayMode", 0);
		vars.set("Slot", 1);
		setNextScript("CharGen");
		eng.pumpFlags();
		assert.deepEqual(loaded.splice(0), ["GUICG:0"]);
		const pc = eng.game.findPC(1);
		assert.ok(pc, "CharGen created the charbase actor");
		assert.equal(vars.get("Step"), 1);
		assert.equal(eng.guiScriptSvc().getVar("Alignment"), null);

		// Gender → GUICG1; Done → GUIPortraitCommon's chargen mode (GUICG 11).
		getCharGenWindow().getControl(0).performAction(ControlAction.Click);
		eng.pumpFlags();
		assert.deepEqual(loaded.splice(0), ["GUICG:1"]);
		const genderWin = latest();
		click(genderWin.getControl(3)); // female
		genderWin.getControl(0).performAction(ControlAction.Click);
		eng.pumpFlags();
		assert.equal(pc.getBase(IE.IE_SEX), 2);
		assert.deepEqual(loaded.splice(0), ["GUICG:11"]);
		const portraitWin = latest();
		const pictures = eng.gameData.loadTable("PICTURES");
		const tokens0 = eng.getTokenDictionary();
		portraitWin.getControl(3).performAction(ControlAction.Click); // next portrait
		const queryFieldSigned = pictures.queryFieldSigned;
		const rowCount = pictures.getRowCount();
		let visited = 0;
		try {
			pictures.queryFieldSigned = () => {
				assert.ok(++visited <= rowCount, "portrait next must stop after one cycle");
				return 1;
			};
			portraitWin.getControl(3).performAction(ControlAction.Click);
			assert.equal(visited, rowCount);
			visited = 0;
			portraitWin.getControl(2).performAction(ControlAction.Click);
			assert.equal(visited, rowCount);
		} finally {
			pictures.queryFieldSigned = queryFieldSigned;
		}
		portraitWin.getControl(0).performAction(ControlAction.Click); // Done
		const large = tokens0.get("LargePortrait");
		const portraitRow = pictures.getRowIndex(large.slice(0, -1));
		assert.ok(portraitRow >= 0, `LargePortrait ${large} names a PICTURES row`);
		assert.equal(pictures.queryFieldSigned(portraitRow, 0), 2, "a female portrait");
		assert.equal(tokens0.get("SmallPortrait"), `${large.slice(0, -1)}S`);
		eng.pumpFlags(); // CharGen2
		assert.deepEqual(loaded.splice(0), ["GUICG:0"]);
		assert.equal(vars.get("Step"), 2);

		// Each later step script resolves by name and redisplays the overview.
		pc.setBase(IE.IE_RACE, 5);
		setNextScript("CharGen2");
		eng.pumpFlags();
		assert.equal(vars.get("Step"), 2);
		assert.equal(pc.getBase(IE.IE_RACE), 0);
		assert.deepEqual(loaded.splice(0), ["GUICG:0"]);
		setNextScript("GUICG8");
		eng.pumpFlags();
		assert.deepEqual(loaded.splice(0), ["GUICG:8"]);

		// GUICG22 (kit): a human fighter lists FIGHTER's kits; Done stores IE_KIT.
		const tables = loadCommonTables(eng.gameData);
		const classIndex = (name) => tables.Classes.getRowIndex(name) + 1;
		const kitIds = isEE ? "KITIDS" : "UNUSABLE";
		pc.setBase(IE.IE_RACE, 1);
		pc.setBase(IE.IE_HITPOINTS, classIndex("FIGHTER") - 1); // GUICG2 SetClass guard
		setNextScript("GUICG22");
		eng.pumpFlags();
		assert.deepEqual(loaded.splice(0), ["GUICG:22"]);
		const kitWin = latest();
		const kittable = eng.gameData.loadTable(
			String(tableGetValue(eng.gameData.loadTable("kittable"), "FIGHTER", "HUMAN")),
		);
		const firstKit = tableGetValue(kittable, 1, 0);
		assert.ok(firstKit > 0, "fighter kit table has kits");
		assert.equal(vars.get("Class Kit"), tableGetValue(kittable, 0, 0) || 0);
		const second = kitWin.getControl(2);
		assert.equal(
			second.buttonText(),
			eng.getString(tableGetValue(tables.KitList, firstKit, 1, GTV.INT) >>> 0),
		);
		click(second);
		assert.equal(vars.get("ButtonPressed"), 1);
		assert.equal(vars.get("Class Kit"), firstKit);
		kitWin.getControl(7).performAction(ControlAction.Click);
		eng.pumpFlags();
		assert.equal(
			pc.getBase(IE.IE_KIT),
			tableGetValue(tables.KitList, tables.KitList.getRowName(firstKit), kitIds) >>> 0,
		);
		loaded.splice(0);

		// KITRACE-1: clsrcreq.2da keeps the dwarven defender for dwarves
		const defender = [...Array(kittable.getRowCount()).keys()].findIndex((row) => {
			const kit = tableGetValue(kittable, row, 0);
			return tableGetValue(tables.KitList, kit, "ROWNAME") === "DWARVEN_DEFENDER";
		});
		if (isEE) assert.ok(defender > 0 && defender < 10, `the defender is kit ${defender}`);
		for (const [raceId, allowed] of defender > 0
			? [
					[3, false], // half-elf
					[4, true], // dwarf
				]
			: []) {
			pc.setBase(IE.IE_RACE, raceId);
			pc.setBase(IE.IE_HITPOINTS, classIndex("FIGHTER") - 1);
			setNextScript("GUICG22");
			eng.pumpFlags();
			const page = latest();
			const button = page.getControl(defender < 4 ? defender + 1 : defender + 5);
			assert.equal(button.state !== ButtonState.DISABLED, allowed, `race ${raceId}`);
			page.close();
		}
		loaded.splice(0);

		// GUICG22 for a mage lists the schools with the generalist preselected.
		pc.setBase(IE.IE_HITPOINTS, classIndex("MAGE") - 1);
		setNextScript("GUICG22");
		eng.pumpFlags();
		const schools = latest();
		assert.equal(vars.get("Class Kit"), 0);
		assert.equal(vars.get("MAGESCHOOL"), 0);
		assert.equal(schools.getControl(1).state, ButtonState.SELECTED);
		schools.getControl(8).performAction(ControlAction.Click);
		eng.pumpFlags();
		assert.deepEqual(loaded.splice(-1), ["GUICG:2"]);
		latest().close();
		loaded.splice(0);

		// GUICG10 (multiclass): a half-elf sees the clsrcreq-allowed multiclasses.
		pc.setBase(IE.IE_RACE, 3);
		setNextScript("GUICG10");
		eng.pumpFlags();
		assert.deepEqual(loaded.splice(0), ["GUICG:10"]);
		const mc = latest();
		assert.equal(mc.getControl(0).isDisabled(), true);
		const multis = [];
		for (let i = 0; i < tables.Classes.getRowCount(); i++) {
			const name = tables.Classes.getRowName(i);
			if (tables.Classes.queryFieldSigned(name, "MULTI") !== 0) multis.push([i, name]);
		}
		const race = tables.Races.getRowName(tables.Races.findTableValue("ID", 3));
		const clsrcreq = eng.gameData.loadTable("clsrcreq");
		const [row, name] = multis[0];
		const first = mc.getControl(2);
		assert.equal(
			first.buttonText(),
			eng.getString(tables.ClassText.queryFieldAsStrRef(name, "LOWER")),
		);
		assert.equal(first.state === ButtonState.DISABLED, clsrcreq.queryFieldSigned(name, race) === 0);
		const allowedIdx = multis.findIndex(([, n]) => clsrcreq.queryFieldSigned(n, race) !== 0);
		assert.ok(allowedIdx >= 0);
		click(mc.getControl(allowedIdx + 2));
		assert.equal(vars.get("Class"), multis[allowedIdx][0] + 1);
		assert.equal(mc.getControl(0).isDisabled(), false);
		mc.getControl(0).performAction(ControlAction.Click);
		eng.pumpFlags();
		assert.equal(
			pc.getBase(IE.IE_CLASS),
			tables.ClassText.queryFieldSigned(multis[allowedIdx][1], "CLASSID"),
		);
		assert.ok(pc.getBase(IE.IE_LEVEL2) > 0, "multiclass second level assigned");
		void row;

		// GUICG4 (abilities): rolls within CalcLimits, redistributes, stores/recalls.
		loaded.splice(0);
		pc.setBase(IE.IE_RACE, 1);
		pc.setBase(IE.IE_CLASS, tables.ClassText.queryFieldSigned("FIGHTER", "CLASSID"));
		pc.setBase(IE.IE_KIT, 0);
		// An unsuccessful initial roll must leave a reachable overview.
		withStalledDice(() => {
			setNextScript("GUICG4");
			eng.pumpFlags();
		});
		assert.equal(getNextScript(), "CharGen5");
		eng.pumpFlags();
		assert.deepEqual(loaded.splice(0), ["GUICG:4", "GUICG:0"]);
		setNextScript("GUICG4");
		eng.pumpFlags();
		assert.deepEqual(loaded.splice(0), ["GUICG:4"]);
		const ab = latest();
		let total = 0;
		for (let i = 0; i < 6; i++) {
			const { minimum, maximum } = calcLimits(i);
			const v = vars.get(`Ability ${i}`);
			assert.ok(v >= minimum && v <= maximum, `ability ${i}=${v} in [${minimum},${maximum}]`);
			total += v;
		}
		assert.ok(total >= 75);
		assert.equal(vars.get("Ability -1"), 0);
		assert.ok(vars.get("StrExtra") >= 1 && vars.get("StrExtra") <= 100, "fighters roll 18/xx");
		assert.equal(ab.getControl(0).state, ButtonState.UNPRESSED);
		// GUICG4.py:205–209 relabels only for IsBG2 (classic); EE keeps its labels.
		assert.equal(
			ab.getControl(30).buttonText(),
			isEE ? "" : eng.getString(tables.Ability.queryFieldAsStrRef(0, 0)),
		);
		assert.equal(Boolean(ab.getControl(0x10000009)), isEE);
		// lower an ability above its minimum: one point to distribute, Done locks
		const lowIdx = [0, 1, 2, 3, 4, 5].find((i) => vars.get(`Ability ${i}`) > calcLimits(i).minimum);
		const before = vars.get(`Ability ${lowIdx}`);
		const title = () => ab.getControl(0x10000000).queryText();
		assert.equal(title(), `${eng.getString(11976)}: ${total}`);
		click(ab.getControl(lowIdx * 2 + 16));
		assert.equal(vars.get(`Ability ${lowIdx}`), before, "no points to spend");
		click(ab.getControl(lowIdx * 2 + 17));
		assert.equal(vars.get(`Ability ${lowIdx}`), before - 1);
		assert.equal(vars.get("Ability -1"), 1);
		assert.equal(ab.getControl(0).state, ButtonState.DISABLED);
		assert.equal(ab.getControl(0x10000002).queryText(), "1");
		const bounds = calcLimits(lowIdx);
		assert.equal(eng.getTokenDictionary().get("MINIMUM"), String(bounds.minimum));
		assert.equal(eng.getTokenDictionary().get("MAXIMUM"), String(bounds.maximum));
		const help = ab.getControl(29).queryText();
		assert.ok(help.trim().length > 0);
		if (!isEE) {
			assert.ok(help.includes(`Minimum: ${bounds.minimum}`));
			assert.ok(help.includes(`Maximum: ${bounds.maximum}`));
		}
		assert.doesNotMatch(help, /<(MINIMUM|MAXIMUM)>/i);
		const snapshot = () => ({
			total: title(),
			extra: vars.get("StrExtra"),
			done: ab.getControl(0).state,
			values: Array.from({ length: 7 }, (_, i) => vars.get(`Ability ${i - 1}`)),
			labels: Array.from({ length: 7 }, (_, i) => ab.getControl(0x10000002 + i).queryText()),
		});
		const saved = snapshot();
		events.dispatchEvent(EventMgr.createKeyEvent(GEM_KEY.RETURN, true));
		assert.deepEqual(snapshot(), saved, "Enter cannot submit unassigned points");
		withStalledDice(() => click(ab.getControl(2)));
		assert.deepEqual(snapshot(), saved, "stalled dice preserve the current roll");
		for (const id of [0, 2, 3, 4, 5, 6, 7, 8, ...(isEE ? [40] : [])]) {
			const label = ab.getControl(0x10000000 + id);
			let blits = 0;
			label.drawSelf(
				{
					blitSpriteRegion() {
						blits++;
					},
				},
				label.frame,
			);
			assert.ok(blits > 0, `ability label ${id} draws glyphs`);
		}
		click(ab.getControl(37)); // store
		assert.equal(ab.getControl(38).state, ButtonState.UNPRESSED);
		click(ab.getControl(lowIdx * 2 + 16));
		assert.equal(vars.get(`Ability ${lowIdx}`), before);
		assert.equal(vars.get("Ability -1"), 0);
		events.dispatchEvent(EventMgr.createKeyEvent("8".charCodeAt(0), true, GEM_MOD.CTRL));
		assert.equal(ab.getControl(0x10000003).queryText(), "18/00");
		assert.equal(title(), `${eng.getString(11976)}: 108`);
		click(ab.getControl(2)); // reroll
		assert.equal(vars.get("Ability -1"), 0);
		click(ab.getControl(38)); // recall
		assert.deepEqual(snapshot(), saved, "recall restores every label and score");
		assert.equal(title(), `${eng.getString(11976)}: ${total}`);
		assert.equal(ab.getControl(0x10000002).queryText(), "1");
		assert.equal(ab.getControl(0).state, ButtonState.DISABLED);
		assert.equal(vars.get(`Ability ${lowIdx}`), before - 1);
		assert.equal(vars.get("Ability -1"), 1);
		click(ab.getControl(lowIdx * 2 + 16));
		const rolled = [0, 1, 2, 3, 4, 5].map((i) => vars.get(`Ability ${i}`));
		click(ab.getControl(0));
		eng.pumpFlags();
		for (let i = 0; i < 6; i++)
			assert.equal(pc.getBase(tables.Ability.queryFieldSigned(i, 3)), rolled[i]);
		assert.equal(pc.getBase(IE.IE_STREXTRA), vars.get("StrExtra"));
		assert.deepEqual(loaded.splice(0), ["GUICG:0"]); // CharGen6 redisplays the overview

		const tokens = eng.getTokenDictionary();
		tokens.set("CHARNAME", "Hero");
		const openBiography = () => {
			const review = getCharGenWindow();
			click(review.getControl(16));
			eng.pumpFlags();
			assert.deepEqual(loaded.splice(0), ["GUICG:23"]);
			const editor = latest();
			assert.equal(editor.frame.y + editor.frame.h, review.frame.y + review.frame.h);
			const area = editor.getControl(3);
			assert.equal(getScriptingView("BIO", 0), area);
			assert.equal(editor.getControl(5), null);
			assert.equal(editor.focusedView(), area);
			assert.equal(area.isEditable(), true);
			return [editor, area];
		};
		setNextScript("CharGen9");
		eng.pumpFlags();
		assert.deepEqual(loaded.splice(0), ["GUICG:0"]);
		let [editor, area] = openBiography();
		assert.equal(area.queryText(), isEE ? eng.getString(15882) : "");
		click(editor.getControl(4));
		assert.equal(area.queryText(), "");
		assert.equal(editor.focusedView(), area);
		events.dispatchEvent(EventMgr.createTextEvent("A tale from Candlekeep"));
		assert.equal(area.queryText(), "A tale from Candlekeep");
		click(editor.getControl(1));
		eng.pumpFlags();
		assert.equal(manager.isOpenWindow(editor), false);
		assert.equal(getScriptingView("BIO", 0), null);
		assert.equal(tokens.get("BIO"), "A tale from Candlekeep");
		assert.deepEqual(loaded.splice(0), ["GUICG:0"]);
		[editor, area] = openBiography();
		assert.equal(area.queryText(), "A tale from Candlekeep");
		click(editor.getControl(4));
		events.dispatchEvent(EventMgr.createKeyEvent(GEM_KEY.ESCAPE, true));
		eng.pumpFlags();
		assert.equal(manager.isOpenWindow(editor), false);
		assert.equal(tokens.get("BIO"), "A tale from Candlekeep");
		assert.deepEqual(loaded.splice(0), ["GUICG:0"]);

		// CharGenEnd.py:18–150: reputation, saves, THAC0, lore, HP,
		// abilities, gold, EA, identity, then GemRB.EnterGame raises QF_ENTERGAME.
		loaded.splice(0);
		pc.setBase(IE.IE_ALIGNMENT, 0x11);
		pc.setBase(IE.IE_LEVEL, 1);
		pc.setBase(IE.IE_LEVEL2, 0);
		pc.setBase(IE.IE_KIT, 0);
		pc.setBase(IE.IE_CLASS, tables.ClassText.queryFieldSigned("FIGHTER", "CLASSID"));
		for (let i = 0; i < 5; i++) pc.setBase(IE.IE_SAVEVSDEATH + i, 20);
		pc.setBase(IE.IE_TOHIT, 20);
		vars.set("ImportedChar", 0);
		setNextScript("CharGenEnd");
		eng.pumpFlags();
		const rep = tableGetValue(
			eng.gameData.loadTable("repstart"),
			tables.Aligns.findTableValue(3, 0x11),
			0,
		);
		assert.equal(pc.getBase(IE.IE_REPUTATION), rep * 10);
		assert.equal(eng.game.reputation, rep * 10);
		assert.equal(pc.getBase(IE.IE_NUMBEROFATTACKS), 2);
		const saveTable = eng.gameData.loadTable(
			tableGetValue(tables.Classes, "FIGHTER", "SAVE", GTV.STR),
		);
		for (let row = 0; row < 5; row++)
			assert.equal(pc.getBase(IE.IE_SAVEVSDEATH + row), tableGetValue(saveTable, row, 0, GTV.INT));
		assert.equal(
			pc.getBase(IE.IE_TOHIT),
			tableGetValue(eng.gameData.loadTable("THAC0"), "FIGHTER", "1", GTV.INT),
		);
		assert.ok(pc.getBase(IE.IE_MAXHITPOINTS) > 0);
		// NEWHP-1: unhurt, also with the bonus of the constitution, which only the shown maximum has
		assert.equal(pc.getBase(IE.IE_HITPOINTS), pc.getStat(IE.IE_MAXHITPOINTS));
		const gold = eng.gameData.loadTable("strtgold");
		const [rolls, sides, bonus, mult] = ["ROLLS", "SIDES", "MODIFIER", "MULTIPLIER"].map((c) =>
			tableGetValue(gold, "FIGHTER", c, GTV.INT),
		);
		const g = eng.game.partyGold; // pcf_gold: the hero is in the party already
		assert.ok(g >= (rolls + bonus) * mult && g <= (rolls * sides + bonus) * mult, `gold ${g}`);
		assert.equal(pc.getBase(IE.IE_EA), 2);
		assert.equal(pc.getName?.(0) ?? pc.LongName ?? pc.getLongName?.(), "Hero");
		assert.equal(pc.StrRefs[74], 62016);
		assert.equal(eng.getString(pc.StrRefs[74]), "A tale from Candlekeep");
		const exportDir = isEE ? "test-profile/gemrb/characters" : "characters";
		const backup = characters.openSync(`${exportDir}/gembak.chr`);
		assert.equal(new TextDecoder().decode(backup.readSync(0, 8)), "CHR V2.0");
		const biography = characters.openSync(`${exportDir}/gembak.bio`);
		assert.equal(
			new TextDecoder().decode(biography.readSync(0, biography.size)),
			"A tale from Candlekeep",
		);
		characters.unlinkSync(`${exportDir}/gembak.chr`);
		assert.ok(getQuitFlag() & QuitFlags.ENTERGAME, "EnterGame queued");
		assert.equal(manager.isOpenWindow(getCharGenWindow()), false); // CharGenEnd.py:128
		setQuitFlag(getQuitFlag() & ~QuitFlags.ENTERGAME);
		loaded.splice(0);

		// CharGenEnd's export-only branch opens GUICG:21 instead of entering gameplay.
		vars.delete("PlayMode");
		const existingExport = `${exportDir}/Existing.chr`;
		characters.addFile(existingExport, backup.readSync(0, backup.size));
		setNextScript("CharGenEnd");
		eng.pumpFlags();
		assert.equal(getNextScript(), "ExportFile");
		assert.equal(getQuitFlag() & QuitFlags.ENTERGAME, 0);
		assert.deepEqual(loaded.splice(0), []);
		eng.pumpFlags();
		assert.deepEqual(loaded.splice(0), ["GUICG:21"]);
		let exportWindow = latest();
		assert.equal(manager.modalWindow(), exportWindow);
		const filename = exportWindow.getControl(7);
		assert.equal(exportWindow.focusedView(), filename);
		assert.equal(exportWindow.getControl(0).isDisabled(), true);
		exportWindow.getControl(2).updateStateWithSelection(0);
		assert.equal(filename.queryText(), "Existing");
		assert.equal(exportWindow.getControl(0).isDisabled(), false);
		filename.setText("");
		events.dispatchEvent(EventMgr.createTextEvent("Hero"));
		assert.equal(filename.queryText(), "Hero");
		events.dispatchEvent(EventMgr.createKeyEvent(GEM_KEY.RETURN, true));
		assert.equal(manager.isOpenWindow(exportWindow), false);
		assert.equal(getNextScript(), isEE ? "Start2" : "Start");
		const exported = characters.openSync(`${exportDir}/Hero.chr`);
		const exportedPC = importCharacter(
			{ name: "Hero.chr", bytes: exported.readSync(0, exported.size) },
			pc.services,
			1,
		);
		assert.equal(exportedPC.getShortName(), "Hero");

		setNextScript("ExportFile");
		eng.pumpFlags();
		assert.deepEqual(loaded.splice(0), ["GUICG:21"]);
		exportWindow = latest();
		assert.equal(exportWindow.getControl(0).isDisabled(), true);
		events.dispatchEvent(EventMgr.createTextEvent("Abandon"));
		assert.equal(exportWindow.getControl(0).isDisabled(), false);
		events.dispatchEvent(EventMgr.createKeyEvent(GEM_KEY.ESCAPE, true));
		assert.equal(manager.isOpenWindow(exportWindow), false);
		assert.equal(getNextScript(), isEE ? "Start2" : "Start");
		assert.equal(characters.existsSync(`${exportDir}/Abandon.chr`), false);
		eng.pumpFlags();
		if (!isEE) eng.pumpFlags(); // Start selects SoA before its classic campaign menu.
		assert.deepEqual(loaded.splice(0), ["START:0"]);
		assert.equal(manager.isOpenWindow(getScriptingView("START2", 0)), true);
		getScriptingView("START2", 0).close();
		characters.unlinkSync(existingExport);
		characters.unlinkSync(`${exportDir}/Hero.chr`);
		vars.set("PlayMode", 0);

		pc.SmallPortrait = "TESTS";
		pc.PCStats.QuickSpells[0] = "SPWI101";
		const wrap = (name) => {
			pc.setName(name, 0);
			return putCharacter(pc);
		};
		characters.addFile("characters/Hero.chr", wrap("Game Hero"));
		const profileBytes = wrap("Profile Hero");
		characters.addFile("test-profile/gemrb/characters/Hero.chr", profileBytes);
		const importedHeader = importCharacter(
			{ name: "Hero.chr", bytes: profileBytes },
			pc.services,
			1,
		);
		assert.equal(importedHeader.PCStats.QuickSpells[0], "SPWI101");
		const invalidBytes = profileBytes.slice();
		new DataView(invalidBytes.buffer).setUint32(40, invalidBytes.length, true);
		assert.throws(
			() => importCharacter({ name: "Bad.chr", bytes: invalidBytes }, pc.services, 1),
			/Invalid embedded CRE offset/,
		);

		setNextScript("CharGen");
		eng.pumpFlags();
		assert.deepEqual(loaded.splice(0), ["GUICG:0"]);
		const openImportChooser = () => {
			click(getCharGenWindow().getControl(13));
			eng.pumpFlags();
			assert.deepEqual(loaded.splice(0), ["GUICG:24"]);
			assert.equal(manager.modalWindow(), latest());
			return latest();
		};
		click(openImportChooser().getControl(2));
		eng.pumpFlags();
		assert.deepEqual(loaded.splice(0), ["GUICG:20"]);
		assert.equal(latest().getControl(0).isDisabled(), true);
		events.dispatchEvent(EventMgr.createKeyEvent(GEM_KEY.ESCAPE, true));
		eng.pumpFlags();
		assert.deepEqual(loaded.splice(0), ["GUICG:0"]);
		click(openImportChooser().getControl(1));
		eng.pumpFlags();
		assert.deepEqual(loaded.splice(0), ["GUICG:20"]);
		const list = latest().getControl(2);
		assert.equal(latest().getControl(0).isDisabled(), true);
		list.updateStateWithSelection(0);
		assert.equal(list.queryText(), "Hero");
		assert.equal(latest().getControl(0).isDisabled(), false);
		events.dispatchEvent(EventMgr.createKeyEvent(GEM_KEY.RETURN, true));
		eng.pumpFlags();
		assert.deepEqual(loaded.splice(0), ["GUICG:0"]);
		const imported = eng.game.findPC(1);
		assert.notEqual(imported, pc);
		assert.equal(imported.creVersion, CREVersion.V1_1);
		assert.equal(imported.getShortName(), "Profile Hero");
		assert.equal(imported.PCStats.QuickSpells[0], "SPWI101");
		assert.equal(tokens.get("CHARNAME"), "Profile Hero");
		assert.equal(tokens.get("SmallPortrait").toUpperCase(), "TESTS");
		assert.equal(tokens.get("LargePortrait").toUpperCase(), "TESTM");
		assert.equal(vars.get("ImportedChar"), 1);
		assert.equal(vars.get("Step"), 7);
		characters.unlinkSync("test-profile/gemrb/characters/Hero.chr");
		assert.ok(eng.gameData.loadCreature("Hero", 2, true) >= 0);
		assert.equal(eng.game.findPC(2).getShortName(), "Game Hero");
	});
}

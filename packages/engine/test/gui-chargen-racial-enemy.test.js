// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import {
	bootEngine,
	createWindowFromChu,
	extToType,
	openRacialEnemyWindow,
	parseChu,
	WindowManager,
} from "@gemrb-js/engine";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { nodeCompression } from "@gemrb-js/platform-node/compression";
import { NodeFilesystem } from "@gemrb-js/platform-node/filesystem";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import { Button, ButtonState } from "../src/core/GUI/Button.js";
import { EventType, GEM_KEY, GEM_MB } from "../src/core/GUI/EventMgr.js";
import {
	getGuiDictionary,
	registerScriptableWindow,
	setGuiDictionary,
} from "../src/core/GUI/GUIScriptInterface.js";
import { Label } from "../src/core/GUI/Label.js";
import { ScrollBar } from "../src/core/GUI/ScrollBar.js";
import { Table } from "../src/core/Table.js";
import { loadCommonTables, resetCommonTables } from "../src/GUIScripts/CommonTables.js";

test("GUICG15 uses the class's table and disables blank and unused rows", (t) => {
	const priorDictionary = getGuiDictionary();
	setGuiDictionary(new Map());
	const tables = new Map([
		["clastext", new Table("2DA V1.0\n*\nCLASSID\nRANGER 12\n")],
		["clskills", new Table("2DA V1.0\n*\nHATERACE\nRANGER TESTHATE\n")],
		["TESTHATE", new Table("2DA V1.0\n0\nNAME ID DESCRIPTION\nBLANK 0 23 400\nOGRE 100 55 200\n")],
	]);
	const unused = new Table("2DA V1.0\n*\nVALUE\nROW 0\n");
	const gameData = {
		loadTable: (name) => tables.get(name) ?? unused,
		hasResource: (name) => tables.has(name),
	};
	loadCommonTables(gameData);
	const manager = new WindowManager();
	const overview = manager.makeWindow(new Region(30, 20, 160, 200));
	registerScriptableWindow(overview, "GUICG", 0);
	const window = manager.makeWindow(new Region(0, 0, 160, 140));
	registerScriptableWindow(window, "GUICG", 15);
	t.after(() => {
		window.close();
		overview.close();
		resetCommonTables();
		setGuiDictionary(priorDictionary);
	});
	const add = (id, ctrl) => {
		ctrl.controlId = id;
		window.addSubview(ctrl);
	};
	add(1, new ScrollBar(new Region(0, 0, 10, 60), []));
	add(2, new Label(new Region(0, 0, 100, 40)));
	for (let id = 4; id <= 16; id++) add(id, new Button(new Region(0, 0, 40, 20)));
	const pc = { getStat: () => 12 };
	const opened = openRacialEnemyWindow(pc, {
		gameData,
		getString: (ref) => `String ${ref}`,
		setNextScript: (script) => assert.fail(`Unexpected transition to ${script}`),
		loadWindow(id, pack) {
			assert.deepEqual([id, pack], [15, "GUICG"]);
			return window;
		},
	});
	assert.equal(opened, window);
	assert.deepEqual(window.getControl(1).getValueRange(), [0, 0]);
	assert.equal(window.getControl(6).isDisabled(), true);
	assert.equal(window.getControl(7).isDisabled(), false);
	assert.equal(window.getControl(7).buttonText(), "String 100");
	assert.equal(window.getControl(7).getValue(), 55);
	for (let id = 8; id <= 16; id++) {
		const button = window.getControl(id);
		assert.equal(button.isDisabled(), true);
		assert.equal(button.buttonText(), "");
	}
});

for (const [edition, install, env] of [
	["classic", "bg2-demo/game", "GRB_TEST_DATA"],
	["EE", "Baldur's Gate II Enhanced Edition", "GRB_TEST_EE"],
]) {
	test(`BG2 ${edition} stock GUICG15 scrolls and commits the selected race ID`, {
		skip: process.env[env] !== "1" && `set ${env}=1 to use local game data`,
	}, async (t) => {
		const priorDictionary = getGuiDictionary();
		t.after(() => {
			setGuiDictionary(priorDictionary);
			resetCommonTables();
		});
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
		const windows = [];
		const svc = {
			gameData: eng.gameData,
			getString: eng.getString,
			setNextScript: (name) => scripts.push(name),
			loadWindow(id, pack) {
				assert.equal(pack, "GUICG");
				windows.push(id);
				return createWindowFromChu(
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
			},
		};
		const overview = svc.loadWindow(0, "GUICG");
		t.after(() => overview.close());

		const fighter = eng.createPartyMember({ classId: 2, level: 1 });
		assert.equal(openRacialEnemyWindow(fighter, svc), null);
		assert.deepEqual(windows, [0]);
		assert.deepEqual(scripts.splice(0), ["GUICG7"]);

		const ranger = eng.createPartyMember({ classId: 12, level: 1 });
		const races = eng.gameData.loadTable(tables.ClassSkills.queryField("RANGER", "HATERACE"));
		const initialOffset = races.getRowCount() - 11;
		assert.ok(initialOffset > 0);
		const vars = getGuiDictionary();
		const window = openRacialEnemyWindow(ranger, svc);
		assert.ok(window);
		assert.deepEqual(
			[window.frame.x, window.frame.y],
			[overview.frame.x, overview.frame.y + overview.frame.h - window.frame.h],
		);
		assert.equal(manager.modalWindow(), null);
		const scrollbar = window.getControl(1);
		const description = window.getControl(2);
		const done = window.getControl(5);
		const first = window.getControl(6);
		const key = (target, keycode) =>
			target.dispatchEvent({ type: EventType.KeyDown, keycode, mod: 0 });

		assert.equal(window.getEventProxy(), scrollbar);
		assert.deepEqual(scrollbar.getValueRange(), [0, initialOffset]);
		// The list opens at its top (LISTTOP-1) and nothing is chosen (LASTPICK-1).
		assert.equal(vars.get("TopIndex"), 0);
		assert.equal(vars.get("HatedRace"), 0);
		for (let id = 6; id < 17; id++)
			assert.notEqual(window.getControl(id).state, ButtonState.SELECTED);
		assert.equal(first.buttonText(), eng.getString(races.queryFieldAsStrRef(0, 0)));
		assert.equal(description.queryText(), eng.getString(17256));
		assert.equal(done.isDisabled(), true);
		key(window, GEM_KEY.RETURN);
		assert.deepEqual(scripts, []);

		scrollbar.setValue(initialOffset);
		assert.equal(first.buttonText(), eng.getString(races.queryFieldAsStrRef(initialOffset, 0)));
		scrollbar.setValue(0);
		assert.equal(vars.get("TopIndex"), 0);
		assert.equal(first.buttonText(), eng.getString(races.queryFieldAsStrRef(0, 0)));
		const raceId = races.queryFieldSigned(0, 1);
		assert.notEqual(raceId, 0);
		const click = { button: GEM_MB.ACTION, mod: 0, repeats: 1 };
		const point = { x: 1, y: 1 };
		first.onMouseDown(point, click);
		first.onMouseUp(point, click);
		assert.equal(vars.get("HatedRace"), raceId);
		assert.equal(first.state, ButtonState.SELECTED);
		// Scrolling away and back keeps the choice (LASTPICK-1; upstream takes the last row shown).
		scrollbar.setValue(initialOffset);
		assert.equal(vars.get("HatedRace"), raceId);
		scrollbar.setValue(0);
		assert.equal(first.state, ButtonState.SELECTED);
		assert.equal(description.queryText(), eng.getString(races.queryFieldAsStrRef(0, 2)));
		assert.equal(done.isDisabled(), false);
		assert.equal(ranger.getBase(IE.IE_HATEDRACE), 0);
		key(window, GEM_KEY.RETURN);
		assert.equal(manager.isOpenWindow(window), false);
		assert.equal(ranger.getBase(IE.IE_HATEDRACE), raceId);
		assert.deepEqual(scripts.splice(0), ["GUICG7"]);

		const reopened = openRacialEnemyWindow(ranger, svc);
		assert.equal(reopened.getControl(5).isDisabled(), true);
		key(reopened, GEM_KEY.ESCAPE);
		assert.equal(manager.isOpenWindow(reopened), false);
		assert.equal(ranger.getBase(IE.IE_HATEDRACE), 0);
		assert.deepEqual(scripts, ["CharGen6"]);
	});
}

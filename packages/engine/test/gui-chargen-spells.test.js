// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import {
	bootEngine,
	createWindowFromChu,
	extToType,
	openCharGenSpellsWindow,
	parseChu,
	WindowManager,
} from "@grb/engine";
import { nodeCompression } from "@grb/platform-node/compression";
import { NodeFilesystem } from "@grb/platform-node/filesystem";
import { ButtonState } from "../src/core/GUI/Button.js";
import { ControlAction } from "../src/core/GUI/Control.js";
import { EventType, GEM_KEY } from "../src/core/GUI/EventMgr.js";
import {
	CREKnownSpell,
	IE_SPELL_TYPE_INNATE,
	IE_SPELL_TYPE_WIZARD,
} from "../src/core/Spellbook.js";
import { loadCommonTables, resetCommonTables } from "../src/GUIScripts/CommonTables.js";
import { IE } from "../src/includes/ie_stats.js";

for (const [edition, install, env] of [
	["classic", "bg2-demo/game", "GRB_TEST_DATA"],
	["EE", "Baldur's Gate II Enhanced Edition", "GRB_TEST_EE"],
]) {
	test(`BG2 ${edition} stock GUICG7 selects arcane spells and navigates`, {
		skip: process.env[env] !== "1" && `set ${env}=1 to use local game data`,
	}, async (t) => {
		t.after(resetCommonTables);
		const path = decodeURIComponent(
			new URL(`../../../_blobs_/${install}/`, import.meta.url).pathname,
		);
		const logger = {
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
			logger,
		});
		await eng.loadCampaignTemplate();
		loadCommonTables(eng.gameData);
		const chu = parseChu(eng.scheduler.getBytesSync("GUICG", extToType("chu")), "GUICG");
		const manager = new WindowManager();
		const scripts = [];
		const svc = {
			gameType: eng.gameType,
			gameData: eng.gameData,
			getString: eng.getString,
			getTokenDictionary: () => eng.getTokenDictionary(),
			setNextScript: (name) => scripts.push(name),
			loadWindow(id, pack) {
				assert.equal(pack, "GUICG");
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
		const main = svc.loadWindow(0, "GUICG");
		t.after(() => main.close());
		const fighter = eng.createPartyMember({ classId: 2, level: 1 });
		assert.equal(openCharGenSpellsWindow(fighter, svc), null);
		assert.deepEqual(scripts.splice(0), ["GUICG6"]);

		const mage = eng.createPartyMember({ classId: 1, level: 1 });
		mage.setBase(IE.IE_ALIGNMENT, 0x22);
		const book = mage.spellbook;
		const type = IE_SPELL_TYPE_WIZARD;
		const startingKnown = book.getKnownSpellsCount(type, 0);
		const click = (control) => control.performAction(ControlAction.Click);
		const show = () => openCharGenSpellsWindow(mage, svc);
		let picker = show();
		assert.ok(picker);
		assert.deepEqual(
			[picker.frame.x, picker.frame.y],
			[main.frame.x, main.frame.y + main.frame.h - picker.frame.h],
		);
		assert.equal(manager.modalWindow(), null, "recommended selection focuses its window");
		const remaining = () => Number(picker.getControl(0x1000001b).queryText());
		const recommendations = () => picker.getControl(edition === "EE" ? 43 : 30);
		const fillPage = () => {
			const scrollbar = picker.getControl(edition === "EE" ? 40 : 1000);
			scrollbar?.setValue(0);
			for (let id = 2; id <= 25 && remaining() > 0; id++) {
				const button = picker.getControl(id);
				if (button?.state === ButtonState.UNPRESSED) click(button);
			}
			assert.equal(remaining(), 0);
		};
		assert.equal(picker.getControl(0).isDisabled(), true);
		assert.equal(book.getKnownSpellsCount(type, 0), startingKnown);
		const initial = remaining();
		assert.ok(initial > 0);
		assert.equal(click(recommendations()), true);
		assert.ok(remaining() < initial, "recommendations spend picks");
		fillPage();
		assert.equal(click(picker.getControl(0)), true);
		assert.equal(book.getKnownSpellsCount(type, 0), startingKnown + initial);
		assert.equal(manager.isOpenWindow(picker), true, "another stock spell page follows");

		picker = show();
		assert.ok(picker);
		const learning = eng.gameData.loadTable("splwizkn", true);
		// The all-levels walk needs the empty book the classic cancel leaves behind. On BG2:EE
		// nothing wipes it (SPB-5), so its level-1 page keeps what the section above taught and
		// the walk is classic-only; the EE half is covered by that section.
		if (edition !== "EE") {
			for (let level = 1; level <= 9; level++) {
				const count = learning.queryFieldSigned("1", String(level));
				if (!count) continue;
				assert.equal(remaining(), count);
				fillPage();
				assert.equal(click(picker.getControl(0)), true);
				assert.equal(book.getKnownSpellsCount(type, level - 1), count);
			}
		}
		if (edition !== "EE") {
			assert.equal(manager.isOpenWindow(picker), false);
			assert.deepEqual(scripts, ["GUICG6"]);
		} else {
			assert.ok(manager.isOpenWindow(picker), "the BG2:EE picker is still open (SPB-5)");
		}

		// The cancel limb runs last: on classic it wipes the book and queues CharGen6, on
		// BG2:EE the picker has no cancel button at all (SPB-5).
		book.setMemorizableSpellsCount(1, type, 0);
		book.addKnownSpell(new CREKnownSpell("SPCL211", 0, IE_SPELL_TYPE_INNATE));
		for (const eventType of [EventType.KeyDown, EventType.KeyUp]) {
			picker.dispatchEvent({ type: eventType, keycode: GEM_KEY.ESCAPE, mod: 0 });
		}
		if (edition === "EE") {
			// LUSpellSelection.py:116–121 reads classic Cancel 29 with no game branch, and
			// GUICG:7 authors no 29 — so a BG2:EE picker has no cancel button and no Escape.
			// (The port used to wire the authored button 42 there and wipe the book; SPB-5.)
			// The window closes on its own default, but no cancel action runs: nothing is
			// forgotten and no chargen step is queued.
			assert.ok(book.getKnownSpellsCount(type, 0) > 0, "Escape forgets no spell (SPB-5)");
			assert.deepEqual(scripts.splice(0), [], "and queues no CharGen6 step");
		} else {
			assert.equal(manager.isOpenWindow(picker), false);
			assert.equal(book.getKnownSpellsCount(type, 0), 0);
			assert.equal(book.getMemorizableSpellsCount(type, 0), 0);
			assert.equal(book.getKnownSpellsCount(IE_SPELL_TYPE_INNATE, 0), 1);
			assert.deepEqual(scripts.splice(0), ["CharGen6"]);
		}
	});
}

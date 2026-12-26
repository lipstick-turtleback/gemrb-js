// SPDX-License-Identifier: GPL-2.0-or-later
// Shared harness for the native BG2 save tests.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { setImmediate as nextTurn } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { ControlAction } from "../src/core/GUI/Control.js";
import { EventMgr, GEM_KEY } from "../src/core/GUI/EventMgr.js";
import { getScriptingView } from "../src/core/GUI/GUIScriptInterface.js";
import { CHUImporter, WindowManager } from "../src/index.js";

export const GAME = fileURLToPath(new URL("../../../_blobs_/bg2-demo/game", import.meta.url));
export const quiet = { warning() {}, debug() {}, message() {}, error() {}, getLevel: () => 0 };
const scratch = fileURLToPath(new URL("../../../grb-tmp/", import.meta.url));

export function mountGame(t, gamePath = GAME) {
	mkdirSync(scratch, { recursive: true });
	const root = mkdtempSync(join(scratch, "grb-save-"));
	t.after(() => rmSync(root, { recursive: true, force: true }));
	for (const name of readdirSync(gamePath))
		if (!["save", "keymap.ini"].includes(name.toLowerCase()))
			symlinkSync(join(gamePath, name), join(root, name));
	return root;
}

export async function loadFromCampaignMenu(eng, { tob = false, name }) {
	const manager = new WindowManager({ getScreenSize: () => ({ w: 1024, h: 768 }) });
	const events = new EventMgr({ windowManager: manager });
	manager.setEventMgr(events);
	manager.setGUIFactory(
		new CHUImporter({
			windowManager: manager,
			getString: eng.getString,
			getFont: eng.getFont,
			getButtonFont: eng.getButtonFont,
			getAnimationFactory: eng.cache.peekBamFactory,
			getBackgroundSprite: eng.cache.peekMosSprite,
			getBytes: (ref, type) => eng.scheduler.getBytesSync(ref, type),
		}),
	);
	eng.guiHooks.windowManager = manager;
	eng.guiHooks.windowServices = {
		loadWindow: (id, pack, pos) => manager.loadWindow(id, pack, pos),
	};
	let entry = null;
	eng.guiHooks.enterGame = (pc, saved) => {
		entry = { pc, saved };
	};
	const click = (win, control) =>
		assert.equal(win.getControl(control).performAction(ControlAction.Click), true);
	const svc = eng.guiScriptSvc();
	try {
		svc.setNextScript("Start");
		eng.updatePregameLoop();
		if (tob) {
			click(getScriptingView("START", 11), 2);
			eng.updatePregameLoop();
		}
		const main = getScriptingView("START2", 0);
		click(main, 0);
		click(main, 1);
		eng.updatePregameLoop();
		assert.equal(svc.getVar("PlayMode"), tob ? 2 : 0);
		let load = getScriptingView("GUILOAD", 0);
		assert.equal(load.getControl(0x10000008).text, name);
		events.dispatchEvent(EventMgr.createKeyEvent(GEM_KEY.ESCAPE, true));
		assert.equal(manager.isOpenWindow(load), false);
		assert.ok(main.hasFocus());
		click(main, 1);
		eng.updatePregameLoop();
		load = getScriptingView("GUILOAD", 0);
		assert.equal(eng.game.pcs.length, 0, "the menu needs no new campaign template");
		assert.equal(
			getScriptingView("GC", 0),
			null,
			"no GameControl alias before EnterGame (Interface.cpp:867)",
		);
		click(load, 26);
		// OPT53-7: no game has been entered, so GetView("GC") is empty and LoadGamePress loads at
		// once (GUILOAD.py:133–141) — the abandon confirmation is the in-game arm only. The port
		// used to alias "GC" at boot and asked here.
		assert.equal(manager.modalWindow(), null, "no abandon confirmation from the menu");
		assert.equal(entry, null, "EnterGame waits for save restoration");
		for (let attempt = 0; attempt < 200 && !entry; attempt++) {
			await nextTurn();
			eng.updatePregameLoop();
		}
		assert.equal(entry?.saved, true);
		assert.equal(load.isDisabled(), true, "the load window stays disabled once the load ran");
		assert.equal(entry.pc, eng.game.getPC(0));
		assert.equal(manager.isOpenWindow(load), false);
		assert.equal(manager.modalWindow(), null);
	} finally {
		manager.closeAllWindows();
		eng.guiHooks.windowManager = null;
		eng.guiHooks.windowServices = null;
		eng.guiHooks.enterGame = null;
	}
}

export function testTimedInventoryRoundTrip({ edition, data, flag, ee }) {
	test(`${edition} resolves timed GAM and SAV inventories against their respective load clocks`, {
		skip: process.env[flag] !== "1" && `set ${flag}=1 to check ${edition}`,
	}, async (t) => {
		const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
		const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
		const { bootEngine, CREItem, IE, Inventory } = await import("../src/index.js");
		const gamePath = decodeURIComponent(
			new URL(`../../../_blobs_/${data}`, import.meta.url).pathname,
		);
		const root = mountGame(t, gamePath);
		const boot = () =>
			bootEngine({
				filesystem: new NodeFilesystem(root),
				compression: nodeCompression,
				logger: quiet,
			});
		const engine = await boot();
		if (ee) engine.guiScriptSvc().setMasterScript("BALDUR25", "WORLDM25");
		await engine.loadCampaignTemplate("BALDUR", ee ? "WORLDM25" : "WORLDMAP");
		const { game, time } = engine;
		const startHour = 120;
		game.gameTime = startHour * time.hour_size;
		const pc = engine.createPartyMember({ name: "PLAYER1" });
		pc.AreaName = "AR0602";
		pc.setPos({ x: 3700, y: 2800 });
		game.joinParty(pc, 3);
		assert.ok(game.getMap("AR0602", true));
		const other = game.getMap("AR0601");
		const timedSlot = Inventory.getInventorySlot() + 4;
		const absoluteSlot = timedSlot + 1;
		const putTimedItem = (actor, slot, expiry) =>
			actor.inventory.addSlotItemRes("POTN08", slot, 1, 0, 0, expiry);
		const expiryAt = (actor, slot = timedSlot) => actor.inventory.getSlotItem(slot)?.Expired;
		putTimedItem(pc, timedSlot, 1);
		putTimedItem(pc, absoluteSlot, startHour + 72 + 255);

		const persistent = engine.createPartyMember({ name: "GAMEXP" });
		persistent.ignoredFields.origScriptName = "GAMEXP";
		persistent.setBase(IE.IE_EA, IE.EA_NEUTRAL);
		persistent.AreaName = "AR0601";
		persistent.setPos({ x: 3046, y: 451 });
		game.addNPC(persistent);
		other.addActor(persistent, true);
		putTimedItem(persistent, timedSlot, 2);
		const local = engine.createPartyMember({ name: "AREEXP" });
		local.ignoredFields.origScriptName = "AREEXP";
		local.setBase(IE.IE_EA, IE.EA_NEUTRAL);
		local.setPos({ x: 3100, y: 455 });
		other.addActor(local, true);
		putTimedItem(local, timedSlot, 1);
		const chest = other.tileMap.getContainers()[0];
		chest.addItem(
			Object.assign(new CREItem(), { ItemResRef: "POTN08", Expired: 1, Usages: [1, 0, 0] }),
		);
		assert.equal(engine.saveGame("Timed items"), 0);

		const { parseSav } = await import("../src/plugins/SAVImporter/SAVImporter.js");
		if (ee) {
			const bytes = readFileSync(join(root, "save", "000000007-Timed items", "baldur.sav"));
			assert.ok(parseSav({ bytes }).has("worldm25.wmp"));
		}
		const reload = await boot();
		await loadFromCampaignMenu(reload, { tob: ee, name: "Timed items" });
		const restored = reload.game;
		const partyMember = restored.getPC(0);
		const rosterNpc = restored.findNPC("GAMEXP");
		assert.equal(expiryAt(partyMember), startHour + 24 + 255);
		assert.equal(expiryAt(partyMember, absoluteSlot), startHour + 72 + 255);
		assert.equal(expiryAt(rosterNpc), startHour + 48 + 255);
		const advance = (hours) => restored.advanceTime(hours * time.hour_size);
		const before = restored.getMap("AR0602", true);
		advance(23);
		assert.equal(expiryAt(partyMember), startHour + 24 + 255);
		advance(1);
		assert.equal(expiryAt(partyMember), undefined);
		assert.equal(expiryAt(partyMember, absoluteSlot), startHour + 72 + 255);
		assert.equal(rosterNpc.getCurrentArea(), null);
		assert.equal(restored.findMap("AR0601"), -1);

		const entered = restored.getMap("AR0601", true);
		assert.notEqual(entered, before);
		assert.equal(rosterNpc.getCurrentArea(), entered);
		const areaNpc = entered.getActorByScriptName("AREEXP");
		assert.equal(
			expiryAt(areaNpc),
			startHour + 48 + 255,
			"ARE items use the later area-entry hour",
		);
		assert.equal(
			entered.tileMap.getContainers()[0].inventory.Slots.at(-1).Expired,
			startHour + 48 + 255,
		);
		advance(23);
		assert.equal(expiryAt(rosterNpc), startHour + 48 + 255);
		assert.equal(expiryAt(areaNpc), startHour + 48 + 255);
		advance(1);
		assert.equal(expiryAt(rosterNpc), undefined);
		assert.equal(expiryAt(areaNpc), undefined);
	});
}

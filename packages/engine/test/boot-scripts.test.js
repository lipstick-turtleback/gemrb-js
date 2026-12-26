// Boot script/AI pins (docs/engine/mechanics/runtime/boot-order.md "creature AI / scripts"): the BCS
// pipeline end-to-end on the real demo disc — CRE script slots + combat stats +
// items import, area script attachment, and authored creature AI that attacks the
// party WITHOUT any host command (the interim retaliate-AI is not involved).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { composeAreaView, IE_ANI, IF } from "@gemrb-js/engine";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import { bootEngine } from "../src/boot.js";
import { Button } from "../src/core/GUI/Button.js";
import { ControlAction } from "../src/core/GUI/Control.js";
import { GEM_MB, TargetMode } from "../src/core/GUI/GameControl.js";
import { WindowManager } from "../src/core/GUI/WindowManager.js";
import { setUpdateScripts } from "../src/core/Interface.js";
import { signedStat } from "../src/core/ie_types.js";
import { Point, Region } from "../src/core/Region.js";
import { seedInstance } from "../src/core/RNG.js";
import { CONT_LOCKED } from "../src/core/Scriptable/Container.js";
import { INFO_DOOR } from "../src/core/Scriptable/Scriptable.js";
import { PATH_MAP_FLAGS } from "../src/core/Searchmap.js";
import { GetContinueWindow } from "../src/GUIScripts/GUIWORLD.js";
import { IE_CURSOR } from "../src/includes/ie_cursors.js";
import { GA, IE } from "../src/includes/ie_stats.js";
import { importCreature } from "../src/plugins/CREImporter/CREImporter.js";
import { parseGam } from "../src/plugins/GAMImporter/GAMImporter.js";

const quiet = { warning() {}, debug() {}, message() {}, error() {}, once() {}, getLevel: () => 0 };
const ENABLED = process.env.GRB_TEST_DATA === "1";
const GAME = gameFolder("bg2-demo/game/");

/** Stand-in CHU window stack so GUIWORLD's Continue/End button (window 9)
 * exists in headless arenas (GUIWORLD.py:22–47 OpenDialogButton). */
function dialogWindowStack(eng) {
	const manager = new WindowManager();
	manager.setGUIFactory({
		// r1522: the stub stands in for one pack only — a LoadWindow for any other
		// pack (e.g. guils) must refuse, like a real CHUImporter with no such pack.
		loadWindowPack: (ref) => ref === "GUIW13",
		getWindow: () => {
			const win = manager.createWindow(9, new Region(37, 798, 846, 58));
			const button = new Button(new Region(0, 0, 846, 58));
			button.controlId = 0;
			win.addSubview(button);
			return win;
		},
		getWindowsCount: () => 1,
	});
	eng.guiHooks.windowManager = manager;
	eng.guiHooks.windowPack = () => "GUIW13";
	return manager;
}

async function bootArena(classId = 2) {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	let clock = 0;
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(GAME),
		compression: nodeCompression,
		config: { gamePath: GAME },
		logger: quiet,
		getMilliseconds: () => clock,
	});
	setUpdateScripts(true); // r2330: this harness drives GlobalTimer::Update outside GameLoop (Interface.cpp:1898–1900)
	dialogWindowStack(eng);
	const area = await composeAreaView({ scheduler: eng.scheduler, name: "AR0602", logger: quiet });
	eng.cache.setSearchmap("AR0602", area.searchmap);
	await eng.cache.prefetchArea("AR0602");
	const map = eng.game.getMap("AR0602", true);
	const authoredActors = [...map.actors];
	map.actors.length = 0; // isolated arena
	const pc = eng.createPartyMember({
		classId,
		level: 7,
		animId: 0x6000,
		hp: 60,
		name: "FIGHTER",
	});
	pc.setPos({ x: 3666, y: 2878 }, true);
	map.addActor(pc, true);
	eng.game.joinParty(pc);
	return { eng, map, pc, authoredActors, tick: (ms = 66) => (clock += ms) };
}

test("Thieving mode clicks a neutral creature and transfers gold through PickPockets", {
	skip: ENABLED ? false : "set GRB_TEST_DATA=1 to boot against the BG2 demo disc",
}, async () => {
	const { eng, map, pc, tick } = await bootArena(4);
	map.Scripts.fill(null);
	const victim = eng.createPartyMember({ classId: 2, name: "VICTIM", level: 1 });
	victim.setBase(IE.IE_EA, IE.EA_NEUTRAL);
	victim.setBase(IE.IE_GOLD, 25);
	victim.setPos(new Point(pc.Pos.x + 64, pc.Pos.y));
	map.addActor(victim, true);
	pc.setBase(IE.IE_PICKPOCKET, 200);
	eng.game.selectActor(pc, true, 1);
	map.isVisible = () => true;
	map.isExplored = () => true;
	const gc = eng.control;
	gc.setScalePercent(100, true);
	// r1708: act as the host. boot leaves the viewport at 0x7fff×0x7fff until the host sizes
	// the control to its drawing surface (boot.js gcViewport), so the screen-space clicks
	// below fell outside the 640×480 control. Size it, then centre on the victim
	// (GameControl.cpp:1727).
	gc.setFrameSize(640, 480);
	gc.moveViewportTo(victim.Pos, true);
	// Interface.cpp:879 — gamewin->AddSubviewInFrontOfView(gc). Since r1694e the control's
	// own event gates read `window` (GameControl.cpp:689, 1672), so an unattached control
	// never records the mouse position.
	eng.guiHooks.windowManager.gameWin.addSubview(gc);
	gc.targetTypes = GA.NO_DEAD | GA.NO_SELF | GA.NO_ENEMY | GA.NO_HIDDEN;
	gc.setTargetMode(TargetMode.Pick);
	const click = (actor) => {
		const screen = actor.SMPos.toNavmapCenter().sub(gc.viewport.origin);
		const me = { ...screen, button: GEM_MB.ACTION, repeats: 1 };
		gc.onGlobalMouseMove(me);
		gc.onMouseOver(me);
		gc.updateCursor();
		const cursor = gc.lastCursor;
		gc.onMouseDown(me, 0);
		gc.onMouseUp(me, 0);
		return cursor;
	};
	assert.notEqual(click(pc), IE_CURSOR.IE_CURSOR_PICK);
	// GameControl.cpp:2353–2355 — PerformSelectedAction's lookup passes no checker, so the main
	// selected actor IS a click target; PerformActionOn then spends the mode (:2585
	// ResetTargetMode, before the switch) and TryToPick queues PickPockets([-1]) on the source
	// (:1819–1841). r2059: the old pin asserted the opposite ("a self-click does not spend
	// Thieving mode") — the oracle does not have that guard, and the port has never had one.
	assert.equal(gc.getTargetMode(), TargetMode.None, "a self-click spends the mode (:2585)");
	assert.ok(pc.getNextAction(), "the self-click queues PickPockets([-1]) too (:1826)");
	pc.clearActions?.();
	gc.setTargetMode(TargetMode.Pick);
	assert.equal(click(victim), IE_CURSOR.IE_CURSOR_PICK);
	assert.equal(gc.getTargetMode(), TargetMode.None);
	assert.ok(pc.getNextAction(), "click queues the thieving action");
	for (let i = 0; i < 120 && victim.getBase(IE.IE_GOLD) === 25; i++) {
		tick();
		eng.game.updateScripts();
		eng.timer.update();
	}
	const stolen = 25 - victim.getBase(IE.IE_GOLD);
	assert.ok(
		stolen > 0,
		`pickpocket did not finish from ${pc.Pos.x},${pc.Pos.y} to ${victim.Pos.x},${victim.Pos.y} (action ${pc.CurrentAction?.actionID}, skill ${pc.getStat(IE.IE_PICKPOCKET)})`,
	);
	const gold = pc.inventory.Slots.find((entry) => entry?.ItemResRef.toUpperCase() === "MISC07");
	assert.equal(gold?.Usages[0], stolen);
});

test("PickLock and RemoveTraps actions resolve end to end on an engine container (lab scenarios)", {
	skip: ENABLED ? false : "set GRB_TEST_DATA=1 to boot against the BG2 demo disc",
}, async () => {
	const { eng, map, pc, tick } = await bootArena();
	map.Scripts.fill(null);
	const shelf = map.tileMap.getContainer("Shelf1");
	const step = () => {
		tick();
		eng.game.updateScripts();
		eng.timer.update();
	};
	const queue = (text) => pc.addAction(eng.textCompiler.generateAction(text), eng.scriptRuntime);
	pc.setPos(shelf.Pos, true);
	eng.game.updateScripts();

	// lockpicking: a maxed-out skill against an easy lock must open it
	shelf.LockDifficulty = 5;
	shelf.Flags |= CONT_LOCKED;
	pc.setBase(IE.IE_LOCKPICKING, 250);
	pc.refreshEffectsNow();
	assert.equal(shelf.isLocked(), true);
	queue('PickLock("Shelf1")');
	for (let i = 0; i < 60 && shelf.isLocked(); i++) step();
	assert.equal(shelf.isLocked(), false, "PickLock opened the lock");

	// trap removal: detected trap, skill far above the removal difficulty
	shelf.Trapped = 1;
	shelf.TrapDetected = 1;
	shelf.TrapRemovalDiff = 5;
	pc.setBase(IE.IE_TRAPS, 250);
	pc.refreshEffectsNow();
	queue('RemoveTraps("Shelf1")');
	for (let i = 0; i < 60 && shelf.Trapped; i++) step();
	assert.equal(shelf.Trapped, 0, "RemoveTraps disarmed the trap");
});

test("AR0602 opening shelf is a script-resolvable engine container", {
	skip: ENABLED ? false : "set GRB_TEST_DATA=1 to boot against the BG2 demo disc",
}, async () => {
	const { eng, map, pc } = await bootArena();
	const shelf = map.tileMap.getContainer("Shelf1");
	assert.ok(shelf, "the area importer mounts the authored shelf");
	const action = eng.textCompiler.generateAction(
		'ActionOverride("Shelf1",TakeItemListPartyNum("MISC",1))',
	);
	assert.ok(action?.objects[0]);
	assert.equal(action.objects[0].objectName.toLowerCase(), "shelf1");
	assert.equal(pc.getCurrentArea(), map);
	// Compiled BCS preserves the ARE object's mixed-case name.
	const compiledTarget = { ...action.objects[0], objectName: "Shelf1", objectNameVar: "Shelf1" };
	assert.ok(eng.scriptRuntime.matching.getScriptableFromObject(pc, compiledTarget) === shelf);
	assert.equal(eng.game.selectActor(pc, true), true);
	assert.equal(pc.InParty, 1, "selection does not overwrite the party slot");
	eng.game.selectActor(pc, false);
	assert.equal(pc.InParty, 1, "deselection preserves membership");
});

test("opening containers require approach and run the engine lock and trap checks", {
	skip: ENABLED ? false : "set GRB_TEST_DATA=1 to boot against the BG2 demo disc",
}, async () => {
	const { eng, map, pc, tick } = await bootArena();
	map.Scripts.fill(null);
	// Interface::SetCurrentContainer (Interface.cpp:3494–3501) arms a container only
	// for the first selected PC — a real panel click comes from a selected actor.
	eng.game.selectActor(pc, true);
	const shelf = map.tileMap.getContainer("Shelf1");
	const opened = [];
	const trapCalls = [];
	const feedback = [];
	eng.onContainerOpen = (...args) => opened.push(args);
	eng.onDisplayString = (line) => feedback.push(line);
	shelf.triggerTrap = (...args) => trapCalls.push(args);
	const step = () => {
		tick();
		eng.game.updateScripts();
		eng.timer.update();
	};
	pc.setPos({ x: shelf.Pos.x + 500, y: shelf.Pos.y }, true);
	eng.clickContainer(shelf, pc);
	for (let i = 0; i < 8; i++) step();
	assert.equal(opened.length, 0);
	assert.equal(eng.canAccessContainer(pc, shelf), false);

	pc.setPos(shelf.Pos, true);
	shelf.Flags |= CONT_LOCKED;
	shelf.KeyResRef = "";
	eng.clickContainer(shelf, pc);
	for (let i = 0; i < 24; i++) step();
	assert.equal(opened.length, 0);
	assert.equal(trapCalls.length, 0);
	assert.ok(feedback.length, "lock produces player feedback");

	shelf.Flags &= ~CONT_LOCKED;
	eng.clickContainer(shelf, pc);
	for (let i = 0; i < 24 && !opened.length; i++) step();
	assert.equal(
		opened.length,
		1,
		JSON.stringify({
			feedback,
			trapCalls,
			flags: shelf.Flags,
			pc: pc.Pos,
			shelf: shelf.Pos,
			current: pc.CurrentAction?.actionID,
			queue: pc.actionQueue.map((a) => a.actionID),
			cutscene: eng.gameControl.inCutscene(),
			dialog: eng.gameControl.inDialog(),
		}),
	);
	assert.ok(opened[0][0] === pc && opened[0][1] === shelf);
	assert.deepEqual(trapCalls, [[0, pc.getGlobalID()]]);
	assert.equal(eng.canAccessContainer(pc, shelf), true);
	pc.setPos({ x: shelf.Pos.x + 500, y: shelf.Pos.y }, true);
	assert.equal(eng.canAccessContainer(pc, shelf), false);
});

test("AR0602 vision pool runs its authored clicked script", {
	skip: ENABLED ? false : "set GRB_TEST_DATA=1 to boot against the BG2 demo disc",
}, async () => {
	const { eng, map, pc } = await bootArena();
	map.Scripts.fill(null);
	const pool = map.tileMap.getInfoPoint("VisionPool1");
	assert.ok(pool, "the ARE region is mounted in the engine map");
	assert.ok(pool.Scripts[0]?.script, "the region's BCS was prefetched and loaded");
	pc.setPos(pool.Pos, true);
	assert.equal(eng.clickInfoPoint(pool, pc), true);
	assert.equal(map.locals.get("pool1"), 1, "the real POOL1 script changes its area variable");
	assert.equal(eng.clickInfoPoint(pool, pc), true);
	assert.equal(map.locals.get("pool1"), 2, "a second click executes the next authored branch");
	await eng.flushScriptText();
});

test("AR0602 links the travel region to its authored door", {
	skip: ENABLED ? false : "set GRB_TEST_DATA=1 to boot against the BG2 demo disc",
}, async () => {
	const { map } = await bootArena();
	const door = map.tileMap.getDoor("Door0601");
	const exit = map.tileMap.getInfoPoint("Tran0601");
	assert.ok(door && exit);
	assert.equal(exit.Destination, "AR0601");
	assert.ok(exit.Flags & INFO_DOOR, "the closed linked door hides the region");
	door.setDoorOpen(true, false, 0, false);
	assert.equal(exit.Flags & INFO_DOOR, 0, "opening the door reveals the region");
	door.setDoorOpen(false, false, 0, false);
	assert.ok(exit.Flags & INFO_DOOR, "closing it hides the region again");
});

test("AR0602 proximity region runs its authored entry script", {
	skip: ENABLED ? false : "set GRB_TEST_DATA=1 to boot against the BG2 demo disc",
}, async () => {
	const { eng, map, pc, tick } = await bootArena();
	map.Scripts.fill(null);
	const region = map.tileMap.getInfoPoint("EllRoomtrap3");
	assert.ok(region?.Scripts[0]?.script, "the entry region and BCS are loaded");
	const bbox = region.BBox;
	let inside = null;
	for (let y = bbox.y; y < bbox.y + bbox.h && !inside; y++) {
		for (let x = bbox.x; x < bbox.x + bbox.w; x++) {
			if (region.outline?.pointIn({ x, y })) {
				inside = { x, y };
				break;
			}
		}
	}
	assert.ok(inside);
	pc.setPos(inside, true);
	for (let i = 0; i < 60 && map.locals.get("ellsime") !== 1; i++) {
		tick();
		eng.game.updateScripts();
		eng.timer.update();
	}
	assert.equal(map.locals.get("ellsime"), 1, "ELROOM03 responds to the real entry event");
	await eng.flushScriptText();
});

test("campaign opening loads and runs the authored NEWGAME cutscene", {
	skip: ENABLED ? false : "set GRB_TEST_DATA=1 to boot against the BG2 demo disc",
}, async (t) => {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const root = mkdtempSync(join(tmpdir(), "grb-opening-save-"));
	t.after(() => rmSync(root, { recursive: true, force: true }));
	for (const name of readdirSync(GAME))
		if (name.toLowerCase() !== "save") symlinkSync(join(GAME, name), join(root, name));
	let clock = 0;
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(root),
		compression: nodeCompression,
		config: { gamePath: root },
		logger: quiet,
		getMilliseconds: () => clock,
	});
	setUpdateScripts(true); // r2330: this harness drives GlobalTimer::Update outside GameLoop (Interface.cpp:1898–1900)
	const guiManager = dialogWindowStack(eng);
	const events = [];
	const feedback = [];
	const autosaves = [];
	eng.onSaveRequested = (write) => autosaves.push(write());
	eng.onDialogEvent = (event) => events.push(event);
	const scriptEvents = [];
	eng.onDebugEvent = (event) => scriptEvents.push(event);
	eng.onDisplayString = (text, actor, presentation) => feedback.push({ text, actor, presentation });
	await eng.loadCampaignTemplate();
	const area = await composeAreaView({ scheduler: eng.scheduler, name: "AR0602", logger: quiet });
	eng.cache.setSearchmap("AR0602", area.searchmap);
	await eng.cache.prefetchArea("AR0602");
	assert.ok(eng.cache.peekBcs("NEWGAME"), "cutscene BCS was prefetched from the area script");
	assert.ok(eng.cache.peekCreature("CSJON"), "scripted creature was prefetched");
	// Interface.cpp:864–874 enters the first map after the party exists.
	const pc = eng.createPartyMember({ classId: 2, level: 7, name: "FIGHTER" });
	eng.game.joinParty(pc);
	eng.game.initActorPos(pc);
	eng.game.consolidateParty();
	const map = eng.game.getMap("AR0602", true);
	assert.equal(pc.getCurrentArea(), map, "map entry attaches the already-positioned protagonist");
	assert.equal(map.actors.filter((actor) => actor === pc).length, 1);
	const cell = map.tileMap.getDoor("Cell03");
	const door11 = map.tileMap.getDoor("DOOR11");
	assert.ok(cell && door11, "authored doors resolve, regardless of name casing");
	assert.equal(cell.isLocked(), true);
	assert.equal(Boolean(cell.isOpen()), false);
	const cellBlock = cell.closed_ib[0];
	assert.ok(map.tileProps.querySearchMap(cellBlock) & PATH_MAP_FLAGS.DOOR_IMPASSABLE);
	for (let i = 0; i < 300; i++) {
		clock += 66;
		eng.updateGameLoop();
	}
	const jon = map.actors.find((actor) => actor.getScriptName() === "CSJon");
	assert.ok(jon, "the area script created the cutscene runner");
	assert.equal(eng.gameControl.inCutscene(), true);
	assert.equal(eng.gameControl.getCutSceneRunner(), jon);
	// Interface::InCutSceneMode / GetCutSceneRunner reach Game, Map and the script runtime
	assert.equal(eng.game.services.inCutSceneMode(), true);
	assert.equal(eng.game.services.getCutsceneRunner(), jon);
	assert.equal(
		map.services.getCutsceneRunner(),
		jon,
		"Map.CanFree keeps the runner (Map.cpp:2629)",
	);
	assert.equal(eng.game.services.scriptRuntime.getCutSceneRunner(), jon);
	assert.equal(map.canFree(eng.game), false);
	// InCutSceneMode(checkDialog) also reports dialogs (Interface.cpp:2452–2463)
	const gc = eng.gameControl;
	gc.setCutSceneMode(false);
	assert.equal(
		gc.getCutSceneRunner(),
		null,
		"leaving cutscene mode clears the runner (Interface.cpp:2447)",
	);
	gc.setDialogueFlags(0x1 /* DF_IN_DIALOG */, 2 /* BitOp.OR */);
	assert.equal(gc.inCutscene(), false);
	assert.equal(gc.inCutSceneMode(), true);
	assert.equal(gc.inCutSceneMode(false), false);
	gc.setDialogueFlags(0x1, 4 /* BitOp.NAND */);
	gc.setCutSceneMode(true);
	gc.setCutSceneRunner(jon);
	const queued = [...pc.actionQueue];
	assert.equal(eng.useItemCommand(pc, "POTN08"), false);
	assert.equal(eng.castSpellCommand(pc, "SPWI112", jon), false);
	assert.ok(
		queued.length === pc.actionQueue.length &&
			queued.every((action, i) => action === pc.actionQueue[i]),
		"player orders leave cutscene actions intact",
	);
	const remaining = jon.actionQueue.length;
	assert.ok(remaining > 0, "NEWGAME queued the authored actions");
	for (let i = 0; i < 150; i++) {
		clock += 66;
		eng.updateGameLoop();
	}
	assert.ok(jon.actionQueue.length < remaining, "the cutscene runner advances its queue");
	for (let i = 0; i < 1800 && !eng.gameControl.inDialog(); i++) {
		clock += 66;
		eng.updateGameLoop();
	}
	assert.equal(eng.gameControl.inDialog(), true, "the scene reaches its first dialogue");
	assert.equal(Boolean(door11.isOpen()), true, "Imoen's override opens Door11");
	assert.equal(Boolean(cell.isOpen()), true, "Imoen opens the protagonist's cell");
	assert.equal(cell.isLocked(), false, "the scripted unlock changes engine state");
	assert.equal(
		map.tileProps.querySearchMap(cellBlock) & PATH_MAP_FLAGS.DOOR_IMPASSABLE,
		0,
		"opening clears the closed-door collision",
	);
	assert.equal(eng.dialogHandler.dlg?.resRef?.toUpperCase(), "IMOEN10");
	assert.equal(eng.gameControl.inCutscene(), false, "dialogue ends cutscene mode");
	const frozen = { time: eng.game.gameTime, ticks: eng.game.Ticks };
	for (let i = 0; i < 90; i++) {
		clock += 66;
		eng.updateGameLoop(); // The frame can be tick-due even while game time is frozen.
	}
	assert.deepEqual({ time: eng.game.gameTime, ticks: eng.game.Ticks }, frozen);
	await eng.flushScriptText();
	assert.ok(feedback.length > 0, "authored scene text reaches the host");
	assert.ok(feedback.every(({ text }) => typeof text === "string" && text !== "[object Object]"));
	assert.ok(
		jon.overHead.getText(),
		"authored overhead speech reaches its speaker's overhead state",
	);
	eng.updateDialogBehaviour();
	assert.ok(
		events.some((event) => event.type === "line"),
		"the host receives the opening line",
	);
	assert.ok(
		events.some((event) => event.type === "options"),
		"the host receives the option list (DialogHandler.cpp:432–443)",
	);
	let cursor = 0;
	let chosen = 0;
	for (let i = 0; i < 120 && eng.gameControl.inDialog(); i++) {
		for (; cursor < events.length; cursor++) {
			const ev = events[cursor];
			if (ev.type === "options" && ev.options.length) {
				eng.chooseDialogOption(ev.options[0].index);
				chosen++;
			}
		}
		// GUIWORLD.py / Interface.cpp:1947–1954: DF_OPENCONTINUEWINDOW / DF_OPENENDWINDOW
		// are the Continue and End buttons; the headless driver "clicks" them by
		// writing DialogChoose = DialogOption (GUIWORLD.py CloseContinueWindow).
		// GUIWORLD.py: the pump hid or opened the Continue/End button on window 9;
		// the headless driver presses whatever button the engine shows.
		const cw = GetContinueWindow();
		if (cw) {
			const btn = cw.getControl(0);
			if (btn?.isVisible() && !btn.isDisabled()) btn.performAction(ControlAction.Click);
		}
		clock += 66;
		eng.updateGameLoop();
	}
	assert.ok(chosen > 0, "an authored reply was chosen");
	assert.equal(eng.gameControl.inDialog(), false, "the rescue dialogue closes");
	const imoen = map.actors.find((actor) => actor.creResRef === "IMOEN10");
	for (let i = 0; i < 60 && !eng.game.pcs.includes(imoen); i++) {
		clock += 66;
		eng.updateGameLoop();
	}
	assert.ok(
		eng.game.pcs.includes(imoen),
		"the authored dialogue recruits the original Imoen actor",
	);
	assert.ok(
		scriptEvents.some(
			(event) =>
				event.type === "script-action" &&
				event.sender === imoen &&
				// IDS symbols are stored lower-case upstream (IDSImporter.cpp:32), so the
				// debug name renders as `joinparty(o:object*)`.
				event.name.toUpperCase().startsWith("JOINPARTY("),
		),
		"the final transition executes JoinParty",
	);
	assert.ok(eng.cache.peekDlg("IMOENJ"), "the joined dialogue is prepared for later conversation");
	assert.equal(eng.game.npcs.includes(imoen), false, "the recruit leaves the persistent NPC store");
	assert.equal(imoen.getDialog().toUpperCase(), "IMOENJ", "PDIALOG supplies her joined dialogue");
	for (let i = 0; i < 60 && !autosaves.length; i++) {
		clock += 66;
		eng.updateGameLoop();
	}
	assert.deepEqual(autosaves, [0], "the opening's authored SaveGame(0) writes once");
	const [slot] = eng.getSaveGames();
	assert.equal(slot.getName(), "Auto-Save");
	assert.equal(slot.getSaveID(), 0);
	const stream = slot.getGame();
	try {
		const saved = parseGam({ name: stream.filename, bytes: stream.read(stream.size) });
		assert.deepEqual(
			saved.party.map(({ area }) => area),
			["AR0602", "AR0602"],
		);
	} finally {
		stream.close();
	}
	const corridor = { x: 3672, y: 2850 };
	pc.walkTo(corridor);
	for (let i = 0; i < 900 && Math.hypot(pc.Pos.x - corridor.x, pc.Pos.y - corridor.y) > 16; i++) {
		clock += 66;
		eng.updateGameLoop();
	}
	assert.ok(
		Math.hypot(pc.Pos.x - corridor.x, pc.Pos.y - corridor.y) <= 16,
		"protagonist walks through the opened cell",
	);
	const toggle = eng.textCompiler.generateAction("NIDSpecial9()");
	assert.ok(toggle, "the browser door-use action compiles");
	toggle.int0Parameter = cell.getGlobalID();
	pc.commandActor(toggle);
	for (let i = 0; i < 500 && cell.isOpen(); i++) {
		clock += 66;
		eng.updateGameLoop();
	}
	assert.equal(Boolean(cell.isOpen()), false, "the party member can use the same engine door");
	assert.deepEqual(autosaves, [0], "opening ticks do not repeat the autosave");
});

test("first-region travel: AR0602 <-> AR0601 through the authored exits (ChangeMap)", {
	skip: ENABLED ? false : "set GRB_TEST_DATA=1 to boot against the BG2 demo disc",
}, async () => {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	let clock = 0;
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(GAME),
		compression: nodeCompression,
		config: { gamePath: GAME },
		logger: quiet,
		getMilliseconds: () => clock,
	});
	setUpdateScripts(true); // r2330: this harness drives GlobalTimer::Update outside GameLoop (Interface.cpp:1898–1900)
	const events = [];
	const centers = [];
	eng.onDebugEvent = (event) => events.push(event);
	eng.gameControl.moveViewportTo = (pos, center) => centers.push({ x: pos.x, y: pos.y, center });
	// The host's destination prefetch (apps/game prepareArea): floor + searchmap + ARE.
	const prepare = async (ref) => {
		const view = await composeAreaView({ scheduler: eng.scheduler, name: ref, logger: quiet });
		eng.cache.setSearchmap(ref, view.searchmap);
		await eng.cache.prefetchArea(ref);
	};
	await eng.loadCampaignTemplate();
	await prepare("AR0602");
	const map = eng.game.getMap("AR0602", true);
	const pc = eng.createPartyMember({ classId: 2, level: 7, name: "FIGHTER" });
	eng.game.joinParty(pc);
	eng.game.initActorPos(pc);
	map.addActor(pc, true);
	assert.equal(eng.game.selectActor(pc, true), true);

	// The authored exit Tran0601 is hidden behind Door0601 until it opens.
	const door = map.tileMap.getDoor("Door0601");
	const exit = map.tileMap.getInfoPoint("Tran0601");
	assert.ok(door && exit);
	assert.equal(exit.Destination, "AR0601");
	door.setDoorOpen(true, false, 0, false);
	assert.equal(exit.Flags & INFO_DOOR, 0, "opening the door reveals the travel region");
	map.locals.set("ROUNDTRIP", 135);

	// Click the exit (GameControl::PerformSelectedAction): UseExit + stand in the
	// region. AR0601 was never prefetched: ChangeMap → GetMap reads it on demand.
	const inRegion = (ip) => ({ x: ip.BBox.x + ip.BBox.w / 2, y: ip.BBox.y + ip.BBox.h / 2 });
	pc.setPos(inRegion(exit), true);
	pc.useExit(exit.getGlobalID());

	const unavailable = () =>
		events.filter((e) => e.type === "travel-unavailable" && e.area.toUpperCase() === "AR0601");
	let prepared = false;
	const step = async () => {
		clock += 66;
		// Interface::GameLoop order: ChangeMap before UpdateScripts.
		if (eng.game.selected.length)
			eng.gameControl.changeMap(eng.game.getFirstSelectedPC(true), false);
		eng.game.updateScripts();
		eng.timer.update();
		if (!prepared && unavailable().length) {
			prepared = true;
			await prepare("AR0601");
		}
	};
	for (let i = 0; i < 600 && eng.game.currentArea.toUpperCase() !== "AR0601"; i++) await step();
	// GemRB's GetMap loads the destination synchronously on first use: no host round-trip.
	assert.equal(unavailable().length, 0, "the destination loads on demand, never unavailable");
	assert.equal(eng.game.currentArea.toUpperCase(), "AR0601", "ChangeMap entered the destination");
	const dest = eng.game.getCurrentArea();
	assert.ok(
		dest.actors.every((actor) => actor.getCurrentArea() === dest),
		"travel initializes the destination's authored actors",
	);
	assert.equal(pc.getCurrentArea(), dest, "the protagonist transferred to the new map");
	assert.equal(pc.AreaName.toUpperCase(), "AR0601");
	assert.equal(map.getActorByGlobalID(pc.getGlobalID()), null, "source map no longer holds the PC");
	const entrance = dest.getEntrance("Exit0602");
	assert.ok(entrance, "the destination's authored entrance is mounted");
	assert.ok(
		Math.hypot(pc.Pos.x - entrance.pos.x, pc.Pos.y - entrance.pos.y) < 64,
		"the party lands at the authored entrance, not fabricated coordinates",
	);
	assert.ok(centers.length > 0, "ChangeMap centered the viewport on the traveling PC");

	// ChangeMap is a no-op once the area matches (no re-center, no re-load).
	const centerCount = centers.length;
	eng.gameControl.changeMap(eng.game.getFirstSelectedPC(true), false);
	assert.equal(eng.game.currentArea.toUpperCase(), "AR0601");
	assert.equal(centers.length, centerCount, "same-area ChangeMap does not re-center");
	for (let i = 0; i < 4 && eng.game.findMap("AR0602") >= 0; i++) await step();
	assert.equal(eng.game.findMap("AR0602"), -1, "the source is evicted by UpdateScripts");

	// Return trip AR0601 -> AR0602 (Tran0602, no linked door): continuity both ways.
	const back = dest.tileMap.getInfoPoint("Tran0602");
	assert.ok(back);
	assert.equal(back.Destination, "AR0602");
	pc.setPos(inRegion(back), true);
	pc.useExit(back.getGlobalID());
	for (let i = 0; i < 600 && eng.game.currentArea.toUpperCase() !== "AR0602"; i++) await step();
	assert.equal(eng.game.currentArea.toUpperCase(), "AR0602", "the party travels back");
	const restored = eng.game.getCurrentArea();
	assert.equal(pc.getCurrentArea(), restored);
	assert.notEqual(restored, map);
	assert.equal(restored.locals.get("ROUNDTRIP"), 135);
	assert.ok(restored.tileMap.getDoor("Door0601").isOpen());
	const home = restored.getEntrance("Exit0601");
	assert.ok(home);
	assert.ok(
		Math.hypot(pc.Pos.x - home.pos.x, pc.Pos.y - home.pos.y) < 64,
		"the return lands at AR0602's authored entrance",
	);
	await eng.flushScriptText();
});

// --- synthetic: the APR fold + combat stat import (no game data needed) ---

test("CRE initial state selects corpses and sleeping poses before any world tick", () => {
	const base = { scripts: [], items: [], itemSlots: [], hp: 5, maxHp: 5 };
	for (const [state, stance] of [
		[IE.STATE_DEAD, IE_ANI.TWITCH],
		[IE.STATE_SLEEP, IE_ANI.SLEEP],
	]) {
		const actor = importCreature({ ...base, state });
		assert.ok(actor.getBase(IE.IE_STATE_ID) & state);
		assert.equal(actor.getStance(), stance);
		if (state === IE.STATE_DEAD) assert.ok(actor.InternalFlags & IF.REALLYDIED);
	}
	const corpse = importCreature({ ...base, hp: 0, xpValue: 0xffffffff });
	assert.ok(corpse.getBase(IE.IE_STATE_ID) & IE.STATE_DEAD);
	assert.equal(corpse.getStance(), IE_ANI.TWITCH);
	assert.equal(importCreature({ ...base, hp: 0, xpValue: 0 }).getBase(IE.IE_STATE_ID), 0);
});

test("AR0602's authored dead thieves load as corpses despite their positive HP", {
	skip: ENABLED ? false : "set GRB_TEST_DATA=1 to boot against the BG2 demo disc",
}, async () => {
	const { eng, authoredActors } = await bootArena();
	const record = eng.cache.peekArea("AR0602");
	const corpses = record.entities.actors.filter((actor) => actor.creResRef === "DSTHIEF");
	assert.equal(corpses.length, 6);
	const parsed = eng.cache.peekCreature("DSTHIEF");
	assert.ok(parsed.hp > 0 && parsed.state & IE.STATE_DEAD);
	const actors = authoredActors.filter((actor) => actor.creResRef === "DSTHIEF");
	assert.equal(actors.length, corpses.length);
	for (const actor of actors) {
		assert.ok(actor.getStat(IE.IE_STATE_ID) & IE.STATE_DEAD);
		assert.equal(actor.getStance(), IE_ANI.TWITCH);
		assert.ok(actor.InternalFlags & IF.REALLYDIED);
	}
});

test("CRE import folds the APR byte ×2/>10→−11 (CREImporter.cpp:1302–1305)", () => {
	const base = {
		scripts: [],
		items: [],
		itemSlots: [],
		saves: [],
		resistances: [],
		skills: [],
		proficiencies: [],
		acMods: [],
		hp: 10,
		maxHp: 10,
	};
	for (const [byte, expected] of [
		[1, 2],
		[3, 6],
		[5, 10],
		[6, 1],
		[7, 3],
		[0, 0],
	]) {
		const actor = importCreature({ ...base, numAttacks: byte }, {});
		assert.equal(actor.BaseStats[IE.IE_NUMBEROFATTACKS], expected, `APR byte ${byte}`);
	}
});

test("CRE import stamps THAC0/AC/saves signed (CREImporter.cpp:1290–1310)", () => {
	const actor = importCreature(
		{
			scripts: [],
			items: [],
			itemSlots: [],
			resistances: [],
			skills: [],
			proficiencies: [],
			acMods: [1, 2, 3, 4],
			hp: 10,
			maxHp: 10,
			thac0: -5,
			naturalAc: 7,
			saves: [-3, 1, 2, 3, 4],
			numAttacks: 1,
		},
		{},
	);
	assert.equal(actor.ToHit.base, -5, "ToHit byte stored raw (signed)");
	assert.equal(actor.AC.GetNatural(), 7);
	assert.equal(actor.BaseStats[IE.IE_ARMORCLASS], 7);
	assert.equal(actor.BaseStats[IE.IE_ACCRUSHINGMOD], 1);
	assert.equal(actor.BaseStats[IE.IE_ACSLASHINGMOD], 4);
	// stats_t is ieDword (Actor.h:451–452): the byte -3 is stored as 0xFFFFFFFD and
	// only a `(signed)` cast makes it negative again (the cast sites are enumerated
	// in the integer-law audit).
	assert.equal(
		actor.BaseStats[IE.IE_SAVEVSDEATH],
		4294967293,
		"negative save keeps its ieDword pattern",
	);
	assert.equal(signedStat(actor.BaseStats[IE.IE_SAVEVSDEATH]), -3, "the signed view is -3");
	assert.equal(actor.BaseStats[IE.IE_SAVEVSSPELL], 4);
});

// --- real-disc pins ---

test("CRE import attaches script slots, items and the equipped weapon (real disc)", {
	skip: ENABLED ? false : "set GRB_TEST_DATA=1 to boot against the BG2 demo disc",
}, async () => {
	const { eng } = await bootArena();
	await eng.cache.prefetchCreature("MEPFIR01");
	assert.ok(eng.cache.peekBcs("MEPFIR"), "creature BCS prefetched with the CRE");
	assert.ok(eng.cache.peekBcs("GENSHT01"), "override BCS prefetched");
	const foe = eng.gameData.getCreature("MEPFIR01");
	assert.equal(foe.Scripts[0]?.name, "GENSHT01", "SCR_OVERRIDE slot");
	assert.equal(foe.Scripts[7]?.name, "MEPFIR", "SCR_DEFAULT slot");
	// the MEPFIR creature weapon lands in the first melee slot (QuerySlot(10)=35)
	assert.equal(foe.inventory.getSlotItem(35)?.ItemResRef, "MEPFIR");
	assert.ok(foe.getStat(IE.IE_NUMBEROFATTACKS) > 0, "APR imported from the CRE byte");
	// the first AttackCore pass equips lazily; force it here to pin the cache path
	foe.inventory.equipBestWeapon(1 /* EQUIP_MELEE */);
	assert.ok(foe.getWeapon(false), "creature weapon resolves a melee header");
});

test("area script attaches to slot 7 and executes (real disc)", {
	skip: ENABLED ? false : "set GRB_TEST_DATA=1 to boot against the BG2 demo disc",
}, async () => {
	const { eng, map, pc, tick } = await bootArena();
	assert.equal(
		map.Scripts[7]?.name,
		"AR0602",
		"area script in the last slot (AREImporter.cpp:1507)",
	);
	let executed = 0;
	const orig = eng.scriptRuntime.executeAction.bind(eng.scriptRuntime);
	eng.scriptRuntime.executeAction = (sender, action) => {
		if (sender === map) executed++;
		return orig(sender, action);
	};
	for (let t = 0; t < 200; t++) {
		tick();
		eng.game.updateScripts();
		eng.timer.update();
	}
	assert.ok(executed > 0, "the authored AR0602 area script ran actions");
	assert.ok(pc.getStat(IE.IE_HITPOINTS) > 0, "party survived the opening dungeon scripts");
});

test("END-TO-END: authored creature AI attacks the party uncommanded (real disc)", {
	skip: ENABLED ? false : "set GRB_TEST_DATA=1 to boot against the BG2 demo disc",
}, async () => {
	// seed 123: the mephit's script RNG lands its first swing early (tick ~33);
	// the intro area script is detached so it can't PlayDead the PC mid-fight.
	seedInstance(123);
	const { eng, map, pc, tick } = await bootArena();
	map.Scripts.fill(null);
	await eng.cache.prefetchCreature("MEPFIR01");
	const foe = eng.gameData.getCreature("MEPFIR01");
	foe.setPos({ x: 3720, y: 2878 }, true);
	map.addActor(foe, true);
	const hp0 = pc.getStat(IE.IE_HITPOINTS);
	let hitTick = -1;
	for (let t = 0; t < 1200 && hitTick < 0; t++) {
		tick();
		eng.game.updateScripts();
		eng.timer.update();
		if (pc.getStat(IE.IE_HITPOINTS) < hp0) hitTick = t;
	}
	assert.ok(hitTick >= 0, "the mephit's BCS script damaged the PC without any host command");
	assert.ok(foe.Scripts.some(Boolean), "the attack came from a scripted creature");
});

test("script PlaySound reaches the audio seam; a missing sound warns like ResourceManager (real disc)", {
	skip: ENABLED ? false : "set GRB_TEST_DATA=1 to boot against the BG2 demo disc",
}, async () => {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const { createSDL } = await import("@gemrb-js/sdl");
	const played = [];
	const warnings = [];
	const logger = { ...quiet, warning: (...args) => warnings.push(args) };
	// SDL + SDL_mixer on the dummy audio driver; a play is a chunk on a mixer channel
	const audio = createSDL();
	const playChannel = audio.Mix_PlayChannel;
	audio.Mix_PlayChannel = (ch, chunk, loops) => {
		played.push({ bytes: chunk.alen });
		return playChannel(ch, chunk, loops);
	};
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(GAME),
		compression: nodeCompression,
		config: { gamePath: GAME },
		logger,
		audio,
		getMilliseconds: () => 0,
	});
	setUpdateScripts(true); // r2330: this harness drives GlobalTimer::Update outside GameLoop (Interface.cpp:1898–1900)
	const area = await composeAreaView({ scheduler: eng.scheduler, name: "AR0602", logger: quiet });
	eng.cache.setSearchmap("AR0602", area.searchmap);
	await eng.cache.prefetchArea("AR0602");
	const map = eng.game.getMap("AR0602", true);
	map.Scripts.fill(null);
	map.actors.length = 0;
	const pc = eng.createPartyMember({ classId: 2, level: 7, name: "FIGHTER" });
	pc.setPos({ x: 3666, y: 2878 }, true);
	map.addActor(pc, true);
	warnings.length = 0;
	// Actions.cpp:1933–1944 → AudioPlayback::Play (the NEWGAME disintegrate sting, eff_m20)
	pc.addAction(eng.textCompiler.generateAction('PlaySound("EFF_M20")'), eng.scriptRuntime);
	pc.addAction(eng.textCompiler.generateAction('PlaySound("NOSUCHSD")'), eng.scriptRuntime);
	for (let i = 0; i < 5; i++) eng.game.updateScripts();
	// AudioPlayback::Play → SDLAudioBackend::LoadSound (SDLAudio.cpp:371–402) → Mix_PlayChannel
	// (ChannelManager.cpp:44)
	assert.equal(played.length, 1, "the existing sound reaches a mixer channel");
	assert.ok(played[0].bytes > 1000, "with its decoded PCM");
	const miss = warnings.filter(([mod]) => mod === "ResourceManager");
	assert.equal(miss.length, 1, "the missing sound is reported once");
	assert.match(miss[0].slice(1).join(" "), /Couldn't find.*NOSUCHSD/);
});

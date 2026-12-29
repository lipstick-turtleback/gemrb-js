// SPDX-License-Identifier: GPL-2.0-or-later
// mechanics/runtime/boot-order.md §3: a dev entry never enters a game from host code. It arms the
// engine's DevStart chain (GemRB's demo/Start.py + SetupGame.py) with a recipe, and the
// pre-game loop's HandleFlags runs LoadGame(None) → DevSetup → EnterGame like a real start.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
	BitOp,
	bootEngine,
	extToType,
	GS,
	IE,
	parseGam,
	resetCommonTables,
	serializeGam,
} from "@gemrb-js/engine";
import {
	destroyInterface,
	getNextScript,
	getQuitFlag,
	getWorldMap,
	isLoadPending,
	QuitFlags,
	setNextScript,
	setWorldMapNames,
} from "@gemrb-js/engine/core/Interface.js";
import { GAMVersion } from "@gemrb-js/engine/core/versions.js";
import { addLogWriter, removeLogWriter } from "@gemrb-js/formats/core/Logging/Logging.js";
import { runMenus } from "@gemrb-js/host";
import { nodeCompression } from "@gemrb-js/platform-node/compression";
import { NodeFilesystem } from "@gemrb-js/platform-node/filesystem";
import { buildHostParty, DEBUG_PARTY, DEBUG_PARTY_GOLD, devEntryRecipe } from "@gemrb-js/scenarios";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";

/** mulberry32 — a seeded [0,1) source (a constant one would never pass GUICG4's reroll law). */
function seeded(seed) {
	let a = seed >>> 0;
	return () => {
		a = (a + 0x6d2b79f5) >>> 0;
		let t = a;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

const quiet = { warning() {}, debug() {}, message() {}, error() {}, once() {}, getLevel: () => 0 };

test("devEntryRecipe picks the save, random-hero or host-party recipe", () => {
	const onSaveQueued = () => {};
	assert.deepEqual(devEntryRecipe({}, { saveSlot: "save/000000001-Quick-Save", onSaveQueued }), {
		saveSlot: "save/000000001-Quick-Save",
		onSaveQueued,
	});
	assert.equal(typeof devEntryRecipe({}, { randomHero: true }).setupParty, "function");
	assert.equal(typeof devEntryRecipe({}, { debugMode: true }).setupParty, "function");
	assert.equal(devEntryRecipe({}, {}).saveSlot, undefined);
});

test("buildHostParty refuses without a START/STARTARE area", () => {
	assert.equal(buildHostParty({}, { startArea: null }), false);
});

test("the browser leaves the campaign's message pane size to the engine (LOGOPEN-2)", () => {
	for (const file of [
		"../../apps/game/boot/open-game.js",
		"../../packages/host/src/game.js",
		"../../packages/scenarios/src/dev-entry.js",
	]) {
		const source = readFileSync(new URL(file, import.meta.url), "utf8");
		assert.ok(!/\bGS\.(?:DIALOGMASK|SMALLDIALOG|MEDIUMDIALOG|LARGEDIALOG)\b/.test(source), file);
	}
});

/** Pump the pre-game loop until EnterGame reaches the host seam (bounded: 400 frames). */
async function enterThroughFlags(eng) {
	let entry = null;
	eng.guiHooks.enterGame = (pc, saved) => {
		entry = { pc, saved };
	};
	for (let frame = 0; frame < 400 && !entry; frame++) {
		eng.updatePregameLoop();
		await new Promise((resolve) => setImmediate(resolve)); // DevStart's async template load
	}
	return entry;
}

const path = gameFolder("Baldur's Gate II Enhanced Edition/");
const skip = process.env.GRB_TEST_EE !== "1" && "set GRB_TEST_EE=1 to use local game data";

test("BG2:EE pre-game stops and reports missing or unreadable saves", { skip }, async (t) => {
	const frames = new Map();
	let nextFrame = 0;
	const platform = {
		window: new EventTarget(),
		requestAnimationFrame: (frame) => {
			frames.set(++nextFrame, frame);
			return nextFrame;
		},
		cancelAnimationFrame: (id) => frames.delete(id),
	};
	for (const [key, value] of Object.entries(platform)) {
		const previous = Object.getOwnPropertyDescriptor(globalThis, key);
		Object.defineProperty(globalThis, key, { configurable: true, value });
		t.after(() => {
			if (previous) Object.defineProperty(globalThis, key, previous);
			else Reflect.deleteProperty(globalThis, key);
		});
	}

	const eng = await bootEngine({
		filesystem: new NodeFilesystem(path),
		compression: nodeCompression,
		config: { gamePath: path },
		logger: quiet,
	});
	eng.guiHooks.windowServices = {};
	const prepared = { manager: { drawWindows() {} }, events: {} };
	const canvas = new EventTarget();
	const video = { swapBuffers() {} };
	const observeFailure = async () => {
		const abort = new AbortController();
		let outcome;
		const entry = runMenus({ eng, video, windows: prepared }, { signal: abort.signal }).then(
			(result) => {
				outcome = { result };
			},
			(error) => {
				outcome = { error };
			},
		);
		try {
			// Each explicit frame leaves time for a rejected LoadGame promise to settle.
			for (let i = 0; i < 4 && !outcome; i++) {
				const [id, frame] = frames.entries().next().value;
				frames.delete(id);
				frame();
				await new Promise((resolve) => setImmediate(resolve));
			}
			assert.ok(outcome?.error, "a failed save must reject entry without waiting for abort");
			assert.equal(frames.size, 0, "pre-game rendering stops");
			assert.equal(eng.guiHooks.enterGame, null, "pre-game restores the entry hook");
			assert.equal(eng.guiHooks.entryFailed, null, "pre-game restores the failure hook");
			return outcome.error.message;
		} finally {
			abort.abort();
			await entry;
		}
	};

	eng.armDevStart(devEntryRecipe(eng, { saveSlot: "missing-slot" }));
	assert.match(await observeFailure(), /missing-slot/);

	eng.queueLoadGame({ getName: () => "Unreadable slot", getGame: () => null });
	eng.guiScriptSvc().enterGame();
	assert.match(await observeFailure(), /Unreadable slot/);
	assert.equal(eng.game.pcs.length, 0);
});

test("BG2:EE a missing save stream blocks entry, then a queued default load publishes the campaign", {
	skip,
}, async () => {
	const failures = [];
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(path),
		compression: nodeCompression,
		config: { gamePath: path, SaveAsOriginal: 1 },
		logger: { ...quiet, error: (...args) => failures.push(args.join(" ")) },
	});
	eng.clearNextScript();
	let entries = 0;
	let closedStreams = 0;
	eng.guiHooks.enterGame = () => ++entries;
	eng.queueLoadGame({
		getName: () => "Incomplete slot",
		getGame: () => null,
		getSave: () => ({ close: () => ++closedStreams }),
	});
	eng.guiScriptSvc().enterGame();
	setNextScript("Start");
	eng.updatePregameLoop();
	await new Promise((resolve) => setImmediate(resolve));
	eng.updatePregameLoop();
	assert.equal(entries, 0, "missing GAM cannot enter an empty game");
	assert.equal(closedStreams, 1, "an opened SAV is still closed on rejection");
	assert.equal(getQuitFlag() & (QuitFlags.ENTERGAME | QuitFlags.CHANGESCRIPT), 0);
	assert.ok(failures.some((line) => line.includes("Incomplete slot")));
	assert.equal(getWorldMap(), null);

	// IWD2 uses a 2.0 default GAM and forces 2.2 for writing. The BG2:EE GAM
	// exercises the same input-layout / output-version split.
	const getBytes = eng.scheduler.getBytes.bind(eng.scheduler);
	const gamType = extToType("gam");
	const template = parseGam(
		{ name: "BALDUR.GAM", bytes: await getBytes("BALDUR", gamType) },
		{ enhancedEdition: true },
	);
	const authoredPC = template.npcs.find((record) => record.creResRef === "MINSC7");
	assert.ok(authoredPC);
	const authoredGam = serializeGam({
		...template,
		party: [{ ...authoredPC, partyOrder: 0, selected: 1 }],
		npcs: template.npcs.filter((record) => record !== authoredPC),
	});
	eng.scheduler.getBytes = (ref, type) =>
		ref === "BALDUR" && type === gamType ? authoredGam : getBytes(ref, type);
	setWorldMapNames("WORLDMAP", "WORLDMAP");
	eng.queueLoadGame(null, GAMVersion.IWD2);
	eng.updatePregameLoop();
	assert.equal(isLoadPending(), true);
	for (let frame = 0; frame < 400 && isLoadPending(); frame++) {
		await new Promise((resolve) => setImmediate(resolve));
		eng.updatePregameLoop();
	}
	assert.equal(isLoadPending(), false);
	assert.ok(eng.game.npcs.some((actor) => actor.creResRef === "IMOEN10"));
	assert.equal(eng.game.getFirstSelectedPC(true)?.creResRef, "MINSC7");
	assert.ok(getWorldMap()?.getWorldMap(0)?.getEntryCount() > 0);
	assert.ok(getWorldMap()?.getWorldMap(1)?.getEntryCount() > 0, "configured second WMP loaded");
	assert.equal(eng.game.version, GAMVersion.IWD2);
});

for (const [label, opts, check] of [
	[
		"?chargen=0 provisional fighter",
		{},
		(eng, entry) => {
			assert.equal(eng.game.pcs.length, 1);
			assert.ok(entry.pc.AreaName, "InitActorPos placed the fighter");
		},
	],
	[
		"?debug=1 debug party",
		{ debugMode: true },
		(eng) => {
			assert.equal(eng.game.pcs.length, DEBUG_PARTY.length);
			assert.equal(eng.game.partyGold, DEBUG_PARTY_GOLD);
		},
	],
	[
		"?hero=random",
		{ randomHero: true, rand: seeded(3) },
		(eng, entry) => {
			assert.equal(eng.game.pcs.length, 1);
			assert.ok(entry.pc.AreaName, "CharGenEnd placed the hero");
		},
	],
	[
		"?hero=random&campaign=blackpits",
		{ randomHero: true, campaign: "blackpits", rand: seeded(3) },
		(eng, entry) => {
			// STARTBP.2DA (area, point, XP) and TBPPARTY.2DA rows 1–5 beside the player's hero.
			assert.equal(entry.pc.getBase(IE.IE_XP), 500000);
			assert.deepEqual(eng.game.pcs.map((pc) => pc.getName()).slice(1), [
				"Tyras",
				"Mireille",
				"Vidania",
				"Rurik",
				"Zeris",
			]);
			for (const pc of eng.game.pcs) {
				assert.equal(pc.AreaName, "OH8000");
				assert.deepEqual([pc.Pos.x, pc.Pos.y], [2, 2]);
			}
		},
	],
]) {
	test(`BG2:EE ${label} enters through DevStart → DevSetup → QF_ENTERGAME`, { skip }, async (t) => {
		t.after(() => resetCommonTables());
		resetCommonTables();
		const eng = await bootEngine({
			filesystem: new NodeFilesystem(path),
			compression: nodeCompression,
			config: { gamePath: path },
			logger: quiet,
		});
		assert.equal(getNextScript(), "Start", "Init armed Start (Interface.cpp:408)");
		const startRow = eng.cache.peekTable("START")?.getField("NORMAL", "AREA") ?? "START_AREA";
		const startArea = eng.cache.peekTable("STARTARE")?.getRow(startRow)?.[0];
		eng.armDevStart(devEntryRecipe(eng, { ...opts, startArea }));
		assert.equal(getNextScript(), "DevStart", "the dev entry replaced Start, never erased it");
		const entry = await enterThroughFlags(eng);
		assert.ok(entry?.pc, "QF_ENTERGAME reached the host seam");
		assert.equal(entry.saved, false);
		assert.equal(eng.game.controlStatus & GS.DIALOGMASK, GS.MEDIUMDIALOG, "five-line log at entry");
		assert.equal(eng.guiScriptSvc().getVar("SeenIntroVideos"), null, "Start.OnLoad never ran");
		// Host-built parties get demo/SetupGame.py:18's party AI; the random hero leaves through
		// the real CharGenEnd, so it keeps the GAM's ControlStatus like any chargen hero.
		if (!opts.randomHero)
			assert.equal(
				eng.game.controlStatus & GS.PARTYAI,
				GS.PARTYAI,
				"party AI on (demo/SetupGame.py:18)",
			);
		assert.equal(getQuitFlag() & QuitFlags.CHANGESCRIPT, 0, "no script left pending");
		check(eng, entry);
	});
}

test("BG2:EE ?save= queues the slot through QF_LOADGAME and enters the loaded game", {
	skip,
}, async (t) => {
	// boot-order slice 3 + BO-6: GUILOAD.LoadGamePress order (GUILOAD.py:135–150), with the
	// port's async LoadGame held inside HandleFlags until it settles (Interface.cpp:845–884).
	const { SaveFilesystem } = await import("@gemrb-js/platform-web/save-filesystem");
	const { webCompression } = await import("@gemrb-js/platform-web/compression");
	const { fakeDir } = await import("@gemrb-js/test-kit/fake-folder");
	t.after(() => resetCommonTables());
	resetCommonTables();
	const opfs = fakeDir();
	const base = new NodeFilesystem(path);
	const filesystem = () => new SaveFilesystem(base, { root: async () => opfs });
	const boot = (fs) =>
		bootEngine({
			filesystem: fs,
			compression: webCompression,
			config: { gamePath: path },
			logger: quiet,
		});

	const fs1 = filesystem();
	const first = await boot(fs1);
	const startRow = first.cache.peekTable("START")?.getField("NORMAL", "AREA") ?? "START_AREA";
	const startArea = first.cache.peekTable("STARTARE")?.getRow(startRow)?.[0];
	first.armDevStart(devEntryRecipe(first, { startArea })); // ?chargen=0: InitActorPos places the hero
	const firstEntry = await enterThroughFlags(first);
	assert.ok(firstEntry?.pc);
	assert.equal(first.game.controlStatus & GS.DIALOGMASK, GS.MEDIUMDIALOG);
	// Simulate contracting the log before saving (MessageWindow.py:154–174).
	first.game.setControlStatus(GS.DIALOGMASK, BitOp.NAND);
	// the host hook's ChangeMap (Interface.cpp:871–878); the test stub replaces it
	first.game.getMap(firstEntry.pc.AreaName, true);
	first.game.partyGold = 4242;
	// Game.cpp:307–323, Actor.cpp:1279–1289 — the already initialized
	// hero still carries starting gold when this fixture saves.
	const carried = firstEntry.pc.getBase(IE.IE_GOLD);
	assert.ok(carried > 0);
	const total = first.game.partyGold + carried;
	let written;
	first.onSaveRequested = (write) => {
		written = fs1.commitNow(() => write(null));
	};
	first.control.onKeyPress({ keycode: first.quickSaveKey, character: "q" }, 0);
	assert.equal(await written, 0);

	const abandoned = await boot(filesystem());
	const abandonedSlot = abandoned.getSaveGames().find((save) => save.getName() === "Quick-Save");
	assert.ok(abandonedSlot, "the old session can read the quick-save");
	// GemRB.LoadGame only queues (GUIScript.cpp:324–331, PR57-7): nothing loads before the
	// flag pump, which starts the load and holds the pass (BO-6).
	assert.equal(abandoned.guiScriptSvc().loadGame(abandonedSlot), true);
	assert.equal(isLoadPending(), false, "GemRB.LoadGame loaded immediately");
	const refusals = [];
	const writer = {
		writeLogMessage: (m) => refusals.push(`${m.owner} ${m.message}`),
		flush() {},
	};
	addLogWriter(writer);
	abandoned.pumpFlags();
	assert.equal(isLoadPending(), true, "the flag pump did not start the queued load");
	// SAVELOAD24-F3 (r2114): the guard is *this* Interface’s lifetime — `close()` is the
	// host seam apps/game/main.js calls on re-boot, not the process-wide game holder.
	abandoned.close();
	// The in-flight load refuses at its next closed-session check and the held pass
	// settles (Interface.js BO-6 failure arm). Bound: 200 macrotasks.
	for (let i = 0; i < 200 && isLoadPending(); i++) await new Promise((r) => setTimeout(r, 0));
	assert.equal(isLoadPending(), false, "the abandoned load never settled");
	removeLogWriter(writer);
	assert.ok(
		refusals.some((line) => /queued load failed .*closed game session/.test(line)),
		`the load was not refused for the closed session: ${refusals.join(" | ")}`,
	);
	assert.equal(getQuitFlag() & QuitFlags.ENTERGAME, 0, "a refused load must not enter");
	destroyInterface();
	assert.equal(getWorldMap(), null, "the abandoned load cannot publish its world map");

	resetCommonTables();
	const second = await boot(filesystem());
	const slot = second.getSaveGames().find((save) => save.getName() === "Quick-Save");
	assert.ok(slot, "the quick-save is listed under the save root");
	let queued = null;
	second.armDevStart(
		devEntryRecipe(second, { saveSlot: slot.getPath(), onSaveQueued: (save) => (queued = save) }),
	);
	const entry = await enterThroughFlags(second);
	assert.equal(queued?.getPath(), slot.getPath());
	assert.ok(entry?.pc, "QF_ENTERGAME reached the host seam");
	assert.equal(entry.saved, true, "entered from the save");
	assert.equal(second.game.controlStatus & GS.DIALOGMASK, GS.SMALLDIALOG, "saved size survives");
	assert.equal(second.game.pcs.length, 1, "the loaded party, not an empty game");
	assert.equal(entry.pc.AreaName, firstEntry.pc.AreaName);
	assert.equal(second.game.partyGold, total, "entry pools the saved gold");
	assert.equal(entry.pc.getBase(IE.IE_GOLD), 0);
	second.game.consolidateParty();
	assert.equal(second.game.partyGold, total, "no second donation");
	assert.equal(getQuitFlag() & (QuitFlags.LOADGAME | QuitFlags.ENTERGAME), 0);
});

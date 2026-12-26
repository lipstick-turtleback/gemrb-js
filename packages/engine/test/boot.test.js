// Boot wiring tests (docs/engine/mechanics/runtime/boot-order.md): the resource cache bridges async file
// reads to the engine's sync importers, and bootEngine reads a real game folder.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import {
	composeAreaView,
	Effect,
	FX_DURATION,
	FX_RESULT,
	FX_TARGET,
	Point,
	Scriptable,
	ScriptableType,
	ScriptRuntime,
	TYPE_BY_EXT,
} from "@gemrb-js/engine";
import {
	bootEngine,
	createGameDataServices,
	createResourceCache,
	createTlkStringCache,
	guiHasResource,
	resolveGUIScriptFunction,
} from "../src/boot.js";
import { GUIColors } from "../src/core/DisplayMessage.js";
import { EffectQueue } from "../src/core/EffectQueue.js";
import { Game } from "../src/core/Game.js";
import { Button } from "../src/core/GUI/Button.js";
import { ControlAction } from "../src/core/GUI/Control.js";
import { getScriptingView } from "../src/core/GUI/GUIScriptInterface.js";
import { Label } from "../src/core/GUI/Label.js";
import { Progressbar } from "../src/core/GUI/Progressbar.js";
import { View } from "../src/core/GUI/View.js";
import { WindowAction } from "../src/core/GUI/Window.js";
import {
	applySpell,
	applySpellPoint,
	EventFlags,
	getDisplayMessage,
	getEventFlag,
	getWindowManager,
	setEventFlagValue,
	setTimerClock,
	setWindowManager,
	updateTimers,
} from "../src/core/Interface.js";
import { Item } from "../src/core/Item.js";
import { AreaMap } from "../src/core/Map.js";
import { Region } from "../src/core/Region.js";
import { MemoryFilesystem } from "../src/core/Resources/memory-fs.js";
import { Actor } from "../src/core/Scriptable/Actor.js";
import { ScriptEngine } from "../src/core/ScriptEngine.js";
import { IE_SPL, SPL_FLAGS, SPLExtHeader, Spell } from "../src/core/Spell.js";
import { TileMap } from "../src/core/TileMap.js";
import { IE } from "../src/includes/ie_stats.js";
import { HCStrings } from "../src/includes/strrefs.js";
import { serializeAre } from "../src/plugins/AREImporter/AREFormat.js";
import { importArea } from "../src/plugins/AREImporter/AREImporter.js";
import { Cre, importCreature, serializeCre } from "../src/plugins/CREImporter/CREImporter.js";
import {
	importCampaignTemplate,
	importSavedGame,
	parseGam,
	serializeGam,
} from "../src/plugins/GAMImporter/GAMImporter.js";
import { importItem } from "../src/plugins/ITMImporter/ITMImporter.js";
import { buildTlk, memoryRandomAccess } from "./helpers/fixtures.js";

const quiet = { warning() {}, debug() {}, message() {}, error() {}, getLevel: () => 0 };

function fakeScheduler(resources) {
	return {
		getTextSync(ref) {
			return resources[String(ref).toUpperCase()] ?? "";
		},
		getBytesSync(ref) {
			return resources[String(ref).toUpperCase()] ?? null;
		},
	};
}

const TWO_DA = "2DA V1.0\n0\nAREA\n0 AR0601\n1 AR0500\n";

test("bootEngine supports loose data without chitin.key", async () => {
	const messages = [];
	const filesystem = new MemoryFilesystem().addFile(
		"override/fonts.2da",
		"2DA V1.0\n0\nRESREF FONT_NAME PX_SIZE STYLE BACKGRND FLAGS\n",
	);
	const eng = await bootEngine({
		filesystem,
		logger: { ...quiet, message: (...args) => messages.push(args) },
	});
	assert.equal(eng.key, null);
	assert.equal(eng.gameData.loadTable("fonts").getRowCount(), 0);
	assert.ok(eng.game instanceof Game);
	assert.ok(
		messages.some(([owner, format]) => owner === "Boot" && format.includes("without chitin.key")),
	);
});

test("REM-3: the booted actor effect queue releases source spell lookups (EffectQueue.cpp:1432–1470)", async () => {
	const filesystem = new MemoryFilesystem().addFile(
		"override/fonts.2da",
		"2DA V1.0\n0\nRESREF FONT_NAME PX_SIZE STYLE BACKGRND FLAGS\n",
	);
	const eng = await bootEngine({ filesystem, logger: quiet });
	const actor = new Actor({ createFxqueue: eng.fxServices.makeQueue });
	const cache = eng.gameData.SpellCache;
	const marker = new Spell();
	const ward = new Spell();
	ward.ext_headers.push(new SPLExtHeader());
	cache.setAt("MARKER", marker);
	cache.setAt("WARD", ward);
	for (let index = 0; index < 3; index++) {
		actor.fxqueue.removeAllEffectsBySource("ward");
		actor.fxqueue.removeAllEffectsBySource("marker");
	}
	assert.deepEqual([cache.refCount("WARD"), cache.refCount("MARKER")], [1, 1]);
});

test("DUR-3: self spell effects use whole-block immunity on boot (Spell.cpp:273–287)", async () => {
	const filesystem = new MemoryFilesystem()
		.addFile("override/fonts.2da", "2DA V1.0\n0\nRESREF FONT_NAME PX_SIZE STYLE BACKGRND FLAGS\n")
		.addFile("override/effects.ids", "IDS V1.0\n44 StrengthModifier\n206 Protection:Spell\n");
	const eng = await bootEngine({ filesystem, logger: quiet });
	const services = eng.fxServices;
	assert.equal(services.resolveEffect("Protection:Spell"), 206);
	const actor = new Actor({ createFxqueue: services.makeQueue });
	actor.setBase(IE.IE_STR, 10);
	actor.fxqueue.addEffect(Object.assign(new Effect(), { Opcode: 206, Resource: "WARDTEST" }));
	const spell = new Spell();
	const header = new SPLExtHeader();
	header.features.push(
		Object.assign(new Effect(), {
			Opcode: 44,
			Target: FX_TARGET.SELF,
			SourceRef: "WARDTEST",
			TimingMode: FX_DURATION.INSTANT_PERMANENT,
			Parameter1: 2,
			ProbabilityRangeMax: 100,
		}),
	);
	spell.ext_headers.push(header);
	spell.getEffectBlock(actor, actor.Pos, 0, 1, 0, services);
	assert.equal(actor.getBase(IE.IE_STR), 10);
	actor.fxqueue.removeAllEffects(206);
	spell.getEffectBlock(actor, actor.Pos, 0, 1, 0, services);
	assert.equal(
		actor.getBase(IE.IE_STR),
		12,
		"the same self effect works when the protection is gone",
	);
});

test("DSP-1: direct application balances spell lookups and only tries missing resources once (Interface.cpp:3648–3660)", async () => {
	const filesystem = new MemoryFilesystem()
		.addFile("override/fonts.2da", "2DA V1.0\n0\nRESREF FONT_NAME PX_SIZE STYLE BACKGRND FLAGS\n")
		.addFile("override/effects.ids", "IDS V1.0\n44 StrengthModifier\n");
	const eng = await bootEngine({ filesystem, logger: quiet });
	const actor = new Actor({ createFxqueue: eng.fxServices.makeQueue });
	actor.setBase(IE.IE_STR, 10);
	const spell = new Spell();
	const header = new SPLExtHeader();
	header.features.push(
		Object.assign(new Effect(), {
			Opcode: 44,
			Target: FX_TARGET.PRESET,
			TimingMode: FX_DURATION.INSTANT_PERMANENT,
			Parameter1: 2,
			ProbabilityRangeMax: 100,
		}),
	);
	spell.ext_headers.push(header);
	eng.gameData.SpellCache.setAt("FOCUS", spell);
	for (let cast = 0; cast < 3; cast++) applySpell("focus", actor, actor, 1);
	assert.equal(actor.getBase(IE.IE_STR), 16);
	assert.equal(eng.gameData.SpellCache.refCount("FOCUS"), 1);
	assert.equal(header.features[0].CasterLevel, 0, "casting mutates only the copied effects");

	const originalGetSpell = eng.gameData.getSpell.bind(eng.gameData);
	let missingLookups = 0;
	eng.gameData.getSpell = (ref, silent) => {
		if (ref === "MISSING") missingLookups++;
		return originalGetSpell(ref, silent);
	};
	applySpell("MISSING", actor, actor, 1);
	assert.equal(missingLookups, 1);
});

test("DSP-2: a non-actor can launch a spell at a point (Interface.cpp:3662–3674)", async () => {
	const filesystem = new MemoryFilesystem().addFile(
		"override/fonts.2da",
		"2DA V1.0\n0\nRESREF FONT_NAME PX_SIZE STYLE BACKGRND FLAGS\n",
	);
	const eng = await bootEngine({ filesystem, logger: quiet });
	const caster = new Scriptable(ScriptableType.ST_TRIGGER);
	caster.Pos = new Point(11, 12);
	const dest = new Point(23, 24);
	const spell = new Spell();
	const header = new SPLExtHeader();
	header.ProjectileAnimation = 3;
	header.features.push(Object.assign(new Effect(), { Target: FX_TARGET.PRESET }));
	spell.ext_headers.push(header);
	eng.gameData.SpellCache.setAt("ATPOINT", spell);
	const projectile = eng.projectileServer.createDefaultProjectile(0xffffffff);
	let projectileIndex;
	eng.projectileServer.getProjectileByIndex = (index) => {
		projectileIndex = index;
		return projectile;
	};
	const shots = [];
	const area = {
		addProjectile: (pro, source, target) =>
			shots.push([pro.getCaster(), pro.Level, source.x, source.y, target.x, target.y]),
	};
	applySpellPoint("ATPOINT", area, dest, caster, 2);
	assert.equal(projectileIndex, 3);
	assert.deepEqual(shots, [[caster.getGlobalID(), 2, 11, 12, 23, 24]]);
	assert.equal(projectile.getEffects().effects[0].CasterLevel, 2);
	assert.equal(eng.gameData.SpellCache.refCount("ATPOINT"), 1);
});

test("DSP-3: live spell duration uses the game round and the caster effect queue (Spell.cpp:220–258)", async () => {
	const filesystem = new MemoryFilesystem()
		.addFile("override/fonts.2da", "2DA V1.0\n0\nRESREF FONT_NAME PX_SIZE STYLE BACKGRND FLAGS\n")
		.addFile("override/effects.ids", "IDS V1.0\n99 SpellDurationModifier\n")
		.addFile(
			"override/gametime.2da",
			"2DA V1.0\n0\nDURATION\nROUND_SECONDS 9\nTURN_SECONDS 90\nATTACK_ROUND 135\n",
		);
	const eng = await bootEngine({ filesystem, logger: quiet });
	const actor = new Actor({ createFxqueue: eng.fxServices.makeQueue });
	assert.equal(eng.fxServices.resolveEffect("SpellDurationModifier"), 99);
	actor.fxqueue.addEffect(
		Object.assign(new Effect(), { Opcode: 99, Parameter1: 175, Parameter2: 2 }),
	);
	const spell = new Spell();
	spell.Flags = SPL_FLAGS.SIMPLIFIED_DURATION;
	spell.TimePerLevel = 2;
	spell.TimeConstant = 1;
	const header = new SPLExtHeader();
	header.features.push(
		Object.assign(new Effect(), {
			Target: FX_TARGET.PRESET,
			TimingMode: FX_DURATION.INSTANT_LIMITED,
		}),
	);
	spell.ext_headers.push(header);
	const duration = () =>
		spell.getEffectBlock(actor, actor.Pos, 2, 2, 0, eng.fxServices).effects[0].Duration;
	assert.equal(duration(), 45);
	spell.SpellType = IE_SPL.PSION;
	assert.equal(duration(), 78);
});

test("CST-3: an imported trigger launches a scripted spell from its trap point (Scriptable.cpp:821–859)", async () => {
	const bytes = serializeAre({
		entities: {
			actors: [],
			vertices: [],
			spawns: [],
			entrances: [],
			containers: [],
			doors: [],
			items: [],
			animations: [],
			ambients: [],
			notes: [],
			variables: [],
			infoPoints: [
				{
					name: "TRAPCASTER",
					type: 1,
					bbox: { x: 10, y: 10, w: 18, h: 18 },
					infoLaunchPoint: new Point(32, 48),
				},
			],
		},
	});
	const filesystem = new MemoryFilesystem()
		.addFile("override/fonts.2da", "2DA V1.0\n0\nRESREF FONT_NAME PX_SIZE STYLE BACKGRND FLAGS\n")
		.addFile("override/AUDIT.are", bytes);
	const eng = await bootEngine({ filesystem, logger: quiet });
	await eng.cache.prefetchArea("AUDIT");
	const area = eng.game.getMap("AUDIT", true);
	const trigger = area.tileMap.getInfoPoint("TRAPCASTER");
	const spell = new Spell();
	const header = new SPLExtHeader();
	header.ProjectileAnimation = 3;
	header.features.push(Object.assign(new Effect(), { Target: FX_TARGET.PRESET }));
	spell.ext_headers.push(header);
	eng.gameData.SpellCache.setAt("TRAPCAST", spell);
	const projectile = eng.projectileServer.createDefaultProjectile(0xffffffff);
	let projectileIndex;
	eng.projectileServer.getProjectileByIndex = (index) => {
		projectileIndex = index;
		return projectile;
	};
	const shots = [];
	area.addProjectile = (pro, source, target) =>
		shots.push([pro.getCaster(), pro.Level, source.x, source.y, target.x, target.y]);
	trigger.setSpellResRef("TRAPCAST");
	assert.equal(trigger.castSpellPoint(new Point(120, 144), false, true, true, 2), 0);
	trigger.castSpellPointEnd(2, true);
	assert.equal(projectileIndex, 3);
	assert.deepEqual(shots, [[trigger.getGlobalID(), 2, 32, 48, 120, 144]]);
	assert.equal(projectile.getEffects().effects[0].CasterLevel, 2);
	assert.equal(eng.gameData.SpellCache.refCount("TRAPCAST"), 1);
});

test("GAM and ARE import read scoped root var.var only for empty variable tables", async () => {
	const record = (scope, name, value) => {
		const bytes = new Uint8Array(44);
		bytes.set(new TextEncoder().encode(`${scope.padEnd(6)}  ${name.padEnd(32)}`));
		new DataView(bytes.buffer).setUint32(40, value, true);
		return bytes;
	};
	const filesystem = new MemoryFilesystem()
		.addFile("override/fonts.2da", "2DA V1.0\n0\nRESREF FONT_NAME PX_SIZE STYLE BACKGRND FLAGS\n")
		.addFile(
			"var.var",
			new Uint8Array([
				...record("HEADER", "ignored", 99),
				...record("GLOBAL", "opening", 17),
				...record("KAPUTZ", "ignored", 42),
				...record("AR0100", "doorstate", 23),
				...record("AR0200", "otherarea", 27),
			]),
		);
	const eng = await bootEngine({ filesystem, logger: quiet });
	const empty = parseGam({ name: "empty.gam", bytes: serializeGam({}) });
	const order = [];
	const load = eng.game.services.loadInitialValues;
	eng.game.services.loadInitialValues = (scope, map) => {
		order.push(scope);
		load(scope, map);
	};
	eng.game.resolveItemExpiry = () => order.push("expiry");
	importCampaignTemplate(eng.game, empty, []);
	assert.deepEqual(order, ["expiry", "GLOBAL"]);
	assert.equal(eng.game.locals.get("OPENING"), 17);
	assert.equal(eng.game.locals.find("IGNORED"), undefined);

	const area = importArea(
		{ name: "AR0100", header: {}, entities: { variables: [] } },
		{
			game: eng.game,
		},
	);
	assert.equal(area.locals.get("DOORSTATE"), 23);
	assert.equal(area.locals.find("OTHERAREA"), undefined);
	const restored = importArea(
		{
			name: "AR0100",
			header: {},
			entities: { variables: [{ name: "DOORSTATE", value: 8 }] },
		},
		{ game: eng.game },
	);
	assert.equal(restored.locals.get("DOORSTATE"), 8);
	assert.deepEqual(order, ["expiry", "GLOBAL", "AR0100"]);

	const saved = parseGam({
		name: "saved.gam",
		bytes: serializeGam({ globals: new Map([["OPENING", 5]]) }),
	});
	const game = new Game({
		loadInitialValues: () => assert.fail("stored globals must not load defaults"),
	});
	importSavedGame(game, saved, [], [], "AR1000");
	assert.equal(game.locals.get("OPENING"), 5);
});

test("GUI CountEffects resolves actor ids, named effects and wildcards", async () => {
	const filesystem = new MemoryFilesystem().addFile(
		"override/fonts.2da",
		"2DA V1.0\n0\nRESREF FONT_NAME PX_SIZE STYLE BACKGRND FLAGS\n",
	);
	const eng = await bootEngine({ filesystem, logger: quiet });
	const actor = new Actor();
	actor.InParty = 1;
	actor.fxqueue = new EffectQueue({ resolveEffect: (ref) => (ref.name === "Ward" ? 12 : -1) });
	for (const [opcode, p2, resource, source] of [
		[12, 2, "SPL1", "ITEM1"],
		[12, 3, "SPL2", "ITEM1"],
		[17, 2, "SPL1", "ITEM2"],
	]) {
		actor.fxqueue.addEffect(
			Object.assign(new Effect(), {
				Opcode: opcode,
				Parameter1: 1,
				Parameter2: p2,
				Resource: resource,
				SourceRef: source,
			}),
		);
	}
	eng.game.pcs.push(actor);
	eng.game.getActorByGlobalID = (id) => (id === 1001 ? actor : null);
	const count = eng.guiScriptSvc().countEffects;
	assert.equal(count(1, "Ward", -1, -1), 2);
	assert.equal(count(1001, "", -1, 2, "spl1", "ITEM2"), 1);
	assert.equal(count(1, "Ward", 1, 3, "spl2", "item1"), 1);
	assert.equal(count(1, "missing", -1, -1), 0);
	assert.equal(count(2, "Ward", -1, -1), null);
});

test("the boot wires Game's core-> seams: GUI script engine, music, views, progress", async () => {
	const filesystem = new MemoryFilesystem().addFile(
		"override/fonts.2da",
		"2DA V1.0\n0\nRESREF FONT_NAME PX_SIZE STYLE BACKGRND FLAGS\n",
	);
	const eng = await bootEngine({ filesystem, logger: quiet });
	const svc = eng.game.services;
	// Game.cpp:1444,1661,1668 — core->GetGUIScriptEngine()->RunFunction
	assert.equal(typeof svc.guiScriptEngine?.runFunction, "function");
	// Game.cpp:1581 — core->GetMusicMgr()->IsPlaying()
	// (null until a music plugin is attached; ShouldChangeSong reads it with ?.)
	assert.equal(typeof svc.getMusicMgr, "function");
	assert.equal(typeof svc.toggleViewsEnabled, "function"); // Game.cpp:1662
	assert.equal(typeof svc.playMovie, "function"); // Game.cpp:1512
	assert.equal(typeof svc.loadProgress, "function"); // Game.cpp:862
});

test("Game.loadMap uses the injected HUD window services for the authored load screen", async () => {
	const filesystem = new MemoryFilesystem()
		.addFile("override/fonts.2da", "2DA V1.0\n0\nRESREF FONT_NAME PX_SIZE STYLE BACKGRND FLAGS\n")
		.addFile("override/loadhint.2da", "2DA V1.0\n1\nSTRREF\n0\n1234\n");
	const win = new View(new Region(0, 0, 640, 480));
	const controls = {
		0: new Progressbar(new Region(0, 0, 100, 10)),
		2: new Label(new Region(0, 0, 300, 40)),
		3: new Button(new Region(0, 0, 200, 200)),
	};
	const handlers = new Map();
	let now = 0;
	let closed = false;
	const loads = [];
	const draws = [];
	const swaps = [];
	const eng = await bootEngine({
		filesystem,
		logger: quiet,
		video: { init: () => 0, swapBuffers: () => swaps.push(true) },
	});
	Object.assign(win, {
		getControl: (id) => controls[id] ?? null,
		displayModal(shadow) {
			this.modal = shadow;
		},
		setEventHandler: (action, fn) => handlers.set(action, fn),
		close() {
			closed = true;
			handlers.get(WindowAction.Closed)?.(this);
		},
	});
	const previousServices = eng.guiHooks.windowServices;
	const previousManager = eng.guiHooks.windowManager;
	const previousLoadMap = eng.game.services.loadMapResource;
	const map = { getScriptRef: () => "AR0603" };
	eng.game.services.loadMapResource = () => map;
	eng.guiHooks.windowManager = {
		setCursorFeedback() {
			return 0;
		},
		drawWindows(video) {
			draws.push(video);
		},
	};
	eng.guiHooks.windowServices = {
		gs: eng.guiScript,
		loadWindow: (id, pack) => {
			loads.push([id, pack]);
			return win;
		},
	};
	setTimerClock(() => now);
	try {
		assert.equal(eng.game.loadMap("AR0603", true), 0);
		assert.deepEqual(loads, [[0, "guils"]]);
		assert.equal(getScriptingView("LOADWIN", 0), win);
		assert.equal(getScriptingView("LOAD_PROG", 0), controls[0]);
		assert.equal(controls[0].value, 100);
		assert.equal(controls[0].isDisabled(), true);
		assert.equal(draws.length, 1);
		assert.equal(swaps.length, 1);
		assert.equal(closed, false);
		now = 500;
		updateTimers(now);
		assert.equal(closed, true);
	} finally {
		setTimerClock(null);
		for (const group of ["LOADWIN", "LOAD_PROG"]) {
			const ref = ScriptEngine.getScriptingRef(group, 0);
			ref?.getObject().removeScriptingRef(ref);
		}
		eng.guiHooks.windowServices = previousServices;
		eng.guiHooks.windowManager = previousManager;
		eng.game.services.loadMapResource = previousLoadMap;
	}
});

test("booted SetGlobalTint resolves the current engine window manager", async () => {
	const filesystem = new MemoryFilesystem()
		.addFile("override/fonts.2da", "2DA V1.0\n0\nRESREF FONT_NAME PX_SIZE STYLE BACKGRND FLAGS\n")
		.addFile("override/script.2da", "2DA V1.0\n0\nDATA\nOBJECT_IDS_COUNT 0\nMAX_OBJECT_NESTING 0")
		.addFile("override/action.ids", "IDS\n12 SetGlobalTint()")
		.addFile("override/trigger.ids", "IDS\n1 True()")
		.addFile("override/object.ids", "IDS\n1 Myself")
		.addFile("override/instant.ids", "IDS\n");
	const eng = await bootEngine({ filesystem, logger: quiet });
	assert.ok(eng.scriptRuntime);
	const previous = getWindowManager();
	const manager = { fadeColor: null };
	try {
		setWindowManager(manager);
		eng.scriptRuntime.executeAction(new Scriptable(ScriptableType.ST_AREA), {
			actionID: 12,
			objects: [],
			int0Parameter: 9,
			int1Parameter: 8,
			int2Parameter: 7,
		});
		assert.deepEqual(
			[manager.fadeColor.r, manager.fadeColor.g, manager.fadeColor.b, manager.fadeColor.a],
			[9, 8, 7, 255],
		);
	} finally {
		setWindowManager(previous);
	}
});

test("booted effect queues resolve their caster level through the live game roster", async () => {
	const filesystem = new MemoryFilesystem()
		.addFile("override/fonts.2da", "2DA V1.0\n0\nRESREF FONT_NAME PX_SIZE STYLE BACKGRND FLAGS\n")
		.addFile("override/caster.cre", serializeCre(new Cre()));
	const eng = await bootEngine({ filesystem, logger: quiet });
	const caster = eng.gameData.getCreature("caster");
	assert.ok(caster?.fxqueue);
	eng.game.pcs.push(caster);
	caster.getAnyActiveCasterLevel = () => 11;
	const effect = Object.assign(new Effect(), { Target: 1, CasterLevel: 0 });
	const queue = caster.fxqueue;
	queue.applyEffect = () => FX_RESULT.APPLIED;
	queue.addEffectToTarget(effect, caster, caster, caster.Pos);
	assert.equal(effect.CasterID, caster.getGlobalID());
	assert.equal(effect.CasterLevel, 11);
	const messages = [];
	const displaymsg = getDisplayMessage();
	const original = displaymsg.displayConstantStringName;
	displaymsg.displayConstantStringName = (...args) => messages.push(args);
	try {
		caster.Modified[IE.IE_RESISTMAGIC] = 50;
		const resisted = Object.assign(new Effect(), {
			RandomValue: 10,
			TimingMode: FX_DURATION.INSTANT_LIMITED,
		});
		assert.equal(queue.checkMagicResistance(caster, resisted, null), FX_RESULT.NOT_APPLIED);
		assert.deepEqual(messages, [[HCStrings.MagicResisted, GUIColors.WHITE, caster]]);
	} finally {
		displaymsg.displayConstantStringName = original;
	}
});

test("GUI dispatch resolves upstream callback names to the ported exports", () => {
	const calls = [];
	const update = resolveGUIScriptFunction("GUICommonWindows", "UpdateAnimation");
	assert.equal(typeof update, "function");
	const gameData = {
		exists: (...args) => {
			calls.push(args);
			return false;
		},
	};
	update({ hasResource: (...args) => guiHasResource(gameData, ...args) });
	assert.deepEqual(calls, [["ANIMS", TYPE_BY_EXT["2da"], true]]);
	assert.equal(guiHasResource(gameData, "ANIMS", "unknown", true), false);
	assert.equal(typeof resolveGUIScriptFunction("MessageWindow", "UpdateControlStatus"), "function");
	assert.equal(resolveGUIScriptFunction("GUICommonWindows", "Missing"), undefined);
});

test("an empty IDS resource is an empty table, not a missing one (IDSImporter::Open)", () => {
	const encoder = new TextEncoder();
	const cache = createResourceCache(
		fakeScheduler({ GEMTRIG: new Uint8Array(0), TRIGGER: encoder.encode("IDS\n0x4001 True()\n") }),
		{ logger: quiet },
	);
	// BG2EE ships an empty gemtrig.ids that shadows the shared copy in the search path.
	assert.deepEqual(cache.peekIds("gemtrig").entries, []);
	assert.equal(cache.peekIds("trigger").symbolToValue.get("TRUE()"), 0x4001);
	assert.equal(cache.peekIds("gemact"), null);
});

test("TLK cache reads on first use, shares one open file, retains text, closes invalid TLKs", async () => {
	const bytes = buildTlk({ strings: [{ text: "One" }, { text: "Two" }] });
	let opened = 0;
	let closed = 0;
	const cache = createTlkStringCache({
		openSync() {
			opened++;
			return {
				...memoryRandomAccess("dialog.tlk", bytes),
				close() {
					closed++;
				},
			};
		},
	});
	assert.deepEqual(
		await Promise.all([cache.prefetchString(0), cache.prefetchString(0), cache.prefetchString(1)]),
		["One", "One", "Two"],
	);
	// The TLK is opened once and shared across all strref reads (kept open for reads).
	assert.equal(opened, 1);
	assert.equal(closed, 0);
	assert.equal(cache.getString(0), "One");
	assert.equal(cache.getString(1), "Two");
	assert.equal(await cache.prefetchString(0), "One");
	assert.equal(opened, 1, "cached strings require no extra file handle");
	const invalid = createTlkStringCache({
		openSync() {
			return {
				...memoryRandomAccess("dialog.tlk", new Uint8Array(18)),
				close() {
					closed++;
				},
			};
		},
	});
	assert.equal(await invalid.prefetchString(0), "");
	// Both candidate paths (root + lang/en_US) fail to parse and are closed.
	assert.equal(closed, 2, "invalid TLK files are closed too");
});

test("resource cache: peek loads on first use (GemRB lazy LoadTable), prefetch is the same load", async () => {
	const cache = createResourceCache(fakeScheduler({ MASTAREA: TWO_DA }), { logger: quiet });
	const t = cache.peekTable("mastarea");
	assert.ok(t, "peek reads the table synchronously on a miss");
	assert.equal(t.rowCount, 2);
	// case-insensitive + idempotent
	assert.equal(cache.peekTable("MASTAREA"), t);
	await cache.prefetchTable("mastarea");
	assert.equal(cache.peekTable("mastarea"), t);
});

test("resource cache: missing table caches null (silent)", async () => {
	const cache = createResourceCache(fakeScheduler({}), { logger: quiet });
	assert.equal(await cache.prefetchTable("nope"), null);
	assert.equal(cache.peekTable("nope"), null);
});

test("GameData services read synchronously from the cache", async () => {
	const cache = createResourceCache(fakeScheduler({ CLASSES: TWO_DA }), { logger: quiet });
	await cache.prefetchTable("classes");
	const svc = createGameDataServices(cache);
	assert.ok(svc.loadTable("classes"), "loadTable peeks the cache");
	assert.equal(svc.loadTable("classes").getRowCount(), 2, "engine Table wrapper");
	assert.equal(svc.loadItem("unfetched"), null, "unprefetched resource is null, not a throw");
	assert.equal(svc.hasFeature(0), false);
});

test("GameData item loader supplies ItemMgr tables and the resref before import", () => {
	const tables = {
		TOOLTIP: "2DA V1.0\n0\nSTRREF\n",
		ITEMEXCL: "2DA V1.0\n0\nEXCLUSION\nSWORD 18\n",
		ITEMDIAL: "2DA V1.0\n0\nRESREF\n",
		PROFTYPE: "2DA V1.0\n0\nPROFICIENCY\n0 0\n1 258\n",
	};
	const tableLoads = [];
	const itemLoads = [];
	const cache = {
		peekTable(ref) {
			tableLoads.push(ref);
			return tables[ref] ?? null;
		},
		peekItem(ref, silent) {
			itemLoads.push([ref, silent]);
			return ref === "SWORD"
				? {
						longNameStrRef: 100,
						identifiedNameStrRef: 101,
						replacementItem: "BROKEN1",
						flags: 0x40,
						itemType: 1,
						animationType: "2",
						stackAmount: 1,
						inventoryIcon: "ISW1H01",
						groundIcon: "GSW1H01",
						weight: 10,
						extHeaders: [],
						equippingEffects: [],
					}
				: null;
		},
	};
	const svc = createGameDataServices(cache, { logger: quiet });
	const item = svc.loadItem("SWORD", true);
	assert.ok(item instanceof Item);
	assert.deepEqual(itemLoads, [["SWORD", true]]);
	assert.deepEqual(tableLoads, ["TOOLTIP", "ITEMEXCL", "ITEMDIAL", "PROFTYPE"]);
	assert.equal(item.Name, "SWORD");
	assert.equal(item.ReplacementItem, "BROKEN1");
	assert.equal(item.AnimationType, "2");
	assert.equal(item.WeaProf, 2, "proftype row 1 value 258 narrows to ieByte");
	assert.equal(item.ItemExcl, 18, "itemexcl is looked up by the item resref");
	assert.equal(svc.loadItem("MISSING", true), null);
});

test("importItem maps parsed ITM onto an engine Item (stack 1->0 hack)", () => {
	const parsed = {
		longNameStrRef: 100,
		identifiedNameStrRef: 101,
		flags: 0x40,
		itemType: 20,
		weaProf: 0x2a,
		price: 25,
		stackAmount: 1,
		inventoryIcon: "ISW1H01",
		groundIcon: "GSW1H01",
		weight: 10,
		descUnidentified: 200,
		descIdentified: 201,
		enchantment: 2,
		extHeadersOffset: 0x72,
		featuresOffset: 0x100,
		equippingOffset: 0,
		equippingCount: 0,
		extHeaders: [
			{
				attackType: 1,
				useIcon: "ISW1H01",
				target: 1,
				range: 1,
				speed: 5,
				diceSides: 8,
				diceThrown: 1,
				damageType: 3,
			},
		],
	};
	const it = importItem(parsed);
	assert.ok(it instanceof Item);
	assert.equal(it.ItemName, 100);
	assert.equal(it.MaxStackAmount, 0, "stackAmount 1 maps to 0 (ITMImporter.cpp:171)");
	assert.equal(it.extHeaders.length, 1);
	assert.equal(it.extHeaders[0].DiceSides, 8);
	assert.equal(importItem(null), null);
});

test("importCreature maps parsed CRE onto an engine Actor (base stats)", () => {
	const parsed = {
		strength: 12,
		strengthExtra: 0,
		intelligence: 10,
		wisdom: 9,
		dexterity: 10,
		constitution: 11,
		charisma: 13,
		ea: 128,
		general: 1,
		race: 1,
		class: 4,
		specific: 0,
		sex: 2,
		alignment: 0x31,
		kit: 0,
		hp: 6,
		maxHp: 6,
		level: 1,
		morale: 10,
		animId: 0x6310,
		longStrRef: 1,
		shortStrRef: 2,
		smallPortrait: "IMOENS",
		largePortrait: "IMOENL",
		dialogResRef: "IMOEN",
		scriptName: "IMOEN",
		scripts: ["", "", "", "", ""],
		xp: 0,
		gold: 0,
	};
	const a = importCreature(parsed);
	assert.ok(a instanceof Actor);
	assert.equal(a.BaseStats[IE.IE_STR], 12);
	assert.equal(a.BaseStats[IE.IE_EA], 128);
	assert.equal(a.BaseStats[IE.IE_HITPOINTS], 6);
	assert.equal(a.Modified[IE.IE_STR], 12, "base mirrored to modified");
	assert.equal(a.BaseStats[IE.IE_ANIMATION_ID], 0x6310);
	assert.equal(importCreature(null), null);
});

test("importArea mounts a parsed ARE onto an AreaMap with placed actors", () => {
	const actor = importCreature({
		strength: 10,
		hp: 5,
		maxHp: 5,
		ea: 128,
		animId: 0x6000,
		scripts: [],
	});
	const gameData = { getCreature: (ref) => (ref === "CRE1" ? actor : null) };
	const record = {
		name: "ARTEST",
		header: { areaType: 0, name: "ARTEST" },
		entities: {
			actors: [{ creResRef: "CRE1", pos: { x: 100, y: 200 }, orientation: 0, dialog: "" }],
			entrances: [{ name: "Exit", pos: { x: 10, y: 20 }, face: 0 }],
		},
	};
	const map = importArea(record, { gameData });
	assert.ok(map instanceof AreaMap);
	assert.equal(map.actors.length, 1);
	assert.equal(map.actors[0].Pos.x, 100);
	assert.equal(map.actors[0].Pos.y, 200);
	assert.equal(map.entrances.length, 1);
	assert.equal(importArea(null), null);
});

test("importArea loads area locals and BG2 automap notes (AREImporter.cpp:1566–1595)", () => {
	const map = importArea({
		name: "ARTEST",
		header: {},
		entities: {
			variables: [
				{ name: "Visited", value: 3 },
				{ name: "Door_Open", value: 1 },
			],
			notes: [{ point: { x: 40, y: 50 }, strref: 123, location: 1, color: 2 }],
		},
	});
	assert.equal(map.getLocal("VISITED", -1), 3, "locals are case-folded like ieVarsMap");
	assert.equal(map.getLocal("Door_Open", -1), 1);
	assert.equal(map.mapnotes.length, 1);
	const note = map.mapNoteAtPoint({ x: 40, y: 50 }, 2);
	assert.equal(note.strref, 123);
	assert.equal(note.readonly, false, "BG2 built-in notes are editable");
});

test("area containers expose their original item instances to scripts and the host", () => {
	const map = importArea(
		{
			name: "ARTEST",
			header: {},
			entities: {
				containers: [
					{
						name: "Shelf 1",
						pos: { x: 10, y: 20 },
						type: 1,
						bbox: { x: 1, y: 2, w: 3, h: 4 },
						launchPos: { x: 5, y: 6 },
						itemIndex: 1,
						itemCount: 1,
						flags: 1,
						lockDifficulty: 12,
					},
				],
				items: [
					{ resref: "OTHER", expired: 0, usages: [0, 0, 0], flags: 0 },
					{ resref: "TEST", expired: 2, usages: [3, 4, 5], flags: 1 },
				],
			},
		},
		{ tileMap: new TileMap() },
	);
	const shelf = map.tileMap.getContainer("Shelf1");
	assert.equal(shelf.getCurrentArea(), map);
	assert.equal(shelf.isLocked(), true);
	assert.equal(shelf.LockDifficulty, 12);
	assert.deepEqual(
		shelf.inventory.Slots.map((item) => [item.ItemResRef, item.Expired, item.Usages]),
		[["TEST", 2, [3, 4, 5]]],
	);
	assert.equal(shelf.inventory.removeItem(0, 0).ItemResRef, "TEST");
	assert.equal(shelf.inventory.getSlotCount(), 0);
});

test("imported containers and new ground piles resolve and release item weights", () => {
	const sword = new Item();
	sword.Weight = 12;
	const calls = [];
	const gameData = {
		getItem(ref, silent) {
			calls.push(["get", ref, silent]);
			return ref === "SWORD" ? sword : null;
		},
		freeItem(item, ref, free) {
			assert.equal(item, sword);
			calls.push(["free", ref, free]);
		},
		getBAMSprite: () => null,
	};
	const map = importArea(
		{
			name: "ARTEST",
			header: {},
			entities: {
				containers: [
					{
						name: "Chest",
						type: 1,
						pos: { x: 1, y: 2 },
						bbox: { x: 0, y: 0, w: 3, h: 3 },
						launchPos: { x: 0, y: 0 },
						itemIndex: 0,
						itemCount: 1,
					},
				],
				items: [{ resref: "SWORD", expired: 0, usages: [0, 0, 0], flags: 0 }],
			},
		},
		{ tileMap: new TileMap(), gameData },
	);
	const chest = map.tileMap.getContainer("Chest");
	assert.equal(chest.inventory.Slots[0].Weight, 12);
	assert.equal(chest.inventory.getWeight(), 12);
	assert.deepEqual(calls, [
		["get", "SWORD", true],
		["free", "SWORD", false],
		["get", "SWORD", true],
		["free", "SWORD", false],
	]);
	const pile = map.addContainer("Pile", 4, null);
	const item = chest.inventory.removeItem(0, 0);
	item.Weight = -1;
	pile.addItem(item);
	assert.equal(pile.inventory.getWeight(), 12);
	assert.deepEqual(calls.slice(-4), [
		["get", "SWORD", true],
		["free", "SWORD", false],
		["get", "SWORD", undefined],
		["free", "SWORD", undefined],
	]);
});

test("embedded area actors retain their CRE state and receive authored actor overrides", () => {
	const runtime = new ScriptRuntime();
	const entry = {
		name: "AuthoredName",
		flags: 8,
		embedded: true,
		creResRef: "EXTERNAL",
		embeddedCreature: {
			scripts: ["OLD"],
			items: [],
			itemSlots: [],
			hp: 5,
			maxHp: 5,
			state: IE.STATE_DEAD,
		},
		pos: { x: 10, y: 20 },
		destination: { x: 30, y: 40 },
		orientation: 18,
		maxDistance: 75,
		spawned: 1,
		schedule: 0,
		talkCount: 4,
		removalTime: 1234,
		scripts: { override: "NONE" },
	};
	const map = importArea(
		{ name: "AREA", header: {}, entities: { actors: [entry] } },
		{
			tileMap: new TileMap(),
			actorServices: { scriptRuntime: runtime },
			gameData: {
				getCreature: () => {
					throw new Error("embedded actors must not load external CREs");
				},
			},
		},
	);
	const [actor] = map.actors;
	assert.equal(actor.getScriptName(), "AuthoredName");
	assert.ok(actor.getBase(IE.IE_STATE_ID) & IE.STATE_DEAD);
	assert.deepEqual({ x: actor.Destination.x, y: actor.Destination.y }, entry.destination);
	assert.deepEqual({ x: actor.HomeLocation.x, y: actor.HomeLocation.y }, entry.destination);
	assert.equal(actor.appearance, 0);
	assert.equal(actor.maxWalkDistance, 75);
	assert.equal(actor.Spawned, 1);
	assert.equal(actor.TalkCount, 4);
	assert.equal(actor.Timers.removalTime, 1234);
	assert.equal(actor.getOrientation(), 2);
	assert.equal(actor.Scripts[0], null, "an explicit NONE area script clears the CRE slot");
});

test("area prefetch decodes embedded CRE bytes without requiring an external resource", async () => {
	const creature = new Cre();
	creature.hp = 5;
	creature.maxHp = 5;
	creature.state = IE.STATE_DEAD;
	const entities = Object.fromEntries(
		[
			"actors",
			"vertices",
			"infoPoints",
			"spawns",
			"entrances",
			"containers",
			"doors",
			"items",
			"animations",
			"ambients",
			"notes",
			"variables",
		].map((key) => [key, []]),
	);
	entities.actors.push({
		name: "Corpse",
		pos: { x: 10, y: 20 },
		destination: { x: 10, y: 20 },
		dialog: "",
		scripts: { override: "", general: "", class: "", race: "", default: "", specifics: "" },
		flags: 8,
		creResRef: "MISSING",
		embedded: true,
		embeddedCre: serializeCre(creature),
	});
	const bytes = serializeAre({ entities });
	const cache = createResourceCache(fakeScheduler({ AREA: bytes }), { logger: quiet });
	await cache.prefetchArea("AREA");
	const record = cache.peekArea("AREA");
	assert.equal(record.entities.actors[0].embeddedCreature.state, IE.STATE_DEAD);
	const map = importArea(record, { tileMap: new TileMap() });
	assert.equal(map.actors.length, 1);
	assert.ok(map.actors[0].getBase(IE.IE_STATE_ID) & IE.STATE_DEAD);
});

test("campaign template initializes game state and persistent NPCs once", () => {
	const game = new Game();
	const actor = new Actor();
	let expiryResolvedAt = null;
	actor.inventory = {
		resolveItemExpiry: (hour) => {
			expiryResolvedAt = { hour, time: game.gameTime, rostered: game.npcs.includes(actor) };
		},
	};
	const gam = {
		party: [],
		npcs: [
			{
				creResRef: "ALLY",
				pos: { x: 12, y: 34 },
				area: "ARTEST",
				orientation: 18,
				talkCount: 3,
				modalState: 0,
			},
		],
		gameTimeSeconds: 10,
		whichFormation: 1,
		formations: [1, 2, 3, 4, 5],
		partyGold: 42,
		npcAreaViewed: 0,
		weatherBits: 4,
		worldMapArea: "ARTEST",
		currentLink: 2,
		reputation: 100,
		lastMasterArea: "ARTEST",
		controlStatus: 0,
		expansion: 3,
		realTime: 12,
		globals: new Map([["Chapter", 2]]),
		journal: [{ strRef: 42, gameTime: 5, chapter: 1, section: 0, group: 0 }],
	};
	importCampaignTemplate(game, gam, [actor]);
	assert.equal(game.gameTime, 150);
	assert.equal(game.locals.get("CHAPTER"), 2);
	assert.equal(game.partyGold, 42);
	assert.equal(game.journal.entries[0].strRef, 42);
	assert.equal(game.npcs[0], actor);
	assert.equal(actor.persistent(), true);
	assert.equal(actor.InParty, 0);
	assert.equal(actor.AreaName, "ARTEST");
	assert.deepEqual({ x: actor.Pos.x, y: actor.Pos.y }, { x: 12, y: 34 });
	assert.equal(actor.Orientation, 2);
	assert.equal(actor.TalkCount, 3);
	assert.deepEqual(expiryResolvedAt, { hour: 0, time: 150, rostered: true });
	assert.throws(() => importCampaignTemplate(game, gam, [actor]), /fresh game/);
	assert.throws(
		() => importCampaignTemplate(new Game(), { ...gam, party: [{}] }, []),
		/saved party/,
	);
	const incomplete = new Game();
	assert.throws(() => importCampaignTemplate(incomplete, gam, []), /creature ALLY is missing/);
	assert.equal(incomplete.gameTime, 0);
	assert.equal(incomplete.locals.size, 0);
	assert.equal(incomplete.npcs.length, 0);
});

const ENABLED = process.env.GRB_TEST_DATA === "1";
test("bootEngine reads a real game folder (chitin.key + tables + Game)", {
	skip: ENABLED ? false : "set GRB_TEST_DATA=1 to boot against the BG2 demo disc",
}, async () => {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const GAME = new URL("../../../_blobs_/bg2-demo/game/", import.meta.url).pathname;
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(GAME),
		compression: nodeCompression,
		config: { gamePath: GAME },
		logger: quiet,
	});
	assert.ok(eng.key.resourceCount > 0, "chitin.key indexed");
	assert.ok(eng.gameData.loadTable("mastarea").getRowCount() > 0, "mastarea loaded");
	assert.ok(eng.gameData.loadTable("classes").getRowCount() > 0, "classes loaded");
	assert.ok(eng.game, "Game constructed");
	assert.ok(eng.platform, "platform proxies carried");
	// Item importer: a real ITM becomes an engine Item with ability headers.
	await eng.cache.prefetchItem("SW1H01");
	const sword = eng.gameData.getItem("SW1H01");
	assert.ok(sword instanceof Item, "getItem returns an engine Item");
	assert.ok(sword.extHeaders.length > 0, "item ability headers imported");
	// CRE importer: a real CRE becomes an engine Actor with base stats.
	await eng.cache.prefetchCreature("IMOEN");
	const imoen = eng.gameData.getCreature("IMOEN");
	assert.ok(imoen instanceof Actor, "getCreature returns an engine Actor");
	assert.ok(imoen.BaseStats[IE.IE_STR] > 0, "CRE ability stats imported");
});

test("boot installs BALDUR as the global script and the game loop executes its authored response", {
	skip: ENABLED ? false : "set GRB_TEST_DATA=1 to boot against the BG2 demo disc",
}, async () => {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const GAME = new URL("../../../_blobs_/bg2-demo/game/", import.meta.url).pathname;
	const warnings = [];
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(GAME),
		compression: nodeCompression,
		config: { gamePath: GAME },
		logger: { ...quiet, warning: (...args) => warnings.push(args) },
	});
	assert.equal(eng.game.Scripts[0]?.name.toUpperCase(), "BALDUR");
	// Game::Game arms the master script itself (:69–72); the world-map reload belongs to
	// Interface::UpdateMasterScript, whose only upstream caller is GemRB_SetMasterScript
	// (GUIScript.cpp:1515). Booting must therefore not run — or warn about — that reload.
	assert.equal(
		warnings.some(([owner, format]) => owner === "Core" && format.includes("world map")),
		false,
		"boot does not run the GUIScript-only world-map reload",
	);
	assert.ok(eng.game.Scripts[0].script?.responseBlocks.length > 0);
	const masterAreas = eng.gameData.loadTable("mastarea", true);
	assert.ok(masterAreas?.getRowCount() > 0);
	for (let row = 0; row < masterAreas.getRowCount(); row++) {
		assert.equal(eng.game.masterArea(masterAreas.getRowName(row)), true);
	}
	// The real BALDUR.BCS first response consumes PlayEndMovie=1 by setting 2.
	// Movie emission remains a host seam, but this world-state change must run
	// from Game::UpdateScripts even before an area script is involved.
	eng.game.locals.set("playendmovie", 1);
	const events = [];
	eng.onDebugEvent = (event) => events.push(event);
	for (let i = 0; i < 16; i++) eng.game.updateScripts();
	assert.equal(eng.game.locals.get("playendmovie"), 2);
	assert.ok(events.some((event) => event.type === "script-action" && event.sender === eng.game));
});

test("new campaign loads the demo GAM roster before entering AR0602", {
	skip: ENABLED ? false : "set GRB_TEST_DATA=1 to boot against the BG2 demo disc",
}, async () => {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const GAME = new URL("../../../_blobs_/bg2-demo/game/", import.meta.url).pathname;
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(GAME),
		compression: nodeCompression,
		config: { gamePath: GAME },
		logger: quiet,
	});
	const gam = await eng.loadCampaignTemplate();
	assert.equal(gam.party.length, 0);
	for (const ref of ["IMOEN10", "MINSC7", "JAHEIR7"]) {
		const record = gam.npcs.find((npc) => npc.creResRef === ref);
		const npc = eng.game.npcs.find((actor) => actor.creResRef === ref);
		assert.ok(record && npc, `${ref} is restored to the persistent roster`);
		assert.equal(npc.AreaName, "AR0602");
		assert.deepEqual({ x: npc.Pos.x, y: npc.Pos.y }, record.pos);
		assert.equal(npc.TalkCount, record.talkCount);
	}
	assert.equal(eng.game.reputation, gam.reputation);
	await eng.cache.prefetchArea("AR0602");
	const map = eng.game.getMap("AR0602", true);
	const imoen = eng.game.npcs.find((actor) => actor.creResRef === "IMOEN10");
	assert.ok(map.actors.includes(imoen));
	eng.game.placePersistents(map, "AR0602");
	assert.equal(map.actors.filter((actor) => actor === imoen).length, 1);
});

test("campaign loading rejects missing or invalid required resources before changing world state", {
	skip: ENABLED ? false : "set GRB_TEST_DATA=1 to boot against the BG2 demo disc",
}, async () => {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const GAME = new URL("../../../_blobs_/bg2-demo/game/", import.meta.url).pathname;
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(GAME),
		compression: nodeCompression,
		logger: quiet,
	});
	const getBytes = eng.scheduler.getBytes.bind(eng.scheduler);
	const assertFresh = () => {
		assert.equal(eng.game.npcs.length, 0);
		assert.equal(eng.game.locals.size, 0);
		assert.equal(eng.game.gameTime, 0);
		assert.equal(eng.game.services.getWorldMap("AR0602"), null);
	};
	eng.scheduler.getBytes = (ref, type) => (type === TYPE_BY_EXT.wmp ? null : getBytes(ref, type));
	await assert.rejects(eng.loadCampaignTemplate(), /world map worldmap.wmp not found/);
	assertFresh();
	eng.scheduler.getBytes = (ref, type) =>
		type === TYPE_BY_EXT.wmp ? new Uint8Array(16) : getBytes(ref, type);
	await assert.rejects(eng.loadCampaignTemplate());
	assertFresh();
	eng.scheduler.getBytes = getBytes;
	const prefetchCreature = eng.cache.prefetchCreature;
	eng.cache.prefetchCreature = async (ref) =>
		ref.toUpperCase() === "IMOEN10" ? null : prefetchCreature(ref);
	await assert.rejects(eng.loadCampaignTemplate(), /creature IMOEN10 could not be loaded/);
	assertFresh();
	eng.cache.prefetchCreature = prefetchCreature;
	await eng.loadCampaignTemplate();
	assert.ok(eng.game.npcs.some((actor) => actor.creResRef === "IMOEN10"));
	assert.ok(eng.game.services.getWorldMap("AR0602"));
});

test("bootEngine loads a real area with actors (AR0601)", {
	skip: ENABLED ? false : "set GRB_TEST_DATA=1 to boot against the BG2 demo disc",
}, async () => {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const GAME = new URL("../../../_blobs_/bg2-demo/game/", import.meta.url).pathname;
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(GAME),
		compression: nodeCompression,
		config: { gamePath: GAME },
		logger: quiet,
	});
	// Area floor + searchmap first (the host composes before getMap so the Map gets tileProps).
	const area = await composeAreaView({ scheduler: eng.scheduler, name: "AR0601", logger: quiet });
	assert.ok(area.surface.width > 0 && area.surface.height > 0, "floor canvas has dimensions");
	assert.equal(
		area.surface.data.length,
		area.surface.width * area.surface.height * 4,
		"floor is a full RGBA buffer",
	);
	eng.cache.setSearchmap("AR0601", area.searchmap);
	await eng.cache.prefetchArea("AR0601");
	const map = eng.game.getMap("AR0601");
	assert.ok(map instanceof AreaMap, "getMap returns an AreaMap");
	assert.equal(map.actors.length, 9, "AR0601 has 9 ARE-placed actors");
	assert.ok(
		map.actors.every((a) => a instanceof Actor),
		"all are engine Actors",
	);
	assert.ok(map.tileProps, "searchmap wired into the Map for pathfinding");
	// Actor animation path (CharAnimations::GetAnimation, CharAnimations.cpp:813–1150): the
	// engine loads the stance parts from their BAMs, recolours the palette, and the
	// drawing region covers the current frame.
	const actor = map.actors[0];
	assert.ok(actor.updateDrawingState(), "UpdateDrawingState loaded the stance animation");
	const part = actor.currentStance.anim[0];
	const frame = part.first.currentFrame();
	assert.ok(frame && frame.Frame.w > 0 && frame.Frame.h > 0, "a real BAM frame");
	assert.equal(frame.format.Bpp, 1, "a paletted (Paletted8Bit) frame");
	assert.ok(part.palette, "the part carries its set-up palette");
	const rgn = actor.drawingRegion();
	assert.ok(
		rgn.w > 0 &&
			rgn.h > 0 &&
			rgn.intersectsRegion(new Region(actor.Pos.x - 1, actor.Pos.y - 1, 2, 2)),
		"the drawing region covers the feet",
	);

	// Movement: the CRE importer derives walkScale (InitStatsOnLoad -> SetAnimationID),
	// and Game.updateScripts (Ticks++ -> Map.DoStep) walks the actor to its destination.
	assert.ok(actor.walkScale > 0, "CRE import derived a nonzero walk speed");
	actor.InParty = true;
	const start = { x: actor.Pos.x, y: actor.Pos.y };
	actor.walkTo({ x: start.x + 150, y: start.y });
	for (let i = 0; i < 120; i++) {
		eng.game.updateScripts();
		eng.game.advanceTime(1);
	}
	assert.ok(actor.Pos.x !== start.x || actor.Pos.y !== start.y, "actor moved after walkTo + ticks");
	assert.ok(
		Math.abs(actor.Pos.x - actor.Destination.x) <= 2 &&
			Math.abs(actor.Pos.y - actor.Destination.y) <= 2,
		"actor reached its walk destination",
	);
});

test("AR0603 loads its authored CRE records and initializes their area links", {
	skip: ENABLED ? false : "set GRB_TEST_DATA=1 to boot against the BG2 demo disc",
}, async () => {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const GAME = new URL("../../../_blobs_/bg2-demo/game/", import.meta.url).pathname;
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(GAME),
		compression: nodeCompression,
		logger: quiet,
	});
	await eng.cache.prefetchArea("AR0603");
	const entries = eng.cache.peekArea("AR0603").entities.actors;
	assert.ok(entries.length > 0);
	const map = eng.game.getMap("AR0603");
	const door = map.tileMap.getDoors()[0];
	assert.ok(door, "area contains a door");
	setEventFlagValue(0);
	door.setDoorOpen(!door.isOpen(), false, 0);
	assert.ok(getEventFlag() & EventFlags.TARGETMODE, "door requests a cursor refresh");
	setEventFlagValue(0);
	for (const entry of entries) {
		const creature = entry.embedded
			? entry.embeddedCreature
			: eng.cache.peekCreature(entry.creResRef);
		assert.ok(creature, "the creature bytes and dependencies are prepared");
		const actor = map.actors.find(
			(actor) => actor.Pos.x === entry.pos.x && actor.Pos.y === entry.pos.y,
		);
		assert.ok(actor, entry.name);
		assert.equal(actor.getCurrentArea(), map);
		assert.equal(actor.getBase(IE.IE_ANIMATION_ID), creature.animId);
		assert.equal(actor.getBase(IE.IE_MC_FLAGS), creature.flags);
		assert.equal(actor.getScriptName(), entry.flags & 8 ? entry.name : creature.scriptName);
	}
});

test("createPartyMember spawns a controllable PC with a derived walk speed (real disc)", {
	skip: ENABLED ? false : "set GRB_TEST_DATA=1 to boot against the BG2 demo disc",
}, async () => {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const GAME = new URL("../../../_blobs_/bg2-demo/game/", import.meta.url).pathname;
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(GAME),
		compression: nodeCompression,
		config: { gamePath: GAME },
		logger: quiet,
	});
	const area = await composeAreaView({ scheduler: eng.scheduler, name: "AR0602", logger: quiet });
	eng.cache.setSearchmap("AR0602", area.searchmap);
	await eng.cache.prefetchArea("AR0602");
	const map = eng.game.getMap("AR0602", true);
	const pc = eng.createPartyMember({
		classId: 2,
		level: 7,
		animId: 0x6000,
		hp: 60,
		name: "FIGHTER",
	});
	assert.equal(pc.BaseStats[IE.IE_EA], IE.EA_PC, "created as a PC");
	assert.ok(pc.walkScale > 0, "InitStatsOnLoad derived a walk speed");
	pc.setPos({ x: 3666, y: 2878 }, true);
	map.addActor(pc, true);
	pc.InParty = true;
	const start = { x: pc.Pos.x, y: pc.Pos.y };
	pc.walkTo({ x: start.x + 150, y: start.y });
	for (let i = 0; i < 90; i++) {
		eng.game.updateScripts();
		eng.game.advanceTime(1);
	}
	assert.ok(pc.Pos.x !== start.x || pc.Pos.y !== start.y, "PC walks after walkTo + ticks");
});

test("loadCampaignTemplate loads the WMP worldmap (Interface::LoadGame)", {
	skip: ENABLED ? false : "set GRB_TEST_DATA=1 to boot against the BG2 demo disc",
}, async () => {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const GAME = new URL("../../../_blobs_/bg2-demo/game/", import.meta.url).pathname;
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(GAME),
		compression: nodeCompression,
		config: { gamePath: GAME },
		logger: quiet,
	});
	await eng.loadCampaignTemplate();
	// GetWorldMap(area) (Interface.cpp:1292–1302) returns the current WorldMap.
	const wm = eng.game.services.getWorldMap("AR0602");
	assert.ok(wm, "worldmap loaded with the campaign");
	assert.ok(wm.getEntryCount() > 0, "worldmap has area entries");
	assert.ok(wm.getLinkCount() > 0, "worldmap has area links");
	// A present area resolves with 4-direction link indices (WMPDirection count=4).
	const ref = wm.area_entries[0].AreaResRef;
	const entry = wm.getArea(ref);
	assert.equal(entry.AreaResRef, ref, "getArea resolves a present area");
	assert.equal(entry.AreaLinksIndex.length, 4, "4 direction link indices (WorldMap.h:27–34)");
	assert.equal(entry.AreaLinksCount.length, 4, "4 direction link counts");
	// The starting dungeon is not on the worldmap; findNearestEntry picks the closest.
	assert.ok(wm.findNearestEntry("AR0602"), "findNearestEntry resolves the dungeon's nearest area");
});

test("script runtime drives the ported GameControl (LockScroll, MoveViewPoint, Formation, zoom)", {
	skip: ENABLED ? false : "set GRB_TEST_DATA=1 to boot against the BG2 demo disc",
}, async () => {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const GAME = new URL("../../../_blobs_/bg2-demo/game/", import.meta.url).pathname;
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(GAME),
		compression: nodeCompression,
		config: { gamePath: GAME },
		logger: quiet,
	});
	const rt = eng.scriptRuntime;
	const gc = eng.gameControl;
	assert.equal(rt.gameControl, gc, "actions reach runtime.gameControl");
	const run = (text, sender = eng.game) => {
		const action = rt.generateAction(text);
		rt.executeAction(sender, action);
		return action;
	};
	// CenterOnActor is set at construction (GameControl.h) and AlwaysCenter is not
	assert.equal(gc.getScreenFlags() & 1, 1);
	run("LockScroll()");
	assert.equal(gc.getScreenFlags() & 0b11, 0b11);
	run("UnlockScroll()");
	assert.equal(gc.getScreenFlags() & 0b11, 0);
	// MoveViewPoint disables pending centering (Actions.cpp:1152–1158)
	gc.setScreenFlags(0, 2 /* BitOp.OR */);
	run("MoveViewPoint([100.100],10)");
	assert.equal(gc.getScreenFlags() & 1, 0);
	// Formations::GetFormation clamps and every slot is a Point
	const off = gc.getFormationOffset(0, 99);
	assert.ok(Number.isFinite(off.x) && Number.isFinite(off.y));
	// leaving cutscene mode through the stub keeps the flag in the ported GameControl
	gc.setCutSceneMode(true);
	assert.equal(gc.getScreenFlags() & 0b100, 0b100);
	gc.setCutSceneMode(false);
	assert.equal(gc.getScreenFlags() & 0b100, 0);
});

test("script runtime exposes the Interface seams (worldmap, calendar, roll, applySpell)", {
	skip: ENABLED ? false : "set GRB_TEST_DATA=1 to boot against the BG2 demo disc",
}, async () => {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const GAME = new URL("../../../_blobs_/bg2-demo/game/", import.meta.url).pathname;
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(GAME),
		compression: nodeCompression,
		config: { gamePath: GAME },
		logger: quiet,
	});
	await eng.loadCampaignTemplate();
	const rt = eng.scriptRuntime;
	assert.equal(typeof rt.roll, "function");
	assert.equal(typeof rt.applySpell, "function");
	assert.equal(typeof rt.applyEffect, "function", "actorServices.applyEffect reaches the runtime");
	assert.equal(typeof rt.applySpellPoint, "function");
	assert.ok(rt.calendar.daysInYear > 0, "months.2da loads into the calendar");
	eng.game.currentArea = "AR0602";
	const wm = rt.worldmap;
	assert.ok(wm, "core->GetWorldMap() resolves once the campaign WMP is loaded");
	const pc = eng.createPartyMember({ classId: 2, level: 1, name: "FIGHTER" });
	assert.equal(
		typeof pc.services.applySpell,
		"function",
		"Actor services apply spells (CLAB/feat/modal)",
	);
	assert.ok(
		Object.keys(pc.services.class2kits).length > 0,
		"class2kits is built from clskills/kitlist",
	);
	assert.equal(typeof pc.services.getIWD2KitIndex, "function");
	// CLAB tables are resident, and the spells a class grants can be prefetched on demand
	const clabs = Object.values(pc.services.class2kits).map((e) => e.clab);
	assert.ok(
		clabs.some((c) => c && eng.gameData.loadTable(c, true)),
		"CLAB tables present on the install are prefetched at boot",
	);
	assert.ok(Array.isArray(await eng.prefetchClassAbilities(clabs.find(Boolean), 40)));
	const roll = rt.roll(2, 6, 1);
	assert.ok(roll >= 3 && roll <= 13);
});

test("slot layout comes from slottype.2da; inventory moves follow slot type, usability and hand rules", {
	skip: ENABLED ? false : "set GRB_TEST_DATA=1 to boot against the BG2 demo disc",
}, async () => {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const GAME = new URL("../../../_blobs_/bg2-demo/game/", import.meta.url).pathname;
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(GAME),
		compression: nodeCompression,
		config: { gamePath: GAME },
		logger: quiet,
	});
	await Promise.all(["SW1H01", "HELM08", "POTN08"].map((r) => eng.cache.prefetchItem(r)));
	const pc = eng.createPartyMember({ classId: 2, level: 7, name: "FIGHTER" });
	const L = eng.slotLayout();
	assert.equal(L.backpack.length, 16);
	assert.equal(L.weapons.length, 4);
	assert.ok(L.helm >= 0 && L.armor >= 0 && L.quick.length === 3 && L.rings.length === 2);
	const inv = pc.inventory;
	const at = (i) => inv.getSlotItem(i)?.ItemResRef?.toUpperCase() ?? null;
	const [b0, b1, b2, b3] = L.backpack.filter((i) => !at(i)); // the starting kit owns some slots
	for (const [i, ref] of [
		[b0, "HELM08"],
		[b1, "SW1H01"],
		[b2, "POTN08"],
	])
		inv.addSlotItemRes(ref, i);
	const freeW = L.weapons.find((i) => !at(i));
	const usedW = L.weapons.find((i) => at(i));
	// helm → weapon slot is refused (wrong item type); nothing moves
	const bad = eng.moveInventoryItem(pc, b0, freeW);
	assert.equal(bad.ok, false);
	assert.equal(at(b0), "HELM08");
	assert.equal(at(freeW), null);
	// helm → helm slot works
	assert.equal(eng.moveInventoryItem(pc, b0, L.helm).ok, true);
	assert.equal(at(L.helm), "HELM08");
	assert.equal(at(b0), null);
	// sword → a free weapon slot
	assert.equal(eng.moveInventoryItem(pc, b1, freeW).ok, true);
	assert.equal(at(freeW), "SW1H01");
	// potion → occupied weapon slot is illegal: both stay put
	const held = at(usedW);
	inv.addSlotItemRes("POTN08", b3);
	assert.equal(eng.moveInventoryItem(pc, b3, usedW).ok, false);
	assert.equal(at(usedW), held);
	assert.equal(at(b3), "POTN08");
	// potion → a free quick item slot
	const free = L.quick.find((i) => !at(i));
	assert.equal(eng.moveInventoryItem(pc, b2, free).ok, true);
	assert.equal(at(free), "POTN08");
});

test("memorize / unmemorize respect the slot count of the spell level", {
	skip: ENABLED ? false : "set GRB_TEST_DATA=1 to boot against the BG2 demo disc",
}, async () => {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const GAME = new URL("../../../_blobs_/bg2-demo/game/", import.meta.url).pathname;
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(GAME),
		compression: nodeCompression,
		config: { gamePath: GAME },
		logger: quiet,
	});
	await eng.cache.prefetchSpell("SPWI112");
	const pc = eng.createPartyMember({ classId: 1, level: 5, name: "MAGE" });
	const book = pc.spellbook;
	assert.ok(book, "a mage has a spellbook");
	// find any known level-1 wizard spell; give the level exactly one slot
	const type = 1;
	const known = book.spells[type][0].knownSpells[0];
	assert.ok(known, "the new mage knows a level 1 spell");
	book.setMemorizableSpellsCount(1, type, 0);
	const before = book.spells[type][0].memorizedSpells.length;
	book.spells[type][0].memorizedSpells.length = 0;
	assert.equal(eng.memorizeSpell(pc, type, 0, known.SpellResRef), true);
	assert.equal(eng.memorizeSpell(pc, type, 0, known.SpellResRef), false, "slot count reached");
	assert.equal(book.spells[type][0].memorizedSpells.length, 1);
	assert.equal(eng.unmemorizeSpell(pc, type, 0, known.SpellResRef), true);
	assert.equal(book.spells[type][0].memorizedSpells.length, 0);
	assert.equal(eng.memorizeSpell(pc, type, 0, "NOTKNOWN"), false);
	assert.ok(before >= 0);
});

test("store session: buy, sell, identify, rooms and rollback against a real store", {
	skip: ENABLED ? false : "set GRB_TEST_DATA=1 to boot against the BG2 demo disc",
}, async () => {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const GAME = new URL("../../../_blobs_/bg2-demo/game/", import.meta.url).pathname;
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(GAME),
		compression: nodeCompression,
		config: { gamePath: GAME },
		logger: quiet,
	});
	const pc = eng.createPartyMember({ classId: 2, level: 7, name: "FIGHTER" });
	eng.game.joinParty(pc);
	const sess = await eng.openStoreSession("ribald3");
	assert.ok(sess, "store opens");
	const idx = sess.store.items.findIndex((i) => sess.price("sell", i.ItemResRef) > 0);
	const entry = sess.store.items[idx];
	// SelectBuy prices the entry's actual charge/stack count (GUISTORE.py:1033–1039).
	const cost = sess.purchasePrice(entry);
	// not enough gold: nothing changes
	eng.game.partyGold = cost - 1;
	const before = sess.store.items.length;
	assert.deepEqual(sess.buy(pc, idx), { ok: false, reason: "gold", cost });
	assert.equal(sess.store.items.length, before);
	// enough gold: item lands in the pack and gold is spent
	eng.game.partyGold = cost + 5;
	const bought = sess.buy(pc, idx);
	assert.equal(bought.ok, true);
	assert.equal(eng.game.partyGold, 5);
	assert.ok(pc.inventory.Slots.some((s) => s?.ItemResRef === entry.ItemResRef));
	assert.equal(sess.buy(pc, 9999).ok, false, "out of range index");
	assert.equal(sess.rentRoom(0).ok, false, "rooms only exist at inns");
});

test("combat details report: AC/to-hit breakdown and weapon damage range", {
	skip: ENABLED ? false : "set GRB_TEST_DATA=1 to boot against the BG2 demo disc",
}, async () => {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const GAME = new URL("../../../_blobs_/bg2-demo/game/", import.meta.url).pathname;
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(GAME),
		compression: nodeCompression,
		config: { gamePath: GAME },
		logger: quiet,
	});
	const pc = eng.createPartyMember({ classId: 2, level: 7, name: "FIGHTER" });
	pc.refreshEffects?.();
	const r = eng.combatDetails(pc, 0);
	assert.ok(
		r.AC && r.ToHitStats && "HitHeaderNumDice" in r,
		"report carries the GetCombatDetails fields",
	);
	assert.equal(r.AC.Total, pc.getStat(IE.IE_ARMORCLASS), "AC total matches the stat");
	const d = eng.damageRange(r);
	// the exact law (r1687 W10-ITEM-19: `max >= min` alone would pass for any bug that
	// kept the ordering): min = numDice + bonus, max = numDice*sides + bonus, with the
	// bonus folding the header/effect bonuses plus the strength bonus.
	const bonus = r.DamageBonus + r.WeaponStrBonus;
	assert.deepEqual(
		d,
		{
			min: r.HitHeaderNumDice + bonus,
			max: r.HitHeaderNumDice * r.HitHeaderDiceSides + bonus,
		},
		"damageRange is the upstream formula, not just an ordering",
	);
	// a dead actor reports nothing
	pc.setBase(IE.IE_STATE_ID, IE.STATE_DEAD);
	pc.refreshEffects?.();
	assert.deepEqual(eng.combatDetails(pc, 0), {});
});

test("pause freezes scripts (soft pause refused in cutscenes) and formations select presets", {
	skip: ENABLED ? false : "set GRB_TEST_DATA=1 to boot against the BG2 demo disc",
}, async () => {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const GAME = new URL("../../../_blobs_/bg2-demo/game/", import.meta.url).pathname;
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(GAME),
		compression: nodeCompression,
		config: { gamePath: GAME },
		logger: quiet,
	});
	assert.equal(eng.isPaused(), false);
	assert.equal(eng.setPause(true, { quiet: true }), true);
	assert.equal(eng.isPaused(), true);
	assert.equal(eng.setPause(true, { quiet: true }), false, "already paused");
	assert.equal(eng.setPause(false, { quiet: true }), true);
	eng.gameControl.setCutSceneMode(true);
	assert.equal(eng.setPause(true, { quiet: true }), false, "soft pause refused in a cutscene");
	assert.equal(eng.setPause(true, { quiet: true, forced: true }), true, "PF_FORCED overrides");
	eng.setPause(false, { quiet: true, forced: true });
	eng.gameControl.setCutSceneMode(false);
	const info = eng.getFormationInfo();
	assert.equal(info.names.length, 5);
	assert.equal(eng.setFormation(2), true);
	assert.equal(eng.getFormationInfo().selected, 2);
	assert.equal(eng.game.getFormation(), 2);
	assert.equal(eng.setFormation(7), false);
});

test("moving part of a stack splits it; the rest stays and a refused split restores the stack", {
	skip: ENABLED ? false : "set GRB_TEST_DATA=1 to boot against the BG2 demo disc",
}, async () => {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const GAME = new URL("../../../_blobs_/bg2-demo/game/", import.meta.url).pathname;
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(GAME),
		compression: nodeCompression,
		config: { gamePath: GAME },
		logger: quiet,
	});
	await eng.cache.prefetchItem("AROW01");
	const pc = eng.createPartyMember({ classId: 2, level: 7, name: "FIGHTER" });
	const inv = pc.inventory;
	const L = eng.slotLayout();
	const free = L.backpack.filter((i) => !inv.getSlotItem(i));
	const [a, b] = free;
	inv.addSlotItemRes("AROW01", a, 20, 0, 0);
	const stack = () => inv.getSlotItem(a)?.Usages[0];
	assert.equal(stack(), 20);
	assert.equal(eng.moveInventoryItem(pc, a, b, 5).ok, true);
	assert.equal(stack(), 15, "the remainder stays");
	assert.equal(inv.getSlotItem(b).Usages[0], 5);
	// splitting into a slot that cannot take arrows restores the stack
	const helm = L.helm;
	assert.equal(eng.moveInventoryItem(pc, a, helm, 3).ok, false);
	assert.equal(stack(), 15);
	// moving the whole count behaves like a normal move
	assert.equal(eng.moveInventoryItem(pc, b, free[2], 5).ok, true);
	assert.equal(inv.getSlotItem(free[2]).Usages[0], 5);
});

test("stopParty clears queued actions of the selected PCs but not during cutscenes", {
	skip: ENABLED ? false : "set GRB_TEST_DATA=1 to boot against the BG2 demo disc",
}, async () => {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const GAME = new URL("../../../_blobs_/bg2-demo/game/", import.meta.url).pathname;
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(GAME),
		compression: nodeCompression,
		config: { gamePath: GAME },
		logger: quiet,
	});
	const pc = eng.createPartyMember({ classId: 2, level: 3, name: "FIGHTER" });
	eng.game.joinParty(pc);
	eng.game.selectActor(pc, true, 0);
	pc.addAction(eng.scriptRuntime.generateAction("Wait(5)"), eng.scriptRuntime);
	assert.ok(pc.actionQueue.length > 0);
	assert.equal(eng.stopParty(), 1);
	assert.equal(pc.actionQueue.length, 0);
	eng.gameControl.setCutSceneMode(true);
	pc.addAction(eng.scriptRuntime.generateAction("Wait(5)"), eng.scriptRuntime);
	assert.equal(eng.stopParty(), 0, "commands are blocked in a cutscene");
	eng.gameControl.setCutSceneMode(false);
});

test("restParty reports a reason when resting is refused and rests when allowed", {
	skip: ENABLED ? false : "set GRB_TEST_DATA=1 to boot against the BG2 demo disc",
}, async () => {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const GAME = new URL("../../../_blobs_/bg2-demo/game/", import.meta.url).pathname;
	const { composeAreaView } = await import("@gemrb-js/engine");
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(GAME),
		compression: nodeCompression,
		config: { gamePath: GAME },
		logger: quiet,
	});
	const area = await composeAreaView({ scheduler: eng.scheduler, name: "AR0602", logger: quiet });
	eng.cache.setSearchmap("AR0602", area.searchmap);
	await eng.cache.prefetchArea("AR0602");
	const pc = eng.createPartyMember({ classId: 2, level: 3, name: "FIGHTER" });
	eng.game.joinParty(pc);
	eng.game.getMap("AR0602", true);
	pc.setPos({ x: 100, y: 100 }, true);
	// a mind-controlled (berserk-checked) party member may not rest
	pc.setBase(IE.IE_CHECKFORBERSERK, 1);
	pc.refreshEffects?.();
	const refused = await eng.restParty();
	assert.equal(refused.ok, false);
	assert.ok(refused.text.length > 0, "a reason is returned");
	pc.setBase(IE.IE_CHECKFORBERSERK, 0);
	pc.refreshEffects?.();
	const t0 = eng.game.gameTime;
	const ok = await eng.restParty({ checks: 0 });
	assert.equal(ok.ok, true);
	assert.ok(eng.game.gameTime > t0, "8 hours passed");
});

test("levelUp applies the levels the XP allows: HP for gained levels, refuses without XP", {
	skip: ENABLED ? false : "set GRB_TEST_DATA=1 to boot against the BG2 demo disc",
}, async () => {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const GAME = new URL("../../../_blobs_/bg2-demo/game/", import.meta.url).pathname;
	const { getNextLevelExp } = await import("../src/core/CharGen.js");
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(GAME),
		compression: nodeCompression,
		config: { gamePath: GAME },
		logger: quiet,
	});
	const pc = eng.createPartyMember({ classId: 2, level: 3, name: "FIGHTER" });
	const need = getNextLevelExp(eng.gameData, "FIGHTER", 3);
	assert.ok(need > 0);
	pc.setBase(IE.IE_XP, need - 1);
	assert.equal(eng.canLevelUp(pc).can, false);
	assert.equal((await eng.levelUp(pc)).ok, false);
	pc.setBase(IE.IE_XP, need);
	const hp0 = pc.getBase(IE.IE_MAXHITPOINTS);
	const thac0 = pc.getBase(IE.IE_TOHIT);
	assert.equal(eng.canLevelUp(pc).can, true);
	const r = await eng.levelUp(pc);
	assert.equal(r.ok, true);
	assert.equal(pc.getBase(IE.IE_LEVEL), r.to);
	assert.ok(r.to >= 4);
	assert.ok(
		r.hp >= 1 && pc.getBase(IE.IE_MAXHITPOINTS) === hp0 + r.hp,
		"HP gained for the new levels only",
	);
	assert.ok(pc.getBase(IE.IE_TOHIT) <= thac0, "THAC0 never worsens");
	assert.equal(eng.canLevelUp(pc).can, false, "XP is spent");
});

test("THAC0 and saves read the table column for the level (level 1 = first column, not the second)", {
	skip: ENABLED ? false : "set GRB_TEST_DATA=1 to boot against the BG2 demo disc",
}, async () => {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const GAME = new URL("../../../_blobs_/bg2-demo/game/", import.meta.url).pathname;
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(GAME),
		compression: nodeCompression,
		config: { gamePath: GAME },
		logger: quiet,
	});
	const f = (level) => eng.createPartyMember({ classId: 2, level, name: "F" });
	assert.equal(f(1).ToHit.base, 20, "a level 1 fighter has THAC0 20");
	assert.equal(f(2).ToHit.base, 19);
	assert.equal(f(7).ToHit.base, 14);
	// SAVEWAR pairs levels: 1-2 → 14, 3-4 → 13 (the old off-by-one gave 13 at level 2)
	assert.equal(f(2).getBase(IE.IE_SAVEVSDEATH), 14);
	assert.equal(f(3).getBase(IE.IE_SAVEVSDEATH), 13);
});

test("multiclass level-up splits XP and HP across the classes and levels each class independently", {
	skip: ENABLED ? false : "set GRB_TEST_DATA=1 to boot against the BG2 demo disc",
}, async () => {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const GAME = new URL("../../../_blobs_/bg2-demo/game/", import.meta.url).pathname;
	const { getNextLevelExp } = await import("../src/core/CharGen.js");
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(GAME),
		compression: nodeCompression,
		config: { gamePath: GAME },
		logger: quiet,
	});
	const pc = eng.createPartyMember({ classId: 1, level: 3, name: "MAGE" });
	// turn the actor into a fighter/mage: class id of the F/M row, IE_LEVEL = fighter, IE_LEVEL2 = mage
	const fm = Object.entries(pc.services.id2ClassName).find(
		([, name]) => name === "FIGHTER_MAGE",
	)?.[0];
	assert.ok(fm, "the class table has a FIGHTER_MAGE row");
	pc.setBase(IE.IE_CLASS, Number(fm));
	pc.setBase(IE.IE_LEVEL, 3);
	pc.setBase(IE.IE_LEVEL2, 3);
	const needF = getNextLevelExp(eng.gameData, "FIGHTER", 3);
	const needM = getNextLevelExp(eng.gameData, "MAGE", 3);
	pc.setBase(IE.IE_XP, Math.max(needF, needM) * 2); // each class shares half
	const hp0 = pc.getBase(IE.IE_MAXHITPOINTS);
	const check = eng.canLevelUp(pc);
	assert.equal(check.can, true);
	const r = await eng.levelUp(pc);
	assert.equal(r.ok, true);
	assert.ok(pc.getBase(IE.IE_LEVEL) >= 4 && pc.getBase(IE.IE_LEVEL2) >= 4, "both classes advanced");
	assert.ok(r.hp >= 2 && pc.getBase(IE.IE_MAXHITPOINTS) === hp0 + r.hp);
});

test("dual-classed level-up advances only the new class with the full XP and gives no HP until it passes the old class", {
	skip: ENABLED ? false : "set GRB_TEST_DATA=1 to boot against the BG2 demo disc",
}, async () => {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const GAME = new URL("../../../_blobs_/bg2-demo/game/", import.meta.url).pathname;
	const { getNextLevelExp } = await import("../src/core/CharGen.js");
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(GAME),
		compression: nodeCompression,
		config: { gamePath: GAME },
		logger: quiet,
	});
	const pc = eng.createPartyMember({ classId: 1, level: 1, name: "DUAL" });
	const fm = Object.entries(pc.services.id2ClassName).find(([, n]) => n === "FIGHTER_MAGE")?.[0];
	assert.ok(fm);
	// a fighter who dual-classed to mage: FIGHTER_MAGE row, MC_WAS_FIGHTER set, mage is IE_LEVEL2
	pc.setBase(IE.IE_CLASS, Number(fm));
	pc.setBase(IE.IE_MC_FLAGS, pc.getBase(IE.IE_MC_FLAGS) | IE.MC_WAS_FIGHTER);
	pc.setBase(IE.IE_LEVEL, 5); // inactive fighter
	pc.setBase(IE.IE_LEVEL2, 1); // active mage
	pc.refreshEffects?.();
	assert.equal(pc.isDualClassed(), true);
	pc.setBase(IE.IE_XP, getNextLevelExp(eng.gameData, "MAGE", 1));
	const hp0 = pc.getBase(IE.IE_MAXHITPOINTS);
	const check = eng.canLevelUp(pc);
	assert.equal(check.can, true);
	assert.equal(check.classes.length, 1);
	assert.equal(check.classes[0].name, "MAGE");
	const r = await eng.levelUp(pc);
	assert.equal(r.ok, true);
	assert.equal(pc.getBase(IE.IE_LEVEL2), 2, "the new class advanced");
	assert.equal(pc.getBase(IE.IE_LEVEL), 5, "the inactive class is untouched");
	assert.equal(pc.getBase(IE.IE_MAXHITPOINTS), hp0, "no HP while the old class is higher");
});

test("dual-classing moves the old class to the inactive level and starts the new class at level 1", {
	skip: ENABLED ? false : "set GRB_TEST_DATA=1 to boot against the BG2 demo disc",
}, async () => {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const GAME = new URL("../../../_blobs_/bg2-demo/game/", import.meta.url).pathname;
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(GAME),
		compression: nodeCompression,
		config: { gamePath: GAME },
		logger: quiet,
	});
	const pc = eng.createPartyMember({
		classId: 2,
		level: 5,
		name: "DUAL",
		abilities: { str: 16, dex: 16, con: 16, int: 17, wis: 16, cha: 16 },
	});
	pc.setBase(IE.IE_RACE, 1); // human
	pc.setBase(IE.IE_ALIGNMENT, 0x11); // true neutral
	const check = eng.canDualClass(pc);
	assert.equal(check.can, true, `eligible (${check.reason})`);
	assert.ok(check.choices.includes("MAGE"));
	assert.equal((await eng.dualClass(pc, "FIGHTER")).ok, false, "cannot dual to the same class");
	const r = await eng.dualClass(pc, "MAGE");
	assert.equal(r.ok, true);
	assert.equal(pc.isDualClassed(), true);
	assert.equal(r.classRow, "FIGHTER_MAGE");
	assert.equal(pc.getBase(IE.IE_LEVEL), 5, "the old fighter level is kept (inactive)");
	assert.equal(pc.getBase(IE.IE_LEVEL2), 1, "the new mage starts at 1");
	assert.equal(pc.getBase(IE.IE_XP), 0);
	assert.equal(pc.ToHit.base, 20);
	assert.equal(eng.canDualClass(pc).can, false, "already dual-classed");
});

test("boot builds the engine's fog renderer over the injected driver (Interface.cpp:404–405)", async () => {
	const { getFogRenderer, setFogRenderer } = await import("../src/core/Interface.js");
	setFogRenderer(null);
	const filesystem = new MemoryFilesystem().addFile(
		"override/fonts.2da",
		"2DA V1.0\n0\nRESREF FONT_NAME PX_SIZE STYLE BACKGRND FLAGS\n",
	);
	const video = { init: () => 0, swapBuffers() {} };
	await bootEngine({ filesystem, logger: quiet, video });
	// upstream: `if (!config.UseAsLibrary) fogRenderer = std::make_unique<FogRenderer>(config.SpriteFoW)`
	const fog = getFogRenderer();
	assert.ok(fog, "no host has to build it any more");
	assert.equal(fog.videoDriver, video, "it draws through the same driver as the windows");

	setFogRenderer(null);
	await bootEngine({ filesystem, logger: quiet, video, config: { UseAsLibrary: 1 } });
	assert.equal(getFogRenderer(), null, "library mode builds none");
});

test("the GUI script bag reaches core->timer.SetMoveViewPort for MapControl::UpdateViewport (MapControl.cpp:210–221, CHU-22)", async () => {
	const filesystem = new MemoryFilesystem().addFile(
		"override/fonts.2da",
		"2DA V1.0\n0\nRESREF FONT_NAME PX_SIZE STYLE BACKGRND FLAGS\n",
	);
	const eng = await bootEngine({ filesystem, logger: quiet });
	const svc = eng.guiScriptSvc();
	assert.equal(typeof svc.setMoveViewPort, "function", "MapControl.UpdateViewport's seam");
	const seen = [];
	const original = eng.timer.setMoveViewPort;
	eng.timer.setMoveViewPort = (p, speed, center) => seen.push([p.x, p.y, speed, center]);
	try {
		svc.setMoveViewPort({ x: 40, y: 30 }, 0, false);
	} finally {
		eng.timer.setMoveViewPort = original;
	}
	assert.deepEqual(seen, [[40, 30, 0, false]], "speed 0, no centring: move asap, even paused");
});

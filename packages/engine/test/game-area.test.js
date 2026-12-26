// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { parseIds } from "@gemrb-js/formats/plugins/IDSImporter/IDSImporter.js";
import {
	Actor,
	AreaMap,
	BitOp,
	Dialog,
	DialogHandler,
	GA,
	Game,
	GFFlags,
	IE,
	IF,
	initializeIEScript,
	Region,
	Scriptable,
	ScriptableType,
	setBits,
	Table,
} from "../src/index.js";

const tiles = ({ info = [], containers = [], doors = [] } = {}) => ({
	getInfoPoints: () => info,
	getContainers: () => containers,
	getDoors: () => doors,
	getDoor: () => null,
	getContainer: () => null,
	getInfoPoint: () => null,
});
const actor = (name, services) => {
	const result = new Actor(services);
	result.setScriptName(name);
	return result;
};

test("the dead keep their party slot, and are left out where only the living count", () => {
	const game = new Game();
	const dead = actor("duplicate", { InParty: 3 });
	dead.setBase(IE.IE_STATE_ID, IE.STATE_DEAD);
	const live = actor("duplicate", { InParty: 1 });
	const npc = actor("away");
	game.pcs.push(dead, live);
	game.npcs.push(npc);
	assert.equal(game.getPartySize(true), 1);
	assert.equal(game.getPC(0, true), live);
	assert.equal(game.getPC(1, true), null);
	assert.equal(game.getPC(0), dead);
	assert.equal(game.findPC("DUPLICATE"), dead);
	assert.equal(game.findPC(1), live);
	assert.equal(game.findPlayer(3), 0);
	assert.equal(game.findNPC("Away"), npc);
	assert.equal(game.findNPC(0), npc);
	assert.equal(game.getNPC(1), null);
	assert.equal(game.inStore(npc), 0);
	assert.equal(game.inParty(npc), -1);
});

test("loaded maps prefer the latest matching resref and master insertion preserves the active index", () => {
	const entries = [];
	const game = new Game({
		loadTable: () => new Table("2DA V1.0\n0\nVALUE\nMASTER 1"),
		loadMapResource: (name, day) => {
			entries.push(["load", name, day]);
			return name === "missing" ? null : spy(new AreaMap(name, tiles(), { masterArea: true }));
		},
	});
	// GetMap(change) calls the area's ChangeMap(IsDay()) (Game.cpp:700)
	function spy(area) {
		area.changeMap = (day) => entries.push(["enter", area.getScriptRef(), day]);
		return area;
	}
	const active = spy(new AreaMap("AR0001", tiles()));
	game.gameTime = game.time.hour_size * 6;
	game.addMap(active);
	assert.equal(game.getMap("ar0001", true), active);
	const master = game.getMap("master");
	assert.equal(game.getMap(0), master);
	assert.equal(game.mapIndex, 1);
	assert.equal(game.getCurrentArea(), active);
	assert.equal(game.getMap("MASTER", true), master);
	assert.equal(game.lastMasterArea, "MASTER");
	assert.equal(game.getMap("missing", true), null);
	assert.equal(game.getCurrentArea(), master);
	game.addMap(new AreaMap("Ar0001", tiles()));
	assert.equal(game.findMap("AR0001"), 2);
	assert.equal(game.getMap(-1), null);
	assert.deepEqual(entries, [
		["enter", "AR0001", true],
		["load", "master", true],
		["enter", "master", true],
		["load", "missing", true],
	]);
	assert.equal(game.isDay(20), true);
	assert.equal(game.isDay(21), false);
	assert.equal(game.isDay(30), true);
});

test("GetMap uses LoadMap to initialize area actors once before first use", () => {
	const map = new AreaMap("ARTEST", tiles());
	const resident = actor("resident");
	map.addActor(resident, false);
	let initialized = 0;
	const initActors = map.initActors.bind(map);
	map.initActors = () => {
		initialized++;
		initActors();
	};
	const game = new Game({ loadMapResource: () => map });
	assert.equal(resident.getCurrentArea(), null);
	assert.equal(game.getMap("ARTEST", true), map);
	assert.equal(resident.getCurrentArea(), map);
	assert.equal(initialized, 1);
	assert.equal(game.getMap("ARTEST", true), map);
	assert.equal(initialized, 1, "a cached area does not reinitialize its actors");
});

test("area actor and scriptable registries preserve each lookup's order and save filter", () => {
	const first = actor("same");
	const second = actor("same", { InParty: 1 });
	const remote = actor("global");
	remote.InternalFlags |= IF.FROMGAME;
	second.setBase(IE.IE_STATE_ID, IE.STATE_DEAD);
	const door = new Scriptable(ScriptableType.ST_DOOR);
	const info = new Scriptable(ScriptableType.ST_PROXIMITY);
	const container = new Scriptable(ScriptableType.ST_CONTAINER);
	for (const entity of [first, second, door, info]) entity.setDialog("shared");
	door.setDialog("objects");
	info.setDialog("objects");
	container.setDialog("objects");
	const visited = [];
	const map = new AreaMap(
		"AR0001",
		tiles({ info: [info], doors: [door], containers: [container] }),
		{
			hasFeature: (flag) => flag === GFFlags.INFOPOINT_DIALOGS,
			markVisited: (entity) => visited.push(entity),
		},
	);
	map.addActor(first, false);
	assert.equal(first.getCurrentArea(), null);
	map.addActor(first, true);
	map.addActor(second, true);
	map.addActor(remote, false);
	assert.deepEqual(visited, [first, second]);
	assert.equal(first.AreaName, "AR0001");
	assert.equal(map.getActorCount(true), 3);
	assert.equal(map.getActorCount(false), 1);
	assert.equal(map.getActor(0, false), first);
	assert.equal(map.getActor(1, false), null);
	assert.equal(map.getActor("SAME", 0), second);
	assert.equal(map.getActor("SAME", GA.NO_DEAD), first);
	assert.equal(map.getActorByScriptName("SAME"), first);
	assert.equal(map.getScriptableByDialog("SHARED"), first);
	assert.equal(map.getScriptableByDialog("OBJECTS"), info);
	assert.equal(
		new AreaMap("AR0002", tiles({ info: [info] })).getScriptableByDialog("objects"),
		null,
	);
	for (const entity of [map, first, info, container, door])
		assert.equal(map.getScriptableByGlobalID(entity.globalID), entity);
	assert.equal(map.getScriptableByGlobalID(0), null);
});

test("game lookup searches loaded areas before campaign actors and signals accepted control changes", () => {
	const events = [];
	const game = new Game({ setEventFlag: (flag) => events.push(flag) });
	const map = new AreaMap("AR0001", tiles());
	const local = actor("local");
	const global = actor("global");
	global.globalID = local.globalID;
	game.npcs.push(global);
	map.addActor(local, true);
	game.addMap(map);
	assert.equal(game.getGlobalActorByGlobalID(local.globalID), global);
	assert.equal(game.getActorByGlobalID(local.globalID), local);
	assert.equal(game.setControlStatus(1, BitOp.OR), true);
	assert.equal(game.setControlStatus(1, BitOp.OR), true);
	assert.equal(game.setControlStatus(0, -1), false);
	assert.deepEqual(events, [1, 1]);
	assert.equal(game.controlStatus, 1);
});

test("registered scripts and dialogue use the same structural Game, AreaMap and journal", () => {
	const game = new Game();
	const map = new AreaMap("AR0001", tiles());
	const pc = actor("pc", { InParty: 1 });
	const npc = actor("npc");
	npc.setDialog("intro");
	game.pcs.push(pc);
	map.addActor(pc, true);
	map.addActor(npc, true);
	game.addMap(map);
	game.getMap("AR0001", true);
	const ids = {
		trigger: parseIds("IDS"),
		object: parseIds("IDS"),
		instant: parseIds("IDS"),
		action: parseIds(
			"IDS\n10 Dialogue(O:Target*)\n2 AddJournalEntry(I:Text*,I:Section*,I:Group*)\n3 SetGlobal(S:Name*,S:Scope*,I:Value*)",
		),
	};
	const { runtime } = initializeIEScript({
		game,
		loadSymbol: (name) => ids[name],
		loadTable: () => new Table("2DA V1.0\n0\nDATA\nOBJECT_IDS_COUNT 0\nMAX_OBJECT_NESTING 5"),
	});
	let flags = 0;
	const handler = new DialogHandler({
		game,
		runtime,
		gameControl: {
			viewport: () => new Region(),
			moveViewportTo: () => {},
			getDialogueFlags: () => flags,
			setDialogueFlags: (value, op) => {
				flags = setBits(flags, value, op);
			},
		},
		loadDialog: () =>
			new Dialog(
				"intro",
				0,
				[0],
				[{ condition: { triggers: [] }, StrRef: 1, transitions: [], transitionsCount: 0 }],
			),
	});
	runtime.dialogHandler = handler;
	npc.addAction(runtime.generateAction('SetGlobal("value","AR0001",3)'), runtime);
	npc.addAction(runtime.generateAction("AddJournalEntry(100,1,7)"), runtime);
	npc.addAction(runtime.generateAction('Dialogue("pc")'), runtime);
	npc.processActions(runtime);
	assert.equal(handler.getSpeaker(), pc);
	assert.equal(handler.getTarget(), npc);
	assert.ok(handler.dialogChoose());
	assert.equal(npc.TalkCount, 1);
	assert.equal(runtime.journal, game.journal);
	assert.equal(handler.journal, game.journal);
	assert.equal(game.journal.findJournalEntry(100).group, 7);
	assert.equal(map.getLocal("value", 0), 3);
});

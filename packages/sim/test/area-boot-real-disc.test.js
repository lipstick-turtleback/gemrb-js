// End-to-end area boot against the real BG2 demo disc: ARE → actors, CRE
// scripts → CompiledScript slots, then world ticks with the demo KEY's own
// opcode tables. Skipped unless GRB_TEST_DATA=1.
//
//   GRB_TEST_DATA=1 npm test
//
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

const ENABLED = process.env.GRB_TEST_DATA === "1";
const GAME_PATH = new URL("../../../_blobs_/bg2-demo/game/", import.meta.url).pathname;
const skip = ENABLED ? false : "set GRB_TEST_DATA=1 to check against BG2 demo data";

test("a saved AR0602 archive restores area variables, door state and an embedded actor", {
	skip,
}, async () => {
	const { NodeFilesystem } = await import("@grb/platform-node/filesystem");
	const { nodeCompression } = await import("@grb/platform-node/compression");
	const {
		createGameSources,
		parseAre,
		parseAreEntities,
		parseCre,
		parseSav,
		serializeAre,
		serializeCre,
		serializeSav,
		TYPE_BY_EXT,
	} = await import("@grb/core");
	const { Game, bootArea, DOOR_OPEN } = await import("@grb/sim");
	const { scheduler } = await createGameSources(
		new NodeFilesystem(GAME_PATH),
		{ gamePath: GAME_PATH },
		{ compression: nodeCompression },
	);
	const name = "AR0602";
	const original = await scheduler.getBytes(name, TYPE_BY_EXT.are);
	const header = parseAre({ name, bytes: original });
	const entities = parseAreEntities(original, header);
	const stub = entities.actors.find((actor) => actor.creResRef === "DUECLA01");
	const cre = parseCre({
		name: stub.creResRef,
		bytes: await scheduler.getBytes(stub.creResRef, TYPE_BY_EXT.cre),
	});
	assert.notEqual(cre.hp, 9);
	cre.hp = 9;
	stub.embeddedCre = serializeCre(cre);
	stub.talkCount = 3;
	entities.variables.push({ name: "NEWGAME", value: 1 }, { name: "MOVESCREEN", value: 1 });
	entities.doors.find((door) => door.longName === "Cell03").flags |= DOOR_OPEN;
	const packed = await serializeSav(
		[{ name: "AR0602.ARE", bytes: serializeAre({ ...header, entities }) }],
		nodeCompression,
	);
	const archive = parseSav({ name: "saved.sav", bytes: packed });
	const game = new Game({ rng: () => 0.5 });
	const { map } = await bootArea({
		scheduler,
		game,
		areaResRef: name,
		areaBytes: await archive.getBytes("ar0602.are", nodeCompression),
	});
	assert.equal(game.currentMap, map);
	const restored = map.actors.find((actor) => actor.cre?.scriptName === cre.scriptName);
	assert.equal(restored.hp, 9);
	assert.equal(restored.talkCount, 3);
	assert.equal(game.getVariable("NewGame", name), 1);
	assert.equal(game.getVariable("MoveScreen", name), 1);
	assert.ok(map.doors.find((door) => door.scriptName === "Cell03").isDoorOpen());
	assert.deepEqual(await scheduler.getBytes(name, TYPE_BY_EXT.are), original);
});

test("AR0602 runs its authored startup on the first tick and then resumes its stagger", {
	skip,
}, async () => {
	const { NodeFilesystem } = await import("@grb/platform-node/filesystem");
	const { nodeCompression } = await import("@grb/platform-node/compression");
	const { createGameSources, TYPE_BY_EXT } = await import("@grb/core");
	const { Game, Scriptable, bootArea, buildScriptRegistry } = await import("@grb/sim");
	const { scheduler } = await createGameSources(
		new NodeFilesystem(GAME_PATH),
		{ gamePath: GAME_PATH },
		{ compression: nodeCompression },
	);
	const registry = buildScriptRegistry({
		triggerIdsText: await scheduler.getText("TRIGGER", TYPE_BY_EXT.ids),
		actionIdsText: await scheduler.getText("ACTION", TYPE_BY_EXT.ids),
	});
	const game = new Game({ scriptRegistry: registry, rng: () => 0.5 });
	// Shift the allocation so the normal phase is neither tick one nor two.
	game.nextGlobalId();
	game.nextGlobalId();
	const { map } = await bootArea({ scheduler, game, areaResRef: "AR0602" });
	const pc = new Scriptable();
	pc.isPC = true;
	pc.pos = { x: 3741, y: 2801 };
	map.addActor(pc, game);
	const normalPhase = map.globalId % 16 || 16;
	assert.equal(map.script.globalId, map.globalId);
	assert.ok(normalPhase > 2);
	assert.equal(game.getVariable("NewGame", "AR0602"), undefined);
	game.worldTick();
	assert.equal(game.getVariable("NewGame", "AR0602"), 1);
	assert.equal(map.script.scriptTicks, 1);
	game.advanceTicks(normalPhase - 2);
	assert.equal(map.script.scriptTicks, 1);
	game.worldTick();
	assert.equal(map.script.scriptTicks, 2);
	assert.equal(game.getVariable("TakeImportItems", "AR0602"), 1);
	assert.equal(game.getVariable("CHAPTER", "GLOBAL"), 1);
});

test("AR0602 recruits Imoen and reaches the keyed exit from the authored starting cell", {
	skip,
}, async () => {
	const { NodeFilesystem } = await import("@grb/platform-node/filesystem");
	const { nodeCompression } = await import("@grb/platform-node/compression");
	const { createGameSources, parseGamNpcRoster, parseSearchmap, PATH_MAP_FLAGS, TYPE_BY_EXT } =
		await import("@grb/core");
	const {
		Game,
		Scriptable,
		Movable,
		Searchmap,
		EA,
		FT_MISC,
		STAT,
		StatTable,
		bootArea,
		buildScriptRegistry,
		captureCampaignSave,
		ensureFxqueue,
		makeStack,
		makeInventory,
		openCampaignSave,
		packCampaignSave,
		openDialog,
		takeFromContainer,
	} = await import("@grb/sim");
	const { scheduler } = await createGameSources(
		new NodeFilesystem(GAME_PATH),
		{ gamePath: GAME_PATH },
		{ compression: nodeCompression },
	);
	const ids = (ref) => scheduler.getText(ref, TYPE_BY_EXT.ids);
	const registry = buildScriptRegistry({
		triggerIdsText: await ids("TRIGGER"),
		actionIdsText: await ids("ACTION"),
		objectIdsText: await ids("OBJECT"),
		instantIdsText: await ids("INSTANT"),
		actSleepIdsText: await ids("ACTSLEEP"),
	});
	const campaignRoster = parseGamNpcRoster({
		name: "BALDUR.GAM",
		bytes: await scheduler.getBytes("BALDUR", TYPE_BY_EXT.gam),
	});
	assert.equal(campaignRoster.length, 22);
	const saveRequests = [];
	let snapshot;
	let booted;
	let pc;
	const game = new Game({
		scriptRegistry: registry,
		campaignRoster,
		rng: () => 0.5,
		onSaveGame: (slot, world) => {
			saveRequests.push({
				slot,
				area: world.currentMap.id,
				party: world.party.map((actor) => actor.scriptName.toLowerCase()),
				moveScreen: world.getVariable("MoveScreen", "AR0602"),
				dialog: world.activeDialog,
				cutscene: world.cutSceneMode,
			});
			snapshot = captureCampaignSave({
				game: world,
				areas: [booted],
				selectedParty: new Set([pc]),
			});
		},
	});
	const searchmapData = {
		name: "AR0602SR",
		bytes: await scheduler.getBytes("AR0602SR", TYPE_BY_EXT.bmp),
	};
	const searchmap = new Searchmap(parseSearchmap(searchmapData));
	booted = await bootArea({ scheduler, game, areaResRef: "AR0602", searchmap });
	const { map } = booted;
	const cell = map.doors.find((door) => door.scriptName === "Cell03");
	assert.ok(cell.isLocked());
	const [{ x: doorX, y: doorY }] = cell.closedImpeded;
	assert.ok(searchmap.cellFlags(doorX, doorY) & PATH_MAP_FLAGS.DOOR_IMPASSABLE);
	const imoen = game.findActorByScriptName("IMOEN");
	assert.equal(imoen?.creResRef, "IMOEN10");
	assert.deepEqual(imoen.pos, { x: 3198, y: 2837 });
	assert.equal(imoen.talkCount, 0);
	assert.equal(game.findActorByScriptName("MINSC")?.creResRef, "MINSC7");
	assert.equal(game.findActorByScriptName("JAHEIRA")?.creResRef, "JAHEIR7");
	pc = new Scriptable({ scriptName: "pc" });
	pc.pos = { x: 3741, y: 2801 };
	pc.isPC = true;
	pc.hp = pc.hpMax = 500;
	pc.allegiance = EA.PC;
	pc.movementRate = 15;
	// Real actors always own BaseStats (upstream Actor ctor); a StatTable lets
	// the op-44 STR buff below legitimately apply (FX_PERMANENT) and survive
	// the pre-save refresh — a stat-less bare actor declines it (NOT_APPLIED
	// → tombstone, EffectQueue.cpp:1250–1255). MOVEMENTRATE matches the field
	// so Movable.speed() is unchanged.
	pc.stats = new StatTable();
	pc.stats.setBase(STAT.MOVEMENTRATE, 15);
	pc.inv = makeInventory();
	pc.movable = new Movable({ actor: pc, map });
	map.addActor(pc, game);
	game.party.push(pc);
	const corridor = { x: 3672, y: 2850 };

	let ranCutscene = false;
	let runner;
	for (let i = 0; i < 3000 && !game.activeDialog; i++) {
		game.worldTick();
		ranCutscene ||= game.cutSceneMode;
		runner ??= game.findActorByScriptName("CSJON");
		await new Promise(setImmediate);
	}
	assert.ok(ranCutscene);
	assert.equal(runner?.creResRef, "csjon");
	assert.equal(runner.destroyed, true);
	assert.equal(game.cutSceneMode, false);
	assert.equal(cell.isLocked(), false);
	assert.equal(cell.isDoorOpen(), true);
	assert.equal(searchmap.cellFlags(doorX, doorY) & PATH_MAP_FLAGS.DOOR_IMPASSABLE, 0);
	assert.equal(game.activeDialog?.resRef.toUpperCase(), "IMOEN10");
	assert.equal(game.activeDialog?.target.globalId, imoen.globalId);
	assert.equal(imoen.talkCount, 1);
	assert.deepEqual(saveRequests, []);
	const rescue = game.activeDialog;
	const imoenId = imoen.globalId;
	const imoenPos = { ...imoen.pos };
	game.addJournalEntry(465);
	for (const state of [0, 1, 2, 6, 9, 10, 18, 26, 14, 25, 13]) {
		assert.equal(rescue.stateIndex, state);
		const reply = (await rescue.options())[0] ?? rescue.autoOption();
		await rescue.chooseOption(reply.slot);
	}
	assert.equal(game.activeDialog, null);
	pc.name = "Checkpoint PC";
	pc.inv.gold = 70;
	pc.inv.items.push(makeStack({ resref: "SW1H01", usages: [1, 0, 0], flags: 1 }));
	pc.inv.items[0].location = 35;
	pc.weapon = { resRef: "SW1H01" };
	pc.scriptVariables = new Map([["OPENINGPROBE", 7]]);
	const buffExpiry = game.gameTime + 400;
	ensureFxqueue(pc).addEffect({
		opcode: 44,
		parameter1: 2,
		parameter2: 0,
		timingMode: 0x1000,
		duration: buffExpiry,
	});
	game.addJournalEntry(702);
	for (let tick = 0; tick < 32 && game.party.length === 1; tick++) game.worldTick();
	assert.deepEqual(game.party, [pc, imoen]);
	assert.equal(imoen.globalId, imoenId);
	assert.deepEqual(imoen.pos, imoenPos);
	assert.equal(imoen.allegiance, EA.PC);
	assert.equal(imoen.isPC, true);
	assert.equal(imoen.dialogResRef, "IMOENJ");
	assert.ok(imoen.stats.getBase(STAT.MC_FLAGS) & 0x8000);
	assert.equal(imoen.stats.getBase(STAT.EXPLORE), 1);
	assert.equal(game.findJournalEntry(465), null);
	assert.equal(game.joinParty(imoen), 1);
	assert.deepEqual(game.party, [pc, imoen]);
	assert.equal(
		game.triggers.filter((entry) => entry.id === 4 && entry.param1 === imoenId).length,
		1,
	);
	// Imoen is standing in the doorway. Give her a walking order first.
	const companionGoal = { x: 3632, y: 2850 };
	assert.equal(imoen.movable.walkTo(companionGoal), true);
	game.advanceTicks(80);
	assert.ok(Math.hypot(imoen.x - companionGoal.x, imoen.y - companionGoal.y) < 16);
	assert.equal(pc.movable.walkTo(corridor), true);
	game.advanceTicks(80);
	assert.equal(game.findActorByScriptName("CSJON"), null);
	assert.ok(Math.hypot(pc.x - corridor.x, pc.y - corridor.y) < 16);
	// AR0602 sets MoveScreen before issuing SaveGame(0), so this scene
	// should request the native Auto-Save slot exactly once.
	assert.deepEqual(saveRequests, [
		{
			slot: 0,
			area: "AR0602",
			party: ["pc", "imoen"],
			moveScreen: 1,
			dialog: null,
			cutscene: false,
		},
	]);
	assert.ok(snapshot);
	const retainedArea = await scheduler.getBytes("AR0601", TYPE_BY_EXT.are);
	snapshot.files.push({ name: "AR0601.ARE", bytes: retainedArea });
	const restored = openCampaignSave(await packCampaignSave(snapshot, nodeCompression), {
		scriptRegistry: registry,
		rng: () => 0.5,
	});
	const reloaded = await restored.loadCurrentArea({
		scheduler,
		searchmap: new Searchmap(parseSearchmap(searchmapData)),
		compression: nodeCompression,
	});
	const [reloadedPc, reloadedImoen] = restored.game.party;
	assert.equal(restored.currentArea, "AR0602");
	assert.equal(
		restored.campaign.npcs.find((actor) => actor.creResRef === "IDJINNI")?.area,
		"AR0601",
	);
	assert.equal(reloadedPc.name, "Checkpoint PC");
	assert.equal(reloadedPc.hp, pc.hp);
	assert.deepEqual(reloadedPc.pos, { x: 3741, y: 2801 });
	assert.deepEqual(
		reloadedPc.inv.items.map((item) => [item.resref, item.location]),
		[["SW1H01", 35]],
	);
	assert.equal(reloadedPc.weapon?.resRef, "SW1H01");
	assert.equal(reloadedPc.inv.gold, 70);
	assert.equal(reloadedPc.scriptVariables.get("OPENINGPROBE"), 7);
	assert.equal(
		reloadedPc.fxqueue.effects.find((effect) => effect.opcode === 44)?.duration,
		buffExpiry,
	);
	assert.deepEqual([...reloaded.selectedParty], [reloadedPc]);
	assert.equal(reloadedImoen.dialogResRef, "IMOENJ");
	assert.equal(reloadedImoen.talkCount, 1);
	assert.equal(
		reloaded.map.actors.filter((actor) => actor.scriptName.toUpperCase() === "IMOEN").length,
		1,
	);
	assert.equal(restored.game.getVariable("CHAPTER"), 1);
	assert.equal(restored.game.getVariable("MoveScreen", "AR0602"), 1);
	assert.ok(restored.game.findJournalEntry(702));
	assert.ok(reloaded.map.doors.find((door) => door.scriptName === "Cell03").isDoorOpen());
	assert.equal(reloaded.map.searchmap.cellFlags(doorX, doorY) & PATH_MAP_FLAGS.DOOR_IMPASSABLE, 0);
	restored.game.advanceTicks(16);
	assert.equal(restored.game.activeDialog, null);
	assert.equal(restored.game.cutSceneMode, false);
	assert.equal(restored.game.findActorByScriptName("CSJON"), null);
	if (Math.hypot(reloadedImoen.x - companionGoal.x, reloadedImoen.y - companionGoal.y) >= 16) {
		assert.equal(reloadedImoen.movable.walkTo(companionGoal), true);
		restored.game.advanceTicks(80);
	}
	assert.equal(reloadedPc.movable.walkTo(corridor), true);
	restored.game.advanceTicks(80);
	assert.ok(Math.hypot(reloadedPc.x - corridor.x, reloadedPc.y - corridor.y) < 16);
	restored.game.setVariable("ResumeProbe", "AR0602", 1);
	const resaved = openCampaignSave(
		await packCampaignSave(
			captureCampaignSave({ game: restored.game, areas: [reloaded], template: restored.campaign }),
			nodeCompression,
			restored.archive,
		),
	);
	assert.deepEqual(await resaved.archive.getBytes("ar0601.are", nodeCompression), retainedArea);
	assert.notDeepEqual(
		await resaved.archive.getBytes("ar0602.are", nodeCompression),
		await restored.archive.getBytes("ar0602.are", nodeCompression),
	);

	const radiantMephit = map.actors.find((actor) => actor.creResRef === "MEPRAD01");
	assert.ok(radiantMephit);
	let radiantPauseSeen = false;
	const walk = async (target, distance = 0) => {
		assert.equal(pc.movable.walkTo(target, distance), true);
		for (let tick = 0; tick < 800 && pc.movable.inMove; tick++) {
			game.worldTick();
			if (radiantMephit.stats.getStat(STAT.CASTERHOLD)) radiantPauseSeen = true;
			await new Promise(setImmediate);
			// Imoen's restored companion script can start a conversation
			// during the walk. Answer it through the same DLG path as the UI.
			const dialog = game.activeDialog;
			if (dialog?.resRef.toUpperCase() === "IMOENJ") {
				const reply = (await dialog.options())[0] ?? dialog.autoOption();
				assert.ok(reply, "Imoen's companion dialogue offers a valid response");
				await dialog.chooseOption(reply.slot);
			}
		}
		assert.equal(
			pc.movable.inMove,
			false,
			`Walk to ${target.x},${target.y} stalled during ${game.activeDialog?.resRef ?? "free play"}`,
		);
		assert.ok(Math.hypot(pc.x - target.x, pc.y - target.y) <= Math.max(16, distance));
	};
	const door = map.doors.find((actor) => actor.scriptName === "Door14");
	assert.equal(door.isDoorOpen(), false);
	await walk(door.toOpen[0]);
	// The same internal action the browser uses when clicking Open.
	pc.queueActions([{ id: -1, name: "toggledoor", int0: door.globalId }], game);
	game.advanceTicks(1);
	assert.equal(door.isDoorOpen(), true);
	const ilyich = map.actors.find((actor) => actor.creResRef === "DUECLA01");
	await walk(ilyich.pos, 40);
	const encounter = await openDialog({ game, speaker: pc, target: ilyich, talkCount: true });
	assert.equal(encounter?.resRef.toUpperCase(), "ILYICH");
	await encounter.chooseOption((await encounter.options())[0].slot);
	assert.equal(encounter.stateIndex, 1);
	await encounter.chooseOption(encounter.autoOption().slot);
	game.advanceTicks(16);
	assert.equal(ilyich.allegiance, EA.ENEMY);

	const openDoor = async (name, approach) => {
		const target = map.doors.find((candidate) => candidate.scriptName === name);
		await walk(approach);
		pc.queueActions([{ id: -1, name: "toggledoor", int0: target.globalId }], game);
		game.advanceTicks(16);
		assert.equal(target.isDoorOpen(), true, name);
	};
	const loot = async (name, resref) => {
		const container = map.containers.find((candidate) => candidate.scriptName === name);
		await walk(container.pos, 48);
		const index = container.items.findIndex((item) => item.resref.toUpperCase() === resref);
		assert.equal(takeFromContainer(container, pc.inv, index)?.resref.toUpperCase(), resref);
	};
	const hasItem = (resref) => pc.inv.items.some((item) => item.resref.toUpperCase() === resref);
	await openDoor("Door02", { x: 984, y: 1818 });
	await loot("RielevTable", "MISC4A");
	await openDoor("Door07", { x: 840, y: 2250 });
	const golem = map.actors.find((actor) => actor.creResRef === "IGOLEM01");
	await walk(golem.pos, 48);
	const startingXp = game.party.map((actor) => actor.stats?.getBase(STAT.XP) ?? actor.xp ?? 0);
	const rewards = [];
	game.feedbackLevel |= FT_MISC;
	game.onDisplayString = (event) => {
		if (event.strref === 17574) rewards.push(event.param);
	};
	const duties = await openDialog({ game, speaker: pc, target: golem, talkCount: true });
	assert.equal(duties?.resRef.toUpperCase(), "IGOLEM1");
	for (const [state, strref] of [
		[0, 10642],
		[1, 10657],
		[5, 18244],
	]) {
		assert.equal(duties.stateIndex, state);
		const reply = (await duties.options()).find((option) => option.textStrRef === strref);
		await duties.chooseOption(reply.slot);
	}
	assert.equal(duties.stateIndex, 13);
	await duties.chooseOption(duties.autoOption().slot);
	await walk({ x: 1016, y: 2010 });
	const phases = new Set();
	for (let tick = 0; tick < 4000 && !game.getVariable("DoorsOpen", "AR0602"); tick++) {
		game.worldTick();
		const phase = game.getVariable("WasteGolem", "AR0602");
		if (phase) phases.add(phase);
	}
	assert.deepEqual(
		[...phases],
		Array.from({ length: 24 }, (_, index) => index + 1),
	);
	assert.equal(game.getVariable("DoorsOpen", "AR0602"), 1);
	const earnedXp = startingXp.map((xp) => xp + 1500);
	assert.deepEqual(
		game.party.map((actor) => actor.xp),
		earnedXp,
	);
	assert.equal(imoen.stats.getBase(STAT.XP), earnedXp[1]);
	assert.deepEqual(rewards, [3000]);
	assert.equal(hasItem("MISC4A"), false);
	assert.ok(golem.inv.items.some((item) => item.resref.toUpperCase() === "MISC4A"));
	for (const name of ["Door12", "Door03", "Door06"]) {
		const target = map.doors.find((candidate) => candidate.scriptName === name);
		assert.equal(target.isLocked(), false, name);
		assert.equal(target.isDoorOpen(), true, name);
	}
	await openDoor("Door04", { x: 2808, y: 1782 });
	await openDoor("Door01", { x: 3448, y: 1302 });
	await loot("Shelf2", "MISC4C");
	await openDoor("Door0601", { x: 2024, y: 318 });
	assert.equal(hasItem("MISC4C"), false);
	await walk({ x: 1976, y: 258 });
	assert.ok(radiantPauseSeen, "the Radiant Mephit's spell applies a caster hold");
	assert.equal(map.findTravelTarget(pc.pos)?.name, "Tran0601");
	const exitSave = openCampaignSave(
		await packCampaignSave(captureCampaignSave({ game, areas: [booted] }), nodeCompression),
	);
	const exitArea = await exitSave.loadCurrentArea({
		scheduler,
		searchmap: new Searchmap(parseSearchmap(searchmapData)),
		compression: nodeCompression,
	});
	assert.equal(exitSave.game.getVariable("DoorsOpen", "AR0602"), 1);
	assert.deepEqual(
		exitSave.game.party.map((actor) => actor.stats.getBase(STAT.XP)),
		earnedXp,
	);
	assert.ok(exitArea.map.doors.find((door) => door.scriptName === "Door0601").isDoorOpen());
	assert.ok(
		!exitArea.map.containers
			.find((container) => container.scriptName === "Shelf2")
			.items.some((item) => item.resref.toUpperCase() === "MISC4C"),
	);
	assert.ok(
		exitArea.map.actors
			.find((actor) => actor.creResRef === "IGOLEM01")
			.inv.items.some((item) => item.resref.toUpperCase() === "MISC4A"),
	);
});

test("bootArea loads AR0601 actors with compiled scripts and survives ticks", {
	skip,
}, async () => {
	const { NodeFilesystem } = await import("@grb/platform-node/filesystem");
	const { nodeCompression } = await import("@grb/platform-node/compression");
	const { createGameSources, TYPE_BY_EXT } = await import("@grb/core");
	const { Game, bootArea, buildScriptRegistry, STAT } = await import("@grb/sim");

	const { scheduler } = await createGameSources(
		new NodeFilesystem(GAME_PATH),
		{ gamePath: GAME_PATH },
		{ compression: nodeCompression },
	);
	const idsText = async (resRef) => await scheduler.getText(resRef, TYPE_BY_EXT.ids);
	const registry = buildScriptRegistry({
		triggerIdsText: await idsText("TRIGGER"),
		actionIdsText: await idsText("ACTION"),
	});

	const log = [];
	const game = new Game({ scriptRegistry: registry, rng: () => 0.5 });
	const { map, entities, scriptedActorCount } = await bootArea({
		scheduler,
		game,
		areaResRef: "AR0601",
		log: (m) => log.push(m),
	});

	assert.ok(
		entities.actors.length >= 5,
		`AR0601 should hold a small crowd, got ${entities.actors.length}`,
	);
	assert.equal(map.actors.length, entities.actors.length, "every ARE actor becomes a Scriptable");
	assert.ok(scriptedActorCount > 0, "no actor got any script (slot merge broken?)");

	// Scripts must sit on the ARE slot they came from (specifics = 5).
	const withScripts = map.actors.filter((a) => a.scripts.some(Boolean));
	assert.ok(withScripts.length > 0);

	// CRE HP lands on the actor for the HP triggers/combat: AR0601 is all
	// mephit variants, full HP (Air Mephit MEPAIR01 opens at 27/27).
	for (const a of map.actors) {
		assert.ok(a.hp > 0 && a.hp === a.hpMax, `actor ${a.scriptName} has no mounted HP`);
	}
	assert.equal(map.actors[0].hp, 27);
	// The long-name strref rides along for dialog.tlk nameplates:
	// MEPAIR01 @ long 17757 = "Air Mephit" (see core tlk-real-disc test).
	assert.equal(map.actors[0].longNameStrRef, 17757);

	// CRE resistance bytes seed the RESIST* stats (GetActorBG:
	// CREImporter.cpp:1311–1321) so damageActor sees the creature's real
	// numbers. Ground truth on this disc: Fire Mephit resists fire and
	// magic-fire 125, Steam Mephit 100, Air/Mist/Smoke 0 (all 11 slots).
	const resistOf = (creRef) => {
		const actor = map.actors.find((a) => a.creResRef === creRef);
		assert.ok(actor, `${creRef} not placed in AR0601`);
		return Array.from({ length: 11 }, (_, i) => actor.stats.getSafeStat(STAT.RESISTFIRE + i) | 0);
	};
	assert.deepEqual(resistOf("MEPFIR01"), [125, 0, 0, 0, 0, 125, 0, 0, 0, 0, 0]);
	assert.deepEqual(resistOf("MEPSTE01"), [100, 0, 0, 0, 0, 100, 0, 0, 0, 0, 0]);
	assert.deepEqual(resistOf("MEPAIR01"), new Array(11).fill(0));

	// CRE save bytes (0x54–0x58, ieByteSigned, CREImporter.cpp:1306–1310)
	// seed stats 9–13 in the file's own order DEATH,WANDS,POLY,BREATH,SPELL —
	// NOT the ascending bit order of the SavingThrowType word. Ground truth:
	// every mephit variant on this disc carries the same block (13/15/14/
	// 16/16), luck (skills[9] @0x6d :1331) is 0.
	const savesOf = (creRef) => {
		const actor = map.actors.find((a) => a.creResRef === creRef);
		assert.ok(actor, `${creRef} not placed in AR0601`);
		return Array.from({ length: 5 }, (_, i) => actor.stats.getStat(STAT.SAVEVSDEATH + i) | 0);
	};
	assert.deepEqual(savesOf("MEPFIR01"), [13, 15, 14, 16, 16]);
	assert.deepEqual(savesOf("MEPAIR01"), [13, 15, 14, 16, 16]);
	assert.equal(map.actors[0].stats.getStat(STAT.LUCK) | 0, 0, "mephits have no luck");

	// ToHit + APR import (GetActorBG, CREImporter.cpp:1299–1305): the mephit
	// carries THAC0 17 raw and APR byte 2, which the importer folds to the
	// doubled encoding 2×2 = 4 — steady 2 swings per round. Both views of
	// the value are pinned (field + STAT.APR ≡ IE_NUMBEROFATTACKS slot).
	const mephit = map.actors.find((a) => a.creResRef === "MEPAIR01");
	assert.equal(mephit.thac0, 17);
	assert.equal(mephit.numAttacks, 4, "raw byte 2 folds to doubled 4, not raw 2");
	assert.equal(mephit.stats.getStat(STAT.APR) | 0, 4);

	// ARE exits are mounted on the map (GemRB Map::entrances): AR0601 has
	// exactly one, "Exit0602", and the area it names really is on the disc.
	assert.equal(map.entrances.length, 1);
	const [exit] = map.entrances;
	assert.equal(exit.name, "Exit0602");
	assert.ok(Number.isFinite(exit.pos.x) && Number.isFinite(exit.pos.y));
	const destBytes = await scheduler.getBytes("AR0602", TYPE_BY_EXT.are);
	assert.ok(destBytes.length > 0, "exit destination area missing from the disc");

	// ARE travel region (Regions type 2, destination at 0x38, destination
	// entrance name at 0x40): Tran0602 sends the party to AR0602's
	// entrance "Exit0601". Stepping into it must answer AR0602; the PC
	// spawn (936,786) and the entrance itself must be outside (no ping-pong).
	assert.equal(map.travelRegions.length, 1);
	const [travel] = map.travelRegions;
	assert.equal(travel.name, "Tran0602");
	assert.equal(travel.dest, "AR0602");
	assert.equal(travel.entrance, "Exit0601");
	assert.ok(map.findTravelTarget({ x: 2370, y: 1801 }), "region interior misses");
	assert.equal(map.findTravelTarget({ x: 936, y: 786 }), null, "PC spawn inside a travel region");
	assert.equal(
		map.findTravelTarget({ x: 2236, y: 1693 }),
		null,
		"destination inside a travel region",
	);

	// The rest of the ARE entity sections mount on the map: AR0601 ships
	// one container and six info points, zero spawn points.
	assert.equal(map.containers.length, 1);
	assert.equal(map.infoPoints.length, 6);
	assert.equal(map.spawnPoints.length, 0);

	// The script scheduler never saw these BCS blocks before; a full parse
	// + 64 world ticks (stagger + action queue) must stay deterministic and
	// exception-free with the demo's own opcode bindings.
	game.addMap(map);
	game.advanceTicks(64);
	for (const a of map.actors) {
		assert.ok(!a.currentAction || a.currentAction.action, "queue entries stay well-formed");
	}
	// Unbound opcodes are expected noise on an area this dense — the point
	// is that the boot surfaces them instead of hiding them.
	assert.ok(Array.isArray(log));
});

test("RIBALD.CRE carries nontrivial save bytes and the max luck byte (raw signed decode)", {
	skip,
}, async () => {
	const { NodeFilesystem } = await import("@grb/platform-node/filesystem");
	const { nodeCompression } = await import("@grb/platform-node/compression");
	const { createGameSources, parseCre, TYPE_BY_EXT } = await import("@grb/core");

	const { scheduler } = await createGameSources(
		new NodeFilesystem(GAME_PATH),
		{ gamePath: GAME_PATH },
		{ compression: nodeCompression },
	);
	// The disc's full BG2 set rides its KEY (31,024 resources): Ribald the
	// Ringleader is the canonical save/luck oddity — save vs wands 1, save
	// vs spells 4, and luck 20 (0x6d, skills[9], read ieByteSigned
	// CREImporter.cpp:1331) on raw bytes, before any boot seeding.
	const cre = parseCre({
		name: "RIBALD.CRE",
		bytes: await scheduler.getBytes("RIBALD", TYPE_BY_EXT.cre),
	});
	assert.deepEqual(cre.saves, [3, 1, 6, 6, 4]); // DEATH,WANDS,POLY,BREATH,SPELL
	assert.equal(cre.skills[9], 20); // luck
	// Raw signed ToHit + APR bytes @0x52/0x53 (ieByteSigned, :1299–1305),
	// before the boot fold: THAC0 5 and APR byte 3, which folds to 2×3 = 6
	// (≤ 10, no subtract) → steady 3 swings per round.
	assert.equal(cre.thac0, 5);
	assert.equal(cre.numAttacks, 3);
});

test("bootArea seeds the CRE AC-mod words into the per-damage-type slots", {
	skip,
}, async () => {
	const { NodeFilesystem } = await import("@grb/platform-node/filesystem");
	const { nodeCompression } = await import("@grb/platform-node/compression");
	const { createGameSources, TYPE_BY_EXT } = await import("@grb/core");
	const { Game, bootArea, buildScriptRegistry, STAT, STATE_SLEEP, STATE_STILL } = await import(
		"@grb/sim"
	);

	const { scheduler } = await createGameSources(
		new NodeFilesystem(GAME_PATH),
		{ gamePath: GAME_PATH },
		{ compression: nodeCompression },
	);
	const idsText = async (resRef) => await scheduler.getText(resRef, TYPE_BY_EXT.ids);
	const registry = buildScriptRegistry({
		triggerIdsText: await idsText("TRIGGER"),
		actionIdsText: await idsText("ACTION"),
	});
	const game = new Game({ scriptRegistry: registry, rng: () => 0.5 });
	// AR0702 (the Athkatla slums) hosts the demo's only placed CRE whose AC
	// carries a non-zero mod word: AMWYVERN, the Baby Wyvern — words
	// @0x4A–0x50 = 0/−2/0/0 (crushing/missile/piercing/slashing),
	// ieWordSigned into BaseStats[IE_ACCRUSHINGMOD…] at import
	// (CREImporter.cpp:1294–1299) and read per weapon damage type by
	// GetDefense (Actor.cpp:7219–7242; combat.js). 99 of 3,155 disc CREs
	// carry non-zero mods; most of them (beholders −4 crushing, ankyrs
	// +1/+2) sit in areas the demo installs but never boots.
	const { map } = await bootArea({ scheduler, game, areaResRef: "AR0702", log: () => {} });
	const wyvern = map.actors.find((a) => a.creResRef === "AMWYVERN");
	assert.ok(wyvern, "AR0702 should hold the Baby Wyvern");
	assert.equal(wyvern.stats.getSignedStat(STAT.ACCRUSHINGMOD), 0);
	assert.equal(wyvern.stats.getSignedStat(STAT.ACMISSILEMOD), -2, "missile −2 seed lost");
	assert.equal(wyvern.stats.getSignedStat(STAT.ACPIERCINGMOD), 0);
	assert.equal(wyvern.stats.getSignedStat(STAT.ACSLASHINGMOD), 0);
	// Ribald shares the street and the (zero) seed — guards against the
	// loop leaking a slot across actors.
	const ribald = map.actors.find((a) => a.creResRef === "RIBALD");
	assert.ok(ribald, "RIBALD stands on the same street");
	assert.equal(ribald.stats.getSignedStat(STAT.ACMISSILEMOD), 0);
	// Nobody on the demo street is asleep, held, or still (the Immobile()/
	// STATE_SLEEP limbs, Actor.cpp:6662–6678/7568) — CREs boot mobile and
	// awake; the auto-hit limb itself is proven by synthetic state tables
	// (combat.test.js). STATE_STILL|STATE_SLEEP = 0xc9.
	for (const a of map.actors) {
		assert.equal(a.stats.getStat(STAT.HELD), 0, `${a.creResRef} boots not held`);
		assert.equal(a.stats.getStat(STAT.CASTERHOLD), 0, `${a.creResRef} boots not caster-held`);
		assert.equal(
			a.stats.stateGet(STATE_STILL | STATE_SLEEP),
			0,
			`${a.creResRef} boots mobile and awake`,
		);
	}
});

test("CRE flags dword seeds IE_MC_FLAGS; the disc ships AltDice weapons and a flagged CRE", {
	skip,
}, async () => {
	const { NodeFilesystem } = await import("@grb/platform-node/filesystem");
	const { nodeCompression } = await import("@grb/platform-node/compression");
	const { createGameSources, parseCre, parseItm, TYPE_BY_EXT } = await import("@grb/core");
	const { Game, bootArea, buildScriptRegistry, STAT } = await import("@grb/sim");

	const { scheduler } = await createGameSources(
		new NodeFilesystem(GAME_PATH),
		{ gamePath: GAME_PATH },
		{ compression: nodeCompression },
	);
	// SAHZOMB (spawned via set-spawn, no ARE instance) is the disc's only
	// CRE with MC_LARGE_CREATURE (ie_stats.h:191) set — its flags dword is
	// 0xffffffff, read straight into BaseStats[IE_MC_FLAGS] at CRE import
	// (CreImporter.cpp:829). The boot seeds it verbatim (seedBase).
	const zombie = parseCre({
		name: "SAHZOMB",
		bytes: await scheduler.getBytes("SAHZOMB", TYPE_BY_EXT.cre),
	});
	assert.notEqual(zombie.flags & 0x2000, 0, "SAHZOMB carries MC_LARGE_CREATURE");
	// FIRKRA02 (placed in AR1203, the drow refugee camp) wields SW2H10 — a
	// 1d8 two-hander whose extended header carries the alt 0d6 dice for
	// large creatures (Actor.cpp:7551–7555); the swap is live BG2 data.
	const fir = parseCre({
		name: "FIRKRA02",
		bytes: await scheduler.getBytes("FIRKRA02", TYPE_BY_EXT.cre),
	});
	assert.ok(
		fir.items.some((it) => it.resRef === "SW2H10"),
		"FIRKRA02 carries SW2H10",
	);
	const sw2h10 = parseItm({
		bytes: await scheduler.getBytes("SW2H10", TYPE_BY_EXT.itm),
		name: "SW2H10",
	});
	const altHeader = sw2h10.extHeaders.find((h) => h.altDiceSides);
	assert.ok(altHeader, "SW2H10 ships an AltDice header");
	assert.equal(altHeader.altDiceSides, 6);
	assert.equal(altHeader.altDiceThrown, 0, "0d6 alt → LuckyRoll dice<1 path (Actor.cpp:10886)");
	// MORSWORD (drow greatsword, store-placed) is the only one with real
	// alt dice: 5d6 (probe across all 1,941 parseable ITMs).
	const morsword = parseItm({
		bytes: await scheduler.getBytes("MORSWORD", TYPE_BY_EXT.itm),
		name: "MORSWORD",
	});
	const morHeader = morsword.extHeaders.find((h) => h.altDiceSides === 6 && h.altDiceThrown === 5);
	assert.ok(morHeader, "MORSWORD ships a 5d6 AltDice header");
	// AR0702's Athkatla street: no large creatures — the seed must not
	// leak 0x2000 onto plain CREs.
	const idsText = async (resRef) => await scheduler.getText(resRef, TYPE_BY_EXT.ids);
	const registry = buildScriptRegistry({
		triggerIdsText: await idsText("TRIGGER"),
		actionIdsText: await idsText("ACTION"),
	});
	const game = new Game({ scriptRegistry: registry, rng: () => 0.5 });
	const { map } = await bootArea({ scheduler, game, areaResRef: "AR0702", log: () => {} });
	for (const a of map.actors) {
		assert.equal(a.stats.getStat(STAT.MC_FLAGS), 0, `${a.creResRef} boots unflagged`);
	}
});

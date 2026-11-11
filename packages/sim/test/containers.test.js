// Container/pile mount + random treasure + interaction law tests. Synthetic
// tables pin the resolution law (Interface.cpp:3158/3190/3407) and the
// TileMap hit-test (TileMap.cpp:175–197) exactly; the GRB_TEST_DATA block
// boots AR0602 and proves the ARE ITEM blocks become real, resolved
// inventories (AREImporter.cpp:790).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { createGameSources, TYPE_BY_EXT } from "@grb/core";
import { nodeCompression } from "@grb/platform-node/compression";
import { NodeFilesystem } from "@grb/platform-node/filesystem";

import {
	availableActions,
	bootArea,
	containerAt,
	createRng,
	defaultActionFor,
	EA,
	Game,
	GroundContainer,
	IE_CONTAINER_PILE,
	INTERACT_RANGE_PX,
	inBBox,
	inInteractRange,
	pointInPolygon,
	RandomTreasure,
} from "../src/index.js";

const ENABLED = process.env.GRB_TEST_DATA === "1";
const skip = ENABLED ? false : "set GRB_TEST_DATA=1 to check against BG2 demo data";

/**
 * Minimal Table2da-shaped object: (column names, [rowName, ...fields][]).
 * RNDTREAS-shaped family tables have no row-name column (keys are generated
 * from the randitem row prefix), so they use anonymous rows.
 */
class FakeTable {
	constructor(columns, rows, { anonymous = false } = {}) {
		this.columns = columns;
		this.rowNames = anonymous ? rows.map((_, i) => String(i)) : rows.map((r) => r[0]);
		this.rows = anonymous ? rows.map((r) => r.slice()) : rows.map((r) => r.slice(1));
	}
	get rowCount() {
		return this.rows.length;
	}
	getRowByIndex(i) {
		return this.rows[i];
	}
}

function fakeLoader(tables) {
	return {
		async load(name) {
			const t = tables[name.toUpperCase()];
			return t ?? null;
		},
	};
}

/** randitem-shaped: GOLD row, one family table "TRE" → rndtre.2da. */
function randitemTables(treRows) {
	return {
		RANDITEM: new FakeTable(
			["0"],
			[
				["GOLD", "MISC07"],
				["RND", "1"],
				["TRE", "rndtre"],
			],
		),
		RNDTRE: new FakeTable(["1", "2"], treRows, { anonymous: true }),
	};
}

function makeTreasure(tables, { rng = () => 0, hasItem = async () => true } = {}) {
	const rt = new RandomTreasure({ tableLoader: fakeLoader(tables), rng, hasItem });
	return rt;
}

const item = (resref, usages = [0, 0, 0]) => ({ resref, expired: 0, usages, flags: 0 });

test("random treasure: numbers-only entry becomes the gold item (Interface.cpp:3451)", async () => {
	const rt = makeTreasure(randitemTables([["004", "1"]]));
	assert.ok(await rt.load());
	const out = await rt.resolve(item("TRE01"));
	assert.equal(out.resref, "MISC07"); // randitem [0][0]
	assert.equal(out.usages[0], 4); // the number is the gold amount
	assert.notEqual(out.usages[1], 4); // other charges untouched
});

test("random treasure: *N suffix makes a stack with random count (Interface.cpp:3457)", async () => {
	const rt = makeTreasure(randitemTables([["BULL03*3"]]), { rng: () => 0.5 });
	await rt.load();
	const out = await rt.resolve(item("TRE01"));
	assert.equal(out.resref, "BULL03");
	assert.equal(out.usages[0], 1 + Math.floor(0.5 * 3)); // RAND(1,3)
});

test("random treasure: table-key references recurse through the loop (Interface.cpp:3413)", async () => {
	// TRE01 → TRE02 (a row of the same table) → concrete MISC01.
	const rt = makeTreasure(randitemTables([["TRE02"], ["MISC01"]]));
	await rt.load();
	const out = await rt.resolve(item("TRE01"));
	assert.equal(out.resref, "MISC01");
});

test("random treasure: no_drop and missing ITMs are dropped (Interface.cpp:3453/3420)", async () => {
	const tables = randitemTables([["no_drop"], ["MISSING"]]);
	const rt = makeTreasure(tables, { hasItem: async (r) => r !== "MISSING" });
	await rt.load();
	assert.equal(await rt.resolve(item("TRE01")), null);
	assert.equal(await rt.resolve(item("TRE02")), null); // hasItem → false
});

test("random treasure: a missing ITM logs GemRB's verbatim bad-entry line (Interface.cpp:3427)", async () => {
	// The disc proof: the web Game Log of a fresh AR0602 game logged
	// `Nonexistent random item (bad table entry) detected: RNDMAG03` — a
	// demo RNDMAGIC row whose RNDMAG03 entry is truncated on the disc.
	// GemRB logs at ERROR (Interface.cpp:3427), which is how area-boot
	// wires the log callback (area-boot.js, "random-treasure" emit).
	const logged = [];
	const rt = new RandomTreasure({
		tableLoader: fakeLoader(randitemTables([["MISSING"]])),
		rng: () => 0,
		hasItem: async () => false,
		log: (msg) => logged.push(msg),
	});
	await rt.load();
	assert.equal(await rt.resolve(item("TRE01")), null);
	assert.deepEqual(logged, ["Nonexistent random item (bad table entry) detected: MISSING"]);
});

test("random treasure: plain resrefs pass through untouched when the ITM exists", async () => {
	const rt = makeTreasure(randitemTables([["MISC16"]]));
	await rt.load();
	const out = await rt.resolve(item("AMUL01")); // not a table row at all
	assert.equal(out.resref, "AMUL01");
	const stack = await rt.resolve(item("TRE01", [0, 7, 0]));
	assert.equal(stack.resref, "MISC16");
	assert.equal(stack.usages[1], 7); // resolve() copies charges, never mutates the source
});

test("random treasure: no randitem.2da → everything stays concrete", async () => {
	const rt = makeTreasure({});
	assert.equal(await rt.load(), false);
	const out = await rt.resolve(item("RNDTRE01"));
	assert.equal(out.resref, "RNDTRE01"); // unresolved but returned (no tables = library mode, Interface.cpp:3410)
});

test("random treasure: runaway table references hit the 10-loop guard (Interface.cpp:3470)", async () => {
	const rt = makeTreasure(randitemTables([["TRE01"]])); // self-reference
	await rt.load();
	assert.equal(await rt.resolve(item("TRE01")), null);
});

test("random treasure: weightOdds needs an odd row with label 2 (Interface.h:135)", async () => {
	// label 1 ("1") → plain 1dN roll; label 2 ("2") with odd count → 2d pick.
	const plain = new RandomTreasure({
		tableLoader: fakeLoader(randitemTables([["A", "B", "C"]])),
		rng: () => 0.999,
	});
	await plain.load();
	assert.equal(plain.rtRows.get("TRE01").weightOdds, false);
	// rng 0.999 → 1d3 picks the last entry
	const out = await plain.resolve(item("TRE01"));
	assert.equal(out.resref, "C");
	const weighted = randitemTables([["A", "B", "C"]]);
	weighted.RNDTRE.columns = ["2", "1"]; // label 2, row count 3 (odd)
	const w = new RandomTreasure({ tableLoader: fakeLoader(weighted), rng: () => 0 });
	await w.load();
	assert.equal(w.rtRows.get("TRE01").weightOdds, true);
	assert.equal((await w.resolve(item("TRE01"))).resref, "A"); // 2d2 with rng 0 → idx 0
});

test("point-in-polygon: even-odd law on a square", () => {
	const square = [
		{ x: 0, y: 0 },
		{ x: 10, y: 0 },
		{ x: 10, y: 10 },
		{ x: 0, y: 10 },
	];
	assert.ok(pointInPolygon({ x: 5, y: 5 }, square));
	assert.ok(!pointInPolygon({ x: 15, y: 5 }, square));
	assert.ok(!pointInPolygon({ x: 5, y: 5 }, null));
});

test("inBBox: half-open interval, GemRB Rect law", () => {
	const bbox = { x: 100, y: 100, w: 16, h: 12 };
	assert.ok(inBBox({ x: 100, y: 100 }, bbox));
	assert.ok(inBBox({ x: 115, y: 111 }, bbox));
	assert.ok(!inBBox({ x: 116, y: 100 }, bbox)); // max edge exclusive
	assert.ok(!inBBox({ x: 99, y: 105 }, bbox));
});

function block(over) {
	return {
		name: "x",
		pos: { x: 0, y: 0 },
		type: IE_CONTAINER_PILE,
		flags: 0,
		lockDifficulty: 0,
		trapDetectionDifficulty: 0,
		trapRemovalDifficulty: 0,
		trapped: 0,
		trapDetected: 0,
		launchPos: { x: 0, y: 0 },
		bbox: { x: 0, y: 0, w: 16, h: 12 },
		itemIndex: 0,
		itemCount: 0,
		script: "",
		firstIndex: -1,
		vertexCount: 0,
		triggerRange: 0,
		polygon: null,
		keyResRef: "",
		openFailureText: 4294967295,
		...over,
	};
}

test("containerAt: empty piles invisible with type -1, found when looking for piles (TileMap.cpp:186)", () => {
	const pile = new GroundContainer({ block: block({ name: "pile" }), items: [] });
	assert.equal(containerAt([pile], { x: 5, y: 5 }), null);
	assert.equal(containerAt([pile], { x: 5, y: 5 }, -1), null);
	assert.equal(containerAt([pile], { x: 5, y: 5 }, IE_CONTAINER_PILE), pile);
	pile.items.push(item("MISC07"));
	assert.equal(containerAt([pile], { x: 5, y: 5 }), pile);
});

test("containerAt: insertion order wins and outlined containers hit by polygon (TileMap.cpp:177)", () => {
	const poly = [
		{ x: 0, y: 0 },
		{ x: 40, y: 0 },
		{ x: 40, y: 40 },
		{ x: 0, y: 40 },
	];
	const first = new GroundContainer({
		block: block({ name: "first", type: 11, polygon: poly, bbox: { x: 0, y: 0, w: 40, h: 40 } }),
		items: [item("MISC01")],
	});
	const second = new GroundContainer({
		block: block({ name: "second", type: 11, polygon: poly, bbox: { x: 0, y: 0, w: 40, h: 40 } }),
		items: [item("MISC02")],
	});
	assert.equal(containerAt([first, second], { x: 20, y: 20 }), first);
	assert.equal(containerAt([second, first], { x: 20, y: 20 }), second);
	assert.equal(containerAt([first], { x: 45, y: 20 }), null);
	// exact type filter: a barrel is not a pile
	assert.equal(containerAt([first], { x: 20, y: 20 }, IE_CONTAINER_PILE), null);
});

test("GroundContainer: lock/disable flags (Container.h, GameControl.cpp:1999)", () => {
	const c = new GroundContainer({
		block: block({ flags: 1, trapped: 1, trapDetected: 0 }),
		items: [],
	});
	assert.ok(c.locked);
	assert.ok(!c.disabled);
	c.flags = 128;
	assert.ok(c.disabled);
});

const pc = (skills = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0]) => ({
	name: "PC",
	allegiance: EA.PC,
	cre: { skills },
});

const npc = (ea, dialogResRef = "IMOEN2", name = "Imoen") => ({
	name,
	allegiance: ea,
	dialogResRef,
});

test("availableActions: neutral talkable gets talk+steal, not attack (GameControl.cpp:1462)", () => {
	const acts = availableActions({
		actor: pc([0, 0, 0, 0, 0, 0, 50, 0, 0, 0]),
		target: { kind: "actor", actor: npc(EA.NEUTRAL) },
	});
	const ids = Object.fromEntries(acts.map((a) => [a.id, a]));
	assert.ok(ids.talk.enabled);
	assert.equal(ids.attack, undefined);
	assert.ok(ids.steal.enabled); // pickpocket 50, victim EA 128 ≤ EVILCUTOFF
});

test("availableActions: hostiles get attack only, steal refused past the cutoff (GameControl.cpp:1435, Actions.cpp:4692)", () => {
	const target = { kind: "actor", actor: npc(EA.ENEMY, "", "Golem") };
	const acts = availableActions({ actor: pc([0, 0, 0, 0, 0, 0, 50, 0, 0, 0]), target });
	const ids = Object.fromEntries(acts.map((a) => [a.id, a]));
	assert.ok(ids.attack.enabled);
	assert.equal(ids.talk, undefined);
	assert.equal(ids.steal.enabled, false);
	assert.match(ids.steal.reason, /cannot steal/);
	// The law refuses only ABOVE EVILCUTOFF (Actions.cpp:4692) — exactly 200 is still stealable.
	const edge = availableActions({
		actor: pc([0, 0, 0, 0, 0, 0, 50, 0, 0, 0]),
		target: { kind: "actor", actor: npc(EA.EVILCUTOFF, "", "Evil") },
	});
	assert.ok(edge.find((a) => a.id === "steal").enabled);
	// GOODBUTRED is hostile too (EA 28)
	assert.ok(isAttackOnly(28));
});

function isAttackOnly(ea) {
	const acts = availableActions({ actor: pc(), target: { kind: "actor", actor: npc(ea) } });
	return acts.some((a) => a.id === "attack" && a.enabled) && !acts.some((a) => a.id === "talk");
}

test("availableActions: no dialog resref disables talk with a reason", () => {
	const acts = availableActions({
		actor: pc(),
		target: { kind: "actor", actor: npc(EA.NEUTRAL, "") },
	});
	const talk = acts.find((a) => a.id === "talk");
	assert.equal(talk.enabled, false);
	assert.match(talk.reason, /nothing to say/);
});

test("availableActions: locked barrels gate open/picklock/disarm (GameControl.cpp:1826/1993)", () => {
	const locked = new GroundContainer({ block: block({ flags: 1, lockDifficulty: 5 }), items: [] });
	const thief = pc();
	thief.cre.skills[3] = 65; // lockpicking
	let ids = Object.fromEntries(
		availableActions({ actor: thief, target: { kind: "container", container: locked } }).map(
			(a) => [a.id, a],
		),
	);
	assert.equal(ids.open.enabled, false);
	assert.match(ids.open.reason, /locked/);
	assert.ok(ids.lockpick.enabled);
	assert.equal(ids.disarm.enabled, false);
	// trapped but undetected: no remove-traps (TryToPick law)
	locked.trapped = 1;
	ids = Object.fromEntries(
		availableActions({ actor: thief, target: { kind: "container", container: locked } }).map(
			(a) => [a.id, a],
		),
	);
	assert.equal(ids.disarm.enabled, false);
	locked.trapDetected = 1;
	ids = Object.fromEntries(
		availableActions({ actor: thief, target: { kind: "container", container: locked } }).map(
			(a) => [a.id, a],
		),
	);
	assert.ok(ids.disarm.enabled);
	assert.ok(ids.bash.enabled); // Attack mode over a container = BashDoor
	// unskilled actor: lockpick grayed out
	const clerk = pc();
	ids = Object.fromEntries(
		availableActions({ actor: clerk, target: { kind: "container", container: locked } }).map(
			(a) => [a.id, a],
		),
	);
	assert.equal(ids.lockpick.enabled, false);
	assert.match(ids.lockpick.reason, /lockpicking/);
});

test("defaultActionFor: talk/unlock on click, never attack (GameControl.cpp cursor law, documented deviation)", () => {
	assert.equal(
		defaultActionFor(pc(), { kind: "actor", actor: npc(EA.EVILCUTOFF) }),
		null, // walk only — attack is menu-driven
	);
	assert.deepEqual(defaultActionFor(pc(), { kind: "actor", actor: npc(EA.NEUTRAL) }), {
		id: "talk",
	});
	const open = new GroundContainer({ block: block({}), items: [] });
	assert.deepEqual(defaultActionFor(pc(), { kind: "container", container: open }), {
		id: "open",
	});
	const locked = new GroundContainer({ block: block({ flags: 1 }), items: [] });
	assert.deepEqual(defaultActionFor(pc(), { kind: "container", container: locked }), {
		id: "move",
	});
	assert.equal(defaultActionFor(pc(), { kind: "point", pos: { x: 1, y: 2 } }), null);
});

test("inInteractRange: exactly the range still acts", () => {
	const r = INTERACT_RANGE_PX;
	assert.ok(inInteractRange({ x: 0, y: 0 }, { x: r, y: 0 }));
	assert.ok(!inInteractRange({ x: 0, y: 0 }, { x: r + 1, y: 0 }));
});

test("AR0602: ARE containers mount with resolved inventories", { skip }, async () => {
	const gamePath = new URL("../../../_blobs_/bg2-demo/game/", import.meta.url).pathname;
	const { scheduler } = await createGameSources(
		new NodeFilesystem(gamePath),
		{ gamePath },
		{ compression: nodeCompression },
	);
	const game = new Game({ scheduler, rng: createRng(1234) });
	const { map, entities } = await bootArea({ scheduler, game, areaResRef: "AR0602" });

	assert.ok(
		map.containers.length >= 40,
		`expected ~42 ARE containers, got ${map.containers.length}`,
	);
	// Every mounted container is a GroundContainer, not a raw ARE block.
	assert.ok(map.containers.every((c) => c instanceof GroundContainer));
	// Every mounted item resolved to a real ITM (ReadItem nulls are dropped).
	for (const c of map.containers) {
		for (const it of c.items) {
			assert.match(it.resref, /^[A-Z0-9]{2,8}$/);
			assert.ok(!/^RND/.test(it.resref), `${c.name}: random row ${it.resref} must resolve`);
			const bytes = await scheduler.getBytes(it.resref, TYPE_BY_EXT.itm);
			assert.ok(bytes && bytes.length > 0, `resolved item ${it.resref} must exist as ITM`);
		}
	}
	// The raw ARE ITEM blocks include at least one randitem row; it is gone
	// from the resolved inventory but the slot count survived or shrank.
	const rawRandom = (entities.items ?? []).filter((i) => /^RND/.test(i.resref));
	assert.ok(rawRandom.length > 0, "AR0602 census: RNDTRE01 among the ARE items");
	// containerAt finds the outlined barrel at its outline center.
	const barrel = map.containers.find((c) => c.name.includes("Barrel") && c.polygon?.length >= 3);
	assert.ok(barrel, "AR0602 has an outlined barrel with a polygon");
	const center = { x: barrel.bbox.x + barrel.bbox.w / 2, y: barrel.bbox.y + barrel.bbox.h / 2 };
	assert.equal(map.containerAt(center), barrel);
	assert.equal(map.containerAt({ x: -100, y: -100 }), null);
	// Interaction law runs against a real hostile from the map.
	const hostile = map.actors.find((a) => a.allegiance >= EA.EVILCUTOFF);
	if (hostile) {
		const acts = availableActions({ actor: pc(), target: { kind: "actor", actor: hostile } });
		assert.ok(acts.some((a) => a.id === "attack" && a.enabled));
	}
});

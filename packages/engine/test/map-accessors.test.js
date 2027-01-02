// SPDX-License-Identifier: GPL-2.0-or-later
// Map's small list accessors and sparkle/VVC queries (Map.cpp:244–251,
// 720–726, 777–918, 1588–1600, 2210–2220, 2503–2557, 3315–3328).

import assert from "node:assert/strict";
import test from "node:test";
import { PluginMgr } from "@gemrb-js/formats/core/PluginMgr.js";
import { Point } from "@gemrb-js/formats/core/Region.js";
import { AreaMap } from "../src/core/Map.js";
import { P_EMPTY, P_FADE } from "../src/core/Particles.js";
import { IE_CONTAINER_PILE } from "../src/core/Scriptable/Container.js";

/** A bare map: the accessors only read the fields they are given. */
const bareMap = (fields = {}, services = {}) =>
	Object.assign(Object.create(AreaMap.prototype), { services, ...fields });

test("FadeSparkle fades or empties only the first matching particle (Map.cpp:3308–3321)", () => {
	const particle = (x) => ({
		phase: -1,
		matchPos: (p) => p.x === x,
		setPhase(v) {
			this.phase = v;
		},
	});
	const particles = [particle(1), particle(2), particle(2)];
	const map = bareMap({ particles });
	map.fadeSparkle(new Point(2, 0), false);
	assert.deepEqual(
		particles.map((p) => p.phase),
		[-1, P_FADE, -1],
	);
	map.fadeSparkle(new Point(1, 0), true);
	assert.equal(particles[0].phase, P_EMPTY);
});

test("GetNextPile skips non-pile containers and advances the index (Map.cpp:759–770)", () => {
	const containers = [
		{ containerType: 1 },
		{ containerType: IE_CONTAINER_PILE },
		{ containerType: 2 },
	];
	const map = bareMap({ tileMap: { getContainers: () => containers } });
	const first = map.getNextPile(0);
	assert.equal(first.pile, containers[1]);
	assert.equal(first.index, 2);
	assert.equal(map.getNextPile(first.index).pile, null);
});

test("GetNextTrap / GetTrapCount count dormant traps; flags 1 finds AOE clouds (Map.cpp:856–889)", () => {
	const pro = (waiting, Extension = null) => ({ isWaitingForTrigger: () => waiting, Extension });
	const projectiles = [pro(true), pro(false, {}), pro(false), pro(true)];
	const map = bareMap({ projectiles });
	assert.equal(map.getTrapCount(0), 2);
	const aoe = map.getNextTrap(0, 1);
	assert.equal(aoe.trap, projectiles[1]);
	assert.equal(aoe.iter, 2);
});

test("AddAnimation and AddVVCell keep height / y order (Map.cpp:1570–1582,2525–2529)", () => {
	const map = bareMap({ animations: [], vvcCells: [] });
	for (const h of [5, 1, 3]) map.addAnimation({ Name: `A${h}`, getHeight: () => h });
	assert.deepEqual(
		map.animations.map((a) => a.Name),
		["A1", "A3", "A5"],
	);
	assert.equal(map.getAnimation("A3"), map.animations[1]);
	assert.equal(map.getAnimation("NONE"), null);
	// capitals do not count in an ieVariable: BG2:EE's AR4000 has AMB_HEAD1L, its script says AMB_Head1L (ANIMNAME-1)
	assert.equal(map.getAnimation("a3"), map.animations[1]);
	assert.equal(map.getAnimation(""), null, "no name asks for nothing");
	for (const y of [20, 10, 15]) map.addVVCell({ Pos: new Point(0, y), ResName: `V${y}` });
	assert.deepEqual(
		map.vvcCells.map((v) => v.Pos.y),
		[10, 15, 20],
	);
});

test("HasVVCCell returns the longest remaining duration at a point (Map.cpp:2496–2516)", () => {
	const sca = (duration, frame) => ({
		getSequenceDuration: () => duration,
		getCurrentFrame: () => frame,
	});
	const here = new Point(5, 5);
	const vvcCells = [
		{ Pos: here, ResName: "SPARK", getSingleObject: () => sca(30, 10) },
		{ Pos: here, ResName: "SPARK", getSingleObject: () => sca(50, 5) },
		{ Pos: new Point(9, 9), ResName: "SPARK", getSingleObject: () => sca(99, 0) },
		{ Pos: here, ResName: "OTHER", getSingleObject: () => null },
	];
	const map = bareMap({ vvcCells });
	assert.equal(map.hasVVCCell("SPARK", here), 45);
	assert.equal(map.hasVVCCell("OTHER", here), 1, "a multi-object VEF counts as present");
	assert.equal(map.hasVVCCell("SPARK", new Point(-1, -1)), 99, "an invalid point matches anywhere");
	assert.equal(map.hasVVCCell("NONE", here), 0);
});

test("SpawnsAlive only counts living, scheduled spawned actors (Map.cpp:2201–2211)", () => {
	const actor = (valid, Spawned) => ({ validTarget: () => valid, Spawned });
	assert.equal(bareMap({ actors: [actor(false, true), actor(true, false)] }).spawnsAlive(), false);
	assert.equal(bareMap({ actors: [actor(true, true)] }).spawnsAlive(), true);
});

test("GetReverbProperties falls back to the generic preset (Map.cpp:244–251)", () => {
	assert.deepEqual(bareMap().getReverbProperties(), { type: 0, enabled: true });
	const properties = { type: 7, enabled: false };
	assert.equal(bareMap({ reverb: { properties } }).getReverbProperties(), properties);
});

test("AdjustPositionNavmap snaps through the searchmap tile centre (Map.cpp:2666–2671)", () => {
	const seen = [];
	const map = bareMap();
	map.adjustPosition = (smpt) => {
		seen.push([smpt.x, smpt.y]);
		smpt.x += 1; // a free tile one step east
	};
	const goal = new Point(37, 25);
	assert.equal(map.adjustPositionNavmap(goal), goal, "goal is updated in place");
	assert.deepEqual(seen, [[2, 2]]);
	assert.deepEqual([goal.x, goal.y], [3 * 16 + 8, 2 * 12 + 6]);
	map.adjustPositionNavmap(new Point(-5, -5));
	assert.deepEqual(seen[1], [0, 0], "C++ division truncates toward zero");
});

test("HandleAutopauseForVisible ORs IF_TRIGGER_AP into the flags (Map.cpp:1686–1698)", async () => {
	const { IF, Scriptable } = await import("../src/core/Scriptable/Scriptable.js");
	const { IE } = await import("@gemrb-js/formats/includes/ie_stats.js");
	const pauses = [];
	const map = bareMap({}, { autopause: (why, who) => pauses.push(who), hasFeature: () => false });
	const enemy = Object.assign(Object.create(Scriptable.prototype), {
		InternalFlags: IF.ACTIVE,
		Modified: { [IE.IE_EA]: 255 },
	});
	assert.equal(map.handleAutopauseForVisible(enemy, true), true);
	assert.equal(enemy.InternalFlags, IF.ACTIVE | IF.TRIGGER_AP, "other flags survive");
	assert.deepEqual(pauses, [enemy]);
	map.handleAutopauseForVisible(enemy, true);
	assert.equal(pauses.length, 1, "already triggered: no second pause");
	enemy.Modified[IE.IE_EA] = 128; // neutral
	assert.equal(map.handleAutopauseForVisible(enemy, true), false);
});

test("SetInternalFlag keeps the flags on an unknown BitOp (globals.h:228–250)", async () => {
	const { Scriptable } = await import("../src/core/Scriptable/Scriptable.js");
	const s = Object.assign(Object.create(Scriptable.prototype), { InternalFlags: 5 });
	s.setInternalFlag(2);
	assert.equal(s.InternalFlags, 5);
});

test("ResolveTerrainSound picks the material column of a case-insensitive group (Map.cpp:630–658)", () => {
	const rows = ["PASSABLE", "SOUND", "OTHER"];
	const terrain = {
		getRowIndex: (name) => rows.indexOf(name),
		getRowName: (r) => rows[r],
		queryField: (r, c) => `${rows[r]}_${c}`,
	};
	const seen = [];
	const map = bareMap(
		{ tileProps: { queryMaterial: (sp) => (seen.push([sp.x, sp.y]), 3) } },
		{ gameData: { loadTable: () => terrain } },
	);
	assert.equal(map.resolveTerrainSound("sound", new Point(40, 30)), "SOUND_3");
	assert.deepEqual(seen, [[2, 2]], "queried at the searchmap point");
	assert.equal(map.resolveTerrainSound("OTHER", new Point(0, 0)), "");
});

test("PurgeArea keeps critical pile items and drops emptied piles' stencils (Map.cpp:2028–2073)", async () => {
	const { IE_INV_ITEM } = await import("../src/core/Inventory.js");
	const slots = [{ Flags: IE_INV_ITEM.CRITICAL }, { Flags: 0 }];
	const pile = {
		containerType: IE_CONTAINER_PILE,
		inventory: {
			getSlotCount: () => slots.length,
			getSlotItem: (i) => slots[i],
			removeItem: (i) => slots.splice(i, 1)[0],
		},
	};
	const stencils = new Map([[pile, ["stencil"]]]);
	const freed = [];
	const map = bareMap(
		{
			actors: [],
			InternalFlags: 0,
			objectStencils: stencils,
			videoDriver: () => ({ destroyBuffer: (b) => freed.push(b) }),
			tileMap: { getContainers: () => [pile], cleanupContainer: () => false },
		},
		{ game: { gameTime: 0 } },
	);
	map.purgeArea(true);
	assert.deepEqual(slots, [{ Flags: IE_INV_ITEM.CRITICAL }]);
	assert.deepEqual(freed, ["stencil"], "given back to the driver (Video.cpp:76–78)");
	assert.equal(stencils.size, 0, "upstream erases the stencil of every container visited");
});

test("Sparkle builds a Particles system ordered by height (Map.cpp:3323–3373)", async () => {
	const { SPARKLE_PUFF, SPARKLE_SHOWER } = await import("../src/core/Map.js");
	const { SP_PATH, SP_SPAWN, SP_TYPE, P_GROW } = await import("../src/core/Particles.js");
	const made = [];
	const map = bareMap(
		{ particles: [] },
		{
			game: { gameTime: 1000 },
			createCharAnimations: (id, armour) => (made.push([id, armour]), {}),
		},
	);
	map.sparkle(50, 8, SPARKLE_SHOWER, new Point(100, 200));
	map.sparkle(50, 12, SPARKLE_PUFF | 0x10000, new Point(100, 100), 0x1234, 10);
	const [puff, shower] = map.particles;
	assert.deepEqual(
		[shower.type, shower.path, shower.spawn_type, shower.timetolive],
		[SP_TYPE.POINT, SP_PATH.FALL, SP_SPAWN.FULL, 50],
	);
	assert.deepEqual([shower.pos.x, shower.pos.y, shower.pos.w, shower.pos.h], [80, 170, 40, 30]);
	assert.equal(shower.phase, P_GROW);
	assert.deepEqual(
		[puff.type, puff.path, puff.timetolive, puff.colorIdx],
		[SP_TYPE.BITMAP, SP_PATH.FOUNT, 1010, 12],
		"the high type word is ignored; ttl is GameTime + Zpos",
	);
	assert.deepEqual(made, [[0x1234, 0]], "SetBitmap builds CharAnimations(FragAnimID, 0)");
	assert.equal(puff.owner, map);
});

test("GetNextActor walks Display then RunScripts, newest first, then null (Map.cpp:772–791)", () => {
	const map = bareMap({ runQueue: ["r0", "r1"], displayQueue: ["d0"] });
	// DrawMap starts at q = Display with index = its size (Map.cpp:1009–1011)
	let cur = { q: 1, index: 1 };
	const seen = [];
	for (;;) {
		cur = map.getNextActor(cur.q, cur.index);
		if (!cur.actor) break;
		seen.push(cur.actor);
	}
	assert.deepEqual(seen, ["d0", "r1", "r0"]);
	assert.equal(cur.q, -1, "RunScripts exhaustion steps q below zero");
	assert.equal(map.getNextActor(cur.q, cur.index).actor, null, "q = -1 stays exhausted");
	// an empty Display queue falls straight through to RunScripts
	const empty = bareMap({ runQueue: ["r0"], displayQueue: [] });
	assert.equal(empty.getNextActor(1, 0).actor, "r0");
});

test("WallsIntersectingRegion buckets by 640x480 groups and splits by PointBehind (Map.cpp:1220–1270)", async () => {
	const { Region } = await import("@gemrb-js/formats/core/Region.js");
	const wall = (name, x, y, { disabled = false, behind = false } = {}) => ({
		name,
		wallFlag: disabled ? 0x80 : 0,
		BBox: new Region(x, y, 20, 20),
		pointBehind: () => behind,
	});
	const a = wall("a", 100, 100, { behind: true });
	const b = wall("b", 120, 100);
	const off = wall("off", 400, 400); // same group, outside the query region
	const dis = wall("dis", 110, 110, { disabled: true });
	const far = wall("far", 700, 100); // group (1,0)
	// 2x1 groups: XCellCount*64 = 1280 → pitch 2; YCellCount*64 = 448 → 1 row
	const map = bareMap({
		tileMap: { XCellCount: 20, YCellCount: 7 },
		wallGroups: [[a, b, off, dis], [far]],
	});
	const names = (set) => [set.first.map((w) => w.name), set.second.map((w) => w.name)];
	const r = new Region(90, 90, 100, 100);
	assert.deepEqual(names(map.wallsIntersectingRegion(r, false, null)), [["a", "b"], []]);
	assert.deepEqual(names(map.wallsIntersectingRegion(r, true, null)), [["a", "b", "dis"], []]);
	assert.deepEqual(names(map.wallsIntersectingRegion(r, false, { x: 1, y: 1 })), [["a"], ["b"]]);
	// a negative origin clips to 0 and still reaches the first group
	assert.deepEqual(names(map.wallsIntersectingRegion(new Region(-50, -50, 200, 200), false)), [
		["a", "b"],
		[],
	]);
	// a fully off-map negative region finds nothing
	assert.deepEqual(names(map.wallsIntersectingRegion(new Region(-900, 0, 100, 100), false)), [
		[],
		[],
	]);
	// the query region spans into group (1,0)
	assert.deepEqual(names(map.wallsIntersectingRegion(new Region(600, 90, 200, 50), false))[0], [
		"far",
	]);
	// the caller's region is not mutated by the clip
	const neg = new Region(-10, 0, 50, 50);
	map.wallsIntersectingRegion(neg, false);
	assert.equal(neg.x, -10);
});

test("PlayAreaSong: day/night -2, -1 continuation, process-wide silence, battle counter (Map.cpp:2213–2272)", async () => {
	const { GFFlags } = await import("@gemrb-js/formats/core/globals.js");
	const calls = [];
	const playlists = { 0: "*", 5: "DAYSONG", 6: "NIGHTSNG", 7: "BATTLE", 8: "*", 9: "BAD" };
	const musicMgr = {
		current: "",
		end: () => calls.push("end"),
		isCurrentPlayList(p) {
			return p === this.current;
		},
		switchPlayList(p, hard) {
			calls.push(["switch", p, hard]);
			if (p === "BAD") return -1;
			this.current = p;
			return 0;
		},
	};
	let day = 1;
	const game = { combatCounter: 0, lastMasterArea: "MASTER", getMap: () => master };
	const master = { SongList: [5, 6, 0, 7] };
	const services = (extra = {}) => ({
		musicMgr,
		getMusicPlaylist: (i) => playlists[i] ?? "*",
		disableMusicPlaylist: (i) => calls.push(["disable", i]),
		hasFeature: (f) => f === GFFlags.HAS_CONTINUATION,
		timeOfDay: () => day,
		game,
		...extra,
	});
	const area = (name, SongList, masterArea = false) =>
		bareMap({ SongList, masterArea, getScriptName: () => name }, services());

	// -2 → TimeOfDay(DAY) picks Day (0) or Night (1) (:2237–2243)
	const sub = area("SUBAREA1", [0xfffffffe, 6, 0, 7]);
	sub.playAreaSong(0);
	assert.deepEqual(calls.pop(), ["switch", "DAYSONG", false]);
	day = 0;
	sub.playAreaSong(0xffff);
	assert.deepEqual(calls.pop(), ["switch", "NIGHTSNG", false]);
	// restart=false keeps the current playlist (:2269)
	sub.playAreaSong(1, false);
	assert.equal(calls.length, 0);

	// -1-style star playlist in a non-master subarea continues the master's song (:2253–2261)
	day = 1;
	const cont = area("SUBAREA2", [8, 8, 8, 8]);
	cont.playAreaSong(3, true, true);
	assert.deepEqual(calls.pop(), ["switch", "BATTLE", true]);
	assert.equal(game.combatCounter, 150, "Battle arms CombatCounter (:2277–2279)");

	// an unresolvable continuation goes silent, remembered across map instances (:2229–2234)
	master.SongList = [8, 8, 8, 8];
	area("SILENT01", [8, 8, 8, 8]).playAreaSong(0);
	assert.equal(calls.pop(), "end");
	area("SILENT01", [5, 5, 5, 5]).playAreaSong(0);
	assert.equal(calls.pop(), "end", "a fresh map of the same area stays silent");
	PluginMgr.Get().runCleanup(); // the next game may have an area of that name (NEXTGAME-1)
	area("SILENT01", [5, 5, 5, 5]).playAreaSong(0);
	assert.notEqual(calls.pop(), "end");

	// a playlist that fails to load is disabled (:2270–2275)
	area("FAULTY01", [9, 9, 9, 9], true).playAreaSong(0);
	assert.deepEqual(calls.splice(0), [
		["switch", "BAD", false],
		["disable", 9],
	]);
});

test("SetAmbients/SetupAmbients/SetBackground/SetTileMapProps (Map.cpp:239–242,2740–2761,3477–3483)", () => {
	const calls = [];
	const ambientMgr = {
		removeAmbients: (a) => calls.push(["remove", a]),
		reset: () => calls.push(["reset"]),
		setAmbients: (a) => calls.push(["set", a]),
	};
	const map = bareMap(
		{ ambients: ["old"], AreaType: 4, WEDResRef: "AR0602" },
		{
			ambientMgr,
			createMapReverb: (type, idOrRef) => ({ type, idOrRef }),
			getImageMgr: (ref) => (ref === "BGMOS" ? { getSprite2D: () => "sprite" } : null),
		},
	);
	map.setAmbients(["a1"], 3);
	assert.deepEqual(calls.splice(0), [["remove", ["old"]]]);
	assert.deepEqual([map.ambients, map.reverbID, map.reverb], [["a1"], 3, { type: 4, idOrRef: 3 }]);
	// EFX_PROFILE_REVERB_INVALID (0xFF, MapReverb.h:9) builds the reverb from the WED ref (:2758–2760)
	map.setAmbients(["a2"]);
	assert.equal(map.reverbID, 0xff);
	assert.deepEqual(map.reverb, { type: 4, idOrRef: "AR0602" });
	calls.length = 0;
	map.setupAmbients();
	assert.deepEqual(calls, [["reset"], ["set", ["a2"]]]);

	map.setBackground("BGMOS", 40);
	assert.deepEqual([map.Background, map.BgDuration], ["sprite", 40]);
	map.setBackground("NOPE", 5);
	assert.deepEqual([map.Background, map.BgDuration], [null, 5]);

	const props = { tag: "props" };
	map.setTileMapProps(props);
	assert.equal(map.tileProps, props);
});

test("DrawPortal keeps one EF03TPR3 VVC alive at an enabled portal (Map.cpp:401–422)", () => {
	const made = [];
	const mkSca = (ref) => {
		const sca = {
			ResName: ref,
			Pos: new Point(0, 0),
			ZOffset: -1,
			frame: 0,
			flags: [],
			getSequenceDuration: () => 30,
			getCurrentFrame() {
				return this.frame;
			},
			setBlend() {
				this.flags.push("blend");
			},
			playOnce() {
				this.flags.push("once");
			},
			setPos(p) {
				this.Pos = p;
			},
		};
		made.push([ref, sca]);
		return sca;
	};
	const map = bareMap(
		{ vvcCells: [] },
		{ gameData: { getScriptedAnimation: (ref, dh) => (dh === false ? mkSca(ref) : null) } },
	);
	const ip = { Pos: new Point(100, 50) };

	map.drawPortal(ip, 0);
	assert.equal(map.vvcCells.length, 0, "a disabled portal adds nothing (:408–421)");

	map.drawPortal(ip, 1);
	assert.equal(map.vvcCells.length, 1);
	const [ref, first] = made[0];
	assert.equal(ref, "EF03TPR3");
	assert.deepEqual(first.flags, ["blend", "once"]);
	assert.equal(first.Pos, ip.Pos, "exact position, so HasVVCCell finds it (:414–415)");
	assert.equal(first.ZOffset, 0, "ZOffset = remaining time of existing cells (:417)");

	// 30 ticks left > portalTime 15: no new cell (:409)
	map.drawPortal(ip, 1);
	assert.equal(map.vvcCells.length, 1);
	// at 15 remaining (frame 15) a fresh cell is queued with ZOffset 15
	first.frame = 15;
	map.drawPortal(ip, 1);
	assert.equal(map.vvcCells.length, 2);
	assert.equal(made[1][1].ZOffset, 15);
});

test("VVC wall stencil lifts only IE_VVC_HEIGHT (0x4) animations, not LIGHTSPOT (0x2) (Map.cpp:1402–1412)", async () => {
	const { Region } = await import("@gemrb-js/formats/core/Region.js");
	const points = [];
	const map = bareMap({});
	map.wallsIntersectingRegion = (_r, _d, p) => {
		points.push(p.y);
		return { first: [], second: [] };
	};
	map.setDrawingStencilForObject = () => {};
	const anim = (flags) => ({
		Pos: new Point(100, 200),
		XOffset: 0,
		YOffset: 0,
		ZOffset: 0,
		SequenceFlags: flags,
		drawingRegion: () => new Region(90, 150, 20, 60),
	});
	const vp = new Region(0, 0, 640, 480);
	map.setDrawingStencilForScriptedAnimation(anim(0x4), vp, 30);
	map.setDrawingStencilForScriptedAnimation(anim(0x2), vp, 30);
	assert.deepEqual(points, [170, 200]);
});

// SPDX-License-Identifier: GPL-2.0-or-later
// Game::DelMap → LoadMap keeps persisted ARE state across an unload.
import assert from "node:assert/strict";
import test from "node:test";
import { extToType } from "@gemrb-js/formats/core/Resources/resource-types.js";
import { GEM_STREAM_START, StreamError } from "@gemrb-js/formats/core/Streams/DataStream.js";
import {
	CacheFileStream,
	CachePath,
	cacheCompressedStream,
	cacheDirectory,
	openCacheFile,
	setCachePath,
} from "@gemrb-js/formats/core/Streams/FileCache.js";
import { MemoryStream } from "@gemrb-js/formats/core/Streams/MemoryStream.js";
import { CachePathImporter } from "@gemrb-js/formats/plugins/DirectoryImporter/DirectoryImporter.js";
import { setZLibCodec } from "@gemrb-js/formats/plugins/ZLibManager/ZLibManager.js";
import { nodeCompression } from "@gemrb-js/platform-node/compression";
import { Game } from "../src/core/Game.js";
import { swapoutArea } from "../src/core/Interface.js";
import { AreaMap } from "../src/core/Map.js";
import { parseAre, parseAreEntities } from "../src/plugins/AREImporter/AREFormat.js";
import { importArea } from "../src/plugins/AREImporter/AREImporter.js";

const mk = (name) => new AreaMap(name, null, {});

test("cache extraction and swapout replace the same case-insensitive file", (t) => {
	cacheDirectory.clear();
	setZLibCodec(nodeCompression);
	t.after(() => {
		cacheDirectory.clear();
		setZLibCodec(null);
	});
	const data = new TextEncoder().encode("original area");
	const packed = nodeCompression.deflateSync(data);
	const input = new MemoryStream("saved", packed);
	assert.ok(cacheCompressedStream(input, "ar0602.are", packed.length, true, data.length));
	const output = new CacheFileStream(`${CachePath}/AR0602.are`);
	output.write(new TextEncoder().encode("updated area"));
	output.close();
	assert.deepEqual(
		[...cacheDirectory.keys()],
		[`${CachePath}/AR0602.are`],
		"one entry, the later writer's case",
	);
	const reopened = openCacheFile(`${CachePath}/ar0602.ARE`);
	assert.equal(new TextDecoder().decode(reopened.read(reopened.size)), "updated area");
	const ignored = new MemoryStream("saved", packed);
	const kept = cacheCompressedStream(ignored, "ar0602.are", packed.length, false, data.length);
	assert.equal(ignored.Pos, packed.length, "existing file skips the compressed stream");
	assert.equal(new TextDecoder().decode(kept.read(kept.size)), "updated area");
	const bad = new MemoryStream("bad", Uint8Array.of(1, 2, 3));
	assert.equal(cacheCompressedStream(bad, "ar0602.are", 3, true), null);
	const stillKept = openCacheFile(`${CachePath.toUpperCase()}/AR0602.ARE`);
	assert.equal(new TextDecoder().decode(stillKept.read(stillKept.size)), "updated area");
});

test("CachePath is the config's value, not a hard-coded folder (InterfaceConfig.h:48)", (t) => {
	cacheDirectory.clear();
	t.after(() => {
		setCachePath("./Cache2"); // the InterfaceConfig.h default, restored for the other tests
		cacheDirectory.clear();
	});
	assert.equal(CachePath, "./Cache2", "the upstream default");
	assert.equal(setCachePath("/tmp/gemcache/"), true);
	assert.equal(CachePath, "/tmp/gemcache", "a trailing separator is dropped");
	const out = new CacheFileStream(`${CachePath}/AR0602.are`);
	out.write(Uint8Array.of(1));
	out.close();
	assert.deepEqual(
		[...cacheDirectory.keys()],
		["/tmp/gemcache/AR0602.are"],
		"entries follow the host's path",
	);
	assert.equal(setCachePath(""), false, "an empty value is refused (rule 12)");
	assert.equal(CachePath, "/tmp/gemcache", "and the previous value stands");
});

test("CacheFileStream preserves FileStream overwrite, length and seek laws", (t) => {
	cacheDirectory.clear();
	t.after(() => cacheDirectory.clear());
	const out = new CacheFileStream(`${CachePath}/rewrite.are`);
	out.write(new TextEncoder().encode("abcdef"));
	assert.equal(out.seek(out.size + 1, GEM_STREAM_START), StreamError, "past EOF is rejected");
	assert.equal(out.seek(0, 99), StreamError, "unknown seek origins are rejected");
	assert.equal(out.seek(2, GEM_STREAM_START), 0);
	out.write(new TextEncoder().encode("XY"));
	const bytes = out.close();
	assert.equal(
		new TextDecoder().decode(bytes),
		"abXYef",
		"close keeps size, not the cursor position",
	);
	assert.equal(out.size, 6);
});

test("an unloaded area is re-imported from ARE bytes and AF_NOSAVE clears the cached state", (t) => {
	t.after(() => cacheDirectory.clear());
	const cache = new CachePathImporter();
	cache.open(CachePath);
	const game = new Game({
		swapOutArea: (map) => swapoutArea(map),
		loadMapResource(name) {
			const stream = cache.getResource(name, extToType("are"));
			if (!stream) return mk(name);
			const bytes = stream.read(stream.size);
			const header = parseAre({ name, bytes });
			return importArea({ name, header, entities: parseAreEntities(bytes, header) });
		},
	});
	const a = game.getMap("AR1000", true);
	a.locals.set("LOOTED", 1);
	game.getMap("AR2000", true);
	assert.equal(game.maps.length, 2);
	// leave AR1000: it is no longer current, so DelMap(forced) unloads it
	const idx = game.findMap("AR1000");
	assert.equal(game.delMap(idx, true), 1);
	assert.equal(game.findMap("AR1000"), -1);
	const again = game.getMap("ar1000", false);
	assert.notEqual(again, a);
	assert.equal(again.locals.get("LOOTED"), 1);
	// ambush-style areas are not saved (Interface.cpp:3747–3752)
	again.AreaFlags |= 1;
	game.delMap(game.findMap("AR1000"), true);
	const fresh = game.getMap("AR1000", false);
	assert.notEqual(fresh, again);
	assert.equal(fresh.locals.get("LOOTED"), 0);
});

test("AddActor(init) marks the area visited for party members (Map.cpp:1731–1753)", async () => {
	const { GFFlags } = await import("@gemrb-js/formats/core/globals.js");
	const { Actor } = await import("../src/core/Scriptable/Actor.js");
	const game = new Game({ hasFeature: (f) => f === GFFlags.AREA_VISITED_VAR });
	const map = new AreaMap("AR0500", null, { game, hasFeature: game.services.hasFeature });
	const pc = new Actor();
	pc.InParty = 1;
	map.addActor(pc, true);
	assert.equal(game.locals.get("AR0500_visited"), 1);
});

test("DelMap unselects non-party actors of the unloaded area and detaches persistents", async () => {
	const { Actor } = await import("../src/core/Scriptable/Actor.js");
	const { IE } = await import("@gemrb-js/formats/includes/ie_stats.js");
	const game = new Game({ loadMapResource: (name) => mk(name) });
	const area = game.getMap("AR1000", true);
	const summon = new Actor();
	summon.setBase(IE.IE_EA, IE.EA_NEUTRAL); // EA <= FAMILIAR counts as extended party (CanFree)
	area.addActor(summon, true);
	game.selected.push(summon);
	const npc = new Actor();
	npc.setBase(IE.IE_EA, IE.EA_NEUTRAL);
	game.addNPC(npc);
	area.addActor(npc, true);
	game.getMap("AR2000", true);
	assert.equal(game.delMap(game.findMap("AR1000"), true), 1);
	assert.deepEqual(game.selected, []);
	assert.equal(npc.getCurrentArea(), null);
	assert.equal(npc.AreaName, "AR1000", "persistent keeps its area name for re-entry");
	assert.equal(area.actors.includes(npc), false);
	assert.equal(
		area.actors.includes(summon),
		true,
		"non-persistent actors stay with the saved area",
	);
});

test("SendDiedTrigger: neighbours get Died() and allies lose morale (Actor.cpp:5539–5561)", async () => {
	const { Actor } = await import("../src/core/Scriptable/Actor.js");
	const { IE } = await import("@gemrb-js/formats/includes/ie_stats.js");
	const { TRIGGER } = await import("../src/core/Scriptable/Scriptable.js");
	const game = new Game({ loadMapResource: (name) => mk(name) });
	const map = game.getMap("AR1000", true);
	const mkActor = (ea, x) => {
		const a = new Actor();
		a.setBase(IE.IE_EA, ea);
		a.setBase(IE.IE_MORALE, 10);
		a.setBase(IE.IE_VISUALRANGE, 30);
		a.setPos({ x, y: 100 }, true);
		map.addActor(a, true);
		a.refreshEffects?.();
		return a;
	};
	const dying = mkActor(IE.EA_ENEMY, 100);
	const friend = mkActor(IE.EA_ENEMY, 120);
	const other = mkActor(IE.EA_PC, 130);
	dying.sendDiedTrigger();
	for (const a of [dying, friend, other])
		assert.ok(
			a.triggers.some((t) => t.triggerID === TRIGGER.died && t.param1 === dying.getGlobalID()),
			"Died() reaches every neighbour, including the dying actor",
		);
	assert.equal(friend.getBase(IE.IE_MORALE), 9, "identical creature: -1 morale");
});

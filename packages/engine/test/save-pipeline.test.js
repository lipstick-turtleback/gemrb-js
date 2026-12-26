// SPDX-License-Identifier: GPL-2.0-or-later
// SaveStore/PutStore, WriteWorldMap/PutWorldMap and CompressSave (Interface.cpp:3847–3950).

import assert from "node:assert/strict";
import test from "node:test";
import { MemoryFilesystem } from "@gemrb-js/formats/core/Resources/memory-fs.js";
import { SaveGameAREExtractor } from "@gemrb-js/formats/core/SaveGameAREExtractor.js";
import {
	CacheFileStream,
	CachePath,
	cacheDirectory,
} from "@gemrb-js/formats/core/Streams/FileCache.js";
import { setPlatformFilesystem } from "@gemrb-js/formats/core/System/VFS.js";
import { WMPAreaEntry, WorldMapArray } from "@gemrb-js/formats/core/WorldMap.js";
import { parseSav, serializeSav } from "@gemrb-js/formats/plugins/SAVImporter/SAVImporter.js";
import { parseSto, putStore } from "@gemrb-js/formats/plugins/STOImporter/STOImporter.js";
import { parseWmp } from "@gemrb-js/formats/plugins/WMPImporter/WMPImporter.js";
import { nodeCompression } from "@gemrb-js/platform-node/compression";
import { GameData } from "../src/core/GameData.js";
import { compressSave, savedExtension, writeWorldMap } from "../src/core/Interface.js";
import { STOItem, Store } from "../src/core/Store.js";

const encode = (text) => new TextEncoder().encode(text);

test("CompressSave writes a new campaign with an empty ARE extractor", (t) => {
	const fs = new MemoryFilesystem();
	setPlatformFilesystem(fs);
	t.after(() => {
		setPlatformFilesystem(null);
		cacheDirectory.clear();
	});
	cacheDirectory.clear();
	fs.makeDirectorySync("slot");
	cacheDirectory.set(`${CachePath}/AR0602.are`, encode("fresh area"));
	assert.equal(
		compressSave("slot", false, {
			gameNameResRef: "BALDUR",
			compression: nodeCompression,
			saveGameAREExtractor: new SaveGameAREExtractor(),
			savedExtension,
		}),
		0,
	);
	const sav = parseSav({ name: "BALDUR.sav", bytes: fs.files.get("slot/baldur.sav").bytes });
	assert.deepEqual(sav.names, ["ar0602.are"]);
	assert.equal(
		new TextDecoder().decode(sav.getBytesSync("ar0602.are", nodeCompression)),
		"fresh area",
	);
});

test("PutStore writes the live store in GemRB's section order", () => {
	const store = Object.assign(new Store(), {
		version: 10,
		Name: "TEMPLE",
		Type: 3,
		StoreName: 1234,
		Flags: 0x23,
		SellMarkup: 150,
		BuyMarkup: 40,
		Capacity: 9,
		unknown: Uint8Array.of(1, 2, 3, 4, 5, 6, 7, 8),
		RumoursTavern: "RUMOR1",
		RumoursTemple: "RUMOR2",
		RoomPrices: [1, 2, 3, 4],
	});
	store.drinks.push({ RumourResRef: "DRINK", DrinkName: 55, Price: 3, Strength: 20 });
	store.cures.push({ CureResRef: "SPPR103", Price: 100 });
	store.purchased_categories.push(9, 10);
	const item = new STOItem();
	Object.assign(item, {
		ItemResRef: "POTN08",
		Usages: [1, 0, 0],
		Flags: 1,
		AmountInStock: 3,
		InfiniteSupply: -1,
	});
	store.items.push(item);
	const bytes = putStore(store);
	const sto = parseSto({ bytes, name: "TEMPLE" });
	assert.equal(sto.version, "STORV1.0");
	assert.deepEqual([sto.type, sto.nameStrRef, sto.flags, sto.capacity], [3, 1234, 0x23, 9]);
	assert.deepEqual([...sto.unknown], [1, 2, 3, 4, 5, 6, 7, 8]);
	assert.deepEqual([sto.rumoursTavern, sto.rumoursTemple], ["RUMOR1", "RUMOR2"]);
	assert.deepEqual(sto.drinks, [{ rumour: "DRINK", nameStrRef: 55, price: 3, strength: 20 }]);
	assert.deepEqual(sto.cures, [{ resref: "SPPR103", price: 100 }]);
	assert.deepEqual(sto.purchasedCategories, [9, 10]);
	assert.equal(sto.saleItems[0].stock, 3);
	assert.equal(sto.saleItems[0].infiniteSupply, -1); // PutStore writes InfiniteSupply >>> 0 = 0xffffffff
	// drinks, cures, categories, then items (CalculateStoredFileSize, STOImporter.cpp:219–255)
	const view = new DataView(bytes.buffer);
	assert.deepEqual(
		[0x4c, 0x70, 0x2c, 0x34].map((at) => view.getUint32(at, true)),
		[156, 176, 188, 196],
	);
	// version 90 (STORV9.0, IWD/IWD2) is a supported layout (r1742 S4-12); an unknown
	// version is still refused rather than written with the wrong header size.
	assert.throws(
		() => putStore(Object.assign(new Store(), { version: 99 })),
		/Cannot write STO version 99/,
	);
});

test("SaveAllStores writes every cached store into CachePath and evicts it", (t) => {
	t.after(() => cacheDirectory.clear());
	cacheDirectory.clear();
	const gd = new GameData({
		loadStore: (ref) => Object.assign(new Store(), { version: 10, Name: ref }),
	});
	gd.getStore("SHOP1");
	gd.getStore("SHOP2");
	gd.saveAllStores();
	assert.equal(gd.stores.size, 0);
	assert.deepEqual([...cacheDirectory.keys()].sort(), [
		`${CachePath}/SHOP1.sto`,
		`${CachePath}/SHOP2.sto`,
	]);
});

function worldMaps(count) {
	const array = new WorldMapArray(count);
	for (let i = 0; i < count; i++) {
		const map = array.getWorldMap(i);
		map.MapResRef = `WMAP${i}`;
		const entry = new WMPAreaEntry();
		entry.AreaName = `AR000${i}`;
		entry.AreaResRef = `AR000${i}`;
		map.addAreaEntry(entry);
	}
	return array;
}

test("WriteWorldMap splits a non-single array into two files, or writes the cache", (t) => {
	const fs = new MemoryFilesystem();
	setPlatformFilesystem(fs);
	t.after(() => {
		setPlatformFilesystem(null);
		cacheDirectory.clear();
	});
	fs.makeDirectorySync("slot");
	assert.equal(
		writeWorldMap("slot", { worldmap: worldMaps(3), worldMapName: ["worldmap", "worldm25"] }),
		0,
	);
	const first = parseWmp({ bytes: fs.files.get("slot/worldmap.wmp").bytes });
	const second = parseWmp({ bytes: fs.files.get("slot/worldm25.wmp").bytes });
	assert.deepEqual(
		first.maps.map((m) => m.mapResRef),
		["WMAP0"],
	);
	assert.deepEqual(
		second.maps.map((m) => m.mapResRef),
		["WMAP1", "WMAP2"],
	);
	assert.equal(second.maps[1].areas[0].areaName, "AR0002");

	// the EEs keep the world map in the SAV, so DoSaveGame writes it into CachePath
	assert.equal(
		writeWorldMap(CachePath, { worldmap: worldMaps(1), worldMapName: ["worldmap", ""] }),
		0,
	);
	assert.equal(parseWmp({ bytes: cacheDirectory.get(`${CachePath}/worldmap.wmp`) }).maps.length, 1);
	assert.equal(writeWorldMap("slot", { worldmap: null, worldMapName: ["worldmap", ""] }), -1);
});

test("CompressSave copies retained AREs first and packs TOH last", async (t) => {
	const fs = new MemoryFilesystem();
	setPlatformFilesystem(fs);
	t.after(() => {
		setPlatformFilesystem(null);
		cacheDirectory.clear();
	});
	cacheDirectory.clear();
	fs.makeDirectorySync("slot");
	cacheDirectory.set(`${CachePath}/AR0602.are`, encode("new area"));
	cacheDirectory.set(`${CachePath}/DEFAULT.TOH`, encode("talk"));
	cacheDirectory.set(`${CachePath}/SHOP.sto`, encode("store"));
	cacheDirectory.set(`${CachePath}/AREA060A.bif`, encode("not saved"));
	const old = new Map([
		["ar0602.are", "old area"],
		["ar0601.are", "kept area"],
		["oldshop.sto", "kept store"],
	]);
	const bytes = await serializeSav(
		[...old].map(([name, text]) => ({ name, bytes: encode(text) })),
		nodeCompression,
	);
	const runningSave = parseSav({ name: "running.sav", bytes });
	const saveGameAREExtractor = runningSave.createAREExtractor();
	saveGameAREExtractor.areLocations.delete("ar0602"); // already visited and rewritten in CachePath
	const gd = new GameData({});
	const compressed = [];
	const services = {
		gameNameResRef: "BALDUR",
		compression: {
			inflateSync: nodeCompression.inflateSync,
			deflateSync(bytes) {
				compressed.push(new TextDecoder().decode(bytes));
				return nodeCompression.deflateSync(bytes);
			},
		},
		runningSave,
		saveGameAREExtractor,
		savedExtension, // canonical Interface law (Interface.cpp:3052–3067)
	};
	assert.equal(compressSave("slot", false, services), 0);
	const sav = parseSav({ name: "BALDUR.sav", bytes: fs.files.get("slot/baldur.sav").bytes });
	// copyRetainedAREs first, then priority 2 (.are/.sto/.wmp), then priority 1 (.tot/.toh)
	assert.deepEqual(sav.names, [
		"ar0601.are",
		"ar0602.are",
		"shop.sto",
		"oldshop.sto",
		"default.toh",
	]);
	const text = (name) => new TextDecoder().decode(sav.getBytesSync(name, nodeCompression));
	assert.equal(text("ar0602.are"), "new area", "the cache replaces the running save");
	assert.equal(text("ar0601.are"), "kept area");
	assert.equal(text("default.toh"), "talk");
	assert.deepEqual(compressed, ["new area", "store", "kept store", "talk"]);
});

test("CompressSave overriding the running save copies ares.blb raw and rebases the extractor (Interface.cpp:3909–3936)", async (t) => {
	const fs = new MemoryFilesystem();
	setPlatformFilesystem(fs);
	t.after(() => {
		setPlatformFilesystem(null);
		cacheDirectory.clear();
	});
	cacheDirectory.clear();
	fs.makeDirectorySync("slot");
	cacheDirectory.set(`${CachePath}/AR0602.are`, encode("new area"));

	const old = new Map([
		["ar0602.are", "old area"],
		["ar0601.are", "kept area"],
	]);
	const bytes = await serializeSav(
		[...old].map(([name, text]) => ({ name, bytes: encode(text) })),
		nodeCompression,
	);
	const runningSave = parseSav({ name: "running.sav", bytes });
	const extractor = runningSave.createAREExtractor();
	extractor.areLocations.delete("ar0602"); // visited: it lives in CachePath now
	// The running save dumps the AREs it retains into CachePath as "ares.blb"
	// (SaveGameAREExtractor.cpp:74–91) before the override compresses; the extractor
	// owns that cache write, no seam injected.
	assert.equal(extractor.createCacheBlob(), 1);
	assert.ok(cacheDirectory.has(`${CachePath}/ares.blb`), "the blob lands in the cache");

	const compressed = [];
	const services = {
		gameNameResRef: "BALDUR",
		compression: {
			inflateSync: nodeCompression.inflateSync,
			deflateSync(data) {
				compressed.push(new TextDecoder().decode(data));
				return nodeCompression.deflateSync(data);
			},
		},
		runningSave,
		saveGameAREExtractor: extractor,
		savedExtension,
	};

	assert.equal(compressSave("slot", true, services), 0);
	const written = fs.files.get("slot/baldur.sav").bytes;
	const sav = parseSav({ name: "BALDUR.sav", bytes: written });
	assert.deepEqual(sav.names, ["ar0602.are", "ar0601.are"]);
	assert.equal(
		new TextDecoder().decode(sav.getBytesSync("ar0601.are", nodeCompression)),
		"kept area",
	);
	assert.ok(!sav.names.includes("ares.blb"), "the blob is copied as entries, not as a file");
	assert.deepEqual(compressed, ["new area"], "only the fresh cache entry is deflated (:3931–3933)");

	// updateSaveGame rebases the registry onto the new archive (Interface.cpp:3930).
	const reloaded = sav.createAREExtractor();
	assert.equal(
		extractor.areLocations.get("ar0601"),
		reloaded.areLocations.get("ar0601"),
		"the retained ARE points at its position in the rewritten save",
	);
});

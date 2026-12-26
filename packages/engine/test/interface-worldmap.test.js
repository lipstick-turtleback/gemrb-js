// Interface::GetWorldMap pair (Interface.cpp:1292–1306), IsAvailable (:1287–1290),
// and the SlotTypes store behind GetInventorySize (Interface.h:513, filled by
// InitSlotTypes :2737–2740).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { addLogWriter, toggleLogging } from "@gemrb-js/formats/core/Logging/Logging.js";
import { PluginMgr } from "@gemrb-js/formats/core/PluginMgr.js";
import { WMPAreaEntry, WorldMapArray } from "@gemrb-js/formats/core/WorldMap.js";
import { SClassID } from "@gemrb-js/formats/includes/SClassID.js";
import {
	getCurrentWorldMap,
	getInventorySize,
	getSlotTypes,
	getWorldMapForArea,
	isAvailable,
	SlotTable,
	setWorldMap,
} from "../src/core/Interface.js";

function fakeSlotTable(rows) {
	return {
		getRowCount: () => rows.length,
		getRowName: (i) => String(i),
		queryField: (i, j) => String(rows[i][j]),
		queryFieldUnsigned: (i, j) => rows[i][j] >>> 0,
	};
}

test("GetWorldMap(area) finds the map and sets it current (:1301–1306)", () => {
	const array = new WorldMapArray(2, { hasFeature: () => false });
	const ae0 = new WMPAreaEntry();
	ae0.AreaResRef = "AR0000";
	const ae1 = new WMPAreaEntry();
	ae1.AreaResRef = "AR0601";
	array.getWorldMap(0).addAreaEntry(ae0);
	array.getWorldMap(1).addAreaEntry(ae1);
	setWorldMap(array);

	assert.equal(getWorldMapForArea("AR0601"), array.getWorldMap(1));
	assert.equal(array.getCurrentMapIndex(), 1); // FindAndSetCurrentMap MUTATES
	assert.equal(getCurrentWorldMap({ currentArea: "AR0000" }), array.getWorldMap(0));
	assert.equal(array.getCurrentMapIndex(), 0);
});

test("an unloaded world map refuses with a logged error (:1293 deref guard)", () => {
	toggleLogging(true);
	const logs = [];
	addLogWriter({
		writeLogMessage: (m) => logs.push(typeof m === "string" ? m : (m.message ?? "")),
		flush: () => {},
	});
	setWorldMap(null);
	assert.equal(getWorldMapForArea("AR0000"), null);
	assert.ok(logs.some((l) => l.includes("no world map loaded")));
});

test("IsAvailable delegates to PluginMgr (:1287–1290)", () => {
	const mgr = PluginMgr.Get();
	mgr.registerPlugin(SClassID.IE_INI_CLASS_ID, () => ({}));
	assert.equal(isAvailable(SClassID.IE_INI_CLASS_ID), true);
	assert.equal(isAvailable(0xdead), false);
});

test("GetInventorySize is SlotTypes - 1 (Interface.h:513)", () => {
	const rows = [
		[1, 0, "", 0, 0, 0],
		[2, 0, "", 0, 0, 0],
		[4, 0, "", 0, 0, 0],
	];
	const slotTable = new SlotTable(fakeSlotTable(rows), () => false);
	assert.equal(getSlotTypes().length, 3);
	assert.equal(getInventorySize(), 2);
	assert.equal(slotTable.slots.length, 3);
});

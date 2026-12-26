// r1339 pins: retail WMP encounter areas load through the real ARE path
// (Game::GetMap -> AREImporter), closing the P2 "synthetic monsters" gap. On the
// classic demo the six WORLDMAP encounter areas (AR0041-AR0046, AR2601) load; on
// BG2:EE's SoA map AR0042 carries its 4 placed encounter creatures. The travel-side
// redirect (WorldMapControl::GetDestinationArea + SetEncounterArea) is pinned headless.
// See decisions.md r1339.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";

const quiet = { warning() {}, debug() {}, message() {}, error() {}, getLevel: () => 0 };

function mountGame(t, gamePath) {
	const root = mkdtempSync(join(tmpdir(), "grb-enc-"));
	t.after(() => rmSync(root, { recursive: true, force: true }));
	for (const name of readdirSync(gamePath))
		if (!["save", "keymap.ini"].includes(name.toLowerCase()))
			symlinkSync(join(gamePath, name), join(root, name));
	return root;
}

async function bootWithMap(t, dir, master, wmp) {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const { bootEngine } = await import("../src/boot.js");
	const { getWorldMap } = await import("../src/core/Interface.js");
	const gamePath = gameFolder(`${dir}`);
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(mountGame(t, gamePath)),
		compression: nodeCompression,
		logger: quiet,
	});
	eng.guiScriptSvc().setMasterScript(master, wmp);
	await eng.loadCampaignTemplate("BALDUR", wmp);
	return { eng, arr: getWorldMap() };
}

function encounterAreasOf(arr) {
	const enc = new Map(); // resref -> max chance
	for (let i = 0; i < arr.getMapCount(); i++) {
		const wm = arr.getWorldMap(i);
		for (const l of wm.area_links) {
			l.EncounterAreaResRef?.forEach((r) => {
				if (r) enc.set(r, Math.max(enc.get(r) ?? 0, l.EncounterChance));
			});
		}
	}
	return enc;
}

test("demo WORLDMAP: every retail encounter area loads through the real ARE path", {
	skip: process.env.GRB_TEST_DATA !== "1" && "set GRB_TEST_DATA=1 to check against BG2 demo data",
}, async (t) => {
	const { eng, arr } = await bootWithMap(t, "bg2-demo/game", "BALDUR", "WORLDMAP");
	const enc = encounterAreasOf(arr);
	assert.ok(enc.size >= 5, `demo worldmap carries encounter areas: ${[...enc.keys()]}`);
	assert.ok([...enc.keys()].includes("AR2601"));
	for (const [resref, chance] of enc) {
		assert.ok(chance > 0, `${resref} referenced by a link with EncounterChance`);
		const map = eng.game.getMap(resref, true);
		assert.ok(map, `${resref} loads via Game::GetMap`);
		assert.equal(map.scriptName ?? resref, resref, "area script resref intact");
	}
});

test("BG2:EE SoA WORLDMAP: encounter areas load; AR0042 keeps its placed creatures", {
	skip: process.env.GRB_TEST_EE !== "1" && "set GRB_TEST_EE=1 to check BG2:EE",
}, async (t) => {
	const { eng, arr } = await bootWithMap(
		t,
		"Baldur's Gate II Enhanced Edition",
		"BALDUR",
		"WORLDMAP",
	);
	const enc = encounterAreasOf(arr);
	assert.ok(enc.size >= 6, `EE SoA worldmap carries encounter areas: ${[...enc.keys()]}`);
	let withActors = 0;
	for (const resref of enc.keys()) {
		const map = eng.game.getMap(resref, true);
		assert.ok(map, `${resref} loads via Game::GetMap`);
		if (map.getActorCount(true) > 0) withActors++;
	}
	assert.ok(withActors >= 1, "at least one retail encounter area places its creatures (AR0042)");
	const ar0042 = eng.game.getMap("AR0042", true);
	assert.equal(ar0042.getActorCount(true), 4, "AR0042's four encounter actors are placed");
});

// --- travel-side redirect, headless (WorldMapControl.cpp / WorldMap.cpp) ------------

test("GetDestinationArea redirects to a link encounter area and SetEncounterArea adds the midpoint", async () => {
	const { WorldMap, WMPAreaEntry, WMPAreaLink } = await import(
		"@gemrb-js/formats/core/WorldMap.js"
	);
	const { WorldMapControl } = await import("../src/core/GUI/WorldMapControl.js");
	const wm = new WorldMap({ rand: () => 0 }); // rand(0,99) = 0 < any chance -> always encounter
	// two entries + a link between them with chance 5 and one encounter area
	const { WMPDirection } = await import("@gemrb-js/formats/core/WorldMap.js");
	const a = new WMPAreaEntry();
	a.AreaName = "AR0601";
	a.AreaResRef = "AR0601";
	a.pos = { x: 0, y: 0 };
	a.AreaLinksIndex[WMPDirection.NORTH] = 0;
	a.AreaLinksCount[WMPDirection.NORTH] = 1;
	const b = new WMPAreaEntry();
	b.AreaName = "AR0602";
	b.AreaResRef = "AR0602";
	b.pos = { x: 100, y: 0 };
	b.AreaLinksIndex[WMPDirection.NORTH] = 1;
	b.AreaLinksCount[WMPDirection.NORTH] = 1;
	wm.addAreaEntry(a);
	wm.addAreaEntry(b);
	const link = new WMPAreaLink();
	link.AreaIndex = 1;
	link.DestEntryPoint = "FROMMAP";
	link.DistanceScale = 9;
	link.EncounterChance = 5;
	link.EncounterAreaResRef = ["AR0041", "", "", "", ""];
	wm.addAreaLink(link);
	const back = new WMPAreaLink();
	back.AreaIndex = 0;
	back.DestEntryPoint = "";
	back.DistanceScale = 9;
	back.EncounterChance = 0;
	wm.addAreaLink(back);
	// path: 0 -> 1 via link 0
	wm.GotHereFrom = [-1, 0];
	wm.Distances = [0, 9];

	const dispatched = [];
	const control = Object.create(WorldMapControl.prototype);
	Object.defineProperty(control, "Area", { value: b, configurable: true });
	Object.defineProperty(control, "game", {
		value: { currentArea: "AR0601", randomEncounter: () => false },
		configurable: true,
	});
	Object.defineProperty(control, "worldMap", { value: () => wm, configurable: true });
	control.services = { displaymsg: { displayConstantString: (...args) => dispatched.push(args) } };
	control.warnOnce = () => {};

	const dict = control.getDestinationArea(true);
	assert.equal(
		dict.Destination,
		"AR0041",
		"encounter redirects to the link's encounter area (GUIScript.cpp:2906–2925)",
	);
	assert.equal(dict.Entrance, "");
	// the temporary midpoint entry was added (WorldMap.cpp:401–463)
	assert.equal(wm.encounterArea, 2);
	assert.equal(wm.area_entries[2].AreaName, "AR0041");
	assert.equal(wm.area_links.at(-1).EncounterChance, 0, "back links carry chance 0");
	wm.clearEncounterArea();
	assert.equal(wm.encounterArea, -1);
	assert.equal(wm.area_entries.length, 2, "midpoint removed again");
});

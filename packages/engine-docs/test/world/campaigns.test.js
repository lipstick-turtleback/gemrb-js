// SPDX-License-Identifier: GPL-2.0-or-later
// mechanics/world/campaigns.md (CAMPAIGN-1, ADDON-1): Siege of Dragonspear beside Baldur's Gate
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import test from "node:test";
import { bootEngine } from "@gemrb-js/engine";
import { campaignNames, readCampaign } from "@gemrb-js/engine/core/Campaign.js";
import { actionLinksBatch } from "@gemrb-js/engine/core/GameScript/ActionLinks.js";
import { getGlobalScript, getWorldMapNames } from "@gemrb-js/engine/core/Interface.js";
import { Table } from "@gemrb-js/engine/core/Table.js";
import { runCampaign, runStart2 } from "@gemrb-js/engine/GUIScripts/Start.js";
import { ArchiveFilesystem } from "@gemrb-js/formats/core/Resources/archive-fs.js";
import { parse2da } from "@gemrb-js/formats/plugins/2DAImporter/2DAImporter.js";
import { nodeCompression } from "@gemrb-js/platform-node/compression";
import { NodeFilesystem } from "@gemrb-js/platform-node/filesystem";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";

const CAMPAIGNS = `2DA V1.0
*
     WORLDSCRIPT NAME PDIALOG  REPUTATION  STARTPOS XPCAP WORLDMAP INTRO_MOVIE
SOD  BDBALDUR    44685 BDDIALOG SODREPUTATI sodstpos *     BGMAP    SODCIN01
BARE *           7     *        *           *        *     *        *`;
const table = new Table(parse2da(CAMPAIGNS, "campaign"), "CAMPAIGN");

test("a row of CAMPAIGN.2DA names the tables that stand in for the game's own", () => {
	const sod = readCampaign(table, "sod");
	assert.deepEqual(
		[sod.name, sod.script, sod.worldMap, sod.movie, sod.title],
		["SOD", "BDBALDUR", "BGMAP", "SODCIN01", 44685],
	);
	assert.deepEqual(
		[...sod.tables],
		[
			["PDIALOG", "BDDIALOG"],
			["STARTPOS", "SODSTPOS"],
			["REPUTATI", "SODREPUT"], // eight letters at most
		],
	);
	const bare = readCampaign(table, "BARE");
	assert.deepEqual(
		[bare.script, bare.worldMap, bare.movie, bare.tables.size],
		["BALDUR", "WORLDMAP", "", 0],
	);
	assert.deepEqual(campaignNames(table), ["SOD", "BARE"]);
	assert.equal(readCampaign(table, "TOB"), null);
	assert.equal(readCampaign(table, ""), null);
	assert.equal(readCampaign(null, "SOD"), null);
	assert.deepEqual(campaignNames(null), []);
});

test("MoveToCampaign asks for the campaign and ends, also when there is none", () => {
	const link = actionLinksBatch.find(([name]) => name === "movetocampaign")[1];
	for (const known of [true, false]) {
		const asked = [];
		const logged = [];
		let released = 0;
		link(
			{ releaseCurrentAction: () => released++ },
			{ resref0Parameter: "SOD" },
			{ moveToCampaign: (name) => (asked.push(name), known), log: (...line) => logged.push(line) },
		);
		assert.deepEqual([asked, released, logged.length], [["SOD"], 1, known ? 0 : 1]);
	}
});

test("a campaign's menu plays its film once; the game's own menu leaves the campaign", () => {
	const vars = new Map();
	const did = [];
	const svc = {
		gameType: "bgee",
		getVar: (name) => vars.get(name) ?? null,
		setVar: (name, value) => vars.set(name, value),
		enterCampaign: (name) => (did.push(`enter ${name}`), name === "SOD"),
		getCampaign: () => ({ movie: "SODCIN01" }),
		playMovie: (ref) => void did.push(`film ${ref}`),
		setNextScript: (name) => did.push(name),
		setMasterScript: () => {},
		loadMusicPL: () => {},
		hasResource: () => false,
	};
	runCampaign("SOD", svc);
	runCampaign("SOD", svc);
	assert.deepEqual(did, ["enter SOD", "film SODCIN01", "Start2", "enter SOD", "Start2"]);
	did.length = 0;
	runStart2(false, svc);
	assert.equal(did[0], "enter ");
	did.length = 0;
	runCampaign("NONE", svc);
	assert.deepEqual(did, ["enter NONE"], "refused");
});

const folder = gameFolder("Baldur's Gate Enhanced Edition/");
const installed = process.env.GRB_TEST_EE === "1" && existsSync(`${folder}/dlc/sod-dlc.zip`);

test("Siege of Dragonspear is read from its archive, and starts in its own place", {
	skip: !installed && "set GRB_TEST_EE=1 and have BG1:EE with its expansion",
}, async () => {
	const eng = await bootEngine({
		filesystem: new ArchiveFilesystem(new NodeFilesystem(folder)),
		compression: nodeCompression,
		logger: { warning() {}, debug() {}, message() {}, error() {}, once() {}, getLevel: () => 0 },
	});
	const svc = eng.guiScriptSvc();
	const start = () => {
		const t = eng.gameData.loadTable("startare");
		return String(t.queryField("START_AREA", "VALUE")).toUpperCase();
	};
	assert.equal(start(), "AR2600");
	assert.match(eng.getString(44685), /Dragonspear/, "a text that only the expansion has");
	assert.deepEqual(
		svc.getCampaigns().map((campaign) => campaign.name),
		["SOD"],
	);
	const own = [getGlobalScript(), ...getWorldMapNames()];
	assert.equal(svc.enterCampaign("SOD"), true);
	await svc.prepareCampaign();
	assert.deepEqual([getGlobalScript(), getWorldMapNames()[0]], ["BDBALDUR", "BGMAP"]);
	assert.equal(eng.game.currentCampaign, "SOD", "the save will name it");
	assert.equal(start(), "BD0120");
	assert.ok(svc.createPlayer("charbase", 1 | 0x8000, 0, 11) >= 0);
	const hero = eng.game.findPC(1);
	assert.deepEqual([hero.AreaName.toUpperCase(), hero.Pos.x, hero.Pos.y], ["BD0120", 760, 1695]);

	assert.equal(svc.enterCampaign(""), false);
	assert.deepEqual([getGlobalScript(), ...getWorldMapNames()], own);
	assert.equal(start(), "AR2600");
	await svc.prepareCampaign();
	assert.equal(
		eng.game.currentCampaign,
		"",
		"a new game of the base campaign is no longer the other's",
	);
	// ADDON-1: the windows are the game's own
	const from = (ref, type) => eng.scheduler.rm.searchPath.find((s) => s.hasResource?.(ref, type));
	assert.equal(from("START", 0x3ea).getDescription(), "chitin.key");
	assert.notEqual(from("BD0120", 0x3f2).getDescription(), "chitin.key");
});

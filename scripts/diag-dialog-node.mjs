// Headless dialogue trace: boot BG2:EE, enter AR0604, tick the game loop, and print
// every dialog-related log line plus the DialogHandler state after each burst.
//   node scripts/diag-dialog-node.mjs [AR0604] [ticks=60]
// SPDX-License-Identifier: GPL-2.0-or-later
import { bootEngine, composeAreaView, logFormat, Point } from "@grb/engine";
import { nodeCompression } from "@grb/platform-node/compression";
import { NodeFilesystem } from "@grb/platform-node/filesystem";

const AREA = process.argv[2] ?? "AR0604";
const TICKS = Number(process.argv[3] ?? 60);
const GAME = decodeURIComponent(
	new URL("../_blobs_/Baldur's Gate II Enhanced Edition/", import.meta.url).pathname,
);

let clock = 0;
const seen = [];
const rec =
	(lvl) =>
	(owner, fmt, ...args) =>
		seen.push(`${lvl} [${owner}] ${logFormat(fmt, ...args)}`);
const logger = {
	error: rec("ERROR"),
	warning: rec("WARN"),
	fatal: rec("FATAL"),
	debug: rec("DEBUG"),
	message: rec("MSG"),
	combat: () => {},
	once: (_k, lvl, owner, fmt, ...args) => rec(lvl)(owner, fmt, ...args),
	getLevel: () => 0,
};

const eng = await bootEngine({
	filesystem: new NodeFilesystem(GAME),
	compression: nodeCompression,
	config: { gamePath: GAME },
	logger,
	getMilliseconds: () => clock,
});

const view = await composeAreaView({
	scheduler: eng.scheduler,
	name: AREA,
	logger,
	compression: nodeCompression,
});
eng.cache.setSearchmap(AREA, view.searchmap);
await eng.cache.prefetchArea(AREA);
await eng.loadCampaignTemplate();
const party = [
	eng.createPartyMember({
		classId: 2,
		level: 7,
		animId: 0x6000,
		name: "FIGHTER",
		abilities: { str: 18, strextra: 50, dex: 14, con: 16 },
	}),
	eng.createPartyMember({
		classId: 1,
		level: 7,
		animId: 0x6001,
		name: "MAGE",
		abilities: { int: 17, dex: 15, con: 12 },
	}),
	eng.createPartyMember({
		classId: 3,
		level: 7,
		animId: 0x6003,
		name: "CLERIC",
		abilities: { wis: 17, str: 14, con: 14 },
	}),
];
for (const pc of party) {
	eng.game.joinParty(pc);
	pc.AreaName = "";
}
eng.game.consolidateParty();

const map = eng.game.getMap(AREA, true);
map.initActors?.();
const arrival = map.resolveEntrance(map.entrances?.[0]?.name ?? "", 4); // ADIRF_CENTER
for (const pc of party) {
	map.addActor(pc, true);
	pc.setPosition(arrival.pos ?? { x: map.mapWidth / 2, y: map.mapHeight / 2 }, true);
	pc.AreaName = AREA;
}
eng.control.moveViewportTo(arrival.pos ?? map.mapCenter ?? new Point(0, 0), true);

for (let i = 0; i < TICKS; i++) {
	clock += 66;
	eng.updateGameLoop();
}

const handler = eng.dialogHandler ?? eng.game?.dialogHandler ?? null;
console.log(`AREA ${AREA}: actors=${map.actors.length}`);
console.log(
	`dialog: resRef=${handler?.dlg?.resRef ?? "-"} state=${handler?.ds?.index ?? "-"} speaker=${handler?.speakerID ?? "-"} target=${handler?.targetID ?? "-"}`,
);
console.log(`dialogFlags=${eng.control?.getDialogueFlags?.()}`);
console.log(`DialogChoose=${eng.dialogDictionary?.get?.("DialogChoose") ?? "-"}`);
console.log(`inDialog=${Boolean(eng.control?.inDialog?.())}`);
const uniq = [...new Set(seen)];
console.log(`LOG (${uniq.length} unique):`);
for (const l of uniq.slice(0, 60)) console.log(`  ${l.slice(0, 200)}`);

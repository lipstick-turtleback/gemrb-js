// Capture the unique "unverified, mechanically translated" warnings that fire
// during initial area load + basic gameplay (boot, idle, attack, cast, item, move).
// SPDX-License-Identifier: GPL-2.0-or-later
import { composeAreaView } from "../packages/core/src/index.js";
import { bootEngine } from "../packages/engine/src/boot.js";
import { nodeCompression } from "../packages/platform-node/src/compression.js";
import { NodeFilesystem } from "../packages/platform-node/src/filesystem.js";

const seen = new Map();
const origWarn = console.warn;
console.warn = (...args) => {
	const msg = args.join(" ");
	if (msg.includes("unverified, mechanically translated")) {
		seen.set(msg, (seen.get(msg) ?? 0) + 1);
	}
};
const quiet = { warning() {}, debug() {}, message() {}, error() {}, once() {}, getLevel: () => 0 };
const GAME = "_blobs_/bg2-demo/game/";
let clock = 0;
const eng = await bootEngine({
	filesystem: new NodeFilesystem(GAME),
	compression: nodeCompression,
	config: { gamePath: GAME },
	logger: quiet,
	getMilliseconds: () => clock,
});
const area = await composeAreaView({ scheduler: eng.scheduler, name: "AR0602", logger: quiet });
eng.cache.setSearchmap("AR0602", area.searchmap);
await eng.cache.prefetchArea("AR0602");
const map = eng.game.getMap("AR0602", true);
map.initActors();
const party = [
	eng.createPartyMember({
		classId: 2,
		level: 7,
		animId: 0x6000,
		name: "F",
		abilities: { str: 18, con: 16 },
	}),
	eng.createPartyMember({
		classId: 1,
		level: 7,
		animId: 0x6001,
		name: "M",
		abilities: { int: 17, con: 12 },
	}),
	eng.createPartyMember({
		classId: 3,
		level: 7,
		animId: 0x6003,
		name: "C",
		abilities: { wis: 17, con: 14 },
	}),
];
party.forEach((pc, i) => {
	pc.setPos({ x: 3666 + (i - 1) * 44, y: 2878 + (i % 2) * 30 }, true);
	map.addActor(pc, true);
	eng.game.joinParty(pc);
});
const tick = (n) => {
	for (let t = 0; t < n; t++) {
		clock += 66;
		eng.game.updateScripts();
		eng.timer.update();
		eng.updateDialogBehaviour();
		for (const a of map.actors) if (a.InternalFlags & 0x40000000) a.updateDrawingState();
	}
};
tick(100); // initial load + idle
// attack a mephit
await eng.cache.prefetchCreature("MEPFIR01");
const foe = eng.gameData.getCreature("MEPFIR01");
foe.setPos({ x: 3720, y: 2878 }, true);
map.addActor(foe, true);
foe.Scripts.fill(null);
foe.BaseStats[234] = 255;
foe.Modified[234] = 255;
foe.InternalFlags |= 0x10000 | 0x40000;
for (const pc of party) {
	const a = eng.textCompiler.generateActionDirect("NIDSpecial3()", foe);
	if (a) pc.commandActor(a);
}
tick(150); // combat
// cast + item
eng.castSpellCommand(party[1], "SPWI112", foe);
eng.useItemCommand(party[0], "POTN08");
tick(100);
// move
party[0].commandActor(eng.textCompiler.generateActionDirect("MoveToPoint([3750.2950])", party[0]));
tick(80);
console.warn = origWarn;
const rows = [...seen.entries()].sort((a, b) => b[1] - a[1]);
console.log("=== UNIQUE WARNINGS FIRED (count x message) ===");
for (const [msg, n] of rows)
	console.log(`${n}\t${msg.replace("unverified, mechanically translated: ", "")}`);
console.log("=== TOTAL UNIQUE:", rows.length, "===");

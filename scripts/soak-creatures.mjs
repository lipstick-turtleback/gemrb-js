// SPDX-License-Identifier: GPL-2.0-or-later
// Creature soak: spawn every CRE in a game's key next to a party member (hostile, scripts + dialog + items +
// spells intact), tick the engine and remove it again; report exceptions / logged ERRORs per creature.
// node scripts/soak-creatures.mjs [prefix=all|DRAG,OH] [ticks=40] [gameRoot]

import { bootEngine, composeAreaView, IE, Point, parseChitinKey } from "@gemrb-js/engine";
import { nodeCompression } from "@gemrb-js/platform-node/compression";
import { NodeFilesystem } from "@gemrb-js/platform-node/filesystem";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";

const prefixes = (process.argv[2] ?? "all").split(",");
const TICKS = Number(process.argv[3] ?? 40);
const GAME = process.argv[4] ?? gameFolder("Baldur's Gate II Enhanced Edition/");
const found = new Map();
let cur = "";
const note = (kind, msg) => {
	const k = `${kind} ${msg}`.slice(0, 260);
	const e = found.get(k) ?? { n: 0, ex: cur };
	e.n++;
	found.set(k, e);
};
const logger = {
	warning() {},
	error: (o, f, ...a) => {
		let i = 0;
		note("ERROR", `[${o}] ${String(f).replace(/\{\}/g, () => String(a[i++]))}`);
	},
	fatal: (o, f) => note("FATAL", `[${o}] ${f}`),
	once() {},
	debug() {},
	message() {},
	combat() {},
	getLevel: () => 0,
};
let clock = 0;
const eng = await bootEngine({
	filesystem: new NodeFilesystem(GAME),
	compression: nodeCompression,
	config: { gamePath: GAME },
	logger,
	getMilliseconds: () => clock,
});
// mechanics/runtime/boot-order.md §3: this probe builds its game by hand instead of running the start
// flow, so it drops the Start script Init armed (Interface.cpp:408) like the headless test
// harnesses; otherwise the first updateGameLoop runs Start.OnLoad over the soaked area.
eng.clearNextScript();

const key = await parseChitinKey(await new NodeFilesystem(GAME).open("chitin.key"));
const cres = [...key.resources.values()]
	.filter(
		(e) =>
			e.type === 0x3f1 && (prefixes[0] === "all" || prefixes.some((p) => e.resRef.startsWith(p))),
	)
	.map((e) => e.resRef)
	.sort();
// AREA= picks the host area so the soak runs on other games (BG:EE, IWD:EE).
const area = process.env.AREA ?? "AR0604";
const view = await composeAreaView({
	scheduler: eng.scheduler,
	name: area,
	logger,
	compression: nodeCompression,
});
eng.cache.setSearchmap(area, view.searchmap);
await eng.cache.prefetchArea(area);
const map = eng.game.getMap(area, true);
map.initActors?.();
const pcs = [1, 2, 3].map((c, i) => {
	const pc = eng.createPartyMember({
		classId: c,
		level: 9,
		animId: 0x6000 + c,
		name: `P${i}`,
		abilities: { str: 16, con: 14 },
	});
	pc.setPos(new Point(1200 + i * 30, 1000), true);
	map.addActor(pc, true);
	eng.game.joinParty(pc);
	return pc;
});
const tick = (n = 1) => {
	for (let t = 0; t < n; t++) {
		clock += 66;
		eng.updateGameLoop();
		// the draw pass's UpdateDrawingState (Map.cpp:1051) — fires melee attack projectiles
		for (const a of map.actors) a.updateDrawingState?.();
	}
};
tick(5);
let done = 0;
for (const ref of cres) {
	cur = ref;
	try {
		// A creature's script can pause the game (dialog/modal), and a paused game runs no
		// Map::Update — so nothing is cleaned up and every spawned actor accumulates until the
		// heap dies (measured: `all` OOM'd at 1 GB with 302 actors left on the map; unpaused, 5).
		eng.setPause?.(false, { forced: true });
		await eng.cache.prefetchCreature(ref);
		const c = eng.gameData.getCreature(ref);
		if (!c) {
			note("SKIP", "getCreature returned null");
			continue;
		}
		c.setPos(new Point(1260, 1000), true);
		map.addActor(c, true);
		c.setBase(IE.IE_EA, IE.EA_ENEMY);
		tick(TICKS);
		for (const pc of pcs) {
			pc.setBase(IE.IE_HITPOINTS, 200);
			pc.Modified[IE.IE_HITPOINTS] = 200;
		}
		c.destroySelf?.();
		tick(2);
		done++;
	} catch (err) {
		const frame = (err.stack ?? "")
			.split("\n")
			.slice(1, process.env.TRACE ? 10 : 3)
			.map((l) =>
				l
					.trim()
					.replace(/^at /, "")
					.replace(/file:\/\/\/.*\/src\//, ""),
			)
			.join(" <- ");
		note("THROW", `${err.message} @ ${frame}`);
	}
}
for (const [k, e] of [...found].sort((a, b) => b[1].n - a[1].n))
	console.log(`${e.n}x (e.g. ${e.ex}) ${k}`);
console.log(
	`${found.size} unique issues over ${done}/${cres.length} creatures, ${TICKS} ticks each`,
);

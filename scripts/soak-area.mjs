// SPDX-License-Identifier: GPL-2.0-or-later
// Soak test: load areas from a real game folder, drop a level-7 party in, run N game ticks and
// report every exception (unique by message + top stack frame) and logged ERROR.
// node scripts/soak-area.mjs [AR0604,AR0300|all] [ticks=300] [gameRoot]
import {
	bootEngine,
	composeAreaView,
	IE,
	Point,
	parseChitinKey,
} from "../packages/engine/src/index.js";
import { nodeCompression } from "../packages/platform-node/src/compression.js";
import { NodeFilesystem } from "../packages/platform-node/src/filesystem.js";

const arg = process.argv[2] ?? "AR0604";
const TICKS = Number(process.argv[3] ?? 300);
const GAME = process.argv[4] ?? "_blobs_/Baldur's Gate II Enhanced Edition/";
const found = new Map();
const note = (kind, area, msg) => {
	const k = `${kind} ${msg}`;
	const e = found.get(k) ?? { n: 0, areas: new Set() };
	e.n++;
	e.areas.add(area);
	found.set(k, e);
};
let cur = "";
const logger = {
	warning() {},
	error: (o, f, ...a) => {
		let i = 0;
		note("ERROR", cur, `[${o}] ${String(f).replace(/\{\}/g, () => String(a[i++]))}`.slice(0, 200));
	},
	fatal: (o, f) => note("FATAL", cur, `[${o}] ${f}`),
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
let names = arg.split(",");
if (arg === "all") {
	const key = await parseChitinKey(await new NodeFilesystem(GAME).open("chitin.key"));
	names = [...key.resources.values()]
		.filter((e) => e.type === 0x3f2)
		.map((e) => e.resRef)
		.sort();
}
for (const name of names) {
	cur = name;
	try {
		const view = await composeAreaView({
			scheduler: eng.scheduler,
			name,
			logger,
			compression: nodeCompression,
		});
		eng.cache.setSearchmap(name, view.searchmap);
		await eng.cache.prefetchArea(name);
		const map = eng.game.getMap(name, true);
		map.initActors?.();
		const ent = view.entities?.entrances?.[0] ?? { pos: { x: 400, y: 400 } };
		const party = [1, 2, 3].map((c, i) =>
			eng.createPartyMember({
				classId: c,
				level: 7,
				animId: 0x6000 + c,
				name: `P${i}`,
				abilities: { str: 16, con: 14 },
			}),
		);
		party.forEach((pc, i) => {
			pc.setPos(new Point((ent.pos?.x ?? 400) + i * 30, ent.pos?.y ?? 400), true);
			map.addActor(pc, true);
			eng.game.joinParty(pc);
		});
		// FIGHT=1: pit the party against the nearest creatures (combat, spell, death, XP paths)
		if (process.env.FIGHT) {
			const foes = map.actors.filter((a) => !eng.game.pcs.includes(a) && !a.isDead?.());
			party.forEach((pc, i) => {
				const foe = foes[i % Math.max(foes.length, 1)];
				if (!foe) return;
				pc.setPos(new Point(foe.Pos.x + 40, foe.Pos.y), true);
				const a = eng.textCompiler.generateActionDirect("NIDSpecial3()", foe);
				if (a) pc.commandActor(a);
				foe.BaseStats[IE.IE_EA] = IE.EA_ENEMY;
				foe.Modified[IE.IE_EA] = IE.EA_ENEMY;
			});
		}
		for (let t = 0; t < TICKS; t++) {
			clock += 66;
			try {
				eng.updateGameLoop();
				for (const a of map.actors) if (a.InternalFlags & 0x40000000) a.updateDrawingState?.();
			} catch (err) {
				const frame = (err.stack ?? "")
					.split("\n")
					.slice(1, 3)
					.map((l) => l.trim().replace(/^at /, ""))
					.join(" <- ");
				note("THROW", name, `${err.message} @ ${frame}`.slice(0, 260));
				break;
			}
		}
		if (process.env.FIGHT && process.env.VERBOSE) {
			const hurt = map.actors.filter(
				(a) => a.Modified[IE.IE_HITPOINTS] < a.Modified[IE.IE_MAXHITPOINTS],
			).length;
			console.log(
				`${name}: ${map.actors.length} actors, ${hurt} below max HP, dead ${map.actors.filter((a) => a.isDead?.()).length}`,
			);
		}
		for (const pc of eng.game.pcs.slice()) {
			try {
				eng.game.leaveParty?.(pc);
			} catch {}
		}
	} catch (err) {
		note("SETUP", name, `${err.message}`.slice(0, 200));
	}
}
for (const [k, e] of [...found].sort((a, b) => b[1].n - a[1].n))
	console.log(`${e.n}x (${e.areas.size} areas, e.g. ${[...e.areas][0]}) ${k}`);
console.log(`${found.size} unique issues over ${names.length} area(s), ${TICKS} ticks each`);

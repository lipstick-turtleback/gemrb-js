// SPDX-License-Identifier: GPL-2.0-or-later
// Store soak: open every STO in a game's key as a transaction session; with a rich party buy every stock item,
// sell back each pc inventory item, identify, steal, rent rooms, buy drinks/cures. Reports exceptions / ERRORs.
// node scripts/soak-stores.mjs [prefix=all|STO0,BAL] [gameRoot]

import { bootEngine, IE, Point, parseChitinKey } from "@gemrb-js/engine";
import { nodeCompression } from "@gemrb-js/platform-node/compression";
import { NodeFilesystem } from "@gemrb-js/platform-node/filesystem";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";

const prefixes = (process.argv[2] ?? "all").split(",");
const GAME = process.argv[3] ?? gameFolder("Baldur's Gate II Enhanced Edition/");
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
const eng = await bootEngine({
	filesystem: new NodeFilesystem(GAME),
	compression: nodeCompression,
	config: { gamePath: GAME },
	logger,
	getMilliseconds: () => 0,
});
const key = await parseChitinKey(await new NodeFilesystem(GAME).open("chitin.key"));
const stores = [...key.resources.values()]
	.filter(
		(e) =>
			e.type === 0x3f6 && (prefixes[0] === "all" || prefixes.some((p) => e.resRef.startsWith(p))),
	)
	.map((e) => e.resRef)
	.sort();
const pc = eng.createPartyMember({
	classId: 1,
	level: 8,
	animId: 0x6001,
	name: "Hero",
	abilities: { int: 16, cha: 16 },
});
eng.game.joinParty(pc);
const tally = { stores: 0, bought: 0, sold: 0 };
for (const ref of stores) {
	cur = ref;
	try {
		eng.game.partyGold = 5_000_000;
		const s = await eng.openStoreSession(ref);
		if (!s) {
			note("SKIP", "openStoreSession returned null");
			continue;
		}
		tally.stores++;
		const n = s.store.items.length;
		for (let i = 0; i < n; i++) {
			const r = s.buy(pc, i, 1);
			if (r.ok) tally.bought++;
			s.price("sell", s.store.items[i]?.ItemResRef ?? "", 1, 0);
		}
		for (let slot = 0; slot < pc.inventory.Slots.length; slot++) {
			s.identify(pc, slot);
			const r = s.sell(pc, slot);
			if (r.ok) tally.sold++;
		}
		for (let i = 0; i < n; i++) s.steal?.(pc, i);
		for (let t = 0; t < 4; t++) s.rentRoom(t);
		for (let i = 0; i < 12; i++) {
			s.buyDrink(i);
			s.buyCure(i, pc);
		}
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
console.log(`${found.size} unique issues over ${stores.length} stores; ${JSON.stringify(tally)}`);

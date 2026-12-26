// SPDX-License-Identifier: GPL-2.0-or-later
// Item soak: give every item in a game's key to a level-20 caster, equip/use it (UseItem on an adjacent creature) and tick
// the engine; report exceptions and logged ERRORs per item.
// node scripts/soak-items.mjs [prefix=all|SW1H,POTN] [ticks=15] [gameRoot]

import { bootEngine, composeAreaView, IE, Point, parseChitinKey } from "@gemrb-js/engine";
import { nodeCompression } from "@gemrb-js/platform-node/compression";
import { NodeFilesystem } from "@gemrb-js/platform-node/filesystem";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";

const prefixes = (process.argv[2] ?? "all").split(",");
const TICKS = Number(process.argv[3] ?? 25);
const GAME = process.argv[4] ?? gameFolder("Baldur's Gate II Enhanced Edition/");
const found = new Map();
let cur = "";
const note = (kind, msg) => {
	const k = `${kind} ${msg}`.slice(0, 240);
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
const items = [...key.resources.values()]
	.filter(
		(e) =>
			e.type === 0x3ed && (prefixes[0] === "all" || prefixes.some((p) => e.resRef.startsWith(p))),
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
const caster = eng.createPartyMember({
	classId: 1,
	level: 20,
	animId: 0x6001,
	name: "Caster",
	abilities: { int: 19, con: 16 },
});
caster.setPos(new Point(1200, 1000), true);
map.addActor(caster, true);
eng.game.joinParty(caster);
// FOE= picks the counterpart creature (MEPFIR01 is BG2-only).
const FOE = process.env.FOE ?? "MEPFIR01";
await eng.cache.prefetchCreature(FOE);
const foe = eng.gameData.getCreature(FOE);
if (!foe) throw new Error(`soak: creature ${FOE} not found in ${GAME}`);
foe.setPos(new Point(1250, 1000), true);
map.addActor(foe, true);
foe.Scripts.fill(null);
const tick = (n) => {
	for (let t = 0; t < n; t++) {
		clock += 66;
		eng.updateGameLoop();
	}
};
tick(10);
let done = 0;
for (const ref of items) {
	cur = ref;
	if (process.env.TRACE) console.log("->", ref);
	try {
		await eng.cache.prefetchParsed?.(ref, "spl");
		await eng.cache.prefetchSpell?.(ref);
		await eng.cache.prefetchItem(ref);
		const give = eng.textCompiler.generateAction(`CreateItem("${ref}",1,1,1)`);
		if (!give) {
			note("SKIP", "cannot compile CreateItem");
			continue;
		}
		caster.commandActor(give);
		tick(3);
		// equip it too (equipping features → RefreshEffects, weapon/armour handling)
		const eq = eng.textCompiler.generateAction(`EquipItem("${ref}")`);
		if (eq) {
			caster.commandActor(eq);
			tick(3);
		}
		const action = eng.textCompiler.generateAction(`UseItem("${ref}",Myself)`);
		if (!action) {
			note("SKIP", "cannot compile UseItem");
			continue;
		}
		const ph = eng.textCompiler.generateAction("NIDSpecial3()")?.objects[1];
		if (ph) {
			action.objects[1] = ph;
			ph.objectFields[1] = foe.getGlobalID();
		}
		const had = caster.inventory.hasItem(ref, 0);
		const fx0 = caster.fxqueue.effects.length + foe.fxqueue.effects.length;
		caster.commandActor(action);
		tick(TICKS);
		if (process.env.VERBOSE)
			console.log(
				ref,
				"given:",
				had,
				"still:",
				caster.inventory.hasItem(ref, 0),
				"fx delta",
				caster.fxqueue.effects.length + foe.fxqueue.effects.length - fx0,
			);
		caster.clearActions?.();
		// max first: pcf_hitpoint clamps HP to the current max (Actor.cpp pcf_hitpoint)
		foe.setBase(IE.IE_MAXHITPOINTS, 200);
		foe.setBase(IE.IE_HITPOINTS, 200);
		foe.Modified[IE.IE_HITPOINTS] = 200;
		foe.Modified[IE.IE_MAXHITPOINTS] = 200;
		done++;
	} catch (err) {
		const frame = (err.stack ?? "")
			.split("\n")
			.slice(1, process.env.TRACE ? 12 : 3)
			.map((l) =>
				l
					.trim()
					.replace(/^at /, "")
					.replace(/file:\/\/\/.*\/src\//, ""),
			)
			.join(" <- ");
		note(
			"THROW",
			`${err.message} @ ${frame}${process.env.TRACE ? ` [SpellResRef=${caster.SpellResRef}]` : ""}`,
		);
	}
}
for (const [k, e] of [...found].sort((a, b) => b[1].n - a[1].n))
	console.log(`${e.n}x (e.g. ${e.ex}) ${k}`);
console.log(`${found.size} unique issues over ${done}/${items.length} items, ${TICKS} ticks each`);

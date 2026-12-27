// SPDX-License-Identifier: GPL-2.0-or-later
// Dialog soak: start every DLG in a game's key with an adjacent NPC, walk the tree (always taking the first /
// last offered option, auto-continuing) and report exceptions / logged ERRORs per dialog.
// node scripts/soak-dialogs.mjs [prefix=all|BIMOEN,PLAYER] [maxSteps=60] [gameRoot]
// PART=1/4 takes every fourth dialog from the second on; VERBOSE=1 names each with its time, to find one that hangs.

import { bootEngine, composeAreaView, Point, parseChitinKey } from "@gemrb-js/engine";
import { nodeCompression } from "@gemrb-js/platform-node/compression";
import { NodeFilesystem } from "@gemrb-js/platform-node/filesystem";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";

const prefixes = (process.argv[2] ?? "all").split(",");
const [part, parts] = (process.env.PART ?? "0/1").split("/").map(Number);
const MAXSTEPS = Number(process.argv[3] ?? 60);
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
const dlgs = [...key.resources.values()]
	.filter(
		(e) =>
			e.type === 0x3f3 && (prefixes[0] === "all" || prefixes.some((p) => e.resRef.startsWith(p))),
	)
	.map((e) => e.resRef)
	.sort()
	.filter((_, i) => i % parts === part);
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
const pc = eng.createPartyMember({
	classId: 1,
	level: 8,
	animId: 0x6001,
	name: "Hero",
	abilities: { int: 16, cha: 16 },
});
pc.setPos(new Point(1200, 1000), true);
map.addActor(pc, true);
eng.game.joinParty(pc);
// FOE= picks the counterpart creature (MEPFIR01 is BG2-only).
const FOE = process.env.FOE ?? "MEPFIR01";
await eng.cache.prefetchCreature(FOE);
const npc = eng.gameData.getCreature(FOE);
if (!npc) throw new Error(`soak: creature ${FOE} not found in ${GAME}`);
npc.setPos(new Point(1230, 1000), true);
map.addActor(npc, true);
npc.Scripts.fill(null);
const tick = (n = 1) => {
	for (let t = 0; t < n; t++) {
		clock += 66;
		eng.updateGameLoop();
	}
};
tick(5);

let mode = "first";
let steps = 0;
let ended = false;
eng.onDialogEvent = (ev) => {
	steps++;
	switch (ev.type) {
		case "options": {
			const o = mode === "first" ? ev.options[0] : ev.options[ev.options.length - 1];
			if (o) eng.chooseDialogOption(o.index);
			break;
		}
		case "continue":
			eng.continueDialog();
			break;
		case "end":
			eng.closeDialogChoice();
			break;
		case "ended":
			ended = true;
			break;
	}
};
let done = 0;
let talked = 0;
for (const ref of dlgs) {
	cur = ref;
	if (process.env.VERBOSE) process.stderr.write(`${ref} ${Math.round(performance.now())} ms\n`);
	for (mode of ["first", "last"]) {
		steps = 0;
		ended = false;
		try {
			await eng.cache.prefetchDlg(ref);
			npc.setDialog(ref);
			eng.tryToTalk(pc, npc);
			for (let t = 0; t < MAXSTEPS * 4 && !ended && steps < MAXSTEPS; t++) tick();
			if (steps > 0) talked++;
			// leave any open dialog
			for (let t = 0; t < 40 && !ended; t++) {
				eng.closeDialogChoice?.();
				tick();
				if (steps > MAXSTEPS * 2) break;
			}
			pc.clearActions?.();
			npc.clearActions?.();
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
			try {
				eng.closeDialogChoice?.();
			} catch {}
		}
	}
	done++;
}
for (const [k, e] of [...found].sort((a, b) => b[1].n - a[1].n))
	console.log(`${e.n}x (e.g. ${e.ex}) ${k}`);
console.log(
	`${found.size} unique issues over ${done}/${dlgs.length} dialogs (${talked} runs produced events)`,
);

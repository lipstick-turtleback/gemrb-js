// SPDX-License-Identifier: GPL-2.0-or-later
// Dialog soak: start every DLG in a game's key with an adjacent NPC, walk the tree (always taking the first /
// last offered option, auto-continuing) and report exceptions / logged ERRORs per dialog.
// node scripts/soak-dialogs.mjs [prefix=all|BIMOEN,PLAYER] [maxSteps=60] [gameRoot]
// PART=1/4 takes every fourth dialog from the second on; VERBOSE=1 names each with its time, to find one that hangs.

import { bootEngine, composeAreaView, Point, parseChitinKey } from "@gemrb-js/engine";
import { ArchiveFilesystem } from "@gemrb-js/formats/core/Resources/archive-fs.js";
import { nodeCompression } from "@gemrb-js/platform-node/compression";
import { NodeFilesystem } from "@gemrb-js/platform-node/filesystem";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";

const prefixes = (process.argv[2] ?? "all").split(",");
const [part, parts] = (process.env.PART ?? "0/1").split("/").map(Number);
const MAXSTEPS = Number(process.argv[3] ?? 60);
// KEY=dlc/sod-dlc.zip/mod.key: what an expansion adds, instead of the game's own
const KEY = process.env.KEY ?? "chitin.key";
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
const files = new ArchiveFilesystem(new NodeFilesystem(GAME));
const eng = await bootEngine({
	filesystem: files,
	compression: nodeCompression,
	config: { gamePath: GAME },
	logger,
	getMilliseconds: () => clock,
});
// mechanics/runtime/boot-order.md §3: this probe builds its game by hand instead of running the start
// flow, so it drops the Start script Init armed (Interface.cpp:408) like the headless test
// harnesses; otherwise the first updateGameLoop runs Start.OnLoad over the soaked area.
eng.clearNextScript();
await eng.loadCampaignTemplate(); // with the map of the world, for those that lead the party away

const key = await parseChitinKey(await files.open(KEY));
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
let map = eng.game.getMap(area, true);
map.initActors?.();
let pc = null;
// FOE= picks the counterpart, of this game and no enemy: nobody talks to an enemy (BERNARD is BG2-only).
const FOE = process.env.FOE ?? "BERNARD";
await eng.cache.prefetchCreature(FOE);
let npc = null;
const residents = new Set(map.actors.filter((one) => one !== pc).map((one) => one.getScriptName()));
/** Two new people for each talk, and the game as before it: a dialogue sends somebody away, kills or starts a scene. */
const freshStart = () => {
	for (const one of eng.game.pcs.slice()) eng.game.leaveParty(one);
	if (eng.dialogHandler.dlg) eng.dialogHandler.endDialog(); // somebody else began to talk meanwhile
	eng.game.currentArea = area; // one that leads the party away
	map = eng.game.getMap(area, true); // the game may have put it away meanwhile
	// Whoever a dialogue brought in goes too: PLGIRL01 of BG2 walks up to the hero and talks, instead of the one in turn.
	for (let at = map.actors.length - 1; at >= 0; at--)
		if ([pc, npc].includes(map.actors[at]) || !residents.has(map.actors[at].getScriptName()))
			map.deleteActor(at);
	pc = eng.createPartyMember({
		classId: 1,
		level: 8,
		animId: 0x6001,
		name: "Hero",
		abilities: { int: 16, cha: 16 },
	});
	pc.setPos(new Point(1200, 1000), true);
	map.addActor(pc, true);
	eng.game.joinParty(pc);
	npc = eng.gameData.getCreature(FOE);
	if (!npc) throw new Error(`soak: creature ${FOE} not found in ${GAME}`);
	npc.setPos(new Point(1230, 1000), true);
	map.addActor(npc, true);
	npc.Scripts.fill(null);
	eng.setPause?.(false, { forced: true });
	eng.dialogHandler.setCutSceneMode(false);
	answer = null;
};
const tick = (n = 1) => {
	for (let t = 0; t < n; t++) {
		clock += 66;
		eng.updateGameLoop();
	}
};

let mode = "first";
let steps = 0;
let ended = false;
// An answer given while the engine is still showing the line is dropped (Interface.cpp:1949–1953), so it waits for the end
// of the tick, as a player's does. Until 2026-12-27 this tool did not wait, and saw the first page of each dialogue only.
let answer = null;
let answers = 0;
freshStart();
tick(5);
eng.onDialogEvent = (ev) => {
	steps++;
	switch (ev.type) {
		case "options": {
			const o = mode === "first" ? ev.options[0] : ev.options[ev.options.length - 1];
			// Without an answer to choose there is the button to go on or to end, for which no window is here.
			answer = () => (o ? eng.chooseDialogOption(o.index) : eng.continueDialog());
			break;
		}
		case "continue":
			answer = () => eng.continueDialog();
			break;
		case "end":
			answer = () => eng.closeDialogChoice();
			break;
		case "ended":
			ended = true;
			break;
	}
};
let done = 0;
let talked = 0;
const open = new Set();
const silent = new Set();
for (const ref of dlgs) {
	cur = ref;
	if (process.env.VERBOSE) process.stderr.write(`${ref} ${Math.round(performance.now())} ms\n`);
	for (mode of ["first", "last"]) {
		const before = answers;
		try {
			await eng.cache.prefetchDlg(ref);
			freshStart();
			steps = 0; // now: to end an old talk is an event too
			ended = false;
			npc.setDialog(ref);
			eng.tryToTalk(pc, npc);
			for (let t = 0; t < MAXSTEPS * 4 && !ended && steps < MAXSTEPS; t++) {
				tick();
				if (answer) answers++;
				answer?.();
				answer = null;
			}
			if (answers > before) talked++;
			// A dialogue whose answer leads back to its question, or that waits for a scene, has no end of its own here;
			// left open, it kept every later one from starting.
			if (!ended && eng.dialogHandler.dlg) {
				// one whose every opening has a condition that is false says that it has nothing to say
				(eng.gameControl.inDialog() ? open : silent).add(ref);
				eng.dialogHandler.endDialog();
			}
			tick(5);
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
	`${found.size} unique issues over ${done}/${dlgs.length} dialogs (${talked} runs had an answer, ${answers} answers)`,
);
if (silent.size) console.log(`${silent.size} had nothing to say to a new hero`);
if (open.size) console.log(`${open.size} had to be ended: ${[...open].join(" ")}`);
if (dlgs.length && !answers) {
	console.log(
		"Nobody answered: no dialogue was tested. Is FOE an enemy, or AREA= one of another game?",
	);
	process.exitCode = 1;
}

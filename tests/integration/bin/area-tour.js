// SPDX-License-Identifier: GPL-2.0-or-later
// A tour of every area of a game: the party arrives, the area's scripts run for some seconds, a picture is taken, and
// what the engine complained of is written down.
//
//   npm run areas:tour -- "Icewind Dale Enhanced Edition"            all areas, into _tmp_/area-tour/<game>/
//   npm run areas:tour -- "Baldur's Gate Enhanced Edition" AR2700 …  some of them
//
//   --seconds N   how long the party stays (4)     --out DIR   another folder for the pictures
//   --from N      skips the first areas            --count N   stops after so many
//   --alone       only the hero a new game opens with, without the five who go along otherwise
//   --talk        also talks to everybody there, each time with the answers not given before; nobody can die then
//
// It writes a picture of each area, report.txt (what was wrong, area by area) and log.txt (the same with the lines that are
// known to be harmless). Look at the pictures: an area can be wrong without a word in the log. The party has done nothing
// of the story, so a complaint may only mean that the story does not expect it there yet.
//
// One game runs at a time, in a process of its own. It ends when the hero can go no further or when it has grown to
// MOST_MEMORY, and the next one goes on from there.

import { fork } from "node:child_process";
import { appendFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const STEPS_A_SECOND = 15;
/** Seconds for the prologue and the cutscene a new game may open with. */
const LONGEST_OPENING = 180;
const MOST_MEMORY = 1100 * 1024 * 1024;
const MOST_TALKS = 60;
/** A petrified hero leaves the party, and without one the game is over: basilisks in Durlag's Tower. */
const LOST = "the party was lost here";
/** Lines that say nothing about an area. */
const KNOWN =
	/did not talk|PLT|INVBUT|Bad signature|BALDUR\.bmp|compressing|Skipping empty section/;

const { values, positionals } = parseArgs({
	allowPositionals: true,
	options: {
		seconds: { type: "string", default: "4" },
		out: { type: "string" },
		from: { type: "string", default: "0" },
		count: { type: "string", default: "100000" },
		alone: { type: "boolean", default: false },
		talk: { type: "boolean", default: false },
		worker: { type: "boolean", default: false },
	},
});
const [name, ...asked] = positionals;
if (!name) {
	console.error('Which game? For example: npm run areas:tour -- "Icewind Dale Enhanced Edition"');
	process.exit(2);
}
const out =
	values.out ?? join("_tmp_", "area-tour", name.toLowerCase().replace(/[^a-z0-9]+/g, "-"));

if (values.worker) await visit();
else await lead();

/** Starts one game after the other until every area was seen. */
async function lead() {
	mkdirSync(out, { recursive: true });
	for (const file of ["report.txt", "log.txt"]) writeFileSync(join(out, file), "");
	let next = Number(values.from);
	const last = next + Number(values.count);
	let total = Number.POSITIVE_INFINITY;
	while (next < Math.min(last, total)) {
		const before = next;
		const args = ["--worker", "--seconds", values.seconds, "--out", out, "--from", String(next)];
		if (values.talk) args.push("--talk");
		if (values.alone) args.push("--alone");
		args.push("--count", String(last - next), "--", name, ...asked);
		const child = fork(fileURLToPath(import.meta.url), args);
		child.on("message", (message) => {
			({ next, total } = message);
		});
		const code = await new Promise((resolve) => child.once("exit", resolve));
		if (next === before) {
			// The area that ended the game is left out, so that the tour always gets on.
			console.error(`area ${next}: the game ended with ${code} before a picture was taken`);
			appendFileSync(join(out, "report.txt"), `#${next}\n    the game ended with ${code}\n`);
			next++;
		}
	}
}

async function visit() {
	const { Point } = await import("@gemrb-js/engine");
	const { inCutSceneMode } = await import("@gemrb-js/engine/core/Interface.js");
	const { TYPE_BY_EXT } = await import("@gemrb-js/formats/core/Resources/resource-types.js");
	const { IE } = await import("@gemrb-js/formats/includes/ie_stats.js");
	const { gameFolder } = await import("@gemrb-js/test-kit/game-folder");
	const { startPlayer } = await import("../src/player.js");

	const root = mkdtempSync(join(tmpdir(), "grb-tour-"));
	process.once("exit", () => rmSync(root, { recursive: true, force: true }));
	const player = await startPlayer({ root, game: gameFolder(name), frame: "1366x768" });
	const { eng, game } = player;
	const runtime = game.pcs[0].services.scriptRuntime ?? game.services.scriptRuntime;

	/** Why the party cannot go on to the next area as it is, or nothing. */
	const spent = () => {
		if (!player.map) return "the game is over";
		const state = game.pcs.reduce((all, pc) => all | pc.getStat(IE.IE_STATE_ID), 0);
		if (state & IE.STATE_DEAD) return "somebody died";
		if (state & (IE.STATE_MINDLESS | IE.STATE_CANTMOVE)) return "somebody is out of control";
		if (inCutSceneMode(() => eng.control)) return "a cutscene holds the party";
		return process.memoryUsage.rss() > MOST_MEMORY ? "the game has grown" : "";
	};

	/** The pages of a chapter and the talks stop the game: the party goes on through them. */
	const goOn = async (seconds) => {
		for (let i = 0; i < seconds; i++) {
			await player.wait(STEPS_A_SECOND);
			await player.pressButton("DONE");
			if (player.talk) await player.listen([]);
			if (eng.isPaused()) eng.setPause(false);
		}
	};

	/** Talks to everybody of the area who has something to say, until one of them leads the party away. */
	const talkToAll = async (map, notes) => {
		const [hero] = game.pcs;
		const met = new Set();
		const next = () =>
			player.map &&
			player
				.people()
				.find(
					(one) =>
						!one.InParty &&
						!met.has(one) &&
						one.getDialog?.(0) &&
						one.getStat(IE.IE_EA) < IE.EA_EVILCUTOFF,
				);
		// bound: everybody is met once, and an area holds no more than MOST_TALKS of them
		for (let one = next(); one && met.size < MOST_TALKS; one = next()) {
			met.add(one);
			if (player.map !== map || inCutSceneMode(() => eng.control)) return;
			hero.stop();
			hero.setPosition(new Point(one.Pos.x + 24, one.Pos.y + 12), true);
			player.selectAll();
			try {
				if (!(await player.talkTo(one, [], 9))) notes.push(`(${one.getScriptName()} did not talk)`);
			} catch (error) {
				notes.push(
					`talk with ${one.getScriptName()}: ${error.stack.split("\n").slice(0, 3).join(" < ")}`,
				);
			}
			await goOn(1);
			if (!player.map) notes.push(`(the talk with ${one.getScriptName()} ended the game)`);
		}
	};

	/** Where somebody who comes from outside would stand: the entrance nearest to the middle. */
	const arrival = (map) => {
		const { w, h } = map.getSize();
		const far = ({ pos }) => Math.hypot(pos.x - w / 2, pos.y - h / 2);
		const [best] = [...map.entrances].sort((a, b) => far(a) - far(b));
		return best?.pos ?? new Point(w >> 1, h >> 1);
	};

	/** A game that opens with one hero gets the five of our prepared saves beside them: nobody plays most areas alone. */
	const gatherParty = async () => {
		const [hero, second] = game.pcs;
		if (second || values.alone) return;
		const { createDebugMember, DEBUG_PARTY, standApart } = await import("@gemrb-js/scenarios");
		for (const [index, member] of DEBUG_PARTY.entries()) {
			const pc = createDebugMember(eng, member);
			game.joinParty(pc, 1 | 2); // JP_JOIN | JP_SELECT (Game.h)
			pc.updateAnimationID(false);
			player.map.addActor(pc, true);
			standApart(pc, hero.Pos, index);
		}
	};

	await goOn(3);
	for (let i = 0; i < LONGEST_OPENING && inCutSceneMode(() => eng.control); i++) await goOn(1);

	await gatherParty();

	const areas = asked.length
		? asked.map((one) => one.toUpperCase())
		: [
				...new Set(
					[...eng.key.resources.values()]
						.filter(({ type }) => type === TYPE_BY_EXT.are)
						.map(({ resRef }) => String(resRef).toUpperCase()),
				),
			].sort();
	const end = Math.min(areas.length, Number(values.from) + Number(values.count));
	const seconds = Number(values.seconds);
	process.send({ next: Number(values.from), total: areas.length });
	for (let index = Number(values.from); index < end; index++) {
		const area = areas[index];
		const before = new Map([...player.complaints].map(([text, { count }]) => [text, count]));
		const notes = [];
		try {
			const map = game.getMap(area, false);
			if (!map) throw new Error("the area does not load");
			const { x, y } = arrival(map);
			for (const pc of game.pcs) {
				pc.setBase(IE.IE_MAXHITPOINTS, 250);
				pc.setBase(IE.IE_HITPOINTS, 250);
				if (values.talk) pc.setBase(IE.IE_MINHITPOINTS, 50);
				pc.movementCommand(`LeaveArea("${area}",[${x}.${y}],0)`, runtime);
			}
			if (!(await player.until(() => player.map === map, 10)))
				notes.push("the party did not arrive");
			map.fillExplored(true);
			const { gameTime } = game;
			await goOn(seconds);
			if (game.gameTime - gameTime < seconds * 5) notes.push("the game stood still");
			if (player.map !== map) notes.push(`the party is in ${player.map?.getScriptName()} now`);
			if (!game.pcs.length) notes.push(LOST);
			await player.lookAt(game.pcs[0]?.Pos ?? new Point(x, y));
			await player.picture(join(out, `${area}.png`));
			if (values.talk) await talkToAll(map, notes);
		} catch (error) {
			notes.push(error.stack.split("\n").slice(0, 4).join(" < "));
		}
		for (const [text, { count }] of player.complaints)
			if (count > (before.get(text) ?? 0)) notes.push(text.replace(/\s+/g, " "));
		const entry = (lines) => `${area}${lines.map((one) => `\n    ${one}`).join("")}\n`;
		const report = entry(notes.filter((one) => !KNOWN.test(one)));
		process.stdout.write(report);
		appendFileSync(join(out, "report.txt"), report);
		appendFileSync(join(out, "log.txt"), entry(notes));
		process.send({ next: index + 1, total: areas.length });
		const why = game.pcs.length ? spent() : LOST;
		if (why && index + 1 < end) {
			console.log(`  (${why}: a new game for the next area)`);
			break;
		}
	}
	player.close();
	process.disconnect();
	process.exit(0);
}

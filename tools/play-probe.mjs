// SPDX-License-Identifier: GPL-2.0-or-later
// Looks into a real game while it plays, in a browser of its own.
//
//   npm run probe -- slow <scenario>    drawn pictures that took long, and what they spent it on
//   npm run probe -- reads <scenario>   files first read inside a picture, and whether the read-ahead knew them
//   npm run probe -- dice <scenario>    who rolls the game's dice; the read-ahead never may (READDICE-1)
//
//   --seconds N   how long the game plays (8)        --after N   paused seconds before that (0)
//   --again       a second visit, with the browser's own cache filled by a first one
//   --top N       slow pictures shown (7)            --url URL   with a server that is running
//
// The scenarios are those of `npm run saves -- list`. Times are of this computer: compare them with each other only,
// and run it alone.

import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { LAUNCH_ARGS, serveGame } from "./engine-gallery.mjs";

const KINDS = ["slow", "reads", "dice"];
/** A picture at 60 a second. */
const LATE_MS = 16;
/** Functions between the engine and a file that name no asker. */
const PLUMBING = /getBytesSync|getResourceStream|getFactoryResource|loadBamFactory|js:/;

/**
 * The drawn pictures of a CPU profile, the slowest first, each with the time of every function in it.
 * @param {{ nodes: object[], samples: number[], timeDeltas: number[], startTime: number }} profile
 * @param {string} body the function that draws one picture
 */
export function picturesIn({ nodes, samples, timeDeltas, startTime }, body = "frameBody") {
	const byId = new Map(nodes.map((node) => [node.id, node]));
	const parents = new Map(
		nodes.flatMap(({ id, children = [] }) => children.map((child) => [child, id])),
	);
	const pictures = [];
	let picture = null;
	let time = startTime;
	for (const [i, id] of samples.entries()) {
		time += timeDeltas[i];
		const stack = [];
		for (let at = id; at !== undefined; at = parents.get(at))
			stack.push(byId.get(at).callFrame.functionName);
		const depth = stack.indexOf(body);
		if (depth < 0) {
			picture = null;
			continue;
		}
		if (!picture) {
			picture = { ms: 0, at: (time - startTime) / 1e6, by: new Map() };
			pictures.push(picture);
		}
		const ms = (timeDeltas[i + 1] ?? 0) / 1000;
		picture.ms += ms;
		for (const name of new Set(stack.slice(0, depth)))
			picture.by.set(name, (picture.by.get(name) ?? 0) + ms);
	}
	return pictures.sort((a, b) => b.ms - a.ms);
}

/** Files that were first read inside a picture after `from`, from the log of `watchReads`. */
export function lateReads(log, from) {
	const ahead = new Set(log.filter(({ inside }) => !inside).map(({ name }) => name));
	const seen = new Set();
	const late = [];
	for (const read of log) {
		if (read.at >= from && read.inside && !seen.has(read.name))
			late.push({ ...read, known: ahead.has(read.name) });
		seen.add(read.name);
	}
	return late;
}

/** In the page: note every file the engine reads, and whether a picture was being drawn. */
function watchReads(plumbing) {
	const skip = new RegExp(plumbing);
	const next = window.requestAnimationFrame.bind(window);
	let inside = 0;
	window.requestAnimationFrame = (draw) =>
		next((time) => {
			inside++;
			try {
				draw(time);
			} finally {
				inside--;
			}
		});
	window.__probeLog = [];
	Error.stackTraceLimit = 40;
	let boot;
	Object.defineProperty(window, "__grbBoot", {
		configurable: true,
		get: () => boot,
		set(engine) {
			boot = engine;
			const { scheduler } = engine;
			const read = scheduler.getBytesSync;
			scheduler.getBytesSync = function (name, type, ...rest) {
				const at = performance.now();
				const bytes = read.call(this, name, type, ...rest);
				const callers = inside ? new Error().stack.split("\n").slice(2) : [];
				window.__probeLog.push({
					at,
					ms: performance.now() - at,
					name: `${`${name}`.toUpperCase()}.${type ?? ""}`,
					inside: inside > 0,
					asker: callers
						.map((line) =>
							line
								.trim()
								.replace(/^at (new |async )?/, "")
								.split(" ")[0]
								.split(".")
								.pop(),
						)
						.filter((caller) => caller && !caller.startsWith("http") && !skip.test(caller))
						.slice(0, 7)
						.join(" < "),
				});
				return bytes;
			};
		},
	});
}

/** In the page: count the rolls of the engine's dice, by who asked when it was the read-ahead. */
function watchDice() {
	Error.stackTraceLimit = 40;
	window.__probeRolls = {};
	window.__grbTakeDice = (seed) => {
		const { engine } = seed(5);
		const roll = engine.next;
		engine.next = function (...args) {
			const { stack } = new Error();
			const who = /\b(attempt|hurry|look|movesOf|artOfParty)\b/.test(stack)
				? `read-ahead: ${stack
						.split("\n")
						.slice(2, 12)
						.map((line) => line.trim().split(" ")[1])
						.join(" < ")}`
				: "the game";
			window.__probeRolls[who] = (window.__probeRolls[who] ?? 0) + 1;
			return roll.apply(this, args);
		};
	};
}

async function open(page, url, scenario) {
	const start = Date.now();
	await page.goto(`${url}/?${new URLSearchParams({ game: "/game", scenario })}`, {
		waitUntil: "domcontentloaded",
	});
	await page.waitForFunction(
		() =>
			window.__grbHud &&
			window.__grbControl &&
			!window.__grbBusy() &&
			new URL(location.href).searchParams.has("save"),
		null,
		{ timeout: 90_000, polling: 20 },
	);
	return Date.now() - start;
}

/** Let the game go on; an automatic pause does not stop it for longer than half a second. */
const play = (page, seconds) =>
	page.evaluate(async (halves) => {
		const from = performance.now();
		for (let i = 0; i < halves; i++) {
			window.__grbBoot.setPause(false, { forced: true, quiet: true });
			await new Promise((done) => setTimeout(done, 500));
		}
		return from;
	}, seconds * 2);

const rest = async (page, seconds) => {
	if (!seconds) return;
	await page.evaluate(() => window.__grbBoot.setPause(true, { forced: true, quiet: true }));
	await page.waitForTimeout(seconds * 1000);
};

async function slow(page, { seconds, after, top }) {
	const session = await page.context().newCDPSession(page);
	await session.send("Profiler.enable");
	await session.send("Profiler.setSamplingInterval", { interval: 400 });
	await rest(page, after);
	await session.send("Profiler.start");
	await play(page, seconds);
	const { profile } = await session.send("Profiler.stop");
	const pictures = picturesIn(profile);
	const over = (ms) => pictures.filter((picture) => picture.ms > ms).length;
	console.log(
		`${pictures.length} pictures, ${over(LATE_MS)} over ${LATE_MS} ms, ${over(LATE_MS / 2)} over ${LATE_MS / 2} ms`,
	);
	for (const { ms, at, by } of pictures.slice(0, top)) {
		const parts = [...by].sort((a, b) => b[1] - a[1]).slice(0, 20);
		console.log(
			`  ${ms.toFixed(1)} ms at ${at.toFixed(1)} s: ${parts.map(([name, part]) => `${name} ${part.toFixed(0)}`).join(", ")}`,
		);
	}
}

async function reads(page, { seconds, after }) {
	await rest(page, after);
	const from = await play(page, seconds);
	const late = lateReads(await page.evaluate(() => window.__probeLog), from);
	console.log(`${late.length} files first read inside a picture`);
	for (const { at, ms, name, known, asker } of late)
		console.log(
			`  ${((at - from) / 1000).toFixed(2)} s ${ms.toFixed(1)} ms ${name} ${known ? "read ahead too late" : "never read ahead"} ${asker}`,
		);
}

async function dice(page, { seconds }) {
	await play(page, seconds);
	const rolls = Object.entries(await page.evaluate(() => window.__probeRolls));
	for (const [who, times] of rolls) console.log(`  ${times} rolls by ${who}`);
	if (rolls.some(([who]) => who !== "the game")) process.exitCode = 1;
}

async function main() {
	const number = (value) => ({ type: "string", default: String(value) });
	const { values, positionals } = parseArgs({
		allowPositionals: true,
		options: {
			seconds: number(8),
			after: number(0),
			top: number(7),
			again: { type: "boolean", default: false },
			url: { type: "string" },
		},
	});
	const [kind, scenario] = positionals;
	if (!KINDS.includes(kind) || !scenario)
		throw new Error(`probe: say ${KINDS.join(", ")} and a scenario`);
	const wanted = {
		seconds: Number(values.seconds),
		after: Number(values.after),
		top: Number(values.top),
	};
	const { chromium } = await import("playwright");
	const server = values.url ? null : await serveGame();
	const url = values.url ?? server.url;
	const browser = await chromium.launch({ args: LAUNCH_ARGS });
	try {
		const page = await browser.newPage({ viewport: { width: 1366, height: 804 } });
		if (kind === "reads") await page.addInitScript(watchReads, PLUMBING.source);
		if (kind === "dice") await page.addInitScript(watchDice);
		if (values.again) {
			await open(page, url, scenario);
			await page.waitForTimeout(8000); // the copies into the browser's cache go on in the background
			await page.goto("about:blank");
		}
		console.log(`${scenario}: opened in ${await open(page, url, scenario)} ms`);
		await { slow, reads, dice }[kind](page, wanted);
	} finally {
		await browser.close();
		await server?.stop();
	}
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();

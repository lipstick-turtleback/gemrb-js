// SPDX-License-Identifier: GPL-2.0-or-later
// Looks into a real game while it plays, in a browser of its own.
//
//   npm run probe -- slow <scenario>    drawn pictures that took long, and what they spent it on
//   npm run probe -- parts <scenario>   what each part of the program takes of a picture, and the longest stretches of work
//   npm run probe -- reads <scenario>   files first read inside a picture, and whether the read-ahead knew them
//   npm run probe -- dice <scenario>    who rolls the game's dice; the read-ahead never may (READDICE-1)
//
//   npm run probe -- made <scenario>    enlarged pictures made in seven windows after "Prepare finer pictures"; the hero's
//                                       portrait and paperdoll are expected
//
//   npm run probe -- filter <scenario>  what the filter, each step of it, and the film grain cost on a 4K screen
//                   --filter NAME       another filter than the first one
//
//   --seconds N   how long the game plays (8)        --after N   paused seconds before that (0)
//   --again       a second visit, with the browser's own cache filled by a first one
//   --top N       slow pictures shown (7)            --url URL   with a server that is running
//
// The scenarios are those of `npm run saves -- list`. Times are of this computer: compare them with each other only,
// and run it alone.

import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { servePage } from "@gemrb-js/game/serve-page";
import { LAUNCH_ARGS } from "@gemrb-js/test-kit/browser";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";

const KINDS = ["slow", "parts", "reads", "dice", "made", "filter"];
/** A 4K screen. Playwright's own way to double the pixels does not reach the canvas's measured size. */
const SCREEN_4K = ["--force-device-scale-factor=2", "--window-size=1920,1080"];
/** A picture at 60 a second. */
const LATE_MS = 16;
/** Functions between the engine and a file that name no asker. */
const PLUMBING = /getBytesSync|getResourceStream|getFactoryResource|loadBamFactory|js:/;

/**
 * The drawn pictures of a CPU profile, the slowest first, each with the time of every function in it.
 * @param {{ nodes: object[], samples: number[], timeDeltas: number[], startTime: number }} profile
 * @param {string} body the function that draws one picture
 */
export function picturesIn({ nodes, samples, timeDeltas, startTime }, body = "drawFrame") {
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

/** `packages/engine/src/core/Scriptable/Actor.js` → `engine core/Scriptable` */
export const partOf = (file) =>
	file
		.replace(/^(\.\.\/)+/, "")
		.replace(/^packages\/([^/]+)\/src\/(.*)$/, (_, name, rest) =>
			name === "engine" ? `engine ${rest.split("/").slice(0, 2).join("/")}` : name,
		)
		.replace(/^node_modules\/([^/]+)\/.*$/, "$1");

/**
 * The time of a CPU profile by part of the program, and its longest stretches without a pause, in ms.
 * @param {{ nodes: object[], samples: number[], timeDeltas: number[] }} profile
 * @param {(frame: object) => string} fileOf the file of a function; "" for one of the browser, which counts for its caller
 */
export function partsIn({ nodes, samples, timeDeltas }, fileOf) {
	const byId = new Map(nodes.map((node) => [node.id, node.callFrame]));
	const parents = new Map(
		nodes.flatMap(({ id, children = [] }) => children.map((child) => [child, id])),
	);
	const add = (sums, key, ms) => sums.set(key, (sums.get(key) ?? 0) + ms);
	const known = new Map();
	const look = (id) => {
		if (known.has(id)) return known.get(id);
		const own = byId.get(id).functionName;
		const names = new Set();
		let file = "";
		for (let at = id; at !== undefined; at = parents.get(at)) {
			names.add(byId.get(at).functionName);
			file ||= fileOf(byId.get(at));
		}
		const part = /^\((idle|garbage collector|program)\)$/.test(own)
			? own.slice(1, -1)
			: partOf(file) || "browser";
		known.set(id, { part, names });
		return known.get(id);
	};
	const parts = new Map();
	const stretches = [];
	let stretch = null;
	for (const [i, id] of samples.entries()) {
		const ms = (timeDeltas[i + 1] ?? 0) / 1000;
		const { part, names } = look(id);
		add(parts, part, ms);
		if (part === "idle") {
			stretch = null;
			continue;
		}
		if (!stretch) {
			stretch = { ms: 0, by: new Map() };
			stretches.push(stretch);
		}
		stretch.ms += ms;
		for (const name of names) add(stretch.by, name, ms);
	}
	return { parts, stretches: stretches.sort((a, b) => b.ms - a.ms) };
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

async function open(page, url, scenario, more = {}) {
	const start = Date.now();
	await page.goto(`${url}/?${new URLSearchParams({ game: "/game", scenario, ...more })}`, {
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

async function profileOf(page, { seconds, after }) {
	const session = await page.context().newCDPSession(page);
	await session.send("Profiler.enable");
	await session.send("Profiler.setSamplingInterval", { interval: 400 });
	await rest(page, after);
	await session.send("Profiler.start");
	await play(page, seconds);
	return (await session.send("Profiler.stop")).profile;
}

/** The file of each line of a bundle: esbuild names it in a comment before its code. */
export function filesOfLines(bundle) {
	let file = "";
	return bundle.split("\n").map((line) => {
		file = /^\s*\/\/ (\S+\.(?:mjs|jsx?))$/.exec(line)?.[1] ?? file;
		return file;
	});
}

async function parts(page, { seconds, after, top }) {
	const profile = await profileOf(page, { seconds, after });
	const urls = new Set(profile.nodes.map(({ callFrame }) => callFrame.url));
	const lines = new Map();
	for (const url of urls)
		if (url.startsWith("http")) lines.set(url, filesOfLines(await (await fetch(url)).text()));
	const count = Math.max(1, picturesIn(profile).length);
	const { parts, stretches } = partsIn(
		profile,
		({ url, lineNumber }) => lines.get(url)?.[lineNumber] ?? "",
	);
	const idle = parts.get("idle") ?? 0;
	parts.delete("idle");
	const list = [...parts].sort((a, b) => b[1] - a[1]);
	const busy = list.reduce((sum, [, ms]) => sum + ms, 0);
	console.log(
		`${count} pictures, ${(busy / count).toFixed(1)} ms of work for each, busy ${Math.round((busy / (busy + idle)) * 100)} % of the time`,
	);
	for (const [part, ms] of list.slice(0, 16))
		console.log(`  ${(ms / count).toFixed(2)} ms ${part}`);
	console.log("the longest stretches of work");
	for (const { ms, by } of stretches.slice(0, top)) {
		const names = [...by].filter(([name]) => name && !/^\((root|anonymous)\)$/.test(name));
		const most = names.sort((a, b) => b[1] - a[1]).slice(0, 14);
		console.log(
			`  ${ms.toFixed(0)} ms: ${most.map(([name, part]) => `${name} ${part.toFixed(0)}`).join(", ")}`,
		);
	}
}

async function slow(page, { seconds, after, top }) {
	const profile = await profileOf(page, { seconds, after });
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

/** In the page: the names of the pictures kept, `recipe,width,height[,to width,to height],print`. */
const keptPictures = () =>
	Promise.all(
		["windows", "icons"].map(
			(kind) =>
				new Promise((resolve, reject) => {
					const opening = indexedDB.open(`grb-twins-${kind}`);
					opening.onerror = () => reject(opening.error);
					opening.onsuccess = () => {
						const db = opening.result;
						const keys = db.transaction("list").objectStore("list").getAllKeys();
						keys.onsuccess = () => {
							db.close();
							resolve(keys.result.map((key) => `${kind} ${key}`));
						};
						keys.onerror = () => reject(keys.error);
					};
				}),
		),
	).then((lists) => lists.flat());

async function prepare(page, url) {
	await page.goto(`${url}/?game=/game&prepare=1`, { waitUntil: "domcontentloaded" });
	await page.locator('[data-prepare="start"]').click({ timeout: 60_000 });
	const play = page.locator('[data-prepare="play"]');
	await play.waitFor({ state: "visible", timeout: 240_000 });
	const text = (place) => page.locator(place).textContent();
	console.log(`${await text("#prepare-title")}: ${await text('[data-prepare="total"]')}`);
}

async function made(page) {
	let before = page.keptBefore;
	const step = async (name) => {
		await page.waitForTimeout(3000); // the writing comes after the showing
		const now = await page.evaluate(keptPictures);
		const known = new Set(before);
		const fresh = now
			.filter((key) => !known.has(key))
			.map((key) => key.replace(/^(\w+) [^,]*,(.*),[^,]*$/, "$1 $2"));
		console.log(`  ${name}: ${fresh.join("; ") || "nothing made"}`);
		before = now;
	};
	await step("the screen");
	for (const key of "irwpjmo") {
		await page.keyboard.press(key);
		await step(`key ${key}`);
		await page.keyboard.press("Escape");
		await page.waitForTimeout(700);
	}
}

/** The middle one of some times: a wait for something else counts little. */
export function median(times) {
	const sorted = times.toSorted((a, b) => a - b);
	return sorted[sorted.length >> 1];
}

/**
 * In the page: the time of one filtered picture, with all its steps and with each step left out. Every time is that of a
 * row of pictures up to the moment when the graphics card has drawn them, divided by their number.
 */
function timeFilter({ rounds, row }) {
	const post = window.__grbShader;
	const gl = post.canvas.getContext("webgl2");
	const { drawArrays, texSubImage2D } = gl;
	const pixel = new Uint8Array(4);
	const drawn = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
	let steps = 0;
	let without = null; // the step that is left out
	gl.drawArrays = (...args) => {
		if (without !== steps) drawArrays.apply(gl, args);
		steps++;
	};
	gl.texSubImage2D = (...args) => {
		if (without !== "copy") texSubImage2D.apply(gl, args);
	};
	const picture = () => {
		steps = 0;
		post.setParam("probe", performance.now()); // else the same picture is not drawn again
		post.render();
	};
	picture();
	const count = steps;
	const kinds = [null, "copy", ...Array(count).keys()];
	const times = kinds.map(() => []);
	for (let round = 0; round < rounds; round++)
		for (const [i, kind] of kinds.entries()) {
			without = kind;
			picture();
			drawn();
			const start = performance.now();
			for (let n = 0; n < row; n++) picture();
			drawn();
			times[i].push((performance.now() - start) / row);
		}
	delete gl.drawArrays;
	delete gl.texSubImage2D;
	const size = (canvas) => `${canvas.width}×${canvas.height}`;
	return {
		times,
		count,
		from: size(document.getElementById("view")),
		to: size(post.canvas),
		names: post.names,
	};
}

/**
 * In the page: a worker that keeps the graphics card busy with one and the same drawing and counts how often it gets
 * done. What the page itself takes from the card is missing there. `window.__probeCard(ms)` gives the time of one.
 */
function startCardMeter() {
	const work = () => {
		const gl = new OffscreenCanvas(1024, 1024).getContext("webgl2");
		const program = gl.createProgram();
		for (const [type, source] of [
			[
				gl.VERTEX_SHADER,
				"#version 300 es\nvoid main() { gl_Position = vec4(ivec2(gl_VertexID & 1, gl_VertexID >> 1) * 4 - 1, 0, 1); }",
			],
			[
				gl.FRAGMENT_SHADER,
				"#version 300 es\nprecision highp float; out vec4 c; void main() { float x = gl_FragCoord.x; for (int i = 0; i < 60; i++) x = sin(x + gl_FragCoord.y); c = vec4(x); }",
			],
		]) {
			const shader = gl.createShader(type);
			gl.shaderSource(shader, source);
			gl.compileShader(shader);
			gl.attachShader(program, shader);
		}
		gl.linkProgram(program);
		gl.useProgram(program);
		const pixel = new Uint8Array(4);
		globalThis.onmessage = ({ data }) => {
			const start = performance.now();
			let count = 0;
			let now = start;
			for (; now - start < data; now = performance.now()) {
				gl.drawArrays(gl.TRIANGLES, 0, 3);
				gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
				count++;
			}
			postMessage((now - start) / count);
		};
	};
	const worker = new Worker(URL.createObjectURL(new Blob([`(${work})()`])));
	window.__probeCard = (ms) =>
		new Promise((done) => {
			worker.onmessage = ({ data }) => done(data);
			worker.postMessage(ms);
		});
}

async function filter(page, { seconds }) {
	await rest(page, 1);
	const { times, count, from, to, names } = await page.evaluate(timeFilter, { rounds: 7, row: 24 });
	const [all, copy, ...steps] = times.map(median);
	const ms = (time) => `${time.toFixed(2)} ms`;
	const screen = await page.evaluate(
		() => `${innerWidth * devicePixelRatio}×${innerHeight * devicePixelRatio}`,
	);
	console.log(
		`${names.join(", ")} on a screen of ${screen}: ${from} to ${to}, ${ms(all)} a picture, ${count} steps`,
	);
	console.log(`  copy of the game's picture ${ms(all - copy)}`);
	for (const [i, time] of steps.entries()) console.log(`  step ${i + 1} ${ms(all - time)}`);
	// the whole page, in turns, so that a slower moment touches all of them alike
	await page.evaluate(startCardMeter);
	const kinds = [
		["neither", false, false],
		["the grain", false, true],
		["the filter", true, false],
		["both", true, true],
	];
	const seen = kinds.map(() => []);
	const rounds = 5;
	for (let round = 0; round < rounds; round++)
		for (const [i, [, shader, grain]] of kinds.entries()) {
			await page.evaluate(
				([shader, grain]) => {
					window.__grbShader.setEnabled(shader);
					document.querySelector(".film-grain").hidden = !grain;
				},
				[shader, grain],
			);
			await page.waitForTimeout(200);
			seen[i].push(
				await page.evaluate((wait) => window.__probeCard(wait), (seconds * 1000) / rounds),
			);
		}
	const [plain, ...others] = seen.map(median);
	console.log(
		`  part of the graphics card's time that the paused page takes more than without them (${ms(plain)} a task):`,
	);
	for (const [i, time] of others.entries())
		console.log(`    ${kinds[i + 1][0]}: ${((1 - plain / time) * 100).toFixed(1)}%`);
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
			filter: { type: "string" },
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
	const server = values.url
		? null
		: await servePage(process.env.GRB_DEV_GAME ?? gameFolder("Baldur's Gate II Enhanced Edition"));
	const url = values.url ?? server.url;
	const at4K = kind === "filter";
	const browser = await chromium.launch({
		args: [...LAUNCH_ARGS, ...(at4K ? SCREEN_4K : [])],
	});
	try {
		const page = await browser.newPage(
			at4K ? { viewport: null } : { viewport: { width: 1366, height: 804 } },
		);
		if (kind === "reads") await page.addInitScript(watchReads, PLUMBING.source);
		if (kind === "dice") await page.addInitScript(watchDice);
		if (values.again) {
			await open(page, url, scenario);
			await page.waitForTimeout(8000); // the copies into the browser's cache go on in the background
			await page.goto("about:blank");
		}
		if (kind === "made") {
			await prepare(page, url);
			page.keptBefore = await page.evaluate(keptPictures);
		}
		console.log(
			`${scenario}: opened in ${await open(page, url, scenario, at4K && values.filter ? { shader: values.filter } : {})} ms`,
		);
		await { slow, parts, reads, dice, made, filter }[kind](page, wanted);
	} finally {
		await browser.close();
		await server?.stop();
	}
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();

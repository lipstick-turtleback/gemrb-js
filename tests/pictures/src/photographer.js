// SPDX-License-Identifier: GPL-2.0-or-later
// Opens a scene in a browser, does its steps and takes its picture. The page is the bare one (../page), or the web page with
// everything switched off that makes a picture finer.

import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
	addressWith,
	dropCache,
	encodeWebp,
	LAUNCH_ARGS,
	late,
	startDrawing,
} from "@gemrb-js/test-kit/browser";
import { createMeasure } from "@gemrb-js/test-kit/measure-windows";
import { SETTINGS } from "../page/settings.js";
import { EXPECTED } from "./known.js";
import { failureOf, PICTURES } from "./places.js";
import { describeSetup, pretty } from "./setup.js";
import { holdTheClock, holdTheDice } from "./stage.js";

export const TODAY = Date.UTC(2026, 0, 1, 12); // every scene starts at the same moment

/** A window with the scene's size, clock and dice still to come. The settings are for the web page; the bare one has them itself. */
export async function openPage(chromium, profile, [width, height]) {
	const context = await chromium.launchPersistentContext(profile, {
		viewport: { width, height },
		args: LAUNCH_ARGS,
	});
	await context.addInitScript((settings) => {
		if (new URLSearchParams(location.search).has("firstRun"))
			localStorage.removeItem("grb.config.ini");
		else localStorage.setItem("grb.config.ini", settings);
	}, SETTINGS);
	await context.addInitScript(holdTheDice);
	const page = context.pages()[0];
	await dropCache(page);
	return { context, page };
}

/** The bare page knows only `scenario` and `frame`; the rest switches off what the web page adds. */
export const address = (url, game, query) =>
	`${url}/?${new URLSearchParams({
		game,
		shader: "off",
		density: "1",
		grain: "0",
		iconlines: "0",
		outline: "0",
		circles: "1",
		fineart: "0",
		...query,
	})}`;

/** Build the save and return its address: the page would go there itself. */
export async function buildSave(chromium, profile, url, game, id) {
	const { context, page } = await openPage(chromium, profile, [1366, 768]);
	try {
		const ready = addressWith(page, "save");
		await page.goto(address(url, game, { scenario: id }), { waitUntil: "domcontentloaded" });
		return await Promise.race([ready, late(180_000, `the save '${id}' was not built`)]);
	} finally {
		await context.close();
	}
}

/** Somebody speaks: answer with the first line, and press Enter for Continue, until they are done. */
export async function hearOut(page) {
	const speaks = () => page.evaluate(() => (window.__grbControl.getDialogueFlags() & 1) !== 0);
	let presses = 0;
	while (await speaks()) {
		if (++presses > 40) throw new Error("release check: the conversation does not end");
		await page.keyboard.press(presses % 2 ? "Enter" : "1");
		await page.evaluate(() => window.__stage.play(100));
	}
	return presses > 0;
}

/** Run one step of a scene: the player's hands, the clock, or a function inside the page. */
export async function runStep(page, step) {
	const [verb, value] = Object.entries(step)[0];
	const point = async (at) =>
		Array.isArray(at) ? at : page.evaluate((wanted) => window.__stage.find(wanted), at);
	if (verb === "play") return page.evaluate((ms) => window.__stage.play(ms), value);
	if (verb === "talk") {
		if (await hearOut(page)) await page.evaluate((ms) => window.__stage.play(ms), value);
		return hearOut(page);
	}
	if (verb === "key") await page.keyboard.press(value);
	else if (verb === "hold") await page.keyboard.down(value);
	else if (verb === "type") await page.keyboard.type(value);
	else if (verb === "click") await page.mouse.click(...(await point(value)));
	else if (verb === "right") await page.mouse.click(...(await point(value)), { button: "right" });
	else if (verb === "mouse") await page.mouse.move(...(await point(value)));
	else if (verb === "wheel") await page.mouse.wheel(0, value);
	else if (verb === "drag") {
		await page.mouse.move(...value[0]);
		await page.mouse.down();
		await page.evaluate(() => window.__stage.play(100));
		await page.mouse.move(...value[1], { steps: 6 });
	} else if (verb === "run") {
		const [run, arg] = Array.isArray(value) ? value : [value];
		await page.evaluate(
			([source, given]) => {
				// biome-ignore lint/security/noGlobalEval: the scene list is this repository's own code
				return window.eval(`(${source})`)(window.__stage.g, given);
			},
			[run.toString(), arg ?? null],
		);
	} else throw new Error(`release check: unknown step ${JSON.stringify(step)}`);
	return page.evaluate(() => window.__stage.play(300));
}

/** Twelve moments of one fight, in reading order: the middle of the view after so many milliseconds each. */
async function strip(context, page, { frame: [width, height], moments }, note) {
	const view = await page.locator("#view").boundingBox();
	const [w, h, columns, gap] = [400, 300, 4, 2];
	const spot = await page.evaluate(() => window.__stage.g.spotInView());
	// As near to the fight as the bars at the sides (80) and at the bottom (180) allow.
	const within = (at, most, size) => Math.round(Math.max(0, Math.min(at - size / 2, most - size)));
	const clip = {
		x: view.x + 80 + within(spot.x - 80, width - 160, w),
		y: view.y + within(spot.y, height - 180, h),
		width: w,
		height: h,
	};
	const shots = [];
	let now = 0;
	for (const at of moments) {
		await page.evaluate((ms) => window.__stage.play(ms), at - now);
		now = at;
		await hearOut(page); // the game stands still while somebody speaks
		shots.push((await page.screenshot({ clip })).toString("base64"));
	}
	// A strip of one repeated frame is no picture of a spell: it means the order did nothing (a
	// foe the object filter never matched, a spell the game refused), and committing it would put a
	// useless picture in `approved/`. Refuse it and say so; a strip that moves but slowly is only a
	// note, since a few effects animate late.
	const distinct = new Set(shots).size;
	if (distinct === 1)
		throw new Error(`the strip is one frame repeated ${shots.length} times: nothing happened`);
	if (distinct < shots.length / 2)
		note(
			`the strip hardly moves (${distinct} of ${shots.length} frames differ); is the game paused?`,
		);
	const rows = Math.ceil(shots.length / columns);
	const sheet = await context.newPage();
	await sheet.setViewportSize({
		width: columns * (w + gap) - gap,
		height: rows * (h + gap) - gap,
	});
	await sheet.setContent(
		`<body style="margin:0;background:#000;display:grid;grid:auto-flow ${h}px/repeat(${columns},${w}px);gap:${gap}px">${shots
			.map((png) => `<img src="data:image/png;base64,${png}">`)
			.join("")}`,
	);
	return sheet.screenshot();
}

/** Photograph one scene and write what the engine logged and what does not fit. */
async function take(chromium, profile, url, game, save, scene) {
	const { context, page } = await openPage(chromium, profile, scene.frame);
	const log = new Map();
	const note = (line) => log.set(line, (log.get(line) ?? 0) + 1);
	page.on("pageerror", (error) => note(`the page threw: ${error.message}`));
	page.on("console", (message) => {
		if (message.type() !== "error" && message.type() !== "warning") return;
		const text = message
			.text()
			.replace(/%c/g, "")
			.split("\n")[0]
			.replace(/^\S+ (warning|error)\s+/, "")
			.replace(/ \(requested by .*/, "")
			.slice(0, 260)
			.trim();
		if (!EXPECTED.test(text)) note(`${message.type()}: ${text}`);
	});
	try {
		await page.addInitScript(holdTheClock, { start: TODAY, seed: 1 });
		await page.addInitScript({ content: `window.__grbCreateMeasure = ${createMeasure}` });
		const query = { frame: scene.frame.join("x") };
		if (scene.firstRun) query.firstRun = "1";
		const target = new URL(save ?? address(url, game, {}));
		for (const [key, value] of Object.entries(query)) target.searchParams.set(key, value);
		await page.goto(target.href, { waitUntil: "domcontentloaded" });
		await page.waitForFunction(() => window.__stage.ready(), null, { timeout: 150_000 });
		await page.bringToFront();
		await startDrawing(page, scene.frame);
		await page.evaluate(() => window.__stage.play(500));
		await page.mouse.move(scene.frame[0] - 94, scene.frame[1] - 23); // off the map, on no button
		await page.evaluate(() => window.__stage.play(500));
		for (const step of scene.steps) await runStep(page, step);
		const png = scene.moments
			? await strip(context, page, scene, note)
			: await page.screenshot({ clip: await page.locator("#view").boundingBox() });
		const seen = await page.evaluate((expected) => window.__stage.report(expected), scene.expected);
		writeFileSync(join(PICTURES, `${scene.id}.png`), png);
		encodeWebp(join(PICTURES, `${scene.id}.png`));
		const lines = [...log].map(([line, times]) => (times > 1 ? `${line} (×${times})` : line));
		writeFileSync(
			join(PICTURES, `${scene.id}.json`),
			`${pretty({ ...describeSetup(scene), ...seen, log: lines })}\n`,
		);
	} finally {
		await context.close();
	}
}

/** One save and its scenes, in a process of its own: a game takes much of the guard's 4 GB. */
export async function takeGroup(url, game, scenes) {
	const { chromium } = await import("playwright");
	const profile = mkdtempSync(join(tmpdir(), "grb-release-"));
	let failed = 0;
	try {
		const { save } = scenes[0];
		const saved = save ? await buildSave(chromium, profile, url, game, save) : null;
		for (const scene of scenes) {
			const start = Date.now();
			const failure = failureOf(scene.id);
			rmSync(failure, { force: true });
			try {
				await take(chromium, profile, url, game, saved, scene).catch((error) => {
					console.error(`${scene.id}: ${error.message.split("\n")[0]}; trying once more`);
					return take(chromium, profile, url, game, saved, scene);
				});
				console.log(`release check: ${scene.id} (${Math.round((Date.now() - start) / 1000)} s)`);
			} catch (error) {
				failed++;
				writeFileSync(failure, error.message);
				console.error(`release check: ${scene.id} FAILED: ${error.message}`);
			}
		}
	} finally {
		rmSync(profile, { recursive: true, force: true });
	}
	if (failed) process.exitCode = 1;
}

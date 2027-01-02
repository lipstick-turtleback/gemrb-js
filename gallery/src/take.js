// SPDX-License-Identifier: GPL-2.0-or-later
// Retakes the gallery: every scene of `../scenes/` is loaded, set up and photographed in a real browser, so the pictures
// can follow the engine as it improves. It opens the finished web page by its address, as a visitor would.
//
//   npm run gallery                  every scene
//   npm run gallery -- <id>…         only these
//   npm run gallery -- --films       the films, and not the pictures
//   npm run gallery -- --list        what there is
//   npm run gallery -- --out DIR     somewhere else, to compare with the committed pictures
//   npm run gallery -- --url URL     with a server that is running, which several runs may share
//
// The browser is its own: the pages, saves and settings of a running browser are not touched.

import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { servePage } from "@gemrb-js/game/serve-page";
import {
	addressWith,
	dropCache,
	encodeWebp,
	LAUNCH_ARGS,
	late,
	startDrawing,
} from "@gemrb-js/test-kit/browser";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import { film, listen } from "./film.js";
import { GALLERY, readGallery, writePictures } from "./scenes.js";
import { runStep } from "./steps.js";

const PICTURES = join(GALLERY, "pictures");
/** Git keeps every version of a film for good: commit a new take only when it is clearly better. */
const FILMS = join(GALLERY, "videos");

/** Save what the page shows as a picture of the gallery, no wider than the scene's `width`. */
async function shoot(page, { folder, width = Infinity }, out, id) {
	const clip = await page.locator("#view").boundingBox();
	mkdirSync(join(out, folder), { recursive: true });
	const png = join(out, folder, `${id}.png`);
	writeFileSync(png, await page.screenshot({ clip }));
	encodeWebp(png, clip.width > width ? ["-resize", String(width), "0"] : []);
}

async function photograph(chromium, url, scene, out) {
	// The game draws 1366×768 unless a scene asks for another `frame`; the page fits it to the window.
	const [width, height] = scene.window;
	// A profile on disk: a private window would keep the game's saves in memory.
	const profile = mkdtempSync(join(tmpdir(), "grb-gallery-"));
	const open = async () => {
		const opened = await chromium.launchPersistentContext(profile, {
			viewport: { width, height },
			args: LAUNCH_ARGS,
			...(scene.film ? { channel: "chrome" } : {}), // it has the hardware video encoder
		});
		// The first enemy in sight would pause the game, and a paused world is grey.
		await opened.addInitScript(() => {
			if (localStorage.getItem("grb.config.ini") === null)
				localStorage.setItem("grb.config.ini", "[Game Options]\nAuto Pause State = 0\n");
		});
		return opened;
	};
	let context = await open();
	try {
		let page = context.pages()[0];
		await dropCache(page);
		const query = new URLSearchParams({
			game: "/game",
			scenario: scene.scenario,
			shader: "off",
			// what a scene does not name is off, whatever the page starts with
			density: "1",
			grain: "0",
			outline: "0",
			circles: "1",
			fineart: "0",
			iconlines: scene.params?.outline ?? "0",
			...scene.params,
		});
		// The page builds the scenario's save and then reloads onto it, which holds two games in
		// memory at once. That reload is caught here and opened in a browser of its own.
		const ready = addressWith(page, "save");
		await page.goto(`${url}/?${query}`, { waitUntil: "domcontentloaded" });
		const save = await Promise.race([ready, late(180_000, "the scenario's save was not built")]);
		await context.close();
		context = await open();
		page = context.pages()[0];
		await dropCache(page);
		if (scene.film) await page.addInitScript(listen);
		const opened = new URL(save);
		opened.searchParams.set("shader", scene.shader);
		await page.goto(opened.href, { waitUntil: "domcontentloaded" });
		await page.waitForFunction(() => window.__grbHud && window.__grbControl, null, {
			timeout: 150_000,
		});
		await page.bringToFront();
		await startDrawing(page, scene.window);
		// A place that greets the party with a chapter's text waits for the player to close it.
		await page
			.waitForFunction(
				(open) => Boolean(window.__grbHud.manager.modalWindow()) === open,
				scene.opensWithText === true,
				{ timeout: 60_000 },
			)
			.catch(async (error) => {
				const seen = join(tmpdir(), `gallery-${scene.id}-failed.png`);
				await page.screenshot({ path: seen });
				throw new Error(`gallery: ${scene.id} did not settle, see ${seen}`, { cause: error });
			});
		await page.addStyleTag({ content: "#perf, #topbar { display: none !important }" });
		await page.waitForTimeout(1500);
		for (const step of scene.steps) {
			if (step.shoot) await shoot(page, scene, out, step.shoot);
			else await runStep(page, step);
		}
		await page.waitForTimeout(scene.film ? 400 : 1000); // enlarged art follows within a second
		if (scene.film) return await film(page, scene, out);
		await shoot(page, scene, out, scene.id);
	} finally {
		await context.close();
		rmSync(profile, { recursive: true, force: true });
	}
}

async function take(url, scene, out) {
	const { chromium } = await import("playwright");
	// A hidden browser now and then never draws a frame after it opens; a new one does.
	await photograph(chromium, url, scene, out).catch((error) => {
		console.error(`${error.message}; trying once more`);
		return photograph(chromium, url, scene, out);
	});
	console.log(`gallery: ${scene.id}`);
}

/** Serve the game, photograph one scene and stop. */
async function takeOne(scene, out) {
	const folder = gameFolder(scene.game);
	if (!existsSync(folder)) throw new Error(`gallery: ${scene.id} needs the game in ${folder}`);
	const server = await servePage(folder);
	try {
		await take(server.url, scene, out);
	} finally {
		await server.stop();
	}
}

const OPTIONS = /** @type {const} */ ({
	films: { type: "boolean", default: false },
	list: { type: "boolean" },
	out: { type: "string" },
	url: { type: "string" },
});

async function main(args) {
	const { values: options, positionals: wanted } = parseArgs({
		args,
		options: OPTIONS,
		allowPositionals: true,
	});
	const { films, url } = options;
	const all = readGallery();
	const scenes = all.filter((scene) => Boolean(scene.film) === films);
	if (options.list) {
		for (const { id, title } of scenes) console.log(`${id.padEnd(44)} ${title}`);
		return;
	}
	const unknown = wanted.filter((id) => !scenes.some((scene) => scene.id === id));
	if (unknown.length) throw new Error(`gallery: no scene ${unknown.join(", ")} (try --list)`);
	const out = resolve(options.out ?? (films ? FILMS : PICTURES));
	mkdirSync(out, { recursive: true });
	if (out === PICTURES) {
		const readme = join(GALLERY, "README.md");
		writeFileSync(readme, writePictures(readFileSync(readme, "utf8"), scenes));
	}

	const chosen = wanted.length ? scenes.filter((scene) => wanted.includes(scene.id)) : scenes;
	if (chosen.length === 1) return url ? take(url, chosen[0], out) : takeOne(chosen[0], out);
	// A process per scene: a game takes most of the memory guard's 4 GB, and gives it all back.
	let failed = 0;
	for (const scene of chosen) {
		const run = spawnSync(
			process.execPath,
			[
				"--max-old-space-size=1024",
				fileURLToPath(import.meta.url),
				scene.id,
				"--out",
				out,
				...(films ? ["--films"] : []),
				...(url ? ["--url", url] : []),
			],
			{ stdio: "inherit" },
		);
		if (run.status !== 0) failed++;
	}
	if (failed) throw new Error(`gallery: ${failed} of ${chosen.length} scenes failed`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main(process.argv.slice(2));

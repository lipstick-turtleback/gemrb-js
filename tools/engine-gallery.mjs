// SPDX-License-Identifier: GPL-2.0-or-later
// Retake the engine gallery: every scene of `_engine_gallery_/scenes.json` is loaded, set up and
// photographed in a real browser, so the pictures can follow the engine as it improves.
//
//   npm run gallery                  every scene
//   npm run gallery -- <id>…         only these
//   npm run gallery -- --list        what there is
//   npm run gallery -- --out DIR     somewhere else, to compare with the committed pictures
//
// The scene format is described in `_engine_gallery_/README.md`. The browser is its own: the
// pages, saves and settings of a running browser are not touched.

import { execFileSync, spawn, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const repo = fileURLToPath(new URL("..", import.meta.url));
export const GALLERY = join(repo, "_engine_gallery_");
export const STEPS = new Set(
	"act center click close explore key mouse pause press select wait".split(" "),
);

const LAUNCH_ARGS = [
	process.platform === "darwin" ? "--use-angle=metal" : "--enable-gpu",
	"--js-flags=--max-old-space-size=768", // the page's own share of the guard's 4 GB
	// Now and then a new window was taken for a hidden one and never drew a frame.
	"--disable-backgrounding-occluded-windows",
	"--disable-renderer-backgrounding",
];

/** The scenes with the file's defaults filled in. Throws on anything the runner cannot do. */
export function readScenes(text) {
	const { defaults = {}, scenes } = JSON.parse(text);
	const ids = new Set();
	return scenes.map((raw) => {
		const scene = { steps: [], ...defaults, ...raw };
		if (!/^[a-z0-9-]+$/.test(scene.id ?? ""))
			throw new Error(`gallery: bad scene id '${scene.id}'`);
		if (ids.has(scene.id)) throw new Error(`gallery: scene '${scene.id}' is listed twice`);
		ids.add(scene.id);
		for (const key of ["group", "title", "scenario", "shader"])
			if (typeof scene[key] !== "string") throw new Error(`gallery: ${scene.id} has no ${key}`);
		if (scene.window?.length !== 2) throw new Error(`gallery: ${scene.id} has no window`);
		for (const step of scene.steps) {
			const [verb, ...more] = Object.keys(step);
			if (more.length || !STEPS.has(verb))
				throw new Error(`gallery: ${scene.id} has an unknown step ${JSON.stringify(step)}`);
		}
		return scene;
	});
}

/** The README with its picture lists written from the scenes. */
export function writePictures(readme, scenes) {
	const groups = Map.groupBy(scenes, (scene) => scene.group);
	const lists = [...groups].map(
		([group, members]) =>
			`### ${group}\n\n${members.map((s) => `**${s.title}**\n\n![${s.title}](${s.id}.webp)\n`).join("\n")}`,
	);
	const [before, rest] = readme.split("<!-- pictures -->");
	const after = rest?.split("<!-- /pictures -->")[1];
	if (after === undefined) throw new Error("gallery: the README has lost its picture markers");
	return `${before}<!-- pictures -->\n\n${lists.join("\n")}\n<!-- /pictures -->${after}`;
}

/** Run one step of a scene on the open page. */
async function runStep(page, step) {
	const [[verb, value]] = Object.entries(step);
	const toPage = ([x, y]) =>
		page.evaluate(
			([gx, gy]) => {
				const box = document.getElementById("view").getBoundingClientRect();
				const { w, h } = window.__grbHud.manager.screen;
				return [box.left + (gx * box.width) / w, box.top + (gy * box.height) / h];
			},
			[x, y],
		);
	if (verb === "wait") return page.waitForTimeout(value);
	if (verb === "key") await page.keyboard.press(value);
	else if (verb === "click") await page.mouse.click(...(await toPage(value)));
	else if (verb === "mouse") await page.mouse.move(...(await toPage(value)));
	else if (verb === "press") {
		const at = await page.evaluate((label) => {
			const { manager } = window.__grbHud;
			const modal = manager.modalWindow();
			for (const win of modal ? [modal] : manager.windows)
				for (const c of win.controls) {
					const text = String(c.text ?? "").replace(/\s+/g, " ");
					if (!c.isVisible() || text.toLowerCase() !== label.toLowerCase()) continue;
					const p = c.convertPointToScreen({
						x: Math.trunc(c.frame.w / 2),
						y: Math.trunc(c.frame.h / 2),
					});
					return [p.x, p.y];
				}
			return null;
		}, value);
		if (!at) throw new Error(`no visible button '${value}'`);
		await page.mouse.click(...(await toPage(at)));
	} else
		await page.evaluate(
			([name, arg]) => {
				const { game } = window.__grbBoot;
				const gc = window.__grbControl;
				const area = game.getCurrentArea();
				if (name === "explore") area.fillExplored(true);
				else if (name === "pause") window.__grbBoot.setPause(arg, { forced: true, quiet: true });
				else if (name === "center") {
					const { x, y } = game.pcs[0].Pos;
					gc.moveViewportTo({ x: x + arg[0], y: y + arg[1] }, true, 0);
				} else if (name === "select") {
					const pcs = arg === "all" ? game.pcs : [game.pcs[arg]];
					game.selectActor(null, false, 0);
					for (const pc of pcs) game.selectActor(pc, true, 0);
				} else if (name === "close") window.__grbHud.manager.modalWindow()?.close();
				else if (name === "act") {
					const action = window.__grbBoot.guiScriptSvc().gs.generateAction(arg.do);
					if (!action) throw new Error(`the script action does not parse: ${arg.do}`);
					game.pcs[arg.by ?? 0].addAction(action);
				}
			},
			[verb, value],
		);
	await page.waitForTimeout(600);
}

/** The browser would keep every game file it reads in memory as well. */
async function dropCache(page) {
	const devtools = await page.context().newCDPSession(page);
	await devtools.send("Network.setCacheDisabled", { cacheDisabled: true });
}

const late = (ms, what) =>
	new Promise((_done, fail) => {
		setTimeout(() => fail(new Error(what)), ms).unref();
	});

/** A new window now and then draws no frame at all until it changes size. */
async function startDrawing(page, [width, height]) {
	const draws = () =>
		page.evaluate(
			() =>
				new Promise((done) => {
					requestAnimationFrame(() => requestAnimationFrame(() => done(true)));
					setTimeout(() => done(false), 2000);
				}),
		);
	for (let tries = 0; tries < 5; tries++) {
		if (await draws()) return;
		await page.setViewportSize({ width, height: height - 1 });
		await page.setViewportSize({ width, height });
	}
}

async function photograph(chromium, url, scene, out) {
	// The game draws 1366×768 unless a scene asks for another `frame`; the page fits it to the window.
	const [width, height] = scene.window;
	// A profile on disk: a private window would keep the game's saves in memory.
	const profile = mkdtempSync(join(tmpdir(), "grb-gallery-"));
	const open = () =>
		chromium.launchPersistentContext(profile, { viewport: { width, height }, args: LAUNCH_ARGS });
	let context = await open();
	try {
		let page = context.pages()[0];
		await dropCache(page);
		const query = new URLSearchParams({
			game: "/game",
			scenario: scene.scenario,
			shader: "off",
			...scene.params,
		});
		// The page builds the scenario's save and then reloads onto it, which holds two games in
		// memory at once. That reload is caught here and opened in a browser of its own.
		const ready = new Promise((done) => {
			page.route(
				(to) => to.searchParams.has("save"),
				(route) => {
					if (!route.request().isNavigationRequest()) return route.continue();
					done(route.request().url());
					return route.abort();
				},
			);
		});
		await page.goto(`${url}/?${query}`, { waitUntil: "domcontentloaded" });
		const save = await Promise.race([ready, late(180_000, "the scenario's save was not built")]);
		await context.close();
		context = await open();
		page = context.pages()[0];
		await dropCache(page);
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
				const seen = join(repo, "grb-tmp", `gallery-${scene.id}-failed.png`);
				await page.screenshot({ path: seen });
				throw new Error(`gallery: ${scene.id} did not settle, see ${seen}`, { cause: error });
			});
		await page.addStyleTag({ content: "#perf, #topbar { display: none !important }" });
		await page.waitForTimeout(1500);
		for (const step of scene.steps) await runStep(page, step);
		await page.waitForTimeout(400);
		const clip = await page.locator("#view").boundingBox();
		const png = join(out, `${scene.id}.png`);
		writeFileSync(png, await page.screenshot({ clip }));
		execFileSync("cwebp", [
			"-quiet",
			"-q",
			"84",
			"-m",
			"6",
			png,
			"-o",
			join(out, `${scene.id}.webp`),
		]);
		rmSync(png);
	} finally {
		await context.close();
		rmSync(profile, { recursive: true, force: true });
	}
}

async function main(argv) {
	const scenes = readScenes(readFileSync(join(GALLERY, "scenes.json"), "utf8"));
	if (argv.includes("--list")) {
		for (const { id, title } of scenes) console.log(`${id.padEnd(44)} ${title}`);
		return;
	}
	const at = argv.indexOf("--out");
	const out = at < 0 ? GALLERY : resolve(argv[at + 1]);
	const wanted = argv.filter((arg, i) => !arg.startsWith("--") && (at < 0 || i !== at + 1));
	const unknown = wanted.filter((id) => !scenes.some((scene) => scene.id === id));
	if (unknown.length) throw new Error(`gallery: no scene ${unknown.join(", ")} (try --list)`);
	mkdirSync(out, { recursive: true });
	if (out === GALLERY) {
		const readme = join(GALLERY, "README.md");
		writeFileSync(readme, writePictures(readFileSync(readme, "utf8"), scenes));
	}

	const chosen = wanted.length ? scenes.filter((scene) => wanted.includes(scene.id)) : scenes;
	if (chosen.length === 1) return takeOne(chosen[0], out);
	// A process per scene: a game takes most of the memory guard's 4 GB, and gives it all back.
	let failed = 0;
	for (const scene of chosen) {
		const run = spawnSync(
			process.execPath,
			["--max-old-space-size=1024", fileURLToPath(import.meta.url), scene.id, "--out", out],
			{ cwd: repo, stdio: "inherit" },
		);
		if (run.status !== 0) failed++;
	}
	if (failed) throw new Error(`gallery: ${failed} of ${chosen.length} scenes failed`);
}

/** Serve the game, photograph one scene and stop. */
async function takeOne(scene, out) {
	const port = 8097;
	const game = process.env.GRB_DEV_GAME ?? join(repo, "_blobs_/Baldur's Gate II Enhanced Edition");
	const server = spawn(process.execPath, ["scripts/server.mjs", String(port)], {
		cwd: repo,
		env: { ...process.env, GRB_DEV_GAME: game },
		stdio: ["ignore", "ignore", "inherit"],
	});
	const { chromium } = await import("playwright");
	try {
		const url = `http://localhost:${port}`;
		for (let tries = 0; tries < 60; tries++) {
			const up = await fetch(url).then(
				(r) => r.ok,
				() => false, // not listening yet
			);
			if (up) break;
			await new Promise((done) => setTimeout(done, 500));
		}
		// A hidden browser now and then never draws a frame after it opens; a new one does.
		await photograph(chromium, url, scene, out).catch((error) => {
			console.error(`${error.message}; trying once more`);
			return photograph(chromium, url, scene, out);
		});
		console.log(`gallery: ${scene.id}`);
	} finally {
		const stopped = new Promise((done) => server.once("exit", done));
		server.kill();
		await stopped; // a server left behind counts as a failed run
	}
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main(process.argv.slice(2));

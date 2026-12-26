// SPDX-License-Identifier: GPL-2.0-or-later
// Retake the engine gallery: every scene of `_engine_gallery_/scenes.json` is loaded, set up and
// photographed in a real browser, so the pictures can follow the engine as it improves.
//
//   npm run gallery                  every scene
//   npm run gallery -- <id>…         only these
//   npm run gallery -- --list        what there is
//   npm run gallery -- --out DIR     somewhere else, to compare with the committed pictures
//   npm run gallery -- --url URL     with a server that is running, which several runs may share
//
// The scene format is described in `_engine_gallery_/README.md`. The browser is its own: the
// pages, saves and settings of a running browser are not touched.

import { execFileSync, spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { GFFlags } from "@gemrb-js/engine";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";

const repo = fileURLToPath(new URL("..", import.meta.url));
export const GALLERY = join(repo, "_engine_gallery_");
/** Git keeps every version of a film for good: commit a new take only when it is clearly better. */
const FILMS = join(repo, "_gameplay_videos_");
export const STEPS = new Set(
	"act center click close explore hush reveal hold key mouse pause press select set shoot wait".split(
		" ",
	),
);

export const LAUNCH_ARGS = [
	process.platform === "darwin" ? "--use-angle=metal" : "--enable-gpu",
	"--js-flags=--max-old-space-size=768", // the page's own share of the guard's 4 GB
	// Now and then a new window was taken for a hidden one and never drew a frame.
	"--disable-backgrounding-occluded-windows",
	"--disable-renderer-backgrounding",
	"--autoplay-policy=no-user-gesture-required", // a film needs the sound from its first second
];

/** The scenes with the file's defaults filled in. Throws on anything the runner cannot do. */
export function readScenes(text) {
	const { defaults = {}, scenes, films = [] } = JSON.parse(text);
	const ids = new Set();
	return [...scenes, ...films].map((raw) => {
		const scene = { steps: [], ...defaults, ...raw };
		if (scene.film && !(scene.film.seconds > 0 && scene.film.seconds <= 30))
			throw new Error(`gallery: ${scene.id} films for ${scene.film.seconds} seconds, not 1 to 30`);
		if (!/^[a-z0-9-]+$/.test(scene.id ?? ""))
			throw new Error(`gallery: bad scene id '${scene.id}'`);
		if (ids.has(scene.id)) throw new Error(`gallery: scene '${scene.id}' is listed twice`);
		ids.add(scene.id);
		for (const key of ["group", "title", "scenario", "shader"])
			if (typeof scene[key] !== "string") throw new Error(`gallery: ${scene.id} has no ${key}`);
		if (scene.window?.length !== 2) throw new Error(`gallery: ${scene.id} has no window`);
		scene.shots ??= [];
		for (const { id, title } of scene.shots) {
			if (!/^[a-z0-9-]+$/.test(id ?? "")) throw new Error(`gallery: bad shot id '${id}'`);
			if (ids.has(id)) throw new Error(`gallery: scene '${id}' is listed twice`);
			ids.add(id);
			if (typeof title !== "string") throw new Error(`gallery: ${id} has no title`);
			if (!scene.steps.some((step) => step.shoot === id))
				throw new Error(`gallery: ${scene.id} never shoots '${id}'`);
		}
		for (const step of [...scene.steps, ...(scene.film?.steps ?? [])]) {
			const [verb, ...more] = Object.keys(step);
			if (more.length || !STEPS.has(verb))
				throw new Error(`gallery: ${scene.id} has an unknown step ${JSON.stringify(step)}`);
			if (verb === "shoot" && !scene.shots.some(({ id }) => id === step.shoot))
				throw new Error(`gallery: ${scene.id} has no shot '${step.shoot}'`);
		}
		return scene;
	});
}

/** Every picture of the scenes: the shots on the way, then the scene itself. */
export const picturesOf = (scenes) =>
	scenes.flatMap((scene) => [
		...scene.shots.map((shot) => ({ ...shot, group: scene.group })),
		scene,
	]);

/** The README with its picture lists written from the scenes. */
export function writePictures(readme, scenes) {
	const groups = Map.groupBy(picturesOf(scenes), (picture) => picture.group);
	const lists = [...groups].map(
		([group, members]) =>
			`### ${group}\n\n${members.map((s) => `**${s.title}**\n\n![${s.title}](${s.id}.webp)\n`).join("\n")}`,
	);
	const [before, rest] = readme.split("<!-- pictures -->");
	const after = rest?.split("<!-- /pictures -->")[1];
	if (after === undefined) throw new Error("gallery: the README has lost its picture markers");
	return `${before}<!-- pictures -->\n\n${lists.join("\n")}\n<!-- /pictures -->${after}`;
}

/** Stop the game as it is, in colour: a paused world is grey, by a feature of the Enhanced Edition. */
async function hold(page) {
	await page.evaluate((grey) => {
		window.__grbBoot.setPause(true, { forced: true, quiet: true });
		const area = window.__grbBoot.game.getCurrentArea();
		const { services } = area;
		const { drawMap } = area;
		const { hasFeature } = services;
		let drawing = false;
		area.drawMap = function (...args) {
			drawing = true;
			try {
				return drawMap.apply(this, args);
			} finally {
				drawing = false;
			}
		};
		services.hasFeature = function (feature) {
			return !(drawing && feature === grey) && hasFeature.call(this, feature);
		};
	}, GFFlags.HAS_EE_EFFECTS);
	await page.waitForTimeout(800);
}

/** Use the page's own switches and lists, by their id. */
async function setOnPage(page, wanted) {
	await page.evaluate((entries) => {
		for (const [id, value] of entries) {
			const el = document.getElementById(id);
			if (!el) throw new Error(`the page has no #${id}`);
			if (el.type === "checkbox") el.checked = value;
			else el.value = value;
			el.dispatchEvent(new Event("change"));
		}
	}, Object.entries(wanted));
	await page.waitForTimeout(600);
}

/** Turn a PNG file into a WebP one beside it. The same drawing always gives the same file. */
export function encodeWebp(png, size = [], quality = 86) {
	const how = `-quiet -q ${quality} -m 6 -sharp_yuv`.split(" ");
	execFileSync("cwebp", [...how, ...size, png, "-o", png.replace(/\.png$/, ".webp")]);
	rmSync(png);
}

/** Save what the page shows as a picture of the gallery, no wider than the scene's `width`. */
async function shoot(page, { width = Infinity }, out, id) {
	const clip = await page.locator("#view").boundingBox();
	const png = join(out, `${id}.png`);
	writeFileSync(png, await page.screenshot({ clip }));
	encodeWebp(png, clip.width > width ? ["-resize", String(width), "0"] : []);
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
	if (verb === "hold") return hold(page);
	if (verb === "set") return setOnPage(page, value);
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
				else if (name === "reveal") gc.tabReveal = arg;
				else if (name === "center") {
					const { x, y } = game.pcs[0].Pos;
					gc.moveViewportTo({ x: x + arg[0], y: y + arg[1] }, true, 0);
				} else if (name === "select") {
					const pcs = arg === "all" ? game.pcs : [game.pcs[arg]];
					game.selectActor(null, false, 0);
					for (const pc of pcs) game.selectActor(pc, true, 0);
				} else if (name === "close") window.__grbHud.manager.modalWindow()?.close();
				else if (name === "hush") {
					gc.services.dialogHandler.endDialog();
					for (const actor of area.actors) actor.clearActions(0);
				} else if (name === "act") {
					const action = window.__grbBoot.guiScriptSvc().gs.generateAction(arg.do);
					if (!action) throw new Error(`the script action does not parse: ${arg.do}`);
					const { by = 0 } = arg;
					const actor = Number.isInteger(by)
						? game.pcs[by]
						: area.actors.find((a) => a.getScriptName().toLowerCase() === by);
					if (!actor) throw new Error(`nobody here is '${by}'`);
					if (arg.now) actor.clearActions(0);
					actor.addAction(action);
				}
			},
			[verb, value],
		);
	await page.waitForTimeout(600);
}

/** The browser would keep every game file it reads in memory as well. */
export async function dropCache(page) {
	const devtools = await page.context().newCDPSession(page);
	await devtools.send("Network.setCacheDisabled", { cacheDisabled: true });
}

export const late = (ms, what) =>
	new Promise((_done, fail) => {
		setTimeout(() => fail(new Error(what)), ms).unref();
	});

/** Lets the recorder hear the game: whatever goes to the speakers also goes to `__grbSound`. */
function listen() {
	const connect = AudioNode.prototype.connect;
	AudioNode.prototype.connect = function (to, ...rest) {
		if (to instanceof AudioDestinationNode) {
			window.__grbSound ??= to.context.createMediaStreamDestination();
			connect.call(this, window.__grbSound);
		}
		return connect.call(this, to, ...rest);
	};
}

/** Record the scene's picture and sound while its film steps run, and save them as an MP4. */
async function film(page, scene, out) {
	await page.evaluate(() => {
		// The filter draws on a canvas of its own above the game's.
		const canvas =
			document.querySelector("canvas.screen-filter") ?? document.getElementById("view");
		const stream = canvas.captureStream(60);
		if (!window.__grbSound) throw new Error("the game has opened no sound output");
		stream.addTrack(window.__grbSound.stream.getAudioTracks()[0]);
		// Chrome can leave the compression to the graphics chip; plain Chromium has only its own.
		const mimeType = ["video/mp4;codecs=avc1.640033,opus", "video/webm;codecs=vp8,opus"].find(
			(type) => MediaRecorder.isTypeSupported(type),
		);
		const recorder = new MediaRecorder(stream, {
			mimeType,
			videoBitsPerSecond: 40_000_000,
			audioBitsPerSecond: 256_000,
		});
		const parts = [];
		recorder.ondataavailable = (event) => parts.push(event.data);
		window.__grbFilm = {
			recorder,
			parts,
			stopped: new Promise((done) => (recorder.onstop = done)),
		};
		recorder.start(1000);
	});
	const end = Date.now() + scene.film.seconds * 1000;
	for (const step of scene.film.steps) await runStep(page, step);
	await page.waitForTimeout(Math.max(0, end - Date.now()));
	const saved = page.waitForEvent("download");
	await page.evaluate(async () => {
		const { recorder, parts, stopped } = window.__grbFilm;
		recorder.stop();
		await stopped;
		const link = document.createElement("a");
		link.href = URL.createObjectURL(new Blob(parts));
		link.download = "film.webm";
		link.click();
	});
	const raw = join(out, `${scene.id}.webm`);
	await (await saved).saveAs(raw);
	const count =
		"-v error -select_streams v -count_packets -show_entries stream=nb_read_packets -of csv=p=0";
	const frames = parseInt(execFileSync("ffprobe", [...count.split(" "), raw]).toString(), 10);
	console.log(
		`gallery: ${scene.id} drew ${Math.round(frames / scene.film.seconds)} frames a second`,
	);
	const video =
		"-vf scale=1920:1080:flags=lanczos,fps=60 -c:v libx264 -crf 17 -preset slow -pix_fmt yuv420p";
	const sound = "-c:a aac -b:a 224k -movflags +faststart";
	execFileSync("ffmpeg", [
		...["-v", "error", "-y", "-i", raw],
		...video.split(" "),
		...sound.split(" "),
		join(out, `${scene.id}.mp4`),
	]);
	rmSync(raw);
}

/** A new window now and then draws no frame at all until it changes size. */
export async function startDrawing(page, [width, height]) {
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
				const seen = join(repo, "grb-tmp", `gallery-${scene.id}-failed.png`);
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

async function main(argv) {
	const options = ["--films", "--list", "--out", "--url"];
	const odd = argv.find((arg) => arg.startsWith("--") && !options.includes(arg));
	if (odd) throw new Error(`gallery: no option ${odd}, only ${options.join(", ")}`);
	const films = argv.includes("--films");
	const all = readScenes(readFileSync(join(GALLERY, "scenes.json"), "utf8"));
	const scenes = all.filter((scene) => Boolean(scene.film) === films);
	if (argv.includes("--list")) {
		for (const { id, title } of scenes) console.log(`${id.padEnd(44)} ${title}`);
		return;
	}
	const option = (name) => (argv.includes(name) ? argv[argv.indexOf(name) + 1] : null);
	const out = resolve(option("--out") ?? (films ? FILMS : GALLERY));
	const url = option("--url");
	const wanted = argv.filter(
		(arg, i) => !arg.startsWith("--") && !["--out", "--url"].includes(argv[i - 1]),
	);
	const unknown = wanted.filter((id) => !scenes.some((scene) => scene.id === id));
	if (unknown.length) throw new Error(`gallery: no scene ${unknown.join(", ")} (try --list)`);
	mkdirSync(out, { recursive: true });
	if (out === resolve(GALLERY)) {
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
			{ cwd: repo, stdio: "inherit" },
		);
		if (run.status !== 0) failed++;
	}
	if (failed) throw new Error(`gallery: ${failed} of ${chosen.length} scenes failed`);
}

/** A port nobody uses, so that two runs, or a developer's own server, do not meet. */
async function freePort() {
	const probe = createServer().listen(0, "127.0.0.1");
	await once(probe, "listening");
	const { port } = probe.address();
	probe.close();
	await once(probe, "close");
	return port;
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

/** Serve the game on a port of its own. @returns {Promise<{url: string, stop: () => Promise<void>}>} */
export async function serveGame() {
	const port = await freePort();
	const game = process.env.GRB_DEV_GAME ?? gameFolder("Baldur's Gate II Enhanced Edition");
	const server = spawn(process.execPath, ["apps/game/build/server.mjs", String(port)], {
		cwd: repo,
		env: { ...process.env, GRB_DEV_GAME: game },
		stdio: ["ignore", "ignore", "inherit"],
	});
	const url = `http://localhost:${port}`;
	for (let tries = 0; tries < 60; tries++) {
		const up = await fetch(url).then(
			(r) => r.ok,
			() => false, // not listening yet
		);
		if (up) break;
		await new Promise((done) => setTimeout(done, 500));
	}
	const stop = async () => {
		const stopped = new Promise((done) => server.once("exit", done));
		server.kill();
		await stopped; // a server left behind counts as a failed run,
		await new Promise((done) => setTimeout(done, 1000)); // and so does its bundler, a moment longer
	};
	return { url, stop };
}

/** Serve the game, photograph one scene and stop. */
async function takeOne(scene, out) {
	const server = await serveGame();
	try {
		await take(server.url, scene, out);
	} finally {
		await server.stop();
	}
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main(process.argv.slice(2));

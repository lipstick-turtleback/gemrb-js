// SPDX-License-Identifier: GPL-2.0-or-later
// The release check: a hundred and fifty named game states, opened and photographed the same way every
// time, measured, and set beside the pictures approved last time.
//
//   npm run release:check                    all three sets
//   npm run release:check -- windows         one set: windows, gameplay or spells
//   npm run release:check -- <id>…           only these (a trailing * takes every id that starts so)
//   npm run release:check -- --list          what there is
//   npm run release:check -- --report        compare again, without new pictures
//   npm run release:check -- --url URL       with a server that is running
//   npm run release:check -- --since TIME    leave out what was drawn after this moment, to go on after a stop
//   npm run release:check -- --jobs N        games at once (2; three can pass the guard's 4 GB)
//
// Every picture goes into `_release_pictures_/` as soon as it is drawn, with the setup of its scene beside
// it. The committed picture is the expected one: the check fails when a new one differs, git shows both,
// and committing the new one approves it. `grb-tmp/release-check/index.html` has all of them on one page.
// The scenes are in tools/release-scenes.mjs and the guide is docs/engine/verification/release-check.md.

import { execFileSync, spawn } from "node:child_process";
import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	statSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { SAVE_RECIPES } from "../apps/game/debug-save-recipes.js";
import { FIRST_CONFIG } from "../apps/game/stored-config.js";
import { createMeasure } from "./chu-measure.mjs";
import {
	dropCache,
	encodeWebp,
	LAUNCH_ARGS,
	late,
	serveGame,
	startDrawing,
} from "./engine-gallery.mjs";
import { SCENES, SETS } from "./release-scenes.mjs";
import { holdTheClock, holdTheDice } from "./release-stage.mjs";

const repo = fileURLToPath(new URL("..", import.meta.url));
export const PICTURES = join(repo, "_release_pictures_");
const SHEET = join(repo, "grb-tmp/release-check");
const TODAY = Date.UTC(2026, 0, 1, 12); // every scene starts at the same moment
/** Colour steps a channel may differ, and pixels that may, before a picture counts as changed. */
const SAME = { step: 12, pixels: 40 };

/** The settings of a first visit, but nothing pauses the game by itself. */
const SETTINGS = FIRST_CONFIG.replace(/^(Auto Pause State = ).*$/m, "$10");

/** Log lines that are explained in docs/engine/verification/known-issues.md. */
const EXPECTED = new RegExp(
	[
		"Invalid path given|ResolveCase failed|DirExists failed|Couldn't assign function|WebGL|favicon",
		"instant action|actsleep action|Bad signature|GL Driver Message|Ignoring key a|config SavePath",
		"no Web Audio in this host|GemRB\\.log|Could not create a log file|No free channels available",
		"default scrollbar template|COADBAR|STON10?L|missing stats table|PLT plt:\\w+INV could not",
		"PRO '(SPCONEFI)?'|(area|WED) ''|empty resref|'ERROR14'|BAM 'INVBUT' cycle 0",
		"FocusWindow refused: window 0 is not open|missing text strref 61771|MOS .(GENDWRFL|ALORA[LM]).|BAM .GUIPFC. cycle 0|(BCS 'AR|Script file \"AR)",
	].join("|"),
);
/** Art that is another size than its control in the game's own data: `window control`. */
const KNOWN_ART = new Set([
	"GUIHELP 2 12",
	"GUIHELP 2 13",
	"GUIHELP 2 14",
	"GUIHELP 2 15",
	"GUIW10 0 10",
	"GUIW10 1 6",
	"GUIW10 1 7",
	"GUIW10 1 8",
	"GUIW10 1 9",
	"GUIINV 2 50",
]);

/** The scenes named on the command line: ids, `prefix*` and names of sets. All when none is given. */
export function chooseScenes(wanted, scenes = SCENES) {
	if (!wanted.length) return [...scenes];
	const chosen = new Set();
	for (const name of wanted) {
		const found = scenes.filter(
			({ id, set }) =>
				id === name || set === name || (name.endsWith("*") && id.startsWith(name.slice(0, -1))),
		);
		if (!found.length) throw new Error(`release check: no scene or set '${name}' (try --list)`);
		for (const scene of found) chosen.add(scene);
	}
	return scenes.filter((scene) => chosen.has(scene));
}

/** How a scene is made, in words and values that a file can hold: what `_release_pictures_/<id>.json` says. */
export function describeSetup({ set, id, title, save, steps, moments, frame }) {
	const recipe = SAVE_RECIPES.find((known) => known.id === save);
	const plain = (step) => {
		if (!("run" in step)) return step;
		const [run, arg] = Array.isArray(step.run) ? step.run : [step.run];
		const text = run.toString().replace(/\s+/g, " ");
		return { run: text, ...(arg === undefined ? {} : { with: arg }) };
	};
	return JSON.parse(
		JSON.stringify({
			id,
			set,
			title,
			save,
			recipe,
			frame,
			steps: steps.map(plain),
			moments,
		}),
	);
}

/** The folder's README with the list of its pictures. */
export function writeList(readme, scenes) {
	const names = { windows: "Windows", gameplay: "Gameplay", spells: "Spells" };
	const lists = SETS.map((set) => {
		const rows = scenes
			.filter((scene) => scene.set === set)
			.map(({ id, title }) => `- [${title}](${id}.webp) · [setup](${id}.json)`);
		return `## ${names[set]}\n\n${rows.join("\n")}\n`;
	});
	const [before, rest] = readme.split("<!-- pictures -->");
	const after = rest?.split("<!-- /pictures -->")[1];
	if (after === undefined) throw new Error("release check: the README has lost its markers");
	return `${before}<!-- pictures -->\n\n${lists.join("\n")}\n<!-- /pictures -->${after}`;
}

/** Scenes that start from the same save, so that it is built once. */
export const bySave = (scenes) => [...Map.groupBy(scenes, ({ save }) => save).values()];

/** Work for several games at once: a save with many scenes is cut up, as building it once more costs less than waiting. */
export const shares = (scenes, most = 5) =>
	bySave(scenes).flatMap((group) =>
		Array.from({ length: Math.ceil(group.length / most) }, (_, i) =>
			group.slice(i * most, (i + 1) * most),
		),
	);

async function openPage(chromium, profile, [width, height]) {
	const context = await chromium.launchPersistentContext(profile, {
		viewport: { width, height },
		args: LAUNCH_ARGS,
	});
	await context.addInitScript((settings) => {
		if (localStorage.getItem("grb.config.ini") === null)
			localStorage.setItem("grb.config.ini", settings);
	}, SETTINGS);
	await context.addInitScript(holdTheDice);
	const page = context.pages()[0];
	await dropCache(page);
	return { context, page };
}

const address = (url, query) =>
	`${url}/?${new URLSearchParams({
		game: "/game",
		shader: "off",
		density: "1",
		grain: "0",
		outline: "0",
		circles: "1",
		fineart: "0",
		finecreatures: "0",
		...query,
	})}`;

/** Build the save and return its address: the page would go there itself. */
async function buildSave(chromium, profile, url, id) {
	const { context, page } = await openPage(chromium, profile, [1366, 768]);
	try {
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
		await page.goto(address(url, { scenario: id }), { waitUntil: "domcontentloaded" });
		return await Promise.race([ready, late(180_000, `the save '${id}' was not built`)]);
	} finally {
		await context.close();
	}
}

/** Somebody speaks: answer with the first line, and press Enter for Continue, until they are done. */
async function hearOut(page) {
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
async function runStep(page, step) {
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

/** JSON as the repository's formatter writes it, short lists on one line, or every redraw would show in git. */
function pretty(value, tabs = "", room = 100) {
	if (value === null || typeof value !== "object") return JSON.stringify(value);
	const inner = `${tabs}\t`;
	if (!Array.isArray(value)) {
		const rows = Object.entries(value).filter(([, v]) => v !== undefined);
		if (!rows.length) return "{}";
		const row = ([k, v], i) => {
			const name = `${inner}${JSON.stringify(k)}: `;
			const end = i < rows.length - 1 ? "," : "";
			return (
				name +
				pretty(v, inner, 100 - 2 * inner.length - (name.length - inner.length) - end.length) +
				end
			);
		};
		return `{\n${rows.map(row).join("\n")}\n${tabs}}`;
	}
	if (!value.length) return "[]";
	const flat = `[${value.map((v) => pretty(v, "", Number.POSITIVE_INFINITY)).join(", ")}]`;
	if (!flat.includes("\n") && flat.length <= room) return flat;
	const rows = value.map((v, i) => {
		const end = i < value.length - 1 ? 1 : 0;
		return inner + pretty(v, inner, 100 - 2 * inner.length - end) + (end ? "," : "");
	});
	return `[\n${rows.join("\n")}\n${tabs}]`;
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
	if (new Set(shots).size < shots.length / 2) note("the strip hardly moves; is the game paused?");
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
async function take(chromium, profile, url, save, scene) {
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
		const target = new URL(save ?? address(url, {}));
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
		const seen = await page.evaluate(() => window.__stage.report());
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
async function takeGroup(url, scenes) {
	const { chromium } = await import("playwright");
	const profile = mkdtempSync(join(tmpdir(), "grb-release-"));
	let failed = 0;
	try {
		const { save } = scenes[0];
		const saved = save ? await buildSave(chromium, profile, url, save) : null;
		for (const scene of scenes) {
			const start = Date.now();
			const failure = join(SHEET, `${scene.id}.failed`);
			rmSync(failure, { force: true });
			try {
				await take(chromium, profile, url, saved, scene).catch((error) => {
					console.error(`${scene.id}: ${error.message.split("\n")[0]}; trying once more`);
					return take(chromium, profile, url, saved, scene);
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

/** A file of the pictures folder as it was last committed; null when it is new. */
function committed(name) {
	const path = `_release_pictures_/${name}`;
	const known = execFileSync("git", ["ls-tree", "--name-only", "HEAD", path], { cwd: repo });
	if (!known.length) return null;
	return execFileSync("git", ["show", `HEAD:${path}`], { cwd: repo, maxBuffer: 2 ** 26 });
}

/** Pixels that differ between two WebP pictures, and the box around them. */
async function compare(page, before, after) {
	if (before.equals(after)) return { pixels: 0, box: null };
	const data = (bytes) => `data:image/webp;base64,${bytes.toString("base64")}`;
	return page.evaluate(
		async ([a, b, step]) => {
			const read = async (src) => {
				const image = new Image();
				image.src = src;
				await image.decode();
				const canvas = new OffscreenCanvas(image.width, image.height);
				const context = canvas.getContext("2d");
				context.drawImage(image, 0, 0);
				return context.getImageData(0, 0, image.width, image.height);
			};
			const [one, two] = [await read(a), await read(b)];
			if (one.width !== two.width || one.height !== two.height)
				return { pixels: Number.MAX_SAFE_INTEGER, box: null };
			let pixels = 0;
			const box = [one.width, one.height, 0, 0];
			for (let i = 0; i < one.data.length; i += 4) {
				let most = 0;
				for (let c = 0; c < 3; c++)
					most = Math.max(most, Math.abs(one.data[i + c] - two.data[i + c]));
				if (most <= step) continue;
				pixels++;
				const [x, y] = [(i / 4) % one.width, Math.floor(i / 4 / one.width)];
				box[0] = Math.min(box[0], x);
				box[1] = Math.min(box[1], y);
				box[2] = Math.max(box[2], x + 1);
				box[3] = Math.max(box[3], y + 1);
			}
			return { pixels, box: pixels ? box : null };
		},
		[data(before), data(after), SAME.step],
	);
}

const safe = (text) =>
	String(text).replace(
		/[&<>"]/g,
		(c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c],
	);

/** What a measurement says, in one line that stays the same while the defect does. */
export function describeIssue({ kind, window: win, id, text, shown, room, wide }) {
	const words = text === undefined ? "" : ` '${text}'`;
	const cut = shown === undefined ? "" : ` shows '${shown}' (needs ${wide}, has ${room})`;
	return `${win} control ${id}: ${kind}${words}${cut}`;
}

const describeIssues = (issues) =>
	issues.filter(({ window: win, id }) => !KNOWN_ART.has(`${win} ${id}`)).map(describeIssue);

const FOLDER = "../../_release_pictures_"; // seen from the page

/** The page with every picture, the changed and the failed ones first. */
export function writeSheet(results) {
	const order = { failed: 0, changed: 1, new: 2, same: 3 };
	const count = (state) => results.filter((r) => r.state === state).length;
	const card = ({ scene, state, pixels, box, notes }) => {
		const [w, h] = scene.frame;
		const mark = box
			? `<i style="left:${(box[0] / w) * 100}%;top:${(box[1] / h) * 100}%;width:${((box[2] - box[0]) / w) * 100}%;height:${((box[3] - box[1]) / h) * 100}%"></i>`
			: "";
		const now =
			state === "failed" ? "" : `<img loading="lazy" src="${FOLDER}/${scene.id}.webp" alt="">`;
		const old =
			state === "changed"
				? `<img class="old" loading="lazy" src="approved/${scene.id}.webp" alt="">`
				: "";
		const changed = state === "changed" && box ? ` · ${pixels} pixels` : "";
		return `<figure class="${state}" data-set="${scene.set}" id="${scene.id}"><a href="${FOLDER}/${scene.id}.webp">${now}${old}${mark}</a>
<figcaption><b>${safe(scene.title)}</b><small>${scene.id} · ${state}${changed}</small>${notes.map((n) => `<p>${safe(n)}</p>`).join("")}</figcaption></figure>`;
	};
	const sorted = [...results].sort((a, b) => order[a.state] - order[b.state]);
	return `<!doctype html><meta charset="utf-8"><title>Release check</title>
<style>
body{margin:24px;background:#16130f;color:#e6dcc6;font:14px/1.45 system-ui}
main{display:grid;grid-template-columns:repeat(auto-fill,minmax(430px,1fr));gap:18px}
figure{margin:0;background:#231d16;border:1px solid #3a3024;border-radius:6px;overflow:hidden}
a{position:relative;display:block}img{display:block;width:100%}
.old{position:absolute;inset:0;opacity:0}a:hover .old{opacity:1}
i{position:absolute;border:2px solid #ff5a3c;box-shadow:0 0 0 1px #000;pointer-events:none}
figcaption{padding:8px 12px}small{display:block;color:#a89a80}p{margin:4px 0 0;color:#ffb38a;font-size:12px}
.failed,.changed{border-color:#ff5a3c}.new{border-color:#d9b44a}
label{margin-right:16px}header{margin-bottom:18px}
</style>
<header><h1>Release check</h1>
<p>${results.length} pictures: ${count("failed")} failed, ${count("changed")} changed, ${count("new")} new, ${count("same")} the same. Hold the pointer over a changed picture to see the committed one.</p>
${SETS.map((s) => `<label><input type="checkbox" checked data-show="${s}"> ${s}</label>`).join("")}
<label><input type="checkbox" checked data-same> the same as before</label></header>
<main>${sorted.map(card).join("\n")}</main>
<script>
const show=()=>{const on=(q)=>document.querySelector(q).checked;for(const f of document.querySelectorAll("figure"))
f.hidden=!on('[data-show="'+f.dataset.set+'"]')||(f.className==="same"&&!on("[data-same]"));};
for(const box of document.querySelectorAll("input"))box.onchange=show;
</script>
`;
}

/** Compare the pictures with the committed ones and write the page. */
async function report(scenes) {
	const { chromium } = await import("playwright");
	const browser = await chromium.launch();
	const page = await browser.newPage();
	const results = [];
	mkdirSync(join(SHEET, "approved"), { recursive: true });
	try {
		for (const scene of scenes) {
			const [picture, facts] = [".webp", ".json"].map((type) => join(PICTURES, scene.id + type));
			const why = join(SHEET, `${scene.id}.failed`);
			if (existsSync(why) || !existsSync(picture)) {
				const notes = [existsSync(why) ? readFileSync(why, "utf8") : "no picture was taken"];
				results.push({ scene, state: "failed", notes });
				continue;
			}
			const { issues, log } = JSON.parse(readFileSync(facts, "utf8"));
			const notes = [...describeIssues(issues), ...log];
			const approved = committed(`${scene.id}.webp`);
			if (!approved) {
				results.push({ scene, state: "new", notes });
				continue;
			}
			const known = new Set(
				(({ issues: i, log: l }) => [...describeIssues(i), ...l])(
					JSON.parse(committed(`${scene.id}.json`).toString("utf8")),
				),
			);
			const { pixels, box } = await compare(page, approved, readFileSync(picture));
			writeFileSync(join(SHEET, "approved", `${scene.id}.webp`), approved);
			// The same drawing but for the odd pixel: git need not show it.
			if (pixels && pixels <= SAME.pixels) writeFileSync(picture, approved);
			results.push({
				scene,
				state: pixels > SAME.pixels ? "changed" : "same",
				pixels,
				box,
				notes: notes.filter((line) => !known.has(line)),
			});
		}
	} finally {
		await browser.close();
	}
	writeFileSync(join(SHEET, "index.html"), writeSheet(results));
	tidy();
	for (const { scene, state, pixels, notes } of results)
		if (state !== "same" || notes.length)
			console.log(
				`${state.padEnd(8)}${scene.id}${pixels ? ` ${pixels} px` : ""}${notes.map((n) => `\n          ${n}`).join("")}`,
			);
	console.log(`release check: ${results.length} pictures, see ${join(SHEET, "index.html")}`);
	return results;
}

/** Remove the pictures of scenes that are no more and list the others in the README. */
function tidy() {
	const kept = new Set(SCENES.map(({ id }) => id));
	for (const file of readdirSync(PICTURES))
		if (/\.(webp|json)$/.test(file) && !kept.has(file.replace(/\.\w+$/, "")))
			rmSync(join(PICTURES, file));
	const readme = join(PICTURES, "README.md");
	const there = SCENES.filter(({ id }) => existsSync(join(PICTURES, `${id}.webp`)));
	writeFileSync(readme, writeList(readFileSync(readme, "utf8"), there));
}

async function main(argv) {
	const valued = ["--url", "--since", "--jobs"];
	const options = ["--group", "--list", "--report", ...valued];
	const odd = argv.find((arg) => arg.startsWith("--") && !options.includes(arg));
	if (odd) throw new Error(`release check: no option ${odd}, only ${options.join(", ")}`);
	const option = (name) => (argv.includes(name) ? argv[argv.indexOf(name) + 1] : null);
	const wanted = argv.filter((arg, i) => !arg.startsWith("--") && !valued.includes(argv[i - 1]));
	const scenes = chooseScenes(wanted);
	if (argv.includes("--list")) {
		for (const { set, id, title } of scenes)
			console.log(`${set.padEnd(9)} ${id.padEnd(30)} ${title}`);
		return console.log(`${scenes.length} scenes in ${SETS.join(" and ")}`);
	}
	mkdirSync(SHEET, { recursive: true });
	if (argv.includes("--group")) return takeGroup(option("--url"), scenes);
	if (!argv.includes("--report")) {
		const server = option("--url") ? null : await serveGame();
		try {
			const since = option("--since") === null ? null : Date.parse(option("--since"));
			if (Number.isNaN(since))
				throw new Error("release check: --since takes a time like 2026-12-25T19:43");
			const drawn = ({ id }) => {
				const picture = join(PICTURES, `${id}.webp`);
				return since !== null && existsSync(picture) && statSync(picture).mtimeMs > since;
			};
			const waiting = shares(scenes.filter((scene) => !drawn(scene)));
			const jobs = Math.max(1, Math.min(4, Number(option("--jobs") ?? 2) || 1));
			const take = (group) =>
				new Promise((done) => {
					const args = ["--max-old-space-size=1024", fileURLToPath(import.meta.url), "--group"];
					args.push(...group.map(({ id }) => id), "--url", option("--url") ?? server.url);
					spawn(process.execPath, args, { cwd: repo, stdio: "inherit" })
						.on("error", (error) => {
							console.error(
								`release check: ${group[0].id} and its group did not start: ${error.message}`,
							);
							done();
						})
						.on("close", done);
				});
			const worker = async () => {
				// bound: each turn takes one group away
				while (waiting.length) await take(waiting.shift());
			};
			await Promise.all(Array.from({ length: jobs }, worker));
		} finally {
			await server?.stop();
		}
	}
	const results = await report(scenes);
	if (results.some(({ state }) => state !== "same")) process.exitCode = 1;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main(process.argv.slice(2));

// SPDX-License-Identifier: GPL-2.0-or-later
// Compares the pictures with the approved ones and shows all of them on one page.

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { KNOWN_ART, KNOWN_STOCK } from "./known.js";
import { failureOf, PICTURES, ROOT, SHEET } from "./places.js";
import { SCENES, SETS } from "./scenes.js";

/** Colour steps a channel may differ, and pixels that may, before a picture counts as changed. */
const SAME = { step: 12, pixels: 40 };

/** The folder's README with the list of its pictures. */
export function writeList(readme, scenes) {
	const names = {
		windows: "Windows",
		gameplay: "Gameplay",
		spells: "Spells",
		iwdee: "IWD:EE",
		bg1: "BG1:EE and Siege of Dragonspear",
	};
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

/** Freeze the reviewed index before drawing. Never read expectations from the output folder. */
export function pictureBaseline(staged, git = execFileSync) {
	if (!staged) return "HEAD";
	return git("git", ["write-tree"], { cwd: ROOT, encoding: "utf8" }).trim();
}

/** A file from the baseline tree, or null when the picture is new. */
function baselineFile(tree, name) {
	const path = `${relative(ROOT, PICTURES)}/${name}`;
	const known = execFileSync("git", ["ls-tree", "--name-only", tree, path], { cwd: ROOT });
	if (!known.length) return null;
	return execFileSync("git", ["show", `${tree}:${path}`], { cwd: ROOT, maxBuffer: 2 ** 26 });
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

/** The notes a reviewer still has to judge: everything the game's own data does not explain. */
const describeIssues = (issues) =>
	issues
		.filter(({ window: win, id }) => {
			const key = `${win} ${id}`;
			return !KNOWN_ART.has(key) && !KNOWN_STOCK.has(key);
		})
		.map(describeIssue);

const FOLDER = relative(SHEET, PICTURES); // seen from the page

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

/** Compare the pictures with the baseline and write the page. */
export async function report(scenes, tree = "HEAD") {
	const { chromium } = await import("playwright");
	const browser = await chromium.launch();
	const page = await browser.newPage();
	const results = [];
	mkdirSync(join(SHEET, "approved"), { recursive: true });
	try {
		for (const scene of scenes) {
			const [picture, facts] = [".webp", ".json"].map((type) => join(PICTURES, scene.id + type));
			const why = failureOf(scene.id);
			if (existsSync(why) || !existsSync(picture)) {
				const notes = [existsSync(why) ? readFileSync(why, "utf8") : "no picture was taken"];
				results.push({ scene, state: "failed", notes });
				continue;
			}
			const { issues, log } = JSON.parse(readFileSync(facts, "utf8"));
			const notes = [...describeIssues(issues), ...log];
			const approved = baselineFile(tree, `${scene.id}.webp`);
			if (!approved) {
				results.push({ scene, state: "new", notes });
				continue;
			}
			const known = new Set(
				(({ issues: i, log: l }) => [...describeIssues(i), ...l])(
					JSON.parse(baselineFile(tree, `${scene.id}.json`).toString("utf8")),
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

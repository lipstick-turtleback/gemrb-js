// SPDX-License-Identifier: GPL-2.0-or-later
// Why a picture is useless: replay a scene step by step and say what is on the screen at each one.
//
// The release check draws one picture per scene and compares it with the approved one. That answers
// "did it change", never "is it any good". A scene can be perfect to the byte and still show a
// cutscene's empty plaque over the place it is named after — the picture is right and the scene is
// wrong, and nothing in `approved/` says so.
//
// So this probes. It opens the scene the way the photographer does, then after every step (and at
// the points `--at` names) it records
//
//   - the windows that are on the screen, their pack, their frame, and every non-empty text,
//   - what the engine logged since the last snapshot,
//   - one PNG per snapshot under `_tmp_/probe/`,
//
// and prints a compact table, so the step that put a cutscene in the way is named.
//
//   npm run pictures:probe -- iwdee-kuldahar
//   npm run pictures:probe -- --game iwdee --at 0,1000,4000,12000 iwdee-dragonseye
//   npm run pictures:probe -- --steps 'key=Escape' --at 0,2000 iwdee-kuldahar
//
// `--at` is a list of milliseconds: each is played on top of the scene's own steps, so a long wait
// (or a deliberate one) can be tried without editing the scene.

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { startDrawing } from "@gemrb-js/test-kit/browser";
import { createMeasure } from "@gemrb-js/test-kit/measure-windows";
import { serveBarePage } from "../page/server.js";
import { address, buildSave, openPage, runStep, TODAY } from "./photographer.js";
import { SCENES } from "./scenes.js";
import { holdTheClock, holdTheDice } from "./stage.js";

const OPTIONS = /** @type {const} */ ({
	game: { type: "string" }, // which install the page mounts: bgee, bg2ee or iwdee
	at: { type: "string", default: "0,600,2000,6000,15000" }, // extra moments, in milliseconds
	steps: { type: "string", multiple: true, default: [] }, // extra steps, `verb=value`
	out: { type: "string", default: "_tmp_/probe" },
	list: { type: "boolean" },
});

/** How a control is named in the table: what a person would point at. */
const line = (window, text) =>
	`${window.pack} ${window.id} · ${text.id} ${text.kind}${text.listedTwice ? " (listed twice)" : ""}`;

/** Everything one snapshot says, in a few lines. */
function describe(snapshot) {
	const rows = [];
	for (const window of snapshot.probe.windows) {
		const frame = window.frame.join(",");
		rows.push(`    ${window.pack} ${window.id} [${frame}] ${window.texts.length} text(s)`);
		for (const text of window.texts.slice(0, 6)) {
			rows.push(`      ${line(window, text).padEnd(52)} "${text.text.slice(0, 70)}"`);
		}
	}
	if (!snapshot.probe.windows.length) rows.push("    (nothing on the screen)");
	return rows.join("\n");
}

/** One extra step written on the command line: `key=Escape`, `click=100,200`, `play=1500`. */
function parseStep(spec) {
	const at = spec.indexOf("=");
	if (at < 0) throw new Error(`probe: a step looks like verb=value, not '${spec}'`);
	const [verb, raw] = [spec.slice(0, at), spec.slice(at + 1)];
	if (verb === "play") return { play: Number(raw) };
	if (verb === "key" || verb === "hold" || verb === "type") return { [verb]: raw };
	const numbers = raw.split(",").map(Number);
	if (numbers.some(Number.isNaN)) throw new Error(`probe: '${spec}' needs numbers`);
	return { [verb]: numbers.length === 1 ? numbers[0] : numbers };
}

/**
 * Walk one scene, taking a snapshot after every step and at the moments asked for.
 *
 * @param {{chromium: object, profile: string, url: string, game: string, save: string|null}} page
 * @param {object} scene
 * @param {{at: number[], steps: object[], out: string}} how
 * @returns {Promise<{snapshots: object[], log: string[]}>}
 */
async function walk(page, scene, how) {
	const { context, page: tab } = await openPage(page.chromium, page.profile, scene.frame);
	/** @type {string[]} */
	const log = [];
	tab.on("pageerror", (error) => log.push(`pageerror: ${error.message}`));
	tab.on("console", (message) => {
		if (message.type() !== "error" && message.type() !== "warning") return;
		log.push(
			`${message.type()}: ${message.text().replace(/%c/g, "").split("\n")[0].slice(0, 240)}`,
		);
	});
	/** @type {object[]} */
	const snapshots = [];
	let seen = 0;
	const shoot = async (label) => {
		const probe = await tab.evaluate(() => window.__stage.probe());
		const fresh = log.slice(seen);
		seen = log.length;
		const file = join(
			how.out,
			`${scene.id}-${String(snapshots.length).padStart(2, "0")}-${label.replace(/\W+/g, "-")}.png`,
		);
		await tab.screenshot({ clip: await tab.locator("#view").boundingBox(), path: file });
		snapshots.push({ label, probe, log: fresh, file });
	};

	try {
		await tab.addInitScript(holdTheClock, { start: TODAY, seed: 1 });
		await tab.addInitScript(holdTheDice);
		// The same measure the release check installs: without it the page throws while it takes
		// over the game's clock, and the HUD never comes up.
		await tab.addInitScript({ content: `window.__grbCreateMeasure = ${createMeasure}` });
		const query = { frame: scene.frame.join("x") };
		if (scene.firstRun) query.firstRun = "1";
		const target = new URL(page.save ?? address(page.url, page.game, {}));
		for (const [name, value] of Object.entries(query)) target.searchParams.set(name, value);
		await tab.goto(target.href, { waitUntil: "domcontentloaded" });
		await tab.waitForFunction(() => window.__stage.ready(), null, { timeout: 150_000 });
		await tab.bringToFront();
		await startDrawing(tab, scene.frame);
		await tab.evaluate(() => window.__stage.play(500));
		await tab.mouse.move(scene.frame[0] - 94, scene.frame[1] - 23);
		await tab.evaluate(() => window.__stage.play(500));

		await shoot("opened");
		for (const [i, step] of [...scene.steps, ...how.steps].entries()) {
			const verb = Object.keys(step)[0];
			try {
				await runStep(tab, step);
			} catch (error) {
				log.push(`step ${i} (${verb}) threw: ${error.message.split("\n")[0]}`);
				await shoot(`step-${i}-${verb}-threw`);
				break;
			}
			await shoot(`step-${i}-${verb}`);
		}
		let now = 0;
		for (const at of how.at) {
			if (at > now) await tab.evaluate((ms) => window.__stage.play(ms), at - now);
			now = Math.max(now, at);
			await shoot(`at-${at}`);
		}
		return { snapshots, log };
	} finally {
		await context.close();
	}
}

async function main(args) {
	const { values, positionals } = parseArgs({ args, options: OPTIONS, allowPositionals: true });
	const scenes = SCENES;
	if (values.list) {
		for (const { set, id, title } of scenes)
			console.log(`${set.padEnd(9)} ${id.padEnd(30)} ${title}`);
		return;
	}
	if (!positionals.length) {
		console.error("probe: name a scene, or --list for what there is");
		process.exitCode = 2;
		return;
	}
	const wanted = new Set(positionals);
	const chosen = scenes.filter(({ id }) => wanted.has(id));
	for (const id of wanted) {
		if (!chosen.some((scene) => scene.id === id)) {
			console.error(`probe: no scene '${id}'`);
			process.exitCode = 2;
			return;
		}
	}
	if (values.game && !["bgee", "bg2ee", "iwdee"].includes(values.game)) {
		console.error("probe: --game is bgee, bg2ee or iwdee");
		process.exitCode = 2;
		return;
	}
	const out = values.out;
	mkdirSync(out, { recursive: true });
	const at = values.at
		.split(",")
		.map((text) => Number(text.trim()))
		.filter((ms) => Number.isFinite(ms) && ms >= 0);
	const steps = values.steps.map(parseStep);

	// The group a scene belongs to carries the save, and building one save serves every scene
	// that starts from it — the same rule the release check follows.
	const groups = [];
	for (const scene of chosen) {
		const group = groups.find(
			(known) => known.save === scene.save && known.game === (scene.game ?? "bg2ee"),
		);
		if (group) group.scenes.push(scene);
		else groups.push({ save: scene.save, game: scene.game ?? "bg2ee", scenes: [scene] });
	}

	const { chromium } = await import("playwright");
	const profile = mkdtempSync(join(tmpdir(), "grb-probe-"));
	const server = await serveBarePage();
	let failed = 0;
	try {
		const mountOf = (game) => (game === "iwdee" ? "/iwdee" : game === "bg1" ? "/bg1" : "/game");
		for (const group of groups) {
			const mount = mountOf(group.game);
			const save =
				group.save === null
					? null
					: await buildSave(chromium, profile, server.url, mount, group.save);
			for (const scene of group.scenes) {
				console.log(`\nprobe: ${scene.id} — ${scene.title}`);
				try {
					const { snapshots, log } = await walk(
						{ chromium, profile, url: server.url, game: mount, save },
						{ ...scene, frame: scene.frame ?? [1366, 768] },
						{ at, steps, out },
					);
					for (const snapshot of snapshots) {
						const quiet = snapshot.log.length ? ` (+${snapshot.log.length} log)` : "";
						console.log(`  ${snapshot.label}${quiet}\n${describe(snapshot)}`);
						for (const text of snapshot.log) console.log(`      ! ${text}`);
					}
					writeFileSync(
						join(out, `${scene.id}.json`),
						`${JSON.stringify({ scene: { id: scene.id, title: scene.title, save: scene.save }, snapshots }, null, 1)}\n`,
					);
				} catch (error) {
					failed++;
					console.error(`probe: ${scene.id} FAILED: ${error.message}`);
				}
			}
		}
	} finally {
		await server.stop();
		rmSync(profile, { recursive: true, force: true });
	}
	console.log(`\nprobe: pictures and the walk in ${out}`);
	if (failed) process.exitCode = 1;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main(process.argv.slice(2));

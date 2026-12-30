// SPDX-License-Identifier: GPL-2.0-or-later
/**
 * Visual reproduction — render UI windows to PNG for each game.
 * Re-run after any change; git diff on the PNGs shows what moved.
 *
 * Scenarios (default): loading (GUILS 0), death (GUIW 17).
 * With --pack NAME: every window of that CHU pack.
 * With --all: every window of the key UI packs (inventory, records, spellbook,
 *   options, journal, map, store, load, save, start, world).
 *
 * Usage (through the memory guard, rule 22):
 *   npm run mem:guard -- --limit 4G --label repro-shots -- \
 *     node --max-old-space-size=1024 tools/repro-shots.mjs [--out DIR] [--game NAME]
 *          [--pack NAME] [--all] [--size WxH]
 *
 * Output: <out>/<game>-<pack>-<windowId>.png plus manifest.json with control
 * geometry and diagnostics per window.
 */

import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import {
	drainDiagnostics,
	encodePng,
	listChuPacks,
	makeWindow,
	openHarness,
	parseArgs,
	readChu,
	renderToRgba,
	writeOut,
} from "./chu-harness.mjs";

const GAMES = {
	bg2ee: "Baldur's Gate II Enhanced Edition",
	bgee: "Baldur's Gate Enhanced Edition",
	iwdee: "Icewind Dale Enhanced Edition",
};

/** Key UI packs whose windows a player sees in normal play. */
const KEY_PACKS = [
	"GUILS",
	"GUIINV",
	"GUIREC",
	"GUIMG",
	"GUIPR",
	"GUIOPT",
	"GUIJRNL",
	"GUIMA",
	"GUISTORE",
	"GUILOAD",
	"GUISAVE",
	"START",
	"START2",
	"WORLD",
	"GUIW",
	"GUIBASE",
	"GUICG",
	"GUICHAP",
	"GUIMOVIE",
	"GUIPARTY",
];

const args = parseArgs(process.argv.slice(2), {
	out: "_tmp_/repro-shots",
	size: "1024x768",
	all: false,
});
const outDir = resolve(String(args.out));
await mkdir(outDir, { recursive: true });
const [screenW, screenH] = String(args.size).split("x").map(Number);
const onlyGame = typeof args.game === "string" ? args.game.toLowerCase() : null;
const onlyPack = typeof args.pack === "string" ? args.pack.toUpperCase() : null;
const captureAll = args.all === true;

const manifest = [];

for (const [gameType, folder] of Object.entries(GAMES)) {
	if (onlyGame && gameType !== onlyGame) continue;
	const root = gameFolder(folder);
	let harness;
	try {
		harness = await openHarness({ root, width: screenW, height: screenH });
	} catch (e) {
		console.error(`${gameType}: boot failed — ${e.message}`);
		manifest.push({ game: gameType, error: e.message });
		continue;
	}
	console.log(`\n=== ${gameType} ===`);

	// Build the list of (pack, windowId, label) scenarios to capture.
	const scenarios = [];
	if (onlyPack || captureAll) {
		let packs = await listChuPacks(harness);
		// Packs that ship only in unhardcoded data (no KEY entry) — GUILS is the load screen.
		for (const extra of ["GUILS"]) {
			if (!packs.includes(extra) && readChu(harness.engine, extra)) packs.push(extra);
		}
		if (onlyPack) packs = packs.filter((p) => p === onlyPack);
		else if (captureAll) packs = packs.filter((p) => KEY_PACKS.includes(p));
		for (const pack of packs) {
			const chu = readChu(harness.engine, pack);
			if (!chu) continue;
			for (const w of chu.windows) {
				scenarios.push({ pack, windowId: w.windowId, label: `${pack}-${w.windowId}` });
			}
		}
	} else {
		scenarios.push(
			{ pack: "GUILS", windowId: 0, label: "loading" },
			{ pack: "GUIW", windowId: 17, label: "death" },
		);
	}

	for (const { pack, windowId, label } of scenarios) {
		const row = { game: gameType, scenario: label, pack, windowId };
		const logStart = harness.diagnostics.length;
		try {
			const chu = readChu(harness.engine, pack);
			if (!chu) throw new Error(`pack ${pack} not found`);
			const index = chu.windows.findIndex((w) => w.windowId === windowId);
			if (index < 0) throw new Error(`window ${windowId} not in ${pack}`);
			const { manager, win } = makeWindow(harness.engine, chu, index, harness.screen);
			if (!win) throw new Error("createWindowFromChu returned null");
			// Fill in placeholder text so labels render visible content.
			for (const c of win.controls ?? []) {
				if (typeof c.setText === "function" && !c.queryText?.()) {
					try {
						c.setText(`[${c.controlId}]`);
					} catch {
						/* read-only control */
					}
				}
			}
			const w = Math.max(1, Math.min(win.frame.w, screenW));
			const h = Math.max(1, Math.min(win.frame.h, screenH));
			const rgba = renderToRgba(harness, manager, w, h);
			const file = `${gameType}-${label}.png`;
			await writeOut(resolve(outDir, file), encodePng(rgba, w, h));
			row.png = file;
			row.size = { w, h };
			row.controls = [...(win.controls ?? [])].map((c) => ({
				id: c.controlId,
				type: c.constructor.name,
				x: c.frame.x,
				y: c.frame.y,
				w: c.frame.w,
				h: c.frame.h,
				visible: c.isVisible?.() !== false,
			}));
			win.close();
		} catch (e) {
			row.error = e.message;
		}
		const diags = drainDiagnostics(harness, logStart).filter((d) => d.level <= 2);
		if (diags.length) row.diagnostics = diags.map((d) => d.message);
		manifest.push(row);
		if (row.error) console.error(`  ${label}: ${row.error}`);
	}
	const ok = manifest.filter((r) => r.game === gameType && !r.error).length;
	const err = manifest.filter((r) => r.game === gameType && r.error).length;
	console.log(`  ${ok} captured, ${err} failed`);
}

await writeFile(resolve(outDir, "manifest.json"), JSON.stringify(manifest, null, 2));
const totalOk = manifest.filter((r) => !r.error).length;
const totalErr = manifest.filter((r) => r.error).length;
console.log(`\n${totalOk} captured, ${totalErr} failed -> ${outDir}/manifest.json`);

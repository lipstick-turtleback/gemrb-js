// SPDX-License-Identifier: GPL-2.0-or-later
/**
 * Visual reproduction — render the fixed scenarios to PNG for each game.
 * Re-run after any change; git diff on the PNGs shows what moved.
 *
 * Scenarios:
 *   loading  — the GUILS load screen (IWDEE-LOAD-1: IWD:EE must not show BG2:EE's window)
 *   death    — the GUIW 17 death window (DEATHMOS-1/DEATHBAM-1/DEATHMOVIE-1)
 *
 * Usage (through the memory guard, rule 22):
 *   npm run mem:guard -- --limit 4G --label repro-shots -- \
 *     node --max-old-space-size=1024 tools/repro-shots.mjs [--out DIR] [--game NAME]
 *
 * Output: <out>/<game>-<scenario>.png plus a manifest.json with diagnostics.
 */

import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import {
	drainDiagnostics,
	encodePng,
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

const args = parseArgs(process.argv.slice(2), {
	out: "_tmp_/repro-shots",
	size: "1024x768",
});
const outDir = resolve(String(args.out));
await mkdir(outDir, { recursive: true });
const [screenW, screenH] = String(args.size).split("x").map(Number);
const onlyGame = typeof args.game === "string" ? args.game.toLowerCase() : null;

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

	for (const [scenario, pack, windowId] of [
		["loading", "GUILS", 0],
		["death", "GUIW", 17],
	]) {
		const row = { game: gameType, scenario, pack, windowId };
		const logStart = harness.diagnostics.length;
		try {
			const chu = readChu(harness.engine, pack);
			if (!chu) throw new Error(`pack ${pack} not found`);
			const index = chu.windows.findIndex((w) => w.windowId === windowId);
			if (index < 0) throw new Error(`window ${windowId} not in ${pack}`);
			const record = chu.windows[index];
			const { manager, win } = makeWindow(harness.engine, chu, index, harness.screen);
			if (!win) throw new Error("createWindowFromChu returned null");
			// Fill in the text the GUI script would set, so the shot shows real content.
			if (scenario === "death") {
				const label = win.getControl(0x0fffffff);
				if (label) label.setText("You have died.");
				const load = win.getControl(1);
				if (load) load.setText("Load");
				const quit = win.getControl(2);
				if (quit) quit.setText("Quit");
			}
			if (scenario === "loading") {
				const hint = win.getControl(gameType === "iwdee" ? 1 : 2);
				if (hint?.setText) hint.setText("Loading hint text for visual regression.");
			}
			const w = Math.max(1, Math.min(win.frame.w, screenW));
			const h = Math.max(1, Math.min(win.frame.h, screenH));
			const rgba = renderToRgba(harness, manager, w, h);
			const file = `${gameType}-${scenario}.png`;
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
			console.log(`  ${scenario}: ${w}x${h} -> ${file} (${row.controls.length} controls)`);
			win.close();
		} catch (e) {
			row.error = e.message;
			console.error(`  ${scenario}: ${e.message}`);
		}
		const diags = drainDiagnostics(harness, logStart).filter((d) => d.level <= 2);
		if (diags.length) row.diagnostics = diags.map((d) => d.message);
		manifest.push(row);
	}
}

await writeFile(resolve(outDir, "manifest.json"), JSON.stringify(manifest, null, 2));
console.log(`\nmanifest: ${outDir}/manifest.json`);

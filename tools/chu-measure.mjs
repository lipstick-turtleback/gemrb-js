// SPDX-License-Identifier: GPL-2.0-or-later
/**
 * CHU window measurement — instantiate every authored CHU window of a real
 * installation through the port's own import and draw path, then run the
 * test-kit's measureWindow over each one. Reports text that does not fit,
 * controls that leave the window, buttons whose picture and frame differ,
 * dead centres, and overlapping clickable controls.
 *
 * Usage (always through the memory guard, AGENTS.md rule 22):
 *   npm run mem:guard -- --limit 4G --label chu-measure -- \
 *     node --max-old-space-size=1024 tools/chu-measure.mjs [--root GAME_DIR]
 *
 * Flags: --root GAME_DIR (default BG2:EE), --pack NAME, --window ID,
 *        --size WxH (default 1024x768), --out DIR (default _tmp_/chu-measure)
 *
 * Output: <out>/manifest.json with one row per window record and its issues.
 */

import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { Button, Font, Label, Point } from "@gemrb-js/engine";

import { createMeasure } from "@gemrb-js/test-kit/measure-windows";
import {
	drainDiagnostics,
	listChuPacks,
	makeWindow,
	openHarness,
	parseArgs,
	readChu,
} from "./chu-harness.mjs";

const args = parseArgs(process.argv.slice(2), {
	out: "_tmp_/chu-measure",
	size: "1024x768",
});
const outDir = resolve(String(args.out));
await mkdir(outDir, { recursive: true });
const [screenW, screenH] = String(args.size).split("x").map(Number);
const onlyPack = typeof args.pack === "string" ? args.pack.toUpperCase() : null;
const onlyWindow = args.window === undefined ? null : Number(args.window);
const limit = Number(args.limit ?? 0);

const measureWindow = createMeasure({ Button, Font, Label, Point });

const harness = await openHarness({ root: args.root, width: screenW, height: screenH });
let packs = await listChuPacks(harness);
if (onlyPack) packs = packs.filter((name) => name === onlyPack);

const manifest = [];
let totalIssues = 0;
let totalWindows = 0;

for (const pack of packs) {
	let chu;
	try {
		chu = readChu(harness.engine, pack);
	} catch (error) {
		manifest.push({ pack, error: `parse: ${error.message}` });
		console.error(`${pack}: parse failed — ${error.message}`);
		continue;
	}
	if (!chu) {
		manifest.push({ pack, error: "resource missing" });
		console.error(`${pack}: resource missing`);
		continue;
	}
	for (let index = 0; index < chu.windows.length; index++) {
		const record = chu.windows[index];
		if (onlyWindow !== null && record.windowId !== onlyWindow) continue;
		if (limit > 0 && totalWindows >= limit) break;
		const row = {
			pack,
			index,
			windowId: record.windowId,
			w: record.width,
			h: record.height,
			issues: [],
		};
		const logStart = harness.diagnostics.length;
		try {
			const { manager, win } = makeWindow(harness.engine, chu, index, harness.screen);
			if (!win) throw new Error("createWindowFromChu returned null");
			const draw = () => {
				harness.screenBuffer.clear();
				harness.video.pushDrawingBuffer(harness.screenBuffer);
				manager.drawWindows(harness.video);
				harness.video.swapBuffers();
			};
			row.issues = measureWindow(win, draw);
			totalIssues += row.issues.length;
			totalWindows++;
			if (row.issues.length > 0) {
				console.log(`${pack}[${index}] win ${record.windowId}: ${row.issues.length} issue(s)`);
				for (const issue of row.issues) {
					console.log(`  ${issue.kind} control ${issue.id} (${issue.type})`);
				}
			}
			win.close();
		} catch (error) {
			row.error = error.stack ?? String(error);
			console.error(`${pack}[${index}] win ${record.windowId}: ${error.message}`);
		}
		const diagnostics = drainDiagnostics(harness, logStart).filter((entry) => entry.level <= 2);
		if (diagnostics.length > 0) row.diagnostics = diagnostics;
		manifest.push(row);
	}
	if (limit > 0 && totalWindows >= limit) break;
}

await writeFile(resolve(outDir, "manifest.json"), JSON.stringify(manifest, null, 2));
console.log(
	`\n${totalWindows} windows measured, ${totalIssues} issues across ${packs.length} packs`,
);
console.log(`manifest: ${outDir}/manifest.json`);

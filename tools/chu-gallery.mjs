// SPDX-License-Identifier: GPL-2.0-or-later
/**
 * CHU window gallery — render every authored CHU window of a real installation
 * through the port's own draw path and write one PNG per window record, one
 * contact sheet per pack, and a manifest of the imported geometry.
 *
 * Why: "the window looks right" is only checkable on the pixels the engine
 * produces. This tool renders with `SDL20VideoDriver` over `@gemrb-js/sdl`'s CPU
 * backend (the same driver the web host uses, minus the browser), driving
 * `WindowManager::DrawWindows` — the upstream composition law — for each record.
 *
 * Usage (always through the memory guard, AGENTS.md rule 22):
 *   npm run chu:gallery
 *   npm run mem:guard -- --limit 4G --label chu-gallery -- \
 *     node --max-old-space-size=1024 tools/chu-gallery.mjs --pack GUIREC --window 2
 *
 * Flags: --pack NAME (one pack), --window ID (one record id), --limit N,
 *        --out DIR (default grb-tmp/chu-gallery), --root GAME_DIR,
 *        --size WxH (display size, default 1024x768), --no-sheets
 *
 * Outputs under --out:
 *   <PACK>/<PACK>-<windowId>-<index>.png   one window record, cropped to it
 *   <PACK>-sheet.png                       contact sheet, manifest order
 *   manifest.json                          parsed record + control geometry
 */

import { resolve } from "node:path";
import { CursorFeedback } from "@gemrb-js/engine/core/GUI/WindowManager.js";
import {
	composeSheet,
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

const args = parseArgs(process.argv.slice(2), {
	out: "grb-tmp/chu-gallery",
	size: "1024x768",
	// parseArgs camel-cases flag names, so `--no-sheets` arrives as `noSheets`; reading
	// args["no-sheets"] meant the flag never took effect.
	noSheets: false,
});
const outDir = resolve(String(args.out));
const [screenW, screenH] = String(args.size).split("x").map(Number);
const onlyPack = typeof args.pack === "string" ? args.pack.toUpperCase() : null;
const onlyWindow = args.window === undefined ? null : Number(args.window);
const limit = Number(args.limit ?? 0);

const harness = await openHarness({ root: args.root, width: screenW, height: screenH });
let packs = await listChuPacks(harness);
if (onlyPack) packs = packs.filter((name) => name === onlyPack);

const manifest = [];
let rendered = 0;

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
	const tiles = [];
	for (let index = 0; index < chu.windows.length; index++) {
		const record = chu.windows[index];
		if (onlyWindow !== null && record.windowId !== onlyWindow) continue;
		if (limit > 0 && rendered >= limit) break;
		const row = {
			pack,
			index,
			windowId: record.windowId,
			windowName: record.windowName,
			w: record.width,
			h: record.height,
			controls: chu.controls
				.slice(record.firstControlIndex, record.firstControlIndex + record.controlCount)
				.map((control) => ({
					id: control.controlId,
					type: control.type,
					x: control.x,
					y: control.y,
					w: control.width,
					h: control.height,
					image: control.image,
					textStrRef: control.textStrRef,
					text: null,
				})),
		};
		const logStart = harness.diagnostics.length;
		try {
			const { manager, win } = makeWindow(harness.engine, chu, index, harness.screen);
			if (!win) throw new Error("createWindowFromChu returned null");
			manager.setCursorFeedback(CursorFeedback.MOUSE_NONE);
			for (const control of row.controls) {
				if (control.textStrRef != null)
					control.text = win.getControl(control.id)?.queryText() ?? null;
			}
			const w = Math.max(1, Math.min(win.frame.w, screenW));
			const h = Math.max(1, Math.min(win.frame.h, screenH));
			const rgba = renderToRgba(harness, manager, w, h);
			const file = `${pack}-${record.windowId}-${index}.png`;
			await writeOut(resolve(outDir, pack, file), encodePng(rgba, w, h));
			row.png = `${pack}/${file}`;
			row.rendered = { w, h };
			if (!args.noSheets) tiles.push({ rgba, w, h });
			rendered++;
			console.log(`${pack} window ${record.windowId} (${w}x${h}) -> ${row.png}`);
			win.close();
		} catch (error) {
			row.error = error.stack ?? String(error);
			console.error(`${pack} window ${record.windowId}: ${error.message}`);
		}
		// The engine's own complaints for this record (missing art, bad geometry):
		// rule 12 forbids dropping them, and they are the audit's best evidence.
		const diagnostics = drainDiagnostics(harness, logStart).filter(
			(entry) => entry.level <= 2, // FATAL / ERROR / WARNING
		);
		if (diagnostics.length > 0) row.diagnostics = diagnostics;
		manifest.push(row);
	}
	if (tiles.length > 0) {
		const sheet = composeSheet(tiles);
		await writeOut(resolve(outDir, `${pack}-sheet.png`), encodePng(sheet.rgba, sheet.w, sheet.h));
		console.log(`${pack}: sheet ${sheet.w}x${sheet.h} (${tiles.length} windows)`);
	}
	if (limit > 0 && rendered >= limit) break;
}
await writeOut(resolve(outDir, "manifest.json"), JSON.stringify(manifest, null, 2));
console.log(`\n${rendered} window(s) rendered into ${outDir}`);
if (rendered === 0) console.error("CHU gallery: no matching windows rendered");
if (rendered === 0 || manifest.some((row) => row.error)) process.exitCode = 1;

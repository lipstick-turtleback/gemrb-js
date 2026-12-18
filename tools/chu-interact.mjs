// SPDX-License-Identifier: GPL-2.0-or-later
/**
 * CHU interaction sweep — drive GemRB's input path over every control of every
 * authored CHU window and record what each control answers.
 *
 * Why: a CHU record imports cleanly long before its controls do anything. This
 * walk dispatches exactly the events `EventMgr` would deliver (`MouseMove`,
 * `MouseDown`, `MouseUp`, `MouseScroll` at each control's centre) and reports,
 * per control: was it created, which `Control::actions` keys does it carry, was
 * the event consumed, and did anything throw. It separates "the window exists"
 * from "the window responds" and catches silent dead controls and input-path
 * exceptions. Bare-import actions are few by design — the GUI scripts wire most
 * controls at open time — so this is the structural baseline; a probe that runs
 * the real `Open*` function first extends it to the wired state.
 *
 * Usage (always through the memory guard, AGENTS.md rule 22):
 *   npm run chu:interact
 *   npm run mem:guard -- --limit 4G --label chu-interact -- \
 *     node --max-old-space-size=1024 tools/chu-interact.mjs --pack GUIINV
 *
 * Flags: --size WxH, --pack NAME, --root GAME_DIR, --out FILE (default grb-tmp/chu-interact.json)
 */

import { resolve } from "node:path";
import { EventMgr, GEM_MB, Point } from "@grb/engine";
import {
	listChuPacks,
	makeWindow,
	openHarness,
	parseArgs,
	readChu,
	renderToRgba,
	writeOut,
} from "./chu-harness.mjs";

const args = parseArgs(process.argv.slice(2), { out: "grb-tmp/chu-interact.json" });
const outFile = resolve(String(args.out));
const onlyPack = typeof args.pack === "string" ? args.pack.toUpperCase() : null;

const [width, height] = String(args.size ?? "1024x768")
	.split("x")
	.map(Number);
const harness = await openHarness({ root: args.root, width, height });
let packs = await listChuPacks(harness);
if (onlyPack) packs = packs.filter((name) => name === onlyPack);

const out = [];
let exceptions = 0;
if (packs.length === 0) {
	console.error(`CHU interaction: no matching packs (${onlyPack ?? "all"})`);
	process.exitCode = 1;
}

for (const pack of packs) {
	let chu;
	try {
		chu = readChu(harness.engine, pack);
	} catch (error) {
		out.push({ pack, error: `parse: ${error.message}` });
		console.error(`${pack}: parse failed — ${error.message}`);
		continue;
	}
	if (!chu) {
		out.push({ pack, error: "resource missing" });
		console.error(`${pack}: resource missing`);
		continue;
	}
	for (let index = 0; index < chu.windows.length; index++) {
		const record = chu.windows[index];
		const row = {
			pack,
			index,
			windowId: record.windowId,
			name: record.windowName,
			controls: [],
		};
		try {
			const { manager, win } = makeWindow(harness.engine, chu, index, harness.screen);
			if (!win) throw new Error("createWindowFromChu returned null");
			let time = 0;
			const eventMgr = new EventMgr({ windowManager: manager, getMilliseconds: () => time });
			manager.setEventMgr(eventMgr);
			const controls = chu.controls.slice(
				record.firstControlIndex,
				record.firstControlIndex + record.controlCount,
			);
			for (const spec of controls) {
				const control = win.getControl(spec.controlId);
				const entry = {
					id: spec.controlId,
					type: spec.type,
					image: spec.image,
					created: Boolean(control),
					actions: [],
					consumed: {},
					errors: [],
				};
				if (spec.textStrRef != null && control) {
					entry.textStrRef = spec.textStrRef;
					entry.text = control.queryText();
					entry.hasFont = Boolean(control.font);
					if (entry.text !== harness.engine.getString(spec.textStrRef)) {
						entry.errors.push("Label differs from resolved string");
					}
				}
				if (control?.actions instanceof Map)
					entry.actions = [...control.actions.keys()].map((key) => `0x${(key >>> 0).toString(16)}`);
				if (control && control.frame.w > 0 && control.frame.h > 0) {
					const centre = control.convertPointToScreen(
						new Point(Math.floor(control.frame.w / 2), Math.floor(control.frame.h / 2)),
					);
					// Start each control outside EventMgr's double-click interval.
					time += eventMgr.DCDelay + 1;
					const events = [
						["MouseMove", () => EventMgr.createMouseMotionEvent(centre)],
						["MouseDown", () => EventMgr.createMouseBtnEvent(centre, GEM_MB.ACTION, true)],
						["MouseUp", () => EventMgr.createMouseBtnEvent(centre, GEM_MB.ACTION, false)],
						["MouseScroll", () => EventMgr.createMouseWheelEvent({ x: 0, y: 1 })],
					];
					for (const [label, createEvent] of events) {
						try {
							entry.consumed[label] = eventMgr.dispatchEvent(createEvent());
						} catch (error) {
							entry.errors.push(`${label}: ${error.message}`);
							exceptions++;
						}
					}
				}
				row.controls.push(entry);
			}
			// one draw pass per window after the sweep: draw-path failures show up here
			try {
				renderToRgba(harness, manager, 1, 1);
			} catch (error) {
				row.drawError = error.message;
				exceptions++;
			}
			win.close();
		} catch (error) {
			row.error = error.stack ?? String(error);
			exceptions++;
		}
		out.push(row);
	}
}

await writeOut(outFile, JSON.stringify(out, null, 1));
const windows = out.filter((row) => !row.error);
const controls = windows.flatMap((row) => row.controls);
console.log(
	JSON.stringify(
		{
			packs: packs.length,
			windows: out.length,
			windowsErrored: out.length - windows.length,
			controls: controls.length,
			controlsExercised: controls.filter((control) => Object.keys(control.consumed).length === 4)
				.length,
			labels: controls.filter((control) => control.textStrRef != null).length,
			controlsMissing: controls.filter((control) => !control.created).length,
			controlsWithAction: controls.filter((control) => control.actions.length > 0).length,
			exceptions,
			windowErrors: out.filter((row) => row.error).map((row) => `${row.pack}/${row.windowId}`),
			controlErrorSamples: controls
				.filter((control) => control.errors.length)
				.slice(0, 20)
				.map((control) => `${control.id}: ${control.errors[0]}`),
		},
		null,
		1,
	),
);
console.log(`-> ${outFile}`);
if (
	windows.length === 0 ||
	windows.length !== out.length ||
	exceptions ||
	controls.some((control) => !control.created || control.errors.length)
)
	process.exitCode = 1;

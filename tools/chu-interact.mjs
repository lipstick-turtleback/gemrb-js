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
 * Flags: --scripted, --size WxH, --pack NAME, --root GAME_DIR, --out FILE (default _tmp_/chu-interact.json)
 */

import assert from "node:assert/strict";
import { resolve } from "node:path";
import {
	ControlAction,
	ControlType,
	EventMgr,
	GEM_MB,
	Point,
	WindowAction,
} from "@gemrb-js/engine";
import {
	listChuPacks,
	makeWindow,
	openHarness,
	parseArgs,
	readChu,
	renderToRgba,
	writeOut,
} from "./chu-harness.mjs";

/** Exercise the scripting interface on a disposable, freshly imported window.
 * Keep audit bindings separate from the counts of game-script actions.
 * A linked scrollbar already has a handler: observe its real scroll view.
 */
function probeControl(control) {
	const type = control.ControlType;
	if (type === ControlType.SCROLLBAR && control.superView?.vscroll === control) {
		const view = control.superView;
		const area = view.superView;
		assert.equal(area.scrollview, view);
		// A TextArea whose CHU font this install lacks lays out no lines. PST:EE's unused
		// GUIREC window 2 names BG2's STONESML. Upstream would dereference the null font
		// (CHUImporter.cpp:269–278) if a script opened it; none does, so report it as data.
		if (!area.font) return "linked scroll, text area font missing from this install";
		area.setText("Audit line\n".repeat(150));
		view.update();
		assert.ok(control.frame.w > 0);
		control.setValue(0);
		control.setValue(1);
		assert.equal(view.contentView.frame.origin.y, -1);
		control.setValue(0);
		assert.equal(view.contentView.frame.origin.y, 0);
		return "linked scroll";
	}
	if (type === ControlType.SLIDER) {
		control.setPosition(control.knobStepsCount);
		assert.equal(control.getPosition(), control.knobStepsCount);
		control.setPosition(0);
		assert.equal(control.getPosition(), 0);
		return "slider endpoints";
	}
	if (type === ControlType.SCROLLBAR) {
		control.setValueRange(0, 10);
		control.setValue(0);
		let seen;
		control.setAction(ControlAction.ValueChange, (c) => {
			seen = c.getValue();
		});
		control.setValue(7);
		assert.equal(seen, 7);
		return "value change";
	}
	if (type === ControlType.BUTTON) {
		let presses = 0;
		control.setAction(ControlAction.Click, (btn) => {
			assert.equal(btn, control);
			presses++;
			btn.setText("A");
		});
		control.setDisabled(true);
		control.performAction();
		assert.equal(presses, 0);
		control.setDisabled(false);
		control.performAction();
		assert.equal(presses, 1);
		assert.equal(control.queryText().toUpperCase(), "A");
		control.setAction(ControlAction.Click, null);
		assert.equal(control.performAction(), false);
		return "press and unbind";
	}
	if ([ControlType.LABEL, ControlType.TEXTAREA, ControlType.EDIT].includes(type)) {
		control.setText("A");
		if (type !== ControlType.EDIT || control.max > 0)
			assert.equal(control.queryText().toUpperCase(), "A");
		control.setText(null);
		assert.equal(control.queryText(), "");
		return "write and clear";
	}
	throw new Error(`Unhandled control type ${type}`);
}

const args = parseArgs(process.argv.slice(2), { out: "_tmp_/chu-interact.json" });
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
					// Font.cpp:539–567. Spare space before alignment or wrapping, in game pixels.
					if (control.font && entry.text) {
						const size = control.font.stringSize(entry.text);
						entry.spareWidth = control.frame.w - size.w;
						entry.spareHeight = control.frame.h - size.h;
					}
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
			if (args.scripted) {
				for (const entry of row.controls) {
					// CHUImporter.cpp:347–350 can omit a scrollbar. The importer logs it and
					// controlsMissing still fails the sweep. There is no script target to probe.
					if (!entry.created) continue;
					try {
						entry.probe = probeControl(win.getControl(entry.id));
					} catch (error) {
						entry.errors.push(`Script: ${error.message}`);
						exceptions++;
					}
				}
				renderToRgba(harness, manager, 1, 1);
				row.closed = 0;
				win.setEventHandler(WindowAction.Closed, () => {
					row.closed++;
				});
			}
			win.close();
			if (args.scripted) assert.equal(row.closed, 1);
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

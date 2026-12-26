// SPDX-License-Identifier: GPL-2.0-or-later
// Drive the script-facing window service on installed layouts, without
// inventing game callbacks for records that have no BG2 script opener.
import assert from "node:assert/strict";
import { EventMgr, GEM_KEY, GEM_MB, ModalShadow, Point } from "@gemrb-js/engine";
import { listChuPacks, readChu } from "./chu-harness.mjs";

export async function replayLayouts(harness, svc, manager, events) {
	const { video, screenBuffer, engine } = harness;
	const draw = () => {
		screenBuffer.clear();
		video.pushDrawingBuffer(screenBuffer);
		manager.drawWindows(video);
		video.swapBuffers();
	};
	const key = (code) => {
		for (const down of [true, false]) events.dispatchEvent(EventMgr.createKeyEvent(code, down));
	};
	const reset = () => {
		for (const w of [...manager.windows].reverse()) w.close();
		manager.destroyClosedWindows();
	};
	const rows = [];
	reset();
	for (const pack of await listChuPacks(harness)) {
		const chu = readChu(engine, pack);
		if (!chu) throw new Error(`Missing CHU pack ${pack}`);
		const seen = new Set();
		for (const [index, record] of chu.windows.entries()) {
			const { windowId, firstControlIndex, controlCount } = record;
			const row = { pack, index, windowId, controlCount, pointerTargets: 0, textReads: 0 };
			rows.push(row);
			// CHUImporter.GetWindow resolves the first record with this ID.
			// The separate chu:interact pass addresses duplicate records by index.
			if (seen.has(windowId)) {
				row.duplicate = true;
				continue;
			}
			seen.add(windowId);
			try {
				const win = svc.loadWindow(windowId, pack);
				assert.ok(win, "LoadWindow failed");
				assert.equal(win.frame.w, record.width);
				assert.equal(win.frame.h, record.height);
				win.displayModal(ModalShadow.Gray);
				assert.equal(manager.modalWindow(), win);
				assert.equal(svc.loadWindow(windowId, pack), win, "duplicate window opened");
				const controls = chu.controls
					.slice(firstControlIndex, firstControlIndex + controlCount)
					.map((spec) => {
						const control = win.getControl(spec.controlId);
						assert.ok(control, `missing control ${spec.controlId}`);
						return control;
					});
				const inspect = () => {
					draw();
					for (const c of controls) {
						const text = c.queryText?.() ?? c.text;
						if (!text) continue;
						row.textReads++;
						assert.doesNotMatch(
							String(text),
							/\b(?:NaN|undefined)\b|\[object Object\]|^null$|\uFFFD/,
							`control ${c.controlId}`,
						);
					}
				};
				inspect();
				for (const control of controls) {
					const { w, h } = control.frame;
					if (w <= 0 || h <= 0) continue;
					const pt = control.convertPointToScreen(new Point(Math.floor(w / 2), Math.floor(h / 2)));
					events.dispatchEvent(EventMgr.createMouseMotionEvent(pt));
					for (const button of [GEM_MB.ACTION, GEM_MB.MENU]) {
						for (const down of [true, false])
							events.dispatchEvent(EventMgr.createMouseBtnEvent(pt, button, down));
					}
					row.pointerTargets++;
				}
				key(GEM_KEY.TAB);
				inspect();
				key(GEM_KEY.ESCAPE);
				assert.ok(!manager.isOpenWindow(win), "Escape left the modal open");
				manager.destroyClosedWindows();
				const reopened = svc.loadWindow(windowId, pack);
				assert.ok(reopened && reopened !== win && manager.isOpenWindow(reopened), "stale reopen");
				row.reopened = true;
			} catch (error) {
				row.error = error.message;
			} finally {
				reset();
			}
		}
	}
	return rows;
}

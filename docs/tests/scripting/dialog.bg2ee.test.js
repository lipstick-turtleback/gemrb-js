// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { parseDlg } from "../../../packages/engine/src/plugins/DLGImporter/DLGImporter.js";
import { indexedBG2EE } from "../indexed-bg2ee.js";

test("stock BG2:EE indexed DLG state ranges, redirects and journal flags", {
	skip: process.env.GRB_TEST_EE === "0" ? "BG2:EE explicitly disabled" : false,
}, async () => {
	let files = 0,
		states = 0,
		transitions = 0,
		sentinels = 0,
		mixed = 0,
		external = 0,
		repeat = 0;
	const journal = [0, 0, 0, 0];
	for await (const { name, bytes } of indexedBG2EE((e) => e.type === 0x3f3)) {
		const dlg = parseDlg({ name, bytes });
		assert.equal(dlg.version, 104, name);
		assert.equal(dlg.flags, 0, name);
		files++;
		states += dlg.states.length;
		transitions += dlg.transitions.length;
		for (const state of dlg.states) {
			if (state.triggerIndex === 0xffffffff) sentinels++;
			if (!state.transitionsCount) continue;
			const end = state.firstTransition + state.transitionsCount;
			assert.ok(end <= dlg.transitions.length, name);
			const replies = dlg.transitions.slice(state.firstTransition, end);
			if (
				replies.some((t) => t.textStrRef === 0xffffffff) &&
				replies.some((t) => t.textStrRef !== 0xffffffff)
			)
				mixed++;
		}
		for (const t of dlg.transitions) {
			if (t.flags & 16) {
				journal[Number(!!(t.flags & 64)) + 2 * Number(!!(t.flags & 256))]++;
				assert.equal((t.flags >>> 16) & 255, 0, name);
			}
			if (t.flags & 8) continue;
			if (t.dialog && t.dialog.toUpperCase() !== name.toUpperCase()) external++;
			if (t.flags & 2 && t.textStrRef === 0xffffffff) repeat++;
		}
	}
	assert.deepEqual(
		{ files, states, transitions, sentinels, mixed, external, repeat, journal },
		{
			files: 2884,
			states: 49235,
			transitions: 83121,
			sentinels: 38675,
			mixed: 187,
			external: 19675,
			repeat: 9816,
			journal: [383, 1573, 580, 0],
		},
	);
});

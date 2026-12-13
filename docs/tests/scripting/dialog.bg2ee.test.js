// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { NodeFilesystem } from "@grb/platform-node/filesystem";
import { openBifArchive } from "../../../packages/engine/src/plugins/BIFImporter/BIFImporter.js";
import { parseDlg } from "../../../packages/engine/src/plugins/DLGImporter/DLGImporter.js";
import {
	parseChitinKey,
	splitLocator,
} from "../../../packages/engine/src/plugins/KEYImporter/KEYImporter.js";

test("stock BG2:EE indexed DLG state ranges, redirects and journal flags", {
	skip: process.env.GRB_TEST_EE === "0" ? "BG2:EE explicitly disabled" : false,
}, async () => {
	const fs = new NodeFilesystem(
		fileURLToPath(new URL("../../../_blobs_/Baldur's Gate II Enhanced Edition/", import.meta.url)),
	);
	const file = await fs.open("chitin.key");
	const key = await parseChitinKey(file).finally(() => file.close());
	const groups = new Map();
	for (const entry of key.resources.values()) {
		if (entry.type !== 0x3f3) continue;
		const { bifIndex } = splitLocator(entry.locator);
		if (!groups.has(bifIndex)) groups.set(bifIndex, []);
		groups.get(bifIndex).push(entry);
	}
	let files = 0,
		states = 0,
		transitions = 0,
		sentinels = 0,
		mixed = 0,
		external = 0,
		repeat = 0;
	const journal = [0, 0, 0, 0];
	for (const [index, entries] of groups) {
		const archive = await openBifArchive(await fs.open(key.bifs[index].name), { lazy: true });
		try {
			for (const { resRef: name, locator } of entries) {
				const bytes = await archive.getEntry(locator);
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
		} finally {
			await archive.close();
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

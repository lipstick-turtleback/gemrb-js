// SPDX-License-Identifier: GPL-2.0-or-later
import { fileURLToPath } from "node:url";
import { NodeFilesystem } from "@gemrb-js/platform-node/filesystem";
import { openBifArchive } from "../../packages/engine/src/plugins/BIFImporter/BIFImporter.js";
import {
	parseChitinKey,
	splitLocator,
} from "../../packages/engine/src/plugins/KEYImporter/KEYImporter.js";

// Base KEY only. Group by archive and keep at most one BIFF handle open.
export async function* indexedBG2EE(include) {
	const fs = new NodeFilesystem(
		fileURLToPath(new URL("../../_blobs_/Baldur's Gate II Enhanced Edition/", import.meta.url)),
	);
	const file = await fs.open("chitin.key");
	const key = await parseChitinKey(file).finally(() => file.close());
	const groups = new Map();
	for (const entry of key.resources.values()) {
		if (!include(entry)) continue;
		const { bifIndex } = splitLocator(entry.locator);
		if (!groups.has(bifIndex)) groups.set(bifIndex, []);
		groups.get(bifIndex).push(entry);
	}
	for (const [index, entries] of groups) {
		const archive = await openBifArchive(await fs.open(key.bifs[index].name), { lazy: true });
		try {
			for (const { resRef: name, locator } of entries) {
				const bytes = await archive.getEntry(locator);
				yield { name, bytes };
			}
		} finally {
			await archive.close();
		}
	}
}

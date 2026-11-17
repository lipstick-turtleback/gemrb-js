// SPDX-License-Identifier: GPL-2.0-or-later

import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";

const FILES = new Set(["manifest.json", "BALDUR.GAM", "BALDUR.SAV"]);

/** The ZIP keeps the native files together and identifies their installation. */
export function exportSaveFile(save, install) {
	return zipSync(
		{
			"manifest.json": strToU8(JSON.stringify({ version: 1, install })),
			"BALDUR.GAM": save.gam,
			"BALDUR.SAV": save.sav,
		},
		{ level: 0 },
	); // SAV entries are already compressed.
}

export function importSaveFile(bytes, install) {
	const seen = new Set();
	const entries = unzipSync(bytes, {
		filter: ({ name }) => {
			if (!FILES.has(name)) return false;
			if (seen.has(name)) throw new Error(`Duplicate save entry ${name}`);
			seen.add(name);
			return true;
		},
	});
	const { "manifest.json": manifest, "BALDUR.GAM": gam, "BALDUR.SAV": sav } = entries;
	if (!manifest?.length || !gam?.length || !sav?.length) {
		throw new Error("The ZIP is missing its save manifest, GAM or SAV");
	}
	const metadata = JSON.parse(strFromU8(manifest));
	if (metadata?.version !== 1) throw new Error("Unsupported save file version");
	if (!install || metadata.install !== install)
		throw new Error("The save uses a different game installation");
	return { gam, sav };
}

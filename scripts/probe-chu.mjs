// SPDX-License-Identifier: GPL-2.0-or-later
// Throwaway probe: what does the demo's GUIW window pack actually contain for
// the message window (12), action bar (3), portraits (1) and dialog panes.

import { bootEngine, extToType, parseChu } from "@grb/engine";
import { nodeCompression } from "@grb/platform-node/compression";
import { NodeFilesystem } from "@grb/platform-node/filesystem";

const quiet = { warning() {}, debug() {}, message() {}, error() {}, once() {}, getLevel: () => 0 };
const path = new URL("../_blobs_/bg2-demo/game/", import.meta.url).pathname;
const eng = await bootEngine({
	filesystem: new NodeFilesystem(path),
	compression: nodeCompression,
	config: { gamePath: path },
	logger: quiet,
});

for (const n of ["guiwdmb", "guiwdmb8", "guiwbtp2", "guiwbtp3", "guwbtp2", "guwbtp3", "guwbtp28"]) {
	const mos = eng.cache.peekMosSprite?.(n) ?? "peek-null";
	console.log("MOS", n, mos === "peek-null" ? "(peek null)" : `${mos.Frame?.w}x${mos.Frame?.h}`);
}

for (const pack of ["GUIW08", "GUIW10", "GUIW13", "GUIW", "GUIWORLD", "GAME"]) {
	const bytes = eng.scheduler.getBytesSync(pack, extToType("chu"));
	if (!bytes) {
		console.log("CHU", pack, "missing");
		continue;
	}
	const chu = parseChu(bytes, pack);
	console.log(
		"CHU",
		pack,
		"windows:",
		chu.windows.map((w, i) => `${i}:${w.windowId}/${w.name}/${w.width}x${w.height}`).join(" "),
	);
	if (pack !== "GUIW13" && pack !== "GUIW08" && pack !== "GUIW10") continue;
	for (const id of [0, 1, 3, 9, 12, 25]) {
		const idx = chu.windows.findIndex((w) => w.windowId === id);
		if (idx < 0) {
			console.log("  win", id, "absent");
			continue;
		}
		const w = chu.windows[idx];
		console.log(
			"  win",
			id,
			w.name,
			`${w.width}x${w.height}`,
			"bgFlag",
			w.backgroundFlag,
			"bgMos",
			w.backgroundMos,
			"controls:",
		);
		for (let i = 0; i < w.controlCount; i++) {
			const c = chu.controls[w.firstControlIndex + i];
			console.log(
				"   ",
				c.controlId,
				"type",
				c.type,
				`${c.x},${c.y} ${c.width}x${c.height}`,
				"img",
				c.image ?? c.background1 ?? c.textareaId ?? "",
				"textarea",
				c.textareaId ?? "",
				"bar",
				c.scrollbarId ?? "",
			);
		}
	}
}

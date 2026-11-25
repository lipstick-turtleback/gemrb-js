// Print CHU pack window entries (ids, frames, background MOS) for BG2:EE packs.
//   node scripts/diag-chu.mjs [GUIWORLD]
// SPDX-License-Identifier: GPL-2.0-or-later
import { bootEngine, extToType } from "@grb/engine";
import { nodeCompression } from "@grb/platform-node/compression";
import { NodeFilesystem } from "@grb/platform-node/filesystem";

const GAME = decodeURIComponent(
	new URL("../_blobs_/Baldur's Gate II Enhanced Edition/", import.meta.url).pathname,
);
const pack = process.argv[2] ?? "GUIWORLD";
const silent = {
	warning() {},
	error() {},
	debug() {},
	message() {},
	combat() {},
	fatal() {},
	once() {},
	getLevel: () => 0,
};

const eng = await bootEngine({
	filesystem: new NodeFilesystem(GAME),
	compression: nodeCompression,
	config: { gamePath: GAME },
	logger: silent,
});
console.log(
	"has chu:",
	eng.gameData.exists(pack, extToType("chu"), true),
	"sched:",
	eng.scheduler.hasSync(pack, extToType("chu")),
);
const { parseChu } = await import("@grb/engine");
const bytes = await eng.scheduler.getBytes(pack, extToType("chu"));
if (!bytes) {
	console.log("no bytes");
}
const chu = bytes ? parseChu(bytes, pack) : null;
if (!chu) {
	console.log("chu not loaded");
} else {
	for (const w of chu.windows) {
		console.log(
			`win ${w.windowId} frame ${w.x},${w.y} ${w.width}x${w.height} bgFlag=${w.backgroundFlag} mos=${w.backgroundMos ?? "-"} controls=${w.controlCount}`,
		);
	}
	const mos = chu.windows.find((w) => w.backgroundFlag === 1 && w.backgroundMos);
	if (mos)
		console.log("bg mos exists:", eng.scheduler.hasSync(mos.backgroundMos, extToType("mos")));
}

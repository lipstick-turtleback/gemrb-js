// SPDX-License-Identifier: GPL-2.0-or-later
// Load one area from a real game folder (default local BG2:EE) and print every
// WARNING/ERROR the engine logs. node scripts/probe-ee-area.mjs [AR0604] [gameRoot]
import { bootEngine, composeAreaView } from "../packages/engine/src/index.js";
import { nodeCompression } from "../packages/platform-node/src/compression.js";
import { NodeFilesystem } from "../packages/platform-node/src/filesystem.js";

const area = process.argv[2] ?? "AR0604";
const ALL = area === "all";
const GAME = process.argv[3] ?? "_blobs_/Baldur's Gate II Enhanced Edition/";
const seen = new Map();
const rec =
	(lvl) =>
	(owner, fmt, ...a) => {
		let i = 0;
		const m = `${lvl} [${owner}] ${String(fmt).replace(/\{\}/g, () => String(a[i++]))}`;
		seen.set(m, (seen.get(m) ?? 0) + 1);
	};
const logger = {
	warning: rec("WARN"),
	error: rec("ERROR"),
	fatal: rec("FATAL"),
	debug() {},
	message() {},
	combat() {},
	once: (_k, lvl, owner, fmt, ...a) => rec(lvl === 2 ? "WARN" : "ERROR")(owner, fmt, ...a),
	getLevel: () => 0,
};
const clock = 0;
const eng = await bootEngine({
	filesystem: new NodeFilesystem(GAME),
	compression: nodeCompression,
	config: { gamePath: GAME },
	logger,
	getMilliseconds: () => clock,
});
const names = ALL ? [...(eng.cache.areaNames?.() ?? [])] : [area];
if (ALL && names.length === 0) {
	const { parseChitinKey } = await import("../packages/engine/src/index.js");
	const key = await parseChitinKey(await new NodeFilesystem(GAME).open("chitin.key"));
	for (const e of key.resources.values())
		if (e.type === 0x3f2 && !/^AR\d{4}$/.test(e.resRef)) names.push(e.resRef);
}
for (const name of names.sort()) {
	const before = new Set(seen.keys());
	try {
		const view = await composeAreaView({
			scheduler: eng.scheduler,
			name,
			logger,
			compression: nodeCompression,
		});
		eng.cache.setSearchmap(name, view.searchmap);
		await eng.cache.prefetchArea(name);
		eng.game.getMap(name, true).initActors?.();
		if (!ALL) {
			const px = view.floor?.rgba;
			if (px) {
				let o = 0;
				for (let i = 3; i < px.length; i += 4) if (px[i]) o++;
				console.log(
					`floor ${view.floor.width}x${view.floor.height}, ${((o / (px.length / 4)) * 100).toFixed(1)}% opaque`,
				);
			}
		}
	} catch (err) {
		seen.set(`THROW [${name}] ${err.message}`, 1);
	}
	if (ALL)
		for (const m of seen.keys()) if (!before.has(m)) console.log(`${name}: ${m}`.slice(0, 200));
}
if (!ALL) for (const [m, n] of seen) console.log(`${n}x ${m}`);
console.log(`${seen.size} unique warnings/errors over ${names.length} area(s)`);

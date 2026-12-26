// SPDX-License-Identifier: GPL-2.0-or-later
// Review queue: action handlers still marked "unverified, mechanically translated" in ActionLinks.js,
// ranked by how often real game scripts (compiled BCS in the key) use them.
// node scripts/review-queue.mjs [gameRoot] [top=40]

import { readFileSync } from "node:fs";
import { decryptIfEncrypted, openBifArchive, parseChitinKey } from "@gemrb-js/engine";
import { NodeFilesystem } from "@gemrb-js/platform-node/filesystem";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";

const root = process.argv[2] ?? gameFolder("Baldur's Gate II Enhanced Edition");
const top = Number(process.argv[3] ?? 40);
const fs = new NodeFilesystem(root);
const key = await parseChitinKey(await fs.open("chitin.key"));
const archives = new Map();
const entry = async (e) => {
	const bi = (e.locator & 0xfff00000) >>> 20;
	let ar = archives.get(bi);
	if (!ar) {
		ar = await openBifArchive(await fs.open(key.bifs[bi].name));
		archives.set(bi, ar);
	}
	return ar.getEntry(e.locator, e.type);
};
const names = new Map();
const actionIds = decryptIfEncrypted(await entry(key.lookup("ACTION", 0x3f0)));
for (const l of new TextDecoder("latin1").decode(actionIds).split(/\r?\n/)) {
	const m = /^\s*(\d+)\s+(\w+)/.exec(l);
	if (m && !names.has(+m[1])) names.set(+m[1], m[2].toLowerCase());
}
const counts = new Map();
for (const e of key.resources.values()) {
	if (e.type !== 0x3ef) continue;
	const text = new TextDecoder("latin1").decode(await entry(e));
	for (const m of text.matchAll(/AC\r?\n(\d+)/g)) {
		const n = names.get(+m[1]) ?? `#${m[1]}`;
		counts.set(n, (counts.get(n) ?? 0) + 1);
	}
}
const src = readFileSync("packages/engine/src/core/GameScript/ActionLinks.js", "utf8");
const unverified = new Set();
for (const m of src.matchAll(/unverified, mechanically translated[^\n]*\n\s*\[\s*\n?\s*"(\w+)"/g))
	unverified.add(m[1]);
let shown = 0;
for (const [n, c] of [...counts].sort((a, b) => b[1] - a[1])) {
	if (!unverified.has(n)) continue;
	console.log(`${String(c).padStart(6)}  ${n}`);
	if (++shown >= top) break;
}
console.log(`${unverified.size} unverified named handlers remain`);

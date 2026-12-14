// SPDX-License-Identifier: GPL-2.0-or-later
// Pins the installation table of docs/engine/mechanics/resources/talk-tables.md: for each
// shipped English dialog.tlk the record count and pool base, the independent flag counts
// (sound, tag, zero bytes, named sound with zero bytes), the SHA-256 the page prints, and the
// header/span invariants the page states in prose. Reading the row table directly is deliberate:
// it is the only way to count a flag on rows the engine never resolves.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";
import { fileURLToPath } from "node:url";

const FILES = [
	["BG2 demo", "../../../_blobs_/bg2-demo/game/dialog.tlk"],
	["BG:EE", "../../../_blobs_/Baldur's Gate Enhanced Edition/lang/en_US/dialog.tlk"],
	["BG2:EE", "../../../_blobs_/Baldur's Gate II Enhanced Edition/lang/en_US/dialog.tlk"],
	["IWD:EE", "../../../_blobs_/Icewind Dale Enhanced Edition/lang/en_US/dialog.tlk"],
];

function census(bytes) {
	const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	const count = view.getUint32(10, true);
	const base = view.getUint32(14, true);
	const row = {
		language: view.getUint16(8, true),
		count,
		base,
		sound: 0,
		tag: 0,
		zero: 0,
		named: 0,
	};
	let end = 0;
	let row1EndsLf = false;
	for (let i = 0; i < count; i++) {
		const p = 18 + 26 * i;
		const flags = view.getUint16(p, true);
		let name = "";
		for (let k = 0; k < 8; k++) name += String.fromCharCode(bytes[p + 2 + k]);
		name = name.replace(/[\0 ]+$/, "");
		const start = view.getUint32(p + 18, true);
		const length = view.getUint32(p + 22, true);
		if (flags & 2) row.sound++;
		if (flags & 4) row.tag++;
		if (length === 0) row.zero++;
		if (flags & 2 && name && length === 0) row.named++;
		if (i === 1 && length) row1EndsLf = bytes[base + start + length - 1] === 10;
		end = Math.max(end, base + start + length);
	}
	return {
		...row,
		end,
		size: bytes.byteLength,
		row1EndsLf,
		sha: createHash("sha256").update(bytes).digest("hex"),
	};
}

test("every shipped dialog.tlk matches the measured header, flag and hash table", {
	skip:
		process.env.GRB_TEST_DATA !== "1"
			? "the demo row runs only under `npm run test:demo` (GRB_TEST_DATA=1)"
			: FILES.some(([, rel]) => !existsSync(fileURLToPath(new URL(rel, import.meta.url))))
				? "a dialog.tlk is missing"
				: false,
}, () => {
	const results = FILES.map(([label, rel]) => [
		label,
		census(readFileSync(fileURLToPath(new URL(rel, import.meta.url)))),
	]);
	assert.deepEqual(
		results.map(([label, r]) => [label, r.count, r.base, r.sound, r.tag, r.zero, r.named]),
		[
			["BG2 demo", 61393, 1596236, 61393, 0, 338, 0],
			["BG:EE", 34000, 884018, 5345, 4485, 837, 194],
			["BG2:EE", 103599, 2693592, 16035, 6733, 4764, 1545],
			["IWD:EE", 41288, 1073506, 4656, 5694, 8747, 6],
		],
	);
	assert.deepEqual(
		results.map(([, r]) => r.sha),
		[
			"4b1a7babd464480a9d242f81ae5b1feca874bdb21407dfc1b9990013a306a453",
			"1560daed5c26ba9fee774afc9fb04429a610e15e5ecf06b8006bb32c5e1f25a7",
			"9e685225ff3c3436a8a35fa7022550620d24a92efe35436a062c02955d9f0952",
			"d7fd154738fffe00f5d5956324603dfc558af46ee57a76886cd5516b914126c7",
		],
	);
	// "Every header had language zero and B = 18 + 26 x N. Every span ended within the file.
	// No row 1 byte span ended in LF." The pool ends exactly at EOF in all four tables.
	for (const [, r] of results) {
		assert.deepEqual(
			[r.language, r.base, r.end, r.row1EndsLf],
			[0, 18 + 26 * r.count, r.size, false],
		);
	}
	// "Across the EE samples 1745 rows had a named sound with zero bytes."
	assert.equal(
		results.filter(([label]) => label !== "BG2 demo").reduce((sum, [, r]) => sum + r.named, 0),
		1745,
	);
});

// SPDX-License-Identifier: GPL-2.0-or-later
// packages/engine-docs/mechanics/resources/cre-v2-2.md §2 — every row of the fixed-part table against
// the oracle's own read stream. The two siblings stop short of this: cre-v2-2.test.js checks that
// the page's offsets chain to each other and cre-v2-2.oracle.test.js checks eight landmarks
// (767, 892, 903, 904, 906, 908, 940, 946). Neither notices a middle row that is coherent with its
// neighbours but does not start where CREImporter::GetActorIWD2 reads (CREImporter.cpp:1463–1681).
// This file walks that body's statements once, keeps every read boundary, and asserts that each of
// the page's offsets is one of them and that each row's width equals the bytes consumed over its
// span — so a stride error anywhere in 60…946 fails, not only at the landmarks.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";
import { mechanics } from "../chapters.js";

const GEMRB = new URL("../../../../_refs_/gemrb-master/gemrb/", import.meta.url);
const skip = !existsSync(GEMRB) && "GemRB checkout absent";
const page = readFileSync(new URL("resources/cre-v2-2.md", mechanics), "utf8");

/** §2's rows, in file order: offset, the Size cell as written, the field. */
const rows = page
	.split("\n")
	.filter((line) => /^\|\s*\d+\s*\|/.test(line))
	.map((line) =>
		line
			.split("|")
			.slice(1, -1)
			.map((cell) => cell.trim()),
	)
	.map(([off, size, field]) => ({ off: Number(off), size, field }));

/** Bytes of a §2 Size cell: `u8`, `s16`, `4×u16`, `skip 124`, `u8 (+1 skip)`, `3×u8 (+1)`. */
function pageWidth(cell) {
	if (/^\d+$/.test(cell)) return Number(cell);
	const skipCell = cell.match(/^skip (\d+)$/);
	if (skipCell) return Number(skipCell[1]);
	const extra = cell.match(/\(\+(\d+)(?: skip)?\)/);
	const base = cell.replace(/\(\+\d+(?: skip)?\)/, "").trim();
	let total = 0;
	for (const part of base.split(",")) {
		const t = part.trim();
		if (t === "u8" || t === "s8") total += 1;
		else if (t === "u16" || t === "s16") total += 2;
		else if (t === "u32" || t === "s32") total += 4;
		else {
			const wide = t.match(/^(\d+)×[us](8|16|32)$/);
			const plain = t.match(/^(\d+)×(\d+)$/);
			assert.ok(wide || plain, `the page writes a size this test understands: ${cell}`);
			total += wide ? Number(wide[1]) * (Number(wide[2]) / 8) : Number(plain[1]) * Number(plain[2]);
		}
	}
	return extra ? total + Number(extra[1]) : total;
}

/**
 * Every read boundary in GetActorIWD2, starting from byte 60 — the width rules are the ones
 * cre-v2-2.oracle.test.js established from the statement forms (`Seek(n, GEM_CURRENT_POS)`,
 * `ReadScalar<T>`, `ReadDword`, `ReadVariable`, `ReadArray(IWDUnknowns)`, …) plus the two loop
 * forms the section runs use.
 */
function oracleBoundaries() {
	const lines = readFileSync(new URL("plugins/CREImporter/CREImporter.cpp", GEMRB), "utf8").split(
		"\n",
	);
	const start = lines.findIndex((line) => line.includes("void CREImporter::GetActorIWD2"));
	const end = lines.findIndex(
		(line, i) => i > start && line.startsWith("void CREImporter::GetActorIWD1"),
	);
	assert.ok(start > 0 && end > start, "GetActorIWD2 has a body");

	const width = (line) => {
		const seek = line.match(/Seek\((\d+), GEM_CURRENT_POS\)/);
		if (seek) return Number(seek[1]);
		const scalar = line.match(/ReadScalar<[^,]+,\s*(ie\w+)>/);
		if (scalar) return /ieByte/.test(scalar[1]) ? 1 : /ieWord/.test(scalar[1]) ? 2 : 4;
		if (/ReadScalar\(\s*tmpByte\s*\)/.test(line)) return 1;
		if (/ReadScalar\(\s*tmpWord\s*\)/.test(line)) return 2;
		if (/ReadScalar\(act->ignoredFields\.(saveGlobalID|savelocalID)\)/.test(line)) return 2;
		if (/ReadDword\(/.test(line)) return 4;
		if (/ReadWord\(/.test(line)) return 2;
		if (/ReadStrRef\(/.test(line)) return 4;
		if (/ReadVariable\(/.test(line)) return 32;
		if (/ReadResRef\(/.test(line)) return 8;
		if (/ReadArray\(act->ignoredFields\.IWDUnknowns\)/.test(line)) return 15;
		if (/ReadScript\(/.test(line)) return 8;
		if (/ReadDialog\(/.test(line)) return 8;
		const sized = line.match(/Read\(&[^,]+, (\d+)\)/);
		return sized ? Number(sized[1]) : 0;
	};

	/** offset → bytes consumed there (a loop contributes one entry for its whole run). */
	const at = new Map();
	let cursor = 60;
	for (let i = start; i < end; i++) {
		const line = lines[i].trim();
		const counted = line.match(/for \(int i = 0; i < (.+?); i\+\+\)/);
		const domain = /for \(int i = 7 \* 9; i < 8 \* 9; i\+\+\)/.test(line);
		if (counted || domain) {
			const n = counted
				? counted[1]
						.split("*")
						.map((part) => Number(part.trim()))
						.reduce((a, b) => a * b, 1)
				: 9;
			let j = i + 1;
			let body = 0;
			for (; j < end && lines[j].trim() !== "}"; j++) body += width(lines[j].trim());
			at.set(cursor, n * body);
			cursor += n * body;
			i = j;
			continue;
		}
		const bytes = width(line);
		if (bytes) at.set(cursor, bytes);
		cursor += bytes;
	}
	return { at, end: cursor };
}

test("every §2 row starts where GetActorIWD2 actually reads (CREImporter.cpp:1463–1681)", {
	skip,
}, () => {
	const { at } = oracleBoundaries();
	assert.equal(rows.length, 56, `the page's §2 table has its 56 rows`);
	assert.equal(rows[0].off, 60, "the V2.2 part opens at byte 60");
	const offBoundary = rows.filter((row) => !at.has(row.off));
	assert.deepEqual(
		offBoundary.map((row) => `${row.off} ${row.field}`),
		[],
		"no page row starts between two reads",
	);
	assert.equal(
		rows.at(-1).off + pageWidth(rows.at(-1).size),
		946,
		"the table ends at the sections",
	);
});

test("each row's width is the bytes the oracle consumes over that span", { skip }, () => {
	const { at } = oracleBoundaries();
	const failures = [];
	for (let i = 0; i < rows.length; i++) {
		const row = rows[i];
		const next = i + 1 < rows.length ? rows[i + 1].off : 946;
		const span = next - row.off;
		const claimed = pageWidth(row.size);
		if (span !== claimed) failures.push(`${row.off} ${row.field}: page ${claimed}, oracle ${span}`);
	}
	assert.deepEqual(failures, [], "no row disagrees with the oracle's stride");
	// And the oracle's own stream, not just the page, ends at the section-table read.
	const rows946 = [...at.entries()].filter(([offset]) => offset < 946);
	assert.ok(rows946.length >= 50, `${rows946.length} reads before the sections`);
});

test("the oracle's read stream after the sections reaches the dialog resref at 1566", {
	skip,
}, () => {
	const { at, end } = oracleBoundaries();
	assert.equal(at.has(946), true, "a read starts at the section table");
	assert.equal(at.has(1566), true, "the dialog resref has its own boundary");
	assert.equal(end, 1574, "the resref is the last fixed read (1566 + 8)");
});

test("the two CRE pages number the same byte eight apart: this page's 60 is V1.0's 0x44", () => {
	// Both pages print the reputation byte as their first row; only the origin differs (this page
	// numbers from the first byte after the signature, cre-v1.md from the signature included).
	const v1 = readFileSync(new URL("resources/cre-v1.md", mechanics), "utf8");
	const reputation = v1.split("\n").find((line) => /^\|\s*0x44\s*\|/.test(line));
	assert.ok(
		reputation && /reputation/i.test(reputation),
		"cre-v1.md still prints reputation at 0x44",
	);
	assert.equal(rows[0].field, "reputation", "§2 opens with the shared reputation byte");
	assert.equal(rows[0].off + 8, 0x44, "the eight-byte signature is the whole difference");
});

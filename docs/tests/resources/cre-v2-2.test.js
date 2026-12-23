// SPDX-License-Identifier: GPL-2.0-or-later
// Pins docs/engine/mechanics/resources/cre-v2-2.md: the page's offset table
// chains coherently from byte 60 to the section table at 946, and the port's
// V2.2 reader (PST-SAVE-2) reads fields where the page puts them. The oracle side of §4 (one u16 at 765, 16-bit save ids) is pinned against
// CREImporter.cpp itself, so a future master that adds a read there fails here.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";
import { BinaryFormatError } from "../../../packages/engine/src/core/errors.js";
import { parseCre } from "../../../packages/engine/src/plugins/CREImporter/CREImporter.js";
import { mechanics } from "../chapters.js";

const page = readFileSync(new URL("resources/cre-v2-2.md", mechanics), "utf8");
const gemrb = new URL("../../../_refs_/gemrb-master/gemrb/", import.meta.url);

/** Every row of §2's fixed-part table: offset, width in bytes, field name. */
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

/** Byte width of a §2 Size cell: `u8`, `s16`, `4×u16`, `skip 124`, `u8 (+1 skip)`. */
function width(cell) {
	if (/^\d+$/.test(cell)) return Number(cell);
	const skip = cell.match(/^skip (\d+)$/);
	if (skip) return Number(skip[1]);
	const extra = cell.match(/\(\+(\d+)(?: skip)?\)/);
	const base = cell.replace(/\(\+\d+(?: skip)?\)/, "").trim();
	let total = 0;
	for (const part of base.split(",")) {
		const t = part.trim();
		if (t === "u8" || t === "s8") total += 1;
		else if (t === "u16" || t === "s16") total += 2;
		else if (t === "u32" || t === "s32") total += 4;
		else {
			const bytes = t.match(/^(\d+)×[us](8|16|32)$/);
			const plain = t.match(/^(\d+)×(\d+)$/);
			assert.ok(bytes || plain, `understood size cell ${JSON.stringify(cell)}`);
			total += bytes
				? Number(bytes[1]) * (Number(bytes[2]) / 8)
				: Number(plain[1]) * Number(plain[2]);
		}
	}
	return extra ? total + Number(extra[1]) : total;
}

test("the §2 offset table chains from byte 60 to the section table at 946", () => {
	assert.ok(rows.length > 30, `parsed ${rows.length} rows`);
	assert.equal(rows[0].off, 60, "the fixed part starts at the first V2.2-specific byte");
	let at = 60;
	for (const row of rows) {
		assert.equal(row.off, at, `${row.field} starts where the previous row ends`);
		at += width(row.size);
	}
	assert.equal(at, 946, "the section table starts at 946");
});

test("the port decodes CRE V2.2 at the page's offsets (PST-SAVE-2)", () => {
	const row = (pattern) => rows.find((r) => pattern.test(r.field));
	const kit = row(/^kit$/);
	const ea = row(/^EA, general/);
	assert.ok(kit && ea, "the page lists the kit and EA rows");
	const bytes = new Uint8Array(8 + 1566 + 8);
	const dv = new DataView(bytes.buffer);
	bytes.set(new TextEncoder().encode("CRE V2.2"));
	// page offsets are body-relative: the file offset is 8 past them (§2)
	dv.setUint32(8 + kit.off, 0x4000, true);
	dv.setUint8(8 + ea.off, 128);
	bytes.set(new TextEncoder().encode("IWDDLG"), 8 + 1566);
	const cre = parseCre({ name: "IWD2.CRE", bytes });
	assert.equal(cre.kit, 0x4000, "the kit is read where the page puts it, with no word swap");
	assert.equal(cre.ea, 128);
	assert.equal(cre.dialogResRef, "IWDDLG", "the dialog resref follows the section table");
	// a body that stops short of its fixed part is refused by name
	assert.throws(
		() => parseCre({ name: "IWD2.CRE", bytes: bytes.subarray(0, 60) }),
		(error) => error instanceof BinaryFormatError && /CRE V2\.2/.test(error.message),
	);
});

test("the oracle still reads one u16 at 765 and 16-bit save ids", {
	skip: !existsSync(gemrb) && "GemRB checkout absent",
}, () => {
	const lines = readFileSync(new URL("plugins/CREImporter/CREImporter.cpp", gemrb), "utf8").split(
		"\n",
	);
	const start = lines.findIndex((line) => line.includes("void CREImporter::GetActorIWD2"));
	const end = lines.findIndex(
		(line, i) => i > start && line.startsWith("void CREImporter::GetActorIWD1"),
	);
	assert.ok(start > 0 && end > start, "GetActorIWD2 has a body");
	const body = lines.slice(start, end);
	const unknowns = body.findIndex((line) => line.includes("IWDUnknowns"));
	assert.ok(unknowns > 0, "the 15-byte unknown block is read");
	const words = body.slice(unknowns).filter((line) => /ReadScalar\(\s*tmpWord\s*\)/.test(line));
	assert.equal(words.length, 1, "exactly one u16 read between the 15 unknowns and EA");
	const skill = body.findIndex((line) => line.includes("IE_UNUSED_SKILLPTS"));
	assert.ok(skill > 0, "the unused-skill-point read is in the body");
	const seek = body.findIndex((line) => line.includes("Seek(124"));
	assert.ok(seek > skill, "the 124-byte skip follows the skill points");
	assert.ok(body[seek + 1].includes("IE_EA"), "EA follows the 124-byte skip");
	const actor = readFileSync(new URL("core/Scriptable/Actor.h", gemrb), "utf8");
	assert.match(actor, /ieWord saveGlobalID = 0;/, "saveGlobalID stays a 16-bit field");
});

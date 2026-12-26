// SPDX-License-Identifier: GPL-2.0-or-later
// packages/engine-docs/mechanics/resources/cre-v2-2.md §2–§3, derived from the oracle instead of from
// the page: this walks CREImporter::GetActorIWD2's own read statements, sums their widths and
// asserts where each landmark lands (CREImporter.cpp:1463–1682), then checks that NearInfinity's
// independent offset table (CreResource.java readIWD2) prints the same bytes. The page's §2 table
// chains to itself; this is what makes that chain answerable to upstream, so a master that adds,
// removes or widens a read fails here even if the page is not touched.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";

const gemrb = new URL("../../../../_refs_/gemrb-master/gemrb/", import.meta.url);
const nearInfinity = new URL(
	"../../../../_refs_/NearInfinity-devel/src/org/infinity/resource/cre/CreResource.java",
	import.meta.url,
);
const skip = !existsSync(gemrb) && "GemRB checkout absent";
const skipNi = !existsSync(nearInfinity) && "NearInfinity checkout absent";

/** Bytes consumed by one `str->...` statement, or 0 for a comment/brace/assignment. */
/** First capture of `pattern` in `line`, or null. */
function capture(line, pattern) {
	const m = line.match(pattern);
	return m ? m[1] : null;
}

function width(line) {
	const seek = capture(line, /Seek\((\d+), GEM_CURRENT_POS\)/);
	if (seek) return Number(seek);
	const scalar = capture(line, /ReadScalar<[^,]+,\s*(ie\w+)>/);
	if (scalar) {
		const type = scalar;
		if (/ieByte/.test(type)) return 1;
		if (/ieWord/.test(type)) return 2;
		if (/ieDword/.test(type)) return 4;
		throw new Error(`unknown scalar width ${type}`);
	}
	if (/ReadScalar\(\s*tmpByte\s*\)/.test(line)) return 1;
	if (/ReadScalar\(\s*tmpWord\s*\)/.test(line)) return 2;
	// Actor.h:351–352 — both save ids are ieWord, not ieDword.
	if (/ReadScalar\(act->ignoredFields\.(saveGlobalID|savelocalID)\)/.test(line)) return 2;
	if (/ReadDword\(/.test(line)) return 4;
	if (/ReadWord\(/.test(line)) return 2;
	if (/ReadStrRef\(/.test(line)) return 4;
	if (/ReadVariable\(/.test(line)) return 32;
	if (/ReadResRef\(/.test(line)) return 8;
	if (/ReadArray\(act->ignoredFields\.IWDUnknowns\)/.test(line)) return 15;
	const read = capture(line, /Read\(&[^,]+, (\d+)\)/);
	if (read) return Number(read);
	if (/ReadScript\(/.test(line)) return 8;
	return 0;
}

/** `7 * 9` and `8 * 9` as written in the two domain loops, plus plain counts. */
function iterations(expr) {
	return expr
		.split("*")
		.map((part) => Number(part.trim()))
		.reduce((a, b) => a * b, 1);
}

/**
 * Walk GetActorIWD2 and return the byte offset each landmark field starts at, plus the width of
 * the four spell-section runs.
 */
function derive() {
	const lines = readFileSync(new URL("plugins/CREImporter/CREImporter.cpp", gemrb), "utf8").split(
		"\n",
	);
	const start = lines.findIndex((line) => line.includes("void CREImporter::GetActorIWD2"));
	const end = lines.findIndex(
		(line, i) => i > start && line.startsWith("void CREImporter::GetActorIWD1"),
	);
	assert.ok(start > 0 && end > start, "GetActorIWD2 has a body");

	const marks = {};
	const runs = [];
	const mark = (line, at) => {
		for (const [name, needle] of [
			["skillPoints", "IE_UNUSED_SKILLPTS"],
			["ea", "IE_EA"],
			["alignment", "IE_ALIGNMENT"],
			["saveGlobalID", "saveGlobalID"],
			["saveLocalID", "savelocalID"],
			["scriptName", "ReadVariable(scriptname)"],
			["innate", "ReadDword(InnateOffset)"],
			["itemSlots", "ReadDword(ItemSlotsOffset)"],
			["items", "ReadDword(ItemsOffset)"],
			["dialog", "ReadDialog(act)"],
		]) {
			if (line.includes(needle) && marks[name] === undefined) marks[name] = at;
		}
		if (line.includes("Seek(6, GEM_CURRENT_POS)")) marks.classSkip = at;
	};

	let at = 60; // GetActor (CREImporter.cpp:817–871) reads the first 60 bytes for every version
	for (let i = start; i < end; i++) {
		const line = lines[i].trim();
		const loopCount = capture(line, /for \(int i = 0; i < (.+?); i\+\+\)/);
		if (loopCount) {
			const n = iterations(loopCount);
			let j = i + 1;
			let body = 0;
			for (; j < end && lines[j].trim() !== "}"; j++) body += width(lines[j].trim());
			const field = lines[i + 1];
			if (field.includes("ClassSpellOffsets")) {
				runs.push({ what: "offsets", n, at });
				if (runs.length === 1) marks.sectionTable = at;
				if (runs.length === 3) marks.domainOffsets = at;
			}
			if (field.includes("ClassSpellCounts")) {
				runs.push({ what: "counts", n, at });
				if (runs.length === 2) marks.classCounts = at;
				if (runs.length === 4) marks.domainCounts = at;
			}
			mark(line, at);
			at += n * body;
			i = j;
			continue;
		}
		if (/for \(int i = 7 \* 9; i < 8 \* 9; i\+\+\)/.test(line)) {
			let j = i + 1;
			let body = 0;
			for (; j < end && lines[j].trim() !== "}"; j++) body += width(lines[j].trim());
			const field = lines[i + 1];
			if (field.includes("ClassSpellOffsets")) {
				runs.push({ what: "domain offsets", n: 9, at });
				marks.domainOffsets = at;
			}
			if (field.includes("ClassSpellCounts")) {
				runs.push({ what: "domain counts", n: 9, at });
				marks.domainCounts = at;
			}
			at += 9 * body;
			i = j;
			continue;
		}
		mark(line, at);
		at += width(line);
	}
	return { marks, runs, end: at };
}

test("GetActorIWD2's reads land on the page's offsets (CREImporter.cpp:1463–1682)", {
	skip,
}, () => {
	const { marks, runs } = derive();
	// §2's tail rows, read straight off the statement order.
	assert.equal(marks.skillPoints, 767, "skill points after one u16 at 765 (page §2, 767)");
	assert.equal(marks.ea, 892, "EA after the 124-byte skip (page §2, 892)");
	assert.equal(marks.alignment, 903, "alignment (page §2, 903)");
	assert.equal(marks.saveGlobalID, 904, "global id, ieWord (page §2, 904)");
	assert.equal(marks.saveLocalID, 906, "local id, ieWord (page §2, 906)");
	assert.equal(marks.scriptName, 908, "32-byte scripting name (page §2, 908)");
	assert.equal(marks.classSkip, 940, "Seek(6) starts at the class pair (page §2, 940)");
	assert.equal(marks.sectionTable, 946, "the section table (page §3, 946)");
	// §3: four runs, not two. The domain block is 63 entries in, and it is stored separately.
	assert.deepEqual(
		runs.map((run) => [run.what, run.n, run.at]),
		[
			["offsets", 63, 946],
			["counts", 63, 1198],
			["domain offsets", 9, 1450],
			["domain counts", 9, 1486],
		],
		"63 offsets, 63 counts, then the domain pair — not 72 offsets then 72 counts",
	);
	assert.equal(marks.innate, 1522, "innate/song/shape dwords start here");
	assert.equal(marks.itemSlots, 1546, "ItemSlotsOffset");
	assert.equal(marks.items, 1550, "ItemsOffset");
	assert.equal(marks.dialog, 1566, "the dialog resref follows five dwords");
});

test("NearInfinity's field table prints the same bytes", { skip: skip || skipNi }, () => {
	const ni = readFileSync(nearInfinity, "utf8");
	for (const [what, literal] of [
		["unknown word after visibility", "offset + 765, 2"],
		["skill points", "offset + 767, 1"],
		["124-byte unknown block", "offset + 768, 124"],
		["EA", "offset + 892, 1"],
		["alignment", "offset + 903, 1"],
		["global id", "offset + 904, 2"],
		["local id", "offset + 906, 2"],
		["scripting name", "offset + 908, 32"],
		["class pair", "offset + 940, 2"],
		["class mask", "offset + 942, 2"],
		["bard offsets", "offset + 946 + (i * 4)"],
		["bard counts", "offset + 1198 + (i * 4)"],
		["domain offsets", "offset + 1450 + (i * 4)"],
		["domain counts", "offset + 1486 + (i * 4)"],
		["innate pair", "offset + 1522"],
		["item slots", "offset + 1546"],
		["items", "offset + 1550"],
		["dialog", "offset + 1566"],
	]) {
		assert.ok(ni.includes(literal), `NearInfinity still prints ${what} at ${literal}`);
	}
});

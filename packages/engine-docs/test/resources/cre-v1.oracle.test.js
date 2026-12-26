// SPDX-License-Identifier: GPL-2.0-or-later
// packages/engine-docs/mechanics/resources/cre-v1.md §2–§3, derived from the oracle: this walks
// CREImporter::GetActorBG's own read statements from the reputation byte at 0x44 and asserts the
// offset of every landmark the page prints, ending at the dialog resref and the fixed block's
// 0x2d4 end (CREImporter.cpp:1286–1399). The page's header was measured on 3155 real CREs, so
// this does not re-measure it — it makes the table answerable to upstream, which is what catches a
// read that widens or a cite that drifted onto the neighbouring field. It also pins the 21-byte
// proficiency loop, the one place where GemRB's reads and the on-disk layout disagree on purpose.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";

const gemrb = new URL("../../../../_refs_/gemrb-master/gemrb/", import.meta.url);
const skip = !existsSync(gemrb) && "GemRB checkout absent";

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
	if (/ReadScalar\(act->ignoredFields\.(saveGlobalID|savelocalID)\)/.test(line)) return 2;
	if (/ReadDword\(/.test(line)) return 4;
	if (/ReadWord\(/.test(line)) return 2;
	if (/ReadStrRef\(/.test(line)) return 4;
	if (/ReadVariable\(/.test(line)) return 32;
	if (/ReadResRef\(/.test(line)) return 8;
	const read = capture(line, /Read\(&[^,]+, (\d+)\)/);
	if (read) return Number(read);
	if (/ReadScript\(/.test(line)) return 8;
	if (/ReadDialog\(/.test(line)) return 8; // ResRef(8) at 0x2cc (CREImporter.cpp:802)
	return 0;
}

/** Field name → the statement that reads it (the mark is the byte that statement consumes). */
const NAMED = [
	["reputation", "IE_REPUTATION"],
	["hide in shadows", "IE_HIDEINSHADOWS"],
	["AC mods", "IE_ACCRUSHINGMOD"],
	["saves", "IE_SAVEVSDEATH"],
	["resistances", "IE_RESISTFIRE"],
	["thief skills and luck", "IE_DETECTILLUSIONS"],
	["proficiencies", "IE_PROFICIENCYBASTARDSWORD"],
	["tracking", "IE_TRACKING"],
	["levels", "IE_LEVEL]"],
	["kit", "IE_KIT"],
	["scripts", "SCR_OVERRIDE"],
	["EA..sex", "IE_EA]"],
	["alignment", "IE_ALIGNMENT"],
	["global id", "saveGlobalID"],
	["local id", "savelocalID"],
	["script name", "ReadVariable(scriptname)"],
	["section table", "ReadDword(KnownSpellsOffset)"],
	["dialog resref", "ReadDialog(act)"],
];

test("GetActorBG's reads land on the page's 0x44–0x2cc offsets and end at 0x2d4 (CREImporter.cpp:1286–1399)", {
	skip,
}, () => {
	const lines = readFileSync(new URL("plugins/CREImporter/CREImporter.cpp", gemrb), "utf8").split(
		"\n",
	);
	const start = lines.findIndex((line) => line.includes("void CREImporter::GetActorBG"));
	const end = lines.findIndex((line, i) => i > start && line.startsWith("void CREImporter::"));
	assert.ok(start > 0 && end > start, "GetActorBG has a body and the next body follows it");

	const marks = new Map();
	let tmpWord = 0;
	let tmpByte = 0;
	let proficiencyLoop = null;
	let at = 0x44; // the fixed header's first field; GetActor reads 0x00–0x43 for every version
	for (let i = start; i < end; i++) {
		const line = lines[i].trim();
		const loopCount = capture(line, /for \(int i = 0; i < (\d+); i\+\+\)/);
		if (loopCount) {
			const n = Number(loopCount);
			let j = i + 1;
			let body = 0;
			for (; j < end && lines[j].trim() !== "}"; j++) body += width(lines[j].trim());
			if (lines[i + 1].includes("IE_PROFICIENCYBASTARDSWORD")) {
				proficiencyLoop = { at, n, body };
				marks.set("proficiencies", at);
			}
			at += n * body;
			i = j;
			continue;
		}
		// `for (auto& ref : act->StrRefs)`: Actor.h:467 is an EnumArray over the 100 Verbal slots.
		if (/for \(auto& ref : act->StrRefs\)/.test(line)) {
			let j = i + 1;
			let body = 0;
			for (; j < end && lines[j].trim() !== "}"; j++) body += width(lines[j].trim());
			assert.equal(body, 4, "one ieStrRef per Verbal slot");
			marks.set("strref block", at);
			at += 100 * body;
			i = j;
			continue;
		}
		// The two bare word reads are the discarded AC and then the natural AC; the two bare byte
		// reads are THAC0 and then the attacks-per-round input.
		if (/ReadScalar\(tmpWord\)/.test(line)) marks.set(`tmpWord#${++tmpWord}`, at);
		if (/Read\(&tmpByte, 1\)/.test(line)) marks.set(`tmpByte#${++tmpByte}`, at);
		for (const [name, needle] of NAMED) {
			if (!marks.has(name) && line.includes(needle)) marks.set(name, at);
		}
		at += width(line);
	}

	for (const [name, expected] of [
		["reputation", 0x44],
		["hide in shadows", 0x45],
		["tmpWord#1", 0x46],
		["tmpWord#2", 0x48],
		["AC mods", 0x4a],
		["tmpByte#1", 0x52],
		["tmpByte#2", 0x53],
		["saves", 0x54],
		["resistances", 0x59],
		["thief skills and luck", 0x64],
		["proficiencies", 0x6e],
		["tracking", 0x83],
		["strref block", 0xa4],
		["levels", 0x234],
		["kit", 0x244],
		["scripts", 0x248],
		["EA..sex", 0x270],
		["alignment", 0x27b],
		["global id", 0x27c],
		["local id", 0x27e],
		["script name", 0x280],
		["section table", 0x2a0],
		["dialog resref", 0x2cc],
	]) {
		assert.equal(marks.get(name), expected, `${name} sits at 0x${expected.toString(16)}`);
	}
	assert.equal(at, 0x2d4, "the fixed block ends where the first section starts");
	// The quirk the page documents: the loop takes 21 bytes, so its last slot eats 0x82 turn undead
	// and the tracking read that follows still lands on 0x83.
	assert.deepEqual(proficiencyLoop, { at: 0x6e, n: 21, body: 1 });
});

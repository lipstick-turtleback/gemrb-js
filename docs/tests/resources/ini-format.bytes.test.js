// SPDX-License-Identifier: GPL-2.0-or-later
// Byte-level fixtures for docs/engine/mechanics/resources/ini-format.md: the reader state over
// hand-written bytes (CRLF, lone CR, mixed, a bare CR at EOF), the Windows-1252 text path, the
// tab→space normalization, the comment and quoting rules, and three malformed shapes the page
// says log and continue. The reader is the real one (parseIni); the bytes are decoded the way
// the engine decodes an INI resource, so nothing here restates the splitter.
import assert from "node:assert/strict";
import test from "node:test";
import { parseIni } from "../../../packages/engine/src/plugins/INIImporter/INIImporter.js";

const cp1252 = new TextDecoder("windows-1252");
const parse = (bytes, name = "T.INI") => parseIni(cp1252.decode(Uint8Array.from(bytes)), name);
/** ASCII text with `\n` replaced by `eol`, as bytes. */
const bytes = (text, eol = "\n") => [...text.split("\n").join(eol)].map((c) => c.charCodeAt(0));
const shape = (ini) => ini.tags.map((section) => [section.getName(), [...section.kvMap]]);

const FILE = [
	"[Game Options]",
	"Difficulty=3",
	"; a note",
	"Path=Override",
	"[Sounds]",
	"Volume=40",
].join("\n");

test("one file written with LF, CRLF, a lone CR and mixed endings parses to one shape", () => {
	const lf = parse(bytes(FILE, "\n"));
	assert.deepEqual(shape(lf), [
		[
			"Game Options",
			[
				["Difficulty", "3"],
				["Path", "Override"],
			],
		],
		["Sounds", [["Volume", "40"]]],
	]);
	assert.deepEqual(shape(parse(bytes(FILE, "\r\n"))), shape(lf), "CRLF is one terminator");
	assert.deepEqual(shape(parse(bytes(FILE, "\r"))), shape(lf), "a lone CR is one terminator");
	assert.deepEqual(
		shape(parse(bytes("[A]\nk=1\r\nk2=2\rk3=3\n", "\n"))),
		[
			[
				"A",
				[
					["k", "1"],
					["k2", "2"],
					["k3", "3"],
				],
			],
		],
		"mixed endings in one file",
	);
});

test("a trailing terminator adds nothing, and a bare CR at EOF does not either", () => {
	// Two terminators in a row are blank lines (skipped); a final one ends the last line.
	for (const eol of ["\n", "\r\n", "\r"]) {
		const trailing = parse(bytes("[A]\nk=1\n", eol));
		assert.deepEqual(shape(trailing), [["A", [["k", "1"]]]], `one ${JSON.stringify(eol)}`);
		// A bare CR as the last byte: the next read is an error, so the parse stops there.
		const bareCrAtEof = parse([...bytes("[A]\nk=1\n", "\n"), 13]);
		assert.deepEqual(shape(bareCrAtEof), [["A", [["k", "1"]]]], "no phantom key from the CR");
	}
});

test("the text path is Windows-1252 and a tab is one space before the trim", () => {
	// 0xE9 is 'é' in cp1252 and invalid alone in UTF-8.
	const latin = parse([...bytes("[N]\nname=caf", "\n"), 0xe9, ...bytes("\n", "\n")]);
	assert.equal(latin.getKeyAsString("N", "name"), "café");
	// A tab becomes a space in ReadLine, so the key/value trims see one space.
	const tabbed = parse(bytes("[N]\nk\t=\tvalue\t\n", "\n"));
	assert.deepEqual(shape(tabbed), [["N", [["k", "value"]]]]);
	// Quotes and inner spaces are value text; nothing strips them.
	assert.equal(parse(bytes('[N]\nq="a b"\n')).getKeyAsString("N", "q"), '"a b"');
	// A semicolon not in column one is data, and a double slash is a key, not a comment.
	const semi = parse(bytes("[N]\nk=a ; b\n//x=1\n"));
	assert.deepEqual(shape(semi), [
		[
			"N",
			[
				["k", "a ; b"],
				["//x", "1"],
			],
		],
	]);
});

test("malformed shapes log and continue: unterminated and empty headers, bad lines, blanks", () => {
	// '[A' has no closing bracket: the whole remainder is the name (find_first_of == npos).
	// The line without '=' is a bad line and leaves the pending bit set, so 'A' is dropped by
	// the next header; '[]' is an empty name, which upstream keeps.
	const ini = parse(bytes("[A\nno equals\n[B]\nk=1\n[]\nz=2\n"));
	assert.deepEqual(shape(ini), [
		["B", [["k", "1"]]],
		["", [["z", "2"]]],
	]);
	// A blank value is consumed and stores nothing; a repeated key keeps the first spelling
	// and takes the last nonblank value (StringMap::Set).
	const repeats = parse(bytes("[A]\nx=1\nx=\nX=2\nx=3\n"));
	assert.deepEqual(shape(repeats), [["A", [["x", "3"]]]]);
	// An empty key is accepted.
	assert.deepEqual(shape(parse(bytes("[A]\n=v\n"))), [["A", [["", "v"]]]]);
});

test("the typed lookups on these bytes follow atoi, atof and the whole-word boolean", () => {
	const ini = parse(
		bytes("[T]\nDec=010\nHex=0x10\nF=1.25e2\nBT=TRUE\nBF=yes\nBN=-2\nBC=true ; x\n"),
	);
	assert.deepEqual(
		[
			ini.getKeyAsInt("T", "Dec", -1),
			ini.getKeyAsInt("T", "Hex", -1),
			ini.getKeyAsFloat("T", "F", 0),
			ini.getKeyAsBool("T", "BT", false),
			ini.getKeyAsBool("T", "BF", true),
			ini.getKeyAsBool("T", "BN", false),
			ini.getKeyAsBool("T", "BC", true),
		],
		[10, 0, 125, true, false, true, false],
		"Dec is decimal 10, Hex is 0, and a trailing comment makes the boolean false",
	);
	// A missing key or section takes the caller's default, never a zero.
	assert.equal(ini.getKeyAsInt("T", "absent", -7), -7);
	assert.equal(ini.getKeyAsBool("missing", "absent", true), true);
});

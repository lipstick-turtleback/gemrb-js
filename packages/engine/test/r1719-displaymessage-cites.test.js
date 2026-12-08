// SPDX-License-Identifier: GPL-2.0-or-later
// Every `DisplayMessage.cpp:NNNN` cite in core/DisplayMessage.js must point at the function it
// names (wave-13 S3-05: all eight original cites were shifted by 4–14 lines, so a reader
// checking the law landed in the neighbouring function). The oracle checkout is local-only;
// the test skips when `_blobs_/gemrb-master` is absent.

import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";

const SRC = new URL("../../../_blobs_/gemrb-master/gemrb/core/DisplayMessage.cpp", import.meta.url);

/** [1-based line cited by the port, symbol that line must contain]. */
const CITED = [
	[23, /DisplayFormatName/],
	[32, /DisplayMessage::EnableRollFeedback/],
	[37, /DisplayMessage::ResolveStringRef/],
	[47, /DisplayMessage::StrRefs::LoadTable/],
	[56, /Unable to initialize DisplayMessage::StrRefs/],
	[79, /DisplayMessage::StrRefs::Get/],
	[113, /DisplayMessage::LoadStringRefs/],
	[122, /DisplayMessage::GetStringReference/],
	[127, /DisplayMessage::HasStringReference/],
	[133, /DisplayMessage::DisplayMessage\(\)/],
	[139, /DisplayMessage::DisplayMarkupString/],
	[146, /DisplayMessage::DisplayString\(const String& text\)/],
	[151, /DisplayMessage::GetSpeakerColor/],
	[194, /DisplayMessage::DisplayConstantString\(HCStrings/],
	[201, /DisplayMessage::DisplayString\(ieStrRef stridx, const Color&/],
	[209, /DisplayMessage::DisplayString\(String text/],
	[236, /DisplayMessage::GetAllColors/],
	[248, /DisplayMessage::GetColorName/],
	[257, /DisplayMessage::GetColor\(/],
	[262, /DisplayMessage::DisplayString\(ieStrRef stridx, GUIColors/],
	[274, /DisplayMessage::DisplayConstantStringValue/],
	[283, /DisplayMessage::DisplayConstantStringNameString/],
	[302, /DisplayMessage::DisplayConstantStringName\(HCStrings stridx, const Color&/],
	[313, /DisplayMessage::DisplayConstantStringName\(HCStrings stridx, GUIColors/],
	[319, /DisplayMessage::DisplayConstantStringNameValue/],
	[329, /DisplayMessage::DisplayConstantStringAction/],
	[343, /DisplayMessage::DisplayStringName\(ieStrRef str,/],
	[350, /DisplayMessage::DisplayStringName\(String text, const Color&/],
	[364, /DisplayMessage::DisplayStringName\(ieStrRef stridx, GUIColors/],
	[374, /DisplayMessage::DisplayMsgAtLocation/],
	[391, /DisplayMessage::DisplayMsgCentered/],
];

/** Exact interior lines the port quotes verbatim — the statement itself, not just a start line.
 * Verify the text as well, so an exact-line cite is checked harder than a range cite. */
const CITED_EXACT = [
	[108, /return ieStrRef\(int\(table\[idx\]\) \+ pcOffset\);/], // StrRefs::Get's int wrap (W19-S3-04)
];

test("every DisplayMessage cite points at the function it names", {
	skip: existsSync(SRC) ? false : "the local GemRB checkout (_blobs_/gemrb-master) is absent",
}, () => {
	const lines = readFileSync(SRC, "utf8").split("\n");
	for (const [line, symbol] of CITED) {
		const text = lines[line - 1] ?? "";
		assert.match(text, symbol, `DisplayMessage.cpp:${line} should be ${symbol}`);
	}
});

test("every exact interior cite points at the statement it quotes", {
	skip: existsSync(SRC) ? false : "the local GemRB checkout (_blobs_/gemrb-master) is absent",
}, () => {
	const lines = readFileSync(SRC, "utf8").split("\n");
	for (const [line, symbol] of CITED_EXACT) {
		assert.match(lines[line - 1] ?? "", symbol, `DisplayMessage.cpp:${line} exact line`);
	}
});

test("the port's own cites use only the verified start lines", {
	skip: existsSync(SRC) ? false : "the local GemRB checkout (_blobs_/gemrb-master) is absent",
}, () => {
	const port = readFileSync(new URL("../src/core/DisplayMessage.js", import.meta.url), "utf8");
	const starts = new Set(CITED.map(([line]) => line));
	const exact = new Set(CITED_EXACT.map(([line]) => line));
	for (const match of port.matchAll(/DisplayMessage\.cpp:(\d+)/g)) {
		const line = Number(match[1]);
		// a cite may name a start line from the table, an interior line of a cited range, or one
		// of the exact statements verified above (CITED_EXACT)
		const near = [...starts].some((s) => line >= s && line <= s + 10);
		assert.ok(near || exact.has(line), `DisplayMessage.cpp:${line} is not a verified cite`);
	}
});

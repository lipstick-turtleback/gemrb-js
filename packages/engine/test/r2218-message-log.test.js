// SPDX-License-Identifier: GPL-2.0-or-later
// The message log names its speakers in their own colour, and prints the text it means.

import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { getPalette16, setPaletteRows } from "../src/core/Interface.js";
import { DisplayMessage, ScriptableType } from "../src/index.js";

test("a name takes the low byte of the packed major colour (Interface.h:402, NAMECOLOR-1)", () => {
	const row = (r) => ({ colors: Array.from({ length: 16 }, () => ({ r, g: 190, b: 90, a: 255 })) });
	setPaletteRows(16, [row(100), row(101), row(102)]);
	const dm = new DisplayMessage({ getPalette16: (i) => getPalette16(i)?.colors });
	const speaker = (color) => ({
		Type: ScriptableType.ST_ACTOR,
		getDefaultName: () => "Drow",
		getBase: () => color,
	});
	assert.equal(dm.getSpeakerColor(speaker(0x02020202)).color.r, 102);
	assert.equal(dm.getSpeakerColor(speaker(0x00000001)).color.r, 101);
	assert.equal(
		dm.getSpeakerColor(speaker(0x000000ff)).color.r,
		100,
		"past the table: the first row",
	);
});

test("an index of strings.2da is never read as a string of dialog.tlk (SAVETEXT-1)", () => {
	const root = fileURLToPath(new URL("../src", import.meta.url));
	const wrong = readdirSync(root, { recursive: true })
		.filter((name) => name.endsWith(".js"))
		.filter((name) =>
			/\bgetString(\?\.)?\(\s*HCStrings\b/.test(readFileSync(join(root, name), "utf8")),
		);
	assert.deepEqual(wrong, []);
});

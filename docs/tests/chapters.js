// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

export const mechanics = new URL("../engine/mechanics/", import.meta.url);

// Only reviewed executable fixtures. Other Markdown can contain fragments
// or interactive commands, e.g. runtime/logging.md.
export const examples = [
	"combat/saving-throws",
	"magic/time-stop",
	"resources/2da-format",
	"resources/ids-symbols",
	"resources/ini-format",
	"resources/resource-search",
	"resources/talk-tables",
	"runtime/clocks",
	"runtime/game-profiles",
	"runtime/random-draws",
	"scripting/action-queue",
	"scripting/banter",
	"scripting/events",
	"scripting/object-selectors",
	"scripting/registrations",
	"scripting/script-timers",
	"scripting/variables",
	"world/area-lookup",
	"world/rest-encounters",
];

export function fixture(chapter, language) {
	const md = readFileSync(new URL(`${chapter}.md`, mechanics), "utf8").replaceAll("\r\n", "\n");
	const blocks = Array.from(md.matchAll(/^```(\w+)\n([\s\S]*?)^```[ \t]*$/gm)).filter(
		(m) => m[1] === language,
	);
	assert.equal(blocks.length, 1, `${chapter} must identify exactly one ${language} fixture`);
	return blocks[0][2];
}

export function runExample(chapter) {
	assert.ok(examples.includes(chapter));
	const code = fixture(chapter, "js");
	if (chapter !== "world/rest-encounters") assert.match(code, /throw |console\.assert\(/);
	// Separate globals for each trusted, version-controlled example. Make
	// console.assert a failing test and bound loops in the example itself.
	const context = { console: { assert: assert.ok }, TextDecoder };
	runInNewContext(code, context, {
		filename: `${chapter}.md`,
		timeout: 1000,
		contextCodeGeneration: { strings: false, wasm: false },
	});
	return context;
}

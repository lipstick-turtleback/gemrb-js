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
	"resources/spl-format",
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

/**
 * The floor a fixture must clear to count as an example: a model, not a gesture. The old law was
 * `/throw |console\.assert\(/`, which one `console.assert(1);` satisfied; the tree's 19 fixtures
 * are 16 lines or longer and carry at least one assertion, and `world/rest-encounters` — the one
 * fixture the old law exempted by name — now ends with a driver that can fail.
 */
export function exampleProblems(code) {
	const problems = [];
	const nonBlank = code.split("\n").filter((line) => line.trim()).length;
	const dense = code.replace(/\s+/gu, "").length;
	const asserts = (code.match(/console\.assert\(|throw /gu) ?? []).length;
	if (nonBlank < 8) problems.push(`${nonBlank} non-blank lines (floor 8)`);
	if (dense < 120) problems.push(`${dense} non-space characters (floor 120)`);
	if (asserts === 0) problems.push("no assertion");
	return problems;
}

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
	const problems = exampleProblems(code);
	assert.deepEqual(problems, [], `${chapter}'s fixture is not an example: ${problems.join(", ")}`);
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

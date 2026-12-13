// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";
import {
	idsLinks,
	objectLinks,
} from "../../../../packages/engine/src/core/GameScript/ScriptLinks.js";
import { mechanics } from "../../chapters.js";

const page = readFileSync(new URL("scripting/registrations/objects.md", mechanics), "utf8");
const native = new URL("../../../../_blobs_/gemrb-master/gemrb/core/GameScript/", import.meta.url);
const table = page
	.split("\n")
	.filter((line) => /^\|\s*\w+\s*\|\s*\d+\s*\|/.test(line))
	.map((line) =>
		line
			.split("|")
			.slice(1, -1)
			.map((cell) => cell.trim()),
	);
test("the documented selector and predicate namespaces match the port's registered names", () => {
	for (const [width, links, count] of [
		[7, objectLinks, 139],
		[3, idsLinks, 14],
	]) {
		const names = table.filter((row) => row.length === width).map((row) => row[0]);
		assert.equal(names.length, count);
		assert.deepEqual(names.sort(), links.map(([name]) => name).sort());
	}
});
test("each documented registration and body points at the named GemRB function", {
	skip: !existsSync(native) && "GemRB checkout absent",
}, () => {
	const lines = (name) => readFileSync(new URL(name, native), "utf8").split("\n");
	const registrations = lines("GameScript.cpp"),
		definitions = lines("Objects.cpp");
	for (const [name, line, body] of table) {
		const [fn, at] = body.split(" @ ");
		assert.ok(registrations[line - 1].includes(`"${name}"`), name);
		assert.ok(registrations[line - 1].includes(`GameScript::${fn}`), name);
		assert.ok(definitions[at - 1].includes(`GameScript::${fn}(`), name);
	}
});

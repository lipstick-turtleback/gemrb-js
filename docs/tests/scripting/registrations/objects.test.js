// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";
import {
	idsLinks,
	objectLinks,
} from "../../../../packages/engine/src/core/GameScript/ScriptLinks.js";
import { mechanics } from "../../chapters.js";
import { classicRows, compareClassic, present as iesdpPresent, objectNumbers } from "./iesdp.js";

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
test("both registries are two-field { name, function } entries, and neither has a null row", {
	skip: !existsSync(native) && "GemRB checkout absent",
}, () => {
	// The page's shape claim: ObjectLink and IDSLink carry name + function only, unlike the
	// three-field ActionLink/TriggerLink (GameScript.cpp:1123–1264 and :1266–1282 vs :487, :56).
	const lines = readFileSync(new URL("GameScript.cpp", native), "utf8").split("\n");
	const block = (declaration) => {
		const start = lines.findIndex((line) => line.includes(declaration));
		assert.ok(start >= 0, declaration);
		const rows = [];
		for (let i = start + 1; i < lines.length && !/^\};/.test(lines[i]); i++) {
			// Six objectnames rows carry a trailing source comment (the eigth*/marked/nearest
			// aliases: "typo in iwd", "pst", "actually this seems broken in IE…"); allow it.
			const m = lines[i].match(
				/^\t\{ "([^"]+)", (GameScript::\w+|NULL|nullptr)(?:, [^}]+)? \},(?:\s*\/\/.*)?$/,
			);
			if (m)
				rows.push({
					name: m[1],
					handler: m[2],
					// initializer fields only: a trailing source comment may contain anything
					fields: lines[i].split("//")[0].split(",").length - 1,
				});
		}
		return rows;
	};
	const objects = block("static const ObjectLink objectnames[] = {");
	const identifiers = block("static const IDSLink idsnames[] = {");
	assert.equal(objects.length, 139);
	assert.equal(identifiers.length, 14);
	for (const row of [...objects, ...identifiers]) {
		assert.equal(row.fields, 2, `${row.name} is a two-field { name, function } entry`);
		assert.notEqual(row.handler, "NULL", `${row.name} has no null handler`);
		assert.notEqual(row.handler, "nullptr", `${row.name} has no null handler`);
	}
	// the contrast that explains the missing Flags column: the other two registries do carry one
	for (const declaration of [
		"static const ActionLink actionnames[] = {",
		"static const TriggerLink triggernames[] = {",
	]) {
		assert.ok(
			block(declaration).every((row) => row.fields === 3),
			`${declaration} carries a third flag field`,
			declaration,
		);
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

test("the classic columns are IESDP's object.htm numbers for those names (page intro)", {
	skip: !iesdpPresent && "IESDP checkout absent",
}, () => {
	const rows = classicRows(
		readFileSync(new URL("scripting/registrations/objects.md", mechanics), "utf8"),
		3,
	);
	const sources = [objectNumbers("bg1"), objectNumbers("bg2"), objectNumbers("iwd")];
	assert.deepEqual(compareClassic(rows, sources, ["BG1", "BG2", "IWD"]), []);
});

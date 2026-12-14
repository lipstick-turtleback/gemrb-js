// SPDX-License-Identifier: GPL-2.0-or-later
// docs/engine/mechanics/scripting/registrations.md, "Registration index": the four
// counts in the page's table are the counts of GameScript.cpp's declaration arrays
// (:56–484,487–1121,1123–1264,1266–1282), and the "Numeric slots" column is the
// GameScript.h ceiling minus one. The per-symbol tables themselves are swept by
// registrations/{actions,triggers,objects}.test.js.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";
import {
	MAX_ACTIONS,
	MAX_OBJECTS,
	MAX_TRIGGERS,
} from "../../../packages/engine/src/core/GameScript/ScriptFlags.js";

const native = new URL("../../../_blobs_/gemrb-master/gemrb/core/GameScript/", import.meta.url);
const page = readFileSync(
	new URL("../../engine/mechanics/scripting/registrations.md", import.meta.url),
	"utf8",
);

/** `| [Actions](…) | 629 | 624 | 509 | 0–499 |` → label and four cells. */
const indexRows = new Map(
	page
		.split("\n")
		.filter((line) => /^\|\s*\[(Actions|Triggers|Object filters|Identifier fields)\]/.test(line))
		.map((line) => {
			const cells = line
				.split("|")
				.slice(1, -1)
				.map((cell) => cell.trim());
			return [cells[0].match(/\[(.+?)\]/)[1], cells.slice(1)];
		}),
);

const oracleLines = () => readFileSync(new URL("GameScript.cpp", native), "utf8").split("\n");

test("the index table's counts are GameScript.cpp's declaration counts", {
	skip: !existsSync(native) && "GemRB checkout absent",
}, () => {
	const lines = oracleLines();
	const header = readFileSync(new URL("GameScript.h", native), "utf8");
	const declared = (marker) => {
		const start = lines.findIndex((line) => line.includes(marker));
		assert.ok(start >= 0, marker);
		const rows = [];
		for (let i = start + 1; i < lines.length && !/^\};/.test(lines[i]); i++) {
			const m = lines[i].match(
				/^\t\{ "([^"]+)", (?:GameScript::(\w+)|NULL|nullptr)(?:, [^}]+)? \},/,
			);
			if (m) rows.push(m[2] ?? null);
		}
		const handlers = rows.filter(Boolean);
		return { names: rows.length, nonNull: handlers.length, distinct: new Set(handlers).size };
	};
	// The four declaration arrays the page names in its opening paragraph.
	const families = [
		["Actions", "static const ActionLink actionnames[] = {", MAX_ACTIONS],
		["Triggers", "static const TriggerLink triggernames[] = {", MAX_TRIGGERS],
		["Object filters", "static const ObjectLink objectnames[] = {", MAX_OBJECTS],
		["Identifier fields", "static const IDSLink idsnames[] = {", null],
	];
	for (const [label, marker, limit] of families) {
		const counts = declared(marker);
		const [names, nonNull, distinct, slots] = indexRows.get(label);
		assert.equal(Number(names), counts.names, `${label} names`);
		assert.equal(Number(nonNull), counts.nonNull, `${label} non-null rows`);
		assert.equal(Number(distinct), counts.distinct, `${label} distinct handlers`);
		if (limit === null) {
			assert.equal(slots, "Selected by layout name");
		} else {
			// The "0–" cell is the exclusive #define minus one; the trigger row
			// qualifies the range with "after masking".
			const macro = new RegExp(`#define (?:MAX_\\w+)\\s+${limit}\\b`);
			assert.ok(macro.test(header), `${label}: GameScript.h defines the ${limit}-slot limit`);
			assert.equal(slots.split(" ")[0], `0–${limit - 1}`, `${label} numeric slots`);
		}
	}
});

test("no complete registration name is shadowed by an earlier longer one", {
	skip: !existsSync(native) && "GemRB checkout absent",
}, () => {
	// The page's claim that makes the port's exact-name preference safe: in every
	// array, no earlier name starts with a later complete name, so FindLink's
	// prefix scan (GameScript.cpp:1292–1297) and the exact pass agree.
	const lines = oracleLines();
	for (const marker of [
		"static const ActionLink actionnames[] = {",
		"static const TriggerLink triggernames[] = {",
		"static const ObjectLink objectnames[] = {",
	]) {
		const start = lines.findIndex((line) => line.includes(marker));
		assert.ok(start >= 0, marker);
		const seen = [];
		for (let i = start + 1; i < lines.length && !/^\};/.test(lines[i]); i++) {
			const m = lines[i].match(/^\t\{ "([^"]+)"/);
			if (!m) continue;
			const shadow = seen.find((name) => name !== m[1] && name.startsWith(m[1]));
			assert.equal(shadow, undefined, `${m[1]} is shadowed by ${shadow}`);
			seen.push(m[1]);
		}
		assert.ok(seen.length > 100, `${marker} was read`);
	}
});

// SPDX-License-Identifier: GPL-2.0-or-later
// Pins packages/engine-docs/mechanics/scripting/registrations/triggers.md against the
// oracle's own registration list: `triggernames[]` in GameScript.cpp, the
// handler bodies in Triggers.cpp, and the TF bit values in GameScript.h. A
// renamed, added, removed or re-ordered trigger fails here instead of silently
// leaving the table stale.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";
import { mechanics } from "../../chapters.js";
import { classicRows, compareClassic, present as iesdpPresent, triggerNumbers } from "./iesdp.js";

const native = new URL(
	"../../../../../_refs_/gemrb-master/gemrb/core/GameScript/",
	import.meta.url,
);
const page = readFileSync(new URL("scripting/registrations/triggers.md", mechanics), "utf8");

/** The page's table rows: name, link line, handler @ definition line, flags. */
const rows = page
	.split("\n")
	.filter((line) => /^\|\s*[A-Za-z0-9_]+\s*\|\s*\d+\s*\|/.test(line))
	.map((line) =>
		line
			.split("|")
			.slice(1, -1)
			.map((cell) => cell.trim()),
	)
	.map(([name, link, handler, flags]) => {
		const at = handler.match(/^(\w+) @ (\d+)$/);
		return {
			name,
			link: Number(link),
			handler: at ? at[1] : null,
			at: at ? Number(at[2]) : null,
			flags,
		};
	});

test("the trigger table lists exactly GameScript.cpp's triggernames[] entries, line for line", {
	skip: !existsSync(native) && "GemRB checkout absent",
}, () => {
	const lines = readFileSync(new URL("GameScript.cpp", native), "utf8").split("\n");
	const start = lines.findIndex((line) =>
		line.includes("static const TriggerLink triggernames[] = {"),
	);
	assert.ok(start >= 0, "triggernames[] is declared");
	const oracle = [];
	for (let i = start + 1; i < lines.length && !/^\};/.test(lines[i]); i++) {
		const m = lines[i].match(
			/^\t\{ "([^"]+)", (?:GameScript::(\w+)|NULL|nullptr), ([A-Za-z0-9_ |]+) \},/,
		);
		if (m) oracle.push({ name: m[1], handler: m[2] ?? null, flags: m[3].trim(), line: i + 1 });
	}
	assert.equal(oracle.length, 426, "registration count");
	assert.deepEqual(
		rows.map((row) => row.name).sort(),
		oracle.map((row) => row.name).sort(),
		"the page and the oracle list the same trigger names",
	);
	const byName = new Map(oracle.map((row) => [row.name, row]));
	for (const row of rows) {
		const o = byName.get(row.name);
		assert.equal(row.link, o.line, `${row.name} link line`);
		assert.ok(lines[o.line - 1].includes(`"${row.name}"`), `${row.name} on its cited line`);
		assert.equal(row.handler, o.handler, `${row.name} handler`);
	}
});

test("every handler @ line is that function's definition in Triggers.cpp", {
	skip: !existsSync(native) && "GemRB checkout absent",
}, () => {
	const lines = readFileSync(new URL("Triggers.cpp", native), "utf8").split("\n");
	const withHandler = rows.filter((row) => row.handler);
	assert.equal(withHandler.length, 421, "rows with a non-null handler");
	for (const { name, handler, at } of withHandler) {
		const window = `${lines[at - 1] ?? ""}\n${lines[at] ?? ""}`;
		assert.ok(
			window.includes(`GameScript::${handler}(`) || window.includes(`GameScript::${handler} (`),
			`${name}: Triggers.cpp:${at} defines ${handler}`,
		);
	}
});

test("the flags column is the static TF bit expression from GameScript.h", {
	skip: !existsSync(native) && "GemRB checkout absent",
}, () => {
	const header = readFileSync(new URL("GameScript.h", native), "utf8").split("\n");
	const defines = new Map();
	for (const line of header) {
		const m = line.match(/^\s*(TF_\w+)\s*=\s*([^,/]+),?\s*(?:\/\/.*)?$/);
		if (m) defines.set(m[1], m[2].trim());
	}
	const value = (name, depth = 0) => {
		assert.ok(depth < 4 && defines.has(name), `TF enum member ${name} is defined`);
		let total = 0;
		let op = "|";
		for (const token of defines.get(name).replace(/[()]/g, " ").trim().split(/\s+/)) {
			if (token === "|" || token === "-") {
				op = token;
				continue;
			}
			const n = /^0x[0-9a-fA-F]+$|^\d+$/.test(token) ? Number(token) : value(token, depth + 1);
			total = op === "-" ? total - n : total | n;
		}
		return total;
	};
	const lines = readFileSync(new URL("GameScript.cpp", native), "utf8").split("\n");
	const oracle = new Map();
	const start = lines.findIndex((line) =>
		line.includes("static const TriggerLink triggernames[] = {"),
	);
	for (let i = start + 1; i < lines.length && !/^\};/.test(lines[i]); i++) {
		const m = lines[i].match(
			/^\t\{ "([^"]+)", (?:GameScript::\w+|NULL|nullptr), ([A-Za-z0-9_ |]+) \},/,
		);
		if (m) oracle.set(m[1], m[2].trim());
	}
	for (const row of rows) {
		const expr = oracle.get(row.name);
		let expected = 0;
		for (const token of expr.split("|")) {
			const t = token.trim();
			expected |= /^0x[0-9a-fA-F]+$|^\d+$/.test(t) ? Number(t) : value(t);
		}
		assert.equal(
			row.flags.toLowerCase(),
			expected.toString(16).toLowerCase().padStart(4, "0"),
			`${row.name}: ${expr}`,
		);
	}
});

test("the classic columns are IESDP's hex headings for those names (page intro)", {
	skip: !iesdpPresent && "IESDP checkout absent",
}, () => {
	const rows = classicRows(
		readFileSync(new URL("scripting/registrations/triggers.md", mechanics), "utf8"),
		4,
	);
	const sources = [triggerNumbers("bg1"), triggerNumbers("bg2"), triggerNumbers("totl")];
	assert.deepEqual(compareClassic(rows, sources, ["BG1", "BG2", "IWD"]), []);
});

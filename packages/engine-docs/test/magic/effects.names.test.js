// SPDX-License-Identifier: GPL-2.0-or-later
// packages/engine-docs/mechanics/magic/effects.md §5 "Opcode registration law" — the page's central status
// claim ("name parity is complete for all three plugins") is measured here against the vendored
// oracle instead of restated: every live `EffectDesc(name, fn, flags, -1)` row in FXOpcodes.cpp /
// IWDOpcodes.cpp / PSTOpcodes.cpp must be registered by the matching JS builder with the same
// `EFFECT_*` flags, and the builder must register nothing the file does not declare. Upstream binds
// by name through Globals::Init (EffectQueue.cpp:65–119), so a name missing from a builder is an
// effect that silently does nothing (the r1514 defect class).
//
// The flag numbers are literals from EffectQueue.h:145–154, not the port's own constant, so a
// renumbered EFFECT_FLAGS table in the port cannot make this pass by agreeing with itself.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";
import { buildFxOpcodes } from "@gemrb-js/engine/plugins/FXOpcodes/handlers.js";
import { buildIwdOpcodes } from "@gemrb-js/engine/plugins/IWDOpcodes/IWDOpcodes.js";
import { buildPstOpcodes } from "@gemrb-js/engine/plugins/PSTOpcodes/PSTOpcodes.js";

const gemrb = new URL("../../../../_refs_/gemrb-master/gemrb/plugins/", import.meta.url);
const skip = !existsSync(gemrb) && "GemRB checkout absent";

/** EffectQueue.h:147–153. */
const FLAGS = {
	EFFECT_DICED: 1,
	EFFECT_NO_LEVEL_CHECK: 2,
	EFFECT_NO_ACTOR: 4,
	EFFECT_REINIT_ON_LOAD: 8,
	EFFECT_PRESET_TARGET: 16,
	EFFECT_SPECIAL_UNDO: 32,
	EFFECT_TAMING: 64,
};

const PLUGINS = [
	{
		id: "fx",
		file: "FXOpcodes/FXOpcodes.cpp",
		build: buildFxOpcodes,
		// Commented out upstream, so correctly absent from the builder (FXOpcodes.cpp:496).
		commentedOut: { name: "Cure:ImprovedInvisible", line: 496 },
	},
	{
		id: "iwd",
		file: "IWDOpcodes/IWDOpcodes.cpp",
		build: buildIwdOpcodes,
		commentedOut: { name: "PreventAISlowDown", line: 260 },
	},
	{ id: "pst", file: "PSTOpcodes/PSTOpcodes.cpp", build: buildPstOpcodes, commentedOut: null },
];

/** Split one `EffectDesc(...)` line into its name and its numeric flag word. */
function rowFlags(expression, where) {
	let value = 0;
	for (const part of expression.split("|").map((s) => s.trim())) {
		if (part === "0") continue;
		assert.ok(part in FLAGS, `${where}: unknown flag token ${part}`);
		value += FLAGS[part];
	}
	return value;
}

/** Every EffectDesc row of one plugin file, split into live rows and `//`-commented rows. */
function oracleRows(text) {
	const live = new Map(),
		commented = new Map();
	let block = false,
		line = 0;
	for (const raw of text.split("\n")) {
		line++;
		const trimmed = raw.trim();
		if (block) {
			if (trimmed.includes("*/")) block = false;
			continue;
		}
		if (trimmed.startsWith("/*")) {
			block = !trimmed.includes("*/");
			continue;
		}
		const at = raw.indexOf("EffectDesc(");
		if (at < 0) continue;
		const m = /EffectDesc\("([^"]+)",\s*[^,]+,\s*([^,]+),/.exec(raw);
		if (!m) continue;
		const row = { flags: m[2].trim(), line };
		if (raw.slice(0, at).includes("//")) commented.set(m[1], row);
		else live.set(m[1], row);
	}
	return { live, commented };
}

for (const plugin of PLUGINS) {
	test(`the ${plugin.id} builder registers exactly the EffectDesc rows upstream declares`, {
		skip,
	}, () => {
		const text = readFileSync(new URL(plugin.file, gemrb), "utf8");
		const { live, commented } = oracleRows(text);
		// A parser that silently matches nothing would make every assertion below vacuous.
		assert.ok(live.size >= 20, `${plugin.file}: parsed only ${live.size} live EffectDesc rows`);
		const port = new Map(plugin.build().map((desc) => [desc.name, desc.flags]));
		assert.equal(port.size, plugin.build().length, "descriptor names are unique");

		const missing = [...live.keys()].filter((name) => !port.has(name));
		const invented = [...port.keys()].filter((name) => !live.has(name));
		assert.deepEqual(missing, [], `${plugin.id}: upstream rows with no registered handler`);
		// SEQUENCER-1: op 260 has no handler upstream.
		const added = plugin.id === "fx" ? ["Sequencer:ActivatePoint"] : [];
		assert.deepEqual(invented, added, `${plugin.id}: registered names upstream never declares`);

		const wrongFlags = [];
		for (const [name, row] of live) {
			const expected = rowFlags(row.flags, `${plugin.file}:${row.line} ${name}`);
			if (port.get(name) !== expected) wrongFlags.push([name, expected, port.get(name)]);
		}
		assert.deepEqual(wrongFlags, [], `${plugin.id}: EFFECT_* flag words that disagree`);

		if (plugin.commentedOut) {
			const { name, line } = plugin.commentedOut;
			assert.equal(commented.get(name)?.line, line, `${name} is commented out at ${line}`);
			assert.equal(port.has(name), false, `${name} must stay unregistered`);
			assert.ok(
				readFileSync(new URL(plugin.file, gemrb), "utf8")
					.split("\n")
					[line - 1].includes(`//EffectDesc("${name}"`),
				`${plugin.file}:${line} still holds the commented-out row`,
			);
		}
	});
}

test("the two PST names the page calls out are this plugin's 0xc3 and 0xc9", { skip }, () => {
	const text = readFileSync(new URL("PSTOpcodes/PSTOpcodes.cpp", gemrb), "utf8");
	const rows = text.split("\n");
	const at = (name) => rows.findIndex((line) => line.includes(`EffectDesc("${name}"`)) + 1;
	// The trailing `//c3` / `//c9` comments are where the opcode numbers come from.
	assert.match(rows[at("TintScreen") - 1], /\/\/c3$/u);
	assert.match(rows[at("Overlay") - 1], /\/\/c9$/u);
	assert.equal(rows[at("TintScreen") - 1].trim().startsWith('EffectDesc("TintScreen"'), true);
});

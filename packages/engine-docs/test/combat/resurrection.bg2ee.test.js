// SPDX-License-Identifier: GPL-2.0-or-later
// Pins the one claim in combat/resurrection.md that lives in a shipped table rather
// than in code: GemRB's BG2:EE effects.ids binds 0x20 to Cure:Death, and 0x39/0x3a to
// Alignment:Change / DispelEffects (FXOpcodes.cpp:2636, :2644) — not to raise dead.
// Globals::Init binds these numbers (EffectQueue.cpp:65–123); buildFxOpcodes() itself
// is in source order, so the number is only observable through the table.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const IDS = new URL(
	"../../../../_refs_/gemrb-master/gemrb/unhardcoded/bg2ee/effects.ids",
	import.meta.url,
);

test("GemRB's BG2:EE effects.ids maps 0x20 to Cure:Death and 0x39/0x3a elsewhere", () => {
	const rows = new Map();
	for (const line of readFileSync(IDS, "latin1").split(/\r?\n/)) {
		const sep = line.indexOf(" ");
		if (sep <= 0) continue;
		// IDSImporter reads the id with base-0 strtol, so `0x20` is 32 (IDSImporter.cpp:41)
		const id = Number(line.slice(0, sep));
		if (
			Number.isNaN(id) ||
			!["Cure:Death", "Alignment:Change", "DispelEffects"].includes(line.slice(sep + 1).trim())
		)
			continue;
		rows.set(id, line.slice(sep + 1).trim());
	}
	assert.deepEqual(
		[...rows.entries()].sort((a, b) => a[0] - b[0]),
		[
			[0x20, "Cure:Death"],
			[0x39, "Alignment:Change"],
			[0x3a, "DispelEffects"],
		],
	);
});

// r2057 — the game-family questions live in GameCheck, and boot has no literal type tests left.
//
// r2056 routed every `gameType === "bg2ee"`-style family test through `GameCheck`; the last one
// stood in the EE save options, where `combined: gameType === "bg2ee"` and
// `enhancedEdition: hf(GFFlags.HAS_EE_EFFECTS)` answered the same question twice. Upstream has no
// such thing as a combined aux table — `CTlkOverride::Init` opens the TOH/TOT pair and
// `ResolveAuxString` answers reserved refs only (`TlkOverride.cpp:23–31, 269–284`), and
// `TLKImporter::GetString` consults it only for those refs (`TLKImporter.cpp:359–372`). "Combined"
// is the port's reading of an EE *save* file, so it must follow the EE feature the engine uses
// for that layout (GAMImporter.cpp:146–155), not the game's name.
//
// This test guards both halves: the source has no literal family comparison left, and the EE
// decisions are one value.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const SOURCE = readFileSync(new URL("../src/boot.js", import.meta.url), "utf8");

test("boot answers no game-family question with a literal type comparison", () => {
	// The family law is GUIScripts/GameCheck.js (GameCheck.py:15–52); a `gameType === "…"`
	// here is a second home for it. `gameType` still flows into the façade (GemRB.GameType)
	// and into log lines — those are reads of the value, not family tests.
	const literals = [...SOURCE.matchAll(/gameType\s*===\s*"[^"]*"/g)].map((m) => m[0]);
	assert.deepEqual(literals, [], `literal family tests in boot.js: ${literals.join(", ")}`);
});

test("the EE save layout is decided once, by its feature flag", () => {
	// `HasEEEffects` is GemRB's own EE flag (GFFlags 13, set by each game's gemrb.ini): the aux
	// table's combined format and the GAM/SAV writer both read the one value, and no call site
	// re-derives it from the game type.
	assert.match(SOURCE, /const enhancedEdition = hf\(GFFlags\.HAS_EE_EFFECTS\);/);
	assert.match(SOURCE, /combined: enhancedEdition/);
	assert.equal((SOURCE.match(/hf\(GFFlags\.HAS_EE_EFFECTS\)/g) ?? []).length, 1, "one evaluation");
	// The writer options take the value; the three writer services read it off those options.
	const direct = [...SOURCE.matchAll(/\n\s*enhancedEdition(:?\s*)(,\s*\/\/.*|,|$)/g)];
	assert.equal(direct.length, 1, "gamOptions.enhancedEdition is the only direct option write");
});

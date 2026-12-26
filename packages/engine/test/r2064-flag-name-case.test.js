// r2064 — the flag-name table's case bridge, and the verification ratchet.
//
// `Interface::LoadGemRBINI` sets every GFFlag from its `[resources]` key (`Interface.cpp:1584–1591`)
// and clears it otherwise, so a *name* mismatch silently turns a law off. The port keeps upstream's
// key spellings in one table (`core/Interface.js` `game_flags`, e.g. `"HasBeastsIni"`) while the
// vendored `unhardcoded/*/gemrb.ini` files spell two of them `HasBeastsINI` / `HasPartyINI` — the
// bridge is the INI importer's case-insensitive key map (`INIImporter.cpp:60–65` is only the
// *section* lookup; the tag's own map is what saves the flag). That bridge had no pin.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { loadGemRBFeatures } from "@gemrb-js/engine/core/Interface.js";
import { UNHARDCODED_BG2EE } from "@gemrb-js/engine/data/unhardcoded/index.js";
import { GFFlags } from "@gemrb-js/formats/core/globals.js";
import { parseIni } from "@gemrb-js/formats/plugins/INIImporter/INIImporter.js";

/** `[resources]` text with the given keys at value 1. */
const iniText = (keys) => `[resources]\n${keys.map((key) => `${key} = 1`).join("\n")}\n`;

test("a flag key whose INI spelling differs in case still sets its GFFlag (Interface.cpp:1584–1591)", () => {
	// `HasBeastsINI` / `HasPartyINI` are the vendored files' spelling; the table says `…Ini`.
	const features = loadGemRBFeatures(parseIni(iniText(["HasBeastsINI", "HasPartyINI"])));
	assert.ok(features.has(GFFlags.HAS_BEASTS_INI), "HAS_BEASTS_INI from HasBeastsINI");
	assert.ok(features.has(GFFlags.HAS_PARTY_INI), "HAS_PARTY_INI from HasPartyINI");
	// A flag the ini does not name stays clear, exactly as LoadGemRBINI's ClearFeature arm does.
	assert.ok(!features.has(GFFlags.RULES_3ED));
	// The other case (table spelling in the ini) must work too, or the bridge is one-way.
	const mixed = loadGemRBFeatures(parseIni(iniText(["hasbeastsini"])));
	assert.ok(mixed.has(GFFlags.HAS_BEASTS_INI), "lowercase spelling still sets the flag");
});

test("the vendored BG2:EE setup resolves to the flags a BG2:EE boot needs", () => {
	// The real table (`unhardcoded/bg2ee/gemrb.ini`), through the same loader the boot uses.
	const features = loadGemRBFeatures(parseIni(UNHARDCODED_BG2EE["gemrb.ini"]));
	assert.ok(features.has(GFFlags.HAS_EE_EFFECTS), "HasEEEffects stays the EE law (r2057)");
	// Vendored bg2ee/gemrb.ini says `EnhancedEffects = 0` and `3EdRules = 0`; the loop must read
	// the file, not a default (upstream defaults every flag to off, Interface.cpp:1584–1591).
	assert.ok(!features.has(GFFlags.ENHANCED_EFFECTS), "EnhancedEffects is 0 in this file");
	assert.ok(!features.has(GFFlags.RULES_3ED), "3EdRules is IWD2's, not BG2:EE's");
	// The two keys whose case differs from the table are set to 0 in this file; the pin above is
	// what proves the *lookup*, so here it is enough that the loop read the file at all.
	assert.ok(!features.has(GFFlags.HAS_BEASTS_INI));
	assert.ok(!features.has(GFFlags.HAS_PARTY_INI));
});

// r1520 — SPLImporter's CastingSound (GetCGSound) and the spellbook-icon resref hack.
//
// SPLImporter.cpp:43–62 derives `Spell::CastingSound` from cgtable.2da via the spell's casting
// graphics, with CASTING_SOUNDS/CASTING_SOUNDS2 picking the flavour, and :109–114 rewrites the last
// character of the spellbook icon resref to 'c'. GemRB's own gemrb.ini sets
// `CastingSounds = 1`, `EnhancedCastingSounds = 1` and `SpellBookIconHack = 1` for BG2 and BG2:EE, so
// both matter on the primary target: `Spell::AddCastingGlow` (Spell.cpp:82–110) reads the 0x100 bit to
// choose the "bg2 style" sound naming, and the spellbook GUI loads `Spell::SpellbookIcon`.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { SFXChannel } from "@gemrb-js/formats/core/Audio/AudioSettings.js";
import { importSpell } from "@gemrb-js/formats/plugins/SPLImporter/SPLImporter.js";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import { GFFlags, IE } from "../src/index.js";

const ENABLED = process.env.GRB_TEST_EE === "1";
// The install path contains spaces and an apostrophe, so decode the file URL by hand.
const GAME = gameFolder("Baldur's Gate II Enhanced Edition/");
const skip = ENABLED ? false : "set GRB_TEST_EE=1 to check against retail BG2:EE data";

/** cgtable: 35 rows, column 1 = the casting sound index (retail values 14→3, 15→6). */
const fakeGameData = (sfx = { 14: 3, 15: 6 }) => {
	const sounds = [];
	for (const [index, value] of Object.entries(sfx)) sounds[Number(index)] = value;
	return {
		castingGlows: ["x"],
		castingSounds: sounds,
		initCastingGraphics() {},
		hasFeature: () => false,
	};
};

const parsed = (overrides = {}) => ({
	name: "SPWI101",
	spellName: 1,
	spellNameIdentified: 1,
	castingGraphics: 14,
	spellbookIcon: "SPWI101B",
	castingFeatures: [],
	extHeaders: [],
	...overrides,
});

/** Feature predicate builder. */
const features =
	(...on) =>
	(flag) =>
		on.includes(flag);

test("r1520: CastingSound follows GetCGSound's four feature combinations", () => {
	const gameData = fakeGameData();
	const both = importSpell(parsed(), gameData, {
		hasFeature: features(GFFlags.CASTING_SOUNDS, GFFlags.CASTING_SOUNDS2),
	});
	// BG2/BG2:EE: 3 from cgtable | 0x100 — the bit Spell::AddCastingGlow reads for "bg2 style".
	assert.equal(both.CastingSound, 0x103);

	const soundsOnly = importSpell(parsed(), gameData, {
		hasFeature: features(GFFlags.CASTING_SOUNDS),
	});
	assert.equal(soundsOnly.CastingSound, 3);

	// CASTING_SOUNDS2 without CASTING_SOUNDS: the enhanced sounds belong to the core, the glow is
	// silent (upstream returns -1 rather than reading the table).
	const enhancedOnly = importSpell(parsed(), gameData, {
		hasFeature: features(GFFlags.CASTING_SOUNDS2),
	});
	assert.equal(enhancedOnly.CastingSound, -1);

	// Neither: BG1's CAS_ naming still needs the index.
	const neither = importSpell(parsed(), gameData, { hasFeature: () => false });
	assert.equal(neither.CastingSound, 3);
});

test("r1520: a casting-graphics index past cgtable is -1, and no table means -1", () => {
	const gameData = fakeGameData();
	const past = importSpell(parsed({ castingGraphics: 40 }), gameData, {
		hasFeature: features(GFFlags.CASTING_SOUNDS, GFFlags.CASTING_SOUNDS2),
	});
	assert.equal(past.CastingSound, -1);
	const noTable = importSpell(parsed(), null, { hasFeature: () => true });
	assert.equal(noTable.CastingSound, -1);
});

test("r1520: the spellbook icon's last character becomes 'c' with SpellBookIconHack", () => {
	const gameData = fakeGameData();
	const hacked = importSpell(parsed(), gameData, {
		hasFeature: features(GFFlags.SPELLBOOKICONHACK),
	});
	assert.equal(hacked.SpellbookIcon, "SPWI101c", "SPWI101B → SPWI101c (upstream writes 'c')");

	const plain = importSpell(parsed(), gameData, { hasFeature: () => false });
	assert.equal(plain.SpellbookIcon, "SPWI101B", "no feature, no rewrite");

	// An empty resref must stay empty (upstream's `!IsEmpty()` guard).
	const empty = importSpell(parsed({ spellbookIcon: "" }), gameData, {
		hasFeature: features(GFFlags.SPELLBOOKICONHACK),
	});
	assert.equal(empty.SpellbookIcon, "");
});

test("r1520: a BG2:EE spell casts with the enhanced sound and the hacked icon", {
	skip,
}, async () => {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { createGameSources } = await import("../src/core/Resources/game-sources.js");
	const { TYPE_BY_EXT } = await import("@gemrb-js/formats/core/Resources/resource-types.js");
	const { parse2da } = await import("@gemrb-js/formats/plugins/2DAImporter/2DAImporter.js");
	const { parseSpl } = await import("@gemrb-js/formats/plugins/SPLImporter/SPLImporter.js");

	const { scheduler } = await createGameSources(new NodeFilesystem(GAME), { gamePath: GAME });
	const cgtable = parse2da(
		new TextDecoder().decode(scheduler.getBytesSync("CGTABLE", TYPE_BY_EXT["2da"])),
		"cgtable",
	);
	const gameData = {
		castingGlows: ["x"],
		castingSounds: Array.from(
			{ length: cgtable.rowCount },
			(_, i) => Number(cgtable.getRowByIndex(i)?.[1]) || 0,
		),
		initCastingGraphics() {},
		hasFeature: () => false,
	};
	const on = {
		hasFeature: features(
			GFFlags.CASTING_SOUNDS,
			GFFlags.CASTING_SOUNDS2,
			GFFlags.SPELLBOOKICONHACK,
		),
	};

	// Retail cgtable: casting graphics 14 → sound 3, 15 → 6.
	for (const [ref, cg] of [
		["SPWI101", 14],
		["SPWI304", 15],
	]) {
		const spell = importSpell(
			parseSpl({ name: ref, bytes: scheduler.getBytesSync(ref, TYPE_BY_EXT.spl) }),
			gameData,
			on,
		);
		assert.equal(spell.CastingGraphics, cg, `${ref}: casting graphics`);
		const sound = gameData.castingSounds[cg];
		assert.equal(spell.CastingSound, sound | 0x100, `${ref}: sound ${sound} with the bg2 bit`);
		assert.equal(spell.CastingSound & 0x100, 0x100, `${ref}: AddCastingGlow's bg2 branch`);
		assert.equal(spell.SpellbookIcon.slice(-1), "c", `${ref}: icon lowered to 'c'`);
	}

	// The consumer agrees: a 5-tick female cast plays CHA_fm03 / CHA_fm06, not CHA_fm00.
	const played = [];
	const channels = [];
	const owner = { Pos: { x: 0, y: 0 }, getOrientation: () => 0, GetOrientation: () => 0 };
	const queue = { getOwner: () => owner, addEffect() {}, effects: [] };
	const spell = importSpell(
		parseSpl({ name: "SPWI304", bytes: scheduler.getBytesSync("SPWI304", TYPE_BY_EXT.spl) }),
		gameData,
		on,
	);
	spell.addCastingGlow(queue, 5, IE.SEX_FEMALE, {
		hasFeature: on.hasFeature,
		playDirectional: (res, channel) => {
			played.push(res);
			channels.push(channel);
		},
		gameTime: 0,
	});
	assert.deepEqual(played, ["CHA_fm06"], "duration>3 with the bg2 bit → gender letter + index");
	// Spell.cpp:125 — SFXChannel::Casting; the port read the undefined `.Casting` (CHU-86).
	assert.deepEqual(channels, [SFXChannel.CASTING]);
});

test("NOCASTSOUND-1: a star in cgtable.2da is no casting sound, not sound 0", async () => {
	const { GameData } = await import("../src/core/GameData.js");
	const rows = [
		["*", "*", "*"],
		["CGInvoca", "6", "*"],
	];
	const gameData = Object.assign(Object.create(GameData.prototype), {
		castingGlows: [],
		castingSounds: [],
		castingHits: [],
		loadTable: () => ({ getRowCount: () => rows.length, queryField: (r, c) => rows[r][c] }),
	});
	gameData.initCastingGraphics();
	assert.deepEqual(gameData.castingSounds, [-1, 6]);
	const on = { hasFeature: features(GFFlags.CASTING_SOUNDS, GFFlags.CASTING_SOUNDS2) };
	const played = [];
	const queue = {
		getOwner: () => ({ Pos: { x: 0, y: 0 }, getOrientation: () => 0 }),
		addEffect() {},
		effects: [],
	};
	for (const castingGraphics of [0, 1]) {
		importSpell({ castingGraphics }, gameData, on).addCastingGlow(queue, 5, IE.SEX_MALE, {
			hasFeature: on.hasFeature,
			playDirectional: (res) => played.push(res),
		});
	}
	assert.deepEqual(played, ["CHA_mm06"], "the spell without a school is silent");
});

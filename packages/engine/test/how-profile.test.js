// SPDX-License-Identifier: GPL-2.0-or-later
// UNHARDCODED-HOW-1 — classic Heart of Winter boots on its own `unhardcoded/` profile.
//
// Upstream mounts `unhardcoded/<GameType>` below the game files (Interface.cpp:395) and
// `LoadGemRBINI` reads the `gemrb` resref through that path (Interface.cpp:1500), so a HoW game
// reads `unhardcoded/how/gemrb.ini`. The directory was unvendored and unkeyed, so a `how` install
// mounted `unhardcoded/shared` alone — 110 files, no gemrb.ini, no gametime.2da — and ran on
// bg2's engine setup and bg2's clock (CLK-4).
//
// What `how` actually is, measured: 390 files / 340 475 bytes. Of the 386 names it shares with
// the vendored `iwd` pack, 372 are byte-identical and 14 differ; it adds four files iwd lacks and
// lacks iwd's `mpal256.bmp`. So it is *nearly* iwd but not a copy: composing it from iwd would
// have to subtract mpal256.bmp to stay faithful, and upstream mounts the directory whole.
//
// Law pinned here: the profile maps select how's pack for the how type, the ini that selection
// yields carries HoW's values, a classic HoW mount resolves how's tables plus the shared ones,
// the clock reaches 7-second rounds (105 ticks) instead of bg2's 6 (90), the iwd pack stays
// distinct, and the IWD:EE composition is byte-for-byte unchanged.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import { extToType } from "@gemrb-js/formats/core/Resources/resource-types.js";
import { loadGemRBINI } from "../src/boot.js";
import { timeStructFrom2da } from "../src/core/Core.js";
import {
	createGameSources,
	OVERRIDE_BY_TYPE,
	UNHARDCODED_BY_TYPE,
} from "../src/core/Resources/game-sources.js";
import { OVERRIDE_HOW } from "../src/data/override/how.js";
import { OVERRIDE_IWD } from "../src/data/override/iwd.js";
import { UNHARDCODED_HOW } from "../src/data/unhardcoded/how.js";
import { UNHARDCODED_IWD } from "../src/data/unhardcoded/iwd.js";
import { UNHARDCODED_IWDEE } from "../src/data/unhardcoded/iwdee.js";
import { UNHARDCODED_SHARED } from "../src/data/unhardcoded/shared.js";

/** A filesystem with no game files: the vendored sources still mount (the keyless boot path). */
function emptyFilesystem() {
	const absent = () => {
		throw new Error("the empty filesystem has no game files");
	};
	return {
		existsSync: () => false,
		openSync: absent,
		readSync: absent,
		listSync: () => [],
		statSync: () => null,
		prepareSync: () => {},
	};
}

/** The vendoring pins' recipe: sha256 over `name\0length\0bytes`, sorted by name. */
function packDigest(set) {
	const hash = createHash("sha256");
	let bytes = 0;
	for (const name of Object.keys(set).sort()) {
		const value = set[name];
		const data =
			typeof value === "string" ? Buffer.from(value, "latin1") : Buffer.from(value.b64, "base64");
		bytes += data.length;
		hash.update(`${name}\0${data.length}\0`);
		hash.update(data);
	}
	return { files: Object.keys(set).length, bytes, digest: hash.digest("hex") };
}

/** Pack payload as a comparable string, so a text file and a b64 file compare the same way. */
function payload(set, name) {
	const value = set[name];
	return typeof value === "string" ? `t:${value}` : `b:${value.b64}`;
}

const quiet = { message() {}, warning() {}, error() {} };

test("the how pack is vendored whole, and it is neither iwd's set nor the shared one", () => {
	assert.deepEqual(packDigest(UNHARDCODED_HOW), {
		files: 390,
		bytes: 346199,
		digest: "e5858fff7696d616773c370d5b2baa13ed17cc7d5ee9f550b359eb7dd7410438",
	});
	assert.equal(typeof UNHARDCODED_HOW["gemrb.ini"], "string", "the pack carries its own ini");
	assert.equal(typeof UNHARDCODED_HOW["gametime.2da"], "string", "and its own clock table");
	// The shared pack is not a substitute: no gemrb.ini, no gametime.2da.
	assert.equal(UNHARDCODED_SHARED["gemrb.ini"], undefined);
	assert.equal(UNHARDCODED_SHARED["gametime.2da"], undefined);
	const shared = new Set(Object.keys(UNHARDCODED_SHARED));
	assert.equal(
		Object.keys(UNHARDCODED_HOW).filter((name) => !shared.has(name)).length,
		386,
		"386 of how's 390 files exist only in a game-type pack",
	);
	// Measured against the already-vendored iwd pack: close, but not a copy.
	const howNames = Object.keys(UNHARDCODED_HOW);
	const iwdNames = Object.keys(UNHARDCODED_IWD);
	const common = howNames.filter((name) => iwdNames.includes(name));
	const differing = common.filter(
		(name) => payload(UNHARDCODED_HOW, name) !== payload(UNHARDCODED_IWD, name),
	);
	assert.equal(common.length, 386);
	assert.deepEqual(differing.sort(), [
		"avatars.2da",
		"bloodclr.2da",
		"clabdrui.2da",
		"clabpala.2da",
		"clabrngr.2da",
		"damage.2da",
		"effects.ids",
		"gemrb.ini",
		"overlay.2da",
		"pdolls.2da",
		"pictures.2da",
		"savegame.2da",
		"strings.2da",
		"walksnd.2da",
	]);
	assert.deepEqual(howNames.filter((name) => !iwdNames.includes(name)).sort(), [
		"difflvls.2da",
		"fatiimm.spl",
		"island00.2da",
		"poisimm.spl",
	]);
	assert.deepEqual(
		iwdNames.filter((name) => !howNames.includes(name)),
		["mpal256.bmp"],
		"a composition from iwd would wrongly inherit iwd's palette bitmap",
	);
});

test("both profile maps select how's pack, and the ini it yields is HoW's", () => {
	assert.equal(UNHARDCODED_BY_TYPE.how, UNHARDCODED_HOW, "the mount map has a how entry");
	const how = loadGemRBINI("how", quiet);
	const iwd = loadGemRBINI("iwd", quiet);
	const bg2 = loadGemRBINI("bg2", quiet);
	// The five keys where how and iwd disagree, with the line each value comes from.
	const vsIwd = {
		MovieFont: ["NORMAL", "REALMS2"], // how/gemrb.ini:43, iwd/gemrb.ini:43
		MaxFXOpcode: [296, 265], // :64 in both
		WindowTitle: ["Icewind Dale: Heart of Winter", "Icewind Dale (vanilla)"], // :70 in both
	};
	for (const [key, [want, iwdValue]] of Object.entries(vsIwd)) {
		const read = typeof want === "number" ? "getKeyAsInt" : "getKeyAsString";
		assert.equal(how[read]("resources", key, null), want, `how ${key} (how/gemrb.ini)`);
		assert.equal(iwd[read]("resources", key, null), iwdValue, `iwd ${key} (iwd/gemrb.ini)`);
	}
	// Boolean GFFlags: both on for HoW, both off for vanilla IWD.
	assert.equal(how.getKeyAsBool("resources", "HasSpecificDamageBonus", false), true, ":116");
	assert.equal(iwd.getKeyAsBool("resources", "HasSpecificDamageBonus", false), false, ":116");
	assert.equal(how.getKeyAsBool("resources", "SelectiveMagicRes", false), true, ":148");
	assert.equal(iwd.getKeyAsBool("resources", "SelectiveMagicRes", false), false, ":148");
	// And three points where HoW differs from bg2 — the fallback a keyless game got.
	assert.equal(how.getKeyAsString("resources", "TextFont", null), "INFOFONT", ":37");
	assert.equal(bg2.getKeyAsString("resources", "TextFont", null), "FLOATTXT", ":37");
	assert.equal(how.getKeyAsInt("resources", "StepTime", null), 637, ":61");
	assert.equal(bg2.getKeyAsInt("resources", "StepTime", null), 566, ":61");
	assert.equal(how.getKeyAsBool("resources", "HasEXPTABLE", false), true, ":105");
	assert.equal(bg2.getKeyAsBool("resources", "HasEXPTABLE", true), false, ":105");
	assert.equal(how.getKeyAsBool("resources", "HasSongList", true), false, ":114");
	assert.equal(bg2.getKeyAsBool("resources", "HasSongList", false), true, ":114");
});

test("a classic HoW game mounts its own pack plus the shared one", async () => {
	const { resourceManager: rm } = await createGameSources(emptyFilesystem(), { gameType: "how" });
	const sources = rm.searchPath
		.filter((source) => /Unhardcoded|Override/u.test(source.getDescription()))
		.map((source) => [source.getDescription(), source.path]);
	assert.deepEqual(sources, [
		["GemRB Override", "override/how"],
		["shared GemRB Override", "override/shared"],
		["GemRB Unhardcoded data", "unhardcoded/how"],
		["shared GemRB Unhardcoded data", "unhardcoded/shared"],
	]);
	// A table how shares with iwd but not with shared, one only how has, and one only shared has.
	assert.equal(rm.exists("racethac", extToType("2da"), true), true, "how-only-vs-shared table");
	assert.equal(rm.exists("island00", extToType("2da"), true), true, "how's own area table");
	assert.equal(rm.exists("aligns", extToType("2da"), true), true, "shared table still resolves");
	assert.equal(rm.exists("comet", extToType("pro"), true), false, "bg2-only file is not mounted");
});

test("how's high-priority override set is vendored and keyed beside iwd's identical copy", () => {
	// OVR-HOW-1: upstream ships three files for each of override/{iwd,how} and the two
	// directories are byte-identical, so the key buys presence — before it both games mounted
	// `override/shared` only. Payload bytes, not disk blocks: 994 + 0 + 225 = 1 219.
	assert.equal(OVERRIDE_BY_TYPE.how, OVERRIDE_HOW, "the override map has a how entry");
	assert.equal(OVERRIDE_BY_TYPE.iwd, OVERRIDE_IWD, "and an iwd entry");
	assert.deepEqual(Object.keys(OVERRIDE_HOW).sort(), ["baldur.bcs", "drmtxt2.2da", "efftext.2da"]);
	for (const name of Object.keys(OVERRIDE_HOW)) {
		assert.equal(
			payload(OVERRIDE_HOW, name),
			payload(OVERRIDE_IWD, name),
			`${name} is byte-identical between how and iwd`,
		);
	}
	const sizes = Object.fromEntries(
		Object.keys(OVERRIDE_HOW).map((name) => {
			const value = OVERRIDE_HOW[name];
			const bytes =
				typeof value === "string"
					? Buffer.byteLength(value, "latin1")
					: Buffer.from(value.b64, "base64").length;
			return [name, bytes];
		}),
	);
	assert.deepEqual(sizes, { "baldur.bcs": 994, "drmtxt2.2da": 0, "efftext.2da": 225 });
});

test("the clock census for how is 7/70/100/75 — 105-tick rounds, not bg2's 90", () => {
	const how = timeStructFrom2da(UNHARDCODED_HOW["gametime.2da"]);
	assert.equal(how.round_sec, 7);
	assert.equal(how.turn_sec, 70);
	assert.equal(how.round_size, 105);
	assert.equal(how.rounds_per_turn, 10);
	assert.equal(how.attack_round_size, 100, "copied, not derived from the round");
	assert.equal(how.fade_reset, 75);
	assert.equal(how.fade_default, 20);
	const bg2 = timeStructFrom2da(
		`2DA V1.0\n0\n\tDURATION\nROUND_SECONDS 6\nTURN_SECONDS 60\nATTACK_ROUND 100\nFADE_RESET 150\nFADE_DEFAULT 20\n`,
	);
	assert.equal(bg2.round_size, 90, "the numbers a keyless how install used to run");
	assert.equal(bg2.fade_reset, 150);
	// The packs stay distinct: same name, different bytes.
	assert.notEqual(UNHARDCODED_BY_TYPE.how, UNHARDCODED_IWD, "how is not an alias of iwd");
	assert.notEqual(UNHARDCODED_HOW["damage.2da"], UNHARDCODED_IWD["damage.2da"]);
});

test("the IWD:EE composition matches the 0.9.6 pack and profile corrections", () => {
	// Recorded before `how` was keyed (the wave-19 baseline, unchanged by this wave): the
	// composition reads UNHARDCODED_IWD directly (data/unhardcoded/iwdee.js), so adding a how
	// key must not move a single byte of it.
	// Since BGEE-EQUIP-1 it has one more row in gemact.ids: `499 EquipWeapon()`, 18 bytes.
	// IWDMODAL-1 rewrites three modal.2da rows with IWD:EE messages and single spaces (-114 bytes).
	// IWDEE-LOAD-1 took BG1:EE's guils.chu (230 bytes); GTRBPCAP-1 replaces it with the port's
	// own window made of IWD:EE's art (190 bytes), so the pack is 40 bytes smaller.
	assert.deepEqual(packDigest(UNHARDCODED_IWDEE), {
		files: 430,
		bytes: 441338,
		digest: "857b276d3b98478feeb36ed9652f11a6849727f0ef3ab118374be43eef45907b",
	});
	assert.equal(UNHARDCODED_BY_TYPE.iwdee, UNHARDCODED_IWDEE, "iwdee still mounts its own pack");
});

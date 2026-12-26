// SPDX-License-Identifier: GPL-2.0-or-later
// OVR-HOW-1, the last limb — PST's own high-priority `override/` set.
//
// Upstream mounts `override/<GameType>` ABOVE the game files (Interface.cpp:347–360), so a file
// there shadows the same resource in the game's BIFs. `override/pst/` was the last of the nine
// upstream directories with no vendored pack and no key, so a PST game mounted `override/shared`
// alone: its own `rndtreas.2da` (the PST random-treasure table), `wmmos1.mos`, `spwi506.spl`,
// `cannon.mve`, `efftext.2da`, `ar1200.ini` and the empty `drmtxt2.2da` placeholder were all
// invisible.
//
// What it is, measured from the checkout and re-measured through the vendored module: 7 files,
// 13 135 B of payload, digest bca3c857… Six of the seven payloads are unique to this pack;
// `drmtxt2.2da` is the zero-byte placeholder `iwd`, `iwd2` and `how` also carry. `ar1200.ini` is
// CRLF, which a checked-in template literal cannot preserve, so the generator stores it as base64
// and this test pins the exact bytes (length, the CR, the leading section header).
//
// Law pinned here: the pack is vendored whole and byte-exact, the profile map selects it for
// `pst`, a PST mount resolves its files through `override/pst` before the shared sources, and
// every upstream override directory now has a named set.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import { extToType } from "@gemrb-js/formats/core/Resources/resource-types.js";
import { createGameSources, OVERRIDE_BY_TYPE } from "../src/core/Resources/game-sources.js";
import { OVERRIDE_BG1 } from "../src/data/override/bg1.js";
import { OVERRIDE_BG2 } from "../src/data/override/bg2.js";
import { OVERRIDE_BG2EE } from "../src/data/override/bg2ee.js";
import { OVERRIDE_BGEE } from "../src/data/override/bgee.js";
import { OVERRIDE_HOW } from "../src/data/override/how.js";
import { OVERRIDE_IWD } from "../src/data/override/iwd.js";
import { OVERRIDE_IWD2 } from "../src/data/override/iwd2.js";
import { OVERRIDE_PST } from "../src/data/override/pst.js";
import { OVERRIDE_SHARED } from "../src/data/override/shared.js";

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
		const data = payloadBytes(set, name);
		bytes += data.length;
		hash.update(`${name}\0${data.length}\0`);
		hash.update(data);
	}
	return { files: Object.keys(set).length, bytes, digest: hash.digest("hex") };
}

/** One entry's bytes, whichever carrier the generator chose (literal or base64). */
function payloadBytes(set, name) {
	const value = set[name];
	return typeof value === "string"
		? Buffer.from(value, "latin1")
		: Buffer.from(value.b64, "base64");
}

/** Carrier-independent identity of one entry, for cross-pack comparison. */
function identity(set, name) {
	const value = set[name];
	return typeof value === "string" ? `t:${value}` : `b:${value.b64}`;
}

const OTHER_PACKS = {
	bg1: OVERRIDE_BG1,
	bg2: OVERRIDE_BG2,
	bg2ee: OVERRIDE_BG2EE,
	bgee: OVERRIDE_BGEE,
	how: OVERRIDE_HOW,
	iwd: OVERRIDE_IWD,
	iwd2: OVERRIDE_IWD2,
	shared: OVERRIDE_SHARED,
};

test("the pst override pack is vendored whole, byte-exact, and six of its seven payloads are unique", () => {
	assert.deepEqual(packDigest(OVERRIDE_PST), {
		files: 7,
		bytes: 13135,
		digest: "bca3c857346c865ebd1c31a2ee774063e009c8ba1c0919b43afac77f60acd782",
	});
	assert.deepEqual(Object.keys(OVERRIDE_PST).sort(), [
		"ar1200.ini",
		"cannon.mve",
		"drmtxt2.2da",
		"efftext.2da",
		"rndtreas.2da",
		"spwi506.spl",
		"wmmos1.mos",
	]);
	// The CRLF file survives as base64: 112 B, one CR, and its leading section header.
	const ini = payloadBytes(OVERRIDE_PST, "ar1200.ini");
	assert.equal(ini.length, 112);
	assert.equal(ini.includes(0x0d), true, "the CR is preserved, not normalised away");
	assert.equal(ini.subarray(0, 10).toString("latin1"), "[nameless]");
	// The empty placeholder is the one payload another pack already carries.
	assert.equal(OVERRIDE_PST["drmtxt2.2da"], "");
	assert.equal(identity(OVERRIDE_PST, "drmtxt2.2da"), identity(OVERRIDE_IWD, "drmtxt2.2da"));
	const sharedPayloads = new Map();
	for (const [pack, set] of Object.entries(OTHER_PACKS)) {
		for (const name of Object.keys(set)) {
			const key = identity(set, name);
			if (!sharedPayloads.has(key)) sharedPayloads.set(key, []);
			sharedPayloads.get(key).push(`${pack}/${name}`);
		}
	}
	const reused = {};
	for (const name of Object.keys(OVERRIDE_PST)) {
		const matches = sharedPayloads.get(identity(OVERRIDE_PST, name));
		if (matches) reused[name] = matches.sort();
	}
	assert.deepEqual(reused, {
		"drmtxt2.2da": ["how/drmtxt2.2da", "iwd/drmtxt2.2da", "iwd2/drmtxt2.2da"],
	});
});

test("the profile map selects pst's pack, and every upstream override directory is keyed", () => {
	assert.equal(OVERRIDE_BY_TYPE.pst, OVERRIDE_PST, "the override map has a pst entry");
	// Eight upstream directories plus the port's iwdee and pstee compositions.
	assert.deepEqual(Object.keys(OVERRIDE_BY_TYPE).sort(), [
		"bg1",
		"bg2",
		"bg2ee",
		"bgee",
		"how",
		"iwd",
		"iwd2",
		"iwdee",
		"pst",
		"pstee",
	]);
	// iwdee is bgee's set (the EE wildmag.2da) plus the EE slot table, not a pack of its own.
	assert.deepEqual(
		Object.keys(OVERRIDE_BY_TYPE.iwdee).sort(),
		[...new Set([...Object.keys(OVERRIDE_BGEE), "itemtype.2da"])].sort(),
	);
});

test("a PST game mounts its own override pack above the shared and unhardcoded sources", async () => {
	const { resourceManager: rm } = await createGameSources(emptyFilesystem(), { gameType: "pst" });
	const sources = rm.searchPath
		.filter((source) => /Unhardcoded|Override/u.test(source.getDescription()))
		.map((source) => [source.getDescription(), source.path]);
	assert.deepEqual(sources, [
		["GemRB Override", "override/pst"],
		["shared GemRB Override", "override/shared"],
		["GemRB Unhardcoded data", "unhardcoded/pst"],
		["shared GemRB Unhardcoded data", "unhardcoded/shared"],
	]);
	// None of these six exists in any unhardcoded pack, so resolving them proves the override
	// pack is mounted and wins.
	assert.equal(rm.exists("rndtreas", extToType("2da"), true), true, "pst's random-treasure table");
	assert.equal(rm.exists("wmmos1", extToType("mos"), true), true, "pst's world-map backdrop");
	assert.equal(rm.exists("spwi506", extToType("spl"), true), true, "pst's spell patch");
	assert.equal(rm.exists("ar1200", extToType("ini"), true), true, "the CRLF area ini");
	assert.equal(rm.exists("cannon", extToType("mve"), true), true, "its movie");
	assert.equal(rm.exists("aligns", extToType("2da"), true), true, "shared table still resolves");
	assert.equal(rm.exists("comet", extToType("pro"), true), false, "bg2-only file is not mounted");
});

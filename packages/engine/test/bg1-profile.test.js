// SPDX-License-Identifier: GPL-2.0-or-later
// BG1PROF-1 — a BG1 game boots on BG1's own `unhardcoded/` profile, not BG2's.
//
// Upstream mounts `unhardcoded/<GameType>` below the game files and `unhardcoded/shared`
// after it (Interface.cpp:395–402), and `LoadGemRBINI` asks for the `gemrb` resref
// (Interface.cpp:1499), so the search path answers with the running game's own ini. bg1's
// set is not bg2's: `unhardcoded/bg1/gemrb.ini:143` sets `RandomBanterDialogs = 1` where
// `unhardcoded/bg2/gemrb.ini:144` sets 0, and that flag is the branch `HandleInteractV1`
// reads (`Actor.cpp:3713–3716`; the flag name is Interface.cpp:1478, the V1 helper it calls is
// `Actor.cpp:3703–3708`). The port vendored bg2/bg2ee/bgee/iwd/iwd2/iwdee/pst
// but had no `bg1` entry in either the mount map or the ini map, so a BG1 game ran with
// BG2's value and the V1 banter branch was unreachable.
//
// Law pinned here: the vendored bg1 pack is GemRB's own (whole directory, byte-identical to
// the pinned checkout), the profile maps select it for `bg1` and bg2's for `bg2`, and the ini
// that selection yields carries RandomBanterDialogs = 1 for bg1, 0 for bg2.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import { ResourceManager } from "@gemrb-js/formats/core/ResourceManager.js";
import { extToType } from "@gemrb-js/formats/core/Resources/resource-types.js";
import { loadGemRBINI } from "../src/boot.js";
import { mountUnhardcoded } from "../src/core/Interface.js";
import {
	createGameSources,
	OVERRIDE_BY_TYPE,
	UNHARDCODED_BY_TYPE,
} from "../src/core/Resources/game-sources.js";
import { OVERRIDE_BG1, OVERRIDE_BG2 } from "../src/data/override/index.js";
import {
	UNHARDCODED_BG1,
	UNHARDCODED_BG2,
	UNHARDCODED_SHARED,
} from "../src/data/unhardcoded/index.js";

/** The pack's bytes, as the importer will read them (text is latin1, binary is base64). */
function bytesOf(entry) {
	return typeof entry === "string"
		? Buffer.from(entry, "latin1")
		: Buffer.from(entry.b64, "base64");
}

/**
 * Provenance digest over `name\0length\0bytes` for every file, sorted by name. Computed
 * independently over `_refs_/gemrb-master/gemrb/unhardcoded/bg1/` at the pinned checkout
 * (commit cf82209b, 163 files, 268 352 bytes) and identical to the vendored pack, so a
 * truncated, re-encoded or partially copied pack fails here.
 */
function packDigest(set) {
	const hash = createHash("sha256");
	let bytes = 0;
	for (const name of Object.keys(set).sort()) {
		const data = bytesOf(set[name]);
		bytes += data.length;
		hash.update(`${name}\0${data.length}\0`);
		hash.update(data);
	}
	return { digest: hash.digest("hex"), bytes, files: Object.keys(set).length };
}

test("bg1 pack is GemRB's whole unhardcoded/bg1 directory, byte-identical", () => {
	assert.deepEqual(
		packDigest(UNHARDCODED_BG1),
		{
			digest: "9fd100d454a1b4956e3d1e59362979a38f54d2c8c33bd62e62e3caa3dd1d2e59",
			bytes: 268352,
			files: 163,
		},
		"163 files / 268 352 bytes of upstream unhardcoded/bg1",
	);
	// The files whose presence a profile reader relies on: the ini (flags), the chargen
	// biography table (bg1 ships bios.2da, bg2 does not) and a bg1-only kit list.
	for (const name of ["gemrb.ini", "bios.2da", "clabpala.2da", "clabrngr.2da"]) {
		assert.ok(name in UNHARDCODED_BG1, `${name} is vendored`);
	}
	assert.ok(!("bios.2da" in UNHARDCODED_BG2), "bg2 has no bios.2da — the packs are not one set");
	assert.ok("HPBARB.2da" in UNHARDCODED_BG2 && !("HPBARB.2da" in UNHARDCODED_BG1));
});

test("both profile maps select bg1's pack for bg1 and bg2's for bg2", () => {
	assert.equal(UNHARDCODED_BY_TYPE.bg1, UNHARDCODED_BG1, "unhardcoded mount map: bg1 → bg1 pack");
	assert.equal(UNHARDCODED_BY_TYPE.bg2, UNHARDCODED_BG2, "bg2 keeps its own pack");
	assert.ok(Object.hasOwn(UNHARDCODED_BY_TYPE, "bg1"), "the map has a bg1 entry");
	assert.notEqual(
		Object.keys(UNHARDCODED_BY_TYPE.bg1).length,
		Object.keys(UNHARDCODED_BY_TYPE.bg2).length,
		"bg1 is its own 163-file pack, not an alias of bg2's 102",
	);
});

test("bg1's gemrb.ini sets RandomBanterDialogs, bg2's clears it (Actor.cpp:3713–3716)", () => {
	const collected = [];
	const logger = {
		message: (...args) => collected.push(["message", ...args]),
		warning: (...args) => collected.push(["warning", ...args]),
		error: (...args) => collected.push(["error", ...args]),
	};
	const bg1 = loadGemRBINI("bg1", logger);
	assert.equal(bg1.getKeyAsBool("resources", "RandomBanterDialogs", false), true);
	const bg2 = loadGemRBINI("bg2", logger);
	assert.equal(bg2.getKeyAsBool("resources", "RandomBanterDialogs", false), false);
	// The warning is the old bug: a bg1 boot silently ran on bg2's setup. It must not fire
	// for bg1 any more — and must still fire for a type with no vendored pack.
	const warned = (type) =>
		collected.some(([level, owner, , text]) => level === "warning" && String(text).includes(type));
	assert.equal(warned("bg1"), false, "bg1 has a vendored setup, so no fallback warning");
	const unvendored = {
		message() {},
		warning: (...args) => collected.push(["warning", ...args]),
		error() {},
	};
	// Every upstream type is keyed since wave 22 (how was the last), so the probe is a game id
	// upstream does not ship.
	loadGemRBINI("iwd3", unvendored);
	assert.equal(warned("iwd3"), true, "an unvendored type still says it fell back");
});

test("mounting bg1's profile resolves bg1's tables and not bg2's", () => {
	const rm = new ResourceManager({});
	mountUnhardcoded(rm, "bg1", {
		unhardcoded: UNHARDCODED_BY_TYPE.bg1,
		sharedUnhardcoded: UNHARDCODED_SHARED,
	});
	assert.equal(rm.exists("bios", extToType("2da"), true), true, "bg1-only table resolves");
	assert.equal(rm.exists("clabpala", extToType("2da"), true), true);
	assert.equal(rm.exists("hpbarb", extToType("2da"), true), false, "bg2-only table does not");
	// Interface.cpp:395–402's two sources, in upstream's order and with upstream's names — the
	// first one's path is the game type, which is what makes the mount per-game at all.
	assert.deepEqual(
		rm.searchPath.map((source) => source.getDescription()),
		["GemRB Unhardcoded data", "shared GemRB Unhardcoded data"],
	);
	assert.equal(rm.searchPath[0].path, "unhardcoded/bg1");
});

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

test("bg1's override set is vendored whole, byte-identical to upstream", () => {
	assert.deepEqual(Object.keys(OVERRIDE_BG1).sort(), ["efftext.2da", "minorglb.vvc"]);
	const sha = (entry) => createHash("sha256").update(bytesOf(entry)).digest("hex");
	// Upstream's own bytes for override/bg1/{efftext.2da,minorglb.vvc}.
	assert.equal(
		sha(OVERRIDE_BG1["efftext.2da"]),
		"fdf78deca8486d2f57a9890a07d0b251624ad1e4328ba61fdb296e5bc5ead144",
	);
	assert.equal(
		sha(OVERRIDE_BG1["minorglb.vvc"]),
		"3d2f028d93cbe232b4227d9ae22295416ba6a05e2b7d724928d756915551b3c3",
	);
	// Upstream ships the same two payloads for bg1 and bg2 (identical sha256), so the pack is
	// about *presence* for a BG1 game — without its own key it had neither file at all.
	assert.equal(OVERRIDE_BG1["efftext.2da"], OVERRIDE_BG2["efftext.2da"]);
	assert.deepEqual(OVERRIDE_BG1["minorglb.vvc"], OVERRIDE_BG2["minorglb.vvc"]);
});

test("a bg1 game mounts its own override set above the game files", async () => {
	// createGameSources passes OVERRIDE_BY_TYPE[GameType] into initializeSearchPath (the keyed
	// path and the keyless one both do), which mounts `override/<GameType>` above the game files
	// and `override/shared` after it (Interface.cpp:347–360).
	assert.equal(OVERRIDE_BY_TYPE.bg1, OVERRIDE_BG1, "the map has a bg1 entry");
	const bg1 = await createGameSources(emptyFilesystem(), { gameType: "bg1" });
	const overrides = bg1.resourceManager.searchPath
		.filter((source) => /Override/u.test(source.getDescription()))
		.map((source) => [source.getDescription(), source.path]);
	assert.deepEqual(overrides, [
		["GemRB Override", "override/bg1"],
		["shared GemRB Override", "override/shared"],
	]);
	const rm = bg1.resourceManager;
	assert.equal(rm.exists("efftext", extToType("2da"), true), true, "bg1's efftext resolves");
	assert.equal(rm.exists("minorglb", extToType("vvc"), true), true, "bg1's minorglb resolves");
	// A control in the other direction: bg2's own file is not in bg1's set.
	assert.equal(rm.exists("comet", extToType("pro"), true), false);

	const bg2 = await createGameSources(emptyFilesystem(), { gameType: "bg2" });
	const bg2Override = bg2.resourceManager.searchPath.find(
		(source) => source.getDescription() === "GemRB Override",
	);
	assert.equal(bg2Override.path, "override/bg2", "bg2 mounts bg2's set, not bg1's");
	assert.equal(bg2.resourceManager.exists("comet", extToType("pro"), true), true);
});

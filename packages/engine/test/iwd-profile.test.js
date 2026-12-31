// SPDX-License-Identifier: GPL-2.0-or-later
// IWD-PROF-1 — classic IWD boots on its own `unhardcoded/` profile, not on bg2's.
//
// Upstream mounts `unhardcoded/<GameType>` below the game files (Interface.cpp:395) and
// `LoadGemRBINI` reads the `gemrb` resref through that path (Interface.cpp:1500), so a classic IWD
// game reads `unhardcoded/iwd/gemrb.ini`. That set has been vendored since r2275 — but only as
// the base layer of the IWD:EE composition — and `UNHARDCODED_BY_TYPE` had no `iwd` key, so a
// classic IWD install mounted `unhardcoded/shared` alone. The shared pack is 110 files and holds
// **no gemrb.ini at all**, so the ini `loadGemRBINI` fell back to was bg2's.
//
// The difference is large, not cosmetic: of the 112 keys in the two files, 49 differ (51 differing
// *lines* — the extra two are a comment and a blank, which is why a text diff overstates it), among them
// `INIConfig` (`iwd/gemrb.ini:53` `icewind.ini` vs `bg2/gemrb.ini:53` `baldur.ini`), `StepTime`
// (`:61` 637 vs 566), `MaxFXOpcode` (`:64` 265 vs 317), `TextScreenSpeed` (`:67` 100 vs 175),
// `WindowTitle` (`:70`) and `HasEXPTABLE` (`:105` 1 vs 0).
//
// Law pinned here: the profile maps select the iwd pack for the iwd type, the ini that selection
// yields carries IWD's values, a classic IWD mount resolves IWD's tables plus the shared ones, and
// the IWD:EE composition — which imports `UNHARDCODED_IWD` directly — is byte-for-byte unchanged.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import { extToType } from "@gemrb-js/formats/core/Resources/resource-types.js";
import { loadGemRBINI } from "../src/boot.js";
import { createGameSources, UNHARDCODED_BY_TYPE } from "../src/core/Resources/game-sources.js";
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

/** Provenance digest over `name\0length\0bytes`, sorted by name (the vendoring pins' recipe). */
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

const quiet = { message() {}, warning() {}, error() {} };

test("the iwd pack is vendored whole and is not the shared set", () => {
	assert.deepEqual(packDigest(UNHARDCODED_IWD), {
		files: 387,
		bytes: 435898,
		digest: "0d637e10278f5ec109e08fe1490501f2b728ac7d2572689c459cc05f94ccfc67",
	});
	assert.equal(typeof UNHARDCODED_IWD["gemrb.ini"], "string", "the iwd pack carries its own ini");
	// The shared pack is not a substitute: it has no gemrb.ini at all, so before the key an IWD
	// game ran on loadGemRBINI's bg2 fallback.
	assert.equal(UNHARDCODED_SHARED["gemrb.ini"], undefined);
	const shared = new Set(Object.keys(UNHARDCODED_SHARED));
	const onlyIwd = Object.keys(UNHARDCODED_IWD).filter((name) => !shared.has(name));
	assert.equal(onlyIwd.length, 384, "384 of the 387 files exist only in the iwd pack");
});

test("both profile maps select iwd's pack, and the ini it yields is IWD's (not bg2's)", () => {
	assert.equal(UNHARDCODED_BY_TYPE.iwd, UNHARDCODED_IWD, "the mount map has an iwd entry");
	const iwd = loadGemRBINI("iwd", quiet);
	const bg2 = loadGemRBINI("bg2", quiet);
	// The keys where the two files disagree, with the line each value comes from.
	const differs = {
		INIConfig: ["icewind.ini", "baldur.ini"], // iwd/gemrb.ini:53, bg2/gemrb.ini:53
		StepTime: [637, 566], // :61 in both
		MaxFXOpcode: [265, 317], // :64 in both
		TooltipSpeed: [0, 10], // iwd:50, bg2:50
		TextScreenSpeed: [100, 175], // iwd:67, bg2:67
		WindowTitle: ["Icewind Dale (vanilla)", "Baldur's Gate 2"], // :70 in both
	};
	for (const [key, [want, bg2Value]] of Object.entries(differs)) {
		const isInt = typeof want === "number";
		const read = isInt ? "getKeyAsInt" : "getKeyAsString";
		assert.equal(iwd[read]("resources", key, null), want, `iwd ${key} (iwd/gemrb.ini)`);
		assert.equal(bg2[read]("resources", key, null), bg2Value, `bg2 ${key} (bg2/gemrb.ini)`);
	}
	// Boolean GFFlags: HasEXPTABLE is set for IWD only, HasSongList for bg2 only.
	assert.equal(iwd.getKeyAsBool("resources", "HasEXPTABLE", false), true, "iwd/gemrb.ini:105");
	assert.equal(bg2.getKeyAsBool("resources", "HasEXPTABLE", false), false, "bg2/gemrb.ini:105");
	assert.equal(iwd.getKeyAsBool("resources", "HasSongList", false), false, "iwd/gemrb.ini:114");
	assert.equal(bg2.getKeyAsBool("resources", "HasSongList", true), true, "bg2/gemrb.ini:114");
	// And one the two agree on: keying iwd does not change the banter flag (both 0, :144 in both).
	assert.equal(iwd.getKeyAsBool("resources", "RandomBanterDialogs", true), false);
	assert.equal(bg2.getKeyAsBool("resources", "RandomBanterDialogs", true), false);
});

test("a classic IWD game mounts its own pack plus the shared one", async () => {
	const { resourceManager: rm } = await createGameSources(emptyFilesystem(), { gameType: "iwd" });
	const sources = rm.searchPath
		.filter((source) => /Unhardcoded|Override/u.test(source.getDescription()))
		.map((source) => [source.getDescription(), source.path]);
	assert.deepEqual(sources, [
		// OVR-HOW-1 (wave 22) keyed IWD's high-priority set too: three files, identical to how's.
		["GemRB Override", "override/iwd"],
		["shared GemRB Override", "override/shared"],
		["GemRB Unhardcoded data", "unhardcoded/iwd"],
		["shared GemRB Unhardcoded data", "unhardcoded/shared"],
	]);
	// A table only IWD's pack has (upstream `unhardcoded/iwd/racethac.2da`) and one only the
	// shared pack has (`aligns.2da`): both resolve, and bg2's own file does not.
	assert.equal(rm.exists("racethac", extToType("2da"), true), true, "iwd-only table resolves");
	assert.equal(rm.exists("aligns", extToType("2da"), true), true, "shared table still resolves");
	assert.equal(rm.exists("comet", extToType("pro"), true), false, "bg2-only file is not mounted");
});

test("the IWD:EE composition matches the 0.9.6 pack and profile corrections", () => {
	// Recorded before `iwd` was keyed (wave 19 baseline); the composition reads UNHARDCODED_IWD
	// directly (data/unhardcoded/iwdee.js), so the map change must not move a single byte.
	// Since BGEE-EQUIP-1 it has one more row in gemact.ids: `499 EquipWeapon()`, 18 bytes.
	// IWDMODAL-1 rewrites three modal.2da rows with IWD:EE messages and single spaces (-114 bytes).
	// IWDEE-LOAD-1 took BG1:EE's guils.chu (230 bytes); GTRBPCAP-1 replaces it with the port's
	// own window made of IWD:EE's art (190 bytes), so the pack is 40 bytes smaller.
	assert.deepEqual(packDigest(UNHARDCODED_IWDEE), {
		files: 430,
		bytes: 441443,
		digest: "7190bf15463bc1d1d5544dbfa56a93b6a760619e2ddf9436bf31a60042203a5d",
	});
	assert.equal(UNHARDCODED_BY_TYPE.iwdee, UNHARDCODED_IWDEE, "iwdee still mounts its own pack");
});

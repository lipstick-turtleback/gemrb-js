// SPDX-License-Identifier: GPL-2.0-or-later
// Real BG2:EE check for the AddGameOverrides home arm (Interface.cpp:208–283): the profile
// folder name comes from the install's own engine.lua (:232–242), and the five home sources
// mount under <UserProfilePath>/<engine_name> ahead of the game ones (:353–354). Local data
// only, so this runs with GRB_TEST_EE=1 and skips otherwise.

import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { ResourceManager } from "@gemrb-js/formats/core/ResourceManager.js";
import { setPlatformFilesystem } from "@gemrb-js/formats/core/System/VFS.js";
import { SClassID } from "@gemrb-js/formats/includes/SClassID.js";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import { addGameOverrides, readEngineName } from "../src/core/Interface.js";

const ENABLED = process.env.GRB_TEST_EE === "1";
const skip = ENABLED ? false : "set GRB_TEST_EE=1 to check against BG2:EE data";
const GAME = gameFolder("Baldur's Gate II Enhanced Edition/");

async function engineLuaText() {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const fs = new NodeFilesystem(GAME);
	if (!fs.existsSync("engine.lua")) return null;
	const file = fs.openSync("engine.lua");
	const bytes = file.readSync(0, file.size);
	file.close?.();
	return new TextDecoder("windows-1252", { fatal: false }).decode(bytes);
}

/** A profile folder holding the five home directories; Movies/Sounds need two entries. */
function makeProfile(root, name) {
	const base = join(root, name);
	for (const dir of ["Portraits", "Scripts", "Override"])
		mkdirSync(join(base, dir), { recursive: true });
	for (const dir of ["Movies", "Sounds"]) {
		mkdirSync(join(base, dir), { recursive: true });
		// ResourceManager.cpp:86–92 refuses a plain directory with fewer than two entries.
		writeFileSync(join(base, dir, "one"), "");
		writeFileSync(join(base, dir, "two"), "");
	}
	// Written before the mount: CachedDirectoryImporter scans once, at open (cacheDirectory),
	// exactly like upstream's PLUGIN_RESOURCE_CACHEDDIRECTORY.
	writeFileSync(join(base, "Override", "grbprof.bam"), "PROFILE-DROP-IN");
	return base;
}

const CONFIG = Object.freeze({
	GamePath: GAME,
	GameLanguagePath: "lang/en_US",
	GameMoviesPath: "movies",
	GamePortraitsPath: "portraits",
	GameSoundsPath: "sounds",
	GameScriptsPath: "scripts",
	GameOverridePath: "override",
});

test("the home arm mounts the five profile sources named by the install's engine.lua", {
	skip,
}, async (t) => {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const text = await engineLuaText();
	assert.ok(text, "the EE install carries an engine.lua (:226–229)");
	const profileName = readEngineName(text);
	assert.equal(
		profileName,
		"Baldur's Gate II - Enhanced Edition",
		"read from the real file (:232–242)",
	);

	const profileRoot = mkdtempSync(join(tmpdir(), "grb-uprofile-"));
	t.after(() => rmSync(profileRoot, { recursive: true, force: true }));
	const profileBase = makeProfile(profileRoot, profileName);

	const fs = new NodeFilesystem(GAME);
	setPlatformFilesystem(fs);
	const rm = new ResourceManager();
	const config = { ...CONFIG };
	const deps = {
		userProfilePath: profileRoot,
		engineLuaText: text,
		dirExists: (p) => fs.isDirectorySync(p),
		makeDirectory: (p) => fs.makeDirectorySync(p),
	};
	addGameOverrides(rm, config, true, deps);
	assert.equal(config.GameProfile, profileName, "config.GameProfile records the profile (:253)");
	assert.deepEqual(
		rm.searchPath.map((s) => s.getDescription()),
		["Movies", "Portraits", "Sounds", "Scripts", "Override"],
		"the home arm skips the i18n sources (:255–257, :269–271)",
	);
	for (const src of rm.searchPath) {
		assert.ok(
			src.path.startsWith(profileBase),
			`${src.getDescription()} mounts under the profile: ${src.path}`,
		);
	}

	// :353–354 — the home arm runs first, so its sources stay AHEAD of the game ones: a portrait
	// dropped in the profile folder wins over the install's own. The game arm mounts only the
	// directories this install actually has, so compare shape, not a fixed list.
	addGameOverrides(rm, config, false);
	const descriptions = rm.searchPath.map((s) => s.getDescription());
	assert.deepEqual(descriptions.slice(0, 5), [
		"Movies",
		"Portraits",
		"Sounds",
		"Scripts",
		"Override",
	]);
	assert.ok(
		descriptions.slice(5).length > 0 && descriptions.slice(5).includes("Movies"),
		`the game arm followed: ${descriptions.slice(5).join(", ")}`,
	);
	for (const src of rm.searchPath.slice(5)) {
		assert.ok(
			src.path.toLowerCase().startsWith(GAME.toLowerCase()),
			`${src.getDescription()} is a game source: ${src.path}`,
		);
	}
	assert.ok(
		rm.searchPath[0].path.toLowerCase().startsWith(profileRoot.toLowerCase()),
		"index 0 is the profile entry — it is searched before every game directory",
	);

	// The profile folder lives outside the install root, so a drop-in there must resolve, list
	// and open through the same seam as game files (VFS ResolveCase/DirectoryIterator).
	const stream = rm.getResourceStream("grbprof", SClassID.IE_BAM_CLASS_ID, true);
	assert.ok(stream, "a file created in the profile Override is found");
	assert.equal(new TextDecoder().decode(stream.read(stream.size)), "PROFILE-DROP-IN");
});

test("without a profile folder nothing mounts and GameProfile stays unset (:252)", {
	skip,
}, async (t) => {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const text = await engineLuaText();
	const profileRoot = mkdtempSync(join(tmpdir(), "grb-uprofile-empty-"));
	t.after(() => rmSync(profileRoot, { recursive: true, force: true }));
	const fs = new NodeFilesystem(GAME);
	setPlatformFilesystem(fs);
	const rm = new ResourceManager();
	const config = { ...CONFIG };
	addGameOverrides(rm, config, true, {
		userProfilePath: profileRoot,
		engineLuaText: text,
		dirExists: (p) => fs.isDirectorySync(p),
		makeDirectory: (p) => fs.makeDirectorySync(p),
	});
	assert.deepEqual(rm.searchPath, [], "no profile folder, no sources");
	assert.equal(config.GameProfile, undefined, "no profile folder → no profile name");
});

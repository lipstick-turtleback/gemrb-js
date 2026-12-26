// SPDX-License-Identifier: GPL-2.0-or-later
// Pins the ten-row mount order of docs/engine/mechanics/resources/resource-search.md
// ("Construct the search path") against the port's own builder:
//   initializeSearchPath (packages/engine/src/core/Interface.js, port of Interface.cpp:333–425)
//   with every seam supplied — vendored override/unhardcoded sets, the profile seams and a
//   synthetic chitin.key — must emit the sources in the page's order, and the same description
//   must appear twice (profile row 4, game row 5) at its two different paths.
// A real temp tree is used, so the plain-directory "one entry is refused" quirk
// (ResourceManager.cpp:86–92) is satisfied by giving every plain movies/sounds dir two files.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { NodeFilesystem } from "@gemrb-js/platform-node/filesystem";
import { initializeSearchPath } from "../../../packages/engine/src/core/Interface.js";
import { ResourceManager } from "../../../packages/engine/src/core/ResourceManager.js";
import {
	dirExists,
	makeDirectory,
	setPlatformFilesystem,
} from "../../../packages/engine/src/core/System/VFS.js";

const PROFILE = "Infinity Engine - Enhanced Edition";

/** KEY V1 with one BIF row; the merge/resource tables are not needed here. */
function keyBytes(bifName) {
	const nameAt = 36;
	const bytes = Buffer.alloc(nameAt + bifName.length + 1);
	bytes.write("KEY V1  ", 0, "latin1");
	bytes.writeUInt32LE(1, 8); // one BIF
	bytes.writeUInt32LE(0, 12); // no resources
	bytes.writeUInt32LE(24, 16); // BIF table
	bytes.writeUInt32LE(nameAt + bifName.length + 1, 20); // resource table (empty)
	bytes.writeUInt32LE(0, 24); // BifLen
	bytes.writeUInt32LE(nameAt, 28); // name offset
	bytes.writeUInt16LE(bifName.length + 1, 32); // name length, NUL included
	bytes.writeUInt16LE(0, 34); // BIFLocator
	bytes.write(bifName, nameAt, "latin1");
	return new Uint8Array(bytes);
}

/** Build the install tree the fixture needs and return its root plus a cleanup. */
function fixture({ dataData = false } = {}) {
	const root = fs.mkdtempSync(path.join(os.tmpdir(), "grb-mount-"));
	const dirs = [
		"cache",
		`profile/${PROFILE}/movies`,
		`profile/${PROFILE}/portraits`,
		`profile/${PROFILE}/sounds`,
		`profile/${PROFILE}/scripts`,
		`profile/${PROFILE}/override`,
		"data",
		"portraits",
		"scripts",
		"override",
		"movies",
		"sounds",
		"lang/en_US/movies",
		"lang/en_US/sounds",
		"fonts",
	];
	if (dataData) dirs.push("data/Data");
	for (const dir of dirs) fs.mkdirSync(path.join(root, dir), { recursive: true });
	const files = [
		"movies/a.bik",
		"movies/b.bik",
		"sounds/a.wav",
		"sounds/b.wav",
		"fonts/a.ttf",
		"fonts/b.ttf",
		"lang/en_US/movies/a.bik",
		"lang/en_US/movies/b.bik",
		"lang/en_US/sounds/a.wav",
		"lang/en_US/sounds/b.wav",
		`profile/${PROFILE}/movies/a.bik`,
		`profile/${PROFILE}/movies/b.bik`,
		`profile/${PROFILE}/sounds/a.wav`,
		`profile/${PROFILE}/sounds/b.wav`,
	];
	for (const file of files) fs.writeFileSync(path.join(root, file), "");
	fs.writeFileSync(path.join(root, "chitin.key"), keyBytes("data/foo.bif"));
	return root;
}

/** The vendored seams `initializeSearchPath` takes (Interface.cpp:347–401 dispatch). */
const vendored = (root) => ({
	gemrbOverride: { "x.2da": "a" },
	sharedOverride: { "y.2da": "b" },
	unhardcoded: { "z.2da": "c" },
	sharedUnhardcoded: { "w.2da": "d" },
	userProfilePath: path.join(root, "profile"),
	engineLuaText: "",
	dirExists,
	makeDirectory,
});

const config = (root) => ({
	GameType: "bg2",
	GamePath: root,
	GameDataPath: "data",
	GameLanguagePath: "lang/en_US",
	GameMoviesPath: "movies",
	GamePortraitsPath: "portraits",
	GameSoundsPath: "sounds",
	GameScriptsPath: "scripts",
	GameOverridePath: "override",
	CachePath: path.join(root, "cache"),
	CustomFontPath: path.join(root, "fonts"),
	ModPath: [],
	CD: [],
});

/** `description@tail` where tail is the mounted path relative to the fixture root. */
const describePath = (root) => (source) => {
	const where = source.path ?? source.filename ?? "";
	const tail = where.split(root).join("<root>").replace(/\\/g, "/");
	return `${source.getDescription()}@${tail}`;
};

test("the search path is mounted in the page's ten positions (Interface.cpp:333–425)", (t) => {
	const root = fixture();
	t.after(() => {
		setPlatformFilesystem(null);
		fs.rmSync(root, { recursive: true, force: true });
	});
	setPlatformFilesystem(new NodeFilesystem(root));
	const rm = new ResourceManager();
	assert.equal(initializeSearchPath(rm, config(root), vendored(root)), true);
	assert.deepEqual(rm.searchPath.map(describePath(root)), [
		"Cache@./Cache2", // 1 cache (CachePathImporter appends the "2" suffix)
		"GemRB Override@override/bg2", // 3 the game's own override set, above the game files
		"shared GemRB Override@override/shared",
		"Movies@<root>/profile/" + PROFILE + "/movies", // 4 user profile
		"Portraits@<root>/profile/" + PROFILE + "/portraits",
		"Sounds@<root>/profile/" + PROFILE + "/sounds",
		"Scripts@<root>/profile/" + PROFILE + "/scripts",
		"Override@<root>/profile/" + PROFILE + "/override",
		"Movies i18n@<root>/lang/en_US/movies", // 5 game installation, localized first
		"Movies@<root>/movies",
		"Portraits@<root>/portraits",
		"Sounds i18n@<root>/lang/en_US/sounds",
		"Sounds@<root>/sounds",
		"Scripts@<root>/scripts",
		"Override@<root>/override",
		"Data@<root>/data", // 6 GameDataPath
		"chitin.key@", // 8 the KEY is mounted after every directory source
		"GemRB Unhardcoded data@unhardcoded/bg2", // 9 behind the game files
		"shared GemRB Unhardcoded data@unhardcoded/shared",
		"CustomFonts@<root>/fonts", // 10 last, plain and therefore warned when empty
	]);
	// ModPath and CD are empty in this config: rows 2 and 7 add nothing, which is why no
	// "Mod paths" or "CD0/data" description appears above.
	assert.equal(
		rm.searchPath.some((s) => /Mod paths|CD\d/.test(s.getDescription())),
		false,
	);
});

test("the nested data/Data folder is an extra source only when it exists (Interface.cpp:355–357)", (t) => {
	const root = fixture({ dataData: true });
	t.after(() => {
		setPlatformFilesystem(null);
		fs.rmSync(root, { recursive: true, force: true });
	});
	setPlatformFilesystem(new NodeFilesystem(root));
	const rm = new ResourceManager();
	assert.equal(initializeSearchPath(rm, config(root), vendored(root)), true);
	const descriptions = rm.searchPath.map((s) => s.getDescription());
	const firstData = descriptions.indexOf("Data");
	assert.equal(descriptions[firstData + 1], "Data", "data/Data mounts right after data");
	assert.match(rm.searchPath[firstData + 1].path, /data[/\\]Data$/);
});

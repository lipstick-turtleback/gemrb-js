// The page for a web host: it carries every file the page asks for, and nothing else.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { SITE_FILES, siteOptions } from "./build-web.mjs";

const GAME = join(import.meta.dirname, "..", "apps", "game");
const read = (file) => readFileSync(join(GAME, file), "utf8");

test("the site holds what its page and styles refer to", () => {
	const refs = [
		...read("index.html").matchAll(/(?:href|src)="\.\/([^"]+)"/g),
		// a shared link shows this picture, and its address has to be a full one
		...read("index.html").matchAll(/og:image" content="https:\/\/[^/"]+\/([^"]+)"/g),
		...read("style.css").matchAll(/url\("\.\/([^"]+)"\)/g),
	].map((m) => m[1]);
	assert.ok(refs.length >= 4, "the references were found");
	assert.deepEqual(new Set(refs), new Set([...SITE_FILES.slice(1), "dist/main.js"]));
	for (const file of SITE_FILES) assert.ok(existsSync(join(GAME, file)), file);
});

test("the site's script is the game page alone, without the development reload", () => {
	const options = siteOptions("/out");
	assert.deepEqual(options.entryPoints, [join(GAME, "main.js")]);
	assert.equal(options.sourcemap, false);
	assert.equal(options.define.__GRB_DEV__, "false");
});

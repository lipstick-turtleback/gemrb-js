// r2192 — W17-S6-10: `GameCheck.HasMod` needs a `readTextFile` seam, and nothing in a real boot
// supplied one (only two test fixtures did), so mod detection always answered "no" and the
// widescreen branch of `GetWindowPack` (`GUICommon.py:44`) was unreachable in production.
// The engine's JS shape of Python's blocking `open()` is the platform filesystem's synchronous
// contract — `openSync`/`readSync`, the pair ResourceManager itself uses — so boot now wires
// `readTextFile` in the GUI-script facade, and the host asks the engine for the widescreen
// answer instead of computing it (`apps/game/main.js`).
// Oracle: GUIScripts/GameCheck.py:92–116, GUICommon.py:44.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { createLooseTextReader } from "../src/boot.js";
import { hasMod, hasTobEx, hasWideScreenMod } from "../src/GUIScripts/GameCheck.js";
import { SV } from "../src/plugins/GUIScript/GUIScript.js";

const source = (rel) => readFileSync(new URL(`../../../${rel}`, import.meta.url), "utf8");

/** A filesystem with the synchronous pair the engine reads through (game-sources.js). */
function fakeFs(files) {
	const opened = [];
	return {
		opened,
		openSync(path) {
			opened.push(path);
			const bytes = files[path];
			if (bytes === undefined) return null;
			return {
				size: bytes.length,
				readSync: (offset, length) => bytes.slice(offset, offset + length),
			};
		},
	};
}

const bytes = (text) => new TextEncoder().encode(text);

test("W17-S6-10: createLooseTextReader reads latin-1 through openSync/readSync", () => {
	const fs = fakeFs({ "/game/weidu.log": bytes("~WIDESCREEN/SETUP-WIDESCREEN.TP2~ #0 #0\n") });
	const read = createLooseTextReader(fs);
	assert.equal(read("/game/weidu.log"), "~WIDESCREEN/SETUP-WIDESCREEN.TP2~ #0 #0\n");
	assert.deepEqual(fs.opened, ["/game/weidu.log"]);

	// a missing file is the caller's "not present" answer, not an exception
	assert.equal(read("/game/missing.log"), null);
	assert.deepEqual(fs.opened.at(-1), "/game/missing.log");

	// a filesystem without the synchronous pair answers null too (rule 12, no throw)
	const asyncOnly = { async open() {} };
	assert.equal(createLooseTextReader(asyncOnly)("/game/weidu.log"), null);
	// …and so does a filesystem that throws from openSync
	const broken = {
		openSync() {
			throw new Error("EACCES");
		},
	};
	assert.equal(createLooseTextReader(broken)("/game/weidu.log"), null);
});

test("W17-S6-10: HasMod answers from weidu.log through the wired reader (GameCheck.py:92–116)", () => {
	const log = [
		"// Log of Currently Installed WeiDU Mods",
		"~TOBEX/TOBEX.TP2~ #0 #100 // TobEx: v28",
		"~WIDESCREEN/SETUP-WIDESCREEN.TP2~ #0 #0 // Widescreen Mod v3.06",
		"",
	].join("\n");
	const fs = fakeFs({ "/game/weidu.log": bytes(log) });
	const svc = {
		getSystemVariable: (index) => (index === SV.GamePath ? "/game" : index === SV.Width ? 1920 : 0),
		readTextFile: createLooseTextReader(fs),
	};
	assert.equal(hasWideScreenMod(svc), true, "~WIDESCREEN/ is installed");
	assert.equal(hasTobEx(svc), true, "~TOBEX/ is installed");
	assert.equal(hasMod(svc, "~NOTSUCHMOD/"), false);
	assert.equal(fs.opened[0], "/game/weidu.log", "SV_GAMEPATH + /weidu.log");

	// the "Uninstalled" marker negates the row (:106–109)
	const uninstalled = fakeFs({
		"/game/weidu.log": bytes("~WIDESCREEN/SETUP-WIDESCREEN.TP2~ #0 #0 [Uninstalled]\n"),
	});
	assert.equal(
		hasWideScreenMod({
			getSystemVariable: () => "/game",
			readTextFile: createLooseTextReader(uninstalled),
		}),
		false,
	);
});

test("W17-S6-10: a real boot wires readTextFile and the host asks the engine for the pack", () => {
	const boot = source("packages/engine/src/boot.js");
	assert.match(
		boot,
		/readTextFile: createLooseTextReader\(filesystem\)/,
		"the GUI-script facade supplies the seam in a production boot",
	);
	assert.match(boot, /export function createLooseTextReader\(filesystem\)/);
	// r2118 (WP28-1): the host no longer computes the pack at all — it asks the engine, whose own
	// law (`GUICommon.windowPack`) reads the wide-screen answer from the facade.
	const host = source("apps/game/main.js");
	assert.match(host, /const hudPack = eng\.getWindowPack\(\);/, "the host asks the engine");
	assert.match(
		source("packages/engine/src/GUIScripts/GUICommon.js"),
		/hasWideScreenMod: hasWideScreenMod\(svc\)/,
		"GUICommon.py:44 — the pack law asks GameCheck through the facade",
	);
});

// r1419 — rule-12: KEYImporter::Open's failure path now logs the full upstream
// ladder (KEYImporter.cpp:95–104): the escaped-space MESSAGE, "Cannot open
// Chitin.key" (owner KEYImporter) and the two GamePath hint ERRORs (owner
// "KeyImporter" — upstream's own capitalization, kept verbatim via an optional
// owner arg on the log seam).
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { setPlatformFilesystem } from "../src/core/System/VFS.js";
import { KEYImporter } from "../src/plugins/KEYImporter/KEYImporter.js";

function seamLog(lines) {
	return (level, msg, owner = "KEYImporter") => lines.push(`${level} [${owner}] ${msg}`);
}

test("r1419 KEYImporter open failure logs the full ladder with upstream owners (KEYImporter.cpp:95–104)", () => {
	setPlatformFilesystem({
		isDirectorySync: () => true,
		existsSync: () => false,
		listSync: () => [],
	});
	try {
		const lines = [];
		const ki = new KEYImporter(
			{ GamePath: "/game", GameDataPath: "/game/data", CD: [] },
			seamLog(lines),
		);
		assert.equal(ki.open("/game/chitin.key", "GamePath"), false);
		assert.deepEqual(lines, [
			"ERROR [KEYImporter] Cannot open Chitin.key",
			"ERROR [KeyImporter] This means you set the GamePath config variable incorrectly.",
			"ERROR [KeyImporter] It must point to the directory that holds a readable Chitin.key",
		]);
		// escaped space in the path adds the MESSAGE first (:95–98)
		const lines2 = [];
		const ki2 = new KEYImporter(
			{ GamePath: "/game", GameDataPath: "/game/data", CD: [] },
			seamLog(lines2),
		);
		assert.equal(ki2.open("/bad\\ path/chitin.key", "GamePath"), false);
		assert.deepEqual(
			lines2[0],
			[
				"MESSAGE [KEYImporter] Escaped space(s) detected in path!. Do not escape spaces in your GamePath!",
			][0],
		);
		assert.equal(lines2.length, 4);
	} finally {
		setPlatformFilesystem(null);
	}
});

// Every BG2:EE playlist entry resolves to a music file through the SoundMgr resource
// extensions (MUSImporter::PlayMusic → GetResourceHolder<SoundMgr>, MUSImporter.cpp:249–265;
// ACMReader.cpp:130–131 registers acm+wav, OGGReader.cpp:163 ogg). BG2:EE ships its music
// as .acm only — the earlier ogg/mp3/wav list resolved none of it.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";

const ENABLED = process.env.GRB_TEST_EE === "1";

test("BG2:EE playlists resolve every main-loop entry to a music file", {
	skip: !ENABLED && "set GRB_TEST_EE=1 to use local game data",
}, async () => {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { MUSIC_SOUND_EXTS } = await import("../src/boot.js");
	const root = gameFolder("Baldur's Gate II Enhanced Edition");
	const fs = new NodeFilesystem(decodeURIComponent(root));
	let resolved = 0;
	const missing = [];
	for (const f of fs.listSync("music")) {
		if (!/\.mus$/i.test(f)) continue;
		const fh = fs.openSync(`music/${f}`);
		const lines = new TextDecoder("latin1").decode(fh.readSync(0, fh.size)).split(/\r?\n/);
		const plName = lines[0].trim();
		const count = Number.parseInt(lines[1], 10);
		for (let i = 2; i < 2 + count; i++) {
			const name = (lines[i] ?? "").trim().split(/\s+/)[0];
			// SPC and IWD mx entries take other PlayMusic branches (:256–262)
			if (!name || /^(SPC|mx)/i.test(name)) continue;
			const fName = `${plName}/${plName}${name}`; // bg2 branch (:261–262)
			if (MUSIC_SOUND_EXTS.some((ext) => fs.existsSync(`music/${fName}.${ext}`))) resolved++;
			else missing.push(`${f}: ${fName}`);
		}
	}
	assert.deepEqual(missing, []);
	assert.ok(resolved > 400, `resolved ${resolved}`);
});

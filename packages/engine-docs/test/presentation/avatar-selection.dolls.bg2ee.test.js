// SPDX-License-Identifier: GPL-2.0-or-later
// DOLLART-1, GHAST-1 on the retail files: the figure of the inventory and the palette of every creature are those that
// the game's animation files name. Docs: packages/engine-docs/mechanics/presentation/avatar-selection.md, "Corrected rows".

import assert from "node:assert/strict";
import test from "node:test";
import { bootEngine } from "@gemrb-js/engine/boot.js";
import { SClassID } from "@gemrb-js/formats/includes/SClassID.js";
import { nodeCompression } from "@gemrb-js/platform-node/compression";
import { NodeFilesystem } from "@gemrb-js/platform-node/filesystem";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";

// BGEE-ART-1: one correction for both games
for (const game of ["Baldur's Gate II Enhanced Edition/", "Baldur's Gate Enhanced Edition/"])
	test(`${game} has an inventory figure for every race, sex, class and armor`, {
		skip: process.env.GRB_TEST_EE === "0" ? "the games are explicitly disabled" : false,
	}, async () => {
		const root = gameFolder(game);
		const { gameData } = await bootEngine({
			filesystem: new NodeFilesystem(root),
			compression: nodeCompression,
			config: { gamePath: root },
			getMilliseconds: () => 0,
		});
		const dolls = gameData.loadTable("pdolls");
		const figure = (row, armor) => dolls.queryField(row, `LEVEL${armor}`).toUpperCase();
		let compared = 0;
		for (let id = 0x5000; id < 0x6600; id++) {
			const name = id.toString(16).toUpperCase();
			if (!gameData.exists(name, SClassID.IE_INI_CLASS_ID, true)) continue;
			const stream = gameData.getResourceStream(name, SClassID.IE_INI_CLASS_ID, true);
			const text = Buffer.from(stream.read(stream.size)).toString("latin1");
			const own = text.match(/^\s*resref_paperdoll\s*=\s*(\w+)/im)?.[1].toUpperCase();
			if (!own) continue;
			const levels = Number(text.match(/^\s*armor_max_code\s*=\s*(\d+)/im)?.[1]);
			for (let armor = 1; armor <= levels; armor++) {
				assert.equal(figure(`0x${name}`, armor), `${own}${armor}INV`, name);
				assert.ok(
					gameData.exists(`${own}${armor}INV`, SClassID.IE_BAM_CLASS_ID, true),
					`${own}${armor}INV is in the game`,
				);
				compared++;
			}
		}
		assert.ok(compared > 280, `${compared} figures`);
	});

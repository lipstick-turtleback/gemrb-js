// SPDX-License-Identifier: GPL-2.0-or-later
/**
 * lighting.md §4 — the ARE weather words measured on the shipped install.
 *
 * Layout: the four probabilities are *words* at 0x4A–0x50, after the `AreaType` word at 0x48
 * (`AREImporter.cpp:288–299`, `MapEnv` is an `ieWord`); they land on `Map::Rain/Snow/Fog/
 * Lightning` (`AREImporter.cpp:1476–1479`). The wind word follows at `0x52`; `0x54` opens the
 * version-dependent block after the header (`AREImporter.cpp:320`). `Map::HasWeather` (`Map.cpp:3292–3298`) then needs the
 * `AT_WEATHER|AT_OUTDOOR` bits *and* the `Weather` dictionary entry, which is why the words
 * of a non-outdoor area are inert.
 *
 * Fixture: the BG2:EE base KEY (read-only). Skipped when the install is absent.
 */
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { nodeCompression } from "@gemrb-js/platform-node/compression";
import { NodeFilesystem } from "@gemrb-js/platform-node/filesystem";
import { AREA_TYPE } from "../../../packages/engine/src/plugins/AREImporter/AREFormat.js";
import { openBifArchive } from "../../../packages/engine/src/plugins/BIFImporter/BIFImporter.js";
import {
	parseChitinKey,
	splitLocator,
} from "../../../packages/engine/src/plugins/KEYImporter/KEYImporter.js";

describe("lighting.md §4 — the shipped weather census (BG2:EE base KEY)", {
	skip:
		!existsSync(
			fileURLToPath(
				new URL("../../../_blobs_/Baldur's Gate II Enhanced Edition/chitin.key", import.meta.url),
			),
		) && "install not present",
}, () => {
	const word = (b, o) => b[o] | (b[o + 1] << 8);

	async function census() {
		const dir = fileURLToPath(
			new URL("../../../_blobs_/Baldur's Gate II Enhanced Edition/", import.meta.url),
		);
		const fs = new NodeFilesystem(dir);
		const handle = await fs.open("chitin.key");
		const key = await parseChitinKey(handle);
		await handle.close();
		const byBif = new Map();
		for (const e of key.resources.values()) {
			if (e.type !== 0x03f2) continue; // IE_ARE_CLASS_ID (SClassID.js:16)
			const { bifIndex } = splitLocator(e.locator);
			if (!byBif.has(bifIndex)) byBif.set(bifIndex, []);
			byBif.get(bifIndex).push(e);
		}
		const rows = [];
		for (const [idx, list] of byBif) {
			const archive = await openBifArchive(await fs.open(key.bifs[idx].name), {
				lazy: true,
				compression: nodeCompression,
			});
			try {
				for (const e of list) {
					const b = await archive.getEntry(e.locator);
					rows.push({
						name: e.resRef,
						areaType: word(b, 0x48),
						rain: word(b, 0x4a),
						snow: word(b, 0x4c),
						fog: word(b, 0x4e),
						lightning: word(b, 0x50),
					});
				}
			} finally {
				await archive.close();
			}
		}
		return rows;
	}

	it("423 areas, 40 with a weather word, and the area that always rains", async () => {
		const rows = await census();
		assert.equal(rows.length, 423);
		const wet = rows.filter((r) => r.rain || r.snow || r.fog || r.lightning);
		assert.equal(wet.length, 40);
		const ar1607 = rows.find((r) => r.name === "AR1607");
		assert.deepEqual(
			[ar1607.areaType, ar1607.rain, ar1607.lightning],
			[5, 100, 20],
			"OUTDOOR|WEATHER, always rains, one-in-five lightning",
		);
		// the extended-night city areas carry weather words but never take a dusk tint
		const ar0300 = rows.find((r) => r.name === "AR0300");
		assert.equal(ar0300.areaType & AREA_TYPE.EXTENDED_NIGHT, AREA_TYPE.EXTENDED_NIGHT);
		assert.equal(ar0300.rain, 40);
	});

	it("43 areas pass the OUTDOOR|WEATHER gate; eight wet areas never roll", async () => {
		const rows = await census();
		const gate = (type) =>
			(type & (AREA_TYPE.OUTDOOR | AREA_TYPE.WEATHER)) === (AREA_TYPE.OUTDOOR | AREA_TYPE.WEATHER);
		assert.equal(rows.filter((r) => gate(r.areaType)).length, 43);
		const inert = rows
			.filter((r) => (r.rain || r.snow || r.fog || r.lightning) && !gate(r.areaType))
			.map((r) => r.name)
			.sort();
		assert.deepEqual(inert, [
			"AR0011",
			"AR0028",
			"AR0600",
			"AR0700",
			"AR1500",
			"AR2800",
			"OH4100",
			"OH5300",
		]);
	});
});

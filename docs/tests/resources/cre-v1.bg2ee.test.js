// SPDX-License-Identifier: GPL-2.0-or-later
// Installed-data pins for docs/engine/mechanics/resources/cre-v1.md: the
// whole stock BG2:EE CRE set, read through the real KEY/BIFF readers.
// It walks every record (no sampling) but holds one archive open at a time.
import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { NodeFilesystem } from "@gemrb-js/platform-node/filesystem";
import { SClassID } from "../../../packages/engine/src/includes/SClassID.js";
import { openBifArchive } from "../../../packages/engine/src/plugins/BIFImporter/BIFImporter.js";
import {
	parseCre,
	serializeCre,
} from "../../../packages/engine/src/plugins/CREImporter/CREImporter.js";
import {
	parseChitinKey,
	splitLocator,
} from "../../../packages/engine/src/plugins/KEYImporter/KEYImporter.js";

const HEADER_SIZE = 0x2d4; // the fixed block ends where the first section starts
const SECTIONS = [
	// [name, table offset, size per count unit]
	["known", 0x2a0, 12],
	["memorization", 0x2a8, 16],
	["memorized", 0x2b0, 12],
	["itemSlots", 0x2b8, 0], // fixed 80 bytes, no count
	["items", 0x2bc, 20],
	["effects", 0x2c4, 0],
];

/** Read the raw section table: non-empty sections, ascending, with extents. */
function sectionsOf(bytes) {
	const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	const stride = dv.getUint8(0x33) ? 264 : 48; // TotSCEFF picks the effect stride
	return SECTIONS.map(([name, table, unit]) => {
		const size =
			name === "itemSlots"
				? 80
				: name === "effects"
					? dv.getUint32(table + 4, true) * stride
					: dv.getUint32(table + 4, true) * unit;
		return { name, offset: dv.getUint32(table, true), size };
	})
		.filter((s) => s.size > 0)
		.sort((a, b) => a.offset - b.offset);
}

test("stock BG2:EE: every CRE V1.0 record lays its sections out contiguously and round-trips", {
	skip: process.env.GRB_TEST_EE === "0" ? "BG2:EE explicitly disabled" : false,
}, async () => {
	const fs = new NodeFilesystem(
		fileURLToPath(new URL("../../../_blobs_/Baldur's Gate II Enhanced Edition/", import.meta.url)),
	);
	const opened = await fs.open("chitin.key");
	const key = await parseChitinKey(opened).finally(() => opened.close());
	const groups = new Map();
	for (const entry of key.resources.values()) {
		if (entry.type !== SClassID.IE_CRE_CLASS_ID) continue;
		const { bifIndex } = splitLocator(entry.locator);
		if (!groups.has(bifIndex)) groups.set(bifIndex, []);
		groups.get(bifIndex).push(entry);
	}

	const seen = { files: 0, exact: 0, spaceOnly: 0, v11: 0, otherSignature: 0 };
	const layouts = new Map();
	const rewritten = [];
	for (const [index, entries] of groups) {
		const archive = await openBifArchive(await fs.open(key.bifs[index].name), { lazy: true });
		try {
			for (const { resRef, locator } of entries) {
				const bytes = await archive.getEntry(locator);
				seen.files++;
				if (String.fromCharCode(...bytes.subarray(0, 8)) !== "CRE V1.0") {
					seen.otherSignature++;
					continue;
				}
				const cre = parseCre({ name: resRef, bytes });
				if (cre.totSceff) seen.v11++;
				const layout = cre.layout.join(",");
				layouts.set(layout, (layouts.get(layout) ?? 0) + 1);
				// §1 layout law, computed from the file's own table (not from the decoder):
				const sections = sectionsOf(bytes);
				assert.equal(sections[0]?.offset, HEADER_SIZE, `${resRef}: sections start at 0x2d4`);
				for (let i = 0; i + 1 < sections.length; i++) {
					assert.equal(
						sections[i].offset + sections[i].size,
						sections[i + 1].offset,
						`${resRef}: ${sections[i].name} ends where ${sections[i + 1].name} starts`,
					);
				}
				const last = sections[sections.length - 1];
				assert.equal(last.offset + last.size, bytes.length, `${resRef}: last section ends at EOF`);
				const out = serializeCre(cre);
				if (out.length === bytes.length && out.every((b, i) => b === bytes[i])) {
					seen.exact++;
					continue;
				}
				// The one legal difference: ReadResRef's rtrim (DataStream.h:142) drops spaces
				// inside a fixed-size field, so they re-encode as NUL.
				let spaceOnly = out.length === bytes.length;
				for (let i = 0; spaceOnly && i < bytes.length; i++) {
					if (out[i] !== bytes[i] && !(bytes[i] === 0x20 && out[i] === 0x00)) spaceOnly = false;
				}
				assert.ok(spaceOnly, `${resRef}: round-trip changed more than a trimmed space`);
				seen.spaceOnly++;
				rewritten.push(resRef);
			}
		} finally {
			await archive.close();
		}
	}

	assert.deepEqual(seen, {
		files: 4735,
		exact: 4733,
		spaceOnly: 2,
		v11: 4716,
		otherSignature: 0,
	});
	// The two records whose space-padded string fields lose that padding.
	assert.deepEqual(rewritten.sort(), ["GNOLLSU", "PPSHAD01"]);
	// Every file's section order is one of these; the majority puts effects before items.
	assert.deepEqual(
		[...layouts].sort((a, b) => b[1] - a[1]),
		[
			["known,memorization,memorized,effects,items,itemSlots", 4123],
			["known,memorization,memorized,items,effects,itemSlots", 607],
			["known,memorization,effects,items,itemSlots,memorized", 3],
			["known,memorization,effects,memorized,items,itemSlots", 2],
		],
	);
});

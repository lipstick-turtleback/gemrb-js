// SPDX-License-Identifier: GPL-2.0-or-later
// The SPL → projectile-index law of docs/engine/mechanics/magic/projectiles.md §2, on stock
// BG2:EE: "SPLImporter maps raw 0 and 1 both to index 0" (raw N → N-1, raw 0 stays 0), so a
// header with ProjectileAnimation 0 flies the default invisible projectile. The expectation is
// derived from the raw word in the file, not from the parser's own output.
import assert from "node:assert/strict";
import test from "node:test";
import {
	importSpell,
	parseSpl,
	SPL_EXT_HEADER_SIZE,
} from "../../../packages/engine/src/plugins/SPLImporter/SPLImporter.js";
import { indexedBG2EE } from "../indexed-bg2ee.js";

test("stock BG2:EE: every ext header's projectile index is raw-1, and raw 0/1 both give 0 (§2)", {
	skip: process.env.GRB_TEST_EE === "0" ? "BG2:EE explicitly disabled" : false,
}, async () => {
	const counts = { files: 0, headers: 0, rawZero: 0, rawOne: 0, moved: 0 };
	let sawRawZero = false;
	let sawRawOne = false;
	for await (const file of indexedBG2EE((e) => e.type === 0x3ee)) {
		const parsed = parseSpl(file);
		const spell = importSpell(parsed); // the engine shape: SPLExtHeader.ProjectileAnimation
		const view = new DataView(file.bytes.buffer, file.bytes.byteOffset, file.bytes.byteLength);
		counts.files++;
		assert.equal(spell.ext_headers.length, parsed.extHeaderCount, file.name);
		for (let i = 0; i < spell.ext_headers.length; i++) {
			// ProjectileAnimation is the u16 at +38 of the 0x28-byte ext header
			// (GetExtHeader, SPLImporter.cpp:207–212; SPL_EXT_HEADER_SIZE = 0x28).
			const raw = view.getUint16(parsed.extHeaderOffset + i * SPL_EXT_HEADER_SIZE + 38, true);
			const header = spell.ext_headers[i];
			const want = raw === 0 ? 0 : raw - 1;
			assert.equal(header.ProjectileAnimation, want, `${file.name} header ${i} raw ${raw}`);
			counts.headers++;
			if (raw === 0) {
				counts.rawZero++;
				sawRawZero = true;
				assert.equal(header.ProjectileAnimation, 0, `${file.name}: raw 0 stays index 0`);
			}
			if (raw === 1) {
				counts.rawOne++;
				sawRawOne = true;
				assert.equal(header.ProjectileAnimation, 0, `${file.name}: raw 1 is index 0 too`);
			}
			if (raw > 1) {
				counts.moved++;
				assert.ok(header.ProjectileAnimation < raw, "the index always moves down");
			}
		}
	}
	assert.equal(counts.files, 1648, "the retail install's SPL count");
	assert.equal(counts.headers, 4184, "its extended-ability headers");
	assert.ok(sawRawZero, "real data uses raw 0 (the default projectile)");
	assert.ok(sawRawOne, "real data uses raw 1, which collapses onto index 0");
	assert.equal(counts.rawZero + counts.rawOne + counts.moved, counts.headers);
});

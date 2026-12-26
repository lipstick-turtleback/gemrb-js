// SPDX-License-Identifier: GPL-2.0-or-later
// r2208 — the PVRZ page name must keep the night marker (R20-CO-01, audit:
// docs/engine/archive/audits/audit-review-2026-12-08.md §3).
//
// TISImporter.cpp:110–121 builds the page resref from "the first character of the TIS filename,
// the four digits of the area code, the optional 'N' from night tilesets, this page value as a
// zero-padded two digits number" — and then formats it with `{}{:.4}{:02d}`, whose precision
// truncates the five-character night suffix ("0300N" → "0300"). The BG2:EE install ships BOTH
// families (`A030000…` and `A0300N00…`), so the truncation makes every outdoor night tileset read
// the day page: on AR0300N that was 5 229 of 5 324 tiles decoded from the wrong image and 95 asking
// for a region outside it (grb-tmp/review20/coord/probe-night-pages.mjs).
//
// The port keeps the 'N' (recorded deviation, decisions.md r2208) and falls back to the day page —
// upstream's literal result — only when the install has no night page, logging the fallback.

import assert from "node:assert/strict";
import test from "node:test";
import { parseTis } from "@gemrb-js/formats/plugins/TISImporter/TISImporter.js";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import { resolveTilesetPages } from "../src/core/Resources/tilesets.js";

/** A headerless EE tileset (12-byte {page,x,y} refs) naming `pages` in order. */
function makePvrTis(name, refs) {
	const bytes = new Uint8Array(refs.length * 12);
	const dv = new DataView(bytes.buffer);
	refs.forEach((ref, i) => {
		dv.setUint32(i * 12, ref.page, true);
		dv.setInt32(i * 12 + 4, ref.x, true);
		dv.setInt32(i * 12 + 8, ref.y, true);
	});
	return parseTis({ name, bytes, hasFeature: () => true });
}

test("a night tileset's page name keeps the 'N' (TISImporter.cpp:112–115)", () => {
	const day = makePvrTis("AR0300.TIS", [{ page: 21, x: 0, y: 0 }]);
	const night = makePvrTis("AR0300N.TIS", [{ page: 21, x: 0, y: 0 }]);
	assert.equal(day.pvrzName(21), "A030021");
	assert.equal(night.pvrzName(21), "A0300N21");
	// The day page is still reachable for the fallback, and only the night tileset has one.
	assert.equal(night.pvrzDayName(21), "A030021");
	assert.equal(day.nightSuffix(), "");
	assert.equal(night.nightSuffix(), "N");
});

test("an ordinary tileset (no night marker) is unaffected", () => {
	const tis = makePvrTis("AR0602.TIS", [{ page: 3, x: 0, y: 0 }]);
	assert.equal(tis.pvrzName(3), "A060203");
	assert.equal(tis.pvrzDayName(3), "A060203");
});

test("pages resolve through the night name when the install ships it", () => {
	const tis = makePvrTis("AR0300N.TIS", [{ page: 21, x: 0, y: 0 }]);
	const asked = [];
	resolveTilesetPages(tis, {
		name: "AR0300N.TIS",
		getPage: (pageName) => {
			asked.push(pageName);
			return pageName === "A0300N21" ? new Uint8Array(minimalPvrz(256, 1024)) : null;
		},
		logger: { once() {}, warning() {} },
	});
	assert.deepEqual(asked, ["A0300N21"]);
	assert.ok(tis.pvrPages.get(21)?.width === 256);
});

test("a missing night page falls back to the day page and says so (rule 12)", () => {
	const tis = makePvrTis("AR0300N.TIS", [{ page: 21, x: 0, y: 0 }]);
	const asked = [];
	const logged = [];
	resolveTilesetPages(tis, {
		name: "AR0300N.TIS",
		getPage: (pageName) => {
			asked.push(pageName);
			// The night page is absent from this install; the day page exists.
			return pageName === "A030021" ? new Uint8Array(minimalPvrz(1024, 1024)) : null;
		},
		logger: {
			once(key, level, owner, message) {
				logged.push({ key, level, owner, message });
			},
		},
	});
	assert.deepEqual(asked, ["A0300N21", "A030021"]);
	assert.equal(tis.pvrPages.get(21)?.width, 1024);
	const fallback = logged.find((line) => line.key === "tis-pvrz-night-fallback:A0300N21");
	assert.ok(fallback, "the day-page fallback must be logged (rule 12)");
	assert.match(String(fallback.message), /night tileset/);
});

test("the real BG2:EE install keeps every night tile inside its own page", {
	skip: process.env.GRB_TEST_EE !== "1" && "set GRB_TEST_EE=1 to check against BG2:EE data",
}, async () => {
	const { bootEngine } = await import("../src/index.js");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { TYPE_BY_EXT } = await import("@gemrb-js/formats/core/Resources/resource-types.js");
	const { parsePvrz } = await import("@gemrb-js/formats/plugins/PVRZImporter/PVRZImporter.js");
	// fileURLToPath, not `URL.pathname`: the install directory has spaces, and a percent-encoded
	// path would make every resource lookup miss (the fonts load first and fail loudly).
	const { fileURLToPath } = await import("node:url");
	const GAME = gameFolder("Baldur's Gate II Enhanced Edition/");
	const quiet = { warning() {}, debug() {}, message() {}, error() {}, getLevel: () => 0 };
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(GAME),
		compression: nodeCompression,
		config: { gamePath: GAME },
		logger: quiet,
		getMilliseconds: () => 0,
	});
	const bytes = await eng.scheduler.getBytes("AR0300N.TIS", TYPE_BY_EXT.tis);
	assert.ok(bytes, "AR0300N.TIS is part of the retail install");
	const tis = parseTis({ name: "AR0300N.TIS", bytes, hasFeature: () => true });
	for (const page of tis.pvrPageList()) {
		if (page > 0xffff) continue;
		const raw = await eng.scheduler.getBytes(tis.pvrzName(page), TYPE_BY_EXT.pvrz);
		assert.ok(raw, `night page ${tis.pvrzName(page)} must exist (the install ships A0300N00…)`);
		tis.pvrPages.set(page, parsePvrz(raw, { compression: nodeCompression }));
	}
	let refused = 0;
	for (let i = 0; i < tis.tileCount; i++) {
		try {
			tis.decodeTile(i);
		} catch {
			refused++;
		}
	}
	// Measured 95 refusals with the truncated (upstream-literal) name; 0 with the marker kept.
	assert.equal(refused, 0);
	eng.cache?.dispose?.();
});

/** A minimal little-endian PVRZ v3 header with a DXT1 payload, as pvrz.test.js builds it. */
function minimalPvrz(width, height) {
	const blocks = Math.ceil(width / 4) * Math.ceil(height / 4) * 8;
	const out = new Uint8Array(52 + blocks);
	const dv = new DataView(out.buffer);
	dv.setUint32(0, 0x03525650, true); // PVRv3 LE signature
	dv.setUint32(4, 0, true); // flags
	dv.setUint32(8, 7, true); // rawFormat lo: DXT1
	dv.setUint32(12, 0, true); // rawFormat hi
	dv.setUint32(16, 0, true); // colour space
	dv.setUint32(20, 0, true); // channel type
	dv.setInt32(24, height, true); // h before w
	dv.setInt32(28, width, true);
	dv.setUint32(32, 1, true); // depth
	dv.setUint32(36, 1, true); // faces
	dv.setUint32(40, 1, true); // surfaces
	dv.setUint32(44, 1, true); // mipmaps
	dv.setUint32(48, 0, true); // metaDataSize
	return out;
}

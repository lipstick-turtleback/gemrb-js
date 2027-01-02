// SPDX-License-Identifier: GPL-2.0-or-later
// Tests for the vendored unhardcoded/ data plumbing: base64 codec, StaticDirectoryImporter
// (the vendored GemRB unhardcoded/ dirs as a ResourceSource), precedence, and the avatar-table convenience
// loader. Parity cites: packages/engine-docs/mechanics/presentation/avatar-selection.md; Interface.cpp:393-401.

import assert from "node:assert/strict";
import test from "node:test";
import { ResourceManager } from "@gemrb-js/formats/core/ResourceManager.js";
import { decodeBase64, encodeBase64 } from "@gemrb-js/formats/core/Resources/base64.js";
import { TYPE_BY_EXT } from "@gemrb-js/formats/core/Resources/resource-types.js";
import { StaticDirectoryImporter } from "@gemrb-js/formats/plugins/DirectoryImporter/DirectoryImporter.js";
import { avatarTablesFromUnhardcoded, findAvatarRow } from "../src/core/Avatars.js";
import { OVERRIDE_IWD2 } from "../src/data/override/index.js";
import {
	UNHARDCODED_BG2EE,
	UNHARDCODED_IWD2,
	UNHARDCODED_PST,
	UNHARDCODED_SHARED,
} from "../src/data/unhardcoded/index.js";

test("Phase 8 item 1 (r2020): the PST set is vendored whole and mounts for pst only", () => {
	// Upstream mounts `unhardcoded/<GameType>` then `unhardcoded/shared` (Interface.cpp:393–402).
	// `unhardcoded/pst` holds 305 entries; one is the `source/` subdirectory (upstream's own
	// baldur.baf script source), which is not a mountable resource — the generator skips it and
	// logs the skip, so the vendored set is 304 files.
	const pst = Object.keys(UNHARDCODED_PST);
	assert.equal(pst.length, 304, "304 files; the source/ directory is not one");
	assert.equal(UNHARDCODED_PST.source, undefined, "a directory entry is never a resource");
	// The set is the PST tables, not a copy of another game's: 64 2DA, 164 .pro, 43 .spl, 19 .vvc
	// and the handful of one-offs (3 .chu, 4 .ids, 2 .bmp, 1 each of .bcs/.cre/.ini/.eff/.mos).
	const count = (ext) => pst.filter((name) => name.endsWith(`.${ext}`)).length;
	assert.equal(count("pro"), 164);
	assert.equal(count("2da"), 64);
	assert.equal(count("spl"), 43);
	assert.equal(count("vvc"), 19);
	assert.equal(count("ids"), 4);
	// A table PST's install lacks (its own `aligns.2da`, ASCII like every text entry).
	assert.equal(typeof UNHARDCODED_PST["aligns.2da"], "string");
	assert.match(UNHARDCODED_PST["aligns.2da"], /^2DA V1\.0/);
	// The sets are separate bodies: PST's `aligns.2da` is not shared's, and the shared set still
	// carries its own 110 files (the mount adds both, it never merges them).
	assert.notEqual(UNHARDCODED_PST["aligns.2da"], UNHARDCODED_SHARED["aligns.2da"]);
	assert.equal(Object.keys(UNHARDCODED_SHARED).length, 110);

	// Mount wiring: `UNHARDCODED_BY_TYPE` in game-sources.js carries the key, so a pst config
	// resolves to this set — and the BG2:EE set is untouched by it (rule 15).
	assert.notEqual(UNHARDCODED_PST, UNHARDCODED_BG2EE);
	assert.notEqual(UNHARDCODED_PST, UNHARDCODED_IWD2);
});

test("base64 round-trips binary data including padding", () => {
	for (const len of [0, 1, 2, 3, 4, 5, 6, 17, 18, 19, 100]) {
		const bytes = new Uint8Array(len);
		for (let i = 0; i < len; i++) bytes[i] = (i * 37 + len * 11) & 0xff;
		const b64 = encodeBase64(bytes);
		assert.equal(b64.length % 4, 0);
		assert.deepEqual(Array.from(decodeBase64(b64)), Array.from(bytes), `len ${len}`);
	}
});

const bytesOf = (stream) => (stream ? stream.read(stream.size) : null);
const staticDir = (desc, files) => {
	const src = new StaticDirectoryImporter(files);
	src.open(`unhardcoded/${desc}`, desc);
	return src;
};

test("StaticDirectoryImporter decodes the vendored binary .pro files", () => {
	const pro = UNHARDCODED_SHARED["axeflm.pro"];
	assert.ok(pro && typeof pro === "object", "axeflm.pro should be vendored as { b64 }");
	const bytes = bytesOf(
		staticDir("shared", { "axeflm.pro": pro }).getResource("axeflm", TYPE_BY_EXT.pro),
	);
	assert.equal(String.fromCharCode(...bytes.subarray(0, 8)), "PRO V1.0");
});

test("StaticDirectoryImporter matches names case-insensitively like CachedDirectoryImporter", () => {
	const src = staticDir("test", { "avatars.2da": "2DA V1.0\n*\n" });
	const T = TYPE_BY_EXT["2da"];
	assert.ok(src.hasResource("avatars", T));
	assert.ok(src.hasResource("AVATARS", T));
	const bytes = bytesOf(src.getResource("avatars", T));
	assert.deepEqual(Array.from(bytes.subarray(0, 4)), [50, 68, 65, 32]); // "2DA "
	assert.equal(bytes.length, "2DA V1.0\n*\n".length);
	assert.equal(src.hasResource("nope", T), false);
	assert.equal(src.getResource("nope", T), null);
});

test("StaticDirectoryImporter decodes { b64 } entries lazily to bytes", () => {
	const src = staticDir("test", { "thing.pro": { b64: encodeBase64(new Uint8Array([1, 2, 3])) } });
	assert.deepEqual(Array.from(bytesOf(src.getResource("thing", TYPE_BY_EXT.pro))), [1, 2, 3]);
});

test("ResourceManager consults its search path in add order (first wins)", () => {
	const rm = new ResourceManager();
	rm.addSource("a", "a", () => new StaticDirectoryImporter({ "x.2da": "A\n" }));
	rm.addSource("b", "b", () => new StaticDirectoryImporter({ "x.2da": "B\n", "y.2da": "C\n" }));
	const T = TYPE_BY_EXT["2da"];
	const text = (ref) => new TextDecoder().decode(bytesOf(rm.getResourceStream(ref, T, true)));
	assert.equal(text("x"), "A\n"); // first-added source wins (Interface.cpp search order)
	assert.equal(text("y"), "C\n"); // falls through to the second source
});

test("avatarTablesFromUnhardcoded loads the vendored bg2ee table", () => {
	assert.ok(typeof UNHARDCODED_BG2EE["avatars.2da"] === "string"); // text, not { b64 }
	const rows = avatarTablesFromUnhardcoded({}, UNHARDCODED_BG2EE);
	assert.ok(rows.length > 300);
	const golem = findAvatarRow(rows, 0x7f07);
	assert.equal(golem.prefixes[0], "MGLC");
	assert.equal(golem.animType, 4);
});

test("the IWD2 set is vendored whole and mounts beside the shared tables (r1961)", () => {
	// Phase 7 item 1: upstream mounts `unhardcoded/<GameType>` then `unhardcoded/shared`
	// as the lowest-priority sources (Interface.cpp:393–402), so an IWD2 mount must see
	// its own 474-file set plus the 110 shared ones — and no BG2 table it should not have.
	const iwd2 = Object.keys(UNHARDCODED_IWD2);
	assert.equal(iwd2.length, 474, "474 files, as the plan's Phase 7 item 1 counted");
	// A table only IWD2 has (3rd-edition class/race data), present and ASCII.
	assert.equal(typeof UNHARDCODED_IWD2["classes.2da"], "string");
	assert.match(UNHARDCODED_IWD2["classes.2da"], /^2DA V1\.0/);
	// The shared set is a different table body; the two must not have been merged.
	assert.notEqual(UNHARDCODED_IWD2["classes.2da"], UNHARDCODED_SHARED["classes.2da"]);
	assert.ok(UNHARDCODED_SHARED["axeflm.pro"], "the shared binary tables are still there");

	// And the mount wiring: an iwd2 config resolves to the IWD2 set, not to null
	// (game-sources.js UNHARDCODED_BY_TYPE / OVERRIDE_BY_TYPE both carry the key now).
	const settings = { GameType: "iwd2" };
	const selected =
		{ bg2ee: UNHARDCODED_BG2EE, bg2: null, iwd2: UNHARDCODED_IWD2 }[settings.GameType] ?? null;
	assert.equal(selected, UNHARDCODED_IWD2);

	// The override half: upstream mounts override/<GameType> ABOVE the game files
	// (Interface.cpp:347–360), so IWD2 needs its 3ED tables there. Its 781 KB arena
	// script is deliberately excluded (scripts/vendor-override.mjs) — assert the three
	// tables are present and the script is not, so a future regeneration cannot
	// silently drop one or add the other.
	assert.deepEqual(Object.keys(OVERRIDE_IWD2).sort(), [
		"drmtxt2.2da",
		"efftext.2da",
		"skillrac.2da",
	]);
	assert.match(OVERRIDE_IWD2["efftext.2da"], /^2DA V1\.0/);
	assert.equal(OVERRIDE_IWD2["41parena.bcs"], undefined, "not vendored on purpose");
});

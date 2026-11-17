// SPDX-License-Identifier: GPL-2.0-or-later
// Tests for the vendored unhardcoded/ data plumbing: base64 codec, StaticSource
// (ResourceScheduler source), precedence, and the avatar-table convenience
// loader. Parity cites: docs/engine/specs/avatar-animation.md; Interface.cpp:393-401.

import assert from "node:assert/strict";
import test from "node:test";
import { avatarTablesFromUnhardcoded, findAvatarRow } from "../../engine/src/core/Avatars.js";
import { decodeBase64, encodeBase64 } from "../../engine/src/core/Resources/base64.js";
import { TYPE_BY_EXT } from "../../engine/src/core/Resources/resource-types.js";
import { ResourceScheduler } from "../../engine/src/core/Resources/scheduler.js";
import { StaticSource } from "../../engine/src/core/Resources/unhardcoded-source.js";
import { UNHARDCODED_BG2EE, UNHARDCODED_SHARED } from "../../engine/src/data/unhardcoded/index.js";

test("base64 round-trips binary data including padding", () => {
	for (const len of [0, 1, 2, 3, 4, 5, 6, 17, 18, 19, 100]) {
		const bytes = new Uint8Array(len);
		for (let i = 0; i < len; i++) bytes[i] = (i * 37 + len * 11) & 0xff;
		const b64 = encodeBase64(bytes);
		assert.equal(b64.length % 4, 0);
		assert.deepEqual(Array.from(decodeBase64(b64)), Array.from(bytes), `len ${len}`);
	}
});

test("StaticSource decodes the vendored binary .pro files", async () => {
	const pro = UNHARDCODED_SHARED["axeflm.pro"];
	assert.ok(pro && typeof pro === "object", "axeflm.pro should be vendored as { b64 }");
	const src = new StaticSource("shared", { "axeflm.pro": pro });
	const bytes = await src.getBytes("axeflm", TYPE_BY_EXT.pro);
	const sig = String.fromCharCode(...bytes.subarray(0, 8));
	assert.equal(sig, "PRO V1.0");
});

test("StaticSource indexes text files with the same keys as directory sources", async () => {
	const src = new StaticSource("test", { "avatars.2da": "2DA V1.0\n*\n" });
	const T = TYPE_BY_EXT["2da"];
	assert.ok(await src.has("avatars", T));
	assert.ok(await src.has("AVATARS", T)); // keys are uppercase
	const bytes = await src.getBytes("avatars", T);
	assert.deepEqual(Array.from(bytes.subarray(0, 4)), [50, 68, 65, 32]); // "2DA "
	assert.equal(bytes.length, "2DA V1.0\n*\n".length);
	assert.equal(await src.has("nope", T), false);
	assert.equal(await src.getBytes("nope", T), null);
});

test("StaticSource decodes { b64 } entries lazily to bytes", async () => {
	const src = new StaticSource("test", {
		"thing.pro": { b64: encodeBase64(new Uint8Array([1, 2, 3])) },
	});
	const bytes = await src.getBytes("thing", TYPE_BY_EXT.pro);
	assert.deepEqual(Array.from(bytes), [1, 2, 3]);
});

test("ResourceScheduler consults sources in add order (first wins)", async () => {
	const a = new StaticSource("a", { "x.2da": "A\n" });
	const b = new StaticSource("b", { "x.2da": "B\n", "y.2da": "C\n" });
	const s = new ResourceScheduler();
	s.addSource(a);
	s.addSource(b);
	const T = TYPE_BY_EXT["2da"];
	const text = new TextDecoder().decode(await s.getBytes("x", T));
	assert.equal(text, "A\n"); // first-added source wins (Interface.cpp search order)
	const y = new TextDecoder().decode(await s.getBytes("y", T));
	assert.equal(y, "C\n"); // falls through to the second source
});

test("avatarTablesFromUnhardcoded loads the vendored bg2ee table", () => {
	assert.ok(typeof UNHARDCODED_BG2EE["avatars.2da"] === "string"); // text, not { b64 }
	const rows = avatarTablesFromUnhardcoded();
	assert.ok(rows.length > 300);
	const golem = findAvatarRow(rows, 0x7f07);
	assert.equal(golem.prefixes[0], "MGLC");
	assert.equal(golem.animType, 4);
});

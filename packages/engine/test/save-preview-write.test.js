// SPDX-License-Identifier: GPL-2.0-or-later
// A save's preview file exists even when there is no picture to put in it (SAVEBMP-1).
//
// `DoSaveGame` creates `<GameName>.bmp` with `outfile.Create(...)` and then calls
// `im->PutImage(&outfile, std::move(preview))`, which returns before writing the header when the
// sprite is null (SaveGameIterator.cpp:444–447; BMPWriter/BMPWriter.cpp:17). The result is a
// **zero-byte** preview, and `IsSaveGame` requires exactly that file to exist before it will list
// the slot (`SaveGameIterator.cpp:236`), so the empty file must stay: skipping the create hides the
// save from the load screen. A headless save (no video driver, hence no screenshot) is the case
// that reaches this, which is how an IWD:EE debug save came to carry `BALDUR.bmp` at 0 bytes —
// faithful, and now logged.

import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { setPlatformFilesystem } from "@gemrb-js/formats/core/System/VFS.js";
import { BMPWriter } from "@gemrb-js/formats/plugins/BMPWriter/BMPWriter.js";
import { NodeFilesystem } from "@gemrb-js/platform-node/filesystem";
import { isSaveGameSlot, writeImage } from "../src/core/SaveGameIterator.js";

/** The write seam `FileStream::Create` needs; absolute paths pass the root untouched. */
function mount(t) {
	const root = mkdtempSync(join(tmpdir(), "grb-save-preview-"));
	setPlatformFilesystem(new NodeFilesystem(root));
	t.after(() => {
		setPlatformFilesystem(null);
		rmSync(root, { recursive: true, force: true });
	});
	return root;
}

test("a null sprite leaves an empty preview file, and the slot still lists", (t) => {
	const root = mount(t);
	const slot = join(root, "000000001-P0");
	mkdirSync(slot);
	const file = join(slot, "BALDUR.bmp");
	// the real writer: its own null guard is the one that stops before the header
	writeImage(new BMPWriter(), file, null);
	assert.ok(existsSync(file), "the preview file is created even without a picture");
	assert.equal(statSync(file).size, 0, "and it holds no bytes");
	const services = { prefix: "BALDUR", enhancedEdition: true };
	assert.equal(
		isSaveGameSlot(root, "000000001-P0", services),
		true,
		"the empty preview file is what lets IsSaveGame list the slot (:236)",
	);
	// a second slot, never written: no preview file, so :236 ignores it — the reason the create
	// must not be skipped (a fresh name, because the filesystem caches directory listings)
	mkdirSync(join(root, "000000002-P0"));
	assert.equal(
		isSaveGameSlot(root, "000000002-P0", services),
		false,
		"without the file the slot is ignored",
	);
});

test("a sprite's bytes reach the file", (t) => {
	const root = mount(t);
	const file = join(root, "PORTRT0.bmp");
	const bytes = Uint8Array.from([0x42, 0x4d, 1, 2, 3]);
	writeImage({ putImage: (out) => out.write(bytes) }, file, { Frame: { w: 1, h: 1 } });
	assert.deepEqual(new Uint8Array(readFileSync(file)), bytes, "the writer's bytes are flushed");
});

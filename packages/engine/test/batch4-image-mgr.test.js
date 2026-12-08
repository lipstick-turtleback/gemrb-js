// Batch 4 breadth-first image-manager chain (round 380): Resource (the
// ImporterBase alias) and the ImageMgr / PalettedImageMgr / FontManager base
// classes. Pins the alias, the static TypeID tags, the abstract throws, the
// GetPalette -1 default, and GetImageFactory wrapping the decoded sprite.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	FontManager,
	ImageFactory,
	ImageMgr,
	ImporterBase,
	PalettedImageMgr,
	Resource,
	SClassID,
	Size,
} from "../src/index.js";

const throwsAbstract = (fn) => assert.throws(fn, /abstract/);

test("Resource is the ImporterBase alias (Resource.h:34)", () => {
	assert.equal(Resource, ImporterBase);
});

// ── ImageMgr (ImageMgr.h + .cpp) ────────────────────────────────────────────

test("ImageMgr extends Resource; ID tag (ImageMgr.cpp:11) + abstract GetSprite2D (ImageMgr.h:26)", () => {
	const m = new ImageMgr();
	assert.ok(m instanceof Resource);
	assert.equal(ImageMgr.ID.description, "ImageMgr");
	throwsAbstract(() => m.getSprite2D());
	throwsAbstract(() => m.getSprite2D(new Size(4, 4)));
});

test("ImageMgr.GetPalette defaults to -1 (ImageMgr.cpp:13–16)", () => {
	const m = new ImageMgr();
	assert.equal(m.getPalette(256, {}), -1);
});

test("ImageMgr.GetSize returns the size field (ImageMgr.h:39,49)", () => {
	const m = new ImageMgr();
	assert.ok(m.getSize() instanceof Size);
	assert.equal(m.getSize().w, 0);
	m.size = new Size(64, 48);
	assert.equal(m.getSize().w, 64);
	assert.equal(m.getSize().h, 48);
});

test("ImageMgr.GetImageFactory wraps the decoded sprite (ImageMgr.cpp:18–21)", () => {
	const sprite = { pixels: 7 };
	class Bmp extends ImageMgr {
		getSprite2D() {
			return sprite;
		}
	}
	const m = new Bmp();
	const factory = m.getImageFactory("PORTRAIT");
	assert.ok(factory instanceof ImageFactory);
	assert.equal(factory.resRef, "PORTRAIT");
	assert.equal(factory.SuperClassID, SClassID.IE_BMP_CLASS_ID);
	assert.equal(factory.getSprite2D(), sprite);
});

// ── PalettedImageMgr (PalettedImageMgr.h + .cpp) ────────────────────────────

test("PalettedImageMgr extends Resource; ID tag (PalettedImageMgr.cpp:9) + abstract GetSprite2D (PalettedImageMgr.h:30)", () => {
	const m = new PalettedImageMgr();
	assert.ok(m instanceof Resource);
	assert.equal(PalettedImageMgr.ID.description, "PalettedImageMgr");
	throwsAbstract(() => m.getSprite2D(0, [0, 0, 0, 0, 0, 0, 0, 0]));
});

// ── FontManager (FontManager.h + .cpp) ──────────────────────────────────────

test("FontManager extends Resource; ID tag is FontMgr (FontManager.cpp:9) + abstract GetFont (FontManager.h:23)", () => {
	const m = new FontManager();
	assert.ok(m instanceof Resource);
	assert.equal(FontManager.ID.description, "FontMgr");
	throwsAbstract(() => m.getFont(12, 0, false));
});

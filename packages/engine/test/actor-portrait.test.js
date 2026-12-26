// Synthetic pins for Actor::SetPortrait (S/M suffix termination) + CopyPortrait
// ("none" fallback -> null), Actor.cpp.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { Sprite2D } from "@gemrb-js/formats/core/Sprite2D.js";
import { BMPImporter } from "@gemrb-js/formats/plugins/BMPImporter/BMPImporter.js";
import { TextArea } from "../src/core/GUI/TextArea.js";
import { Actor } from "../src/core/Scriptable/Actor.js";

function portraitBmp(width, height) {
	const row = (width * 3 + 3) & ~3;
	const bytes = new Uint8Array(54 + row * height);
	const header = new DataView(bytes.buffer);
	header.setUint16(0, 0x4d42, true);
	header.setUint32(2, bytes.length, true);
	header.setUint32(10, 54, true);
	header.setUint32(14, 40, true);
	header.setUint32(18, width, true);
	header.setUint32(22, height, true);
	header.setUint16(26, 1, true);
	header.setUint16(28, 24, true);
	bytes.fill(64, 54);
	return bytes;
}

test("SetPortrait: both portraits get S/M suffix when which=0", () => {
	const ctx = { InParty: 0, services: {} };
	Actor.prototype.setPortrait.call(ctx, "ABCDEFGH", 0);
	assert.equal(ctx.SmallPortrait, "ABCDEFGS");
	assert.equal(ctx.LargePortrait, "ABCDEFGM");
});

test("CopyPortrait: none fallback -> null", () => {
	assert.equal(Actor.prototype.copyPortrait.call({ SmallPortrait: "none" }, 1), null);
});

test("CopyPortrait: imported Sprite2D.Frame drives TextArea portrait layout", () => {
	const importer = new BMPImporter({
		videoDriver: {
			createSprite: (frame, pixels, format) =>
				new Sprite2D(frame, pixels, format, frame.w * format.Bpp),
		},
	});
	assert.equal(importer.import({ name: "TEST", bytes: portraitBmp(4, 2) }), true);
	const actor = {
		SmallPortrait: "TEST",
		services: {
			gameData: {
				services: {
					getImageMgr: (ref) => {
						assert.equal(ref, "TEST");
						return importer;
					},
				},
			},
		},
	};

	const portrait = Actor.prototype.copyPortrait.call(actor, 1);
	assert.ok(portrait instanceof Sprite2D);
	assert.deepEqual(portrait.Frame, new Region(0, 0, 4, 2));

	const area = new TextArea(new Region(0, 0, 80, 40), { LineHeight: 8 });
	area.setSpeakerPicture(portrait);
	assert.equal(area.speakerPic, portrait);
	assert.equal(area.textContainer.frame.x, 9, "portrait width + 5 (TextArea.cpp:296–298)");
	assert.equal(area.textContainer.frame.w, 71);

	area.setSpeakerPicture(null);
	assert.equal(area.speakerPic, null);
	assert.equal(area.textContainer.frame.x, 0);
	assert.equal(area.textContainer.frame.w, 80);
});

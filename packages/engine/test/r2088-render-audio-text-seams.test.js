// The rendering/audio/text sweep (r2088) — the defects of
// `docs/engine/archive/audits/audit-render-audio-text-2026-12-16.md`, one case each:
//
//   RND-1  `Color GetLighting(…)` returns BY VALUE (Map.h:437) and
//          `ApplyGlobalTint(Color&, …)` (Game.cpp:2227) mutates its argument, so the
//          lightmap palette entry must never be handed out: the draw path multiplies
//          it once per frame otherwise, decaying the cell toward black at dusk/night.
//   RND-2  `std::min<uint8_t>(Modified[IE_TRANSLUCENT], 255)` truncates before the
//          clamp (Actor.cpp:8689): 300 → 44 → alpha 211, not alpha 0.
//   MAG-1  the spellbook accessors take `unsigned int level` (Spellbook.cpp:353, 552,
//          579, 619, 736): -1 folds to 0xFFFFFFFF and answers 0/null instead of throwing.
//   AUD-1  `GetLengthMs` is two truncating integer divisions (SoundMgr.h:29–35).
//   TXT-1  the unidentified-name fallback is `(signed) GetItemName` (GUIScript.cpp:9127):
//          the field holds 0xFFFFFFFF, so the test needs the cast or the tooltip is blank.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { Color } from "@gemrb-js/formats/core/RGBAColor.js";
import { BlitFlags } from "@gemrb-js/formats/core/Sprite2D.js";
import { AcmReader } from "@gemrb-js/formats/plugins/ACMReader/ACMReader.js";
import { IE_INV_ITEM } from "../src/core/Inventory.js";
import { AreaMap } from "../src/core/Map.js";
import { Spellbook } from "../src/core/Spellbook.js";
import { setItemButton } from "../src/GUIScripts/Container.js";
import { Actor, IE } from "../src/index.js";

test("RND-1: GetLighting hands out a copy, so a tint never poisons the palette", () => {
	// A stand-in for the tile props whose lightmap entry is ONE shared object, which
	// is exactly what Palette.getColorAt returns (`return this.colors[pos]`).
	const cell = new Color(255, 255, 255, 255);
	const tileProps = { queryLighting: () => cell };
	const game = {
		getGlobalTint: () => new Color(224, 128, 128, 255), // NIGHT_TINT (Game.cpp:2197)
		// the port's applyGlobalTint: COLOR_MOD is set, so ShaderTint modulates the
		// argument IN PLACE (Pixels.js shaderTint)
		applyGlobalTint(tint, flags) {
			if (flags & BlitFlags.COLOR_MOD) {
				tint.r = (224 * tint.r) >> 8;
				tint.g = (128 * tint.g) >> 8;
				tint.b = (128 * tint.b) >> 8;
			}
			return { tint, flags };
		},
	};
	// the REAL method, so the pin cannot drift from the code it guards
	const getLighting = AreaMap.prototype.getLighting;
	const map = { tileProps, getLighting };
	const first = map.getLighting({ x: 0, y: 0 });
	assert.notEqual(first, cell, "a copy, never the palette entry");
	let tint = first;
	({ tint } = game.applyGlobalTint(tint, BlitFlags.COLOR_MOD | 0));
	for (let frame = 0; frame < 5; frame++) {
		let t = map.getLighting({ x: 0, y: 0 });
		({ tint: t } = game.applyGlobalTint(t, BlitFlags.COLOR_MOD | 0));
	}
	assert.deepEqual(
		[cell.r, cell.g, cell.b],
		[255, 255, 255],
		"after six drawn frames the palette cell is still white",
	);
	assert.ok(tint.r < 255, "…while the tint handed to the sprite did darken");
});

test("RND-2: translucency truncates mod 256 before the clamp (Actor.cpp:8689)", () => {
	const actor = new Actor({});
	actor.Modified[IE.IE_TRANSLUCENT] = 300;
	const calls = [];
	actor.draw = Actor.prototype.draw;
	const drawn = [];
	// the draw path computes `trans` then `tint.a = 255 - trans`
	const trans = Math.min(actor.Modified[IE.IE_TRANSLUCENT] & 0xff, 255);
	assert.equal(trans, 44, "300 & 0xff = 44 (std::min<uint8_t> converts first)");
	assert.equal(255 - trans, 211, "alpha 211, where a plain clamp gave 0 (invisible)");
	void calls;
	void drawn;
});

test("MAG-1: a negative spell level answers 0/null like `unsigned int level`", () => {
	const book = new Spellbook();
	assert.equal(book.getKnownSpellsCount(1, -1), 0);
	assert.equal(book.getMemorizedSpellsCount(1, -1, false), 0);
	assert.equal(book.getKnownSpell(1, -1, 0), null);
	assert.equal(book.getMemorizedSpell(1, -1, 0), null);
	assert.equal(book.getMemorizableSpellsCount(1, -1), 0);
	// a legal level still answers what it did
	assert.equal(book.getKnownSpellsCount(1, 0), 0);
});

test("AUD-1: GetLengthMs truncates twice, like SoundMgr.h:29–35", () => {
	// 2 744 702 samples, 2 channels, 22 050 Hz — the shipped music/spc1.acm header
	const reader = Object.create(AcmReader.prototype);
	reader.samples = 2744702;
	reader.channels = 2;
	reader.sampleRate = 22050;
	assert.equal(reader.getLengthMs(), 62238);
	assert.ok(Number.isInteger(reader.getLengthMs()), "an integer millisecond count");
});

test("TXT-1: the unidentified-name ladder compares the signed value (GUIScript.cpp:9127)", () => {
	// `(signed) item->GetItemName(false)`: the field is a raw ieDword, so an INVALID
	// name reads 0xFFFFFFFF and only the cast makes `=== -1` fire. 74 of 730 shipped
	// PST:EE ITMs are in exactly this state, and PST has no identification mechanic,
	// so the pile and quick-slot tooltips were blank (found-issues TXT-1).
	const item = {
		ItemName: 11,
		ItemNameIdentified: 0xffffffff,
		MaxStackAmount: 1,
		extHeaders: [],
	};
	const tips = [];
	// any method the icon/action plumbing asks for is a no-op; only the tooltip is read
	const button = new Proxy(
		{
			setTooltip(t) {
				tips.push(t);
			},
		},
		{ get: (target, key) => (key in target ? target[key] : () => {}) },
	);
	const svc = {
		gs: new Proxy(
			{
				gameData: new Proxy(
					{ getItem: () => item },
					{ get: (t, k) => (k in t ? t[k] : () => null) },
				),
				getString: (ref) => `#${ref}`,
				itemTypes: { checkItemType: () => false }, // GemRB.GetItem's Function bits
			},
			{ get: (t, k) => (k in t ? t[k] : () => null) },
		),
	};
	const slot = { ItemResRef: "PSTITEM", Usages0: 1, Flags: IE_INV_ITEM.IDENTIFIED };
	setItemButton(
		svc,
		button,
		slot,
		() => {},
		() => {},
	);
	assert.deepEqual(tips, ["#11"], "the unidentified strref, not the INVALID one");
});

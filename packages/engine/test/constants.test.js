// Wave-0 faithful transcription pins: damages.h, overlays.h, ie_cursors.h,
// defsounds.h, voodooconst.h, SClassID.h, ie_feats.h (round 311). Values are
// law — spot checks against the upstream headers + the alias quirks.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	DAMAGE,
	DS,
	Feat,
	IE_CURSOR,
	OV,
	PLUGIN,
	PLUGIN_BASE_VERSION,
	SClassID,
	VOODOO_DIALOG_RANGE,
	VOODOO_EXISTENCE_DELAY_DEFAULT,
} from "../src/index.js";

test("damages.h: damage types + levels", () => {
	assert.equal(DAMAGE.DAMAGE_CRUSHING, 0);
	assert.equal(DAMAGE.DAMAGE_PIERCING, 0x10);
	assert.equal(DAMAGE.DAMAGE_POISON, 0x20);
	assert.equal(DAMAGE.DAMAGE_MAGIC, 0x40);
	assert.equal(DAMAGE.DAMAGE_MISSILE, 0x80);
	assert.equal(DAMAGE.DAMAGE_SLASHING, 0x100);
	assert.equal(DAMAGE.DAMAGE_STUNNING, 0x800);
	assert.equal(DAMAGE.DAMAGE_CHUNKING, 0x8000);
	assert.equal(DAMAGE.DAMAGE_DISINTEGRATE, 0x10000);
	// iwd2 aliases share values (damages.h:22–25)
	assert.equal(DAMAGE.DAMAGE_MAGICFIRE, DAMAGE.DAMAGE_PIERCINGMISSILE);
	assert.equal(DAMAGE.DAMAGE_MAGICCOLD, DAMAGE.DAMAGE_CRUSHINGMISSILE);
	assert.equal(DAMAGE.DL_CRITICAL, 0);
	assert.equal(DAMAGE.DL_DISINTEGRATE, 16);
});

test("overlays.h: OV indices + game aliases", () => {
	assert.equal(OV.OVERLAY_COUNT, 32);
	assert.equal(OV.OV_SANCTUARY, 0);
	assert.equal(OV.OV_SPELLTRAP, 2);
	assert.equal(OV.OV_WISP, OV.OV_SPELLTRAP, "iwd2/bg2 alias");
	assert.equal(OV.OV_MINORGLOBE, 6);
	assert.equal(OV.OV_GLOBE, 7);
	assert.equal(OV.OV_SEVENEYES, 22);
	assert.equal(OV.OV_DEATHARMOR, 31);
});

test("ie_cursors.h: cursor ids + mask/gray bits", () => {
	assert.equal(IE_CURSOR.IE_CURSOR_INVALID, -1);
	assert.equal(IE_CURSOR.IE_CURSOR_NORMAL, 0);
	assert.equal(IE_CURSOR.IE_CURSOR_ATTACK, 12);
	assert.equal(IE_CURSOR.IE_CURSOR_TALK, 18);
	assert.equal(IE_CURSOR.IE_CURSOR_CAST, 20);
	assert.equal(IE_CURSOR.IE_CURSOR_WAY, 46);
	assert.equal(IE_CURSOR.IE_CURSOR_INFO2, IE_CURSOR.IE_CURSOR_WAY, "PST alias");
	assert.equal(IE_CURSOR.IE_CURSOR_MASK, 127);
	assert.equal(IE_CURSOR.IE_CURSOR_GRAY, 128);
});

test("defsounds.h: defsound.2da symbols", () => {
	assert.equal(DS.DS_OPEN, 0);
	assert.equal(DS.DS_CLOSE, 1);
	assert.equal(DS.DS_PICKLOCK, 11);
	assert.equal(DS.DS_DISARMED, 13);
	assert.equal(DS.DS_RAIN, 20);
	assert.equal(DS.DS_LIGHTNING1, 22);
	assert.equal(DS.DS_GOTXP, 31);
	assert.equal(DS.DS_TOOLTIP, 32);
});

test("voodooconst.h: existence delay + dialog range", () => {
	assert.equal(VOODOO_EXISTENCE_DELAY_DEFAULT, 300);
	assert.equal(VOODOO_DIALOG_RANGE, 15);
});

test("SClassID.h: resource class IDs + plugin enum", () => {
	assert.equal(SClassID.IE_BMP_CLASS_ID, 0x00000001);
	assert.equal(SClassID.IE_CRE_CLASS_ID, 0x000003f1);
	assert.equal(SClassID.IE_ITM_CLASS_ID, 0x000003ed);
	assert.equal(SClassID.IE_SPL_CLASS_ID, 0x000003ee);
	assert.equal(SClassID.IE_ARE_CLASS_ID, 0x000003f2);
	assert.equal(SClassID.IE_BCS_CLASS_ID, 0x000003ef);
	assert.equal(SClassID.IE_BS_CLASS_ID, 0x100003ef, "high-bit bcs alias");
	assert.equal(SClassID.IE_2DA_CLASS_ID, 0x000003f4);
	assert.equal(SClassID.IE_TLK_CLASS_ID, 0x00060000);
	assert.equal(SClassID.IE_SAV_CLASS_ID, 0x00050000);
	assert.equal(PLUGIN_BASE_VERSION, 0x1000 * 0xabce);
	assert.equal(PLUGIN.PLUGIN_OPCODES_CORE, PLUGIN_BASE_VERSION + 1);
	assert.equal(PLUGIN.PLUGIN_RESOURCE_KEY, PLUGIN_BASE_VERSION + 4);
	assert.equal(PLUGIN.PLUGIN_COMPRESSION_ZLIB, PLUGIN_BASE_VERSION + 9);
});

test("ie_feats.h: feat bit indices (three ieDword stats, count 96)", () => {
	assert.equal(Feat.AegisOfRime, 0);
	assert.equal(Feat.BlindFight, 6);
	assert.equal(Feat.LingeringSong, 36);
	assert.equal(Feat.TwoWeaponFighting, 70);
	assert.equal(Feat.WildshapeShambler, 74);
	assert.equal(Feat.count, 96);
});

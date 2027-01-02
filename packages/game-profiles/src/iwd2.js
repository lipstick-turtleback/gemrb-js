// SPDX-License-Identifier: GPL-2.0-or-later
// Port addition: IWD2's shipped window resources (mechanics/runtime/per-game-corrections.md).
import { label } from "./ee.js";

const ALL_COLORS = "The game always uses all colors.";
const NO_CARD = "The game draws this itself, on every video card.";

/** @type {import("./index.js").GameProfile} */
export const iwd2 = Object.freeze({
	corrections: new Set([
		"ITEMART-1",
		"DESCTEXT-1",
		"WHOLELINES-1",
		"SCROLLTEXT-1",
		"STORENAME-1",
		"STOREROW-1",
		"QUITBOX-1",
		"SLEEPWAKE-1",
		"CASTTEXT-1",
		"EQUIPWEAPON-1",
		"CRITCONFIRM-1",
		"TIEHITS-2",
		"HUDENDS-1",
		"SOUNDTAKE-1",
	]),
	// HITSOUND-1: the sounds of the game's files. A blow meets the armor, by the first letter of its picture, or else the body,
	// by the size of its circle; `takes` counts the recordings of each.
	hitSounds: {
		sounds: {
			...{ FIRE: "MISC_01C", COLD: "EFF_M46", ELECTRICITY: "MISC_02C", ACID: "EFF_M47" },
			...{ MAGIC: "HIT_07", STUNNING: "HIT_03A", POISON: "*" },
		},
		weapons: {
			0: { name: "BL", takes: { BN: 3, CH: 4, CL: 3, LR: 3, ML: 4, MM: 3, MS: 3, PT: 3 } },
			16: { name: "PC", takes: { BN: 3, CH: 4, CL: 4, LR: 3, ML: 4, MM: 4, MS: 5, PT: 5 } },
			256: { name: "SL", takes: { BN: 3, CH: 3, CL: 3, LR: 3, ML: 3, MM: 3, MS: 4, PT: 4 } },
			...Object.fromEntries(
				[128, 512, 1024].map((missile) => [
					missile,
					{ name: "ML", takes: { BN: 4, CH: 5, CL: 4, LR: 4, ML: 5, MM: 4, MS: 4, PT: 5 } },
				]),
			),
		},
		armors: { 1: "CL", 2: "LR", 3: "CH", 4: "PT" },
		bodies: ["MS", "MM", "MM", "ML"],
		bones: [0x6403, 0xe62c, 0xf019],
	},
	// STRIKELIMIT-1: what the spells say about the number of creatures, by the number of the projectile.
	strikeLimits: {
		41: { levels: [2, 4], most: 4 }, // Sleep
		189: { creatures: [1, 4], general: [1] }, // Hold Person: humanoids
		248: { creatures: [1, 4], general: [2] }, // Hold Animal
		262: { creatures: [1, 4], not: [4] }, // Hold Monster: all but the undead
		266: { levels: ["caster", 4], most: 9 }, // Circle of Death
		277: { hitPoints: 200, most: 100 }, // Power Word: Kill
		356: { creatures: [1, 4], general: [4] }, // Halt Undead
		364: { hitPoints: 150 }, // Symbol of Death
	},
	defaultActions: [14, 16, 28], // Defend, the first weapon and what the other hand holds
	textRoom: [6, 4, 2, 4],
	textMargins: { GUIJRNL: { "2:5": [6, 0] } }, // the name of the chapter, in one line over its entries
	// DEADOPT-1: switches for the video cards of 2002.
	unusedVideo: [
		[5, label(3), 37, 17205, ALL_COLORS],
		[5, label(23), 37, 17205, ALL_COLORS],
		[6, label(24), 37, 17205, ALL_COLORS],
		[7, label(25), 37, 17205, ALL_COLORS],
		[40, label(42), 44, 15135, NO_CARD],
		[41, label(44), 46, 18006, NO_CARD],
		[42, label(46), 48, 18007, NO_CARD],
		[56, label(52), 52, 15141, NO_CARD],
		[57, label(54), 54, 18004, "Animations always play."],
	],
	// ICONRULE-1: signs, formations and dots are a relief in the stone; the others fill a place of the panel.
	plainIcons: ["emptySlots", "formations", "featDots", "healthBars", "colorPatches", "clock"],
	// OUTLINELETTERS-1: every font of this game is a picture font.
	smoothLetters: true,
	// IWDSCRIPTTITLE-1: GBTNSTD contains button pictures. GUIREC 17 and 19 use NORMAL at this height.
	labelFonts: { GUIREC: { "11:268435455": { from: "GBTNSTD", to: "NORMAL" } } },
	// IWDBARS-1: use the default scroll bar only when these legacy resources are absent.
	missingBars: new Set(["GUIWSBR", "GUISTSCR"]),
});

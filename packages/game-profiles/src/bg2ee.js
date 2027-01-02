// SPDX-License-Identifier: GPL-2.0-or-later
// Port addition: no upstream counterpart — what was measured and corrected for BG2:EE (see index.js).

import {
	EE_BAR_FRAMES,
	EE_CORRECTIONS,
	EE_EXTRA_FONTS,
	EE_FACE_SIZES,
	EE_LABEL_FONTS,
	EE_PAGE_FONT,
	EE_SLIDER_ENDS,
	EE_TABLE_ALIASES,
	HEADING_SHIFTS,
	INVENTORY_NUMBERS,
	ITEM_PAGES,
	ITEM_PLATE,
	label,
	storeLists,
	textBars,
} from "./ee.js";

/** Window file, window and control → the margins that are missing on the left and at the top (TEXTMARGIN-1). */
const textMargins = {
	GUIJRNL: { "2:1": [0, 0, 16] }, // the lowest line stood on the frame
	GUICG: {
		"0:9": [7, 4],
		"1:5": [6, 3],
		"2:13": [4, 3],
		"3:11": [8, 3],
		"4:29": [0, 6],
		"6:19": [0, 10],
		"7:41": [9, 7],
		"8:12": [8, 3],
		"9:68": [0, 8],
		"10:12": [8, 3],
		"12:11": [8, 3],
		"15:2": [8, 3],
		"16:27": [0, 6],
		"17:27": [0, 6],
		"19:50": [1, 7],
		"20:4": [0, 7],
		"21:4": [3, 6],
		"22:5": [8, 3],
		"25:8": [7, 5],
		"25:9": [7, 5],
		"25:10": [7, 5],
		"25:19": [4, 3],
	},
	GUIINV: { "6:8": [3, 2] },
	GUIMG: { "6:25": [0, 1] },
	GUIOPT: { "6:33": [4, 1], "8:40": [2, 1], "9:28": [1, 1], "10:15": [3, 1], "12:16": [1, 1] },
	GUIREC: {
		"2:45": [0, 6],
		"3:110": [4, 2],
		"5:7": [1, 1],
		"6:9": [4, 0],
		"7:22": [4, 0],
		"8:41": [4, 0],
		"11:2": [6, 2],
		"11:4": [0, 2],
		"12:0": [0, 2],
		"13:0": [0, 2],
		"13:2": [0, 2],
		"14:9": [4, 0],
		"15:74": [4, 0],
		"16:8": [4, 0],
		"17:5": [4, 0],
		"20:5": [0, 2],
		"20:8": [0, 2],
		"24:0": [0, 2],
	},
	GUISTORE: { "7:12": [6, 4] },
	START: { "6:0": [1, 5], "8:0": [2, 6], "9:0": [2, 3] },
};

/** The version stands between the title and the ring, not on the picture inside. */
const menu = [[label(11), null, 148]];
/** Four sliders at one distance; the right column's boxes as close to their names as the left ones. */
const gameplay = [
	...[
		[1, 21, 7, 142],
		[3, 23, 9, 182],
		[2, 22, 8, 222],
		[12, 24, 12, 262],
	].flatMap(([slider, buddy, name, y]) => [
		[slider, null, y],
		[buddy, 58, y],
		[label(name), 58, y],
	]),
	[19, 648, null],
	[42, 648, null],
	[50, 648, 386],
];
const feedback = [[9, 412, null]];
/** Both groups of buttons on one line, and everything in the middle of the box. */
const voices = [
	...[5, 6, 7].map((id) => [id, null, 159]),
	...[20, 18, 19, label(14), label(15), label(16)].map((id) => [id, null, 153]),
	...[21, 57, label(54), label(55)].map((id) => [id, null, 258]),
	...[
		[8, 58, 48, 60, 312],
		[9, 59, 49, 61, 354],
		[10, 60, 50, 62, 396],
	].flatMap(([left, right, leftName, rightName, y]) => [
		[left, null, y],
		[right, null, y],
		[label(leftName), null, y - 1],
		[label(rightName), null, y - 1],
	]),
];
/** SOUNDPAGE-1: the sliders 14 pixels higher, the button below them, the description in the whole box. */
const sound = [
	...[1, 2, 3, 4, 22].map((id, i) => [id, null, [146, 201, 254, 306, 356][i]]),
	...[16, 17, 18, 19, 20].map((id, i) => [id, null, [146, 197, 250, 301, 352][i]]),
	...[10, 11, 12, 13, 22].map((id, i) => [label(id), null, [146, 197, 250, 301, 352][i]]),
	[13, null, 408],
	[14, 116, 487, 645, 124],
	[15, null, 487, null, 124],
];
/** The two columns of the auto-pause page and of the enhancements, which borrow it. */
const pause = [
	[0x10000006, null, 183],
	[0x10000008, null, 238],
	[0x1000000b, null, 293],
	[0x1000001b, null, 348],
	[0x1000001f, 451, null],
];

/**
 * The opening of each painted frame, inside its window: the controls of the files are 2 to 9 pixels off, or as
 * large as the ornament around the frame. The uneven inner edges of the painted frames lie outside.
 */
const portraits = {
	creation: [769, 169, 222, 334], // GUICG 0, control 12
	creationChoice: [401, 108, 221, 343], // GUICG 11, control 1
	creationCustom: [49, 217, 174, 276], // GUICG 18, control 0
	creationCustomSmall: [923, 541, 59, 106], // GUICG 18, control 1
	record: [357, 106, 174, 268], // GUIREC 2, control 2
	dualClass: [135, 188, 178, 248], // GUIREC 5, control 6
	choice: [323, 184, 221, 343], // GUIREC 18, control 0
	custom: [59, 193, 175, 260], // GUIREC 19, control 0
	customSmall: [755, 498, 70, 98], // GUIREC 19, control 1
};

/** The two explanations of the page for portraits of one's own: alone in their box, or beside a list. */
const customPortraitTexts = {
	GUICG: [
		{ label: 0x1000000b, alone: [299, 206, 667, 272], beside: [540, 200, 430, 280] },
		{ label: 0x10000009, alone: [50, 540, 831, 112], beside: [50, 540, 575, 112] },
	],
	GUIREC: [
		{ label: 0x1000000b, alone: [298, 155, 513, 290], beside: [462, 156, 350, 290] },
		{ label: 0x10000008, alone: [50, 492, 667, 110], beside: [54, 494, 500, 105] },
	],
};

/** Control, caption, the button over it, the game's own description, and why the setting is not used. */
const unusedVideo = [
	[3, 0x10000001, 35, 17203, "Not used here: set the brightness on your screen."],
	[22, 0x10000016, 36, 17204, "Not used here: texts keep the size their windows were made for."],
	[13, 12, 16, 93703, "Not used here: the game always draws its own cursor."],
	[14, 0x10000017, 17, null, "Not used here: the picture is fitted to the screen as a whole."],
];
/** The scroll bars of the boxes on these pages touched the frame at the right or below (TEXTBAR-1). */
const inventory = [
	...textBars([77, 78, 79, 80].map((id, i) => [id, 81 + i, 607, 833, 75, [56, 150, 240, 330][i]])),
	...textBars([[64, 89, 26, 338, 50]]),
	[89, null, 446],
];
const records = textBars([
	[53, 57, 91, 322, 75],
	[54, 58, 91, 322, 75],
	[55, 59, 604, 833, 75],
	[56, 60, 604, 833, 75],
]);
const journal = [[2, null, null, null, 391]];
/** SAVECANCEL-1: in the middle of the painted frame, 303 × 43 at 666, 713, as on the page for loading. */
const save = [[34, 668, 714]];
/** Scroll bars that touched or crossed the frame of the page: x, y, height (BARPLACE-1). */
const bars = {
	GUICG: { "7:40": [970, 34, 340], "18:5": [886, 526, 129], "24:4": [293, 64, 94] },
	GUIINV: { "7:4": [323, 101, 57] },
	GUILOAD: { "0:25": [977, 161, 538] }, // the same place on both pages: they have one picture
	GUIMAP: { "5:12": [316, 91, 56] },
	GUISAVE: { "0:25": [977, 161, 538] },
};

/** @type {import("./index.js").GameProfile} */
/** LOADHINT-1: about screens of 640 by 480, a full installation, the program of settings and the Readme file, all long gone. */
const staleHints = Object.freeze([60845, 26487, 26488, 38020]);

export const bg2ee = Object.freeze({
	staleHints,
	tableAliases: EE_TABLE_ALIASES,
	animationRates: true,
	extraFonts: EE_EXTRA_FONTS,
	faceSizes: EE_FACE_SIZES,
	plainFonts: EE_LABEL_FONTS,
	pageFont: EE_PAGE_FONT,
	extendedSpellControls: true,
	effectColumns: 4,
	staticLoadArt: true,
	dayParts: { day: 4388, night: 4389, morning: 4390, afternoon: 4391, evening: 4392 },
	postDialogue: true,
	countFont: "NUMBER2",
	deathMovie: "death",
	corrections: new Set([...EE_CORRECTIONS, "OPTTITLE-1"]),
	textMargins,
	sliderEnds: EE_SLIDER_ENDS,
	barFrames: EE_BAR_FRAMES,
	bars,
	itemPlate: ITEM_PLATE,
	labelFonts: INVENTORY_NUMBERS,
	// LABELPLATE-1, measured in the art
	labelShifts: {
		GUISTORE: HEADING_SHIFTS,
		GUIINV: { "2:51": [-27, 0], "2:52": [5, 0], "2:53": [17, 0], "2:57": [0, 1], "2:58": [0, 1] },
	},
	places: {
		...ITEM_PAGES,
		worldMap: [[4, null, 104, null, 655]], // WMAPROOM-1
		inventory,
		records,
		journal,
		save,
		...storeLists(410, 810, 336),
		menu,
		gameplay,
		feedback,
		voices,
		sound,
		pause,
		enhancements: pause,
		extras: [[3, 100, null]], // in the middle of the ring
	},
	barMiddles: { levelUp: 195, creation: 39 },
	dualClassShift: { names: -28, buttons: -28, bar: -33 },
	levelUpShift: { names: -21, buttons: -29, bar: -26 },
	bookStrip: { left: 66, width: 736, row: 647 },
	portraits,
	customPortraitTexts,
	unusedVideo,
});

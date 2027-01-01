// SPDX-License-Identifier: GPL-2.0-or-later
// Port addition: no upstream counterpart — what was measured and corrected for BG1:EE (see index.js).

import {
	EE_BAR_FRAMES,
	EE_CORRECTIONS,
	EE_EXTRA_FONTS,
	EE_FACE_SIZES,
	EE_LABEL_FONTS,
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
import { SURGE_TEXTS_BGEE } from "./surge-texts.js";

/**
 * BG2:EE's number of a text → this game's (BGEE-TEXT-1). The game keeps its own interface texts together at
 * 24130–24682 and 32192–32297. The scripts name BG2's numbers, which are empty here or a line from a dialogue.
 * `npm run games:texts` lists the numbers that still differ; a test compares both columns with the files of the games.
 */
const texts = Object.freeze({
	816: 24681,
	2240: 24193,
	2241: 24635,
	2242: 24425,
	2610: 24196,
	4373: 24378,
	4627: 24582,
	4628: 24583,
	5259: 24588,
	5261: 24589,
	5271: 24590,
	5277: 24591,
	5278: 24592,
	5279: 24593,
	5282: 24594,
	5292: 24595,
	5293: 24596,
	5305: 24597,
	5373: 24598,
	5374: 24599,
	5375: 24600,
	5376: 24601,
	5377: 24602,
	5378: 24603,
	8159: 24340,
	8786: 25931,
	9588: 24315,
	10571: 24434,
	10574: 24636,
	11315: 24437,
	11941: 24195,
	15882: 24469,
	21836: 24468,
	25951: 24618,
	28337: 24414,
	30973: 25415,
	30975: 25417,
	30982: 25419,
	30984: 25421,
	30986: 25423,
	30988: 25425,
	30990: 25409,
	30992: 25407,
	30994: 25411,
	31872: 24432,
	31875: 24637,
	32116: 24219,
	32117: 24220,
	32118: 24221,
	32119: 24222,
	32120: 24223,
	32131: 24444,
	32140: 24442,
	32141: 24443,
	32204: 24445,
	32213: 24446,
	32214: 24447,
	32220: 24448,
	32221: 24449,
	32222: 24451,
	32223: 24452,
	32233: 24453,
	33093: 24338,
	33347: 24415,
	33381: 24318,
	34120: 24184,
	34121: 24185,
	34122: 24186,
	34210: 24411,
	34586: 24195,
	34881: 24412,
	37452: 24375,
	44002: 24374,
	45202: 24584,
	45228: 24585,
	45485: 24578,
	45486: 24579,
	45487: 24580,
	45488: 24581,
	48806: 24158,
	51881: 24394,
	51882: 24395,
	51883: 24396,
	53602: 24586,
	53604: 24587,
	53605: 24462,
	54352: 24467,
	54692: 24440,
	55372: 24617,
	55373: 24615,
	55374: 24619,
	55375: 24620,
	55376: 24621,
	55488: 24321,
	56910: 24181,
	56911: 24182,
	57354: 24638,
	57435: 24372,
	57669: 24399,
	58171: 24433,
	60420: 24616,
	61256: 24326,
	61265: 24407,
	61269: 24327,
	61355: 24191,
	61434: 24523,
	61560: 24455,
	61932: 24180,
	62016: 24622,
	32097: 24456,
	62024: 24169,
	62146: 24450,
	63668: 24197,
	63745: 24485,
	63817: 24323,
	63818: 24377,
	71175: 24344,
	72873: 24457,
	72874: 24458,
	74260: 31812,
	74261: 24660,
	74270: 31827,
	77517: 17153,
	77522: 24681,
	77524: 31855,
	77525: 31856,
	80749: 24679,
	80750: 24680,
	80751: 24682,
	93703: 32205,
	102476: 32295,
	102477: 32296,
});

/**
 * LOADHINT-1: the hints that the game has among its interface texts. 24609 is left out: it speaks of the screen sizes
 * of Baldur's Gate 2.
 */
const hints = Object.freeze([24605, 24606, 24607, 24608, 24610, 24611, 24612, 24613, 24614]);

/** Labels whose own number in the window file is still that of BG2 (BGEE-TEXT-1). The game has these texts elsewhere. */
const captions = {
	GUICG: { "22:-1": 24406 }, // Class Kit
	GUIMG: {
		"6:-1": 24195, // Contingency
		"6:0": 32293, // Condition
		"6:1": 32294, // Target
		"7:-1": 24195,
		"7:3": 32293,
		"7:4": 32294,
	},
	GUIOPT: { "14:-1": 24681 }, // Assign Keys
};

/** Window file, window and control → the margins that are missing on the left and at the top (TEXTMARGIN-1). */
const textMargins = {
	GUICG: {
		"0:9": [6, 4],
		"1:5": [7, 3],
		"2:13": [4, 1],
		"3:11": [4, 1],
		"7:27": [0, 1],
		"8:12": [4, 1],
		"10:12": [4, 1],
		"12:11": [4, 1],
		"15:2": [4, 1],
		"21:4": [1, 0],
		"22:5": [4, 1],
		"25:8": [6, 4],
		"25:9": [6, 5],
		"25:10": [6, 5],
		"25:19": [4, 5],
	},
	GUIINV: { "6:8": [3, 0] },
	GUIOPT: { "6:33": [4, 0], "8:40": [1, 0], "9:28": [1, 0], "10:15": [3, 0], "12:16": [1, 0] },
	GUIREC: {
		"2:45": [2, 6],
		"5:7": [0, 1],
		"6:9": [5, 6],
		"7:22": [4, 0],
		"8:26": [4, 0],
		"11:2": [9, 2],
		"11:4": [0, 2],
		"12:0": [3, 2],
		"13:0": [0, 2],
		"13:2": [0, 2],
		"14:9": [5, 0],
		"15:74": [4, 0],
		"16:8": [5, 0],
		"17:5": [5, 0],
		"20:5": [3, 2],
		"20:8": [0, 2],
		"24:0": [4, 2],
	},
	GUISTORE: { "7:12": [5, 7] },
	START: { "6:0": [2, 4], "8:0": [3, 6], "9:0": [3, 3] },
};

// The option pages. The box is 47 to 817, its middle 432. The file stands most groups 50 to 100 pixels off it, and
// their boxes 14 to 37 pixels from the names. A slider has its bar 18 pixels under its top, a box its
// gem 16, a name its letters in the middle of its frame.

/** A slider, the button over its name, if the file has one, and the name, which ends 9 pixels before the bar. */
const slider = (id, buddy, name, y, end, h) => [
	[id, end + 9, y],
	...[buddy, label(name)].filter(Boolean).map((text) => [text, 47, y + 18 - (h >> 1), end - 47, h]),
];
/** A box, the button over its name and the name, which ends 14 pixels before the gem. */
const box = (id, buddy, name, middle, end, w, h) => [
	[id, end + 12, middle - 16],
	[buddy, end - w, middle - (h >> 1), w, h],
	[label(name), end - w, middle - (h >> 1), w, h],
];
/** The same with the gem before the name. */
const boxFirst = (id, buddy, name, middle, x, w, h) => [
	[id, x, middle - 16],
	...[buddy, name && label(name)]
		.filter(Boolean)
		.map((text) => [text, x + 41, middle + 1 - (h >> 1), w, h]),
];

/** The version stands between the title and the ring, not on it. */
const menu = [[label(11), 359, 139]];
const gameplay = [
	...slider(1, 21, 7, 142, 413, 37),
	...slider(3, 23, 9, 182, 413, 37),
	...slider(2, 22, 8, 222, 413, 37),
	...slider(12, 24, 12, 262, 413, 37),
	...box(19, 27, 17, 319, 650, 260, 37),
	...box(14, 25, 14, 360, 276, 229, 37),
	...box(42, 44, 42, 360, 650, 260, 37),
	...box(47, 46, 44, 401, 276, 229, 37),
	...box(50, 48, 48, 401, 650, 260, 37),
];
const video = [
	...slider(3, null, 1, 149, 421, 50),
	...slider(22, null, 22, 200, 421, 50),
	...box(9, 15, 7, 276, 418, 371, 32),
	[13, 430, 300],
	[12, 47, 300, 371, 32],
	[16, 47, 300, 371, 32],
	...box(14, 17, 24, 356, 418, 371, 32),
];
/** SOUNDPAGE-1: the button stood in the box of the description. It goes below the sliders. */
const sound = [
	...slider(1, 16, 10, 137, 408, 44),
	...slider(2, 17, 11, 187, 408, 44),
	...slider(3, 18, 12, 237, 408, 44),
	...slider(4, 19, 13, 287, 408, 44),
	...slider(22, 20, 22, 337, 408, 44),
	[13, 262, 408],
	[14, 116, 485, 638, 124],
	[15, 727, 485, null, 124],
];
/** Three columns, 34 pixels to the left: the last one touched the frame. */
const feedback = [
	...slider(8, 30, 15, 136, 392, 44),
	...slider(9, 31, 16, 194, 392, 44),
	...[
		[38, 39, 40, 246, 56],
		[41, 40, 41, 490, 300],
		[10, 32, 17, 246, 56],
		[12, 34, 19, 490, 300],
		[13, 35, 20, 734, 544],
		[11, 33, 18, 246, 56],
		[14, 36, 21, 490, 300],
		[15, 37, 22, 734, 544],
	].flatMap(([id, buddy, name, x, nameX]) => [
		[id, x, null],
		[buddy, nameX, null],
		[label(name), nameX, null],
	]),
];
/** One group of switches at the left edge, in the middle here. */
const voices = [
	...boxFirst(5, 20, 14, 170, 184, 442, 44),
	...boxFirst(6, 18, 15, 216, 184, 442, 44),
	...boxFirst(7, 19, 16, 262, 184, 442, 44),
	[21, 184, 288],
	[label(54), 184, 288],
	[57, 534, 288, 283, 44],
	[label(55), 534, 288, 283, 44],
	...[
		[8, 58, 48, 60, 359],
		[9, 59, 49, 61, 401],
		[10, 60, 50, 62, 443],
	].flatMap(([left, right, leftName, rightName, middle]) => [
		...boxFirst(left, null, leftName, middle, 184, 240, 34),
		...boxFirst(right, null, rightName, middle, 534, 240, 34),
	]),
];
/** Two columns of switches: rows 55 pixels apart, `left` and `right` the ends of the names. */
const twoColumns = (left, right) => [
	...[
		[1, 17, 5, 3, 19, 7, 5, 21, 9, 25, 24, 22, 31, 33, 28],
		[2, 18, 6, 4, 20, 8, 13, 22, 11, 26, 27, 27, 34, 30, 31],
	].flatMap((ids, side) =>
		[0, 1, 2, 3, 4].flatMap((row) =>
			box(...ids.slice(row * 3, row * 3 + 3), 212 + row * 55, side ? right : left, 312, 53),
		),
	),
];
/** The names are shorter than those of the enhancements, which borrow this page. */
const pause = [...twoColumns(320, 674), ...box(37, 36, 34, 158, 500, 312, 53)];
const enhancements = twoColumns(362, 739);

/** The opening of each painted frame, inside its window. */
const portraits = {
	creation: [768, 168, 223, 335], // GUICG 0, control 12
	creationChoice: [401, 109, 220, 339], // GUICG 11, control 1
	creationCustom: [50, 217, 173, 275], // GUICG 18, control 0
	creationCustomSmall: [921, 543, 63, 103], // GUICG 18, control 1
	record: [358, 106, 174, 268], // GUIREC 2, control 2
	dualClass: [136, 188, 177, 249], // GUIREC 5, control 6
	choice: [324, 186, 220, 339], // GUIREC 18, control 0
	custom: [58, 193, 176, 260], // GUIREC 19, control 0
	customSmall: [755, 498, 74, 98], // GUIREC 19, control 1
};

/** The two explanations of the page for portraits of one's own: alone in their box, or beside a list. */
const customPortraitTexts = {
	GUICG: [
		{ label: label(11), alone: [290, 192, 690, 290], beside: [540, 187, 450, 300] },
		{ label: label(9), alone: [40, 535, 850, 124], beside: [40, 535, 590, 124] },
	],
	GUIREC: [
		{ label: label(11), alone: [292, 172, 518, 270], beside: [455, 172, 360, 270] },
		{ label: label(8), alone: [47, 491, 680, 114], beside: [47, 491, 515, 114] },
	],
};

/** Control, caption, the button over it, the game's own description, and why the setting is not used. */
const unusedVideo = [
	[3, label(1), 35, 17203, "Not used here: set the brightness on your screen."],
	[22, label(22), 36, 17204, "Not used here: texts keep the size their windows were made for."],
	[13, 12, 16, 93703, "Not used here: the game always draws its own cursor."],
	[14, label(24), 17, null, "Not used here: the picture is fitted to the screen as a whole."],
];
/** The scroll bars of the boxes on these pages touched the frame at the right or below (TEXTBAR-1). */
const inventory = [
	...textBars([77, 78, 79, 80].map((id, i) => [id, 81 + i, 607, 827, 75, [56, 150, 240, 330][i]])),
	...textBars([[64, 89, 26, 338, 50]]),
	[89, null, 446],
];
const records = textBars([
	[53, 57, 91, 326, 75],
	[54, 58, 91, 326, 75],
	[55, 59, 604, 835, 75],
	[56, 60, 604, 835, 75],
]);
const journal = [[2, null, null, null, 416]];
/** SAVECANCEL-1: where the page for loading has it; both have one picture. */
const save = [[34, 670, 710]];
/** Scroll bars that touched or crossed the frame of the page: x, y, height (BARPLACE-1). */
const bars = {
	GUICG: { "9:78": [514, 87, 416], "24:4": [293, 64, 94] },
	GUIINV: { "7:4": [323, 101, 57] },
	GUILOAD: { "0:25": [977, 133, 566] }, // the same place on both pages: they have one picture
	GUIREC: { "3:109": [960, 264, 193] },
	GUISAVE: { "0:25": [977, 133, 566] },
};

/** @type {import("./index.js").GameProfile} */
/** Identify and healing (STOREBAR-1): the bar 6 px from the frame, the names and their buttons end 5 px before it. */
const barInList = [
	[7, 354, 162, null, 336],
	...[0, 1, 2, 3, 4, 5].flatMap((i) => [
		[25 + i, null, null, 226],
		[label(12 + i), null, null, 226],
	]),
];

/** LABELPLATE-1, measured in the art. */
const SHOP_LABELS = { title: [-16, 0], name: [-21, 0], gold: [-17, 0] };
const LABEL_SHIFTS = {
	GUIINV: {
		"2:51": [-26, 0],
		"2:52": [5, 0],
		"2:53": [17, 0],
		"2:56": [4, 0],
		"2:57": [4, 1],
		"2:58": [4, 1],
		"2:85": [3, 1],
		"2:86": [4, 1],
	},
	GUISTORE: {
		...HEADING_SHIFTS,
		"2:-1": SHOP_LABELS.title,
		"2:3": SHOP_LABELS.name,
		"2:42": SHOP_LABELS.gold,
		"4:-1": SHOP_LABELS.title,
		"4:0": SHOP_LABELS.name,
		"4:1": SHOP_LABELS.gold,
		"5:-1": SHOP_LABELS.title,
		"5:0": SHOP_LABELS.name,
		"5:1": SHOP_LABELS.gold,
		"6:-1": SHOP_LABELS.title,
		"6:2": SHOP_LABELS.name,
		"6:35": SHOP_LABELS.gold,
		"8:16": SHOP_LABELS.title,
		"8:17": SHOP_LABELS.name,
		"8:18": SHOP_LABELS.gold,
	},
	GUICG: { "0:49": [-12, 0], "18:10": [-12, 0] },
};

export const bgee = Object.freeze({
	tableAliases: EE_TABLE_ALIASES,
	skillCaptions: true,
	splitStealth: true,
	fullResistances: true,
	bioInSpeechTable: true,
	surgeTexts: SURGE_TEXTS_BGEE,
	armourLock: true,
	animationRates: true,
	extraFonts: EE_EXTRA_FONTS,
	faceSizes: EE_FACE_SIZES,
	plainFonts: EE_LABEL_FONTS,
	postDialogue: true,
	deathMovie: "death",
	dayParts: { day: 24572, night: 24573, morning: 24574, afternoon: 24575, evening: 24576 },
	corrections: new Set([
		// CGTITLE-1: here the other titles of the creation are not in capitals.
		...EE_CORRECTIONS.filter((id) => id !== "CGTITLE-1"),
		"BG2PAGES-1",
		"FIRSTHP-1",
		"IMPORT-SPARE-1",
		"RECORDROWS-1",
		"SCROLLTEXT-1",
	]),
	texts,
	hints,
	captions,
	textMargins,
	sliderEnds: EE_SLIDER_ENDS,
	barFrames: EE_BAR_FRAMES,
	bars,
	itemPlate: ITEM_PLATE,
	labelFonts: INVENTORY_NUMBERS,
	labelShifts: LABEL_SHIFTS,
	places: {
		...ITEM_PAGES,
		// WMAPROOM-1; the button to the map of the area moves from the empty strip to the heading.
		worldMap: [
			[4, null, 84, null, 675],
			[0, 66, 13],
		],
		inventory,
		records,
		journal,
		save,
		...storeLists(416, 816, 339),
		// The art of these pages has no slot for a bar beside the list, so it stands in the list as in a shop (STOREBAR-1).
		storeIdentify: barInList,
		storeCures: barInList,
		// The plates of the drinks fill their list: the bar stays beside it, in the middle of the strip.
		storeDrinks: [[7, 386, null]],
		menu,
		gameplay,
		video,
		sound,
		feedback,
		voices,
		pause,
		enhancements,
		extras: [
			[3, 97, null],
			[4, 97, null],
		],
	},
	barMiddles: { levelUp: 219, creation: 39 },
	dualClassShift: { names: -28, buttons: -29, bar: -30 },
	levelUpShift: { names: -17, buttons: -28, bar: -23 },
	skillRoom: { covers: [{ to: [861, 257, 13, 210], from: [882, 257], rows: 210 }] }, // a post before the buttons
	optionsSprite: ["STARTMBT", 6], // the plate of Return
	smallCapitals: true,
	prologue: 16202,
	bookStrip: { left: 80, width: 710, row: 648 },
	portraits,
	customPortraitTexts,
	unusedVideo,
	versionRise: 55,
	startVersion: [556, 32, 280, 30], // STARTVER-1: the full REALMS line measures 241 by 30.
	chapters: { first: 0, refs: [16202, 16203, 16204, 16205, 16206, 16207, 16208, 16209] },
});

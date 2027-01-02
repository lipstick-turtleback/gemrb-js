// SPDX-License-Identifier: GPL-2.0-or-later
// Port deviation (owner request, IWDPLACE-1, IWDOPT-1). IWD:EE shares control
// numbers with the other editions, but its art and string table are independent.
import {
	EE_BAR_FRAMES,
	EE_CORRECTIONS,
	EE_EXTRA_FONTS,
	EE_FACE_SIZES,
	EE_LABEL_FONTS,
	EE_PAGE_FONT,
	EE_TABLE_ALIASES,
	HEADING_SHIFTS,
	label,
	textBars,
} from "./ee.js";
import { CREATURES_IWDEE, STANCES_IWDEE } from "./iwdee-creatures.js";
import { PLANKS_IWDEE } from "./iwdee-planks.js";
import { SURGE_TEXTS_IWDEE } from "./surge-texts.js";

/**
 * LOADHINT-1: the table of the game is empty, but its texts have the hints: those of the load screen, without the one
 * on the screen sizes of Baldur's Gate 2, and the advice of its "How to play" pages that is more than a label.
 */
const hints = Object.freeze([
	34676, 34677, 34678, 34679, 34681, 34682, 34683, 34684, 34685, 34922, 34938, 34952, 34955, 34958,
	34969, 34970, 34978, 34980, 34981, 34982, 34983, 34984, 34986, 34988, 34989, 34990, 38700, 38854,
]);

// GUIOPT 10: the help hit area must always follow its caption. The auto-pause
// columns start on different rows. Enhancements keeps eight rows: IWD:EE is not
// IsIWD1 (GameCheck.py:79–82 covers classic `iwd`/`how`), so GUIOPTExtra.py's own
// id map (:24–31, the `else` branch) gives row 8 the shipped 26/27 pair and the
// page keeps it.
const rows = [
	[1, 17, 5],
	[2, 18, 6],
	[3, 19, 7],
	[4, 20, 8],
	[5, 21, 9],
	[13, 22, 11],
	[25, 24, 22],
	[26, 27, 27],
	[31, 33, 28],
	[34, 30, 31],
	[37, 36, 34],
];
function switches(enhancements) {
	return rows.slice(0, enhancements ? 8 : 11).flatMap(([box, buddy, name], i) => {
		const right = i % 2;
		const x = right ? 743 : 351;
		const y = enhancements
			? 175 + Math.floor(i / 2) * 62
			: i === 10
				? 136
				: 136 + (Math.floor(i / 2) + 1 - right) * 55;
		return [
			[box, x, y - 16, 32, 32],
			...[buddy, label(name)].map((id) => [id, x - 304, y - 26, 292, 52]),
		];
	});
}
// Gems, the captions beside them and what both share, row by row
const GEM_ROWS = [
	[19, 27, label(17), 42, 44, label(42), 55, 54, label(50)],
	[14, 25, label(14), 50, 48, label(48), 57, 56, label(51)],
	[47, 46, label(44), 53, 52, label(49), 59, 58, label(52)],
	[61, 60, label(53), 63, 62, label(54)],
];
const gameplay = [
	...[
		[1, 21, 7],
		[3, 23, 9],
		[2, 22, 8],
		[12, 24, 12],
	].flatMap(([id, buddy, name], i) => {
		const y = 134 + i * 36; // closer than the file has them, or the last captions touch the buttons below
		return [
			[id, null, y, null, 39],
			[buddy, 58, y],
			[label(name), 58, y],
		];
	}),
	// Keep the gap between each caption and gem uniform across all three columns.
	...[
		[27, 17],
		[25, 14],
		[46, 44],
		[60, 53],
		[44, 42],
		[48, 48],
		[52, 49],
		[62, 54],
		[54, 50],
		[56, 51],
		[58, 52],
	].flatMap(([buddy, name], i) =>
		[buddy, label(name)].map((id) => [id, 49 + 248 * Math.floor(i / 4), null, 194]),
	),
	...GEM_ROWS.flatMap((ids, i) => ids.map((id) => [id, null, 282 + i * 33])),
];
const voices = [
	...[5, 6, 7].map((id) => [id, null, 145, 32, 32]),
	...[21, label(54), 57, label(55)].map((id) => [id, null, 244, 300]),
	...[0, 1, 2].flatMap((i) => [
		[8 + i, null, 299 + i * 42],
		[58 + i, null, 299 + i * 42],
		[label(48 + i), null, 298 + i * 42],
		[label(60 + i), null, 298 + i * 42],
	]),
];
// The list of portraits is below the picture in each half, even with no files.
const custom = (small) => [
	{ label: label(11), alone: [49, 106, 190, 268], beside: [49, 106, 190, 268] },
	{ label: label(small), alone: [450, 106, 296, 96], beside: [450, 106, 296, 96] },
];
const choice = [170, 152, 210, 330];
const large = [253, 106, 171, 268];
const small = [762, 106, 61, 96];
const help = [5, 6];
/** The text of a chapter: its page paints a pale box exactly at the edge of the text (windows 0 to 8 of GUICHAP). */
const chapter = [14, 12, 12, 14];
/** @type {import("./index.js").GameProfile} */
export const iwdee = Object.freeze({
	hints,
	tableAliases: EE_TABLE_ALIASES,
	skillCaptions: true,
	splitStealth: true,
	fullResistances: true,
	bioInSpeechTable: true,
	classBiographies: true,
	armourLock: true,
	animationRates: true,
	extraFonts: EE_EXTRA_FONTS,
	faceSizes: EE_FACE_SIZES,
	plainFonts: EE_LABEL_FONTS,
	pageFont: EE_PAGE_FONT,
	extendedSpellControls: true,
	effectColumns: 4,
	staticLoadArt: true,
	dayParts: { day: 4388, night: 4389, morning: 4390, afternoon: 4391, evening: 4392 },
	deathMovie: "death",
	// IWDEE-LOAD-1 + GTRBPCAP-1: IWD:EE ships no area-load-screen window, so the port authors
	// one (`unhardcoded/iwdee.js` → `guils.chu`): a black 1024×768 field, the game's own
	// `GTRBPBAR` progress bar as control 0 (no end cap — IWD:EE has none), the hint label as
	// control 1, and an empty `GUICTRL` slot as control 4 that `staticLoadArt` leaves alone.
	loadScreenControls: { progress: 0, hint: 1, picture: 4 },
	// iwd/Game.py:13–19 — IWD:EE enters the game the IWD way, not bg2's: protagonist mode
	// Team (the game ends when the whole party falls), SetSaveDir before the message window,
	// GamePause(0, 0) after, and saves upgrade straight to expansion 3 (iwd/Game.py:22–25).
	protagonistMode: "team",
	// PARTYSTART-1: New Game leads to the party screen, and the menu back to the choice of the campaign.
	newGameScript: "PartyFormation",
	campaignChooser: true,
	expansionXP: "START_MP_XP",
	// EXPDOOR-1: KUEXPDOR.BCS removes the way to Lonelywood without the first; AR9101.INI needs the second for Hobart, who
	// takes it back when he has come (LWHOBART.BCS).
	openingGlobals: [
		{ name: "EXPANSION_DOOR" },
		{ name: "9101_SPAWN_HOBART", unless: "9101_HOBART_INIT" },
	],
	enterGameSaveDir: true,
	enterGameUnpause: true,
	expansionLevel: 3,
	// IWDDIAL-1: the rectangular hour image protrudes behind the round face.
	selfContainedClock: true,
	corrections: new Set([
		// DUALTITLE-1: its window file has that title.
		...EE_CORRECTIONS.filter((id) => id !== "BOOKLABEL-1" && id !== "DUALTITLE-1"),
		"BG2PAGES-1",
		"CGPOS-2",
		"IWDPORT-1",
		"BO-5",
		"SCROLLTEXT-1",
		"RECORDROWS-1",
		"FIRSTHP-1",
	]),
	// GUIOPT.py:144–168,315–323,365: additional controls shipped in these pages.
	optionRows: {
		video: [[36, 35, 26, "Zoom Lock", 40771]],
		gameplay: [
			[53, 52, 49, "HP Over Head", 40197],
			[55, 54, 50, "Maximum HP", 40292],
			[57, 56, 51, "3E Thief Sneak Attack", 40199],
			[59, 58, 52, "Nightmare Mode", 40201], // Heart of Fury Mode (FURYSWITCH-1)
			[61, 60, 53, null, "The damage setting also disables bonus experience."],
			[
				63,
				62,
				54,
				"Suppress Extra Difficulty Damage",
				"Disable both extra damage and bonus experience above Core Rules.",
			],
		],
		feedback: [[43, 42, 42, null, "Only attacks made by the engine are shown."]],
	},
	optionHelp: {
		77525: "Color the markers beneath party members.",
		102477: "Ask before removing a spell from the spellbook.",
	},
	optionsSprite: ["GUIBUTWT", 1],
	barFrames: EE_BAR_FRAMES,
	sliderEnds: { GUISLDR: 234 },
	bars: {
		GUICG: { "7:40": [806, 100, 440], "18:5": [804, 445, 150] },
		GUIREC: { "3:108": [520, 256, 415], "19:5": [804, 445, 150] },
	},
	planks: PLANKS_IWDEE,
	labelShifts: { GUISTORE: HEADING_SHIFTS },
	textMargins: {
		GUICHAP: Object.fromEntries(Array.from({ length: 9 }, (_, page) => [`${page}:2`, chapter])),
		GUIOPT: {
			"6:33": help,
			"7:14": help,
			"8:40": help,
			"9:28": help,
			"10:15": help,
			"12:16": help,
		},
		GUICG: {
			"0:9": [6, 4],
			"1:5": [6, 4],
			"4:29": [3, 6],
			"6:19": [4, 8],
			"7:41": [5, 5],
			"16:27": [5, 5],
			"17:27": [5, 5],
			"19:50": [5, 6],
			"21:4": [4, 6],
		},
		GUIREC: {
			"2:45": [4, 6],
			"3:110": [4, 2],
			"7:22": [4, 8],
			"8:41": [5, 4],
			"11:2": [6, 2],
			"13:2": [4, 6],
			"20:8": [5, 6],
		},
		GUIINV: { "6:8": [4, 3] },
		GUISTORE: { "7:12": [5, 5] },
	},
	/** The texts of BG2:EE's tables that are not under the same number here (IWDTEXT-1). */
	tableTexts: {
		danceTip: 40881,
		wildMage: [34656, 34655, 34657],
		messages: {
			DMG_MAGICFIRE: 25016,
			DMG_MAGICCOLD: 25015,
			CONTROLLED: 34692,
			SNAREFAILED: 34667,
			SNARESUCCEED: 3799,
			SONG_SILENCED: 21298,
		},
	},
	surgeTexts: SURGE_TEXTS_IWDEE,
	creatures: CREATURES_IWDEE,
	creatureStances: STANCES_IWDEE,
	modalMessages: {
		DETECTTRAPS: [34619, 34620],
		TURNUNDEAD: [34621, 34622],
		BARDSONG: [34624, 34625],
		SHAMANDANCE: [40882, 40883],
	},
	// IWDINV-1: the four recesses are part of the background, no separate overlay.
	inventoryEmblems: { ac: [560, 106], hp: [559, 218], thac0: [559, 333], damage: [560, 445] },
	places: {
		// ITEMTEXT-1: the text went up to the painted edge of the parchment; 40 px are left on each side.
		item: [
			[5, 94, 207, 680, 312],
			[6, 758, 207, null, 312],
			[label(11), 94, 178, 664],
		],
		spell: [
			[3, 94, 207, 680, 312],
			[4, 758, 207, null, 312],
		],
		storeItem: [
			[4, 317, null],
			[5, 94, 207, 680, 312],
			[6, 758, 207, null, 312],
			[label(7), 94, 178, 664],
		],
		storeBuy: [
			[label(42), 719, 66, 108, 42],
			[label(46), 469, 119, 358, 20],
		],
		// STOREGOLD-1: the numbers ended on the frame around them.
		storeIdentify: [[label(1), 719, 72, 100]],
		storeCures: [[label(1), 719, 72, 100]],
		storeDrinks: [[label(18), 719, 72, 100]],
		storeDonate: [[label(8), 700, 75, 100]],
		storeRooms: [
			[label(9), 724, 71, 100],
			[label(13), 724, null, 110],
		],
		menu: [
			[label(3), null, 99],
			[label(11), null, 127],
		],
		extras: [[3, 125, 70, 407, 68]],
		gameplay,
		voices,
		feedback: [38, 41, 43, 10, 12, 13, 11, 14, 15].map((id, i) => [
			id,
			null,
			[243, 342, 400][Math.floor(i / 3)],
			32,
			32,
		]),
		pause: switches(false),
		enhancements: switches(true),
		sound: [[13, 282, 406]],
		journal: [
			[5, 321, 103, 222, 40],
			[label(10), 321, 103, 222, 40],
		],
		inventory: textBars(
			[77, 78, 79, 80].map((id, i) => [
				id,
				81 + i,
				i === 3 ? 606 : 605,
				810,
				86,
				[65, 173, 290, 400][i],
			]),
		),
		records: textBars([
			[53, 57, 92, 321, 74],
			[54, 58, 92, 321, 74],
			[55, 59, 602, 825, 74],
			[56, 60, 602, 825, 74],
		]),
	},
	portraits: {
		creation: [775, 171, 210, 330],
		creationChoice: choice,
		choice,
		creationCustom: large,
		creationCustomSmall: small,
		custom: large,
		customSmall: small,
		record: [351, 104, 171, 268],
		dualClass: [136, 191, 177, 243],
	},
	customPortraitTexts: { GUICG: custom(9), GUIREC: custom(8) },
	preparedSlots: 18,
	mageSlots: 32,
	versionRise: 54,
	skillRows: {
		2: {
			names: [8, 9, 10, 11, 12, 13, 14],
			points: [1, 2, 3, 4, 5, 6, 15],
			press: [21, 22, 23, 24, 25, 26, 33],
			pairs: [
				[11, 12],
				[13, 14],
				[15, 16],
				[17, 18],
				[27, 28],
				[29, 30],
				[34, 35],
			],
		},
		4: {
			names: [0, 1, 2, 3, 16, 17, 18],
			points: [9, 10, 11, 12, 13, 14, 15],
			press: [5, 6, 7, 8, 27, 28, 29],
			pairs: [
				[9, 10],
				[16, 17],
				[18, 19],
				[20, 21],
				[30, 31],
				[32, 33],
				[34, 35],
			],
		},
	},
	barMiddles: { levelUp: 195 }, // the points of its creation pages have a place under the list,
	spellPlate: true,
	prologue: 16202,
	// The boxes of the names and of the buttons differ in height: the whole box of the results is drawn again over both,
	// and stones of the wall over what stands out above it.
	skillRoom: {
		covers: [
			{ to: [866, 238, 136, 22], from: [866, 218], rows: 20 },
			{ to: [556, 255, 310, 5], from: [556, 250], rows: 5 },
			{ to: [555, 260, 446, 217], from: [555, 477], rows: 217 },
		],
		text: [566, 269, 410, 200],
		bar: [976, 269, 16, 200],
	},
	creationShift: { names: -5, buttons: -5, bar: 0 },
	dualClassShift: { names: -5, buttons: -5, bar: 0 },
	levelUpShift: { names: -21, buttons: -21, bar: -12 },
	unusedVideo: [
		[3, label(1), 37, 17203, "Set the brightness on your screen."],
		[22, label(22), 38, 17204, "Text uses the size of the original windows."],
		[13, 12, 16, 93703, "The game draws its own cursor."],
		[14, label(23), 17, null, "The entire picture scales together."],
	],
	captions: {
		GUIBASE: { "8:48": 2241, "10:28": 31875, "10:31": 37855, "10:34": 37851, "12:15": 37857 },
	},
	texts: {
		10574: 24887,
		34586: 11941,
		34881: 18622,
		44002: 24891,
		45202: 34588,
		45228: 34589,
		45485: 34592,
		45486: 34593,
		45487: 34594,
		45488: 34595,
		48806: 34613,
		51881: 26291,
		51882: 26287,
		51883: 26288,
		53602: 34633,
		53604: 34634,
		53605: 34635,
		54352: 34644,
		54692: 34653,
		55372: 34659,
		55374: 34661,
		55375: 26243,
		55376: 26328,
		55488: 34664,
		56910: 34668,
		56911: 34669,
		57354: 37855,
		57435: 34670,
		57669: 34671,
		58171: 34672,
		60420: 34675,
		61256: 34686,
		61265: 34687,
		61269: 34688,
		61355: 34690,
		61434: 34696,
		61560: 17092,
		61932: 34699,
		62016: 34700,
		62024: 34706,
		62146: 15581,
		63668: 34711,
		63745: 34712,
		63817: 34713,
		63818: 11960,
		71175: 34729,
		72873: 34735,
		72874: 34736,
		74260: 34762,
		74261: 34763,
		74270: 34772,
		77517: 17153,
		77522: 816,
		77524: 37863,
		80749: 37842,
		80751: 37844,
		93703: 34783,
		55373: 34660,
		102476: 37868,
	},
});

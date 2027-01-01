// SPDX-License-Identifier: GPL-2.0-or-later
// Port addition: no upstream counterpart — the corrections that hold for the window files of every
// Enhanced Edition, because they follow from the controls of the page and not from measured pixels.

// Half-orc race 7: RACETEXT and RACE.IDS spell the same key differently.
// PaperDoll.py:50–51 already handles RACECOLR. These tables need the same
// translation only when a mod hasn't supplied the exact key (ORCRACE-1).
const raceNames = Object.freeze({ HALF_ORC: "HALFORC" });
const columns = Object.freeze({ columns: raceNames });
const rows = Object.freeze({ rows: raceNames });
export const EE_TABLE_ALIASES = Object.freeze({
	CLSRCREQ: columns,
	KITTABLE: columns,
	RACETHAC: columns,
	ABRACERQ: rows,
	ABRACEAD: rows,
});

/** Ledger ids; each is explained where the code asks for it. */
export const EE_CORRECTIONS = Object.freeze([
	"BOOKLABEL-1",
	"BOOKROOM-1",
	"CGPOS-1",
	"DEADOPT-1",
	"DOTS-1",
	"ENHCANCEL-1",
	"DUALNAMES-1",
	"DUALTITLE-1",
	"GRIDBAR-1",
	"HLA-SPARE-1",
	"ITEMART-1",
	"DESCTEXT-1",
	"WHOLELINES-1",
	"HELPNAMES-1",
	"HEADCASE-1",
	"ITEMNAME-1",
	"WMAPEDGE-1",
	"HEADLINE-1",
	"LEFTPANEL-1",
	"LEVELROOM-1",
	"LOGOPEN-1",
	"NAMEFONT-1",
	"NOTEDATE-1",
	"PALTURN-1",
	"PLAINSTART-1",
	"POINTROWS-1",
	"PORTNOW-1",
	"PORTTITLE-1",
	"QUITBOX-1",
	"SORCBOOK-1",
	"SPELLGLOW-1",
	"STORE-CENTRE-1",
	"STORE-FIT-1",
	"VERSPOT-1",
]);

/**
 * Port addition (owner directive 2026-12-23): the message window's text and name fonts at the
 * original Enhanced Editions' sizes (MessageWindow.js styleMessageArea). They are not in fonts.2da
 * because that is GemRB's own file, vendored byte for byte. The faces' own line height (19 at 20 px) is
 * less than their letters need: capitals ran into the line above.
 */
export const EE_EXTRA_FONTS = Object.freeze([
	{ resref: "LOGTEXT", fontName: "NORMAL", pxSize: 20, lineHeight: 22 },
	{ resref: "LOGNAME", fontName: "NORMAL", pxSize: 20, lineHeight: 22 },
	{ resref: "LABEL", fontName: "NORMAL", pxSize: 17, lineHeight: 18 },
	{ resref: "QUESTION", fontName: "NORMAL", pxSize: 20, lineHeight: 26 },
]);

/**
 * Fonts with small capitals in place of small letters, and the plain one that labels have instead (owner request;
 * PLAINLABEL-1). Buttons are in capitals throughout and keep theirs. TOOLFONT is the small bold italic one, in which
 * BG1:EE and BG2:EE write the record, the lists of a shop and some texts; IWD:EE has plain letters there.
 */
export const EE_LABEL_FONTS = Object.freeze({
	STONESML: "LABEL",
	STONEBIG: "LABEL",
	TOOLFONT: "LABEL",
});

/** Texts to read, in the letters of the labels. A smaller box keeps its small ones: it holds more lines so (PAGETEXT-1). */
export const EE_PAGE_FONT = Object.freeze({ from: "NORMAL", to: "LABEL", width: 270, height: 160 });

/** The numbers of the inventory in letters as large as those of its captions (PLAINLABEL-1). */
export const INVENTORY_NUMBERS = Object.freeze({
	GUIINV: Object.fromEntries(
		[56, 57, 58, 85, 86].map((id) => [`2:${0x10000000 + id}`, { from: "NORMAL", to: "LABEL" }]),
	),
});

/**
 * The size a TrueType face is opened at when fonts.2da's own is wrong for the pages (TITLEFONT-1).
 * GemRB asks for 14 px in every row (bg2ee/fonts.2da), but the EE CHU pages are laid out around the
 * REALMS bitmap font, whose letters are exactly twice as wide as the face's at 14 px (H 20 to 10,
 * A 18 to 9, x 20 to 10), so every page title drew at half its size. The other faces match their
 * bitmaps to within two pixels.
 */
export const EE_FACE_SIZES = Object.freeze({ REALMS: 28 });

/** The bar of GUISLDR ends at 192 px of 200, and the knob is 11 px wide (SLIDERSPAN-1). */
export const EE_SLIDER_ENDS = Object.freeze({ GUISLDR: 181 });

/** The id of a label in the window files. */
export const label = (id) => 0x10000000 + id;

/** Picture file of a scroll bar → the pictures of its rod and its knob (BARFRAMES-1). */
export const EE_BAR_FRAMES = Object.freeze({
	GUISCRC: { trough: 5, slider: 4 },
	GUISCRCW: { trough: 5, slider: 4 },
});

/**
 * The lists of the buying and stealing pages (STOREBAR-1): the files put the scroll bars on the frame beside the
 * lists, and their lower ends on the frame below. They stand inside now, at `left` and `right`, 6 px from the
 * frame, and the names of the items end 5 px before them.
 */
export function storeLists(left, right, height) {
	const page = (bars, buttons, labels) => [
		[bars, left, 150, null, height],
		[bars + 1, right, 150, null, height],
		...[0, 1, 2, 3, 4, 5].flatMap((i) => [
			[buttons + i, null, null, left - 105],
			[label(labels[0] + i), null, null, left - 105],
			[buttons + 6 + i, null, null, right - 540],
			[label(labels[1] + i), null, null, right - 540],
		]),
	];
	return { storeBuy: page(11, 51, [18, 30]), storeSteal: page(10, 41, [15, 25]) };
}

/**
 * The page of an item in BG1:EE and BG2:EE (ITEMNAME-1): the name stood small in the corner of the parchment. It stands
 * on the plate under the title now, in place of the icon, and the text begins higher in the room it left.
 */
const itemText = (x, w, note, h) => [
	[label(note), x + 2, 196, w, 20],
	[5, null, 222, null, h],
	[6, null, 222, null, h],
];
export const ITEM_PAGES = {
	item: itemText(351, 429, 11, 315),
	storeItem: itemText(370, 417, 7, 303),
};
const FRAME_GAP = 8;

/** The headings of the two lists of a shop, and of the one list of its other pages, began at the edge of their plates. */
export const HEADING_SHIFTS = {
	"2:45": [10, 0],
	"2:46": [10, 0],
	"4:5": [6, 0],
	"5:5": [6, 0],
	"6:38": [10, 0],
	"6:39": [10, 0],
	"8:14": [6, 0],
};

/** The middle and the size of that plate. */
export const ITEM_PLATE = { x: 433, y: 95, w: 350, h: 52 };

/**
 * Texts with their bars (TEXTBAR-1): a bar, 16 px wide, stands at `x` at the end of a text that begins at `left`. A text
 * given a `top` moves there and a little to the right, clear of the frame.
 */
export const textBars = (rows) =>
	rows.flatMap(([text, bar, left, x, height, top]) => [
		top == null
			? [text, null, null, x + 16 - left]
			: [text, left + FRAME_GAP, top, x + 16 - left - FRAME_GAP, height],
		[bar, x, null, null, height],
	]);

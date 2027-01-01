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
	"CGTITLE-1",
	"DEADOPT-1",
	"DOTS-1",
	"ENHCANCEL-1",
	"DUALNAMES-1",
	"DUALTITLE-1",
	"GRIDBAR-1",
	"HLA-SPARE-1",
	"HEADLINE-1",
	"LEFTPANEL-1",
	"LEVELROOM-1",
	"LOGOPEN-1",
	"NAMEFONT-1",
	"NOTEDATE-1",
	"PALTURN-1",
	"POINTROWS-1",
	"PORTNOW-1",
	"PORTTITLE-1",
	"QUITBOX-1",
	"SORCBOOK-1",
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
	{ resref: "LOGNAME", fontName: "STONESML", pxSize: 16, lineHeight: 22 },
	{ resref: "QUESTION", fontName: "NORMAL", pxSize: 20, lineHeight: 26 },
]);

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

/** Texts with their bars (TEXTBAR-1): a bar, 16 px wide, stands at `x` at the end of a text that begins at `left`. */
export const textBars = (rows) =>
	rows.flatMap(([text, bar, left, x, height]) => [
		[text, null, null, x + 16 - left],
		[bar, x, null, null, height],
	]);

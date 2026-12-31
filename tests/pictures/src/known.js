// SPDX-License-Identifier: GPL-2.0-or-later
// What a scene may log, and what may not fit in it: explained, and no news.

/** Log lines that are explained in docs/engine/verification/known-issues.md. */
export const EXPECTED = new RegExp(
	[
		"Invalid path given|ResolveCase failed|DirExists failed|Couldn't assign function|WebGL|favicon",
		"instant action|actsleep action|Bad signature|GL Driver Message|Ignoring key a|config SavePath",
		"no Web Audio in this host|GemRB\\.log|Could not create a log file|No free channels available",
		"default scrollbar template|COADBAR|STON10?L|missing stats table|PLT plt:\\w+INV could not",
		"PRO '(SPCONEFI)?'|(area|WED) ''|empty resref|'ERROR14'|BAM 'INVBUT' cycle 0",
		"FocusWindow refused: window 0 is not open|missing text strref 61771|MOS .(GENDWRFL|ALORA[LM]|HAFF_[LM]).|BAM .GUIPFC. cycle 0|(BCS 'AR|Script file \"AR)",
		// The boot load screen's bar has no end cap in either EE game (IWD:EE ships none, BG2:EE's
		// GTRBPBAR has none): Progressbar.js warns once per control, and known-issues.md says why.
		"Progressbar drawn without a cap sprite",
		// IWD:EE ships no party-death film: one line names it and the death window follows.
		"Movie \\w+: the game has no movies/",
	].join("|"),
);
/** Art that is another size than its control in the game's own data: `window control`. */
export const KNOWN_ART = new Set([
	"GUIHELP 2 12",
	"GUIHELP 2 13",
	"GUIHELP 2 14",
	"GUIHELP 2 15",
	"GUIW10 0 10",
	"GUIW10 1 6",
	"GUIW10 1 7",
	"GUIW10 1 8",
	"GUIW10 1 9",
	// The message window's scroll arrows: 45×50 art in a 45×46 rect (IWD:EE GUIW10.CHU window 12,
	// controls 0 and 3), drawn as the game draws them in every scene, the dialog window included.
	"GUIW10 12 0",
	"GUIW10 12 3",
	"GUIINV 2 50",
]);
/**
 * Measurements the game's own data explains, with the reason: `window control` → why. The
 * release report leaves these out of its notes, so a note always names something nobody has
 * judged yet. Each row cites the file that says so; a new row needs one.
 */
export const KNOWN_STOCK = new Map([
	[
		"GUIREC 2 268435495",
		"the record window's title label is 748×24 in the CHU with the REALMS BAM font, whose line is 30 (BG2:EE GUIREC.CHU window 2, font ref REALMS): the original overflows the box the same way",
	],
	[
		"GUIOPT 8 1",
		"the autopause sliders sit 40 px apart in a 50 px CHU rect each (BG2:EE GUIOPT.CHU window 8, controls 1/2/3/12): the rects overlap, the drawn tracks and knobs do not",
	],
	[
		"GUIOPT 8 2",
		"the autopause sliders sit 40 px apart in a 50 px CHU rect each (BG2:EE GUIOPT.CHU window 8)",
	],
	[
		"GUIOPT 8 12",
		"the autopause sliders sit 40 px apart in a 50 px CHU rect each (BG2:EE GUIOPT.CHU window 8)",
	],
	[
		"GUIOPT 8 19",
		"BG1:EE GUIOPT.CHU window 8: the fourth slider's 262×50 rect at 486,261 reaches 8 px into the 32×32 button at 744,303",
	],
	[
		"GUIOPT 8 27",
		"BG1:EE GUIOPT.CHU window 8: the fourth slider's 262×50 rect at 486,261 reaches 10 px into the 260×37 label button at 447,301",
	],
	[
		"GUIOPT 9 9",
		"BG2:EE GUIOPT.CHU window 9: the feedback slider's 262×50 rect at 414,199 reaches 6 px into the 180×59 button at 289,243",
	],
	[
		"GUIOPT 10 1",
		"BG1:EE GUIOPT.CHU window 10: a 44×44 auto-pause check box at 388,197 and its 312×53 label button at 439,186 share 14×43 px",
	],
	[
		"GUIOPT 10 3",
		"BG1:EE GUIOPT.CHU window 10: a 44×44 check box at 388,251 and its 312×53 label button at 439,241",
	],
	[
		"GUIOPT 10 5",
		"BG1:EE GUIOPT.CHU window 10: a 44×44 check box at 388,306 and its 312×53 label button at 439,296",
	],
	[
		"GUIOPT 10 25",
		"BG1:EE GUIOPT.CHU window 10: a 44×44 check box at 388,361 and its 312×53 label button at 439,351",
	],
	[
		"GUIOPT 10 30",
		"BG1:EE GUIOPT.CHU window 10: a 312×53 label button at 439,405 and its 44×44 check box at 388,416",
	],
	[
		"GUIWMAP 0 8",
		"BG2:EE GUIWMAP.CHU window 0: the four 49×50 buttons at 842,23 / 940,23 / 843,121 / 942,121 crowd the 79×78 compass at 878,60; the drawn diamonds do not meet",
	],
	[
		"GUIWMAP 0 9",
		"BG2:EE GUIWMAP.CHU window 0: the 49×50 button at 940,23 against the 79×78 compass at 878,60",
	],
	[
		"GUIWMAP 0 11",
		"BG2:EE GUIWMAP.CHU window 0: the 79×78 compass at 878,60 against the 49×50 buttons at 843,121 and 942,121",
	],
]);

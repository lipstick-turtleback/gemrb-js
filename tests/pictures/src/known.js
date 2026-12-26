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
		"FocusWindow refused: window 0 is not open|missing text strref 61771|MOS .(GENDWRFL|ALORA[LM]).|BAM .GUIPFC. cycle 0|(BCS 'AR|Script file \"AR)",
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
	"GUIINV 2 50",
]);

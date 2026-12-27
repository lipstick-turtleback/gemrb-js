// SPDX-License-Identifier: GPL-2.0-or-later
// Port addition: no upstream counterpart (rule 25; CAMPAIGN-1). GemRB has the campaign's name in the save
// (Game.h:275) and an action that only logs (Actions.cpp:7877–7881).

/**
 * A campaign beside the game's own one, as CAMPAIGN.2DA of the Enhanced Editions describes it: a row names the
 * tables that stand in for the game's, and the script, the world map and the film it starts with. Siege of
 * Dragonspear is one. While it is played, whoever asks for `pdialog` gets the campaign's own table; no other
 * code has to know which campaign runs.
 */

/** The game's table → the column that names the campaign's one. */
const TABLE_COLUMNS = Object.freeze({
	INTERDIA: "INTERDIA",
	MASTAREA: "MASTAREA",
	NPCLEVEL: "NPCLEVEL",
	TBPPARTY: "TBPPARTY",
	PDIALOG: "PDIALOG",
	STARTARE: "STARTARE",
	STRTGOLD: "STRTGOLD",
	STARTPOS: "STARTPOS",
	STWEAPON: "STWEAPON",
	"25STWEAP": "25STWEAP",
	XPCAP: "XPCAP",
	XPLIST: "XPLIST",
	INTERACT: "INTERACT",
	YEARS: "YEARS",
	REPUTATI: "REPUTATION",
	CLASTEXT: "CLASTEXT",
	RACETEXT: "RACETEXT",
});

/** The names of files have eight letters at most; SODREPUTATI in the table is SODREPUT.2DA. */
const refOf = (cell) => {
	const ref = String(cell ?? "")
		.trim()
		.toUpperCase()
		.slice(0, 8);
	return ref === "*" ? "" : ref;
};

/**
 * @param {object|null} table CAMPAIGN.2DA, or null when the game has none
 * @param {string} name the campaign, e.g. "SOD"
 * @returns {{ name: string, tables: Map<string, string>, script: string, worldMap: string, movie: string,
 *   title: number } | null} null when the table has no such campaign
 */
export function readCampaign(table, name) {
	const key = String(name ?? "")
		.trim()
		.toUpperCase();
	const row = key && table ? table.getRowIndex(key) : -1;
	if (!(row >= 0)) return null;
	const cell = (column) =>
		table.getColumnIndex(column) < 0 ? "" : refOf(table.queryField(row, column));
	const tables = new Map();
	for (const [own, column] of Object.entries(TABLE_COLUMNS)) {
		const ref = cell(column);
		if (ref && ref !== own) tables.set(own, ref);
	}
	return {
		name: key,
		tables,
		script: cell("WORLDSCRIPT") || "BALDUR",
		worldMap: cell("WORLDMAP") || "WORLDMAP",
		movie: cell("INTRO_MOVIE"),
		title: Number(table.queryFieldSigned(row, "NAME")) || 0,
	};
}

/** The campaigns that this game has, in the table's order. */
export function campaignNames(table) {
	return Array.from({ length: table?.getRowCount() ?? 0 }, (_, row) =>
		String(table.getRowName(row)).toUpperCase(),
	);
}

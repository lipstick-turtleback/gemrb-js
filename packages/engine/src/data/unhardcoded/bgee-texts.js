// SPDX-License-Identifier: GPL-2.0-or-later
// Port addition: rows for unhardcoded/bgee/{strings,gender,modal,guibtact}.2da, from the texts of BG1:EE
/**
 * Port deviation (rule 25; BGEE-STRINGS-1, BGEE-GENDER-1): upstream's two tables for BG1:EE carry string
 * numbers of BG2. In BG1:EE's dialog.tlk they are other texts, mostly whole journal entries, or lie past its end.
 * The game keeps its own copies of these texts together at 24130–24640. The same for the lasting actions of
 * modal.2da (BGEE-MODAL-1), where a thief who looked for traps said "Thanks, Kava.".
 *
 * @module data/unhardcoded/bgee-texts
 */

/** strings.2da: message → its number. */
const MESSAGES = Object.freeze({
	TARGETBUSY: 24535,
	CANTTALKTRANS: 24170,
	GOTSPELL: 24190,
	NOTHINGTOSAY: 24172,
	WORLDMAPCHANGE: 24524,
	SCRIPTPAUSED: 24548,
	AP_TRAP: 24547,
	AP_SPELLCAST: 24546,
	CONTROLLED: 24550,
	OFFHAND_USED: 24144,
	CANT_DROP_ITEM: 24151,
	NOT_IN_OFFHAND: 24153,
	TRACKING: 24542,
	DOOR_NOPICK: 24526,
	CONT_NOPICK: 24526,
	CANTSAVECOMBAT: 24387,
	CANTSAVENOCTRL: 24392,
	PICKPOCKET_NONE: 24521,
	MAYNOTSETTRAP: 24506,
	SNAREFAILED: 24507,
	SNARESUCCEED: 24508,
	NOMORETRAP: 24509,
	DISABLEDMAGE: 24532,
	UNINJURED: 24173,
	INJURED1: 24174,
	INJURED2: 24175,
	INJURED3: 24176,
	INJURED4: 24177,
	SUMMONINGLIMIT: 24529,
	INVFULL: 24146,
	GOTQUESTXP: 24528,
	INVFULL_ITEMDROP: 24106,
	CONT_DUP: 24154,
	CONT_FAIL: 24436,
	BACKSTAB_FAIL: 24520,
	CASTER_LVL_INC: 24540,
	CASTER_LVL_DEC: 24541,
	DEADMAGIC_FAIL: 24519,
	MISCASTMAGIC: 24517,
	WILDSURGE: 24505,
	FAMBLOCK: 24384,
	FAMPROTAGONIST: 24383,
	FAMNOHANDS: 24381,
	NOSEE_NOCAST: 24518,
	CHAOSSHIELD: 24537,
	ATTACK_ROLL_L: 24490,
	NO_RANGED_OFFHAND: 24168,
	CANTTRESTNOCONTROL: 24393,
	PICKPOCKET_INVFUL: 24106,
	// Texts that BG1:EE does not have: no message instead of someone's line from a dialogue.
	TRACKINGFAILED: -1,
	SEQ_DUP: -1,
});

/** gender.2da: token → the numbers for a man and a woman. */
const PRONOUNS = Object.freeze({
	SIRMAAM: [24553, 24554],
	GIRLBOY: [24556, 24555],
	BROTHERSISTER: [24557, 24558],
	LADYLORD: [24560, 24559],
	MALEFEMALE: [24561, 24562],
	HESHE: [24563, 24564],
	HISHER: [24565, 24566],
	HIMHER: [24567, 24566],
	MANWOMAN: [24568, 24569],
	SONDAUGHTER: [24570, 24571],
});

/** modal.2da: action → the numbers for its beginning and its end. */
const MODAL = Object.freeze({
	BARDSONG: [24503, 24504],
	DETECTTRAPS: [24496, 24497],
	TURNUNDEAD: [24499, 24500],
	SHAMANDANCE: [32399, 32400],
});

/** Give the rows of a table that `newRow` answers for their new text. A row that is not there is an error. */
function correctRows(table, name, wanted, newRow) {
	const missing = new Set(wanted);
	const lines = table.split("\n").map((line) => {
		const key = line.trim().split(/\s+/)[0];
		const row = newRow(key, line);
		if (row === null) return line;
		missing.delete(key);
		return row;
	});
	if (missing.size) throw new Error(`${name}: no row ${[...missing].join(", ")}`);
	return lines.join("\n");
}

export const correctMessages = (table, messages = MESSAGES, path = "bgee/strings.2da") =>
	correctRows(table, path, Object.keys(messages), (key) =>
		Object.hasOwn(messages, key) ? `${key} ${messages[key]}` : null,
	);

/** The rows with PRO_ are the same words for the protagonist. */
export const correctPronouns = (table) =>
	correctRows(table, "bgee/gender.2da", Object.keys(PRONOUNS), (key, line) => {
		const words = PRONOUNS[key.replace(/^PRO_/, "")];
		return words ? [key, line.trim().split(/\s+/)[1], ...words].join(" ") : null;
	});

export const correctModal = (table, messages = MODAL, path = "bgee/modal.2da") =>
	correctRows(table, path, Object.keys(messages), (key, line) => {
		if (!Object.hasOwn(messages, key)) return null;
		const [name, spell, action, , , ...rest] = line.trim().split(/\s+/);
		return [name, spell, action, ...messages[key], ...rest].join(" ");
	});

/** wildmag.2da: what a wild surge says. Its numbers are written in base 16. */
export function correctSurges(table, texts) {
	const rows = table.replace(/^(\d+\s+\S+\s+)(0x[0-9a-f]+)/gim, (_row, before, ref) => {
		const own = texts[Number(ref)];
		if (own === undefined) throw new Error(`wildmag.2da: no text for ${ref}`);
		return before + own;
	});
	if (rows === table) throw new Error("wildmag.2da: no row with a text");
	return rows;
}

/** guibtact.2da: the tip of the button for the shaman's dance. */
export const correctActions = (table, tip = 32398, path = "bgee/guibtact.2da") =>
	correctRows(table, path, ["Dance"], (key, line) =>
		key === "Dance" ? line.replace(/\b103117\b/, tip) : null,
	);

/** magesch.2da: the name, the description and the capitalized name of the wild mage. */
export const correctSchools = (table, texts, path) =>
	correctRows(table, path, ["WILDMAGE"], (key, line) =>
		key === "WILDMAGE" ? [key, ...texts, line.trim().split(/\s+/).at(-1)].join(" ") : null,
	);

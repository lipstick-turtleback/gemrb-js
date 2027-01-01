// SPDX-License-Identifier: GPL-2.0-or-later
// Port addition: rows for unhardcoded/{bg2ee,bgee}/avatars.2da, from the animation INI files of the games
/**
 * Port deviation (rule 25; CREATUREART-1): rows of unhardcoded/bg2ee/avatars.2da which do not fit the
 * art of the games. BG1:EE has the same table, and its INI files say the same for each of these rows, but for the planetar
 * (0x7F3C): there it is the old art under a glow, drawn from MASG, and here MASG alone in both. The game tells the art of every creature itself, in one INI file for each animation
 * (IESDP, ini_anim; NearInfinity's avatars-bg2ee.2da agrees); GemRB's rows come from the first release.
 * Where the INI files and the art disagree the art decides, so gnolls, hobgoblins and kobolds stay as they are:
 * their art is marked for coloring, whatever `false_color` says.
 *
 * @module data/unhardcoded/bg2ee-creatures
 */

const ROWS = Object.freeze([
	// Demogorgon's art has its own colors
	"0x1300     MDEM       MDEM       MDEM       MDEM       20         4          1          *",
	// women among the dwarves have art of their own
	"0x5012     CDFB1      CDFB2      CDFB3      CDFC4      0          2          0          S",
	// an elf in plate was a human
	"0x5101     CEMB1      CEMB2      CEMB3      CEMF4      0          2          0          M",
	"0x5112     CDFB1      CDFB2      CDFB3      CDFF4      0          2          0          S",
	"0x5212     CDFW1      CDFW2      CDFW3      CDFW4      0          2          0          S",
	// thieves and bards: the hooded art at every armor level
	"0x5300     CHMT1      CHMT2      CHMT3      CHMT4      0          2          0          L",
	"0x5301     CEMT1      CEMT2      CEMT3      CEMT4      0          2          0          M",
	"0x5302     CDMT1      CDMT2      CDMT3      CDMT4      0          2          0          S",
	"0x5303     CIMT1      CIMT2      CIMT3      CIMT4      0          2          0          S",
	"0x5310     CHFT1      CHFT2      CHFT3      CHFT4      0          2          0          N",
	"0x5311     CEFT1      CEFT2      CEFT3      CEFT4      0          2          0          M",
	"0x5312     CDFT1      CDFT2      CDFT3      CDFT4      0          2          0          S",
	"0x5313     CIFT1      CIFT2      CIFT3      CIFT4      0          2          0          S",
	"0x6012     CDFB1      CDFB2      CDFB3      CDFC4      0          2          0          S",
	"0x6112     CDFB1      CDFB2      CDFB3      CDFF4      0          2          0          S",
	"0x6212     CDFW1      CDFW2      CDFW3      CDFW4      0          2          0          S",
	"0x6214     CDFW1      CDFW2      CDFW3      CDFW4      0          2          0          S",
	"0x6300     CHMT1      CHMT2      CHMT3      CHMT4      0          2          0          L",
	"0x6301     CEMT1      CEMT2      CEMT3      CEMT4      0          2          0          M",
	"0x6302     CDMT1      CDMT2      CDMT3      CDMT4      0          2          0          S",
	"0x6303     CIMT1      CIMT2      CIMT3      CIMT4      0          2          0          S",
	"0x6304     CDMT1      CDMT2      CDMT3      CDMT4      0          2          0          S",
	"0x6305     CHMT1      CHMT2      CHMT3      CHMT4      0          2          0          L",
	"0x6310     CHFT1      CHFT2      CHFT3      CHFT4      0          2          0          N",
	"0x6311     CEFT1      CEFT2      CEFT3      CEFT4      0          2          0          M",
	"0x6312     CDFT1      CDFT2      CDFT3      CDFT4      0          2          0          S",
	"0x6313     CIFT1      CIFT2      CIFT3      CIFT4      0          2          0          S",
	"0x6314     CIFT1      CIFT2      CIFT3      CIFT4      0          2          0          S",
	"0x6315     CHFT1      CHFT2      CHFT3      CHFT4      0          2          0          N",
	// the skeleton's art is marked for coloring and was drawn in the bright yellow of the marks
	"0x6403     MSKL1      MSKL1      MSKL1      MSKL1      6          2          0          M",
	// creatures drawn as whatever stands above them in the table
	"0x7314     MFIE       MFIE       MFIE       MFIE       4          2          G3         *",
	// the old art of the solar and the planetar has a black haze painted around it
	"0x7F3B     MSOG       MSOG       MSOG       MSOG       4          2          1          *",
	"0x7F3C     MASG       MASG       MASG       MASG       4          2          1          *",
	// a ghast had the red palette of the row before it (GHAST-1)
	"0x7701     MGHL       MGHL       MGHL       MGHL       14         2          RE         *",
	"0x7702     MGHL       MGHL       MGHL       MGHL       14         2          GA         *",
	"0x7604     MSPI       MSPI       MSPI       MSPI       14         2          WA         *",
	"0x7802     MSLI       MSLI       MSLI       MSLI       14         2          BL         *",
	"0x7F3F     MFIG       MFIG       MFIG       MFIG       4          3          G1         *",
	"0x7F40     MGLM       MGLM       MGLM       MGLM       4          2          1          *",
	"0x7F41     MDJL       MDJL       MDJL       MDJL       4          2          E1         *",
	"0x7F42     NIRO       NIRO       NIRO       NIRO       4          2          RD         *",
	"0x7F43     MOTY       MOTY       MOTY       MOTY       4          2          Y1         *",
	"0x7F44     MFIG       MFIG       MFIG       MFIG       4          3          1          *",
	"0x7F50     MMST       MMST       MMST       MMST       19         2          NI         *",
	"0x7F51     MMST       MMST       MMST       MMST       19         2          HA         *",
	"0x7F52     NSAI       NSAI       NSAI       NSAI       4          2          G1         *",
	"0x7F53     NSAI       NSAI       NSAI       NSAI       4          2          R1         *",
	"0x7F54     NSAI       NSAI       NSAI       NSAI       4          2          D1         *",
	"0x7F55     NSOL       NSOL       NSOL       NSOL       4          2          C1         *",
	"0x7F56     MFIG       MFIG       MFIG       MFIG       4          3          1          *",
	"0x7F60     MSNK       MSNK       MSNK       MSNK       4          2          W1         *",
	"0x7F61     MFIG       MFIG       MFIG       MFIG       4          3          1          *",
	// a harlot was a zombie and a rat a slave; the fighting harlot has no art of her own in any of the games
	"0x7D04     NPRO       NPRO       NPRO       NPRO       18         2          0          *",
	"0xCC04     ARAT       ARAT       ARAT       ARAT       3          1          1          *",
	"0xE265     MBOA       MBOA       MBOA       MBOA       9          2          1          *",
	"0xE266     MBRH       MBRH       MBRH       MBRH       9          5          1          *",
]);

const idOf = (line) => (/^0x/i.test(line) ? Number.parseInt(line, 16) : Number.NaN);

/** avatars.2da with `rows` in place of those of the same number, new ones where their number belongs. */
export function correctCreatures(text, rows = ROWS) {
	const lines = text.split("\n");
	for (const row of rows) {
		const id = idOf(row);
		const same = lines.findIndex((line) => idOf(line) === id);
		if (same >= 0) lines[same] = row;
		else lines.splice(lines.findLastIndex((line) => idOf(line) < id) + 1, 0, row);
	}
	return lines.join("\n");
}

/**
 * Port deviation (rule 25; DOLLART-1): upstream's bg2ee/pdolls.2da shows women among the dwarves as men, gnomes as
 * halflings and mages of both as thieves, and puts thieves into a fighter's armor. The game has a figure for each: C, the race, the sex,
 * the class and the armor (IESDP, ini_anim: [resref_paperdoll][armor]INV). Halflings have no mage. Monks have one
 * figure for all armor. The row's last cell, the size of the equipment, was right.
 * @param {string} table upstream's pdolls.2da
 */
export function correctDolls(table) {
	return table
		.replace(
			/^(0x[56]([0-3])([01])([0-5])\s+)\S.*?(\S)[ \t]*$/gm,
			(row, id, kind, sex, race, size) => {
				const art = `C${"HEDIGO"[race]}${"MF"[sex]}${"CFWT"[kind]}`;
				if (/CI.W/.test(art)) return row;
				return `${id}${[1, 2, 3, 4].map((armor) => `${art}${armor}INV   `).join("")}${size}`;
			},
		)
		.replace(/^(0x(?:6402|6500|6510)\s+)(\S+\s+)\S+\s+\S+\s+\S+\s+/gm, "$1$2$2$2$2");
}

/**
 * Port deviation (rule 25; STEPCOUNT-1): the last column of walksnd.2da counts the step sounds, and BG2:EE has
 * two for the kobold (WAL_26, WAL_26A; the xvart and goblin rows say 2) and one for the small familiar
 * (WAL_PS). Upstream's bg2ee/walksnd.2da says 4 for both. BG1:EE has the same two for the kobold and none for the familiar. Other games ship other sounds.
 * @param {string} table upstream's walksnd.2da
 */
export function correctSteps(table) {
	return table
		.replace(/^(KOBOLD\s.*\s)4[ \t]*$/m, "$12")
		.replace(/^(FAMILIAR\s.*\s)4[ \t]*$/m, "$11");
}

/**
 * Port deviation (rule 25; HITPUFF-1): upstream's bg2ee/shtable.2da leaves four kinds of hit without a picture. The
 * Enhanced Edition draws a puff of gold, dark grey or green, from three projectile records, and a white
 * swirl (IESDP, op141-bgee: types 32 to 34 and 37).
 * @param {string} table upstream's shtable.2da
 */
export function correctHits(table) {
	return [
		[32, "SPBOOM1"],
		[33, "SPBOOM2"],
		[34, "SPBOOM3"],
		[37, "SHAIR"],
	].reduce(
		(text, [row, art]) => text.replace(new RegExp(`^${row}[ \\t]*$`, "m"), `${row}    ${art}`),
		table,
	);
}

/**
 * The corrections above for the tables of one Enhanced Edition. GemRB's tables are the same for all of them, and so are these.
 * @param {Record<string, any>} tables the vendored set
 * @param {string} shadows upstream's shadows.2da
 * @param {readonly string[]} [own] rows of creatures that only this game has
 */
export const correctArt = (tables, shadows, own = []) => ({
	// DOOMSHADOW-1: the EE animation INIs leave these two shadows empty.
	"shadows.2da": shadows.replace(/^0x640[56]\s+CSHD.*\n/gm, ""),
	"avatars.2da": correctCreatures(correctCreatures(tables["avatars.2da"]), own),
	"pdolls.2da": correctDolls(tables["pdolls.2da"]),
	"shtable.2da": correctHits(tables["shtable.2da"]),
	"walksnd.2da": correctSteps(tables["walksnd.2da"]),
});

/** stances.2da with more poses drawn as another: [number, pose, the pose drawn instead]. */
export const addStances = (table, rows) =>
	table.replace(/^([ \t]+STANCE[ \t]+OVERRIDE.*\n)/m, (head) => {
		const more = rows.map(([id, from, to]) => `0x${id.toString(16)}     ${from}         ${to}\n`);
		return head + more.join("");
	});

// SPDX-License-Identifier: GPL-2.0-or-later
/**
 * Regenerate the vendored GemRB `unhardcoded/` engine tables.
 *
 * GemRB ships game-configuration data (2DA/IDS tables, .pro effect files,
 * GUI chus) that is **not part of any game install** — the real GemRB
 * mounts `unhardcoded/<gameType>` and `unhardcoded/shared` as the lowest
 * priority resource sources (Interface.cpp:393-402). We vendor them as JS
 * data modules so hosts have zero filesystem assumptions.
 *
 * Reads from the local upstream checkout (default: _refs_/gemrb-master,
 * pinned zip: _refs_/gemrb-master.zip, upstream commit
 * 874bf8de63c31a2ef9459548857f9b638f417774). Run from the repo root:
 *
 *   node scripts/vendor-unhardcoded.mjs [srcDir] [outDir]
 *
 * CONTRACT (VENDOR-DRIFT-1): the output is byte-identical to
 * `packages/engine/src/data/unhardcoded/`, so a regeneration is a reviewable
 * no-op and a diff is always a real change. That means this script owns three
 * things a naive copy would lose — the SPDX line every sibling carries, the
 * multi-line `{ b64 }` shape (what biome formats the payload to), and the two
 * hand-written pieces in `index.js` (BG:EE's `skills.2da` correction and the
 * `IWDEE_GUI_ART_SCALE` re-export), which are declared below as data. Prove
 * the contract with:
 *
 *   node scripts/vendor-unhardcoded.mjs "" _tmp_/gen \
 *     && diff -r _tmp_/gen packages/engine/src/data/unhardcoded
 *
 * (`""` keeps the default source directory.)
 *
 * Text-format files (.2da/.ids/.ini, must be pure ASCII) are stored as
 * template-string literals so they stay greppable in git; everything else
 * (.pro/.spl/.vvc/.chu) as base64.
 */

import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const SRC = process.argv[2] || "_refs_/gemrb-master/gemrb/unhardcoded";
const OUT = process.argv[3] || "packages/engine/src/data/unhardcoded";
const TEXT_EXT = new Set(["2da", "ids", "ini"]);
const BT = String.fromCharCode(96); // backtick, via code point to keep this file parseable
// Optional third element = allowlist of files to vendor from that dir.
// GemRB mounts the whole `unhardcoded/<GameType>` dir, then `unhardcoded/shared`,
// as the lowest-priority sources (Interface.cpp:393–402), so each game-type dir
// is vendored whole. The classic-BG2 dir carries tables the original data lacks
// (clsrcreq, racethac, stylbonu, HPBARB, the k_m_* kit lists, ...).
const DIRS = [
	// BG1PROF-1 (wave 17): classic BG1's own set, 163 files. Upstream mounts
	// `unhardcoded/<GameType>` per game (Interface.cpp:395), and bg1's gemrb.ini:143
	// sets RandomBanterDialogs = 1 where bg2/gemrb.ini:144 sets 0.
	["bg1", "UNHARDCODED_BG1"],
	["bg2ee", "UNHARDCODED_BG2EE"],
	["bg2", "UNHARDCODED_BG2"],
	// Phase 7 item 1 (r1961): the IWD2 set, 474 files. Same licence exception as
	// the two above — GemRB's own engine-distribution tables, never game bytes.
	["iwd2", "UNHARDCODED_IWD2"],
	// Phase 8 item 1 (r2020): the PST set, 305 files — the tables PST's install lacks
	// (the 3ED-ish `efftext`/`drmtxt2` pair, the PS-specific `pst*` tables and the
	// `MPALETTE.bmp` the games share). Mounted for `GameType=pst` only (rule 15).
	["pst", "UNHARDCODED_PST"],
	// r2275: the classic IWD set, 387 files. The IWD:EE profile builds on it as upstream
	// built bgee on bg1: every bg2ee file wins an overlap, and the iwd-only files fill in
	// the rest (data/unhardcoded/index.js composes UNHARDCODED_IWDEE; decisions.md r2275).
	["iwd", "UNHARDCODED_IWD"],
	// UNHARDCODED-HOW-1 (wave 22): Heart of Winter's own set, 390 files / 340 475 bytes. It is
	// close to `iwd` but not a copy — 386 names in common of which 372 are byte-identical and
	// 14 differ (avatars.2da, clab{drui,pala,rngr}.2da, damage.2da, effects.ids, gemrb.ini,
	// overlay.2da, pdolls.2da, pictures.2da, savegame.2da, strings.2da, terrain.2da,
	// walksnd.2da), `how` adds four files `iwd` lacks (difflvls.2da, fatiimm.spl, island00.2da,
	// poisimm.spl, 1 234 bytes) and lacks `iwd`'s mpal256.bmp. Upstream mounts the whole dir
	// (Interface.cpp:395), so it is vendored whole rather than composed from iwd: a composition
	// would have to subtract mpal256.bmp to stay faithful.
	["how", "UNHARDCODED_HOW"],
	// r2276: upstream's own BG:EE set (183 files), selected by engine.lua engine_mode = 0.
	["bgee", "UNHARDCODED_BGEE"],
	["shared", "UNHARDCODED_SHARED"],
];

// Hand-written pieces of the generated `index.js` that no upstream file contains. They live here
// so a regeneration reproduces the checked-in tree byte for byte; `index.js` is output, never
// edited by hand (VENDOR-DRIFT-1).
//
// Port correction to unhardcoded/bgee/skills.2da:1–10. BG:EE's TLK uses different references for
// the four split stealth and trap rows. Keep the original table's priority so installed overrides
// still win.
const BGEE_SKILLS_2DA = `2DA V1.0
-1
                 DESC_REF    CAP_REF     ID
PICK_POCKETS     9597        9463        29
OPEN_LOCKS       9598        9460        26
FIND_TRAPS       9599        9462        28
MOVE_SILENTLY    24332       24183       27
HIDE_IN_SHADOWS  24334       24184       135
DETECT_ILLUSION  24335       24185       136
SET_TRAPS        24336       24186       137
`;
const BGEE_CORRECTION = `import { UNHARDCODED_BG1 as bg1 } from "./bg1.js";
import { UNHARDCODED_BGEE as bgee } from "./bgee.js";
import { correctActions, correctMessages, correctModal, correctPronouns } from "./bgee-texts.js";
import { withEquipWeapon, withoutRows, withPointSequencer } from "./rows.js";
import { UNHARDCODED_SHARED as shared } from "./shared.js";

// Port correction to unhardcoded/bgee/skills.2da:1–10. BG:EE's TLK
// uses different references for the four split stealth and trap rows.
// Keep the original table's priority so installed overrides still win.
export const UNHARDCODED_BGEE = Object.freeze({
	...bgee,
	...correctArt(bgee),
	"gender.2da": correctPronouns(bgee["gender.2da"]),
	"guibtact.2da": correctActions(bgee["guibtact.2da"]),
	"modal.2da": correctModal(bgee["modal.2da"]),
	"skills.2da": \`${BGEE_SKILLS_2DA}\`,
	"effects.ids": withPointSequencer(bgee["effects.ids"]),
	"gemact.ids": withEquipWeapon(bgee["gemact.ids"]),
	// PRORAYS-1: GemRB's rows call these two its own LIGHTB and LIGHTBNB. The game has another LIGHTB, one that sends out
	// number 205, so it sent out itself without end. The game's own rows are right: LIGHTGRN and LIGHTNB.
	"gemprjtl.ids": withoutRows(bgee["gemprjtl.ids"], [205, 206]),
	// BGEE-SPLKN-1: upstream has those of BG2 here, where a new mage knows 40 spells of nine levels.
	"splbrdkn.2da": bg1["splbrdkn.2da"],
	"splwizkn.2da": shared["splwizkn.2da"],
	"strings.2da": correctMessages(bgee["strings.2da"]),
});`;
// Port correction to unhardcoded/shared/defaults.ini:42 (DIFFSTART-2). The options slider counts from
// 0 (Actor.cpp:1603–1604 adds the 1), so upstream's 3 starts every new game on Hard: enemies do half
// as much damage again. Core Rules, which the 3 meant, is 2.
// And to defaults.ini:54 (KEYSCROLL-1): 64 pixels a frame is 3840 a second at 60 frames, and past the
// end of the options slider, which then stores 0. GemRB's own demo ships 16 (demo/gem-demo.ini:13).
// And two switches that only BG2:EE's feedback page has (DEADOPT-1), so that the choice is saved.
// And the infravision of the group (INFRAOPT-1): a switch the player turns on, where upstream's is on.
const CORRECTIONS = {
	"shared/defaults.ini": [
		[
			"Difficulty Level = 3",
			"Difficulty Level = 2         ; port correction: Core Rules, counted from 0 (was 3, Hard)",
		],
		[
			"Keyboard Scroll Speed = 64",
			"Keyboard Scroll Speed = 20   ; port correction: inside the slider's 0-50 (was 64)",
		],
		[
			"Infravision = 1",
			"Infravision = 0              ; port correction: the player turns it on (was 1)",
		],
		[
			"Weather = 1\n",
			"Weather = 1\nColored Markers = 0          ; port addition: BG2:EE's feedback page\nEnable Confirmation = 1      ; port addition: BG2:EE's feedback page\n",
		],
	],
};
// iwdee.js is hand-written (r2275) and exports one extra constant, so its re-export line is not
// the plain shape the loop below emits.
// CREATUREART-1: rows of bg2ee/avatars.2da that BG2:EE's own files contradict, in a hand-written module.
const BG2EE_CORRECTION = `import { UNHARDCODED_BG2EE as bg2ee } from "./bg2ee.js";
import { BG2EE_LOAD_SCREEN } from "./bg2ee-load.js";
import { correctCreatures, correctDolls, correctHits, correctSteps } from "./ee-creatures.js";

// CREATUREART-1, DOLLART-1, HITPUFF-1, STEPCOUNT-1: GemRB's tables are the same for both games, and so are the corrections.
const correctArt = (tables) => ({
	// DOOMSHADOW-1: the EE animation INIs leave these two shadows empty.
	"shadows.2da": shared["shadows.2da"].replace(/^0x640[56]\\s+CSHD.*\\n/gm, ""),
	"avatars.2da": correctCreatures(tables["avatars.2da"]),
	"pdolls.2da": correctDolls(tables["pdolls.2da"]),
	"shtable.2da": correctHits(tables["shtable.2da"]),
	"walksnd.2da": correctSteps(tables["walksnd.2da"]),
});

export const UNHARDCODED_BG2EE = Object.freeze({
	...bg2ee,
	...correctArt(bg2ee),
	"effects.ids": withPointSequencer(bg2ee["effects.ids"]),
	"gemact.ids": withEquipWeapon(bg2ee["gemact.ids"]),
	// DMGTEXT-1: GemRB's numbers say "History of Halruaa" and "History of Luiren" for the fire and cold of magic, and
	// a ranger who finds no tracks asks "What do ye want, groundling?".
	"strings.2da": correctMessages(
		bg2ee["strings.2da"],
		{ DMG_MAGICFIRE: 103092, DMG_MAGICCOLD: 103093, TRACKINGFAILED: 72749 },
		"bg2ee/strings.2da",
	),
	// BG2EE-LOADBAR-1: the vendored window asks for \`COADBAR\`, which BG2:EE does not ship
	// (\`COADBAR_\` is a single 70 × 61 frame, not the 200-frame bar), so its loading screen drew
	// no progress at all. This one is the game's own art — see bg2ee-load.js.
	"guils.chu": BG2EE_LOAD_SCREEN,
});`;
const IWDEE_EXPORT = `export { IWDEE_GUI_ART_SCALE, UNHARDCODED_IWDEE } from "./iwdee.js";`;
const PSTEE_EXPORT = `export { PSTEE_GUI_ART_SCALE, PSTEE_OVERRIDE, UNHARDCODED_PSTEE } from "./pstee.js";`;

const HEADER = (name, srcDir) => `// SPDX-License-Identifier: GPL-2.0-or-later
// Upstream: unhardcoded/${srcDir}/ (vendored GemRB engine tables, not game data)
// Vendored verbatim from GemRB (GPL-2.0-or-later)
// ${BT}unhardcoded/${srcDir}/${BT} of the pinned upstream checkout (commit
// 874bf8de63c31a2ef9459548857f9b638f417774; see README "Upstream GemRB").
// These are GemRB's own engine-distribution files, not game data — the real
// engine mounts them as lowest-priority resource sources (Interface.cpp:328-401).
//
// GENERATED by scripts/vendor-unhardcoded.mjs — do not edit.
// Values: plain string = ASCII text file content; { b64 } = binary bytes.

export const ${name} = Object.freeze({
`;

// The output directory may be a scratch path (the proof command); create it so the run is
// one command, not two.
mkdirSync(OUT, { recursive: true });

let totalBytes = 0;
for (const [dir, name, allowlist] of DIRS) {
	const srcDir = join(SRC, dir);
	const entries = readdirSync(srcDir, { withFileTypes: true })
		// Only files are mountable resources; upstream keeps a few subdirectories beside the
		// tables (e.g. `unhardcoded/pst/source/baldur.baf`, the script's own source), and a
		// directory entry is not something ResourceManager can open by resref.
		.filter((entry) => {
			if (entry.isFile()) return true;
			console.warn(`vendor-unhardcoded: skipping non-file ${dir}/${entry.name}`);
			return false;
		})
		.map((entry) => entry.name)
		.filter((f) => f !== ".DS_Store")
		.filter((f) => !allowlist || allowlist.includes(f))
		.sort((a, b) => a.localeCompare(b));
	const parts = [HEADER(name, dir)];
	for (const file of entries) {
		const bytes = readFileSync(join(srcDir, file));
		const ext = file.slice(file.lastIndexOf(".") + 1).toLowerCase();
		let value;
		if (TEXT_EXT.has(ext)) {
			let text = bytes.toString("latin1");
			for (const correction of CORRECTIONS[`${dir}/${file}`] ?? []) {
				if (!text.includes(correction[0]))
					throw new Error(`${dir}/${file}: nothing to correct ("${correction[0]}")`);
				text = text.replace(...correction);
			}
			if (/[\x80-\xff]/.test(text)) {
				throw new Error(`${dir}/${file}: text-format file is not pure ASCII`);
			}
			if (text.includes("\r")) throw new Error(`${dir}/${file}: unexpected CR`);
			// Wrap in a JS template literal; escape \, ` and ${.
			const escaped = text.replace(/\\/g, "\\\\").replace(/`/g, "\\`").replace(/\$/g, "\\$");
			value = [BT, escaped, BT].join("");
		} else {
			// Multi-line, comma-terminated: the shape biome gives a generated payload, kept here
			// so the output needs no formatter pass to match the checked-in tree.
			value = `{\n\t\tb64: "${bytes.toString("base64")}",\n\t}`;
		}
		parts.push(`\t"${file}": ${value},\n`);
		totalBytes += bytes.length;
	}
	parts.push("});\n");
	const out = parts.join("");
	writeFileSync(join(OUT, `${dir}.js`), out);
	console.log(`${dir}.js: ${entries.length} files, ${out.length} bytes of source`);
}

// The index lists every vendored set from DIRS in name order, with the two composed pieces in
// their alphabetical slots, so the file is a function of this script alone.
// iwdee.js is hand-written (r2275, composed from iwd + bg2ee + four adapted files) and has no
// upstream directory to copy, but its re-export line belongs in the generated index at its
// alphabetical slot: one slot without a source dir. pstee.js (PST:EE, composed from pst the same
// way, decisions.md 2026-12-14) is the second.
const INDEX_SLOTS = [
	...DIRS.map(([dir, name]) => [dir, name]),
	["iwdee", "UNHARDCODED_IWDEE"],
	["pstee", "UNHARDCODED_PSTEE"],
];
const exportsList = INDEX_SLOTS.sort(([a], [b]) => a.localeCompare(b)).map(([dir, name]) => {
	// The composition is separated from its neighbours by one blank line; the plain
	// re-exports run together, which is what the checked-in file has always looked like.
	if (dir === "bg2ee") return `\n${BG2EE_CORRECTION}`; // the next piece brings its own blank line
	if (dir === "bgee") return `\n${BGEE_CORRECTION}\n`;
	if (dir === "iwdee") return IWDEE_EXPORT;
	if (dir === "pstee") return PSTEE_EXPORT;
	return `export { ${name} } from "./${dir}.js";`;
});
writeFileSync(
	join(OUT, "index.js"),
	`// SPDX-License-Identifier: GPL-2.0-or-later
// Upstream: unhardcoded/ (vendored GemRB engine tables, not game data)
/**
 * Vendored GemRB unhardcoded/ engine tables (see sibling files for
 * provenance; scripts/vendor-unhardcoded.mjs regenerates them).
 * Mounted as lowest-priority resource sources by createGameSources().
 *
 * @module data/unhardcoded
 */

${exportsList.join("\n")}
`,
);
console.log(`total vendored source bytes: ${totalBytes}`);

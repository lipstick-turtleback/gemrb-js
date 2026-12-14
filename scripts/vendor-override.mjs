// SPDX-License-Identifier: GPL-2.0-or-later
/**
 * Regenerate the vendored GemRB `override/<gameType>/` data.
 *
 * GemRB mounts `GemRBOverridePath/override/<GameType>` and `override/shared`
 * **above** the game files (Interface.cpp:347–360, before `Data`, the CD paths
 * and `chitin.key`), which is why a file there shadows the same resource inside
 * the game's BIFs. These are GemRB's own engine-distribution files (GPL-2.0
 * bytes), not game data, so vendoring them as JS modules keeps hosts free of
 * filesystem assumptions the way `unhardcoded/` already is.
 *
 * The BG2:EE `itemtype.2da` here is the one that matters for the port: BG2:EE
 * ships its own `itemtype.2da` with TAKESOUND/DROPSOUND/SLOT columns, and
 * `Interface::InitItemTypes` (Interface.cpp:2676–2701) needs the slot-bitmask
 * matrix — the override is how upstream supplies it, so `ItemTypes` ends up 39
 * (the override's row count), not BG2:EE's 74.
 *
 * Reads from the local upstream checkout (default: _blobs_/gemrb-master, pinned
 * zip: _blobs_/gemrb-master.zip, upstream commit
 * cf82209b9b668ffb3ff888dc64080214044cc304). Run from the repo root:
 *
 *   node scripts/vendor-override.mjs [srcDir] [outDir]
 *
 * CONTRACT (VENDOR-DRIFT-1): the output is byte-identical to
 * `packages/engine/src/data/override/`, so a regeneration is a reviewable no-op. The
 * script therefore owns the SPDX line every sibling carries and the multi-line
 * `{ b64 }` shape biome formats a payload to. Prove it with:
 *
 *   node scripts/vendor-override.mjs "" grb-tmp/gen-override \
 *     && for f in grb-tmp/gen-override/*.js; do \
 *          diff "$f" "packages/engine/src/data/override/$(basename "$f")" || exit 1; done
 *
 * Text-format files (.2da/.ids/.ini/.bcs/.vvc) are stored as template-string
 * literals so they stay greppable in git; everything else (.pro) as base64.
 */

import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const SRC = process.argv[2] || "_blobs_/gemrb-master/gemrb/override";
const OUT = process.argv[3] || "packages/engine/src/data/override";
// Directories under override/ carry CMake build plumbing beside the resources; it is not a
// resource and must never be vendored (bg1 ships one).
const NOT_A_RESOURCE = new Set(["CMakeLists.txt", ".DS_Store"]);

// Every upstream `override/<type>` directory is vendored (the last, `pst`, in wave 23).
const DIRS = [
	["bg2ee", "OVERRIDE_BG2EE"],
	["bg2", "OVERRIDE_BG2"],
	// OVR-BG1-1 (wave 18): classic BG1's own override set. Upstream mounts
	// `override/<GameType>` above the game files (Interface.cpp:347–360), so without this key a
	// BG1 game sees only `override/shared`. Two resources; the directory's CMakeLists.txt is
	// build plumbing and is skipped (NOT_A_RESOURCE).
	["bg1", "OVERRIDE_BG1"],
	// Phase 7 item 1 (r1961): IWD2 is being ported now, so its engine tables join —
	// efftext.2da (the 3ED effect-text table) and skillrac.2da (the skill/race map) are
	// what the game itself lacks, plus the empty drmtxt2.2da placeholder.
	//
	// The fourth upstream file, `41parena.bcs`, is 781 KB of *compiled bytecode* — 3/4 of
	// the whole vendored payload and the least reviewable bytes in the repo — and no
	// engine code anywhere names it (it is the IWD2 arena's script, loaded by resref).
	// It is allowlisted out for repo weight; add `"41parena.bcs"` to this row's list to
	// vendor it whole (see decisions.md, r1961).
	["iwd2", "OVERRIDE_IWD2", ["drmtxt2.2da", "efftext.2da", "skillrac.2da"]],
	// r2276: BG:EE — upstream's override/bgee is the single EE-engine wildmag.2da.
	["bgee", "OVERRIDE_BGEE"],
	// OVR-HOW-1 (wave 22): classic IWD and Heart of Winter. Three files each — baldur.bcs (994
	// B), drmtxt2.2da (0 B) and efftext.2da (225 B) — and the two directories are byte-identical
	// to each other, so the key buys presence, exactly like OVR-BG1-1's bg1 row. Keying only
	// `how` would leave classic IWD on `override/shared` while HOW got IWD's own bytes.
	["iwd", "OVERRIDE_IWD"],
	["how", "OVERRIDE_HOW"],
	// OVR-HOW-1 (wave 23), the last of the nine: PST's own override directory. 7 files,
	// 13 135 B of payload, six of them unique to this pack — `drmtxt2.2da` is the empty
	// placeholder iwd/iwd2/how also carry. `ar1200.ini` is CRLF and is stored as base64 so the
	// bytes stay exact (see the encoding note below).
	["pst", "OVERRIDE_PST"],
	["shared", "OVERRIDE_SHARED"],
];
// .bcs and .vvc stay binary: these copies are compiled/binary despite the
// text-looking extensions (minorglb.vvc is not pure ASCII).
const TEXT_EXT = new Set(["2da", "ids", "ini"]);

const HEADER = (name, srcDir) => `// SPDX-License-Identifier: GPL-2.0-or-later
// Upstream: gemrb/override/${srcDir}/ — GemRB engine-distribution data, vendored verbatim
// (GPL-2.0-or-later)
// \`override/${srcDir}/\` of the pinned upstream checkout (commit
// cf82209b9b668ffb3ff888dc64080214044cc304; see README "Upstream GemRB").
// These are GemRB's own engine-distribution files, not game data — the real
// engine mounts them ABOVE the game files (Interface.cpp:347–360), so a file
// here shadows the same resource in the game's BIFs.
//
// GENERATED by scripts/vendor-override.mjs — do not edit.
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
		.filter((entry) => {
			if (entry.isFile()) return true;
			console.warn(`vendor-override: skipping non-file ${dir}/${entry.name}`);
			return false;
		})
		.map((entry) => entry.name)
		.filter((f) => !NOT_A_RESOURCE.has(f))
		.filter((f) => !allowlist || allowlist.includes(f))
		.sort((a, b) => a.localeCompare(b));
	const parts = [HEADER(name, dir)];
	for (const file of entries) {
		const bytes = readFileSync(join(srcDir, file));
		const ext = file.slice(file.lastIndexOf(".") + 1).toLowerCase();
		let value;
		// A text-format file is stored as a template literal only when it is pure ASCII *and*
		// LF-only — both are what keeps the payload greppable and byte-exact. CRLF cannot survive
		// a checked-in literal (the tree is LF), so such a file is stored as base64 instead:
		// upstream `override/pst/ar1200.ini` is the one such file (112 B, CRLF).
		if (TEXT_EXT.has(ext) && !bytes.includes(13)) {
			const text = bytes.toString("latin1");
			if (/[\x80-\xff]/.test(text)) {
				throw new Error(`${dir}/${file}: text-format file is not pure ASCII`);
			}
			const bt = String.fromCharCode(96); // backtick, via code point to keep this file parseable
			const escaped = text.replace(/\\/g, "\\\\").replace(/`/g, "\\`").replace(/\$/g, "\\$");
			value = [bt, escaped, bt].join("");
		} else {
			if (TEXT_EXT.has(ext)) console.warn(`${dir}/${file}: CRLF text file stored as base64`);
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

// The index lists every vendored set from DIRS (it used to be a hand list; r2276).
const exportsList = DIRS.map(([dir, name]) => `export { ${name} } from "./${dir}.js";`).sort();
writeFileSync(
	join(OUT, "index.js"),
	`// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: core/Interface.cpp:347–360 (override/<GameType> + override/shared above the game files)
/**
 * Vendored GemRB override/<gameType>/ engine data (see sibling files for
 * provenance; scripts/vendor-override.mjs regenerates them). Mounted by
 * createGameSources() ABOVE the game files, exactly like upstream
 * (Interface.cpp:347–360).
 *
 * @module data/override
 */

${exportsList.join("\n")}
`,
);
console.log(`total vendored source bytes: ${totalBytes}`);

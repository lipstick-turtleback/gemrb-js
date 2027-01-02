// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/Main.py — `Init`'s classic-BG2 startup repairs. Only
// `FixRaceTable` lives here: `Init`'s other two duties are folded already (the SBGLOB
// scrollbar template is `GUIScripts/GUIClasses.js`'s `createScrollbarTemplate`, peeked at
// boot/settings.js:45–51, and the stdio wrapper is the port's logger, rule 14).
//
// Main.py:52–56 — "tobex invented racetext, but then the ees used it too and changed the
// layout ... we assume that anyone with tobex installed wants to play with GemRB, so move
// it away for compatibility". A ToBEx `override/racetext.2da` uses a STRREF column where
// BG2's EE-era layout has ID/FAVORED_CLASS, so the port would read the wrong columns
// (`boot.js`'s racetext consumer and `core/CharGen.js`'s GetRaceRowName).

import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { unlinkFile, writeFileSync } from "@gemrb-js/formats/core/System/VFS.js";
import { UNHARDCODED_BG2 } from "../data/unhardcoded/index.js";

/** GUIDefines.py:44 — SV_GAMEPATH (GUIScript.cpp:9676–9716's InterfaceConfig.GamePath). */
const SV_GAMEPATH = 3;

/** Latin-1 bytes of a text the host read as latin-1 (`svc.readTextFile`, the seam
 * GameCheck.HasMod already uses). Every code point of a latin-1 decode is one byte, so this
 * round-trips the TobEx file exactly; TextEncoder would re-encode it as UTF-8. */
function latin1Bytes(text) {
	const bytes = new Uint8Array(text.length);
	for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i) & 0xff;
	return bytes;
}

/**
 * FixRaceTable (Main.py:61) — move a TobEx `override/racetext.2da` aside and put GemRB's
 * own copy in place (twice: the live file and a `.gemrb` sibling users can switch back to).
 *
 * The three host operations are the port's existing seams rather than `node:fs`: the read is
 * `svc.readTextFile` (created by boot's `createLooseTextReader`, latin-1, also used by
 * GameCheck.HasMod) and the writes go through `core/System/VFS.js`. DEVIATION (platform
 * boundary, rule 4/13): upstream's `os.rename` has no counterpart in the filesystem
 * contract, which exposes whole-file `writeFileSync`/`unlinkSync` only, so the move is a
 * copy-then-unlink. The result on disk is the same; a refused write leaves the original in
 * place and says so (rule 12).
 *
 * @param {{ getSystemVariable?: (index: number) => any, readTextFile?: (path: string) => string|null }} svc
 * @returns {boolean} true when a repair was attempted, false when nothing had to be done
 */
export function fixRaceTable(svc) {
	const gamePath = svc?.getSystemVariable?.(SV_GAMEPATH) ?? "";
	if (!gamePath) {
		Log(LogLevel.WARNING, "Main", "FixRaceTable: no SV_GAMEPATH, cannot look for racetext.2da");
		return false;
	}
	const readTextFile = svc?.readTextFile;
	if (typeof readTextFile !== "function") {
		// rule 12 port addition — upstream would raise NameError/OSError here, silently
		Log(LogLevel.WARNING, "Main", "FixRaceTable: no readTextFile seam for {}", gamePath);
		return false;
	}

	// :65–78 — is there a bad copy in the override? Upstream opens <game>/override/racetext.2da
	// and treats only "missing" as absent; every other failure is a raise, logged here.
	const path = `${gamePath}/override/racetext.2da`;
	let bad = false;
	let found = false;
	let text = null;
	try {
		text = readTextFile(path);
	} catch (error) {
		Log(
			LogLevel.WARNING,
			"Main",
			"FixRaceTable: cannot read {}: {}",
			path,
			error?.message ?? error,
		);
		return false;
	}
	if (text != null) {
		found = true;
		// :73–75 — `readline()` twice, then `if "STRREF" in table.readline()`: the third line
		// is the column header row.
		const thirdLine = String(text).split("\n")[2] ?? "";
		if (thirdLine.includes("STRREF")) bad = true;
	}
	if (bad) {
		// :79–80 — os.rename(path, path + ".tobex")
		const moved = writeFileSync(`${path}.tobex`, latin1Bytes(text));
		if (!moved) {
			Log(LogLevel.ERROR, "Main", "FixRaceTable: cannot move {} aside; leaving it alone", path);
			return false;
		}
		unlinkFile(path);
	} else if (!found) {
		// :81–83 — "the file is ours, compatible or not present"
		return false;
	}

	// :85–87 — the file might be in a biff as well, so our own copy has to be on disk: the
	// mount order puts override/ above the KEY's BIFF.
	const ours = UNHARDCODED_BG2["racetext.2da"];
	if (typeof ours !== "string") {
		Log(
			LogLevel.ERROR,
			"Main",
			"FixRaceTable: the vendored unhardcoded/bg2/racetext.2da is missing",
		);
		return false;
	}
	const bytes = latin1Bytes(ours);
	if (!writeFileSync(path, bytes)) {
		Log(
			LogLevel.WARNING,
			"Main",
			"FixRaceTable: Manually place the GemRB version of racetext.2da into override/ ({})",
			path,
		);
		return false;
	}
	// :92 — "so users can easily switch back and forth"
	if (!writeFileSync(`${path}.gemrb`, bytes)) {
		Log(LogLevel.WARNING, "Main", "FixRaceTable: wrote {} but not its .gemrb sibling", path);
	}
	return true;
}

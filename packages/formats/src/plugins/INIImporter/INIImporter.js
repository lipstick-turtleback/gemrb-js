// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: plugins/INIImporter/INIImporter.cpp plugins/INIImporter/INIImporter.h
// Purpose: INIImporter implementation for resource or engine plugin behavior.
// Readiness: 100% (verified)
// Priority: wave 1
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// --- Phase 2 (core-mirror-gemrb): INI decode folded into this engine plugin ---
// Moved verbatim from @grb/core formats/ini.js (GemRB single-file importer
// location). INI is a text format (GemRB INIImporter.cpp ReadLine loop); the
// parser keeps its text-in shape. KeyValueGroup/IniFile/parseIni unchanged.

/**
 * INI config tables — port of GemRB `plugins/INIImporter/INIImporter.cpp` and
 * the `KeyValueGroup` helper (`core/DataFileMgr.h:31–146`).
 *
 * Text format: `[section]` headers followed by `key = value` lines; `;`
 * comments and blank lines are skipped. Section lookup is case-insensitive.
 * The empty-section quirk is kept verbatim: a section with no key/value lines
 * is dropped when the next section starts (`INIImporter.cpp:24–40`).
 */

import { LogLevel } from "../../core/Logging/Logger.js";
import { log as Log } from "../../core/Logging/Logging.js";

/** KeyValueGroup (DataFileMgr.h:40–105) — one `[section]` of key/value pairs. */
export class KeyValueGroup {
	/** @param {string} name */
	constructor(name) {
		this.name = name;
		// Original spellings, in insertion order — SaveConfig writes these back
		// (Interface.js SaveConfig), as upstream's kvMap iterator does.
		/** @type {Map<string, string>} */
		this.kvMap = new Map();
		// StringMap is case-insensitive (core/Strings/StringMap.h:47–49,
		// CstrHashCI/CstrEqCI): upper-cased key → the spelling stored in kvMap.
		/** @type {Map<string, string>} */
		this.ci = new Map();
	}

	getName() {
		return this.name;
	}

	get size() {
		return this.kvMap.size;
	}

	/** StringMap::Get (DataFileMgr.h:100) — the stored spelling, or undefined. */
	actualKey(key) {
		return this.ci.get(key.toUpperCase());
	}

	/** AddLine (DataFileMgr.h:66–95) — parse a `key = value` line. */
	addLine(iniLine) {
		const equalsPos = iniLine.indexOf("=");
		if (equalsPos === -1) return false;
		const keyStart = firstNotOf(iniLine, " ", 0);
		if (keyStart === -1) return true;
		const key = rtrim(iniLine.slice(keyStart, equalsPos));
		const valueStart = firstNotOf(iniLine, " ", equalsPos + 1);
		if (valueStart === -1) return true;
		const valueEnd = lastNotOf(iniLine, " ");
		if (valueEnd === -1) return true;
		const value = iniLine.slice(valueStart, valueEnd + 1);
		// StringMap::Set (StringMap.h:54–66): an existing key keeps its original
		// spelling and takes the new value, so a later `intValue=` overrides.
		this.set(key, value);
		return true;
	}

	/** Store `value` under `key`, case-insensitively (StringMap::Set, StringMap.h:54–66). */
	set(key, value) {
		const norm = key.toUpperCase();
		const existing = this.ci.get(norm);
		if (existing === undefined) {
			this.ci.set(norm, key);
			this.kvMap.set(key, value);
		} else {
			this.kvMap.set(existing, value);
		}
	}

	/** GetAs<StringView> (DataFileMgr.h:98–107) — case-insensitive key. */
	getAsString(key, def = "") {
		const actual = this.actualKey(key);
		return actual === undefined ? def : this.kvMap.get(actual);
	}

	/** GetAs<int> (DataFileMgr.h:109–118) — atoi semantics. */
	getAsInt(key, def) {
		const actual = this.actualKey(key);
		if (actual === undefined) return def;
		const n = Number.parseInt(this.kvMap.get(actual), 10);
		return Number.isNaN(n) ? 0 : n;
	}

	/** GetAs<float> (DataFileMgr.h:120–129) — atof semantics. */
	getAsFloat(key, def) {
		const actual = this.actualKey(key);
		if (actual === undefined) return def;
		const n = Number.parseFloat(this.kvMap.get(actual));
		return Number.isNaN(n) ? 0 : Math.fround(n); // DataFileMgr.h:124 — static_cast<float>
	}

	/** GetAs<bool> (DataFileMgr.h:131–146) — true/false/atoi. */
	getAsBool(key, def) {
		const actual = this.actualKey(key);
		if (actual === undefined) return def;
		const str = this.kvMap.get(actual);
		if (str.toLowerCase() === "true") return true;
		if (str.toLowerCase() === "false") return false;
		const n = Number.parseInt(str, 10);
		return (Number.isNaN(n) ? 0 : n) !== 0;
	}
}

/** INIImporter (INIImporter.cpp) — a parsed .ini file. */
export class IniFile {
	constructor() {
		/** @type {KeyValueGroup[]} */
		this.tags = [];
		this.name = ""; // the stream filename, for the Open diagnostics (INIImporter.cpp:39,53)
	}

	/** Open (INIImporter.cpp:12–58) — parse the whole text. */
	open(text, name = this.name) {
		this.name = name;
		let lastTag = null;
		let startedSection = false;
		// ReadLine law (DataStream.cpp:107–145) on the text path: lone \r also ends
		// a line, and every \t becomes a space before AddLine's space-trim.
		for (const raw of text.split(/\r\n|\r|\n/)) {
			const line = raw.replace(/\t/g, " ");
			if (line.length === 0 || line[0] === ";") continue;
			if (line[0] === "[") {
				const pos = line.indexOf("]");
				const tag = line.slice(1, pos === -1 ? undefined : pos);
				// ignore empty sections (pst ar0502.ini garbage) — drop the
				// previous section if it never got a key/value line.
				if (startedSection) {
					Log(
						LogLevel.MESSAGE, // upstream warns; nothing is lost with it (QUIETLOG-1)
						"INIImporter",
						"Skipping empty section in '{}', entry: '{}'",
						this.name,
						lastTag?.name ?? "",
					); // INIImporter.cpp:39
					this.tags.pop();
				}
				startedSection = true;
				lastTag = new KeyValueGroup(tag);
				this.tags.push(lastTag);
				continue;
			}
			if (!lastTag) continue;
			if (lastTag.addLine(line)) {
				startedSection = false;
			} else {
				Log(
					LogLevel.ERROR,
					"INIImporter",
					"Bad Line in file: {}, Section: [{}], Entry: '{}'",
					this.name,
					lastTag.name,
					line,
				); // INIImporter.cpp:53
			}
		}
		return true;
	}

	getTagsCount() {
		return this.tags.length;
	}

	/** find (INIImporter.cpp:71–76) — case-insensitive section lookup. */
	find(tag) {
		const lower = tag.toLowerCase();
		return this.tags.find((t) => t.getName().toLowerCase() === lower) ?? null;
	}

	getKeyAsString(tag, key, def = "") {
		return this.find(tag)?.getAsString(key, def) ?? def;
	}

	getKeyAsInt(tag, key, def) {
		return this.find(tag)?.getAsInt(key, def) ?? def;
	}

	getKeyAsFloat(tag, key, def) {
		return this.find(tag)?.getAsFloat(key, def) ?? def;
	}

	getKeyAsBool(tag, key, def) {
		return this.find(tag)?.getAsBool(key, def) ?? def;
	}
}

/** Parse an INI text into an IniFile. */
export function parseIni(text, name = "") {
	const ini = new IniFile();
	ini.open(text, name);
	return ini;
}

// --- whitespace helpers (FindFirstNotOf / FindLastNotOf / RTrimCopy) ---
function firstNotOf(str, ch, from) {
	for (let i = from; i < str.length; i++) if (str[i] !== ch) return i;
	return -1;
}
function lastNotOf(str, ch) {
	for (let i = str.length - 1; i >= 0; i--) if (str[i] !== ch) return i;
	return -1;
}
function rtrim(str) {
	let end = str.length;
	while (end > 0 && str[end - 1] === " ") end--;
	return str.slice(0, end);
}

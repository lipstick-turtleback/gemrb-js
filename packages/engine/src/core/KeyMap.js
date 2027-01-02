// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/KeyMap.cpp core/KeyMap.h
// Purpose: KeyMap implementation for core engine behavior.
// Readiness: 100% (verified)
// Priority: wave 8
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of GemRB core/KeyMap.h + KeyMap.cpp (round 383, wave 8).
//
// Maps keyboard keys to GUI script functions via a key table (.2da) and an
// INI keymap. InitializeKeyMap parses the INI lines, skips reserved/unmappable
// keys, and registers each function under both its key char and its name.
// ResolveKey/ResolveName look up by key/name and run the function on a match
// in the right group.
//
// Deviations: the gamedata table load, the INI file stream and the GUI script
// engine are injected via services (loadTable / getIniLines / runFunction).
// The MESSAGE-level Log calls are presentation (omitted). RTrim/LTrim use JS
// trimEnd/trimStart; the upstream char set is "\n\t\r ".

import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { StringMap } from "@gemrb-js/formats/core/Strings/StringMap.js";
import { TABLE_NPOS } from "./Table.js";

/** KeyMap::Function (KeyMap.h:18–23). */
export class KeyMapFunction {
	constructor(moduleName = "", func = "", group = 0, key = 0) {
		this.moduleName = moduleName; // KeyMap.h:19 (ieVariable)
		this.function = func; // KeyMap.h:20 (ieVariable)
		this.group = group; // KeyMap.h:21
		this.key = key; // KeyMap.h:22
	}
}

// KeyMap.cpp:30 — the reserved key names that cannot be remapped.
const RESERVED_KEY_NAMES = new Set([
	"f1",
	"f2",
	"f3",
	"f4",
	"f5",
	"f6",
	"f7",
	"f8",
	"f9",
	"f10",
	"f11",
	"f12",
	"tab",
	"space",
]);

/**
 * Port addition (ASSIGNKEYS-1): the settings variable that keeps a changed key. The settings file
 * holds numbers, so it stores the character code; 0 is a row with no key.
 */
export const KEY_SETTING = "Key ";
export const keySetting = (row) => KEY_SETTING + row.toLowerCase();

/** KeyMap (KeyMap.h:16–33). */
export class KeyMap {
	constructor(services = {}) {
		this.services = services;
		this.keymap = new StringMap(); // KeyMap.h:32
		/** Port addition (KEYPAGE-1): the key the file gives each row, for the button "Default". */
		this.fileKeys = new Map();
	}

	/** InitializeKeyMap (KeyMap.cpp:19–100). */
	initializeKeyMap(inifile, keyfile) {
		const kmtable = this.services.loadTable?.(keyfile);
		if (!kmtable) return false; // KeyMap.cpp:14–16
		const lines = this.services.getIniLines?.(inifile);
		if (!lines) {
			Log(LogLevel.WARNING, "KeyMap", "There is no '{}' file...", inifile); // KeyMap.cpp:32–34
			return false;
		}

		const defaultModuleName = kmtable.queryField("Default", "MODULE");
		const defaultFunction = kmtable.queryField("Default", "FUNCTION");
		const defaultGroup = kmtable.queryFieldSigned("Default", "GROUP");

		for (let line of lines) {
			// KeyMap.cpp:33–39 — skip blank/comment/section lines.
			if (
				line.length === 0 ||
				line[0] === "#" ||
				line[0] === "[" ||
				line[0] === "\r" ||
				line[0] === "\n" ||
				line[0] === ";"
			)
				continue;

			line = line.toLowerCase(); // KeyMap.cpp:41
			// KeyMap.cpp:42–46 — Explode(line, '=', 1): split on the first '='.
			const eq = line.indexOf("=");
			const parts = eq === -1 ? [line, ""] : [line.slice(0, eq), line.slice(eq + 1)];
			// KeyMap.cpp:52–54 — RTrim/LTrim trim only "\n\t\r " upstream (not
			// JS trim's Unicode set), and the empty check runs on the RAW value
			// BEFORE LTrim (a spaces-only value registers under '\0').
			let key = parts[0].replace(/[ \n\t\r]+$/, ""); // RTrim
			if (key.startsWith("unmappable")) continue; // KeyMap.cpp:49–51
			const rawVal = parts[1];
			if (rawVal.length === 0) continue; // KeyMap.cpp:53
			const val = rawVal.replace(/^[ \n\t\r]+/, ""); // LTrim
			if (RESERVED_KEY_NAMES.has(val)) continue; // KeyMap.cpp:55
			// KeyMap.cpp:56–59 — "win1", "win2", "menu": multi-char or already set.
			if (val.length > 1 || this.keymap.get(val) !== null) {
				// KeyMap.cpp:69–70. A key given twice is a note: GemRB's own file names A twice for the same command (QUIETLOG-1).
				Log(val.length > 1 ? LogLevel.WARNING : LogLevel.MESSAGE, "KeyMap", "Ignoring key {}", val);
				continue;
			}

			key = key.split(" ").join("_"); // KeyMap.cpp:61 — spaces → underscores
			const func = new KeyMapFunction();
			func.key = val.charCodeAt(0) || 0; // KeyMap.cpp:63 — empty val ⇒ '\0'
			if (kmtable.getRowIndex(key) !== TABLE_NPOS) {
				func.moduleName = kmtable.queryField(key, "MODULE");
				func.function = kmtable.queryField(key, "FUNCTION");
				func.group = kmtable.queryFieldSigned(key, "GROUP");
			} else {
				func.moduleName = defaultModuleName;
				func.function = defaultFunction;
				func.group = defaultGroup;
			}
			// KeyMap.cpp:73–75 — lookup by either key or name.
			this.keymap.set(val, func);
			this.keymap.set(key, func);
			this.fileKeys.set(key, func.key);
		}
		return true;
	}

	/** ResolveKey (KeyMap.cpp:100–112) — the low byte of the key code. */
	resolveKey(key, group) {
		// FIXME kept: key is 2 bytes but only the low byte is used (KeyMap.cpp:96).
		const keystr = String.fromCharCode(key & 0xff);
		return this.resolveName(keystr, group);
	}

	/** ResolveName (KeyMap.cpp:114–126). */
	resolveName(name, group) {
		const lookup = this.keymap.get(name);
		if (lookup === null) return false;
		if (lookup.group !== group) return false;
		this.services.runFunction?.(lookup.moduleName, lookup.function);
		return true;
	}

	/**
	 * Port addition (ASSIGNKEYS-1): bind a keymap.2da row to another key, or to none with 0. The
	 * row stays known by name, so its buttons keep working; the row that held the key loses it.
	 * @param {string} name the row
	 * @param {number} key its new character code
	 * @returns {boolean} false when keymap.2da has no such row
	 */
	assign(name, key) {
		let func = this.keymap.get(name);
		if (func === null) {
			const kmtable = this.services.loadTable?.("keymap");
			if (!kmtable || kmtable.getRowIndex(name) === TABLE_NPOS) {
				Log(LogLevel.WARNING, "KeyMap", "Cannot bind key {}: no row '{}'", key, name);
				return false;
			}
			func = new KeyMapFunction(
				kmtable.queryField(name, "MODULE"),
				kmtable.queryField(name, "FUNCTION"),
				kmtable.queryFieldSigned(name, "GROUP"),
			);
			this.keymap.set(name, func);
		}
		if (func.key) this.keymap.erase(String.fromCharCode(func.key));
		func.key = key;
		if (!key) return true;
		const keystr = String.fromCharCode(key);
		const former = this.keymap.get(keystr);
		if (former !== null) former.key = 0;
		this.keymap.set(keystr, func);
		return true;
	}

	/** Port addition (KEYPAGE-1): the key of a row in the game's own file, 0 for none. */
	defaultKey(name) {
		return this.fileKeys.get(name.toLowerCase()) ?? 0;
	}

	/** LookupFunction (KeyMap.cpp:130–133). */
	lookupFunction(name) {
		return this.keymap.get(name);
	}
}

// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/StringMgr.h
// Purpose: StringMgr declarations for core engine behavior.
// Readiness: 100% (verified)
// Priority: wave 8
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of GemRB core/StringMgr.h (round 383, wave 8).
//
// The TLK string-manager contract (the TLK importer fulfills it) plus the
// StringBlock record and the STRING_FLAGS bit enum. Header-only upstream —
// every StringMgr method is pure virtual.

import { Plugin } from "./Plugin.js";

/** StringBlock (StringMgr.h:27–38) — a string plus its optional sound. The span opens on the
 * `struct` line (:27); both constructors are inside it (:31 defaulted, :33 text+sound). */
export class StringBlock {
	constructor(text = "", soundRef = "") {
		this.text = text; // StringMgr.h:28
		this.Sound = soundRef; // StringMgr.h:29 (ResRef)
	}
}

/** STRING_FLAGS (StringMgr.h:40–49). */
export const STRING_FLAGS = Object.freeze({
	NONE: 0,
	STRREFON: 1,
	SOUND: 2,
	SPEECH: 4,
	ALLOW_ZERO: 8, // 0 strref is allowed
	RESOLVE_TAGS: 16,
	STRREFOFF: 256,
});

/** StringMgr (StringMgr.h:56–66). */
export class StringMgr extends Plugin {
	/** OpenAux (StringMgr.h:58). */
	openAux() {
		throw new Error("StringMgr.openAux is abstract — a concrete importer must override it");
	}

	/** CloseAux (StringMgr.h:59). */
	closeAux() {
		throw new Error("StringMgr.closeAux is abstract — a concrete importer must override it");
	}

	/** Open (StringMgr.h:60). */
	open(_stream) {
		throw new Error("StringMgr.open is abstract — a concrete importer must override it");
	}

	/** GetString (StringMgr.h:61). */
	getString(_strref, _flags = STRING_FLAGS.NONE) {
		throw new Error("StringMgr.getString is abstract — a concrete importer must override it");
	}

	/** GetStringBlock (StringMgr.h:62). */
	getStringBlock(_strref, _flags = STRING_FLAGS.NONE) {
		throw new Error("StringMgr.getStringBlock is abstract — a concrete importer must override it");
	}

	/** UpdateString (StringMgr.h:63). */
	updateString(_strref, _text) {
		throw new Error("StringMgr.updateString is abstract — a concrete importer must override it");
	}

	/** HasAltTLK (StringMgr.h:64). */
	hasAltTLK() {
		throw new Error("StringMgr.hasAltTLK is abstract — a concrete importer must override it");
	}

	/** GetNextStrRef (StringMgr.h:65). */
	getNextStrRef() {
		throw new Error("StringMgr.getNextStrRef is abstract — a concrete importer must override it");
	}
}

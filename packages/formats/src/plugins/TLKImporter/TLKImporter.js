// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: plugins/TLKImporter/TLKImporter.cpp plugins/TLKImporter/TLKImporter.h
// Purpose: TLKImporter implementation for resource or engine plugin behavior.
// Readiness: 100% (verified)
// Priority: wave 1
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// --- Phase 2 (core-mirror-gemrb): TLK byte decode folded into this engine plugin ---
// Moved from @grb/core formats/tlk.js (GemRB single-file importer location).
// Core primitives (BinaryReader/ByteWriter/errors) imported transitionally; transport
// conversion to core/Streams DataStream follows. Record shape unchanged.

import { SFXChannel } from "../../core/Audio/AudioSettings.js";
import { AudioPlaybackConfig } from "../../core/Audio/PlaybackConfig.js";
import { BinaryFormatError } from "../../core/errors.js";
import { ieStrRef } from "../../core/ie_types.js";
import { LogLevel } from "../../core/Logging/Logger.js";
import { log as Log } from "../../core/Logging/Logging.js";
import { GEM_STREAM_START, StreamError } from "../../core/Streams/DataStream.js";
import { MemoryStream } from "../../core/Streams/MemoryStream.js";
import { STRING_FLAGS as SF, StringBlock } from "../../core/StringMgr.js";
import { stringFromEncodedData } from "../../core/Strings/StringConversion.js";
import { IE } from "../../includes/ie_stats.js";
import { TlkOverride } from "./TlkOverride.js";

// BinaryReader->MemoryStream adapters (faithful semantics): checkSignature reads at
// an absolute offset without moving the cursor; readText decodes windows-1252 with no
// NUL handling; slice is a zero-copy bounded window.
const __checkSig = (ms, offset, sig) => {
	if (offset < 0 || offset + sig.length > ms.size) return false;
	for (let i = 0; i < sig.length; i++) if (ms.data[offset + i] !== sig.charCodeAt(i)) return false;
	return true;
};
const __readText = (ms, n) => {
	const b = ms.read(n);
	return b === StreamError ? "" : new TextDecoder("windows-1252").decode(b);
};

/**
 * TLK dialog strings — port of GemRB `plugins/TLKImporter/TLKImporter.cpp`.
 *
 * Layout (original v1.0):
 *   0:  "TLK V1  "
 *   8:  u16 language flags, 10: u32 entry count, 14: u32 string data offset
 *   18: entries, 26 bytes each:
 *       u16 flags, 8-byte sound ResRef, u32 volume, u32 pitch,
 *       u32 text offset (relative to string data), u32 text length
 * Text encoding: Windows-1252.
 *
 * Tag resolution ([CHARNAME], [PLAYER1], …) is `ResolveTags`
 * (TLKImporter.cpp:288–344, `resolveTags` below); `getString` applies it under
 * RESOLVE_TAGS or a tagged entry (TLKImporter.cpp:399–402).
 */

const TLK_SIGNATURE = "TLK V1  ";
const TLK_HEADER_SIZE = 18;
const TLK_ENTRY_SIZE = 26;

/** TLK entry flags. */
export const TLK_FLAG_PRESENT = 1;
export const TLK_FLAG_SOUND = 2;
export const TLK_FLAG_WILD_SURROUND = 4;

export class Tlk {
	/**
	 * @param {import("../../../../core/src/resources/contracts.js").RandomAccessFile} file
	 * @param {{ count: number, stringsOffset: number, language: number }} header
	 */
	constructor(file, header) {
		this.file = file;
		this.count = header.count;
		this.stringsOffset = header.stringsOffset;
		this.language = header.language;
		// GemRB LoadEncoding (Interface.cpp:1612–1618): EEs ship UTF-8 TLKs; the
		// classic games use the windows-1252 codepage. The caller selects it.
		this.encoding = header.encoding ?? "windows-1252";
	}

	/**
	 * Decode the fixed entry at `strref` — a synchronous read, like TLKImporter's FileStream.
	 * @param {number} strref
	 * @returns {{ flags: number, soundRef: string, offset: number, length: number } | null}
	 *   null when the strref is out of range
	 */
	getEntrySync(strref) {
		if (strref < 0 || strref >= this.count) return null;
		const at = TLK_HEADER_SIZE + strref * TLK_ENTRY_SIZE;
		const raw = this.file.readSync(at, TLK_ENTRY_SIZE);
		const r = new MemoryStream(this.file.name, raw);
		const flags = r.readWord();
		const soundRef = r.readResRef();
		r.seek(r.Pos + 8, GEM_STREAM_START); // volume + pitch variance, unused by BG2
		const offset = r.readDword();
		const length = r.readDword();
		return { flags, soundRef, offset, length };
	}

	/**
	 * @param {number} strref
	 * @returns {string} empty string for missing/unset entries
	 */
	getStringSync(strref) {
		const entry = this.getEntrySync(strref);
		if (!entry || entry.length === 0 || !(entry.flags & TLK_FLAG_PRESENT)) return "";
		const text = this.file.readSync(this.stringsOffset + entry.offset, entry.length);
		// StringFromEncodedData (StringConversion.cpp:14–50) — the one decoder home: it maps
		// GemRB's table names onto decoder labels and logs a charset it cannot read (r2055).
		// Building a TextDecoder here crashed on korean.ini's "EUCKR".
		return stringFromEncodedData(text, this.encoding);
	}

	async getEntry(strref) {
		return this.getEntrySync(strref);
	}

	async getString(strref) {
		return this.getStringSync(strref);
	}
}

/**
 * Open a TLK synchronously (TLKImporter::Open reads the header from its FileStream).
 * @param {import("../../core/Resources/contracts.js").RandomAccessFile} file
 * @returns {Tlk}
 */
export function parseTlkSync(file, { encoding = "windows-1252" } = {}) {
	const head = new MemoryStream(file.name, file.readSync(0, Math.min(TLK_HEADER_SIZE, file.size)));
	if (!__checkSig(head, 0, TLK_SIGNATURE)) {
		throw new BinaryFormatError("Not a valid TLK file (missing 'TLK V1  ')", {
			file: file.name,
			offset: 0,
		});
	}
	head.seek(8, GEM_STREAM_START);
	const language = head.readWord();
	const count = head.readDword();
	const stringsOffset = head.readDword();
	// TLKImporter.cpp:86–93 — custom strings start at OVERRIDE_START; upstream
	// logs and returns false (refuses to open the TLK).
	if (count >= ieStrRef.OVERRIDE_START) {
		Log(LogLevel.ERROR, "TLKImporter", "Too many strings ({}), increase OVERRIDE_START.", count);
		throw new BinaryFormatError(`TLK has too many strings (${count})`, { file: file.name });
	}
	if (TLK_HEADER_SIZE + count * TLK_ENTRY_SIZE > file.size) {
		throw new BinaryFormatError(`TLK entry table (${count} entries) exceeds file size`, {
			file: file.name,
		});
	}
	if (stringsOffset > file.size) {
		throw new BinaryFormatError("TLK string data offset exceeds file size", {
			file: file.name,
		});
	}
	return new Tlk(file, { count, stringsOffset, language, encoding });
}

/**
 * @param {import("../../../../core/src/resources/contracts.js").RandomAccessFile} file
 * @returns {Promise<Tlk>}
 */
export async function parseTlk(file, { encoding = "windows-1252" } = {}) {
	return parseTlkSync(file, { encoding });
}

const CHARNAMEISGABBER = 26; // GFFlags::CHARNAMEISGABBER
const IVAR_MAX = 32; // sizeof(ieVariable) - 1

/** core->GetTokenDictionary() lookup: ieVariable keys compare without case (CstrHashCI). */
function findToken(tokens, name) {
	if (!tokens) return undefined;
	if (tokens.has(name)) return tokens.get(name);
	const upper = name.toUpperCase();
	for (const [k, v] of tokens) if (String(k).toUpperCase() === upper) return v;
	return undefined;
}

/**
 * TLKImporter (plugins/TLKImporter/TLKImporter.cpp:24–452): dialog.tlk string access with tag
 * resolution. Raw entries come from `services.getEntry(strref)` → `{ text, flags }` (the
 * synchronous `Tlk` above); the game state the tokens read is injected:
 *   loadTable, hasFeature, getSpeaker (dialoghandler->GetSpeaker), getGame,
 *   getFirstSelectedActor, getDictionary, getTokenDictionary, getCalendar, dayParts.
 * `audio` stands for what upstream asks `core` for when a string has a sound: getAudioSettings, getAudioPlayback and
 * setStrrefHandle of Interface.js. Without it a string is only read.
 */
export class TLKImporter {
	constructor(services = {}) {
		this.services = services;
		this.charname = 0; // TLKImporter.h:31
		this.neverRecorded = new Set(); // no more than the talk table has texts
		if (services.hasFeature?.(CHARNAMEISGABBER)) this.charname = -1;
		// gender.2da: per-token type (actor slot) + male/female strrefs (:30–47)
		this.gtmap = new Map();
		const tm = services.loadTable?.("gender", true);
		const gtcount = tm ? tm.getRowCount() : 0;
		for (let i = 0; i < gtcount; i++) {
			this.gtmap.set(String(tm.getRowName(i)).toUpperCase(), {
				type: tm.queryFieldSigned(i, 0),
				male: tm.queryFieldAsStrRef(i, 1),
				female: tm.queryFieldAsStrRef(i, 2),
			});
		}
		// TLKImporter.cpp:83 — Open() stores the header's language word in `Language`;
		// HasAltTLK() is literally `return Language` (:426–431). The port's Open is
		// `parseTlk`/`parseTlkSync`, so the value arrives with the opened table
		// (`services.tlk?.language`, or an explicit `services.language`). Default 0 (English,
		// "no dialogf.tlk") is upstream's pre-Open value.
		const language = services.language ?? services.tlk?.language;
		this.language = Number(language ?? 0);
		this.#hasTlkLanguage = language !== undefined && language !== null;
		this.hasEndingNewline = false;
		this.overrideTlk = null;
		this.tokenTable = undefined; // ExternalToken's function-static AutoTable
	}

	/** OpenAux (TLKImporter.cpp:62–74) after the save archive entries are available in memory. */
	openAux(toh, tot, options = this.services.auxOptions) {
		if (!toh) {
			// upstream's owner casing is "TlkImporter" here (TLKImporter.cpp:68)
			Log(LogLevel.ERROR, "TlkImporter", "Cannot open tlk override!");
			this.overrideTlk = null;
			return false;
		}
		this.overrideTlk = new TlkOverride(toh, tot, options);
		return true;
	}

	closeAux() {
		this.overrideTlk = null;
	}

	/**
	 * HasAltTLK (TLKImporter.cpp:426–431) — `return Language`, i.e. only language id 0
	 * (English) has no `dialogf.tlk`. r1690 W10-PLG-6: the concrete importer never
	 * overrode the abstract `StringMgr.hasAltTLK`, so a caller that reached it got a throw
	 * instead of the answer, and the Interface ALTREF routing had no engine-side source.
	 * The language comes from the opened `dialog.tlk` (`Tlk.language`, TLKImporter.cpp:80)
	 * via the services; a caller that wires none is told once (rule 12).
	 * @returns {boolean}
	 */
	hasAltTLK() {
		if (!this.#hasTlkLanguage) {
			if (!this.#altTlkReported) {
				this.#altTlkReported = true;
				Log(
					LogLevel.WARNING,
					"TLKImporter",
					"HasAltTLK: no dialog.tlk language is wired; assuming English (no dialogf.tlk)",
				);
			}
		}
		return Boolean(this.language);
	}

	#hasTlkLanguage = false;

	#altTlkReported = false;

	/** UpdateString (TLKImporter.cpp:346–354). Create the empty table on first edit. */
	updateString(ref, text) {
		if (!this.overrideTlk && this.services.auxOptions)
			this.overrideTlk = new TlkOverride(null, null, this.services.auxOptions);
		if (!this.overrideTlk) {
			Log(LogLevel.ERROR, "TLKImporter", "Custom string is not supported by this game format."); // TLKImporter.cpp:349
			return ieStrRef.INVALID;
		}
		return this.overrideTlk.updateString(ref, text);
	}

	/** Open's trailing-newline probe (:93–95), run once the TLK is readable. */
	probeEndingNewline() {
		this.hasEndingNewline = this.getString(1).endsWith("\n");
	}

	/** GetActorFromSlot (:104–122). */
	getActorFromSlot(slot) {
		if (slot === -1) return this.services.getSpeaker?.() ?? null;
		const game = this.services.getGame?.();
		if (!game) return null;
		if (slot === 0) return game.getPC(0, false); // protagonist
		return game.findPC(slot);
	}

	/** Gabber (:124–131). */
	gabber() {
		const act = this.services.getSpeaker?.();
		return act ? act.getName() : "?";
	}

	/** CharName (:133–144). */
	charName(slot) {
		let act = this.getActorFromSlot(slot);
		if (act) return act.getName();
		act = this.services.getFirstSelectedActor?.();
		if (act) return act.getName();
		return "?";
	}

	/** ClassStrRef (:146–161). */
	classStrRef(slot) {
		const act = this.getActorFromSlot(slot);
		const clss = act ? act.getActiveClass() : 0;
		const tab = this.services.loadTable?.("classes");
		if (!tab) return ieStrRef.INVALID;
		const row = tab.findTableValue("ID", clss, 0);
		return tab.queryFieldAsStrRef(tab.getRowName(row), "NAME_REF");
	}

	/** RaceStrRef (:163–178). */
	raceStrRef(slot) {
		const act = this.getActorFromSlot(slot);
		const race = act ? act.getStat(IE.IE_RACE) : 0;
		const tab = this.services.loadTable?.("racetext");
		if (!tab) return ieStrRef.INVALID;
		const row = tab.findTableValue("ID", race, 0);
		return tab.queryFieldAsStrRef(tab.getRowName(row), "NAME");
	}

	/** GenderStrRef (:180–187). */
	genderStrRef(slot, malestrref, femalestrref) {
		const act = this.getActorFromSlot(slot);
		if (act && act.getStat(IE.IE_SEX) === IE.SEX_FEMALE) return femalestrref;
		return malestrref;
	}

	/** BuiltinToken (:190–255) — "" when the token is not built in. */
	builtinToken(token) {
		const Token = token.toUpperCase(); // ieVariable compares without case
		// gender specific tokens, customisable by gender.2da
		const entry = this.gtmap.get(Token);
		if (entry) return this.getString(this.genderStrRef(entry.type, entry.male, entry.female));
		// these are hardcoded, all engines are the same or don't use them
		if (Token === "DAYANDMONTH") {
			const dayandmonth = this.services.getDictionary?.("DAYANDMONTH", 0) ?? 0;
			// preparing sub-tokens
			const tokens = this.services.getTokenDictionary?.();
			this.services.getCalendar?.()?.getMonthName(dayandmonth, {
				setToken: (k, v) => tokens?.set(k, String(v)),
				getString: (s) => this.getString(s),
			});
			return this.getString(ieStrRef.DAYANDMONTH, SF.RESOLVE_TAGS);
		}
		if (Token === "FIGHTERTYPE") return this.getString(ieStrRef.FIGHTERTYPE, 0);
		// allow this to be used by direct setting of the token
		if (Token === "CLASS") return this.getString(this.classStrRef(-1), 0);
		if (Token === "RACE") return this.getString(this.raceStrRef(-1), 0);
		// handle Player10 (max for MaxPartySize), then the rest
		if (Token === "PLAYER10") return this.charName(10);
		if (Token.startsWith("PLAYER")) return this.charName(Token.charCodeAt(6) - 49 /* '1' */);
		if (Token === "GABBER") return this.gabber();
		if (Token === "CHARNAME") return this.charName(this.charname);
		if (Token === "PRO_CLASS") return this.getString(this.classStrRef(0), 0);
		if (Token === "PRO_RACE") return this.getString(this.raceStrRef(0), 0);
		if (Token === "MAGESCHOOL") {
			// the row number in magesch.2da, default value is 0 (generalist)
			const row = this.services.getDictionary?.("MAGESCHOOL", 0) ?? 0;
			const tm = this.services.loadTable?.("magesch");
			if (tm) return this.getString(tm.queryFieldAsStrRef(row, 2), 0);
		}
		if (Token === "TM") return "\u0099";
		return this.enhancedToken(Token);
	}

	/**
	 * Port deviation (owner directive, rule 25; TOKEN-DAY-1): tokens the Enhanced Editions use
	 * and GemRB does not know. DAYNIGHTALL stands in 56 lines of BG2:EE ("Good <DAYNIGHTALL>."),
	 * which read "Good ." without it. Their law is IESDP's token list (bgeetokens.htm): morning
	 * from 6, afternoon from 12, evening from 18, night from 22. PRO_CHARNAME is not listed there;
	 * the PRO_ prefix names the protagonist in every other token.
	 * The host gives the game's own strings as `dayParts`; a game without them keeps upstream's "".
	 */
	enhancedToken(token) {
		const { dayParts } = this.services;
		if (!dayParts) return "";
		if (token === "PRO_CHARNAME") return this.charName(0);
		if (token !== "DAYNIGHT" && token !== "DAYNIGHTALL") return "";
		const game = this.services.getGame?.();
		if (!game?.time) return "";
		if (token === "DAYNIGHT") return this.getString(game.isDay() ? dayParts.day : dayParts.night);
		const hour = game.time.getHour(game.gameTime);
		if (hour < 6 || hour >= 22) return this.getString(dayParts.night);
		if (hour < 12) return this.getString(dayParts.morning);
		return this.getString(hour < 18 ? dayParts.afternoon : dayParts.evening);
	}

	/** ExternalToken (:257–286) — tokentxt.2da user-defined tokens. */
	externalToken(token) {
		if (this.tokenTable === undefined)
			this.tokenTable = this.services.loadTable?.("tokentxt", false) ?? null;
		const tokenTable = this.tokenTable;
		if (!tokenTable) return "";
		const Token = token.toUpperCase();
		const tokenCount = tokenTable.getRowCount();
		for (let idx = 0; idx < tokenCount; ++idx) {
			const name = tokenTable.queryField(idx, 0);
			if (Token !== String(name).toUpperCase()) continue;
			// non-zero for protagonist (Player1) tokens, zero for current talker tokens
			const protagonist = tokenTable.queryFieldSigned(idx, 1);
			let stat = tokenTable.queryFieldSigned(idx, 2);
			const value = tokenTable.queryFieldSigned(idx, 3);
			const cmp = tokenTable.queryFieldSigned(idx, 4);
			const trueStr = tokenTable.queryField(idx, 5);
			const falseStr = tokenTable.queryField(idx, 6);
			let speaker = this.services.getSpeaker?.() ?? null;
			if (protagonist !== 0) speaker = this.services.getGame?.()?.getPC(0, false) ?? null;
			if (!speaker) continue;
			stat = speaker.getStat(stat);
			if (cmp) return stat < value ? trueStr : falseStr;
			return stat === value ? trueStr : falseStr;
		}
		return "";
	}

	/** ResolveTags (:288–344): <TOKEN>s, %d → {}, and [voice directives] dropped. */
	resolveTags(source) {
		const strLen = source.length;
		const mystrncpy = (start, delim) => {
			let idx = start;
			let tok = "";
			let maxlength = Math.min(IVAR_MAX, strLen);
			while (idx < strLen && source[idx] !== delim && maxlength) {
				const chr = source[idx++];
				if (chr !== " ") tok += chr;
				--maxlength;
			}
			return { tok, idx };
		};
		let dest = "";
		for (let i = 0; i < strLen; i++) {
			const srcch = source[i];
			if (srcch === "<") {
				const r = mystrncpy(i + 1, ">");
				i = r.idx;
				let resolvedToken = this.builtinToken(r.tok);
				if (!resolvedToken) resolvedToken = this.externalToken(r.tok);
				if (!resolvedToken) {
					const value = findToken(this.services.getTokenDictionary?.(), r.tok);
					if (value !== undefined) dest += value;
				} else {
					dest += resolvedToken;
				}
			} else if (srcch === "%" && i + 1 <= strLen - 1) {
				// also resolve format strings: only %d, the originals use nothing else
				if (source[i + 1] !== "d") {
					dest += srcch;
				} else {
					dest += "{}";
					++i;
				}
			} else if (srcch === "[") {
				// voice actor directives
				i = source.indexOf("]", i + 1);
				if (i === -1) break;
			} else {
				dest += srcch;
			}
		}
		return dest;
	}

	/** GetStringBlock (TLKImporter.cpp:432–447) — the base TLK supplies the
	 * entry header and sound ref; GetString resolves the text with these flags. */
	getStringBlock(strref, flags = 0) {
		const ref = strref >>> 0;
		if (!ref && !(flags & SF.ALLOW_ZERO)) return new StringBlock();
		const entry = this.services.getEntry?.(ref);
		if (!entry) return new StringBlock();
		return new StringBlock(this.getString(ref, flags), this.recordingOf(entry, ref));
	}

	/**
	 * The recording that belongs to a text. Port addition (QUIETLOG-1): half of the recordings named in the talk tables of the
	 * Enhanced Editions were never shipped, 2,285 in IWD:EE. There is nothing to play then, and a note says so once.
	 */
	recordingOf(entry, ref) {
		const name = entry.soundRef ?? "";
		if (!name || (this.services.hasSound?.(name) ?? true)) return name;
		if (!this.neverRecorded.has(name)) {
			this.neverRecorded.add(name);
			Log(LogLevel.MESSAGE, "TLKImporter", "No recording '{}' of text {} in this game", name, ref);
		}
		return "";
	}

	/** GetString (:356–424). */
	getString(strref, flags = 0) {
		let string = "";
		let type = 0;
		let soundRef = "";
		const ref = strref >>> 0;
		const empty = !(flags & SF.ALLOW_ZERO) && !ref;
		const reserved =
			empty ||
			ref >= ieStrRef.OVERRIDE_START ||
			(ref >= ieStrRef.BIO_START && ref <= ieStrRef.BIO_END);
		// TLKImporter.cpp:363–372 routes the classic reserved refs to the save table.
		// Upstream ResolveAuxString returns "" for a missing aux entry (TlkOverride.cpp
		// :269–284): for reserved refs that IS the answer. For an EE combined override
		// of a normal ref, only a PRESENT aux entry overrides (an entry storing ""
		// blanks it); a missing entry leaves the base tlk (LocateString, :240–252).
		const override =
			reserved || this.overrideTlk?.combined ? this.overrideTlk?.resolveAuxString(ref) : null;
		if (override != null && (reserved || this.overrideTlk?.hasEntry?.(ref))) {
			string = override;
		} else if (!reserved) {
			const entry = this.services.getEntry?.(ref);
			if (!entry?.text) return "";
			type = entry.flags ?? 0;
			if (flags & SF.SOUND) soundRef = this.recordingOf(entry, ref);
			if (type & 1) string = entry.text;
		}
		if (flags & SF.RESOLVE_TAGS || type & 4) string = this.resolveTags(string);
		// TLKImporter.cpp:401–415 — an entry carrying a sound plays it when the
		// caller asks for SOUND. Narrator channels the "ERROR*" announcements
		// (ambush, incomplete party); SPEECH uses the persistent speech channel
		// (dialog voice-over) and clears core->strrefHandle, otherwise the
		// one-shot handle is stored so PlayMovie can stop it
		// (Interface.cpp:2138–2143). r1648 W10-PLG-1: this branch was missing,
		// so every string-attached sound was silent.
		const { audio } = this.services;
		if (type & TLK_FLAG_SOUND && flags & SF.SOUND && soundRef && audio) {
			const channel = soundRef.startsWith("ERROR") ? SFXChannel.NARRATOR : SFXChannel.DIALOG;
			const config =
				audio.getAudioSettings()?.configPresetDialog?.(channel) ?? new AudioPlaybackConfig();
			const playback = audio.getAudioPlayback();
			if (flags & SF.SPEECH) {
				// :405–412 — interrupt = (flags & ALLOW_ZERO) == 0
				playback?.playSpeech?.(soundRef, config, (flags & SF.ALLOW_ZERO) === 0);
				audio.setStrrefHandle(null);
			} else {
				audio.setStrrefHandle(playback?.play?.(soundRef, config) ?? null); // :414
			}
		}
		if (flags & SF.STRREFON) string = `${ref}: ${string}`;
		if (this.hasEndingNewline) string = string.replace(/\n+$/, "");
		return string;
	}
}

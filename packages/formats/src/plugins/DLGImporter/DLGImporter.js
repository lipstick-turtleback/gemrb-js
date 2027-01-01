// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: plugins/DLGImporter/DLGImporter.cpp plugins/DLGImporter/DLGImporter.h
// Purpose: DLGImporter implementation for resource or engine plugin behavior.
// Readiness: 100% (verified)
// Priority: wave 1
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Structural half of GemRB plugins/DLGImporter/DLGImporter.cpp.
// @grb/core supplies the existing binary decoder.

import { Dialog } from "../../core/Dialog.js";
import { BinaryFormatError } from "../../core/errors.js";
import { GFFlags } from "../../core/globals.js";

/** GetActionLength (DLGImporter.cpp:228–263). */
function getActionLength(text, start) {
	let depth = 0;
	let quoted = false;
	for (let i = start; i < text.length; i++) {
		const char = text[i];
		if (char === '"') quoted = !quoted;
		if (quoted) {
			if (char === "\r" || char === "\n") return i - start;
		} else if (char === "(") {
			depth++;
		} else if (char === ")" && depth && --depth === 0) {
			return i + 1 - start;
		}
	}
	return text.length - start;
}

/** GetStrings (DLGImporter.cpp:273–342). Count first, then extract. */
export function splitDialogStatements(source) {
	const text = source.split("\0", 1)[0];
	let count = 0;
	let depth = 0;
	let quoted = false;
	let comment = false;
	for (let i = 0; i < text.length; i++) {
		const char = text[i];
		if (char === "/" && text[i + 1] === "/") {
			i++;
			comment = true;
		} else if (char === '"') {
			quoted = !quoted;
		} else if (char === "(" && !quoted) {
			depth++;
		} else if (char === ")" && !quoted && depth && --depth === 0) {
			if (!comment) count++;
			comment = false;
		} else if ((char === "\r" || char === "\n") && (quoted || comment)) {
			depth = 0;
			quoted = false;
			comment = false;
			count++;
		}
	}

	const statements = Array(count).fill("");
	let pos = 0;
	for (let i = 0; i < count; i++) {
		while (text[pos] === " " || text[pos] === "\r" || text[pos] === "\n") pos++;
		if (text.startsWith(".,", pos) || text.startsWith(";\r\nSetGlobal", pos)) pos++;
		const end = pos + getActionLength(text, pos);
		if (text.startsWith("//", pos)) {
			pos = end;
			i--;
			continue;
		}
		// GemRB strips whitespace even within quoted parameters and drops a
		// dot before a comma (including the PST integer typo).
		statements[i] = text.slice(pos, end).replace(/[ \t\r\n\v\f]|\.(?=,)/g, "");
		pos = end;
	}
	return statements;
}

function compileStatements(text, compile, kind, log) {
	const records = [];
	for (const line of splitDialogStatements(text)) {
		const record = compile(line);
		if (record) records.push(record);
		else log("warning", `Can't compile ${kind}: ${line}`);
	}
	return records;
}

/**
 * GetCondition (DLGImporter.cpp:131–137) — `DialogMgr::GetCondition` for a raw trigger
 * string: split it into trigger statements, compile each one, warn about the ones that
 * do not compile, and return the Condition the script runtime can evaluate
 * (`GameScript::Condition::Evaluate`). Used by STOImporter for PST conditional stock
 * (`InfiniteSupply > 0` is a strref holding trigger text, STOImporter.cpp:125–134). The
 * port had no implementation of this method at all (w10 GS-9).
 */
export function getCondition(text, runtime) {
	const triggers = splitDialogStatements(String(text ?? "")).map((line) => {
		const trigger = runtime.generateTrigger(line);
		if (!trigger) runtime.log("warning", `Can't compile trigger: ${line}`);
		return trigger;
	});
	// :144 Condition::AddTrigger, which a compiled script passes too (NEXTOBJ-DLG-1)
	return { triggers: runtime.parser?.redirectTriggers(triggers) ?? triggers.filter(Boolean) };
}

/**
 * GetDialog (DLGImporter.cpp:51–225). Compile each state's own transition
 * records, including when multiple states point at the same disk index.
 */
export function importDialog(resource, runtime) {
	const { version, flags, states, transitions, transitionTriggers, order } = parseDlg(resource);
	const dialogFlags =
		version === 104 ? flags : Number(!runtime.hasFeature(GFFlags.FORCE_DIALOGPAUSE));

	const condition = (text) => getCondition(text, runtime);
	const initialStates = states.map((state) => ({
		StrRef: state.strRef,
		condition: state.triggerText === null ? null : condition(state.triggerText),
		transitionsCount: state.transitionsCount,
		weight: 0,
		transitions: Array.from({ length: state.transitionsCount }, (_, index) => {
			const transition = transitions[(state.firstTransition + index) >>> 0];
			if (!transition) return null;
			return {
				Flags: transition.flags,
				textStrRef: transition.textStrRef,
				journalStrRef: transition.journalStrRef,
				condition:
					transition.flags & DLG_TR_TRIGGER && transition.triggerIndex < transitionTriggers.length
						? condition(transition.conditionText ?? "")
						: null,
				actions: compileStatements(
					transition.actionText ?? "",
					runtime.generateAction,
					"action",
					runtime.log,
				),
				Dialog: transition.dialog,
				stateIndex: transition.stateIndex,
			};
		}),
	}));
	return new Dialog(resource.name ?? "", dialogFlags, order, initialStates);
}

// --- Phase 2 (core-mirror-gemrb): DLG byte decode folded into this engine plugin ---
// Moved from @grb/core formats/dlg.js (GemRB DLGImporter.cpp single-file location).
// parseDlg + DLG_TR_* flags; BinaryFormatError imported from core transitionally.

/**
 * DLG dialog resources — port of GemRB `plugins/DLGImporter/DLGImporter.cpp`
 * (v1.0 = BG1 style, v1.0.4 = BG2 style adds a header Flags dword).
 *
 * Binary layout, little-endian throughout:
 *   8 B  signature "DLG V1.0" (case-insensitive)
 *   header dwords: StatesCount, StatesOffset, TransitionsCount,
 *     TransitionsOffset, StateTriggersOffset, StateTriggersCount,
 *     TransitionTriggersOffset, TransitionTriggersCount, ActionsOffset,
 *     ActionsCount, [v1.0.4 only] Flags
 *   state (16 B):     StrRef, FirstTransition, TransitionsCount, TriggerIndex
 *   transition (32 B): Flags, TextStrRef, JournalStrRef, TriggerIndex,
 *     ActionIndex, Dialog ResRef (8 B), StateIndex
 *   trigger / action table entries (8 B): Offset, Length — each entry points
 *   at RAW SCRIPT TEXT (not compiled BCS), compiled at import time; see
 *   `compileTextTrigger`/`compileTextAction` in `@grb/sim` script-text.js.
 *
 * GemRB's version quirk: v1.0.0 is detected by `StatesOffset === 0x34` for
 * BG2 files carrying the extra Flags dword; anything else is treated as the
 * 48-byte v1.0 header (DLGImporter.cpp:26–30).
 */

/** Transition flags — GemRB `Dialog.h` IE_DLG_TR_* (BG2 EE-style bits). */
export const DLG_TR_TEXT = 0x01;
export const DLG_TR_TRIGGER = 0x02;
export const DLG_TR_ACTION = 0x04;
export const DLG_TR_FINAL = 0x08;
export const DLG_TR_JOURNAL = 0x10;
export const DLG_TR_UNSOLVED = 0x40;
export const DLG_TR_ADDJOURNAL = 0x80;
export const DLG_TR_SOLVED = 0x100;
export const DLG_TR_IMMEDIATE = 0x200;
export const DLG_TR_QUESTGROUP = 0x4000;

const SIGNATURE = "DLG V1.0";
const HEADER_V100 = 48;
const HEADER_V104 = 52;
const STATE_SIZE = 16;
const TRANSITION_SIZE = 32;
const ENTRY_SIZE = 8;
const INVALID = 0xffffffff;

/**
 * @param {Uint8Array} bytes full .dlg file contents
 * @param {string} [name] resource name for error messages
 * @returns {{
 *   version: 100 | 104,
 *   flags: number,
 *   states: Array<{strRef: number, firstTransition: number, transitionsCount: number, triggerIndex: number, triggerText: string|null}>,
 *   transitions: Array<{flags: number, textStrRef: number, journalStrRef: number, triggerIndex: number, actionIndex: number, dialog: string, stateIndex: number, conditionText: string|null, actionText: string|null}>,
 *   stateTriggers: Array<string|null>,
 *   transitionTriggers: Array<string|null>,
 *   actions: Array<string|null>,
 *   order: number[]
 * }}
 */
export function parseDlg({ name = "<memory>", bytes } = {}) {
	if (!(bytes instanceof Uint8Array)) {
		throw new BinaryFormatError(`DLG ${name}: expected Uint8Array`);
	}
	const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	if (bytes.byteLength < HEADER_V100) {
		throw new BinaryFormatError(`DLG ${name}: truncated header`, { name });
	}
	const signature = readAscii(bytes, 0, 8);
	// strnicmp comparison against "DLG V1.0" (DLGImporter.cpp:18).
	if (signature.toUpperCase() !== SIGNATURE.toUpperCase()) {
		throw new BinaryFormatError(`DLG ${name}: bad signature "${signature}"`, {
			name,
		});
	}

	// Header dwords after the 8-byte signature.
	const statesCount = dv.getUint32(8, true);
	const statesOffset = dv.getUint32(12, true);
	const transitionsCount = dv.getUint32(16, true);
	const transitionsOffset = dv.getUint32(20, true);
	const stateTriggersOffset = dv.getUint32(24, true);
	const stateTriggersCount = dv.getUint32(28, true);
	const transitionTriggersOffset = dv.getUint32(32, true);
	const transitionTriggersCount = dv.getUint32(36, true);
	const actionsOffset = dv.getUint32(40, true);
	const actionsCount = dv.getUint32(44, true);

	// GemRB: BG2 v1.04 files are identified by StatesOffset === 0x34 (the
	// extra Flags dword shifts the state table past 48). v1.0 files have no
	// Flags field: BG2 sets FORCE_DIALOGPAUSE (globals.h:113 "all except if
	// using v1.04 DLG files"), so the importer defaults them to 0 — all
	// unset pause bits mean the conversation freezes scripts
	// (DLGImporter.cpp:42–46 → DialogHandler.cpp:118–124).
	const version = statesOffset === HEADER_V104 ? 104 : 100;
	let flags = 0;
	if (version === 104) {
		if (bytes.byteLength < HEADER_V104) {
			throw new BinaryFormatError(`DLG ${name}: truncated v1.0.4 header`, {
				name,
			});
		}
		flags = dv.getUint32(48, true);
	}

	// Read the raw script-text tables first: states and transitions resolve
	// their condition/action text through these slots at import (DLGImporter).
	const stateTriggers = readTextTable(
		bytes,
		stateTriggersOffset,
		stateTriggersCount,
		name,
		"state trigger",
	);
	const transitionTriggers = readTextTable(
		bytes,
		transitionTriggersOffset,
		transitionTriggersCount,
		name,
		"transition trigger",
	);
	const actions = readTextTable(bytes, actionsOffset, actionsCount, name, "action");

	const states = new Array(statesCount);
	for (let i = 0; i < statesCount; i++) {
		const off = statesOffset + i * STATE_SIZE;
		checkRange(bytes, off, STATE_SIZE, name, "state record");
		const triggerIndex = dv.getUint32(off + 12, true);
		states[i] = {
			strRef: dv.getUint32(off + 0, true),
			firstTransition: dv.getUint32(off + 4, true),
			transitionsCount: dv.getUint32(off + 8, true),
			triggerIndex,
			// GetStateTrigger (DLGImporter.cpp:153–177): (signed)-1 → slot 0,
			// out-of-range or zero length → no condition at all.
			triggerText: readTriggerText(stateTriggers, triggerIndex === INVALID ? 0 : triggerIndex),
		};
	}

	const transitions = new Array(transitionsCount);
	for (let i = 0; i < transitionsCount; i++) {
		const off = transitionsOffset + i * TRANSITION_SIZE;
		checkRange(bytes, off, TRANSITION_SIZE, name, "transition record");
		const flagsT = dv.getUint32(off + 0, true);
		let textStrRef = dv.getUint32(off + 4, true);
		let journalStrRef = dv.getUint32(off + 8, true);
		// Invalidated strRefs mirror Dialog.cpp — a transition without the
		// matching flag carries no text (IE_DLG_TR_TEXT/JOURNAL).
		if (!(flagsT & DLG_TR_TEXT)) textStrRef = INVALID;
		if (!(flagsT & DLG_TR_JOURNAL)) journalStrRef = INVALID;
		const triggerIndex = dv.getUint32(off + 12, true);
		const actionIndex = dv.getUint32(off + 16, true);
		transitions[i] = {
			flags: flagsT,
			textStrRef,
			journalStrRef,
			triggerIndex,
			actionIndex,
			dialog: readResRef(bytes, off + 20),
			stateIndex: dv.getUint32(off + 28, true),
			// GetTransition (DLGImporter.cpp:105–127): condition and actions
			// exist only when their flags demand them (IE_DLG_TR_TRIGGER /
			// IE_DLG_TR_ACTION); otherwise they are absent entirely.
			conditionText:
				flagsT & DLG_TR_TRIGGER ? readTriggerText(transitionTriggers, triggerIndex) : null,
			actionText: flagsT & DLG_TR_ACTION ? (actions[actionIndex] ?? null) : null,
		};
	}

	// GemRB builds `Order` while importing states: `dlg.Order[TriggerIndex] =
	// stateIndex` guarded by `TriggerIndex < StatesCount` (DLGImporter.cpp:81–83).
	// The vector is zero-filled, so states whose trigger index is out of that
	// range simply never appear (their Order slot still resolves to state 0 —
	// FindFirstState re-evaluates state 0 harmlessly).
	const order = new Array(statesCount).fill(0);
	for (let i = 0; i < statesCount; i++) {
		const ti = states[i].triggerIndex;
		if (ti < statesCount) {
			order[ti] = i;
		}
	}

	return {
		version,
		flags,
		states,
		transitions,
		stateTriggers,
		transitionTriggers,
		actions,
		order,
	};
}

/** Table access mirroring GetStateTrigger/GetTransitionTrigger out-of-range → null. */
function readTriggerText(table, index) {
	return index >= 0 && index < table.length ? (table[index] ?? null) : null;
}

/**
 * Raw script text table: (Offset,Length) entry pairs → latin1 strings.
 * GemRB compiles each non-empty blob with GenerateTrigger/GenerateAction;
 * a zero-length blob means "no trigger". A blob that only holds `//`
 * comments compiles to a trigger that always fires (DLGImporter.cpp:153–176).
 * @returns {Array<string|null>} null for zero-length entries
 */
function readTextTable(bytes, offset, count, name, kind) {
	/** @type {Array<string|null>} */
	const out = new Array(count).fill(null);
	const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	for (let i = 0; i < count; i++) {
		const entry = offset + i * ENTRY_SIZE;
		// DLGImporter.cpp:151–225 reads text-table entries lazily per referenced
		// index and tolerates out-of-range seeks (nullptr); an OOB entry here
		// degrades to null instead of failing the whole dialog.
		if (entry < 0 || entry + ENTRY_SIZE > bytes.byteLength) continue;
		const textOffset = dv.getUint32(entry, true);
		const length = dv.getUint32(entry + 4, true);
		if (length === 0) continue;
		if (textOffset < 0 || textOffset + length > bytes.byteLength) continue;
		// latin1 keeps the bytes byte-for-byte; script text is ASCII in
		// practice, strlow is applied by the compiler like GemRB does.
		out[i] = latin1(bytes.subarray(textOffset, textOffset + length));
	}
	return out;
}

function checkRange(bytes, offset, length, name, what) {
	if (offset < 0 || offset + length > bytes.byteLength) {
		throw new BinaryFormatError(`DLG ${name}: truncated ${what}`, {
			name,
			offset,
		});
	}
}

function readAscii(bytes, offset, length) {
	let out = "";
	for (let i = 0; i < length; i++) out += String.fromCharCode(bytes[offset + i]);
	return out;
}

function latin1(bytes) {
	// Trim trailing NULs: some tools pad script blobs.
	let end = bytes.length;
	while (end > 0 && bytes[end - 1] === 0) end--;
	let out = "";
	for (let i = 0; i < end; i++) out += String.fromCharCode(bytes[i]);
	return out;
}

function readResRef(bytes, offset) {
	// ReadResRef (DataStream.h:36 = ReadRTrimString(8)): NUL-terminate at the
	// first NUL, rtrim "\n\t\r " only, no case change, no left trim.
	let end = offset + 8;
	const nul = bytes.indexOf(0, offset);
	if (nul !== -1 && nul < end) end = nul;
	let out = "";
	for (let i = offset; i < end; i++) out += String.fromCharCode(bytes[i]);
	while (
		out.length > 0 &&
		(out.endsWith(" ") || out.endsWith("\t") || out.endsWith("\n") || out.endsWith("\r"))
	) {
		out = out.slice(0, -1);
	}
	return out;
}

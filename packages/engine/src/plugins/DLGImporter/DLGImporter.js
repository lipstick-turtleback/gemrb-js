// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: plugins/DLGImporter/DLGImporter.cpp plugins/DLGImporter/DLGImporter.h
// Purpose: DLGImporter implementation for resource or engine plugin behavior.
// Readiness: 100% (verified)
// Priority: wave 1; target packages/core/src/formats/dlg.js
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Structural half of GemRB plugins/DLGImporter/DLGImporter.cpp.
// @grb/core supplies the existing binary decoder.

import { DLG_TR_TRIGGER, parseDlg } from "@grb/core";
import { Dialog } from "../../core/Dialog.js";
import { GFFlags } from "../../core/globals.js";

/** GetActionLength (DLGImporter.cpp:222–257). */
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

/** GetStrings (DLGImporter.cpp:259–356). Count first, then extract. */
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
 * GetDialog (DLGImporter.cpp:51–219). Compile each state's own transition
 * records, including when multiple states point at the same disk index.
 */
export function importDialog(resource, runtime) {
	const { version, flags, states, transitions, transitionTriggers, order } = parseDlg(resource);
	const dialogFlags =
		version === 104 ? flags : Number(!runtime.hasFeature(GFFlags.FORCE_DIALOGPAUSE));

	const condition = (text) => ({
		triggers: compileStatements(text, runtime.generateTrigger, "trigger", runtime.log),
	});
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

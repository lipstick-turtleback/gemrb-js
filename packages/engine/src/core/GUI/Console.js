// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/GUI/Console.cpp core/GUI/Console.h
// Purpose: Console implementation for game controls and interface behavior.
// Readiness: seam
// Priority: wave 7
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful port of GemRB core/GUI/Console.cpp (round 1029). The console is a
// single-line TextEdit that executes typed commands and keeps a circular
// history rendered as selectable spans in a linked TextArea.
//
// Deviations (documented in decisions.md r1029):
//  - the history stores the command string; upstream stores the pair (-1, text)
//    whose first element is never read, and CircularBuffer uniqueness compares
//    by value, which JS strict equality only does for the string itself;
//  - the scripting call (core->GetGUIScriptEngine()) and core->config.GamePath
//    are constructor services (GameControl precedent);
//  - the destructor that saves the history is an explicit saveHistory() call
//    from the window owner, since JS has no destructor.

import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { Point } from "@gemrb-js/formats/core/Region.js";
import { FileStream } from "@gemrb-js/formats/core/Streams/FileStream.js";
import {
	mbStringFromString,
	stringFromUtf8,
} from "@gemrb-js/formats/core/Strings/StringConversion.js";
import { pathJoin } from "@gemrb-js/formats/core/System/VFS.js";
import { CircularBuffer } from "../CircularBuffer.js";
import { ControlAction, INVALID_VALUE } from "./Control.js";
import { GEM_KEY, GEM_MOD, modState } from "./EventMgr.js";
import { TextEdit } from "./TextEdit.js";

/** Console history depth (Console.h:32). */
export const HistoryMaxSize = 10;

const HISTORY_FILE = "gemrb_console.txt";

/** size_t unsigned wrap for history positions — `0 - 1` becomes huge and then
 * clamps to Size() (Console.cpp:85–95). */
const asSizeT = (n) => n >>> 0;

/** Console (Console.cpp) — the debug command line. */
export class Console extends TextEdit {
	/**
	 * @param {import("@gemrb-js/formats/core/Region.js").Region} frame
	 * @param {import("./TextArea.js").TextArea|null} textArea History display area
	 * @param {{ gamePath?: string, runFunction?: (moduleName: string, functionName: string, params: unknown[]) => { isNull?: () => boolean }|null }} [services]
	 */
	constructor(frame, textArea = null, services = {}) {
		// Console.cpp:14 — the ctor at :13 opens `TextEdit(frame, -1, Point(3, 3))`; -1 is
		// the unsigned short 65535 (effectively unlimited).
		super(frame, -1, new Point(3, 3));
		this.services = services;
		/** History buffer (Console.h:34) — one command string per entry. */
		this.History = new CircularBuffer(HistoryMaxSize, "");
		this.textArea = null;
		/** Index into History; > Size() means a new entry (Console.h:38). */
		this.HistPos = 0;
		// Console.cpp:13–15 — Return executes the typed command.
		this.setAction(TextEdit.Action.Done, () => this.execute(this.queryText()));
		if (textArea) {
			this.textArea = textArea;
			// Console.cpp:18–35 — selecting a history span recalls or executes it.
			textArea.setAction(ControlAction.CustomAction, (c) => this.selectHistory(c));
		}
		this.loadHistory();
	}

	/** Console.cpp:18–35 — the TextArea Select handler: ALT executes the recalled
	 * command, otherwise it loads into the edit field. */
	selectHistory(control) {
		const val = control.getValue();
		const histSize = this.History.size();
		const selected = asSizeT(histSize - val);
		if (modState(GEM_MOD.ALT)) {
			this.execute(control.queryText());
			control.selectAvailableOption(-1);
		} else {
			this.HistPos = selected;
			this.setText(control.queryText());
		}
		this.setFocus();
	}

	/** UpdateTextArea (Console.cpp:47–58) — rebuild the history spans; options are
	 * Retrieve(0..) = newest first (top of the area), values are 1-based. */
	updateTextArea() {
		if (!this.textArea) return;
		const options = [];
		for (let i = 0; i < this.History.size(); i++) {
			options.push({ value: i + 1, text: this.History.retrieve(i) });
		}
		this.textArea.setValue(INVALID_VALUE);
		this.textArea.setSelectOptions(options, false);
	}

	/** Execute (Console.cpp:64–74) — run the command through the script engine;
	 * the history gets the line whether or not it succeeded. */
	execute(text) {
		let success = false;
		if (text.length) {
			const runFunction = this.services.runFunction;
			if (runFunction) {
				const ret = runFunction("Console", "Exec", [text]);
				success = !(ret?.isNull?.() ?? ret == null);
			} else {
				Log(
					LogLevel.ERROR,
					"Console",
					"Execute: no scripting-engine seam (Console.cpp:65 RunFunction); command dropped",
				);
			}
			this.historyAdd();
		}
		return success;
	}

	/** OnKeyPress (Console.cpp:76–87) — Up/Down walk the history. */
	onKeyPress(key, mod = 0) {
		if (key.keycode === GEM_KEY.UP) {
			this.historyBack();
			return false;
		}
		if (key.keycode === GEM_KEY.DOWN) {
			this.historyForward();
			return false;
		}
		return super.onKeyPress(key, mod);
	}

	/** HistorySetPos (Console.cpp:91–101) — clamp, then either clear the input or
	 * recall the entry; the linked textarea mirrors the position as a selection. */
	historySetPos(pos) {
		const size = this.History.size();
		const p = asSizeT(pos);
		this.HistPos = p > size ? size : p;
		if (this.HistPos === size) {
			this.setText("");
			if (this.textArea) this.textArea.selectAvailableOption(-1);
		} else if (this.textArea) {
			this.textArea.selectAvailableOption(size - this.HistPos - 1);
		} else {
			this.setText(this.History.retrieve(this.HistPos));
		}
	}

	/** HistoryBack (Console.cpp:107–114) — at the freshest slot wrap to 0, else step back. */
	historyBack() {
		if (this.HistPos === this.History.size()) this.historySetPos(0);
		else this.historySetPos(this.HistPos + 1);
	}

	/** HistoryForward (Console.cpp:116–119) — 0 wraps to the fresh line. */
	historyForward() {
		this.historySetPos(this.HistPos - 1);
	}

	/** HistoryAdd (Console.cpp:121–129) — force appends an empty line (Loading).
	 * The entry is the edit field's text (QueryText), not the executed argument:
	 * the ALT-recall path executes the span text but records what is typed. */
	historyAdd(force = false) {
		const text = this.queryText();
		if (force || text.length) {
			this.History.append(text, !force);
			this.updateTextArea();
			this.historySetPos(this.History.size());
		}
	}

	/** historyPath — upstream PathJoin(..., "gemrb_console.txt"). */
	historyPath() {
		return pathJoin(this.services.gamePath ?? ".", HISTORY_FILE);
	}

	/** LoadHistory (Console.cpp:150–163) — read the saved commands, oldest first.
	 * ReadLine yields byte chars; StringFromUtf8 decodes them as upstream. */
	loadHistory() {
		const histFile = FileStream.openFile(this.historyPath());
		if (histFile) {
			try {
				let line = histFile.readLine();
				while (line !== null) {
					const bytes = Uint8Array.from(line, (ch) => ch.charCodeAt(0) & 0xff);
					this.History.append(stringFromUtf8(bytes));
					line = histFile.readLine();
				}
			} finally {
				histFile.close();
			}
		}
		this.updateTextArea();
	}

	/** SaveHistory (Console.cpp:132–139) — dump the last HistoryMaxSize commands
	 * in file order (Retrieve(size-1)..Retrieve(0) = oldest first), so the file
	 * reads chronologically and LoadHistory restores the same order. Called by
	 * the owner when the console window is destroyed. */
	saveHistory() {
		let commands = "";
		const histSize = Math.min(this.History.size(), HistoryMaxSize);
		for (let i = histSize - 1; i >= 0; i--) {
			commands += `${this.History.retrieve(i)}\n`;
		}
		const filePath = this.historyPath();
		const histFile = new FileStream();
		if (!histFile.create(filePath)) {
			Log(LogLevel.ERROR, "Console", "SaveHistory: cannot create {}", filePath);
			return;
		}
		try {
			const bytes = mbStringFromString(commands);
			if (histFile.write(bytes) !== bytes.length) {
				Log(LogLevel.ERROR, "Console", "SaveHistory: short write to {}", filePath);
			}
		} finally {
			histFile.close();
		}
	}
}

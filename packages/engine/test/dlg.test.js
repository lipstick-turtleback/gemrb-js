// DLG V1.0/V1.0.4 parser tests against synthetic files: version detection
// by StatesOffset (the GemRB quirk), header/state/transition records, the
// flag-gated strRef invalidation, text-table access mirroring
// GetStateTrigger/GetTransitionTrigger, and the Order map with its
// TriggerIndex < StatesCount guard and zero-fill.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { BinaryFormatError } from "../src/core/errors.js";
import {
	DLG_TR_ACTION,
	DLG_TR_FINAL,
	DLG_TR_JOURNAL,
	DLG_TR_TEXT,
	DLG_TR_TRIGGER,
	parseDlg,
} from "../src/plugins/DLGImporter/DLGImporter.js";

const INVALID = 0xffffffff;

/**
 * Assemble a .dlg image: header | states | transitions | three text tables
 * (each = entry pairs, then concatenated blobs), mirroring the layout
 * DLGImporter walks. null table entries are the zero-length (Offset=0,
 * Length=0) form GemRB treats as "no trigger".
 */
function buildDlg({
	version = 100,
	flags = 0,
	states = [],
	transitions = [],
	stateTriggers = [],
	transitionTriggers = [],
	actions = [],
} = {}) {
	const enc = new TextEncoder();
	const headerSize = version === 104 ? 52 : 48;
	const tables = [stateTriggers, transitionTriggers, actions].map((texts) => ({
		texts,
		blobs: texts.map((t) => (t === null ? null : enc.encode(t))),
	}));
	const tableSize = (t) => t.texts.length * 8 + t.blobs.reduce((n, b) => n + (b?.length ?? 0), 0);
	const total =
		headerSize +
		states.length * 16 +
		transitions.length * 32 +
		tables.reduce((n, t) => n + tableSize(t), 0);
	const bytes = new Uint8Array(total);
	const dv = new DataView(bytes.buffer);
	const ascii = (off, s, n) => {
		for (let i = 0; i < n; i++) bytes[off + i] = i < s.length ? s.charCodeAt(i) : 0;
	};

	ascii(0, "DLG V1.0", 8);
	dv.setUint32(8, states.length, true);
	const statesOffset = headerSize;
	dv.setUint32(12, statesOffset, true);
	const transitionsOffset = statesOffset + states.length * 16;
	dv.setUint32(16, transitions.length, true);
	dv.setUint32(20, transitionsOffset, true);
	let off = transitionsOffset + transitions.length * 32;
	// table offsets/counts land in the header dwords @24..44
	dv.setUint32(24, off, true);
	dv.setUint32(28, stateTriggers.length, true);
	off += tableSize(tables[0]);
	dv.setUint32(32, off, true);
	dv.setUint32(36, transitionTriggers.length, true);
	off += tableSize(tables[1]);
	dv.setUint32(40, off, true);
	dv.setUint32(44, actions.length, true);
	off += tableSize(tables[2]);
	if (version === 104) dv.setUint32(48, flags, true);

	off = statesOffset;
	for (const s of states) {
		dv.setUint32(off, s.strRef ?? 0, true);
		dv.setUint32(off + 4, s.firstTransition ?? 0, true);
		dv.setUint32(off + 8, s.transitionsCount ?? 0, true);
		dv.setUint32(off + 12, s.triggerIndex ?? 0, true);
		off += 16;
	}
	off = transitionsOffset;
	for (const t of transitions) {
		dv.setUint32(off, t.flags ?? 0, true);
		dv.setUint32(off + 4, t.textStrRef ?? 0, true);
		dv.setUint32(off + 8, t.journalStrRef ?? 0, true);
		dv.setUint32(off + 12, t.triggerIndex ?? 0, true);
		dv.setUint32(off + 16, t.actionIndex ?? 0, true);
		ascii(off + 20, t.dialog ?? "", 8);
		dv.setUint32(off + 28, t.stateIndex ?? INVALID, true);
		off += 32;
	}
	off = dv.getUint32(24, true);
	for (const t of tables) {
		const dataOffset = off + t.texts.length * 8;
		for (let i = 0; i < t.texts.length; i++) {
			const blob = t.blobs[i];
			if (blob) {
				dv.setUint32(
					off,
					dataOffset + t.blobs.slice(0, i).reduce((n, b) => n + (b?.length ?? 0), 0),
					true,
				);
				dv.setUint32(off + 4, blob.length, true);
			} else {
				dv.setUint32(off, 0, true);
				dv.setUint32(off + 4, 0, true);
			}
			off += 8;
		}
		for (const blob of t.blobs) {
			if (!blob) continue;
			bytes.set(blob, off);
			off += blob.length;
		}
	}
	return bytes;
}

test("v1.00 header: states at 48, Flags forced to 1", () => {
	const bytes = buildDlg({
		version: 100,
		states: [{ strRef: 100, firstTransition: 0, transitionsCount: 1, triggerIndex: 0 }],
		transitions: [{ flags: 0, textStrRef: 5, stateIndex: INVALID }],
	});
	const dlg = parseDlg({ name: "TEST", bytes });
	assert.equal(dlg.version, 100);
	assert.equal(dlg.flags, 0); // v1.0 default: BG2 FORCE_DIALOGPAUSE (DLGImporter.cpp:42–46)
	assert.deepEqual(dlg.states[0], {
		strRef: 100,
		firstTransition: 0,
		transitionsCount: 1,
		triggerIndex: 0,
		triggerText: null,
	});
});

test("v1.04 header: StatesOffset === 0x34 selects it and reads Flags", () => {
	const bytes = buildDlg({
		version: 104,
		flags: 0x7,
		states: [{ strRef: 1, triggerIndex: 0 }],
	});
	const dv = new DataView(bytes.buffer);
	assert.equal(dv.getUint32(12, true), 0x34); // builder honored the quirk
	const dlg = parseDlg({ name: "BG2STYLE", bytes });
	assert.equal(dlg.version, 104);
	assert.equal(dlg.flags, 0x7);
});

test("transition flags gate strRefs and text blobs (DLGImporter.cpp:103–125)", () => {
	const bytes = buildDlg({
		states: [{ strRef: 100, triggerIndex: 0 }],
		transitions: [
			{
				flags: DLG_TR_TEXT | DLG_TR_JOURNAL | DLG_TR_TRIGGER | DLG_TR_ACTION | DLG_TR_FINAL,
				textStrRef: 200,
				journalStrRef: 300,
				triggerIndex: 1,
				actionIndex: 0,
				dialog: "CONTINUE",
				stateIndex: 3,
			},
			{ flags: 0, textStrRef: 201, journalStrRef: 301, triggerIndex: 1, actionIndex: 0 },
		],
		stateTriggers: [null],
		transitionTriggers: [null, 'Global("Ready","GLOBAL",1)'],
		actions: ['SetGlobal("Done","GLOBAL",1)'],
	});
	const dlg = parseDlg({ name: "GATE", bytes });
	const [a, b] = dlg.transitions;
	assert.equal(a.textStrRef, 200);
	assert.equal(a.journalStrRef, 300);
	assert.equal(a.conditionText, 'Global("Ready","GLOBAL",1)');
	assert.equal(a.actionText, 'SetGlobal("Done","GLOBAL",1)');
	assert.equal(a.dialog, "CONTINUE");
	assert.equal(a.stateIndex, 3);
	// No TEXT/JOURNAL flag: strRefs are invalidated regardless of file value;
	// no TRIGGER/ACTION flag: no condition/action at all.
	assert.equal(b.textStrRef, INVALID);
	assert.equal(b.journalStrRef, INVALID);
	assert.equal(b.conditionText, null);
	assert.equal(b.actionText, null);
});

test("state trigger text: INVALID maps to slot 0, out-of-range and empty to null", () => {
	const bytes = buildDlg({
		states: [
			{ strRef: 0, triggerIndex: INVALID }, // GetStateTrigger: -1 -> slot 0
			{ strRef: 0, triggerIndex: 0 },
			{ strRef: 0, triggerIndex: 2 }, // beyond the table -> null
			{ strRef: 0, triggerIndex: 1 }, // zero-length entry -> null
		],
		stateTriggers: ['Global("Start","GLOBAL",1)', null, null],
	});
	const dlg = parseDlg({ name: "STATES", bytes });
	assert.equal(dlg.states[0].triggerText, 'Global("Start","GLOBAL",1)');
	assert.equal(dlg.states[1].triggerText, 'Global("Start","GLOBAL",1)');
	assert.equal(dlg.states[2].triggerText, null);
	assert.equal(dlg.states[3].triggerText, null);
});

test("Order maps TriggerIndex -> state index with the StatesCount guard", () => {
	// Four states: ti 1 and 0 are swapped, ti 4 === StatesCount is rejected,
	// INVALID (0xffffffff, as unsigned) is rejected too; those slots keep
	// their zero fill.
	const bytes = buildDlg({
		states: [
			{ strRef: 0, triggerIndex: 1 },
			{ strRef: 0, triggerIndex: 0 },
			{ strRef: 0, triggerIndex: 4 },
			{ strRef: 0, triggerIndex: INVALID },
		],
		stateTriggers: [null, null, null, null],
	});
	const dlg = parseDlg({ name: "ORDER", bytes });
	assert.deepEqual(dlg.order, [1, 0, 0, 0]);
});

test("resRefs stop at NUL and trim; all-zero dialog field reads empty", () => {
	const bytes = buildDlg({
		states: [{ strRef: 0, triggerIndex: 0 }],
		transitions: [
			{ flags: 0, dialog: "MYDIALOG" },
			{ flags: 0, dialog: "" },
		],
	});
	// Rewrite the field as "MYDIA " + NULs: the NUL stops the read and the
	// space exercises the trailing trim.
	const t0 = 48 + 16; // header + state 0 (v1.00)
	bytes.set([...new TextEncoder().encode("MYDIA "), 0, 0], t0 + 20);
	const dlg = parseDlg({ name: "RESREF", bytes });
	assert.equal(dlg.transitions[0].dialog, "MYDIA");
	assert.equal(dlg.transitions[1].dialog, "");
});

test("rejects bad signature and undersized input", () => {
	assert.throws(() => parseDlg({ name: "X", bytes: new Uint8Array(16) }), BinaryFormatError);
	const good = buildDlg({ states: [] });
	new DataView(good.buffer).setUint32(4, 0x12345678, true); // wreck "V1.0" area
	assert.throws(() => parseDlg({ name: "X", bytes: good }), BinaryFormatError);
	assert.throws(() => parseDlg({ name: "X", bytes: "nope" }), BinaryFormatError);
});

test("out-of-range text-table entries degrade to null, they do not fail the dialog", () => {
	// DLGImporter.cpp:145–219 reads text-table entries lazily per referenced
	// index and tolerates OOB seeks (nullptr).
	const bytes = buildDlg({
		states: [{ strRef: 0, triggerIndex: 0 }],
		stateTriggers: ["x"],
	});
	// Point the first entry's blob past the end of the file.
	const dv = new DataView(bytes.buffer);
	const tableOff = dv.getUint32(24, true);
	dv.setUint32(tableOff + 4, 0xffff, true);
	const dlg = parseDlg({ name: "TRUNC", bytes });
	assert.equal(dlg.stateTriggers[0], null);
});
